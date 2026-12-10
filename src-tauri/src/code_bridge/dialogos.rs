//! The native dialogs the page asks for: pick a folder (the gesture that authorizes it,
//! cerca.rs), pick files (their bytes go back, the page has no disk), and save a generated file.
//! Each one remembers its last folder. Split out of `code_bridge.rs` in 1.6.41.

use super::*;
// The fence's reader and atomic writer, shared by the last-folder preference below (1.46.25), and its failure for
// a folder name that is not valid text, which `pickFolder` answers with (1.47.8).
use super::cerca::persistencia::{gravar_atomico, ler, Arquivo, Falha, Leitura, Problema};

/// Teto do artefato salvo pela ponte (50 MB). A página é confiável (host
/// canônico), mas o base64 vem por `eval` de mensagem — um limite explícito
/// evita que uma resposta malformada tente materializar meio gigabyte na RAM.
pub(super) const MAX_SAVE_BYTES: usize = 50 * 1024 * 1024;

/// `saveFile` — salva um artefato GERADO pelo modelo onde o usuário ESCOLHER.
///
/// A página manda bytes (base64) + nome sugerido; nunca URL. O `/api/v1/files/
/// {id}` do ShvIA é autenticado por sessão, e a sessão vive na WebView — o Rust
/// não a tem. Com os bytes vindo prontos, o lado nativo só abre o diálogo e
/// escreve, sem precisar saber nada de autenticação.
///
/// Cancelar NÃO é erro: volta `{saved:false}` e o web fica quieto.
pub(super) fn save_file(window: &WebviewWindow, req: String, v: &serde_json::Value) {
    use base64::Engine;
    use tauri_plugin_dialog::DialogExt;

    let nome = sanitize_filename(v.get("name").and_then(|x| x.as_str()).unwrap_or(""));
    let bytes = match v
        .get("dataBase64")
        .and_then(|x| x.as_str())
        .and_then(|s| base64::engine::general_purpose::STANDARD.decode(s).ok())
    {
        Some(b) if !b.is_empty() && b.len() <= MAX_SAVE_BYTES => b,
        _ => {
            reply(window, &req, false, serde_json::json!({ "error": "conteudo invalido" }));
            return;
        }
    };

    let win = window.clone();
    let mut dialogo = window.app_handle().dialog().file().set_file_name(&nome);
    // Mesma dor do anexo: salvar dois artefatos seguidos obrigava a refazer o
    // caminho na segunda vez.
    if let Some(dir) = ultima_pasta(window, "salvar") {
        dialogo = dialogo.set_directory(dir);
    }
    dialogo.save_file(move |path| {
        let Some(path) = path else {
            reply(&win, &req, true, serde_json::json!({ "saved": false }));
            return;
        };
        let resultado = path
            .into_path()
            .map_err(|e| e.to_string())
            .and_then(|p| std::fs::write(&p, &bytes).map(|_| p).map_err(|e| e.to_string()));
        match resultado {
            Ok(p) => {
                if let Some(pai) = p.parent() {
                    grava_ultima_pasta(&win, "salvar", pai);
                }
                reply(
                    &win,
                    &req,
                    true,
                    serde_json::json!({ "saved": true, "path": p.to_string_lossy() }),
                )
            }
            Err(e) => reply(&win, &req, false, serde_json::json!({ "error": e })),
        }
    });
}

/// Nome de arquivo vindo da PÁGINA: só o basename, sem separador de diretório
/// nem `..`. O diálogo já obriga o usuário a escolher a pasta, mas o campo do
/// nome não pode carregar caminho — nem no macOS, onde "/" é separador e ":"
/// tem herança de path.
pub(super) fn sanitize_filename(nome: &str) -> String {
    let base = nome
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim()
        .trim_matches('.')
        .replace(':', "-");
    let limpo: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '<' | '>' | '"' | '|' | '?' | '*'))
        .take(120)
        .collect();

    if limpo.is_empty() {
        "arquivo".to_string()
    } else {
        limpo
    }
}

