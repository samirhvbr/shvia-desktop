//! The quick window: a global shortcut shows a small ShvIA chat over any app (1.10.0, ADR-038).
//!
//! ## What it is
//!
//! A second kind of window, labelled [`JANELA`], that loads the same chat page as the others —
//! the shell has no chat of its own (ADR-002), so the quick window is the ShvIA page in a small
//! frame that floats above the other apps. The shortcut toggles it; closing it hides it. It is
//! created once and kept, so the conversation in it is still there the next time.
//!
//! ## What was taken from OpenClaw, and what was not
//!
//! OpenClaw's Quick Chat (`apps/macos/Sources/OpenClaw/QuickChatController.swift`) is a native
//! panel. From it: the window appears on the screen the pointer is on, centered, its top at 22 %
//! of the visible area (`QuickChatPlacement.swift`); the shortcut toggles; it hides, it is not
//! destroyed. Not taken, because our window holds a web page and theirs is native:
//!
//! - **It does not hide when it loses focus.** The page opens the native file picker to attach a
//!   file, and that takes the focus; the window would vanish mid-attach.
//! - **Escape is the page's.** It closes the page's own dialogs; hiding on it would take the
//!   window away from someone closing a menu.
//!
//! ## The shortcut
//!
//! Chosen from a short list in the tray menu, never typed: a recorder is a screen of its own,
//! and the list covers the chords that are free on the three systems. The default,
//! `Ctrl+Shift+Espaço` (`⌘⇧Espaço` on macOS), is bound by none of them out of the box;
//! `Alt+Espaço` is Windows' window menu and GNOME's, so it is offered, not chosen.
//!
//! A chord another program already holds fails to register. That is reported where the choice
//! is made — the tray says so next to it — and the app starts anyway: a missing shortcut is a
//! degradation, not a reason to stay closed.
//!
//! On **Wayland** there is no global shortcut for an app to take (the protocol does not have
//! one; the plugin grabs through XWayland, which only sees keys while an X11 app has focus).
//! The way there is the system's own shortcut settings, bound to `xdg-open shvia://rapida`
//! (`esquema.rs`), and the tray says that instead of pretending.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// The quick window's label. Every place that counts or picks "the app's windows" leaves it out
/// ([`normais`]): it is hidden most of the time, and a hidden window chosen as "the main one" is
/// a click on the tray that shows nothing.
pub const JANELA: &str = "rapida";

const PREFS_FILE: &str = "janela-rapida.json";

/// Size of the quick window, in logical pixels. Narrow enough to sit over the work, tall enough
/// for SHVIA-WEB's compact layout to show a conversation and its composer.
pub const LARGURA: f64 = 520.0;
pub const ALTURA: f64 = 680.0;

/// The chords the tray offers. `id` is what is stored, so a label can change without losing
/// anyone's choice; `acelerador` is the plugin's syntax.
pub struct Opcao {
    pub id: &'static str,
    pub acelerador: &'static str,
    pub rotulo: &'static str,
}

pub const OPCOES: &[Opcao] = &[
    Opcao {
        id: "ctrl-shift-espaco",
        acelerador: "CommandOrControl+Shift+Space",
        rotulo: if cfg!(target_os = "macos") { "⌘⇧Espaço" } else { "Ctrl+Shift+Espaço" },
    },
    Opcao {
        id: "ctrl-alt-espaco",
        acelerador: "CommandOrControl+Alt+Space",
        rotulo: if cfg!(target_os = "macos") { "⌘⌥Espaço" } else { "Ctrl+Alt+Espaço" },
    },
    Opcao {
        id: "alt-espaco",
        acelerador: "Alt+Space",
        rotulo: if cfg!(target_os = "macos") { "⌥Espaço" } else { "Alt+Espaço" },
    },
];

/// Stored when the person turned the shortcut off.
pub const DESLIGADO: &str = "desligado";

/// The stored choice, read the way `tray::Prefs` is: a missing, unreadable or unknown value is
/// the default, never "off". Turning the shortcut off is only ever the person's own click.
pub fn escolha_do_json(v: &serde_json::Value) -> &'static str {
    match v.get("atalho").and_then(|x| x.as_str()) {
        Some(DESLIGADO) => DESLIGADO,
        Some(id) => OPCOES.iter().find(|o| o.id == id).map_or(OPCOES[0].id, |o| o.id),
        None => OPCOES[0].id,
    }
}

fn prefs_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join(PREFS_FILE))
}

pub fn escolha(app: &AppHandle) -> &'static str {
    let v = prefs_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or(serde_json::Value::Null);
    escolha_do_json(&v)
}

