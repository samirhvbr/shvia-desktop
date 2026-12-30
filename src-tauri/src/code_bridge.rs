//! Ponte nativa do **Modo Code** (F2). Expõe ao ShvIA web (página remota) o que
//! só o desktop pode fazer: spawnar o `anna --json` como **sidecar** na pasta do
//! projeto, conversar por stdin/stdout (NDJSON), escolher pasta e guardar o
//! vínculo projeto→pasta.
//!
//! Postura de menor privilégio (ADR-001): **não** usa comando/IPC Tauri. O canal
//! page→Rust é o **message-handler nativo do WebView**, que muda por SO:
//! `window.webkit.messageHandlers.shviaCode` no WebKit (Linux/macOS) e
//! `window.chrome.webview` no WebView2 (Windows). Rust→page é sempre `eval`. O
//! transporte é registrado por SO — `configure_linux_webview` (WebKitGTK),
//! `macos_ipc::install` (WKWebView) e `windows_ipc::install` (WebView2) —, mas a
//! lógica aqui é agnóstica de SO: todos chamam `handle_message`. Sem handler
//! (ex.: mobile) o shim não define `window.__shviaDesktop`, então o web esconde
//! o Modo Code (fail-safe).
//!
//! Protocolo NDJSON do `anna`: `SHVIA-CODE/docs/embedding.md`.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_notification::NotificationExt;

// 1.6.41: the bridge is split by subject. This file keeps the dispatch (`handle_message`), what
// every part shares (`reply`, `fora_da_ui`, `saida_com_prazo` and its deadlines), and the two
// small OS hooks the page calls (`notify`, `badge`).
mod painel;
use painel::*;
mod cerca;
use cerca::*;
mod shim;
pub use shim::{bridge_token, inject_token};
pub(crate) use shim::inject_code_document;
mod dialogos;
use dialogos::*;
mod motores;
use motores::*;
mod login;
use login::*;
pub use login::cancelar_login;
// The Claude subscription token, made by `claude setup-token` here and handed to the server (1.29.0). Not glob-imported:
// its names (`Falha`, `Evento`) are its own, and the arms below address it by path.
mod assinatura;
pub use assinatura::cancelar_assinatura;
mod sessao;
mod quota;
use sessao::*;
pub(crate) mod resume_owner;
mod atualizacao;
pub(crate) use atualizacao::na_abertura;
// The Codex CLI follows its releases, once a day, after the runners pass (1.44.0).
mod codex_em_dia;
mod aparelho;
// IPv4 Search (1.31.0): a TCP connect scan of one private range, from this computer. Not glob-imported: the arms below address it by path.
mod ipv4_search;
pub use ipv4_search::cancelar_varredura;
mod navegador;
// The agent's browser window, which `rapida::normais` leaves out of the app's windows (1.45.5).
#[cfg(desktop)]
pub(crate) use navegador::JANELA as AGENT_BROWSER_WINDOW;
// Who holds the agent's browser (ADR-054, 1.46.0): the app's menu and the tray hand it over and back.
pub(crate) use navegador::{
    assumir_pela_pessoa as agent_browser_take, devolver_pela_pessoa as agent_browser_return,
    janela_e_dono as agent_browser_state, MENU as AGENT_BROWSER_MENU, MENU_ASSUMIR as AGENT_BROWSER_TAKE,
    MENU_DEVOLVER as AGENT_BROWSER_RETURN,
};
mod pentest;
pub(crate) use pentest::{close_viewer as close_pentest_viewer, rearm as rearm_pentest, stop as stop_pentest};
// The About dialog's two Pentest rows: what this Desktop requires, and what is beside the executable.
pub(crate) use pentest::{about_expected as pentest_about_expected, about_found_now as pentest_about_found_now, about_found_probe as pentest_about_found_probe};
#[cfg(unix)]
pub(crate) use pentest::sync_background as pentest_sync_background;
#[cfg(unix)]
pub(crate) use pentest::engine_init as pentest_engine_init;
#[cfg(unix)]
pub(crate) use pentest::engine_update as pentest_engine_update;
mod traffic;
pub(crate) use traffic::release as release_traffic;
pub use sessao::Sidecars;
pub(crate) use motores::{engine_status, versao_do_anna, versao_do_claude, versao_do_codex};

/// How long each external call may take before the bridge gives up on it (1.6.19).
///
/// Until 1.6.19 every one of these ran with `.output()` and no bound, most of them on the UI
/// thread: a `--version` that waited on stdin, an interactive shell whose rc file prompted, a
/// `git status` in a huge tree, `npm ci` on a slow network — each froze every window, and one
/// that never returned froze them for good. The numbers are generous on purpose: a bound exists
/// to turn "forever" into an error the page can show, not to race a slow machine.
const PRAZO_VERSAO: std::time::Duration = std::time::Duration::from_secs(10);
const PRAZO_CATALOGO: std::time::Duration = std::time::Duration::from_secs(60);
const PRAZO_AUTH_STATUS: std::time::Duration = std::time::Duration::from_secs(30);
const PRAZO_GIT: std::time::Duration = std::time::Duration::from_secs(30);
const PRAZO_INSTALACAO: std::time::Duration = std::time::Duration::from_secs(10 * 60);
const PRAZO_URL_DO_LOGIN: std::time::Duration = std::time::Duration::from_secs(60);
pub(crate) const PRAZO_SHELL_INTERATIVO: std::time::Duration = std::time::Duration::from_secs(10);

/// `Command::output()` with a deadline: past it the child is killed and the call returns
/// `ErrorKind::TimedOut`. Both pipes are drained on their own threads (a full pipe would block
/// the child), and a grandchild that keeps a pipe open after the child exits — a daemon started
/// by an rc file — cannot hold the call past the deadline: whatever arrived is returned.
pub(crate) fn saida_com_prazo(
    cmd: Command,
    prazo: std::time::Duration,
) -> std::io::Result<std::process::Output> {
    executar(cmd, prazo, None)
}

/// How long a timed-out tree gets to clean up after SIGTERM before SIGKILL ends what is left.
#[cfg(unix)]
const GRACA_DO_GRUPO: std::time::Duration = std::time::Duration::from_secs(3);

/// `saida_com_prazo` for a program that starts programs of its own, and must not leave them behind
/// when the deadline passes (29/10/2026). The child gets its own process group; past the deadline the
/// whole group is asked to end (SIGTERM, so a program that cleans up after itself can), and what is
/// still there after `GRACA_DO_GRUPO` is killed. The plain call above kills only the child: a PyInstaller
/// one-file engine runs its Python in a child of the program that was started, and unpacks to a
/// `_MEI…` folder that only the parent removes, so a SIGKILL of the parent leaves both.
///
/// Other callers keep the plain call on purpose: a group of its own cannot read the terminal, and the
/// interactive shell probe (`PRAZO_SHELL_INTERATIVO`) is started from one when the app runs from a terminal.
#[cfg(unix)]
pub(crate) fn saida_com_prazo_em_grupo(
    cmd: Command,
    prazo: std::time::Duration,
) -> std::io::Result<std::process::Output> {
    executar(cmd, prazo, Some(GRACA_DO_GRUPO))
}

