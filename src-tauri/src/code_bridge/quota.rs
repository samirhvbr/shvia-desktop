//! A local plan wait belongs to one verified owner, window and engine session.
//! The browser receives an opaque attempt, never the provider's session handle,
//! account fingerprint or a command to replay. No old prompt enters the journal.
mod awake;
#[cfg(test)]
mod tests;
#[cfg(all(test, unix))]
pub(super) use tests::check_revocation;

use super::{
    chave, painel, pasta_autorizada, reply, resume_owner, sessao, Sidecars, WebviewWindow,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::Manager;
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

const MAX_WAIT: i64 = 12 * 60 * 60 * 1000;
// The digest covers origin and account. The suffix is the live window label,
// which the app assigns anew at startup and never uses as a directory name.
fn partition(owner: &str) -> &str {
    owner.split_once(':').map_or(owner, |(digest, _)| digest)
}
const MESSAGE: &str = "Continue the interrupted development task in this session. Review the current state first. Do not repeat completed work. Keep all existing approvals and limits.";

fn now() -> i64 {
    (OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000) as i64
}
fn iso(ms: i64) -> Option<String> {
    OffsetDateTime::from_unix_timestamp_nanos(ms as i128 * 1_000_000)
        .ok()?
        .format(&Rfc3339)
        .ok()
}

// A Run can begin on a session that is already open. Bind its counters
// exactly once, when the page consents, and retain any earlier launch limits.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Caps {
    max_iterations: u32,
    max_cost_usd: f64,
}
impl Caps {
    fn valid(&self) -> bool {
        (2..=100).contains(&self.max_iterations)
            && self.max_cost_usd > 0.0
            && self.max_cost_usd <= 10.0
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Run {
    iteration: u32,
    max_iterations: u32,
    cost_usd: f64,
    max_cost_usd: f64,
}
impl Run {
    fn valid(&self, launch: Option<&Caps>) -> bool {
        let caps = Caps {
            max_iterations: self.max_iterations,
            max_cost_usd: self.max_cost_usd,
        };
        caps.valid()
            && launch.is_none_or(|bound| bound == &caps)
            && (1..self.max_iterations).contains(&self.iteration)
            && self.cost_usd >= 0.0
            && self.cost_usd < self.max_cost_usd
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Launch {
    owner: String,
    session: String,
    info: Value,
    model: String,
    effort: String,
    account: String,
    stops: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    caps: Option<Caps>,
}

impl Launch {
    pub(super) fn new(v: &Value, info: &Value, account: &str, owner: &str) -> Option<Self> {
        let engine = info["motor"].as_str()?;
        let session = v["sessao"].as_str()?;
        let model = v["model"].as_str()?;
        let effort = v["effort"].as_str().unwrap_or_default();
        let caps = &v["autonomy"];
        let catalog = match engine {
            "claude" => v["modelDoClaude"] == true && account != "codex",
            "codex" => v["modelDoCodex"] == true && account == "codex",
            _ => false,
        };
        // A host stop callback is normal on every Claude turn. Never reset a
        // Run's caps by opening a second turn with a fresh allowance.
        if !catalog
            || v["quotaNewTurn"] != true
            || v["quotaApproval"] != true
            || v["retomavel"] != true
            || session.is_empty()
            || !sessao::sessao_valida(session)
            || !info["projectId"].is_string()
            || model.is_empty()
            || model.len() > 256
            || effort.len() > 40
            || account.is_empty()
            || info["aprovacao"] != v["approval"]
            || !matches!(v["approval"].as_str(), Some("manual" | "edit" | "auto"))
            || !(caps.is_null()
                || caps
                    .as_object()?
                    .keys()
                    .all(|k| matches!(k.as_str(), "stopByHost" | "maxIterations" | "maxCostUsd")))
            || caps.get("stopByHost").is_some_and(|v| !v.is_boolean())
        {
            return None;
        }
        let bound = if caps.get("maxIterations").is_some() || caps.get("maxCostUsd").is_some() {
            let limits = Caps {
                max_iterations: caps["maxIterations"].as_u64()?.try_into().ok()?,
                max_cost_usd: caps["maxCostUsd"].as_f64()?,
            };
            if !limits.valid() || (engine == "claude" && caps["stopByHost"] != true) {
                return None;
            }
            Some(limits)
        } else {
            None
        };
        Some(Self {
            owner: owner.into(),
            session: session.into(),
            // A free-form label can contain the beginning of a user request.
            info: json!({"projectId":info["projectId"],"motor":info["motor"],
                "pasta":info["pasta"],"aprovacao":info["aprovacao"]}),
            model: model.into(),
            effort: effort.into(),
            account: account.into(),
            stops: caps["stopByHost"] == true,
            caps: bound,
        })
    }
    // All other launch fields stay pinned. Claude can confirm a new level
    // in the same process, including before its first quota offer.
    fn at_level(&self, level: &str) -> Option<Self> {
        let mut current = self.clone();
        if current.info["motor"] == "claude" {
            current.info["aprovacao"] = json!(level);
        } else if current.info["aprovacao"] != level {
            return None;
        }
        current.effective_approval()?;
        Some(current)
    }
    fn current(&self, agents: &Sidecars, key: &str, gen: u64) -> bool {
        agents.quota_approval(key, gen).as_deref() == self.info["aprovacao"].as_str()
    }
    fn effective_approval(&self) -> Option<&str> {
        let selected = self.info["aprovacao"].as_str()?;
        if !matches!(selected, "manual" | "edit" | "auto") {
            return None;
        }
        match self.info["motor"].as_str()? {
            "claude" => Some(selected),
            // Codex applies a fixed sandbox policy regardless of the page's
            // selection. The runner verifies that policy against the thread.
            "codex" => Some("sandbox"),
            _ => None,
        }
    }
    fn confirms_approval(&self, approval: &Value) -> bool {
        self.effective_approval()
            .is_some_and(|level| approval == level)
    }
    fn spawn_request(&self) -> Value {
        let mut v = json!({
            "engine":self.info["motor"],"projectDir":self.info["pasta"],"approval":self.info["aprovacao"],
            "accountId":self.account,"model":self.model,"effort":self.effort,"sessao":self.session,
            "meta":{"projectId":self.info["projectId"]},
            "retomavel":true,"quotaNewTurn":true,"quotaApproval":true,
            "modelDoClaude":self.info["motor"]=="claude","modelDoCodex":self.info["motor"]=="codex"
        });
        if let Some(caps) = &self.caps {
            v["autonomy"] = json!(caps);
        }
        if self.stops {
            v["autonomy"]["stopByHost"] = json!(true);
        }
        v
    }
    fn folder(&self) -> &str {
        self.info["pasta"].as_str().unwrap_or_default()
    }
    fn revision(&self) -> Option<String> {
        let path = fs::canonicalize(self.folder()).ok()?;
        let head = painel::review_head(path.to_str()?)?;
        Some(format!("{}\n{head}", path.to_str()?))
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Proof {
    session: String,
    identity: String,
    marker: String,
    window: String,
    reset: i64,
    spent: Option<f64>,
    #[serde(default, rename = "turnCost", skip_serializing_if = "Option::is_none")]
    turn_cost: Option<f64>,
}
impl Proof {
    fn valid(&self) -> bool {
        uuid::Uuid::parse_str(&self.session).is_ok()
            && [&self.identity, &self.marker]
                .iter()
                .all(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
            && matches!(
                self.window.as_str(),
                "five_hour" | "seven_day" | "seven_day_opus" | "seven_day_sonnet"
            )
            && self
                .spent
                .is_none_or(|spent| spent.is_finite() && spent >= 0.0)
            && self
                .turn_cost
                .is_none_or(|cost| cost.is_finite() && cost >= 0.0)
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Wait {
    launch: Launch,
    proof: Proof,
    attempt: String,
    revision: String,
    created: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    run: Option<Run>,
}
impl Wait {
    fn valid_run(&self, run: Option<&Run>) -> bool {
        run.map_or_else(
            || self.launch.caps.is_none(),
            |r| {
                r.valid(self.launch.caps.as_ref())
                    && (self.launch.info["motor"] != "claude"
                        || self.proof.turn_cost.is_some_and(|cost| r.cost_usd >= cost))
            },
        )
    }
    fn runner_ready(&self, reply: &Value) -> bool {
        if reply["type"] != "__quota_ready" || !self.launch.confirms_approval(&reply["approval"]) {
            return false;
        }
        match (&self.run, reply.get("run")) {
            (Some(expected), Some(actual)) => serde_json::from_value::<Run>(actual.clone())
                .is_ok_and(|received| received == *expected),
            (None, None) => true,
            _ => false,
        }
    }
    fn probe(&self) -> Value {
        let mut value = json!({"type":"__quota_check","attempt":self.attempt,"proof":self.proof});
        if let Some(run) = &self.run {
            value["run"] = json!(run);
        }
        value
    }
    fn eligible(&self, owner: &str, at: i64) -> bool {
        self.launch.owner == owner
            && self.launch.effective_approval().is_some()
            && self.proof.valid()
            && (self.launch.info["motor"] != "claude" || self.proof.spent.is_some())
            && !self.revision.is_empty()
            && uuid::Uuid::parse_str(&self.attempt).is_ok()
            && self.created <= at
            && self.created > at - MAX_WAIT
            && self.created < self.proof.reset
            && self.proof.reset < self.created + MAX_WAIT
    }
    fn event(&self, kind: &str, at: i64) -> Value {
        let l = &self.launch;
        let mut value = json!({"type":kind,"attempt":self.attempt,"sessao":l.session,"projectId":l.info["projectId"],
            "approval":l.effective_approval(),"selectedApproval":l.info["aprovacao"],
            "engine":l.info["motor"],"model":l.model,"account":l.account,"window":self.proof.window,
            "resets_at":iso(at),"expires_at":iso(self.created+MAX_WAIT)});
        if let Some(run) = &self.run {
            value["run"] = json!(run);
        }
        value
    }
    fn persist(&self, root: &Path) -> Option<PathBuf> {
        if !self.valid_run(self.run.as_ref()) {
            return None;
        }
        fs::create_dir_all(root).ok()?;
        // An active file is a one-use claim for this process. Its presence
        // alone never proves consent to resume in a later process.
        let path = root.join(format!("{}.active", self.attempt));
        let mut open = fs::OpenOptions::new();
        open.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            open.mode(0o600);
        }
        let mut file = open.open(&path).ok()?;
        let ok = serde_json::to_writer(&mut file, self).is_ok() && file.sync_all().is_ok();
        drop(file);
        if !ok {
            let _ = fs::remove_file(&path);
            return None;
        }
        Some(path)
    }
    fn load(path: &Path, owner: &str, at: i64) -> Option<Self> {
        if path.extension()?.to_str()? != "restart" {
            return None;
        }
        let meta = fs::symlink_metadata(path).ok()?;
        if !meta.is_file() || meta.len() > 32 * 1024 {
            return None;
        }
        let mut data: Self = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
        if partition(&data.launch.owner) != partition(owner)
            || path.file_stem()?.to_str()? != data.attempt
        {
            return None;
        }
        // Only the first verified window in a new process loads this account's
        // partition. Every later operation requires its exact live window.
        data.launch.owner = owner.to_owned();
        if !data.eligible(owner, at) || !data.valid_run(data.run.as_ref()) {
            let _ = fs::remove_file(path);
            return None;
        }
        // Take the handoff before admitting the wait. Other windows and
        // processes cannot take it again, even if all later writes fail.
        fs::rename(path, path.with_extension("active")).ok()?;
        Some(data)
    }
}

pub(super) struct Restore(Wait);
impl Restore {
    pub(super) fn bind(&self, stdin: &mut impl Write) -> bool {
        writeln!(
            stdin,
            "{}",
            json!({"type":"__quota_restore","proof":self.0.proof})
        )
        .and_then(|_| stdin.flush())
        .is_ok()
    }
}

struct Active {
    wait: Wait,
    due: i64,
    gen: Option<u64>,
    checking: Option<Instant>,
    committing: bool,
    journal: Option<PathBuf>,
    awake: Option<awake::Awake>,
    deadline: Instant,
}

impl Active {
    fn new(wait: Wait, at: i64, gen: Option<u64>) -> Self {
        let deadline =
            Instant::now() + Duration::from_millis((wait.created + MAX_WAIT - at).max(0) as u64);
        Self {
            due: wait.proof.reset,
            wait,
            gen,
            checking: None,
            committing: false,
            journal: None,
            awake: None,
            deadline,
        }
    }
    fn matches(&self, owner: &str, session: &str) -> bool {
        self.wait.launch.owner == owner && self.wait.launch.session == session
    }
    fn reserved(&self) -> bool {
        self.journal.is_some() || self.committing
    }
    fn bind_run(&mut self, value: Option<Value>) -> bool {
        let Ok(run) = value.map(serde_json::from_value::<Run>).transpose() else {
            return false;
        };
        if !self.wait.valid_run(run.as_ref()) || (self.reserved() && self.wait.run != run) {
            return false;
        }
        self.wait.run = run;
        true
    }
    fn valid(&self, owner: &str, at: i64) -> bool {
        self.wait.eligible(owner, at)
            && Instant::now() < self.deadline
            && (!self.reserved() || self.wait.valid_run(self.wait.run.as_ref()))
    }
    fn can_check(&self, owner: &str, at: i64) -> bool {
        self.valid(owner, at)
            && self.journal.is_some()
            && self.awake.is_some()
            && self.due <= at
            && self.checking.is_none()
    }
    fn state(&self, restore: bool) -> Value {
        let mut value = self.wait.event("quota_wait", self.due);
        value["checking"] = json!(self.checking.is_some());
        value["restore"] = json!(restore);
        value
    }
    fn prepare_restart(&self, at: i64) -> bool {
        // Failed cancellation always drops the inhibitor. Neither that
        // entry nor an unarmed offer or a committed turn may be passed on.
        if self.committing || self.awake.is_none() || !self.valid(&self.wait.launch.owner, at) {
            return false;
        }
        self.journal
            .as_ref()
            .is_some_and(|path| fs::rename(path, path.with_extension("restart")).is_ok())
    }
    fn remove(&mut self) -> bool {
        self.awake.take();
        if !self
            .journal
            .as_ref()
            .is_some_and(|p| fs::remove_file(p).is_ok())
        {
            return false;
        }
        self.journal = None;
        true
    }
    fn claim(&mut self, authorized: bool, revision: Option<&str>, at: i64) -> Option<String> {
        let eligible = !self.committing
            && self.checking.is_some()
            && authorized
            && self.awake.is_some()
            && self.valid(&self.wait.launch.owner, at)
            && at >= self.due
            && revision == Some(self.wait.revision.as_str());
        // Consume first. A crash or an uncertain pipe write cannot replay a
        // terminal attempt, even if another process already read the file.
        if !self.remove() || !eligible {
            return None;
        }
        self.committing = true;
        Some(
            json!({"type":"__quota_commit","attempt":self.wait.attempt,
            "text":MESSAGE,"expires":self.wait.created+MAX_WAIT})
            .to_string(),
        )
    }
    fn postpone(&mut self, reset: i64, at: i64) -> bool {
        if self.checking.is_none() || reset <= 0 || !self.valid(&self.wait.launch.owner, at) {
            return false;
        }
        // A stale reset timestamp is not a renewal. Back off before asking again.
        self.due = reset.max(at + 60_000);
        self.checking = None;
        if self.due >= self.wait.created + MAX_WAIT {
            return false;
        }
        // Update the existing claim without recreating a consumed file. A
        // partial write is ineligible on restart. Keep the original deadline.
        self.wait.proof.reset = self.due;
        self.journal.as_ref().is_some_and(|path| {
            let Ok(mut file) = fs::OpenOptions::new().write(true).truncate(true).open(path) else {
                return false;
            };
            serde_json::to_writer(&mut file, &self.wait).is_ok() && file.sync_all().is_ok()
        })
    }
}

// A page reload may lose a cancellation reply. Keep only a receipt in
// memory until the original deadline. A claimed turn never gets one.
struct Cancelled {
    owner: String,
    session: String,
    expires: i64,
}

#[derive(Serialize, Deserialize)]
struct RestartIndex {
    token: [u8; 16],
    attempts: HashMap<String, HashSet<String>>,
}

impl RestartIndex {
    fn invalidate(path: &Path) -> bool {
        if fs::remove_file(path).is_ok() {
            return true;
        }
        // A read-only directory may still contain a writable file. Erase
        // its contents without following links. This is never a valid claim.
        #[cfg(unix)]
        {
            use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
            if let Ok(file) = fs::OpenOptions::new()
                .write(true)
                .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
                .open(path)
            {
                if file.metadata().is_ok_and(|m| m.is_file() && m.nlink() == 1) {
                    let _ = file.set_len(0).and_then(|()| file.sync_all());
                }
            }
        }
        false
    }

    fn take<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
        let data = fs::symlink_metadata(path)
            .ok()
            .filter(|m| m.is_file() && m.len() <= 1024 * 1024)
            .and_then(|_| fs::read(path).ok());
        if !Self::invalidate(path) {
            return None;
        }
        serde_json::from_slice(&data?).ok()
    }

    // Cache and app data may be on the same unavailable volume. Consume
    // an independent one-use token in OS temporary storage on each launch.
    // A cleared temp directory simply requires manual continuation.
    fn temporary_path(temp: &Path, data: &Path) -> PathBuf {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
        use sha2::{Digest, Sha256};
        let id = URL_SAFE_NO_PAD.encode(Sha256::digest(data.as_os_str().as_encoded_bytes()));
        temp.join(format!("shvia-code-wait-{id}.token"))
    }

    fn take_temporary(path: &Path) -> Option<[u8; 16]> {
        // The temp directory can be shared. Only unlink the directory entry,
        // never truncate a file here. Bound the read and refuse links.
        use std::io::Read;
        let read = || {
            let mut options = fs::OpenOptions::new();
            options.read(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
            }
            if !fs::symlink_metadata(path).ok()?.is_file() {
                return None;
            }
            let file = options.open(path).ok()?;
            if !file.metadata().ok()?.is_file() {
                return None;
            }
            serde_json::from_reader(file.take(128)).ok()
        };
        let value = read();
        fs::remove_file(path).ok()?;
        value
    }

    fn save(path: &Path, data: &impl Serialize) -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(path)?;
        serde_json::to_writer(&mut file, data)?;
        file.sync_all()
    }
}

#[derive(Default)]
struct Records {
    loaded: HashSet<String>,
    index: Option<PathBuf>,
    restart_token: Option<PathBuf>,
    temporary_token: Option<PathBuf>,
    // The cache holds only the token, opaque attempt IDs and account partitions.
    // The first verified window binds its partition before any page request.
    incoming: HashMap<String, HashSet<String>>,
    entries: HashMap<String, Active>,
    cancelled: HashMap<String, Cancelled>,
}

impl Records {
    fn stop_matching(&mut self, matches: impl Fn(&Active) -> bool) {
        self.entries.retain(|_, e| {
            if !matches(e) {
                return true;
            }
            e.remove();
            false
        });
    }

    // Check both values supplied by the current page on every arm, restore
    // and recheck. A changed choice also invalidates a check in flight.
    fn authorized(
        &mut self,
        owner: &str,
        session: &str,
        attempt: &str,
        approval: &Value,
        selected: &Value,
    ) -> Option<&mut Active> {
        let entry = self.entries.get(attempt)?;
        if !entry.matches(owner, session) || entry.committing {
            return None;
        }
        let launch = &entry.wait.launch;
        if !launch.confirms_approval(approval) || selected != &launch.info["aprovacao"] {
            self.entries.remove(attempt)?.remove();
            return None;
        }
        self.entries.get_mut(attempt)
    }
    fn cancel(&mut self, owner: &str, session: &str, attempt: &str) -> bool {
        if let Some(receipt) = self.cancelled.get(attempt) {
            return receipt.owner == owner && receipt.session == session;
        }
        let Some(entry) = self
            .entries
            .get_mut(attempt)
            .filter(|e| e.matches(owner, session) && !e.committing)
        else {
            return false;
        };
        entry.checking = None;
        if entry.journal.is_some() && !entry.remove() {
            return false;
        }
        self.cancelled.insert(
            attempt.into(),
            Cancelled {
                owner: owner.into(),
                session: session.into(),
                expires: entry.wait.created + MAX_WAIT,
            },
        );
        self.entries.remove(attempt);
        true
    }
    fn prune(&mut self, at: i64) {
        self.cancelled.retain(|_, receipt| receipt.expires > at);
        self.entries.retain(|_, e| {
            let live = e.valid(&e.wait.launch.owner, at)
                && !e
                    .checking
                    .is_some_and(|start| start.elapsed() > Duration::from_secs(90));
            if !live {
                e.remove();
            }
            live
        });
    }
    fn load(
        &mut self,
        dir: &Path,
        owner: &str,
        at: i64,
        acquire: impl Fn(Duration) -> Option<awake::Awake>,
    ) {
        if !self.loaded.insert(owner.to_owned()) {
            return;
        }
        // Consume the permission even if the directory is temporarily
        // inaccessible. An unreadable handoff must not skip a generation.
        let incoming = self.incoming.remove(owner).unwrap_or_default();
        let Ok(files) = fs::read_dir(dir) else { return };
        for file in files.flatten() {
            let path = file.path();
            // A crash or failed deletion may leave an inert file. Only
            // collect it after the maximum lifetime of any live claim.
            let Some(id) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            if !matches!(
                path.extension().and_then(|s| s.to_str()),
                Some("active" | "restart")
            ) || uuid::Uuid::parse_str(id).is_err()
            {
                continue;
            }
            if !incoming.contains(id) {
                if file
                    .metadata()
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.elapsed().ok())
                    .is_some_and(|age| age.as_millis() >= MAX_WAIT as u128)
                {
                    let _ = fs::remove_file(&path);
                }
                continue;
            }
            let Some(wait) = Wait::load(&path, owner, at) else {
                continue;
            };
            if self.entries.contains_key(&wait.attempt) {
                continue;
            }
            let mut e = Active::new(wait, at, None);
            e.journal = Some(path.with_extension("active"));
            e.awake = acquire(e.deadline.saturating_duration_since(Instant::now()));
            if e.awake.is_none() {
                e.remove();
                continue;
            }
            self.entries.insert(e.wait.attempt.clone(), e);
        }
    }
}

#[derive(Default)]
pub(super) struct Ledger(Mutex<Records>);
impl Ledger {
    // Always attempt all three reads, even when the first one fails.
    pub(super) fn begin_process(&self, cache: Option<PathBuf>, data: Option<PathBuf>, temp: &Path) {
        let Ok(mut state) = self.0.lock() else { return };
        state.index = cache.map(|dir| dir.join("code-waits-next.json"));
        state.temporary_token = data.as_deref().map(|dir| RestartIndex::temporary_path(temp, dir));
        state.restart_token = data.map(|dir| dir.join("code-waits-next.token"));
        let index = state
            .index
            .as_deref()
            .and_then(RestartIndex::take::<RestartIndex>);
        let token = state
            .restart_token
            .as_deref()
            .and_then(RestartIndex::take::<[u8; 16]>);
        let temporary = state.temporary_token.as_deref().and_then(RestartIndex::take_temporary);
        if let (Some(index), Some(token), Some(temporary)) = (index, token, temporary) {
            if index.token == token && token == temporary {
                state.incoming = index.attempts;
            }
        }
    }
    pub(super) fn bind(&self, owner: &str) {
        if let Ok(mut state) = self.0.lock() {
            if let Some(attempts) = state.incoming.remove(partition(owner)) {
                state.incoming.insert(owner.to_owned(), attempts);
            }
        }
    }
    // Only the application exit path may create restartable records.
    // A window teardown removes its entries even if unlink fails.
    pub(super) fn prepare_restart(&self) {
        let Ok(mut state) = self.0.lock() else { return };
        let at = now();
        state.prune(at);
        let mut next = HashMap::<String, HashSet<String>>::new();
        for (id, e) in state.entries.drain() {
            if e.prepare_restart(at) {
                next.entry(partition(&e.wait.launch.owner).to_owned())
                    .or_default()
                    .insert(id);
            }
        }
        // Retry invalidation if a location has recovered since startup.
        for path in [&state.index, &state.restart_token].into_iter().flatten() {
            RestartIndex::invalidate(path);
        }
        if let Some(path) = &state.temporary_token {
            let _ = fs::remove_file(path);
        }
        if next.is_empty() {
            return;
        }
        let (Some(index), Some(token), Some(temporary)) =
            (&state.index, &state.restart_token, &state.temporary_token)
        else {
            return;
        };
        let handoff = RestartIndex {
            token: uuid::Uuid::new_v4().into_bytes(),
            attempts: next,
        };
        if RestartIndex::save(index, &handoff)
            .and_then(|()| RestartIndex::save(token, &handoff.token))
            .and_then(|()| RestartIndex::save(temporary, &handoff.token))
            .is_err()
        {
            RestartIndex::invalidate(index);
            RestartIndex::invalidate(token);
            eprintln!(
                "Code could not save the waits for restart. Manual continuation is required."
            );
        }
    }
    pub(super) fn stop(&self, owner: &str, session: &str) {
        if let Ok(mut state) = self.0.lock() {
            state.stop_matching(|e| e.matches(owner, session));
        }
    }
    pub(super) fn stop_window(&self, label: &str) {
        let belongs = |owner: &str| {
            owner
                .split_once(':')
                .is_some_and(|(_, window)| window == label)
        };
        if let Ok(mut state) = self.0.lock() {
            // Include handoffs bound before the first pending-list request.
            state.incoming.retain(|owner, _| !belongs(owner));
            state.stop_matching(|e| belongs(&e.wait.launch.owner));
        }
    }
    pub(super) fn allow_page_input(&self, owner: &str, session: &str, payload: &Value) -> bool {
        let kind = payload["type"].as_str().unwrap_or_default();
        if kind.starts_with("__quota_") {
            return false;
        }
        if !matches!(kind, "user" | "steer" | "exit") {
            return true;
        }
        let Ok(mut state) = self.0.lock() else {
            return false;
        };
        state.prune(now());
        if state
            .entries
            .values()
            .any(|e| e.matches(owner, session) && e.reserved())
        {
            return false;
        }
        state.entries.retain(|_, e| !e.matches(owner, session));
        true
    }
    pub(super) fn allow_launch(
        &self,
        owner: &str,
        session: &str,
        launch: Option<&Launch>,
        restore: Option<&Restore>,
    ) -> bool {
        let Ok(mut state) = self.0.lock() else {
            return false;
        };
        state.prune(now());
        if let Some(Restore(wait)) = restore {
            return launch == Some(&wait.launch)
                && state.entries.get(&wait.attempt).is_some_and(|e| {
                    e.matches(owner, session) && e.journal.is_some() && e.checking.is_none()
                });
        }
        if state
            .entries
            .values()
            .any(|e| e.matches(owner, session) && e.reserved())
        {
            return false;
        }
        state.entries.retain(|_, e| !e.matches(owner, session));
        true
    }
    pub(super) fn restored(&self, restore: &Restore, gen: u64) {
        if let Ok(mut state) = self.0.lock() {
            if let Some(e) = state.entries.get_mut(&restore.0.attempt) {
                e.gen = Some(gen);
            }
        }
    }
}

// Run before dispatching the page's approval line. A reload that reasserts
// the same choice preserves consent. A change revokes it before the next probe.
pub(super) fn approval_requested(
    agents: &Sidecars,
    key: &str,
    owner: &str,
    session: &str,
    level: &Value,
) {
    let Ok(mut records) = agents.quota.0.lock() else { return };
    agents.expect_quota_approval(key, level);
    records.stop_matching(|e| {
        let revoke = e.matches(owner, session)
            && !e.committing
            && e.wait.launch.info["aprovacao"] != *level;
        if revoke && e.checking.is_some() {
            agents.send_line(
                key,
                &json!({"type":"__quota_cancel","attempt":e.wait.attempt}).to_string(),
            );
        }
        revoke
    });
}

fn verified(window: &WebviewWindow, scope: &str, launch: &Launch) -> bool {
    window
        .state::<resume_owner::ResumeOwners>()
        .still_bound(window.label(), scope)
        && matches!(pasta_autorizada(window, launch.folder()), Ok(true))
}

pub(super) fn request(
    window: &WebviewWindow,
    req: &str,
    v: &Value,
    method: &str,
    owner_window: &str,
    grant: resume_owner::Grant,
) {
    let denied = || reply(window, req, false, json!({"codigo":"quota_refused"}));
    let action = v["action"].as_str().unwrap_or_default().to_owned();
    let session = v["session"].as_str().unwrap_or_default().to_owned();
    let attempt = v["attempt"].as_str().unwrap_or_default().to_owned();
    let owner = grant.quota_owner.clone();
    let key = chave(owner_window, &session);
    let sidecars = window.state::<Sidecars>();
    let approval = v["approval"].clone();
    let selected = v["selectedApproval"].clone();
    if method == "resumeQuota" && action == "restore" {
        let Some(wait) = sidecars.quota.0.lock().ok().and_then(|mut records| {
            records
                .authorized(&owner, &session, &attempt, &approval, &selected)
                .filter(|e| e.valid(&owner, now()) && e.journal.is_some() && e.checking.is_none())
                .map(|e| e.wait.clone())
        }) else {
            return denied();
        };
        if sidecars.existe(&key) || !verified(window, &grant.scope, &wait.launch) {
            return denied();
        }
        return sessao::spawn(
            window,
            req,
            &wait.launch.spawn_request(),
            owner_window,
            grant,
            Some(Restore(wait)),
        );
    }
    let arm_run = v.get("run").cloned();
    let method = method.to_owned();
    let owner_window = owner_window.to_owned();
    super::fora_da_ui(window, req, move |w| {
        let failure = (false, json!({"codigo":"quota_refused"}));
        let Ok(dir) = w.app_handle().path().app_data_dir() else {
            return failure;
        };
        let dir = dir.join("code-waits-v2").join(partition(&owner));
        let agents = w.state::<Sidecars>();
        let Ok(mut records) = agents.quota.0.lock() else {
            return failure;
        };
        // A request queued before sign-out must not restore a wait after cleanup.
        if !w
            .state::<resume_owner::ResumeOwners>()
            .still_bound(w.label(), &grant.scope)
        {
            return failure;
        }
        records.prune(now());
        records.load(&dir, &owner, now(), awake::Awake::acquire);
        if method == "quotaCheck" && action == "pending" {
            let waits: Vec<_> = records
                .entries
                .values()
                .filter(|e| e.wait.launch.owner == owner && e.reserved())
                .map(|e| e.state(!agents.existe(&chave(&owner_window, &e.wait.launch.session))))
                .collect();
            return (true, json!({"waits":waits}));
        }
        if method == "cancelQuota" {
            if !records.cancel(&owner, &session, &attempt) {
                return failure;
            }
            agents.send_line(
                &key,
                &json!({"type":"__quota_cancel","attempt":attempt}).to_string(),
            );
            return (true, json!({"cancelled":true}));
        }
        let Some(entry) = records.authorized(&owner, &session, &attempt, &approval, &selected)
        else {
            return failure;
        };
        if !entry.gen.is_some_and(|gen| {
            entry.wait.launch.current(&agents, &key, gen) && agents.idle_for_quota(&key, gen)
        }) || !verified(w, &grant.scope, &entry.wait.launch)
            || !entry.valid(&owner, now())
        {
            return failure;
        }
        if method == "quotaCheck" && action == "arm" {
            if !entry.bind_run(arm_run) {
                return failure;
            }
            if entry.journal.is_none() {
                let Some(awake) =
                    awake::Awake::acquire(entry.deadline.saturating_duration_since(Instant::now()))
                else {
                    return failure;
                };
                let Some(path) = entry.wait.persist(&dir) else {
                    return failure;
                };
                entry.journal = Some(path);
                entry.awake = Some(awake);
            }
            return (true, json!({"armed":true,"wait":entry.state(false)}));
        }
        if method != "resumeQuota" || !action.is_empty() || !entry.can_check(&owner, now()) {
            return failure;
        }
        // The account and usage lookups are read-only. Consent can still be
        // withdrawn until a *second*, private message commits the new turn.
        let probe = entry.wait.probe();
        entry.checking = Some(Instant::now());
        if !agents.send_line(&key, &probe.to_string()) {
            entry.remove();
            records.entries.remove(&attempt);
            return failure;
        }
        (true, json!({"checking":true}))
    });
}

/// Private engine lines are consumed before logging, numbering and replay.
pub(super) fn runner_event(
    window: &WebviewWindow,
    scope: &str,
    key: &str,
    gen: u64,
    launch: Option<&Launch>,
    line: String,
) -> Option<String> {
    let Ok(v) = serde_json::from_str::<Value>(&line) else {
        return None;
    };
    let Some(kind) = v["type"].as_str().filter(|s| s.starts_with("__quota_")) else {
        return Some(line);
    };
    let launch = launch?;
    let agents = window.state::<Sidecars>();
    if kind == "__quota_offer" {
        let launch = &launch.at_level(&agents.quota_approval(key, gen)?)?;
        let proof: Proof = serde_json::from_value(v["proof"].clone()).ok()?;
        let created = now();
        if !verified(window, scope, launch)
            || !proof.valid()
            || !launch.confirms_approval(&v["approval"])
        {
            return None;
        }
        let wait = Wait {
            launch: launch.clone(),
            proof,
            created,
            run: None,
            attempt: uuid::Uuid::new_v4().to_string(),
            revision: launch.revision()?,
        };
        if !wait.eligible(&launch.owner, created) {
            return None;
        }
        let mut records = agents.quota.0.lock().ok()?;
        records.prune(now());
        if !launch.current(&agents, key, gen)
            || !agents.idle_for_quota(key, gen)
            || records
                .entries
                .values()
                .any(|e| e.matches(&launch.owner, &launch.session))
        {
            return None;
        }
        let event = wait.event("quota_offer", wait.proof.reset);
        records
            .entries
            .insert(wait.attempt.clone(), Active::new(wait, created, Some(gen)));
        return Some(event.to_string());
    }
    let attempt = v["attempt"].as_str()?;
    // Git may take seconds. Let cancellation win while this check runs.
    let revision = if kind == "__quota_ready" && verified(window, scope, launch) {
        launch.revision()
    } else {
        None
    };
    let mut records = agents.quota.0.lock().ok()?;
    let entry = records
        .entries
        .get_mut(attempt)
        .filter(|e| e.gen == Some(gen) && e.checking.is_some())?;
    let pinned = &entry.wait.launch;
    if &launch.at_level(pinned.info["aprovacao"].as_str()?)? != pinned {
        return None;
    }
    if entry.committing {
        let event = match kind {
            "__quota_started" => "quota_started",
            "__quota_refused" => "quota_refused",
            _ => return None,
        };
        let entry = records.entries.remove(attempt)?;
        return Some(entry.wait.event(event, entry.due).to_string());
    }
    let at = now();
    let valid = entry.valid(&launch.owner, at)
        && pinned.current(&agents, key, gen)
        && entry.awake.is_some()
        && verified(window, scope, launch)
        && agents.idle_for_quota(key, gen);
    if valid && kind == "__quota_blocked" && entry.postpone(v["reset"].as_i64()?, at) {
        return Some(entry.state(false).to_string());
    }
    let ready = valid && entry.wait.runner_ready(&v);
    let sent = entry
        .claim(ready, revision.as_deref(), at)
        .is_some_and(|line| agents.send_quota_commit(key, gen, &line));
    if sent {
        // A successful pipe write is not an acknowledgement. Wait for the
        // runner's final deadline and idle checks before showing a live turn.
        return None;
    }
    let entry = records.entries.remove(attempt)?;
    agents.send_line(
        key,
        &json!({"type":"__quota_cancel","attempt":attempt}).to_string(),
    );
    Some(entry.wait.event("quota_refused", entry.due).to_string())
}
