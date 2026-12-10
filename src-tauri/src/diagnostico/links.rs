//! Where a `shvia://` link would go on this Mac: the "Destino dos links shvia://" line of the
//! Diagnostics panel (J5, ADR-038).
//!
//! ## What it answers, and what it does not
//!
//! A `shvia://` link is handed by macOS to the app Launch Services picked for the scheme. With two
//! copies of ShvIA on a Mac (one in Aplicativos and an older one in Downloads, say), both carry the
//! same bundle identifier and both declare the scheme, and the link can land in the copy the person
//! is not using. Nothing on screen says so: the link "does nothing", or opens a window in another
//! version.
//!
//! This line asks macOS which application it **would** pick, through `NSWorkspace`'s read API
//! (`URLForApplicationToOpenURL:`), and compares that bundle with the one this process runs from.
//! **It never opens the URL and never changes the default application.** It does not prove the link
//! is received or what it does to the window: that is the J5 rehearsal, ADR-038's "How to check it".
//!
//! ## Why the bundle's location, not its identifier
//!
//! Two copies share the identifier. The comparison is by the bundle's canonical path on disk, and the
//! identifier only says whether the other bundle is ShvIA at all. A process that does not run from an
//! `.app` (a development build run from `target/`) has no bundle macOS could name, so its identity
//! cannot be confirmed, and the line says that instead of guessing.
//!
//! ## No personal path leaves the panel
//!
//! The value goes into the copyable report as it is. It names a location by kind (`/Applications`,
//! `~/Applications`, a mounted volume, a user folder, a temporary macOS location), never by path,
//! so the report can be pasted into a support message without the person's home folder in it.
//!
//! The decision is plain Rust, compiled on every platform so it can be tested anywhere. Only the
//! reading is macOS code, and only macOS shows the line.

use super::{Item, Veredito};

pub(super) const ROTULO: &str = "Destino dos links shvia://";

/// One application bundle, as macOS describes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Pacote {
    /// The bundle's path, canonical (symlinks resolved), for comparison only. Never shown.
    pub caminho: String,
    pub identificador: Option<String>,
    /// `CFBundleShortVersionString`, when the bundle has one.
    pub versao: Option<String>,
}

/// What macOS answered about the scheme's application.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Destino {
    App(Pacote),
    /// No application is registered for the scheme.
    Nenhum,
    /// The question could not be asked or answered; the reason is short and has no path.
    Indeterminado(String),
}

/// Whether `caminho` is a copy macOS runs through App Translocation: a quarantined app opened where
/// it was downloaded, which Gatekeeper runs from a randomised read-only mount in the per-user
/// temporary area, `$TMPDIR/AppTranslocation/<id>/d/<App>.app`. `$TMPDIR` lives under `/var/folders/`,
/// which is `/private/var/folders/` once the `/var` symlink is resolved. `canonico()` resolves it, and
/// its fallback, when the path cannot be resolved, keeps the path as macOS gave it.
///
/// Both the location of the target (`onde`) and the check of this copy (`item`) use this one test.
/// Until 1.47.7 both asked only whether the path contained `/AppTranslocation/`. A person's own folder
/// with that name (`~/Projetos/AppTranslocation/ShvIA.app`) then read as a temporary macOS location:
/// the copy running from it was never compared, so the panel never said «esta instalação», and
/// another copy there was named as temporary instead of «numa pasta do usuário». Now the name counts
/// only as a whole path component inside macOS's temporary area, never inside the home folder.
fn translocada(caminho: &str) -> bool {
    caminho
        .strip_prefix("/private/var/folders/")
        .or_else(|| caminho.strip_prefix("/var/folders/"))
        .is_some_and(|resto| resto.split('/').any(|parte| parte == "AppTranslocation"))
}