// ── última pasta usada nos diálogos ─────────────────────────────────────────
//
// O diálogo do SO não lembra onde você estava: cada abertura nasce nos
// favoritos/atalhos, e para anexar o arquivo vizinho do que você acabou de
// anexar era preciso refazer o caminho inteiro (queixa de 03/08/2026). Isso é
// estado do DISPOSITIVO, não do usuário nem do projeto — mora aqui, ao lado do
// `modo-code-bindings.json`, e não sobe para o servidor.
//
// Uma chave por PROPÓSITO ('arquivos', 'pasta', 'salvar'): a pasta de onde você
// anexa contexto raramente é a pasta onde você salva um artefato, e uma chave só
// faria os três se atrapalharem.
pub(super) const MAX_PICK_BYTES: usize = 10 * 1024 * 1024; // = MAX_FOLDER_FILE_BYTES do web

pub(super) const MAX_PICK_FILES: usize = 30;

pub(super) fn ultimas_pastas_path(window: &WebviewWindow) -> Option<PathBuf> {
    let dir = window.app_handle().path().app_config_dir().ok()?;
    let _ = std::fs::create_dir_all(&dir);
    Some(dir.join("ultimas-pastas.json"))
}

/// The map of `ultimas-pastas.json`: one key per purpose, the folder as a string. Kept as a generic JSON object, so a
/// key this version does not know, or a value of another shape, is written back as it was read.
type MapaDePastas = serde_json::Map<String, serde_json::Value>;

pub(super) fn ultima_pasta(window: &WebviewWindow, chave: &str) -> Option<PathBuf> {
    let arquivo = ultimas_pastas_path(window)?;
    // The same reader as the writer below (it skips a UTF-8 byte order mark). Anything but a valid map opens
    // the dialog at the system's default.
    let Leitura::Valida(map) = ler::<MapaDePastas>(&arquivo) else {
        return None;
    };
    let p = PathBuf::from(map.get(chave)?.as_str()?);
    // A pasta pode ter sido removida/desmontada desde a última vez. Apontar o
    // diálogo para um caminho morto é pior que não apontar: alguns backends
    // abrem vazios em vez de cair no default.
    p.is_dir().then_some(p)
}

/// Every read-modify-write of `ultimas-pastas.json` runs under this lock (J5, 1.46.25). Each window of the
/// process opens its own dialogs, and their callbacks can finish at the same moment: attach in window A, save
/// in window B. Without the lock both read the same map, and the second write dropped the key the first one
/// had just written. The app is single-instance (`tauri-plugin-single-instance`), so this process is the only
/// writer. Its own lock, not the fence's: a preference must never wait on, or hold up, a folder authorization.
/// A poisoned lock is taken anyway: a panic elsewhere must not stop the dialogs from remembering.
static ULTIMAS_PASTAS: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Remembers `dir` as the last folder for `chave` ('arquivos', 'pasta' or 'salvar'). A convenience of this
/// device: it never changes what the dialog answered, and a write that cannot happen is simply skipped (the
/// next dialog opens where the previous preference, or the system, puts it).
pub(super) fn grava_ultima_pasta(window: &WebviewWindow, chave: &str, dir: &std::path::Path) {
    if !dir.is_dir() {
        return;
    }
    let Some(arquivo) = ultimas_pastas_path(window) else {
        return;
    };
    if let Err(motivo) = gravar_no_mapa(&arquivo, chave, dir) {
        eprintln!("ShvIA: last-folder preference '{chave}' not saved: {motivo}");
    }
}

