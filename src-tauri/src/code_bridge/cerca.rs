//! The Code mode fence (F-12, ADR-031): the folders the PERSON picked in a native dialog, and
//! nothing else. Every arm of `handle_message` that reads the disk or starts a process asks
//! `pasta_autorizada` first. Also the device-local project→folder bindings. Split out of
//! `code_bridge.rs` in 1.6.41. How both files are read and written (and what a failure answers)
//! is in `cerca/persistencia.rs` (F07/D22, 1.46.16).

use super::*;

// `pub(super)` since 1.46.25: the dialogs' last-folder preference (`dialogos.rs`) reads with `ler` and
// replaces its file with `gravar_atomico`, the same reader and writer as the fence's two files.
pub(super) mod persistencia;
use persistencia::{Arquivo, Falha, Locais, Problema};

// 🔴 **Finding F-12 of the 01/09/2026 review.** The bridge's file actions (`listTree`,
// `readFile`, `gitStatus`, `gitDiff`, `spawn`) confined their target inside a `path` the page
// itself sent in the message. `read_file` required the file to be inside `path`, and `path`
// came from whoever was asking, so `readFile('/', '/etc/passwd')` passed, and so did `listTree('/')`.
//
// The capability token closes an **iframe**, not the page: an XSS in SHVIA-WEB (whose CSP starts
// off) or a compromised third-party asset runs IN the origin that holds the token. `spawn`
// itself recognizes that actor and validates the `url` for it; the same message, in the same
// handler, read any file on disk and returned its content in `_reply`.
//
// The fence now comes from a **gesture**: only the native dialog (`pick_folder`) authorizes a
// folder. The page can ask for anything; if it is not on the list, it does not open.
//
// ⚠️ **Migration, and what it costs:** installations from before the fence already had folders
// bound in `modo-code-bindings.json`, written by the page in answer to a real `pickFolder`.
// Without seeding the list from them, everyone would lose the binding and pick the folder again.
// The seeding happens **once**, and what it inherits is what was there before the fence. After
// that, only the dialog adds. The residue is narrow and written down: an installation already
// compromised before the fence keeps what it wrote, in exchange for not breaking those who were
// never attacked. Since 1.46.16 "once" is enforced on evidence: the list must be MISSING (not
// blank, malformed or unreadable), the bindings must parse, and a marker written beside the list
// closes the migration for good (`persistencia::semente_se_elegivel`).

/// The three files, in the app's configuration folder. `None` when the OS gives no such folder.
fn locais(window: &WebviewWindow) -> Option<Locais> {
    let dir = window.app_handle().path().app_config_dir().ok()?;
    Some(Locais::em(&dir))
}

/// The authorized folders. A list that cannot be read is a [`Falha`], never an empty list and never
/// the legacy seed: the caller refuses and says why.
pub(super) fn pastas_autorizadas(window: &WebviewWindow) -> Result<Vec<PathBuf>, Falha> {
    let locais = locais(window).ok_or(Falha::new(Arquivo::Pastas, Problema::LeituraFalhou))?;
    persistencia::lista(&locais)
}

/// Adds a folder to the fence. **Only the native dialog calls this**: it is the gesture. `Ok` only
/// once the folder is in the list on disk; a failure leaves the list as it was.
pub(super) fn autorizar_pasta(window: &WebviewWindow, dir: &std::path::Path) -> Result<(), Falha> {
    let locais = locais(window).ok_or(Falha::new(Arquivo::Pastas, Problema::GravacaoFalhou))?;
    persistencia::autorizar(&locais, dir)
}

/// The decision, kept apart from IO so it can be proved without a window: the target is the
/// base itself or is **inside** it.
///
/// `Path::starts_with` compares **components**, not text, so `/x/projeto2` does not fall inside
/// `/x/projeto`, which is the hole a string-prefix comparison would have.
pub(super) fn dentro_de_alguma(alvo: &std::path::Path, bases: &[PathBuf]) -> bool {
    bases.iter().any(|base| alvo == base || alvo.starts_with(base))
}

