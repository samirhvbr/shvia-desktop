//! How the Code mode fence keeps its two device-local files (F07/D22, 1.46.16): the authorized folders
//! (`pastas-autorizadas.json`, a JSON array of paths) and the project→folder bindings (`modo-code-bindings.json`,
//! a JSON object from project ID to path). Both formats are the ones every earlier version reads.
//!
//! Until 1.46.16 both files were written with `std::fs::write` and the result was dropped, so the page was told a
//! folder was authorized when nothing had been saved. A list that could not be read, for any reason (missing,
//! blank, malformed, unreadable), went down the one-time legacy migration and was rewritten from the bindings. So a
//! damaged list brought back every folder the bindings named. This module:
//!
//! - **tells the cases apart** ([`Leitura`]): missing, blank, valid, malformed, permission denied, other read error;
//! - **migrates only on evidence** ([`lista`]): the list is missing (not blank, not malformed, not unreadable), the
//!   migration marker is missing, and the bindings file parses. Once a list exists or the marker is written, the
//!   migration never runs again;
//! - **writes by replacement** ([`gravar_atomico`]): a new file beside the target, flushed to disk, renamed over it.
//!   The target holds the old content or the new, never part of each, on macOS, Linux and Windows;
//! - **never writes over what it could not read**: an unreadable file stops the change. A malformed one is copied
//!   beside the original ([`guardar_ao_lado`]) before a write the person asked for replaces it;
//! - **serializes every read-modify-write** under one lock, so two windows that authorize folders at once both land.
//!   The app is single-instance (`tauri-plugin-single-instance`), so this process is the only writer;
//! - **returns what went wrong** ([`Falha`]) as a code and a sentence for the person, with no path and no OS error;
//! - **stores only exact names** ([`autorizar`], 1.47.8): a folder whose picked or real path is not valid text is
//!   refused before anything is read or written, instead of being kept as an approximation.
//!
//! No window in here: [`Locais`] carries the three paths, so the test batch can drive it in a temporary folder.

use std::ffi::OsString;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

/// The authorized folders, in the app's configuration folder.
pub(crate) const ARQUIVO_PASTAS: &str = "pastas-autorizadas.json";
/// The project→folder bindings, beside it.
pub(crate) const ARQUIVO_VINCULOS: &str = "modo-code-bindings.json";
/// Written once the list exists. Its presence alone closes the legacy migration for good; its content is not read.
pub(crate) const ARQUIVO_MARCA: &str = "pastas-autorizadas.migrada";

/// The three files, all in one folder (the app's configuration folder in the app; a temporary one in tests).
#[derive(Debug, Clone)]
pub(crate) struct Locais {
    pub pastas: PathBuf,
    pub vinculos: PathBuf,
    pub marca: PathBuf,
}

impl Locais {
    pub(crate) fn em(pasta: &Path) -> Self {
        Self {
            pastas: pasta.join(ARQUIVO_PASTAS),
            vinculos: pasta.join(ARQUIVO_VINCULOS),
            marca: pasta.join(ARQUIVO_MARCA),
        }
    }
}

/// What reading one file found. Each case leads somewhere different, so none of them is folded into another.
#[derive(Debug)]
pub(crate) enum Leitura<T> {
    /// No file at that path: a first run, or a file that was removed.
    Ausente,
    /// A file with nothing but blanks in it. An earlier version's write cut short (it truncated before writing)
    /// leaves exactly this. Nothing in it can be kept.
    Vazio,
    Valida(T),
    /// Bytes that are not the expected JSON shape: a stray comma from a hand edit, another program, a damaged disk.
    Invalida,
    /// The OS refused to read it.
    SemPermissao,
    /// Any other read error (a folder where the file should be, an I/O error).
    Falhou,
}