/// The read-modify-write itself, with no window, so the test batch can drive it in a temporary folder:
///
/// - **one lock** around the read, the change of one key and the write;
/// - **a missing file** starts a map with the first valid choice;
/// - **a valid map** (`{}` included, and one after a UTF-8 byte order mark) gets this one key, and keeps
///   every other key, known or not;
/// - **an existing file that is blank is left as it is, byte for byte** (1.46.26, J5 round 2). That covers
///   zero bytes, only spaces, tabs or line breaks, a lone byte order mark, or one followed by blanks. The
///   update stops before the atomic write, so no temporary file is created. Until a valid preference
///   exists, the dialog opens at the system's default;
/// - **a malformed, unreadable or non-object file is left as it is.** Nothing is written over what could
///   not be read;
/// - **the write replaces the file atomically** (`gravar_atomico`: a new file beside it, flushed, renamed
///   over it). A reader sees the old map or the new one, and a write that fails leaves the old file;
/// - **a folder whose path is not valid text is not saved** (1.47.8, D22). It would be stored approximated
///   (`U+FFFD` for each bad sequence), a path the next dialog cannot open. The check runs before the lock,
///   so the file is not read or touched, and the previous preference stays. A name that contains `�` as
///   real text is exact, and is saved as it is.
fn gravar_no_mapa(
    arquivo: &std::path::Path,
    chave: &str,
    dir: &std::path::Path,
) -> Result<(), String> {
    let Some(exato) = dir.to_str() else {
        return Err("not valid UTF-8 text; not saved, the previous preference stays".into());
    };
    let _trava = ULTIMAS_PASTAS.lock().unwrap_or_else(|e| e.into_inner());
    let mut mapa = match ler::<MapaDePastas>(arquivo) {
        Leitura::Valida(m) => m,
        Leitura::Ausente => MapaDePastas::new(),
        // An existing file with nothing but blanks (and maybe a BOM): not ours to replace.
        Leitura::Vazio => return Err("blank file; left as it is".into()),
        Leitura::Invalida => return Err("not a JSON object; left as it is".into()),
        Leitura::SemPermissao | Leitura::Falhou => {
            return Err("could not be read; left as it is".into());
        }
    };
    mapa.insert(chave.to_string(), serde_json::json!(exato));
    let texto = serde_json::to_string_pretty(&mapa).map_err(|e| e.to_string())?;
    gravar_atomico(arquivo, texto.as_bytes()).map_err(|e| format!("could not be replaced: {e}"))
}

pub(super) fn pick_folder(window: &WebviewWindow, req: String, v: &serde_json::Value) {
    use tauri_plugin_dialog::DialogExt;
    let win = window.clone();
    let mut dialogo = window.app_handle().dialog().file();
    // 1.45.1: the page may name the folder to open at, for "Autorizar esta pasta" (a project whose folder exists on
    // this computer but was never picked here). It only positions the dialog: nothing is authorized until the person
    // confirms a folder in it, and a name that is not a folder falls back to the last one picked.
    let inicio = v.get("inicio").and_then(|x| x.as_str()).map(PathBuf::from).filter(|p| p.is_dir());
    if let Some(dir) = inicio.or_else(|| ultima_pasta(window, "pasta")) {
        dialogo = dialogo.set_directory(dir);
    }
    dialogo.pick_folder(move |path| {
        // The person's cancel: nothing is authorized and no file is touched. `path: null` is what the
        // page has always read as a cancel; `canceled` (1.46.16) only says it outright.
        let Some(escolhido) = path.and_then(|p| p.into_path().ok()) else {
            reply(&win, &req, true, serde_json::json!({ "path": null, "canceled": true }));
            return;
        };
        // Keep the PARENT: whoever picked ~/x/TDAH almost always comes back to pick another project
        // in ~/x, not to enter TDAH again. Kept even when the authorization below fails, so a retry
        // opens where the person was. It is a convenience (`ultimas-pastas.json`) and authorizes nothing.
        // A parent whose path is not valid text is not saved (1.47.8): the previous preference stays.
        if let Some(pai) = escolhido.parent() {
            grava_ultima_pasta(&win, "pasta", pai);
        }
        // 🔴 THIS is where the Code mode fence grows, and only here (F-12): picking in the native
        // dialog is the person's gesture. No message from the page authorizes a folder. Since
        // 1.46.16 the page hears about the folder only once it is in the list on disk; a list that
        // could not be read or written answers `ok: false` with a `codigo` and a sentence
        // (`cerca/persistencia.rs`), and nothing on disk changed.
        // Since 1.47.8 (D22) the page hears the exact name or a refusal, never an approximation: `autorizar`
        // refuses a folder whose picked or real path is not valid text (`pasta_nome_nao_representavel`) before it
        // touches the list or the migration marker, and an `Ok` therefore always has a `to_str()`.
        match autorizar_pasta(&win, &escolhido) {
            Ok(()) => match escolhido.to_str() {
                Some(exato) => reply(&win, &req, true, serde_json::json!({ "path": exato })),
                None => reply(
                    &win,
                    &req,
                    false,
                    Falha::new(Arquivo::Pastas, Problema::NomeNaoRepresentavel).json("error"),
                ),
            },
            Err(falha) => reply(&win, &req, false, falha.json("error")),
        }
    });
}