/// Whether a process is running, for tests that started one. A zombie nobody has reaped yet is not: a
/// container's init may never reap, and `kill(pid, 0)` would call that alive forever.
#[cfg(all(test, unix))]
fn processo_em_execucao(pid: u32) -> bool {
    let out = crate::processo::comando("ps").args(["-o", "stat=", "-p", &pid.to_string()]).output().unwrap();
    let stat = String::from_utf8_lossy(&out.stdout);
    let stat = stat.trim();
    !stat.is_empty() && !stat.starts_with('Z')
}

/// Ends a child that ran out of time. With a grace period, it is the child's whole process group.
fn encerrar(filho: &mut std::process::Child, grupo: Option<std::time::Duration>) {
    #[cfg(unix)]
    if let Some(graca) = grupo {
        // The group was made with `process_group(0)`, so its id is the child's own.
        let id = filho.id() as libc::pid_t;
        // SAFETY: `killpg` only sends a signal to the group this call created (signal 0 only asks whether it exists).
        unsafe { libc::killpg(id, libc::SIGTERM) };
        let limite = std::time::Instant::now() + graca;
        // The wait is for the whole group and not for the child alone: what the child started can still be cleaning
        // up after the child is gone. The child is reaped on the way, or an exited leader would keep the group alive.
        while std::time::Instant::now() < limite {
            let _ = filho.try_wait();
            if unsafe { libc::killpg(id, 0) } != 0 {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(20));
        }
        // Whatever is still there is killed; a group that is already gone is not signalled at all.
        if unsafe { libc::killpg(id, 0) } == 0 {
            unsafe { libc::killpg(id, libc::SIGKILL) };
        }
        let _ = filho.wait();
        return;
    }
    #[cfg(not(unix))]
    let _ = grupo;
    let _ = filho.kill();
    let _ = filho.wait();
}

/// Starts `cmd`, waiting out a program file that is still open for writing (`ETXTBSY`). A file this app wrote a moment
/// ago can be: a process that another thread is starting holds a copy of the writer's descriptor until its exec. That
/// lasts milliseconds, and it read as "não executou (erro 26)", a Pentest engine that does not run (1.47.15).
fn iniciar(cmd: &mut Command) -> std::io::Result<std::process::Child> {
    let limite = std::time::Instant::now() + std::time::Duration::from_secs(1);
    loop {
        match cmd.spawn() {
            Err(e) if e.kind() == std::io::ErrorKind::ExecutableFileBusy && std::time::Instant::now() < limite => {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            resultado => return resultado,
        }
    }
}

fn executar(
    mut cmd: Command,
    prazo: std::time::Duration,
    grupo: Option<std::time::Duration>,
) -> std::io::Result<std::process::Output> {
    use std::io::Read;
    use std::sync::mpsc;
    #[cfg(unix)]
    if grupo.is_some() {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut filho = iniciar(&mut cmd)?;
    let drenar = |cano: Option<Box<dyn Read + Send>>| {
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let mut b = Vec::new();
            if let Some(mut c) = cano {
                let _ = c.read_to_end(&mut b);
            }
            let _ = tx.send(b);
        });
        rx
    };
    let rx_out = drenar(filho.stdout.take().map(|c| Box::new(c) as Box<dyn Read + Send>));
    let rx_err = drenar(filho.stderr.take().map(|c| Box::new(c) as Box<dyn Read + Send>));
    let inicio = std::time::Instant::now();
    let status = loop {
        if let Some(st) = filho.try_wait()? {
            break st;
        }
        if inicio.elapsed() >= prazo {
            encerrar(&mut filho, grupo);
            return Err(std::io::Error::new(
                std::io::ErrorKind::TimedOut,
                format!("sem resposta em {} s", prazo.as_secs()),
            ));
        }
        std::thread::sleep(std::time::Duration::from_millis(20));
    };
    let resto = prazo.saturating_sub(inicio.elapsed()).max(std::time::Duration::from_secs(1));
    let stdout = rx_out.recv_timeout(resto).unwrap_or_default();
    let stderr = rx_err.recv_timeout(std::time::Duration::from_secs(1)).unwrap_or_default();
    Ok(std::process::Output { status, stdout, stderr })
}

/// Runs a bridge action off the UI thread and replies from there (1.6.19).
///
/// `handle_message` is called on the event loop — the WebKitGTK signal on Linux, the main thread
/// on macOS, `WebMessageReceived` on Windows — which paints EVERY window. Until 1.6.19 the arms
/// that start a process or walk the disk ran right there: the runner install (`npm ci`), the
/// login's URL read, the interactive shell of account discovery, `git status` on every window
/// focus. `reply` already hops back to the main thread to `eval`, so the work can run anywhere.
fn fora_da_ui(
    window: &WebviewWindow,
    req: &str,
    trabalho: impl FnOnce(&WebviewWindow) -> (bool, serde_json::Value) + Send + 'static,
) {
    let w = window.clone();
    let req = req.to_string();
    std::thread::spawn(move || {
        let (ok, dados) = trabalho(&w);
        reply(&w, &req, ok, dados);
    });
}