/// Reads and parses one file. A UTF-8 byte order mark, which some Windows editors add, is skipped first.
pub(crate) fn ler<T: serde::de::DeserializeOwned>(p: &Path) -> Leitura<T> {
    match std::fs::read(p) {
        Ok(bytes) => {
            let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
            if bytes.iter().all(u8::is_ascii_whitespace) {
                return Leitura::Vazio;
            }
            match serde_json::from_slice::<T>(bytes) {
                Ok(v) => Leitura::Valida(v),
                Err(_) => Leitura::Invalida,
            }
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Leitura::Ausente,
        Err(e) if sem_permissao(&e) => Leitura::SemPermissao,
        Err(_) => Leitura::Falhou,
    }
}

fn sem_permissao(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem
    )
}

// ── failures ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Arquivo {
    Pastas,
    Vinculos,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Problema {
    LeituraSemPermissao,
    LeituraFalhou,
    Vazio,
    Corrompido,
    GravacaoSemPermissao,
    GravacaoFalhou,
    /// The folder picked in the dialog could not be resolved to its real path (removed, unmounted, no access).
    PastaInacessivel,
    /// The folder picked, or its real path, is not valid text (1.47.8): a name with bytes that are not UTF-8 on
    /// Linux, or an unpaired surrogate on Windows. The list holds text, so it could only keep an approximation of the
    /// name (`U+FFFD` for each bad sequence), which is another path: the fence would then guard a folder nobody
    /// picked, and the page would hear a name that is not the one chosen.
    NomeNaoRepresentavel,
}

/// A persistence failure, as the bridge answers it: a stable `codigo` for the page and a sentence for the person.
/// Neither carries a path or the OS error text: the page has no use for the layout of the app's configuration folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Falha {
    pub arquivo: Arquivo,
    pub problema: Problema,
}

impl Falha {
    pub(crate) const fn new(arquivo: Arquivo, problema: Problema) -> Self {
        Self { arquivo, problema }
    }