/// Seletor de arquivos NATIVO para os anexos do chat (arquivos do projeto).
///
/// Existe porque o `<input type="file">` da WebView não deixa escolher a pasta
/// inicial — é decisão do navegador, e no WebKitGTK ela cai nos favoritos toda
/// vez. Aqui o diálogo é nosso, então abre onde você estava.
///
/// Devolve os BYTES em base64, não os caminhos: a página é quem tem a sessão
/// autenticada e faz o upload, e ela não enxerga o disco. Mesmo desenho do
/// `save_file`, na direção contrária.
///
/// Arquivo acima do teto do servidor (10 MB) sai em `skipped` em vez de derrubar
/// a seleção inteira — o resto do que foi escolhido continua valendo.
pub(super) fn pick_files(window: &WebviewWindow, req: String) {
    pick_files_titulo(window, req, None, None)
}

/// The same picker with a title of its own. The agent's `files.pick` (ADR-039) uses it to say
/// who is asking and why: the picker IS that command's consent, so it has to read as a request.
///
/// `limite` is the request's deadline (`aparelho` passes `inicio + teto`): past it the agent has
/// stopped waiting, and the selection must not reach the page. `preparar_selecao` checks it before each
/// file is read and after the last one, and the callback once more after serializing the reply, right
/// before handing it over. So a choice made in time that runs out while the files are being prepared
/// still answers `expirou`, once, with nothing of the selection in it. `None` for the page's own
/// attachments (`pick_files`), which have no deadline.
pub(super) fn pick_files_titulo(
    window: &WebviewWindow,
    req: String,
    titulo: Option<String>,
    limite: Option<std::time::Instant>,
) {
    use tauri_plugin_dialog::DialogExt;

    let win = window.clone();
    let mut dialogo = window.app_handle().dialog().file();
    if let Some(t) = titulo {
        dialogo = dialogo.set_title(t);
    }
    if let Some(dir) = ultima_pasta(window, "arquivos") {
        dialogo = dialogo.set_directory(dir);
    }
    dialogo.pick_files(move |paths| {
        // The person's cancel stays what it was, with or without a deadline.
        let Some(paths) = paths else {
            reply(&win, &req, true, serde_json::json!({ "files": [], "canceled": true }));
            return;
        };
        // The 30-file cap counts what the picker returned, as before.
        let caminhos: Vec<PathBuf> = paths
            .into_iter()
            .take(MAX_PICK_FILES)
            .filter_map(|fp| fp.into_path().ok())
            .collect();
        let ler = |p: &std::path::Path| ler_escolhido(p, MAX_PICK_BYTES);
        match preparar_selecao(caminhos, limite, std::time::Instant::now, ler) {
            SelecaoPreparada::Pronta { corpo, pasta, lidos } => {
                // The reply is serialized FIRST: up to 30 files of up to 10 MB become ~400 MB of base64
                // text, which takes time of its own. The deadline is checked once more after that, so
                // nothing but handing the reply over is left between the last check and the page.
                let js = resposta_js(&req, true, &corpo);
                drop(corpo);
                if limite.is_some_and(|l| std::time::Instant::now() > l) {
                    drop(js);
                    let momento = if lidos == 0 { MomentoDaLeitura::Antes } else { MomentoDaLeitura::Depois };
                    reply(&win, &req, false, falha_de_prazo(momento));
                    return;
                }
                enviar_resposta(&win, js);
                // Where the person was when they confirmed: the folder of the first named file. Remembered
                // only for a selection that was sent; an expired one leaves nothing behind, not even this.
                if let Some(pai) = pasta {
                    grava_ultima_pasta(&win, "arquivos", &pai);
                }
            }
            SelecaoPreparada::Expirou(momento) => reply(&win, &req, false, falha_de_prazo(momento)),
        }
    });
}