/// A location by kind. `home` is the person's home folder, used only to recognise it.
fn onde(caminho: &str, home: Option<&str>) -> &'static str {
    let home = home
        .map(|h| h.trim_end_matches('/'))
        .filter(|h| !h.is_empty());
    if translocada(caminho) {
        return "num local temporário do macOS";
    }
    if caminho.starts_with("/Applications/") {
        return "em /Applications";
    }
    if caminho.starts_with("/Volumes/") {
        return "num volume montado";
    }
    if let Some(h) = home {
        if caminho.starts_with(&format!("{h}/Applications/")) {
            return "em ~/Applications";
        }
        if caminho.starts_with(&format!("{h}/")) {
            return "numa pasta do usuário";
        }
    }
    "em outra pasta"
}

/// "versão 1.46.2, em /Applications", or just the location when there is no version.
fn descrever(p: &Pacote, home: Option<&str>) -> String {
    match &p.versao {
        Some(v) => format!("versão {v}, {}", onde(&p.caminho, home)),
        None => onde(&p.caminho, home).to_string(),
    }
}

/// What the system would open, in words, for the lines that cannot compare it with this copy.
fn o_que_abriria(destino: &Destino, id_do_shvia: &str, home: Option<&str>) -> String {
    match destino {
        Destino::App(p) if p.identificador.as_deref() == Some(id_do_shvia) => {
            format!(
                "o sistema abriria uma instalação do ShvIA ({})",
                descrever(p, home)
            )
        }
        Destino::App(p) => format!(
            "o sistema abriria outro aplicativo ({}{})",
            p.identificador
                .as_deref()
                .map(|i| format!("{i}, "))
                .unwrap_or_default(),
            descrever(p, home)
        ),
        Destino::Nenhum => "nenhum aplicativo registrado".to_string(),
        Destino::Indeterminado(motivo) => {
            format!("não foi possível consultar o sistema ({motivo})")
        }
    }
}

/// The panel line. `atual` is this process's bundle, `None` when it does not run from an `.app`;
/// `id_do_shvia` is the identifier this build was made with (`tauri.conf.json`).
pub(crate) fn item(
    atual: Option<&Pacote>,
    destino: &Destino,
    id_do_shvia: &str,
    home: Option<&str>,
) -> Item {
    const SO_LEITURA: &str =
        "Esta verificação só pergunta ao macOS: não abre o link e não muda o aplicativo padrão.";

    // A development build: no bundle, so nothing macOS names can be shown to be this copy.
    let Some(atual) = atual else {
        return Item::novo(
            ROTULO,
            Veredito::Aviso,
            format!(
                "build de desenvolvimento: não dá para confirmar se seria esta cópia · {}",
                o_que_abriria(destino, id_do_shvia, home)
            ),
            "Esta cópia não roda de um pacote .app, então o macOS não tem como indicá-la como destino. Para ensaiar os links, use um app empacotado.",
        );
    };

    // Run from a quarantined download, macOS moves the app to a temporary place, and the registered
    // copy is the one in the download folder: the paths differ even when it is the same app. Only a
    // real translocation (`translocada`) stops the comparison; a folder of the person's that happens
    // to be called AppTranslocation is compared like any other.
    if translocada(&atual.caminho) {
        return Item::novo(
            ROTULO,
            Veredito::Aviso,
            format!(
                "não foi possível determinar: esta cópia roda num local temporário do macOS · {}",
                o_que_abriria(destino, id_do_shvia, home)
            ),
            "Mova o ShvIA para a pasta Aplicativos e abra de lá; aí a comparação volta a valer.",
        );
    }

    match destino {
        Destino::App(p) if p.caminho == atual.caminho => Item::novo(
            ROTULO,
            Veredito::Ok,
            match &p.versao {
                Some(v) => format!("esta instalação (versão {v})"),
                None => "esta instalação".to_string(),
            },
            String::new(),
        ),
        Destino::App(p) if p.identificador.is_some() && p.identificador == atual.identificador => Item::novo(
            ROTULO,
            Veredito::Aviso,
            format!("outra instalação do ShvIA ({})", descrever(p, home)),
            format!(
                "Um link shvia:// abriria outra cópia do ShvIA, não esta. Com uma só cópia instalada, na pasta Aplicativos, os links chegam a ela. {SO_LEITURA}"
            ),
        ),
        Destino::App(p) => Item::novo(
            ROTULO,
            Veredito::Aviso,
            format!(
                "outra instalação: outro aplicativo ({}{})",
                p.identificador.as_deref().map(|i| format!("{i}, ")).unwrap_or_default(),
                descrever(p, home)
            ),
            format!("O macOS entregaria os links shvia:// a outro aplicativo, não ao ShvIA. {SO_LEITURA}"),
        ),
        Destino::Nenhum => Item::novo(
            ROTULO,
            Veredito::Aviso,
            "nenhum aplicativo registrado",
            format!("Um link shvia:// não abriria nada neste Mac. {SO_LEITURA}"),
        ),
        Destino::Indeterminado(motivo) => Item::novo(
            ROTULO,
            Veredito::Aviso,
            format!("não foi possível determinar ({motivo})"),
            format!("O macOS não respondeu à consulta. {SO_LEITURA}"),
        ),
    }
}