    pub(crate) fn codigo(&self) -> &'static str {
        use Arquivo::*;
        use Problema::*;
        match (self.arquivo, self.problema) {
            (_, PastaInacessivel) => "pasta_inacessivel",
            (_, NomeNaoRepresentavel) => "pasta_nome_nao_representavel",
            (Pastas, LeituraSemPermissao) => "autorizacoes_sem_permissao",
            (Pastas, LeituraFalhou) => "autorizacoes_ilegiveis",
            (Pastas, Vazio) => "autorizacoes_vazias",
            (Pastas, Corrompido) => "autorizacoes_corrompidas",
            (Pastas, GravacaoSemPermissao) => "autorizacoes_sem_permissao_de_gravacao",
            (Pastas, GravacaoFalhou) => "autorizacoes_nao_gravadas",
            (Vinculos, LeituraSemPermissao) => "vinculos_sem_permissao",
            (Vinculos, LeituraFalhou) => "vinculos_ilegiveis",
            (Vinculos, Vazio) => "vinculos_vazios",
            (Vinculos, Corrompido) => "vinculos_corrompidos",
            (Vinculos, GravacaoSemPermissao) => "vinculos_sem_permissao_de_gravacao",
            (Vinculos, GravacaoFalhou) => "vinculos_nao_gravados",
        }
    }

    /// The sentence the page shows (product text, in Portuguese like the bridge's other errors). Each one says what
    /// was left as it was and what the person can do next.
    pub(crate) fn mensagem(&self) -> &'static str {
        use Arquivo::*;
        use Problema::*;
        match (self.arquivo, self.problema) {
            (_, PastaInacessivel) => {
                "a pasta escolhida não pôde ser aberta — ela não foi autorizada; confira se ela ainda existe e tente de novo"
            }
            (_, NomeNaoRepresentavel) => {
                "o nome da pasta escolhida, de uma pasta acima dela ou do lugar para onde ela aponta tem caracteres que o ShvIA não consegue guardar exatamente — ela não foi autorizada e a lista de pastas autorizadas ficou como estava; renomeie essa pasta com outros caracteres e tente de novo"
            }
            (Pastas, LeituraSemPermissao) => {
                "o ShvIA não tem permissão para ler a lista de pastas autorizadas deste computador — nada foi alterado; corrija a permissão da pasta de configuração do app e tente de novo"
            }
            (Pastas, LeituraFalhou) => {
                "não foi possível ler a lista de pastas autorizadas deste computador — nada foi alterado; tente de novo"
            }
            (Pastas, Vazio) => {
                "a lista de pastas autorizadas deste computador está em branco — escolha a pasta do projeto pelo botão do app para autorizá-la de novo"
            }
            (Pastas, Corrompido) => {
                "a lista de pastas autorizadas deste computador está ilegível e ficou como estava — escolha a pasta do projeto pelo botão do app para recomeçar a lista; a cópia ilegível fica guardada ao lado"
            }
            (Pastas, GravacaoSemPermissao) => {
                "o ShvIA não tem permissão para gravar a lista de pastas autorizadas deste computador — a pasta não foi autorizada e a lista anterior ficou como estava; corrija a permissão e tente de novo"
            }
            (Pastas, GravacaoFalhou) => {
                "não foi possível gravar a lista de pastas autorizadas deste computador — a pasta não foi autorizada e a lista anterior ficou como estava; tente de novo"
            }
            (Vinculos, LeituraSemPermissao) => {
                "o ShvIA não tem permissão para ler os vínculos entre projetos e pastas deste computador — nada foi alterado; corrija a permissão da pasta de configuração do app e tente de novo"
            }
            (Vinculos, LeituraFalhou) => {
                "não foi possível ler os vínculos entre projetos e pastas deste computador — nada foi alterado; tente de novo"
            }
            (Vinculos, Vazio) => "os vínculos entre projetos e pastas deste computador estão em branco",
            (Vinculos, Corrompido) => {
                "os vínculos entre projetos e pastas deste computador estão ilegíveis e ficaram como estavam — vincule a pasta do projeto de novo; a cópia ilegível fica guardada ao lado"
            }
            (Vinculos, GravacaoSemPermissao) => {
                "o ShvIA não tem permissão para gravar os vínculos entre projetos e pastas deste computador — o vínculo não foi gravado e os anteriores ficaram como estavam; corrija a permissão e tente de novo"
            }
            (Vinculos, GravacaoFalhou) => {
                "não foi possível gravar os vínculos entre projetos e pastas deste computador — o vínculo não foi gravado e os anteriores ficaram como estavam; tente de novo"
            }
        }
    }

    /// The reply body for an operation that failed. `chave` is the message key the arm already uses (`erro` for the
    /// folder panel and the bindings, `error` for the dialogs and `spawn`).
    pub(crate) fn json(&self, chave: &str) -> serde_json::Value {
        let mut corpo = serde_json::Map::new();
        corpo.insert("ok".into(), serde_json::Value::Bool(false));
        corpo.insert(chave.into(), self.mensagem().into());
        corpo.insert("codigo".into(), self.codigo().into());
        serde_json::Value::Object(corpo)
    }

    /// The reply body when the fence itself could not be read. A blank or malformed list keeps the fence's own
    /// `codigo` (`pasta_nao_autorizada`) and adds `motivo`: picking the folder in the dialog is what starts the list
    /// over, and that is the button the page already shows for that code. An unreadable list has a code of its own:
    /// picking would not help there, the permission has to be fixed first.
    pub(crate) fn recusa_da_cerca(&self, chave: &str) -> serde_json::Value {
        let mut corpo = self.json(chave);
        if self.arquivo == Arquivo::Pastas
            && matches!(self.problema, Problema::Vazio | Problema::Corrompido)
        {
            corpo["codigo"] = "pasta_nao_autorizada".into();
            corpo["motivo"] = self.codigo().into();
        }
        corpo
    }
}