/// What a confirmed pick became: the reply to send, or a request that ran out on the way.
enum SelecaoPreparada {
    /// The success body (`files` + `skipped`), the folder to remember, and how many files were read
    /// (it picks the `expirou` sentence if the deadline passes while the reply is serialized).
    Pronta { corpo: serde_json::Value, pasta: Option<PathBuf>, lidos: usize },
    /// The deadline passed. Nothing of the selection travels with it: no name, no size, no byte.
    Expirou(MomentoDaLeitura),
}

/// When the deadline was found past. It only picks the sentence of the `expirou` answer, so that the
/// sentence stays true whatever had already been read on this machine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MomentoDaLeitura {
    /// Before the first file was read: the choice itself came too late, or nothing was named.
    Antes,
    /// Between two files: the rest was not read, and what was read is dropped.
    Durante,
    /// After the last file was prepared, before the reply: all of it is dropped.
    Depois,
}

/// Reads the picked files in order, the way the success reply carries them. The deadline (`limite`)
/// is checked at two points:
///
/// - **before each file's read starts**, so one past the deadline is never opened and the rest of the
///   selection stops there;
/// - **once more after the last file**: reading and encoding up to 30 files of up to 10 MB takes time,
///   and a selection finished late is dropped here and never leaves the desktop. That is the same rule
///   as a screen capture that finishes late (`aparelho.rs`). The caller checks one last time after
///   serializing the reply, right before handing it to the page.
///
/// Past the deadline, everything already prepared is dropped and the answer is one `Expirou`.
/// `limite: None` (the chat's own attachments) never expires, and the result is what it always was.
/// The size cap and the 30 files stay with `ler`/`MAX_PICK_FILES`. The clock (`agora`) and the reader
/// (`ler`) are parameters so this can be driven with made-up files and a controlled clock.
fn preparar_selecao(
    caminhos: Vec<PathBuf>,
    limite: Option<std::time::Instant>,
    agora: impl Fn() -> std::time::Instant,
    ler: impl Fn(&std::path::Path) -> Result<Vec<u8>, String>,
) -> SelecaoPreparada {
    use base64::Engine;

    let vencido = || limite.is_some_and(|l| agora() > l);
    let mut arquivos = Vec::new();
    let mut skipped: Vec<String> = Vec::new();
    let mut pasta: Option<PathBuf> = None;
    let mut lidos = 0usize;

    for path in caminhos.into_iter().take(MAX_PICK_FILES) {
        let nome = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        if nome.is_empty() {
            continue;
        }
        if vencido() {
            return SelecaoPreparada::Expirou(if lidos == 0 {
                MomentoDaLeitura::Antes
            } else {
                MomentoDaLeitura::Durante
            });
        }
        if pasta.is_none() {
            pasta = path.parent().map(std::path::Path::to_path_buf);
        }
        lidos += 1;
        match ler(&path) {
            Ok(bytes) => arquivos.push(serde_json::json!({
                "name": nome,
                "size": bytes.len(),
                "dataBase64": base64::engine::general_purpose::STANDARD.encode(&bytes),
            })),
            Err(motivo) => skipped.push(format!("{nome}: {motivo}")),
        }
    }

    if vencido() {
        return SelecaoPreparada::Expirou(if lidos == 0 {
            MomentoDaLeitura::Antes
        } else {
            MomentoDaLeitura::Depois
        });
    }
    SelecaoPreparada::Pronta {
        corpo: serde_json::json!({ "files": arquivos, "skipped": skipped }),
        pasta,
        lidos,
    }
}