fn gravar_escolha(app: &AppHandle, id: &str) {
    let Some(path) = prefs_path(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(path, serde_json::json!({ "atalho": id }).to_string());
}

/// Why the shortcut is not working right now, for the tray to show. `None` = registered, or
/// turned off on purpose.
static FALHA: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

pub fn falha() -> Option<String> {
    FALHA.lock().ok().and_then(|g| g.clone())
}

/// Registers the stored chord (and only it). Called at startup and after every choice in the
/// tray. Never fails the caller: the outcome goes to [`falha`].
pub fn aplicar_atalho(app: &AppHandle) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let id = escolha(app);
    let resultado = match OPCOES.iter().find(|o| o.id == id) {
        None => Ok(()),
        Some(o) => gs.register(o.acelerador).map_err(|e| e.to_string()),
    };
    if let Ok(mut g) = FALHA.lock() {
        *g = resultado.err();
    }
}

/// The tray's choice. Returns the error when the chord could not be registered, so the tray can
/// say it right where the person clicked.
pub fn escolher(app: &AppHandle, id: &str) -> Option<String> {
    gravar_escolha(app, id);
    aplicar_atalho(app);
    falha()
}

/// The plugin's handler. Only one chord is ever registered, so any press is the toggle.
/// `Pressed` only: the release of the same keys would toggle it straight back.
pub fn ao_atalho(app: &AppHandle, _atalho: &Shortcut, estado: ShortcutState) {
    if estado == ShortcutState::Pressed {
        alternar(app);
    }
}

/// Is this session one where no app can take a global shortcut?
pub fn sessao_wayland() -> bool {
    cfg!(target_os = "linux") && std::env::var_os("WAYLAND_DISPLAY").is_some()
}

/// What the shortcut (or `shvia://rapida`) does, from the window's state. Pure, so the four
/// cases are tested.
#[derive(Debug, PartialEq, Eq)]
pub enum Acao {
    /// No quick window yet: create it, place it and show it.
    Criar,
    /// Hidden or minimized: place it on the pointer's screen and show it.
    Mostrar,
    /// On screen behind another app: bring it forward. Hiding here would make the first press
    /// after clicking elsewhere look like it did nothing.
    Focar,
    /// On screen and in front: the person pressed it to put it away.
    Esconder,
}

pub fn decidir(existe: bool, visivel: bool, minimizada: bool, focada: bool) -> Acao {
    match (existe, visivel && !minimizada, focada) {
        (false, _, _) => Acao::Criar,
        (true, false, _) => Acao::Mostrar,
        (true, true, false) => Acao::Focar,
        (true, true, true) => Acao::Esconder,
    }
}

/// Where the window goes on a screen, in physical pixels: centered, its top at 22 % of the
/// screen's height (OpenClaw's `QuickChatPlacement.swift`), pulled up if it would pass the
/// bottom, never above the top.
pub fn posicao(tela_pos: (i32, i32), tela_tam: (u32, u32), janela: (u32, u32)) -> (i32, i32) {
    let (tx, ty) = tela_pos;
    let (tw, th) = (tela_tam.0 as i64, tela_tam.1 as i64);
    let (jw, jh) = (janela.0 as i64, janela.1 as i64);
    let x = tx as i64 + (tw - jw).max(0) / 2;
    let topo = th * 22 / 100;
    let y = ty as i64 + topo.min((th - jh).max(0));
    (x as i32, y as i32)
}

/// The size to center with. GTK learns the frame when the window is first shown: until then the
/// outer size is 0 x 0, and the window opened with its left edge on the middle of the screen. The
/// inner size is right from the start.
fn size_to_place(outer: PhysicalSize<u32>, inner: PhysicalSize<u32>) -> (u32, u32) {
    (outer.width.max(inner.width), outer.height.max(inner.height))
}

/// Toggles the quick window. The shortcut, `shvia://rapida` and the tray all come here.
pub fn alternar(app: &AppHandle) {
    let janela = app.get_webview_window(JANELA);
    let acao = match &janela {
        None => decidir(false, false, false, false),
        Some(w) => decidir(
            true,
            w.is_visible().unwrap_or(false),
            w.is_minimized().unwrap_or(false),
            w.is_focused().unwrap_or(false),
        ),
    };
    match (acao, janela) {
        (Acao::Criar, _) => match criar(app) {
            Ok(w) => mostrar(app, &w),
            Err(e) => eprintln!("ShvIA: não foi possível abrir a janela rápida: {e}"),
        },
        (Acao::Mostrar, Some(w)) => mostrar(app, &w),
        (Acao::Focar, Some(w)) => {
            let _ = w.set_focus();
        }
        (Acao::Esconder, Some(w)) => {
            let _ = w.hide();
        }
        _ => {}
    }
}