fn falha_de_leitura<T>(arquivo: Arquivo, leitura: &Leitura<T>) -> Falha {
    let problema = match leitura {
        Leitura::Vazio => Problema::Vazio,
        Leitura::Invalida => Problema::Corrompido,
        Leitura::SemPermissao => Problema::LeituraSemPermissao,
        _ => Problema::LeituraFalhou,
    };
    Falha::new(arquivo, problema)
}

fn falha_de_gravacao(arquivo: Arquivo, e: &io::Error) -> Falha {
    let problema = if sem_permissao(e) {
        Problema::GravacaoSemPermissao
    } else {
        Problema::GravacaoFalhou
    };
    Falha::new(arquivo, problema)
}

// ── one lock for both files ─────────────────────────────────────────────────

/// Every read-modify-write of the two files, and the migration, runs under this lock. Without it, two windows that
/// authorize a folder at the same moment both read the same list, and the second write drops the first folder. A
/// poisoned lock is taken anyway: a panic elsewhere must not lock the person out of their folders.
static TRAVA: Mutex<()> = Mutex::new(());

fn travar() -> MutexGuard<'static, ()> {
    TRAVA.lock().unwrap_or_else(|e| e.into_inner())
}

// ── the authorized folders ──────────────────────────────────────────────────

/// The authorized folders, for the fence. A valid list is answered as it is. A missing one is empty, or the legacy
/// seed when the installation qualifies (see [`semente_se_elegivel`]). Anything else is a [`Falha`], and the fence
/// refuses: a list that cannot be read authorizes nothing, and nothing is rewritten from the bindings.
pub(crate) fn lista(locais: &Locais) -> Result<Vec<PathBuf>, Falha> {
    let _trava = travar();
    let lista = match ler::<Vec<String>>(&locais.pastas) {
        Leitura::Valida(v) => {
            // An installation that migrated before 1.46.16 has a list and no marker. Writing the marker now keeps
            // a list that is later removed from being seeded again from the bindings.
            marcar(&locais.marca);
            v
        }
        Leitura::Ausente => migrar_se_elegivel(locais),
        outra => return Err(falha_de_leitura(Arquivo::Pastas, &outra)),
    };
    Ok(lista.into_iter().map(PathBuf::from).collect())
}

/// Adds the folder the person picked in the native dialog. **Only `pick_folder` calls this**: the dialog is the gesture.
///
/// `Ok` means the list on disk holds the folder: written now, or already there (picking the same folder twice, or a
/// retry after a failure, adds no second entry). A valid list is extended. A missing one starts from the legacy seed
/// when the installation qualifies, or empty. A blank one starts empty. A malformed one is copied beside the original
/// first, then starts empty: neither the malformed list nor the bindings come back. An unreadable list stops here, and
/// so does a failed write; in both cases the file on disk is what it was.
///
/// **Only exact text is stored** (1.47.8, D22). The folder picked and its real path must both be valid text
/// ([`Problema::NomeNaoRepresentavel`] otherwise). Until 1.47.8 the real path went in with `to_string_lossy`, which
/// writes `U+FFFD` for each sequence that is not UTF-8: the list then held a path that names another folder, or none,
/// and the page heard the approximated name. Both checks run before the lock, so a refusal reads nothing and writes
/// neither the list nor the migration marker. A name that is valid text and contains `U+FFFD` itself (`�` typed into
/// the name) is exact text, and is stored as it is.
pub(crate) fn autorizar(locais: &Locais, dir: &Path) -> Result<(), Falha> {
    let nome_inexato = Falha::new(Arquivo::Pastas, Problema::NomeNaoRepresentavel);
    // The folder as picked: the page is answered with it, so it has to be the exact name too.
    if dir.to_str().is_none() {
        return Err(nome_inexato);
    }
    let canon = std::fs::canonicalize(dir)
        .map_err(|_| Falha::new(Arquivo::Pastas, Problema::PastaInacessivel))?;
    // The real path: what the list keeps. A link with a valid name can resolve to a folder whose name is not.
    let Some(canon_texto) = canon.to_str() else {
        return Err(nome_inexato);
    };
    let _trava = travar();
    // `gravada`: what `atual` holds is already on disk. The seed of a missing list is not, until this write.
    let (mut atual, gravada, guardar_copia) = match ler::<Vec<String>>(&locais.pastas) {
        Leitura::Valida(v) => (v, true, false),
        Leitura::Ausente => (semente_se_elegivel(locais), false, false),
        Leitura::Vazio => (Vec::new(), false, false),
        Leitura::Invalida => (Vec::new(), false, true),
        outra => return Err(falha_de_leitura(Arquivo::Pastas, &outra)),
    };
    let presente = atual.iter().any(|s| mesmo_lugar(s, &canon));
    if gravada && presente {
        marcar(&locais.marca);
        return Ok(());
    }
    if !presente {
        atual.push(canon_texto.to_owned());
    }
    if guardar_copia {
        guardar_ao_lado(&locais.pastas).map_err(|e| falha_de_gravacao(Arquivo::Pastas, &e))?;
    }
    let texto = serde_json::to_string_pretty(&atual)
        .map_err(|_| Falha::new(Arquivo::Pastas, Problema::GravacaoFalhou))?;
    gravar_atomico(&locais.pastas, texto.as_bytes())
        .map_err(|e| falha_de_gravacao(Arquivo::Pastas, &e))?;
    marcar(&locais.marca);
    Ok(())
}