/// The one `expirou` answer of a pick, with a sentence that is true for the moment the deadline was
/// found past. Only `erro` and `codigo`: nothing of the selection.
fn falha_de_prazo(momento: MomentoDaLeitura) -> serde_json::Value {
    let erro = match momento {
        MomentoDaLeitura::Antes => {
            "o pedido expirou antes de os arquivos serem lidos — nenhum arquivo foi lido e nada foi enviado"
        }
        MomentoDaLeitura::Durante => {
            "o pedido expirou durante a leitura dos arquivos — a leitura foi interrompida, o que já tinha sido lido foi descartado e nada foi enviado"
        }
        MomentoDaLeitura::Depois => {
            "o pedido expirou depois de os arquivos serem lidos — tudo foi descartado e nada foi enviado"
        }
    };
    serde_json::json!({ "erro": erro, "codigo": "expirou" })
}

#[cfg(test)]
mod tests {
    use super::sanitize_filename;

    /// O nome vem da PÁGINA. O diálogo escolhe a pasta; o campo do nome não pode
    /// reintroduzir caminho por cima dela.
    #[test]
    fn nome_de_arquivo_nunca_carrega_caminho() {
        assert_eq!(sanitize_filename("../../etc/passwd"), "passwd");
        assert_eq!(sanitize_filename("/tmp/imagem.png"), "imagem.png");
        assert_eq!(sanitize_filename(r"C:\Windows\x.png"), "x.png");
        // macOS: ":" tem herança de separador de path no Finder.
        assert_eq!(sanitize_filename("pasta:arquivo.png"), "pasta-arquivo.png");
    }

    #[test]
    fn nome_vazio_ou_so_pontos_vira_fallback() {
        assert_eq!(sanitize_filename(""), "arquivo");
        assert_eq!(sanitize_filename("   "), "arquivo");
        assert_eq!(sanitize_filename("..."), "arquivo");
        assert_eq!(sanitize_filename("/"), "arquivo");
    }

    #[test]
    fn nome_normal_passa_intacto() {
        assert_eq!(sanitize_filename("imagem-gerada-1.png"), "imagem-gerada-1.png");
        assert_eq!(sanitize_filename("shvia-1785032029.svg"), "shvia-1785032029.svg");
    }

    #[test]
    fn caracteres_de_controle_e_curinga_saem() {
        assert_eq!(sanitize_filename("a\nb*c?.png"), "abc.png");
        assert!(sanitize_filename(&"x".repeat(500)).len() <= 120);
    }

    /// 1.47.8 (D22): a folder whose path is not valid text is not remembered as the last folder, and the file that
    /// holds the previous preference is not even rewritten: same bytes, same mtime. Linux only, as in `tests_cerca`:
    /// the name is built from raw bytes.
    #[cfg(target_os = "linux")]
    #[test]
    fn pasta_que_nao_e_texto_nao_troca_a_ultima_pasta() {
        use std::os::unix::ffi::OsStrExt;
        let raiz =
            std::env::temp_dir().join(format!("shvia-ultimas-pastas-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&raiz);
        let pasta = raiz.join(std::ffi::OsStr::from_bytes(b"caf\xE9"));
        std::fs::create_dir_all(&pasta).unwrap();
        let arquivo = raiz.join("ultimas-pastas.json");
        std::fs::write(&arquivo, "{\n  \"pasta\": \"/x/anterior\"\n}").unwrap();
        let bytes = std::fs::read(&arquivo).unwrap();
        let mtime = std::fs::metadata(&arquivo).unwrap().modified().unwrap();

        assert!(super::gravar_no_mapa(&arquivo, "pasta", &pasta).is_err());
        assert_eq!(std::fs::read(&arquivo).unwrap(), bytes);
        assert_eq!(
            std::fs::metadata(&arquivo).unwrap().modified().unwrap(),
            mtime
        );
        let _ = std::fs::remove_dir_all(&raiz);
    }
}