/// Ponto de entrada do handler nativo: recebe uma mensagem JSON da página.
pub fn handle_message(window: &WebviewWindow, payload: &str) {
    let v: serde_json::Value = match serde_json::from_str(payload) {
        Ok(v) => v,
        Err(_) => return,
    };
    // Cap de capacidade: só a página injetada num host de SERVER_HOSTS conhece o token
    // de sessão. Um <iframe> cross-origin embutido alcança o messageHandler
    // nativo mas não tem o token → descartado (silêncio, sem oráculo). Cobre os
    // 3 SOs num só ponto, sem depender de API de origem de frame.
    if v.get("__t").and_then(|t| t.as_str()) != Some(bridge_token()) {
        return;
    }
    let action = v.get("action").and_then(|a| a.as_str()).unwrap_or_default();
    let req = v.get("reqId").and_then(|r| r.as_str()).unwrap_or_default().to_string();
    match action {
        "startPentest" | "pentestStatus" | "pentestAutoResume" | "openPentestViewer" | "savePentestReport"
        | "pentestLive" | "pentestActivity" | "pausePentest" | "continuePentest"
        | "reviewPentest" | "retestPentest" | "resumePentest" | "stopPentest" | "attachPentestContext"
        | "removePentestContext" => {
            let action = action.to_owned();
            let request = req.clone();
            fora_da_ui(window, &req, move |w| pentest_action(w, &request, &action, &v));
        }
        "pentestPreflight" => fora_da_ui(window, &req, |w| match pentest::preflight(w) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "pentestCompatibility" => fora_da_ui(window, &req, |w| match pentest::compatibility(w) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "pentestInstallEngine" => fora_da_ui(window, &req, |w| match pentest::install_engine(w) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "pentestEngineAutoUpdate" => fora_da_ui(window, &req, move |w| match pentest::engine_auto_update(w, &v) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "pentestOpenDocker" => fora_da_ui(window, &req, |w| match pentest::open_docker(w) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "trafficInterfaces" => fora_da_ui(window, &req, |_w| match traffic::interfaces() {
            Ok(list) => (true, list),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "trafficPermissionStatus" => fora_da_ui(window, &req, move |_w| {
            (true, traffic::permission_status(v.get("interfaceId").and_then(|x| x.as_str())))
        }),
        "trafficRequestPermission" => fora_da_ui(window, &req, |_w| match traffic::request_permission() {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        // Blocks on a native dialog until the person answers, so it must not run on the UI thread.
        "trafficStart" => fora_da_ui(window, &req, move |w| match traffic::start(w, &v) {
            Ok(value) => (true, value),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "trafficStop" => fora_da_ui(window, &req, |w| (true, traffic::stop(w.label()))),
        "trafficExport" => traffic::export(window, req),
        // Blocks on a native dialog until the person answers, so it must not run on the UI thread.
        "ipv4SearchStart" => fora_da_ui(window, &req, move |w| match ipv4_search::start(w, &v) {
            Ok(summary) => (true, summary),
            Err(error) => (false, serde_json::json!(error)),
        }),
        "ipv4SearchStop" => {
            let stopped = ipv4_search::stop(window.label());
            reply(window, &req, true, serde_json::json!({"stopped": stopped}));
        }
        "bindAgentOwner" | "clearAgentOwner" | "saveAgentResumeState" | "spawn" | "send" | "kill" | "sessions" | "sessionSummaries" | "attach"
        | "quotaCheck" | "resumeQuota" | "cancelQuota" =>
            local_agent_action(window, &req, &v, action),
        "pickFolder" => pick_folder(window, req, &v),
        "pickFiles" => pick_files(window, req),
        // The agent's device commands (ADR-039): the tray switch, the closed list and the
        // per-command consent all live in `aparelho.rs`, none of them in the page.
        "aparelho" => aparelho::aparelho(window, &req, &v),
        "aparelhoStatus" => reply(window, &req, true, aparelho::status(window)),
        // Who holds the agent's browser (ADR-054): the chat shows it and offers the two buttons; the
        // fence that makes it hold is in `navegador`, not on the page.
        "navegadorControle" => reply(window, &req, true, navegador::controle_pela_pagina()),
        "navegadorAssumir" => {
            let (ok, dados) = navegador::assumir_pela_pagina(window);
            reply(window, &req, ok, dados);
        }
        "navegadorDevolver" => {
            let (ok, dados) = navegador::devolver_pela_pagina(window, &v);
            reply(window, &req, ok, dados);
        }
        "navegadorCancelar" => {
            let (ok, dados) = navegador::cancelar_pela_pagina(&v);
            reply(window, &req, ok, dados);
        }
        "saveFile" => save_file(window, req, &v),
        // A bindings file that cannot be read answers its failure (1.46.16), not `path: null`: the
        // page must not take a file it could not read for a project with no folder.
        "getBinding" => {
            let pid = v.get("projectId").and_then(|p| p.as_str()).unwrap_or_default();
            match vinculo(window, pid) {
                Ok(path) => reply(window, &req, true, serde_json::json!({ "path": path })),
                Err(falha) => reply(window, &req, false, falha.json("erro")),
            }
        }
        // The project→folder binding is not a free path: it can only point at a folder the
        // dialog already authorized. Without this, the page would reopen the fence from the
        // outside: write the binding, then ask for the read. Since 1.46.16 `ok: true` comes only
        // once the binding is on disk, and a request without a project is refused instead of
        // answered with a success that saved nothing.
        "setBinding" => {
            let pid = v.get("projectId").and_then(|x| x.as_str()).unwrap_or_default();
            let path = v.get("path").and_then(|x| x.as_str()).unwrap_or_default();
            if pid.is_empty() {
                return reply(
                    window,
                    &req,
                    false,
                    serde_json::json!({ "ok": false, "erro": "projeto inválido", "codigo": "projeto_invalido" }),
                );
            }
            if !path.is_empty() {
                if let Err(recusa) = cercar(window, path) {
                    return reply(window, &req, false, recusa);
                }
            }
            match vincular(window, pid, path) {
                Ok(()) => reply(window, &req, true, serde_json::json!({ "ok": true })),
                Err(falha) => reply(window, &req, false, falha.json("erro")),
            }
        }
        // 🔴 THE FENCE (F-12): the four file actions open only inside a folder the person picked
        // in the native dialog. Before, the confinement was relative to the `path` the page itself
        // sent: whoever asked chose the fence. See `pasta_autorizada`. A list that cannot be read
        // refuses too, with its own reason (`cercar`, 1.46.16).
        "gitStatus" => {
            let path = v.get("path").and_then(|x| x.as_str()).unwrap_or_default();
            if let Err(recusa) = cercar(window, path) {
                return reply(window, &req, false, recusa);
            }
            let path = path.to_string();
            fora_da_ui(window, &req, move |_| (true, git_status(&path)));
        }
        "listTree" => {
            let path = v.get("path").and_then(|x| x.as_str()).unwrap_or_default();
            if let Err(recusa) = cercar(window, path) {
                return reply(window, &req, false, recusa);
            }
            let path = path.to_string();
            fora_da_ui(window, &req, move |_| (true, list_tree(&path)));
        }
        "gitDiff" => {
            let path = v.get("path").and_then(|x| x.as_str()).unwrap_or_default();
            let file = v.get("file").and_then(|x| x.as_str()).unwrap_or_default();
            if let Err(recusa) = cercar(window, path) {
                return reply(window, &req, false, recusa);
            }
            let (path, file) = (path.to_string(), file.to_string());
            fora_da_ui(window, &req, move |_| (true, git_diff(&path, &file)));
        }
        "readFile" => {
            let path = v.get("path").and_then(|x| x.as_str()).unwrap_or_default();
            let file = v.get("file").and_then(|x| x.as_str()).unwrap_or_default();
            if let Err(recusa) = cercar(window, path) {
                return reply(window, &req, false, recusa);
            }
            let (path, file) = (path.to_string(), file.to_string());
            fora_da_ui(window, &req, move |_| (true, read_file(&path, &file)));
        }
        "codexModels" => fora_da_ui(window, &req, |_| {
            let out = codex_models();
            (out.get("modelos").is_some(), out)
        }),
        /* The Usage tab (1.27.0): the plan limits of an account, read by the engine's own client.
         *
         * `claudeUsage` resolves the account the same way `claudeModels` does — an unknown ID or a
         * vanished directory spawns nothing — and gives a credential-only profile a configuration
         * home of its own in the app's cache (`casa_para_uso`), because the client's usage cache
         * lives in that home and is otherwise shared between accounts. */
        "claudeUsage" => {
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                let (contas, _) = crate::contas_claude::registro(w.app_handle());
                match crate::contas_claude::resolver(&contas, &id) {
                    Ok(alvo) => {
                        let cache = w.app_handle().path().app_cache_dir().ok();
                        let casa = cache.as_deref().and_then(|c| crate::contas_claude::casa_para_uso(alvo.as_ref(), &id, c));
                        let out = claude_usage(alvo.as_ref(), casa.as_deref());
                        (out.get("erro").is_none(), out)
                    }
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        "codexUsage" => fora_da_ui(window, &req, |_| {
            let out = codex_usage();
            (out.get("erro").is_none(), out)
        }),
        /* Portão 2: o login, conduzido pela tela (1.5.17).
         *
         * `claudeAuthStatus` é leitura pura e sem cota — o `claude auth status --json` é
         * comando público, com `--json` declarado no `--help` do cliente.
         *
         * Os dois seguintes formam UM fluxo: `...LoginStart` sobe o cliente e devolve a URL,
         * `...LoginCode` entrega o código colado. O processo fica vivo entre os dois porque o
         * código só vale para o `code_challenge` da sessão que o gerou. */
        "claudeAuthStatus" => {
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                let (contas, _) = crate::contas_claude::registro(w.app_handle());
                match crate::contas_claude::resolver(&contas, &id) {
                    Ok(dir) => {
                        let out = claude_auth_status(dir.as_ref());
                        (out.get("erro").is_none(), out)
                    }
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        "claudeAuthLoginStart" => {
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                let (contas, _) = crate::contas_claude::registro(w.app_handle());
                match crate::contas_claude::resolver(&contas, &id) {
                    Ok(dir) => {
                        // 🔴 The person confirms, natively, before anything is spawned (1.6.38).
                        // See `confirmar_login`. Off the UI thread: `fora_da_ui` runs this.
                        let perfil = crate::contas_claude::achar(&contas, &id)
                            .map(|c| c.rotulo.clone())
                            .unwrap_or_default();
                        if !confirmar_login(w, &perfil, dir.is_none()) {
                            return (false, serde_json::json!({
                                "erro": "login cancelado — nada foi aberto",
                                "codigo": "cancelado",
                            }));
                        }
                        match iniciar_login(w, dir.as_ref()) {
                            Ok((url, login)) => (true, serde_json::json!({ "url": url, "login": login })),
                            Err((c, m)) => (false, serde_json::json!({ "erro": m, "codigo": c })),
                        }
                    }
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        "claudeAuthLoginCode" => {
            let codigo = v.get("codigo").and_then(|x| x.as_str()).unwrap_or_default().trim().to_string();
            if codigo.is_empty() {
                reply(window, &req, false,
                    serde_json::json!({ "erro": "código vazio", "codigo": "codigo_vazio" }));
            } else {
                // 🔴 Volta na HORA. O fim chega pelo evento `claude_login_fim`, e o
                // veredito vem do `claudeAuthStatus` — não daqui, não do stdout, não do
                // código de saída (medido: `0` nos dois finais).
                match entregar_codigo(&codigo) {
                    Ok(()) => reply(window, &req, true, serde_json::json!({ "entregue": true })),
                    Err((c, m)) => reply(window, &req, false,
                        serde_json::json!({ "erro": m, "codigo": c })),
                }
            }
        }
        "claudeAuthLoginCancel" => {
            cancelar_login();
            reply(window, &req, true, serde_json::json!({ "cancelado": true }));
        }
        /* Conectar a assinatura do Claude ao ShvIA a partir daqui (1.29.0, `recursos.assinatura`).
         *
         * 🔴 O token NUNCA sobe à página: o `claude setup-token` roda aqui, num terminal que o Rust abre, o token
         * é lido da tela dele e vai direto ao servidor configurado (`assinatura.rs`). A página manda o id da conta
         * e o token de acesso do painel (o que ela já tem para falar com o servidor), e recebe só eventos
         * `{type:'claude_assinatura', fluxo, fase}`. Antes de tudo, o diálogo nativo (como no login): o
         * servidor e o perfil à vista, e a página não responde por ele. */
        "claudeSubscriptionConnect" => {
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            let acesso = v.get("accessToken").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                let (contas, _) = crate::contas_claude::registro(w.app_handle());
                match crate::contas_claude::resolver(&contas, &id) {
                    Ok(alvo) => {
                        // O servidor primeiro: perguntar por um fluxo que não pode terminar é pergunta que não devia existir.
                        let servidor = match assinatura::servidor_do_envio() {
                            Ok(s) => s,
                            Err(f) => return (false, serde_json::json!({ "erro": f.mensagem, "codigo": f.codigo })),
                        };
                        let perfil = crate::contas_claude::achar(&contas, &id)
                            .map(|c| c.rotulo.clone())
                            .unwrap_or_default();
                        if !assinatura::confirmar_assinatura(w, &perfil, &servidor) {
                            return (false, serde_json::json!({
                                "erro": "conexão cancelada — nada foi aberto",
                                "codigo": "cancelado",
                            }));
                        }
                        match assinatura::iniciar_assinatura(w, alvo.as_ref(), &acesso) {
                            Ok(fluxo) => (true, serde_json::json!({ "fluxo": fluxo })),
                            Err(f) => (false, serde_json::json!({ "erro": f.mensagem, "codigo": f.codigo })),
                        }
                    }
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        // O código que o navegador mostrou, para quem o navegador não devolveu sozinho. Escrito no terminal do
        // cliente e esquecido: nem guardado, nem devolvido à página.
        "claudeSubscriptionCode" => {
            let codigo = v.get("codigo").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |_| match assinatura::entregar_codigo_da_assinatura(&codigo) {
                Ok(()) => (true, serde_json::json!({ "entregue": true })),
                Err(f) => (false, serde_json::json!({ "erro": f.mensagem, "codigo": f.codigo })),
            });
        }
        "claudeSubscriptionCancel" => {
            assinatura::cancelar_assinatura();
            reply(window, &req, true, serde_json::json!({ "cancelado": true }));
        }
        "claudeModels" => {
            // A conta é resolvida ANTES de rodar o binário: id desconhecido ou pasta que
            // sumiu não spawnam nada. Falhar aqui é mais barato e mais honesto que subir um
            // processo que vai autenticar na conta errada e devolver um catálogo plausível.
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                let (contas, _) = crate::contas_claude::registro(w.app_handle());
                match crate::contas_claude::resolver(&contas, &id) {
                    Ok(dir) => {
                        let out = claude_models(dir.as_ref());
                        (out.get("modelos").is_some(), out)
                    }
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        // Perfis de conta do Claude Code (ADR-033). Só ids e rótulos saem daqui — nunca o
        // caminho do diretório de configuração, que a página não usa e não pode devolver.
        "claudeAccounts" => {
            let out = crate::contas_claude::como_json(window.app_handle());
            reply(window, &req, true, out);
        }
        /* Descoberta: pergunta ao SHELL quais funções trocam de conta (ADR-033 §macOS).
         *
         * 🔴 Gesto explícito, nunca o boot: sobe um shell INTERATIVO, que roda a config da
         * pessoa. E aqui o caminho SAI para a tela — é a única forma de ela conferir que a
         * resolução pegou a conta certa antes de cadastrar. O que a página nunca faz é
         * MANDAR um: o cadastro abaixo vai por `alias`, e quem resolve é o lado nativo. */
        /* Instala o `claude-runner` a partir da fonte que viaja NO INSTALADOR (1.5.16).
         *
         * 🔴 O portão que travava todo usuário novo: o runner nunca viajou no instalador,
         * e a única saída era clonar o repositório e rodar o `install.sh`. Quem não é
         * desenvolvedor parava aí — e a mensagem de ausência mandava rodar um arquivo que
         * não existia na máquina dele.
         *
         * A fonte são ~124 KB (`bundle.resources`); os 236 MB de `node_modules` ficam de
         * fora e nascem aqui, com `npm ci`, na máquina. São naturezas diferentes: o `anna`
         * é um binário autossuficiente e viaja; o runner é script mais árvore de
         * dependências e precisa de Node.
         *
         * Gesto explícito, nunca no boot: baixa pacote da rede e leva segundos.
         *
         * **Não reimplementa a instalação.** Roda o MESMO `install.sh` — que se localiza
         * pelo próprio caminho e acha os irmãos ao lado. Reescrever os passos em Rust
         * criaria duas definições do que é uma instalação, e a que o desenvolvedor testa
         * no terminal deixaria de ser a que o usuário recebe. */
        "claudeRunnerInstall" => {
            // One install of a runner at a time, shared with the check at every start
            // (`atualizacao`, 1.7.1): two would write the same folder at once.
            fora_da_ui(window, &req, |w| {
                let Some(_trava) = atualizacao::tentar_instalar("claude-runner") else {
                    return (false, serde_json::json!({
                        "erro": "já há uma instalação do claude-runner em andamento",
                        "codigo": "instalacao_em_andamento",
                    }));
                };
                let r = instalar_runner(w.app_handle(), "claude-runner");
                match r {
                    Ok(saida) => (true, serde_json::json!({ "saida": saida })),
                    Err((codigo, msg)) => (false, serde_json::json!({ "erro": msg, "codigo": codigo })),
                }
            });
        }
        "claudeAccountsDetect" => fora_da_ui(window, &req, |_| {
            let home = std::path::PathBuf::from(std::env::var("HOME").unwrap_or_default());
            let achados = crate::contas_claude::descobrir(&home, &|p| p.is_dir());
            let lista: Vec<_> = achados
                .iter()
                .map(|c| {
                    serde_json::json!({
                        "alias": c.alias,
                        "var": c.var.nome(),
                        "dir": c.dir,
                        "disponivel": c.disponivel,
                    })
                })
                .collect();
            (true, serde_json::json!({ "candidatos": lista }))
        }),
        "claudeAccountAdd" => {
            let alias = v.get("alias").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            let rotulo = v.get("rotulo").and_then(|x| x.as_str()).unwrap_or_default().to_string();
            fora_da_ui(window, &req, move |w| {
                match crate::contas_claude::registrar_por_alias(w.app_handle(), &alias, &rotulo) {
                    Ok(_) => (true, crate::contas_claude::como_json(w.app_handle())),
                    Err(e) => (false, serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() })),
                }
            });
        }
        "claudeAccountSelect" => {
            let id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default();
            match crate::contas_claude::selecionar(window.app_handle(), id) {
                Ok(sel) => reply(window, &req, true, serde_json::json!({ "selecionada": sel })),
                Err(e) => reply(
                    window,
                    &req,
                    false,
                    serde_json::json!({ "erro": e.mensagem(), "codigo": e.codigo() }),
                ),
            }
        }
        // Notificação nativa do SO (alertas de preço, ADR-011). Fire-and-forget:
        // sem reqId/reply — a página só dispara, não espera resposta.
        "notify" => notify(window, &v),
        // Contagem no ícone do dock/taskbar (ADR-011, revisado na 0.13.0).
        // Fire-and-forget pela mesma razão do notify.
        "badge" => badge(window, &v),
        // Item D3 (ADR-026): escreve a config de um cliente de CLI no host. A página manda
        // VALORES (cliente, base, chave, modelo) — nunca caminho nem conteúdo de arquivo.
        // Quem monta o JSON e escolhe o destino de uma lista fechada é o Rust, e o usuário
        // confirma num diálogo nativo com o caminho à vista.
        "writeCliConfig" => crate::cli_config::escrever(window, req, &v),
        // Estado do motor no disco (item D5).
        //
        // ⚠️ O comentário que estava aqui dizia que "a página pergunta ANTES de
        // oferecer o Modo Code". **Não perguntava, e não tinha como**: o wrapper JS
        // nunca expôs esta ação, então o braço era inalcançável desde que nasceu —
        // e o comentário descrevia um consumidor que não existia. Pior, ele estava
        // colado no `writeCliConfig`, então lia como se fosse dele. Exposto no
        // wrapper na 1.1.32; o consumidor real é a chip do MOTOR, que passa a
        // mostrar a versão para quem for pedir suporte.
        //
        // NÃO é gate de capacidade: para isso existe `recursos` no wrapper. Esta
        // ação só existe em cascas que já a expõem, então usá-la como gate
        // responderia sempre "sim" — o contrário do que um gate precisa fazer.
        "engineStatus" => {
            let base = v.get("engine").and_then(|x| x.as_str()).unwrap_or("gateway");
            let (exe, _, _) = motor_do_engine(base);
            fora_da_ui(window, &req, move |_| (true, engine_status(exe)));
        }
        _ => reply(window, &req, false, serde_json::json!({ "error": "ação desconhecida" })),
    }
}

/// Dispara uma notificação nativa do SO (alertas de preço, ADR-011). Usa só a API
/// Rust do `tauri-plugin-notification` — nenhuma capability é exposta à página
/// remota (mantém o ADR-001). Best-effort: falha (permissão do SO negada, etc.) é
/// silenciosa e nunca afeta a página. `handle_message` já roda na main/UI thread
/// em todos os SOs (WKScriptMessageHandler / WebKitGTK / WebView2), então é seguro
/// mostrar a notificação daqui.
fn notify(window: &WebviewWindow, v: &serde_json::Value) {
    let title = v.get("title").and_then(|x| x.as_str()).unwrap_or("ShvIA");
    let body = v.get("body").and_then(|x| x.as_str()).unwrap_or_default();
    if body.trim().is_empty() {
        return;
    }
    // Neutraliza markup: alguns daemons de notificação freedesktop (Linux)
    // interpretam <b>/<a href> no corpo. O conteúdo é first-party (nome do item
    // que o próprio usuário cadastrou), mas removemos os sinais por precaução.
    let sanitize = |s: &str| s.replace(['<', '>'], " ");
    let _ = window
        .app_handle()
        .notification()
        .builder()
        .title(sanitize(title))
        .body(sanitize(body))
        .show();
}

/// `badge` — contagem de não lidas no ícone do dock/taskbar.
///
/// É a metade do item D8 que o plugin de notificação **permite** fazer. A outra
/// metade — clique na notificação abrindo a tela — NÃO é implementável: o
/// `desktop.rs` do `tauri-plugin-notification` 2.3 expõe só `title`, `body`,
/// `icon`, `sound` e `show`; `register_action_types` e o callback de ação existem
/// apenas no `mobile.rs`. Ver ADR-011.
///
/// Por isso o badge importa mais do que pareceria: sem clique, ele é o único sinal
/// persistente de "tem coisa te esperando" depois que o toast do SO desaparece.
///
/// ## Plataformas
///
/// `set_badge_count` cobre macOS e Linux. No **Windows** é `Unsupported` — lá o
/// caminho é `set_overlay_icon`, que precisa de uma IMAGEM renderizada (o número
/// desenhado num ícone), não de um inteiro. Fica de fora conscientemente: renderizar
/// dígito em `Image` a cada mudança de contagem é trabalho de outra ordem, e o
/// retorno é pequeno perto do resto do D8.
fn badge(window: &WebviewWindow, v: &serde_json::Value) {
    let n = v.get("count").and_then(|x| x.as_i64()).unwrap_or(0);

    // 0 REMOVE o badge (contrato do Tauri: `None` ou `0` limpa). Mandar `Some(0)`
    // deixaria um "0" pendurado no ícone em alguns ambientes.
    let count = if n > 0 { Some(n) } else { None };

    // Erro aqui é silencioso de propósito: badge é enfeite informativo, e um
    // ambiente que não suporta (Windows, alguns WMs de Linux) não é motivo para
    // poluir o log a cada 60 s.
    let _ = window.set_badge_count(count);
}

/// Bind every run-facing operation to a proof from the current document.
fn pentest_action(window: &WebviewWindow, req: &str, action: &str, value: &serde_json::Value) -> (bool, serde_json::Value) {
    let proof = value["ownerProof"].as_str().unwrap_or_default();
    let grant = (action == "startPentest").then(|| value["token"].as_str().unwrap_or_default());
    let denied = || (false, serde_json::json!({
        "codigo": "pentest_owner_required", "error": resume_owner::PENTEST_OWNER_REQUIRED
    }));
    let Some(account) = resume_owner::pentest_account(window, req, proof, grant) else {
        return denied();
    };
    let result = match action {
        "startPentest" => pentest::start(window, value, &account),
        "pentestStatus" => Ok(pentest::status(window, value, &account)),
        "pentestAutoResume" => pentest::auto_resume(window, value, &account),
        "openPentestViewer" => pentest::open_viewer(window, value, &account),
        "savePentestReport" => pentest::save_report_pdf(window, value, &account),
        "pentestLive" => pentest::live(window, value, "status", &account),
        "pentestActivity" => pentest::activity(window, value, &account),
        "pausePentest" => pentest::live(window, value, "pause", &account),
        "continuePentest" => pentest::live(window, value, "resume", &account),
        "reviewPentest" => pentest::review(window, value, &account),
        "retestPentest" => pentest::retest(window, value, &account),
        "resumePentest" => pentest::resume(window, value, &account),
        "stopPentest" => pentest::stop_owned(window, value, &account),
        "attachPentestContext" => pentest::attach_context(window, &account),
        "removePentestContext" => pentest::remove_context(window, value, &account),
        _ => unreachable!("only protected Pentest actions reach this dispatcher"),
    };
    if !resume_owner::pentest_current(window, &account) {
        return denied();
    }
    match result {
        Ok(data) => (true, data),
        Err(error) if matches!(action, "startPentest" | "resumePentest") => (false, serde_json::json!({"error": error})),
        Err(error) => (false, serde_json::json!(error)),
    }
}

/// All operations that can read, drive or replace an agent share one native boundary.
fn local_agent_action(window: &WebviewWindow, req: &str, value: &serde_json::Value, action: &str) {
    let Some((nonce, _)) = req.split_once("-r") else { return resume_owner::refused(window, req) };
    let Some(origin) = resume_owner::page_origin(window) else { return resume_owner::refused(window, req) };
    match action {
        "bindAgentOwner" => {
            let token = value.get("token").and_then(|v| v.as_str()).unwrap_or_default();
            return resume_owner::bind(window, req, nonce, &origin, token);
        }
        "clearAgentOwner" => return resume_owner::unbind(window, req, nonce, &origin),
        _ => {}
    }
    let owners = window.state::<resume_owner::ResumeOwners>();
    let Some(grant) = owners.grant(window.label(), nonce, &origin) else {
        return resume_owner::refused(window, req);
    };
    // Scope is part of the Sidecars key as well as the authorization. Even
    // a delayed action with an old grant cannot address a replacement agent.
    let owner_window = chave(window.label(), &grant.scope);
    match action {
        "spawn" => {
            if !matches!(value.get("engine").and_then(|v| v.as_str()), Some("claude" | "codex")) {
                let token = value.get("apiKey").and_then(|v| v.as_str()).unwrap_or_default();
                if !owners.allows_token(window.label(), &grant, token) {
                    return resume_owner::refused(window, req);
                }
            }
            spawn(window, req, value, &owner_window, grant, None);
        }
        "send" => {
            if value["payload"]["type"] == "approval" {
                if let Ok(session) = sessao_do_pedido(value) {
                    let key = chave(&owner_window, &session);
                    quota::approval_requested(
                        &window.state::<Sidecars>(), &key, &grant.quota_owner, &session, &value["payload"]["level"],
                    );
                }
            }
            if let Some(payload) = value.get("payload").filter(|p| p.get("type").and_then(|v| v.as_str()) == Some("credential")) {
                let token = payload.get("api_key").and_then(|v| v.as_str()).unwrap_or_default();
                if !owners.allows_token(window.label(), &grant, token) {
                    return resume_owner::refused(window, req);
                }
            }
            if send_approval(window, req, value, &owner_window) {
                return;
            }
            let ok = send(window, value, &owner_window, &grant.quota_owner);
            reply(window, req, ok, serde_json::json!({ "ok": ok }));
        }
        "kill" => {
            let Ok(sessao) = sessao_do_pedido(value) else {
                return reply(window, req, false, serde_json::json!({ "error": "nome de sessão inválido", "codigo": "sessao_invalida" }));
            };
            window.state::<Sidecars>().quota.stop(&grant.quota_owner, &sessao);
            window.state::<Sidecars>().kill_sessao(&chave(&owner_window, &sessao));
            reply(window, req, true, serde_json::json!({ "ok": true }));
        }
        "sessions" => listar_sessoes(window, req, &owner_window, &grant),
        "quotaCheck" | "resumeQuota" | "cancelQuota" =>
            quota::request(window, req, &value["quota"], action, &owner_window, grant),
        "sessionSummaries" => {
            let summary = window.state::<Sidecars>().session_summaries(&owner_window);
            if !owners.grant(window.label(), nonce, &origin).is_some_and(|current| current.scope == grant.scope) {
                return resume_owner::refused(window, req);
            }
            match summary {
                Some(value) => reply(window, req, true, value),
                None => reply(window, req, false, serde_json::json!({ "codigo": "summary_unavailable" })),
            }
        }
        "saveAgentResumeState" => {
            let ok = window.state::<resume_owner::ResumeOwners>().save_snapshot(window.label(), &grant, value.get("snapshot"));
            reply(window, req, ok, serde_json::json!({ "saved": ok }));
        }
        "attach" => anexar_sessao(window, req, value, &owner_window, &grant.scope),
        _ => unreachable!("the bridge dispatches only local agent actions here"),
    }
}

// ── helpers ─────────────────────────────────────────────────────────────────
/// Responde uma requisição da página (`_reply`), no main thread.
pub(crate) fn reply(window: &WebviewWindow, req: &str, ok: bool, data: serde_json::Value) {
    enviar_resposta(window, resposta_js(req, ok, &data));
}

/// The JS of a reply to the page, built apart from sending it, so a caller can check something
/// between the two. The agent's `files.pick` serializes up to 30 files of up to 10 MB here and
/// checks its deadline only after that (`dialogos.rs`, ADR-039). Every other caller uses `reply`.
pub(crate) fn resposta_js(req: &str, ok: bool, data: &serde_json::Value) -> String {
    // `data` vai como JSON.parse(<string>) — mesmo caminho seguro do stdout — pra
    // que js_str neutralize aspas e U+2028/2029 (um path/erro com esses chars
    // quebraria o eval se `data` fosse interpolado cru).
    let js = format!(
        "window.__shviaCode&&window.__shviaCode._reply({}, {}, JSON.parse({}))",
        js_str(req),
        ok,
        js_str(&data.to_string())
    );
    if let Some((nonce, _)) = req.split_once("-r") {
        resume_owner::in_document(nonce, &js)
    } else {
        js
    }
}

/// Sends a reply built by `resposta_js`, on the main thread.
pub(crate) fn enviar_resposta(window: &WebviewWindow, js: String) {
    let w = window.clone();
    let app = window.app_handle().clone();
    let _ = app.run_on_main_thread(move || {
        let _ = w.eval(&js);
    });
}

/// String → literal JS seguro (escapa aspas/controle; U+2028/2029 são válidos em
/// JSON mas quebram string literal JS).
fn js_str(s: &str) -> String {
    serde_json::to_string(s)
        .unwrap_or_else(|_| "\"\"".into())
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

#[cfg(test)]
mod tests_fora_da_ui {
    // The process tests are unix-only (`sh`); unconditional imports would be unused-import
    // errors under `-D warnings` on Windows — the blind spot 1.6.8 measured.
    #[cfg(unix)]
    use super::{executar, ler_url_com_prazo, processo_em_execucao, saida_com_prazo, saida_com_prazo_em_grupo};
    #[cfg(unix)]
    use std::process::Stdio;
    #[cfg(unix)]
    use std::time::{Duration, Instant};

    /// A scratch folder for the tree tests below, and the grandchild's pid read back from it.
    #[cfg(unix)]
    fn pasta_da_arvore(nome: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("shvia-grupo-{}-{nome}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// Waits for a process to be gone (it is killed here if it is not, so a red test leaves nothing behind).
    #[cfg(unix)]
    fn sumiu(pid: u32) -> bool {
        let sumiu = (0..150).any(|_| {
            std::thread::sleep(Duration::from_millis(20));
            !processo_em_execucao(pid)
        });
        if !sumiu {
            // SAFETY: a signal to a process this test started.
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
        }
        sumiu
    }

    /// A program file written a moment ago can still be open for writing, in a process that another thread is starting.
    /// The start waits for that to close instead of answering that the program does not run.
    #[cfg(unix)]
    #[test]
    fn a_program_still_open_for_writing_is_started_once_it_closes() {
        use std::os::unix::fs::PermissionsExt;
        let dir = pasta_da_arvore("escrita");
        let file = dir.join("programa");
        std::fs::write(&file, "#!/bin/sh\nprintf ok\n").unwrap();
        std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
        let writer = std::fs::OpenOptions::new().append(true).open(&file).unwrap();
        let closes = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            drop(writer);
        });
        let r = saida_com_prazo(crate::processo::comando(&file), Duration::from_secs(10));
        closes.join().unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(r.expect("the program was not started").stdout, b"ok");
    }

    /// 🔴 The case from a Mac (29/10/2026): the engine that was started runs its Python in a child, so ending only
    /// the process that was started leaves the child, and the folder it unpacked, behind. Past the deadline the
    /// whole tree has to go.
    #[cfg(unix)]
    #[test]
    fn em_grupo_o_estouro_encerra_tambem_o_neto() {
        let dir = pasta_da_arvore("neto");
        let pidfile = dir.join("neto.pid");
        let mut c = crate::processo::comando("sh");
        c.args(["-c", &format!("sleep 60 & echo $! > '{}'; wait", pidfile.display())]);
        let r = saida_com_prazo_em_grupo(c, Duration::from_millis(500));
        let neto: u32 = std::fs::read_to_string(&pidfile).unwrap().trim().parse().unwrap();
        let foi = sumiu(neto);
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(r.expect_err("must time out").kind(), std::io::ErrorKind::TimedOut);
        assert!(foi, "the grandchild was still running after the deadline");
    }

    /// The tree is ASKED to end before it is killed: the program that unpacked the folder removes it on SIGTERM,
    /// and a SIGKILL first would leave it.
    #[cfg(unix)]
    #[test]
    fn em_grupo_o_estouro_pede_antes_de_matar() {
        let dir = pasta_da_arvore("pede");
        let marca = dir.join("limpou");
        let mut c = crate::processo::comando("sh");
        c.args(["-c", &format!("trap 'echo ok > \"{}\"; exit 0' TERM; sleep 60 & wait", marca.display())]);
        let r = saida_com_prazo_em_grupo(c, Duration::from_millis(500));
        let limpou = marca.exists();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(r.expect_err("must time out").kind(), std::io::ErrorKind::TimedOut);
        assert!(limpou, "the child was killed before it could clean up");
    }

    /// And the request reaches what the child started, and the wait is for all of it: here the child dies at
    /// once on SIGTERM, but its own child needs a moment to clean up after it, and a SIGKILL sent the instant
    /// the child was gone would cut that short.
    #[cfg(unix)]
    #[test]
    fn em_grupo_o_que_o_filho_iniciou_tambem_e_pedido_e_esperado() {
        let dir = pasta_da_arvore("neto-limpa");
        let marca = dir.join("limpou");
        let mut c = crate::processo::comando("sh");
        c.args([
            "-c",
            &format!("( trap 'sleep 0.3; echo ok > \"{}\"; exit 0' TERM; sleep 60 & wait ) & wait", marca.display()),
        ]);
        let r = executar(c, Duration::from_millis(500), Some(Duration::from_secs(3)));
        let limpou = marca.exists();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(r.expect_err("must time out").kind(), std::io::ErrorKind::TimedOut);
        assert!(limpou, "what the child started was not asked to end, or not given time to");
    }

    /// And what ignores the request does not outlive the grace: the child and its grandchild both ignore SIGTERM
    /// here, so only the SIGKILL after the grace ends them. The call runs on a thread so that a SIGKILL that never
    /// comes is a failure with a message and not a test that never ends.
    #[cfg(unix)]
    #[test]
    fn em_grupo_quem_ignora_o_term_cai_no_kill_depois_da_graca() {
        let dir = pasta_da_arvore("ignora");
        let (neto_pid, casca_pid) = (dir.join("neto.pid"), dir.join("casca.pid"));
        let mut c = crate::processo::comando("sh");
        c.args([
            "-c",
            &format!(
                "trap '' TERM; echo $$ > '{}'; sleep 60 & echo $! > '{}'; while :; do sleep 1; done",
                casca_pid.display(),
                neto_pid.display()
            ),
        ]);
        let t = Instant::now();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let _ = tx.send(executar(c, Duration::from_millis(500), Some(Duration::from_millis(300))));
        });
        let r = rx.recv_timeout(Duration::from_secs(10));
        let levou = t.elapsed();
        let pid_de = |file: &std::path::Path| std::fs::read_to_string(file).ok().and_then(|s| s.trim().parse::<u32>().ok());
        // `sumiu` kills what is still there, so a red run leaves nothing behind.
        let casca_foi = pid_de(&casca_pid).is_none_or(sumiu);
        let neto_foi = pid_de(&neto_pid).is_none_or(sumiu);
        let _ = std::fs::remove_dir_all(&dir);
        let r = r.expect("SIGKILL never came: the call is still waiting on a child that ignores SIGTERM");
        assert_eq!(r.expect_err("must time out").kind(), std::io::ErrorKind::TimedOut);
        assert!(levou >= Duration::from_millis(700), "SIGKILL came before the grace was over: {levou:?}");
        assert!(levou < Duration::from_secs(5), "took {levou:?}");
        assert!(casca_foi && neto_foi, "something survived the SIGKILL");
    }

    #[cfg(unix)]
    #[test]
    fn processo_que_nao_termina_vira_erro_no_prazo() {
        let mut c = crate::processo::comando("sh");
        c.args(["-c", "sleep 30"]);
        let t = Instant::now();
        let r = saida_com_prazo(c, Duration::from_millis(300));
        assert_eq!(r.expect_err("must time out").kind(), std::io::ErrorKind::TimedOut);
        assert!(t.elapsed() < Duration::from_secs(5), "took {:?}", t.elapsed());
    }

    #[cfg(unix)]
    #[test]
    fn processo_que_termina_devolve_as_duas_saidas() {
        let mut c = crate::processo::comando("sh");
        c.args(["-c", "echo ok; echo err >&2"]);
        let o = saida_com_prazo(c, Duration::from_secs(10)).unwrap();
        assert!(o.status.success());
        assert_eq!(String::from_utf8_lossy(&o.stdout), "ok\n");
        assert_eq!(String::from_utf8_lossy(&o.stderr), "err\n");
    }

    /// A grandchild that inherits the pipe (a daemon started by an rc file) outlives the child:
    /// reading to EOF would wait for IT. The call must still come back.
    #[cfg(unix)]
    #[test]
    fn neto_que_segura_o_cano_nao_segura_a_chamada() {
        let mut c = crate::processo::comando("sh");
        c.args(["-c", "echo ok; sleep 8 &"]);
        let t = Instant::now();
        assert!(saida_com_prazo(c, Duration::from_secs(2)).is_ok());
        assert!(t.elapsed() < Duration::from_secs(6), "took {:?}", t.elapsed());
    }

    /// 🔴 The case that froze the app for good: a URL the extractor does not recognize, then the
    /// CLI's prompt with no newline, waiting for a code. `ler_url` alone blocks on it forever.
    #[cfg(unix)]
    #[test]
    fn url_nao_reconhecida_e_prompt_sem_quebra_desistem_no_prazo() {
        let mut filho = crate::processo::comando("sh")
            .args(["-c", "echo 'visit https://example.com/login'; printf 'Paste code here: '; sleep 30"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let saida = filho.stdout.take().unwrap();
        let t = Instant::now();
        let r = ler_url_com_prazo(saida, Duration::from_millis(500));
        let _ = filho.kill();
        let _ = filho.wait();
        assert!(r.is_none());
        assert!(t.elapsed() < Duration::from_secs(5), "took {:?}", t.elapsed());
    }

    #[cfg(unix)]
    #[test]
    fn url_de_autorizacao_chega_dentro_do_prazo() {
        let mut filho = crate::processo::comando("sh")
            .args(["-c", "echo 'Open https://claude.ai/oauth/authorize?code=x'; sleep 30"])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let saida = filho.stdout.take().unwrap();
        let r = ler_url_com_prazo(saida, Duration::from_secs(5));
        let _ = filho.kill();
        let _ = filho.wait();
        assert_eq!(r.map(|(u, _)| u).as_deref(), Some("https://claude.ai/oauth/authorize?code=x"));
    }

    /// SOURCE check, declared as such: a unit test cannot drive the WebKit signal that calls
    /// `handle_message`. It guards the decision — every arm that starts a process or walks the
    /// disk goes through `fora_da_ui` — so moving one back onto the UI thread fails here.
    #[test]
    fn bracos_lentos_saem_da_thread_da_interface() {
        let fonte = include_str!("code_bridge.rs");
        let ini = fonte.find(&["pub fn handle", "_message("].concat()).expect("handle_message moved");
        let corpo = &fonte[ini..];
        let despacho = ["fora_da", "_ui("].concat();
        for acao in [
            "gitStatus", "listTree", "gitDiff", "readFile", "codexModels", "claudeAuthStatus", "claudeUsage", "codexUsage",
            "claudeAuthLoginStart", "claudeSubscriptionConnect", "claudeSubscriptionCode", "claudeModels", "claudeRunnerInstall", "claudeAccountsDetect",
            "claudeAccountAdd", "engineStatus", "startPentest", "pentestStatus", "pentestPreflight", "pentestAutoResume", "openPentestViewer", "savePentestReport", "pentestCompatibility", "pentestInstallEngine", "pentestEngineAutoUpdate", "pentestOpenDocker", "stopPentest", "resumePentest", "reviewPentest", "retestPentest", "pentestLive", "pentestActivity", "pausePentest", "continuePentest", "attachPentestContext", "removePentestContext", "ipv4SearchStart",
        ] {
            let key = format!("\"{acao}\"");
            let arm = corpo.split("\n        \"").find(|arm| {
                arm.split_once("=>").is_some_and(|(patterns, _)| {
                    format!("\"{patterns}").split('|').any(|pattern| pattern.trim() == key)
                })
            }).unwrap_or_else(|| panic!("{acao}: arm not found"));
            assert!(arm.contains(&despacho), "{acao} runs on the UI thread");
        }
    }
}