/// The same folder as `canon`: the entry as written, or its real path. The legacy seed keeps the bindings' paths as
/// the page wrote them; a folder picked again through a link or with a different spelling resolves to the same place.
fn mesmo_lugar(entrada: &str, canon: &Path) -> bool {
    Path::new(entrada) == canon || std::fs::canonicalize(entrada).is_ok_and(|c| c == canon)
}

/// The legacy seed, when the installation qualifies for the one-time migration (ADR-031): the list is missing (the
/// caller checked), the marker is missing, and the bindings file parses. The seed is the bindings' non-empty paths that
/// are folders now, without repeats, in the bindings' order. In every other case it is empty: no bindings, blank or
/// malformed bindings, bindings that cannot be read, or a marker whose presence cannot be ruled out.
fn semente_se_elegivel(locais: &Locais) -> Vec<String> {
    if marca_presente(&locais.marca) {
        return Vec::new();
    }
    match ler::<serde_json::Map<String, serde_json::Value>>(&locais.vinculos) {
        Leitura::Valida(vinculos) => semente(&vinculos, &|p| p.is_dir()),
        _ => Vec::new(),
    }
}

/// [`semente_se_elegivel`]'s rule over a bindings map, with the folder test passed in.
pub(crate) fn semente(
    vinculos: &serde_json::Map<String, serde_json::Value>,
    eh_pasta: &dyn Fn(&Path) -> bool,
) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for caminho in vinculos.values().filter_map(|x| x.as_str()) {
        let caminho = caminho.to_string();
        if !caminho.is_empty() && eh_pasta(Path::new(&caminho)) && !out.contains(&caminho) {
            out.push(caminho);
        }
    }
    out
}

/// The migration on a read: the seed is written as the list and the marker follows. If the write fails, the seed is
/// still this check's answer (it is exactly what a successful migration would hold), nothing on disk changes, and the
/// next check tries again. An empty seed writes nothing.
fn migrar_se_elegivel(locais: &Locais) -> Vec<String> {
    let semente = semente_se_elegivel(locais);
    if semente.is_empty() {
        return semente;
    }
    let gravado = serde_json::to_string_pretty(&semente)
        .map_err(io::Error::other)
        .and_then(|texto| gravar_atomico(&locais.pastas, texto.as_bytes()));
    match gravado {
        Ok(()) => marcar(&locais.marca),
        Err(e) => eprintln!(
            "ShvIA: the legacy folder migration was not written ({:?}); it is answered for this check and tried again on the next",
            e.kind()
        ),
    }
    semente
}