/// Is the requested folder inside an authorized one? Compares **canonical** paths, so a symlink or
/// `..` does not get around it.
///
/// The list is read before the target is resolved: with a list that cannot be read, every target
/// gets the same failure, whether it exists or not, so the answer is no file-system oracle.
pub(super) fn pasta_autorizada(window: &WebviewWindow, path: &str) -> Result<bool, Falha> {
    if path.is_empty() {
        return Ok(false);
    }
    let bases: Vec<PathBuf> = pastas_autorizadas(window)?
        .into_iter()
        .filter_map(|p| std::fs::canonicalize(p).ok())
        .collect();
    let Ok(alvo) = std::fs::canonicalize(path) else {
        return Ok(false);
    };
    Ok(dentro_de_alguma(&alvo, &bases))
}

/// The fence check of the folder panel's arms, as the reply body they send on refusal: outside the
/// list → [`fora_da_cerca`]; the list could not be read → that failure (`Falha::recusa_da_cerca`).
pub(super) fn cercar(window: &WebviewWindow, path: &str) -> Result<(), serde_json::Value> {
    match pasta_autorizada(window, path) {
        Ok(true) => Ok(()),
        Ok(false) => Err(fora_da_cerca()),
        Err(falha) => Err(falha.recusa_da_cerca("erro")),
    }
}

/// The one answer for a request outside the fence. It does not say whether the path exists: the
/// page does not need to know, and answering "does not exist" differently from "not authorized"
/// would be a file-system oracle for whoever is already asking for what it should not.
pub(super) fn fora_da_cerca() -> serde_json::Value {
    serde_json::json!({
        "ok": false,
        "erro": "pasta não autorizada — escolha a pasta do projeto pelo botão do app",
        "codigo": "pasta_nao_autorizada",
    })
}

// ── project→folder binding (this device's config) ───────────────────────────

/// One project's binding. A file that cannot be read is a [`Falha`], not "no binding".
pub(super) fn vinculo(window: &WebviewWindow, projeto: &str) -> Result<Option<String>, Falha> {
    let locais = locais(window).ok_or(Falha::new(Arquivo::Vinculos, Problema::LeituraFalhou))?;
    persistencia::vinculo(&locais, projeto)
}

/// Records `projeto → pasta`. The caller has checked the fence for a non-empty `pasta`. `Ok` only
/// once the binding is on disk.
pub(super) fn vincular(window: &WebviewWindow, projeto: &str, pasta: &str) -> Result<(), Falha> {
    let locais = locais(window).ok_or(Falha::new(Arquivo::Vinculos, Problema::GravacaoFalhou))?;
    persistencia::vincular(&locais, projeto, pasta)
}


/// A cerca do Modo Code (F-12): o que decide é a lista de pastas que o usuário escolheu no
/// diálogo nativo, e a comparação é por componente de caminho CANÔNICO.
#[cfg(test)]
mod tests_cerca {
    use super::dentro_de_alguma;
    use std::path::PathBuf;