/// Reads this process's bundle and the application macOS would pick for `shvia://`.
///
/// Read API only: `NSWorkspace.URLForApplicationToOpenURL:` answers from Launch Services' registry
/// and opens nothing. It runs inside its own autorelease pool, because the Diagnostics menu may call
/// it from a thread that has none.
#[cfg(target_os = "macos")]
pub(crate) fn ler_no_macos() -> (Option<Pacote>, Destino) {
    use objc2::msg_send;
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2_foundation::{NSBundle, NSString, NSURL};

    fn canonico(caminho: &str) -> String {
        std::fs::canonicalize(caminho)
            .map(|p| p.to_string_lossy().into_owned())
            .unwrap_or_else(|_| caminho.trim_end_matches('/').to_string())
    }

    // A bundle counts only when it is an `.app`: a bare executable's "main bundle" is its folder.
    fn pacote(b: &NSBundle) -> Option<Pacote> {
        let caminho = b.bundleURL().path()?.to_string();
        if !caminho.trim_end_matches('/').ends_with(".app") {
            return None;
        }
        let chave = NSString::from_str("CFBundleShortVersionString");
        let versao = b
            .objectForInfoDictionaryKey(&chave)
            .and_then(|o| o.downcast_ref::<NSString>().map(|s| s.to_string()))
            .filter(|s| !s.is_empty());
        Some(Pacote {
            caminho: canonico(&caminho),
            identificador: b.bundleIdentifier().map(|s| s.to_string()),
            versao,
        })
    }

    autoreleasepool(|_| {
        let atual = pacote(&NSBundle::mainBundle());

        let Some(classe) = AnyClass::get(c"NSWorkspace") else {
            return (
                atual,
                Destino::Indeterminado("NSWorkspace indisponível".into()),
            );
        };
        // SAFETY: `+[NSWorkspace sharedWorkspace]` takes no arguments and returns the shared
        // instance (+0, retained here by `Retained`).
        let ws: Option<Retained<AnyObject>> = unsafe { msg_send![classe, sharedWorkspace] };
        let Some(ws) = ws else {
            return (
                atual,
                Destino::Indeterminado("NSWorkspace não respondeu".into()),
            );
        };
        let consulta = NSString::from_str(&format!("{}://", crate::esquema::ESQUEMA));
        let Some(url) = NSURL::URLWithString(&consulta) else {
            return (
                atual,
                Destino::Indeterminado("URL de consulta recusada".into()),
            );
        };
        // SAFETY: `-[NSWorkspace URLForApplicationToOpenURL:]` takes an `NSURL` and returns the
        // application's file URL, or nil when none is registered (+0). It only reads.
        let app: Option<Retained<NSURL>> =
            unsafe { msg_send![&*ws, URLForApplicationToOpenURL: &*url] };

        let destino = match app {
            None => Destino::Nenhum,
            Some(app_url) => match NSBundle::bundleWithURL(&app_url).and_then(|b| pacote(&b)) {
                Some(p) => Destino::App(p),
                None => match app_url.path() {
                    Some(c) => Destino::App(Pacote {
                        caminho: canonico(&c.to_string()),
                        identificador: None,
                        versao: None,
                    }),
                    None => Destino::Indeterminado("destino sem caminho de arquivo".into()),
                },
            },
        };
        (atual, destino)
    })
}