/// Present, or impossible to rule out: either way the migration does not run. Only a clean "not found" lets it.
fn marca_presente(marca: &Path) -> bool {
    !matches!(std::fs::symlink_metadata(marca), Err(e) if e.kind() == io::ErrorKind::NotFound)
}

/// Writes the marker if it is not there. It only closes the migration, so a failure is logged and not returned: the
/// list it follows is already on disk, and the next successful check or write tries again.
fn marcar(marca: &Path) {
    if marca_presente(marca) {
        return;
    }
    if let Err(e) = gravar_atomico(marca, b"{\"initialMigration\":\"closed\"}\n") {
        eprintln!(
            "ShvIA: the folder migration marker was not written ({:?})",
            e.kind()
        );
    }
}

// ── the project→folder bindings ─────────────────────────────────────────────

/// One project's binding. A missing or blank file has none. A malformed or unreadable file is a [`Falha`], not
/// "no binding": the page must not take a file it could not read for an empty one.
pub(crate) fn vinculo(locais: &Locais, projeto: &str) -> Result<Option<String>, Falha> {
    match ler::<serde_json::Map<String, serde_json::Value>>(&locais.vinculos) {
        Leitura::Valida(m) => Ok(m.get(projeto).and_then(|x| x.as_str()).map(String::from)),
        Leitura::Ausente | Leitura::Vazio => Ok(None),
        outra => Err(falha_de_leitura(Arquivo::Vinculos, &outra)),
    }
}

/// Records `projeto → pasta` (an empty `pasta` unbinds, as before). The caller has already checked the fence. A binding
/// that is already on disk is not written again. A malformed file is copied beside the original and the map starts
/// over; an unreadable one stops here, and so does a failed write, with the file as it was.
pub(crate) fn vincular(locais: &Locais, projeto: &str, pasta: &str) -> Result<(), Falha> {
    let _trava = travar();
    let (mut mapa, guardar_copia) =
        match ler::<serde_json::Map<String, serde_json::Value>>(&locais.vinculos) {
            Leitura::Valida(m) => (m, false),
            Leitura::Ausente | Leitura::Vazio => (serde_json::Map::new(), false),
            Leitura::Invalida => (serde_json::Map::new(), true),
            outra => return Err(falha_de_leitura(Arquivo::Vinculos, &outra)),
        };
    if !guardar_copia && mapa.get(projeto).and_then(|x| x.as_str()) == Some(pasta) {
        return Ok(());
    }
    mapa.insert(
        projeto.to_string(),
        serde_json::Value::String(pasta.to_string()),
    );
    if guardar_copia {
        guardar_ao_lado(&locais.vinculos).map_err(|e| falha_de_gravacao(Arquivo::Vinculos, &e))?;
    }
    let texto = serde_json::to_string_pretty(&mapa)
        .map_err(|_| Falha::new(Arquivo::Vinculos, Problema::GravacaoFalhou))?;
    gravar_atomico(&locais.vinculos, texto.as_bytes())
        .map_err(|e| falha_de_gravacao(Arquivo::Vinculos, &e))
}

// ── writing ─────────────────────────────────────────────────────────────────