    fn sandbox() -> PathBuf {
        use std::sync::atomic::{AtomicUsize, Ordering};
        static N: AtomicUsize = AtomicUsize::new(0);
        let id = N.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("shvia-cerca-{}-{id}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("projeto/sub")).unwrap();
        std::fs::create_dir_all(dir.join("projeto2")).unwrap();
        std::fs::create_dir_all(dir.join("outro")).unwrap();
        std::fs::canonicalize(dir).unwrap()
    }

    #[test]
    fn autoriza_a_pasta_escolhida_e_o_que_esta_dentro() {
        let raiz = sandbox();
        let bases = vec![raiz.join("projeto")];
        assert!(dentro_de_alguma(&raiz.join("projeto"), &bases));
        assert!(dentro_de_alguma(&raiz.join("projeto/sub"), &bases));
    }

    #[test]
    fn recusa_o_que_esta_fora() {
        let raiz = sandbox();
        let bases = vec![raiz.join("projeto")];
        for fora in [raiz.join("outro"), raiz.clone(), PathBuf::from("/"), PathBuf::from("/etc")] {
            assert!(!dentro_de_alguma(&fora, &bases), "deveria recusar: {}", fora.display());
        }
    }

    /// O furo que uma comparação por prefixo de STRING teria: `/x/projeto2` começa com
    /// `/x/projeto`. `Path::starts_with` compara componentes e não cai nessa.
    #[test]
    fn vizinho_com_nome_parecido_nao_entra() {
        let raiz = sandbox();
        let bases = vec![raiz.join("projeto")];
        assert!(!dentro_de_alguma(&raiz.join("projeto2"), &bases));
    }

    #[test]
    fn sem_nenhuma_pasta_autorizada_nada_passa() {
        let raiz = sandbox();
        assert!(!dentro_de_alguma(&raiz.join("projeto"), &[]));
    }

    /// `..` e symlink são resolvidos ANTES de comparar (o `pasta_autorizada` canonicaliza);
    /// aqui se prova que a decisão, recebendo o caminho já resolvido, não se deixa enganar.
    #[test]
    fn travessia_resolvida_nao_entra() {
        let raiz = sandbox();
        let bases = vec![raiz.join("projeto")];
        let escapou = std::fs::canonicalize(raiz.join("projeto/sub/../../outro")).unwrap();
        assert!(!dentro_de_alguma(&escapou, &bases));
    }

    // ── names that are not valid text (1.47.8, D22) ──────────────────────────
    //
    // Linux only: the names are built from raw bytes, which Linux accepts and APFS refuses (so on macOS the
    // folder could not even be created), and Windows names are not bytes.

    /// A folder named with bytes that are not UTF-8. Until 1.47.8 `to_string_lossy` stored it as `caf�`, a path
    /// that names another folder or none, and the fence then opened whatever had that name.
    #[cfg(target_os = "linux")]
    fn pasta_com_nome_que_nao_e_texto(raiz: &std::path::Path) -> PathBuf {
        use std::os::unix::ffi::OsStrExt;
        let p = raiz.join(std::ffi::OsStr::from_bytes(b"caf\xE9"));
        std::fs::create_dir_all(&p).unwrap();
        p
    }

    /// A configuration folder whose list already holds one folder, so "unchanged" is visible.
    #[cfg(target_os = "linux")]
    fn configuracao(raiz: &std::path::Path) -> (PathBuf, super::persistencia::Locais) {
        let config = raiz.join("config");
        std::fs::create_dir_all(&config).unwrap();
        let locais = super::persistencia::Locais::em(&config);
        super::persistencia::autorizar(&locais, &raiz.join("projeto")).unwrap();
        (config, locais)
    }

    /// Every file in the configuration folder with its bytes: the list, the migration marker, a stray temporary.
    #[cfg(target_os = "linux")]
    fn arquivos(config: &std::path::Path) -> Vec<(std::ffi::OsString, Vec<u8>)> {
        let mut v: Vec<_> = std::fs::read_dir(config)
            .unwrap()
            .flatten()
            .map(|e| (e.file_name(), std::fs::read(e.path()).unwrap()))
            .collect();
        v.sort();
        v
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn nome_que_nao_e_texto_e_recusado_sem_tocar_a_configuracao() {
        let raiz = sandbox();
        let (config, locais) = configuracao(&raiz);
        let antes = arquivos(&config);
        let pasta = pasta_com_nome_que_nao_e_texto(&raiz);
        let recusa = super::persistencia::autorizar(&locais, &pasta).unwrap_err();
        assert_eq!(recusa.codigo(), "pasta_nome_nao_representavel");
        assert_eq!(arquivos(&config), antes);
    }

    /// The real path is what the list keeps: a link with a valid name that leads to such a folder is refused too.
    #[cfg(target_os = "linux")]
    #[test]
    fn link_valido_para_pasta_que_nao_e_texto_e_recusado() {
        let raiz = sandbox();
        let (config, locais) = configuracao(&raiz);
        let link = raiz.join("link-valido");
        std::os::unix::fs::symlink(pasta_com_nome_que_nao_e_texto(&raiz), &link).unwrap();
        let antes = arquivos(&config);
        let recusa = super::persistencia::autorizar(&locais, &link).unwrap_err();
        assert_eq!(recusa.codigo(), "pasta_nome_nao_representavel");
        assert_eq!(arquivos(&config), antes);
    }
}