fn criar(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let destino = crate::esquema::caminho_da_casca("/chat");
    crate::build_shvia_window(app, JANELA, WebviewUrl::App(destino.into()))
}

/// Places it on the screen the pointer is on, then shows and focuses it. The screen is read at
/// every show, not at creation: with two monitors, the window comes to where the person is.
fn mostrar(app: &AppHandle, w: &WebviewWindow) {
    let tela = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten())
        .or_else(|| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    if let (Some(m), Ok(outer), Ok(inner)) = (tela, w.outer_size(), w.inner_size()) {
        let area = m.work_area();
        let (x, y) = posicao(
            (area.position.x, area.position.y),
            (area.size.width, area.size.height),
            size_to_place(outer, inner),
        );
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
    let _ = w.unminimize();
    let _ = w.show();
    let _ = w.set_focus();
}

/// The app's own windows: every ShvIA window except the quick one, and never the agent's browser
/// (`code_bridge::AGENT_BROWSER_WINDOW`, ADR-042).
///
/// Everything that counts or picks "the app's windows" asks here: the tray's "Abrir o ShvIA", the
/// macOS Dock and a second start of the app (all three through `tray::mostrar`), the "Sobre" and
/// "Diagnóstico" menu items, the "last window closes to the tray" rule and the cleanup of the quick
/// window. The agent's window holds a third-party page. Until 1.45.5 it counted here, so "Sobre"
/// and "Diagnóstico" could be written into that page (build, versions, server address, install
/// path), the tray and a second start could bring it up in place of ShvIA, and closing the last
/// ShvIA window while it was open did not hide that window in the tray.
pub fn normais(app: &AppHandle) -> Vec<WebviewWindow> {
    own_windows(app.webview_windows())
}

/// The rule of [`normais`], over labels, so a test runs it without an app.
fn own_windows<W>(windows: impl IntoIterator<Item = (String, W)>) -> Vec<W> {
    windows
        .into_iter()
        .filter(|(label, _)| label != JANELA && label != crate::code_bridge::AGENT_BROWSER_WINDOW)
        .map(|(_, w)| w)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_four_states_of_the_toggle() {
        assert_eq!(decidir(false, false, false, false), Acao::Criar);
        assert_eq!(decidir(true, false, false, false), Acao::Mostrar);
        assert_eq!(decidir(true, true, true, true), Acao::Mostrar, "minimized counts as hidden");
        assert_eq!(decidir(true, true, false, false), Acao::Focar);
        assert_eq!(decidir(true, true, false, true), Acao::Esconder);
    }

    #[test]
    fn it_sits_centered_with_its_top_at_22_percent() {
        assert_eq!(posicao((0, 0), (1920, 1080), (520, 680)), (700, 237));
        assert_eq!(posicao((0, 0), (1366, 768), (520, 680)), (423, 88), "pulled up, bottom on screen");
    }

    #[test]
    fn it_is_centered_before_the_frame_is_known_too() {
        let inner = PhysicalSize::new(520, 680);
        assert_eq!(size_to_place(PhysicalSize::new(0, 0), inner), (520, 680), "Linux, never shown");
        assert_eq!(size_to_place(PhysicalSize::new(522, 717), inner), (522, 717), "with its frame");
    }

    #[test]
    fn a_second_monitor_is_offset_by_its_own_origin() {
        assert_eq!(posicao((1920, 0), (2560, 1440), (1040, 1360)), (1920 + 760, 80));
        assert_eq!(posicao((-1280, -200), (1280, 1024), (520, 680)), (-1280 + 380, -200 + 225));
    }

    #[test]
    fn a_window_larger_than_the_screen_starts_at_its_corner() {
        assert_eq!(posicao((0, 0), (400, 300), (520, 680)), (0, 0));
    }

    #[test]
    fn the_stored_choice_falls_back_to_the_default_never_to_off() {
        let d = OPCOES[0].id;
        assert_eq!(escolha_do_json(&serde_json::Value::Null), d);
        assert_eq!(escolha_do_json(&serde_json::json!({})), d);
        assert_eq!(escolha_do_json(&serde_json::json!({"atalho": "f13"})), d, "an id this version does not know");
        assert_eq!(escolha_do_json(&serde_json::json!({"atalho": 3})), d);
        assert_eq!(escolha_do_json(&serde_json::json!({"atalho": "desligado"})), DESLIGADO);
        assert_eq!(escolha_do_json(&serde_json::json!({"atalho": "alt-espaco"})), "alt-espaco");
    }

    /// Every chord in the list parses: a typo here would be a tray option that silently
    /// registers nothing.
    #[test]
    fn every_offered_chord_parses() {
        for o in OPCOES {
            assert!(o.acelerador.parse::<Shortcut>().is_ok(), "{}", o.acelerador);
        }
        let ids: std::collections::HashSet<_> = OPCOES.iter().map(|o| o.id).collect();
        assert_eq!(ids.len(), OPCOES.len(), "two options share an id");
        assert!(!ids.contains(&DESLIGADO));
    }

    /// Neither the quick window nor the agent's browser is one of "the app's windows" (1.45.5,
    /// ADR-042). The agent's window holds a third-party page, and "Sobre" and "Diagnóstico" write
    /// the build, the versions, the server address and the install path into the window they pick.
    ///
    /// The rule runs on labels. The rest is a SOURCE check, declared as such, because a unit test
    /// cannot start the app or open a menu: `normais` is that rule over the app's windows, both
    /// menu items pick their window from `normais` and show it before their `eval` (the pick can
    /// be ShvIA's window hidden in the tray, and `set_focus` does not show a hidden window), and a
    /// second start goes through `tray::mostrar`, which rebuilds `main` when the agent's window is
    /// the only one left.
    #[test]
    fn the_agents_browser_and_the_quick_window_are_not_the_apps_windows() {
        let open = [
            ("main".to_string(), "main"),
            (JANELA.to_string(), "quick"),
            (crate::code_bridge::AGENT_BROWSER_WINDOW.to_string(), "agent's browser"),
            ("win-2".to_string(), "second"),
        ];
        assert_eq!(own_windows(open), ["main", "second"]);

        // Comment lines out, so a comment that names the right call cannot pass for it.
        fn code(source: &str) -> String {
            let source = source.split("#[cfg(test)]").next().unwrap_or(source);
            source.lines().filter(|l| !l.trim_start().starts_with("//")).collect::<Vec<_>>().join("\n")
        }
        fn after<'a>(source: &'a str, mark: &str) -> &'a str {
            let i = source.find(mark).unwrap_or_else(|| panic!("{mark:?} moved: update this ruler"));
            &source[i + mark.len()..]
        }
        fn before<'a>(source: &'a str, mark: &str) -> &'a str {
            &source[..source.find(mark).unwrap_or_else(|| panic!("{mark:?} is gone: update this ruler"))]
        }

        let rapida = code(include_str!("rapida.rs"));
        assert!(
            before(after(&rapida, "pub fn normais("), "\n}").contains("own_windows(app.webview_windows())"),
            "`normais` no longer applies `own_windows` to the app's windows"
        );

        let lib = code(include_str!("lib.rs"));
        let diagnostico = code(include_str!("diagnostico.rs"));
        let about = before(after(&lib, "\"about\" => {"), ".eval(&js)");
        let diagnostics_arm = before(after(&lib, "\"diagnostics\" => {"), " => {");
        let abrir = before(after(&diagnostico, "pub fn abrir("), ".eval(&js)");
        assert!(diagnostics_arm.contains("diagnostico::abrir(&app)"), "the Diagnóstico item no longer opens `diagnostico::abrir`");
        for (item, choice) in [("Sobre", about), ("Diagnóstico", abrir)] {
            assert!(choice.contains("rapida::normais(app)"), "{item} no longer picks its window from `rapida::normais`");
            assert!(!choice.contains("webview_windows"), "{item} picks from every window again, the agent's browser included");
            assert!(choice.contains(".show()"), "{item} no longer shows its window: hidden in the tray, it gets the modal unseen");
        }
        let second_start = before(after(&lib, "tauri_plugin_single_instance::init("), "}));");
        assert!(
            second_start.contains("tray::mostrar(&handle)"),
            "a second start no longer goes through `tray::mostrar`: with only the agent's window left, it brings nothing up"
        );
        // Neither may touch a window from the D-Bus thread that brings it on Linux: the app froze
        // when it was quitting at that moment (see the comment at `on_open_url`).
        for (what, arrival) in [("a second start", second_start), ("a link", before(after(&lib, ".on_open_url("), "});"))] {
            assert!(arrival.contains(".run_on_main_thread("), "{what} no longer goes to the main thread");
        }
    }
}