/// Replaces `destino` with `conteudo`, all or nothing:
///
/// 1. a new hidden file in the same folder (`.<name>.<uuid>.tmp`, created exclusively, so it never opens an existing
///    file), with the content written and flushed to disk (`sync_all`; `F_FULLFSYNC` on macOS);
/// 2. closed, because Windows cannot rename a file that is still open;
/// 3. renamed over `destino`: `rename(2)` on macOS and Linux, a replacing rename on Windows (`std::fs::rename`). On one
///    volume, a reader sees the old file or the new one, never a mix;
/// 4. on Unix, the folder is flushed too, so the rename itself survives a power cut.
///
/// On any failure the temporary is removed and `destino` is untouched. A destination the person made read-only is
/// refused (`PermissionDenied`) instead of being replaced around that choice, and on Unix the new file is created with
/// the old one's permission bits (the umask still applies, so it is never looser). A destination that is a symbolic link is written at the file it points to, as
/// `std::fs::write` did, so a link the person set up stays a link.
///
/// What a crash can leave is a stray `.<name>.<uuid>.tmp` beside the file. Nothing reads it, and it holds folder paths only.
pub(crate) fn gravar_atomico(destino: &Path, conteudo: &[u8]) -> io::Result<()> {
    let destino = match std::fs::symlink_metadata(destino) {
        Ok(m) if m.file_type().is_symlink() => std::fs::canonicalize(destino)?,
        _ => destino.to_path_buf(),
    };
    let pasta = destino
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| {
            io::Error::new(io::ErrorKind::InvalidInput, "destination without a folder")
        })?;
    let nome = destino.file_name().ok_or_else(|| {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            "destination without a file name",
        )
    })?;
    std::fs::create_dir_all(pasta)?;
    let anterior = std::fs::metadata(&destino).ok();
    if anterior
        .as_ref()
        .is_some_and(|m| m.permissions().readonly())
    {
        return Err(io::Error::from(io::ErrorKind::PermissionDenied));
    }

    let mut temporario = OsString::from(".");
    temporario.push(nome);
    temporario.push(format!(".{}.tmp", uuid::Uuid::new_v4().simple()));
    let temporario = pasta.join(temporario);

    let mut opcoes = std::fs::OpenOptions::new();
    opcoes.write(true).create_new(true);
    #[cfg(unix)]
    if let Some(m) = &anterior {
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        opcoes.mode(m.permissions().mode() & 0o777);
    }

    let resultado = (|| -> io::Result<()> {
        let mut arquivo = opcoes.open(&temporario)?;
        arquivo.write_all(conteudo)?;
        arquivo.sync_all()?;
        drop(arquivo);
        std::fs::rename(&temporario, &destino)?;
        sincronizar_pasta(pasta);
        Ok(())
    })();
    if resultado.is_err() {
        let _ = std::fs::remove_file(&temporario);
    }
    resultado
}

#[cfg(unix)]
fn sincronizar_pasta(pasta: &Path) {
    if let Ok(d) = std::fs::File::open(pasta) {
        let _ = d.sync_all();
    }
}

/// Windows has no directory flush through std; NTFS journals the rename itself.
#[cfg(not(unix))]
fn sincronizar_pasta(_pasta: &Path) {}

/// Keeps a copy of a malformed file beside it, as `<name>.unreadable-<seconds>` (then `-1`, `-2`... when taken; the
/// same naming `contas_claude.rs` uses), before a write replaces it. The original stays in place until that write's
/// rename, so a write that fails after this leaves both. Nothing is ever overwritten here: the copy is created
/// exclusively.
pub(crate) fn guardar_ao_lado(p: &Path) -> io::Result<PathBuf> {
    let segundos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    let mut origem = std::fs::File::open(p)?;
    for n in 0u32..1000 {
        let mut nome = p.as_os_str().to_owned();
        nome.push(format!(".unreadable-{segundos}"));
        if n > 0 {
            nome.push(format!("-{n}"));
        }
        let destino = PathBuf::from(nome);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&destino)
        {
            Ok(mut copia) => {
                let copiado = io::copy(&mut origem, &mut copia).and_then(|_| copia.sync_all());
                if let Err(e) = copiado {
                    drop(copia);
                    let _ = std::fs::remove_file(&destino);
                    return Err(e);
                }
                return Ok(destino);
            }
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::new(
        io::ErrorKind::AlreadyExists,
        "no free name for the unreadable copy",
    ))
}
