//! Local registry of **Claude Code account profiles** for Code mode (ADR-033).
//!
//! ## What it is for
//!
//! Someone with more than one Claude Code subscription — one from the company, one
//! personal — switches between them with an environment variable, usually set by a shell
//! alias. The Desktop never goes through a shell: it spawns `claude-runner` directly, so
//! that alias never runs. Without this module, Code mode could only reach the account the
//! app's own environment happens to select, and there was no way to pick.
//!
//! ## How the chosen profile reaches the child process
//!
//! 1. **The registry.** `contas-claude.json`, in the app's configuration directory
//!    (`app_config_dir()`, see `arquivo()`), holds each profile as `{id, rotulo, dir, var}`,
//!    plus the `selecionada` ID. `do_json()` reads it:
//!    - `var` is one of the two names of [`Var`]. It comes from the registered profile:
//!      from the shell discovery below, or from a hand edit of the file. It never comes
//!      from the page, and it is never guessed from the directory's name.
//!    - An entry written before the field existed has no `var` (or `null`), and reads as
//!      `CLAUDE_CONFIG_DIR`, the original mechanism.
//!    - An entry whose `var` holds any other value is dropped, not reinterpreted (since 1.39.2).
//! 2. **The page sends an ID.** It never sends a path or a variable. [`resolver`] turns the
//!    ID into an [`Alvo`], the profile's variable and directory, after checking that the
//!    directory exists at that moment.
//!    - [`PADRAO`] resolves to `None`.
//!    - An unknown ID, or a directory that is gone, is an [`Erro`], never a fallback to the
//!      default.
//!    - Every path that runs or configures the client resolves through this one function,
//!      so none can disagree about the account:
//!      - the turn (`code_bridge/sessao.rs`);
//!      - in `code_bridge.rs`: the model list (`claudeModels`), the Usage read (`claudeUsage`),
//!        the login status query (`claudeAuthStatus`), the login (`claudeAuthLoginStart`) and
//!        the subscription token terminal (`claudeSubscriptionConnect`);
//!      - the `settings.json` destination of "Connect my CLI" (`cli_config.rs`). It resolves
//!        the registry's `selecionada` ID, not one the page sends. A `CLAUDE_CONFIG_DIR`
//!        profile gets the file in its own directory. A credential-only profile and the
//!        default get it in the shared `~/.claude`, the configuration they actually read.
//! 3. **[`aplicar`] puts the pair on one child.** It calls `Command::env(var, dir)` on that
//!    `Command` only, never on the app's own environment, so two windows can run on two
//!    accounts at once. It sets exactly one variable, and for `None` it sets nothing.
//!
//! ## The two variables are not interchangeable
//!
//! - **`CLAUDE_CONFIG_DIR`** selects the whole configuration home: settings, history,
//!   `projects/` and `sessions/`, and the login keyed by that directory. This was measured on
//!   the owner's Linux machine (ADR-033, 05/09/2026), whose profiles are `~/.claude-blue3`
//!   and `~/.claude-pessoal`.
//! - **`CLAUDE_SECURESTORAGE_CONFIG_DIR`** separates only the credentials. It keys the login
//!   in the credential store, and the configuration home stays shared. This was measured on
//!   the owner's Mac (08/09/2026), where the directory is only a key string and stays empty.
//!
//! Both feed the same credential key. When both are set, the securestorage one decides it.
//! Registering one variable's directory as the other's runs the client on the right login
//! with a blank configuration home, or on no login at all, depending on the operating
//! system. `docs/code/CONTAS-CLAUDE.md` has both measurements and those failure modes.
//!
//! ## What `aplicar` does not do
//!
//! It adds one variable and removes nothing. Every other variable of the child is whatever
//! its caller left there:
//! - The turn (`code_bridge/sessao.rs`), the model list and the Usage read
//!   (`code_bridge/motores.rs`), and the login status query and the login
//!   (`code_bridge/login.rs`) start from the app's own environment. A `CLAUDE_*` variable the
//!   app itself was launched with passes through to them.
//! - The subscription token terminal (`code_bridge/assinatura/pty.rs`) clears the
//!   environment first and passes a closed list, which has no `CLAUDE_*` variable. Only then
//!   does [`aplicar`] add the profile's variable. A credential-only profile therefore runs
//!   there on the shared configuration home, with only its credential key separated.
//! - The Usage read of a `CLAUDE_SECURESTORAGE_CONFIG_DIR` profile also sets
//!   `CLAUDE_CONFIG_DIR` to a home of its own in the app cache ([`casa_para_uso`]), because
//!   such profiles share the client's usage cache.
//!
//! ## The seed
//!
//! `carregar()` falls back to [`semente`] only when it has no registry to read: no
//! configuration directory, no file, a file it cannot read, or one that does not parse.
//! A file that does not parse has two possible outcomes:
//! - **It is moved aside.** The original is kept next to it as
//!   `contas-claude.json.unreadable-<seconds>`, and the Desktop tries to write the seed in
//!   its place.
//! - **Moving it aside fails.** The original stays where it is, untouched, and the seed is
//!   answered for that read only, without being written.
//! - The seed offers the default profile.
//! - It adds each of the two known profiles, `~/.claude-blue3` and `~/.claude-pessoal` (both
//!   `CLAUDE_CONFIG_DIR`), whose directory exists.
//! - A valid registry is read as it is, and the seed never replaces it.
//!
//! Profiles of any other layout, credential-only ones included, come from the shell discovery
//! below or a hand edit. Whether to keep or remove the seed is the owner's decision, recorded
//! in `.continue/contas-claude-macos.md`.
//!
//! ## The rule that decides the design: the page sends an ID, never a path
//!
//! Same line as [ADR-026](../../docs/decisoes.md) (the page proposes values, the native
//! side builds the file) and [ADR-031](../../docs/decisoes.md) (the folder fence comes
//! from the user's gesture, not from the path the page sends). A remote page — or an XSS
//! in it — that could name a directory would point the agent's credentials wherever it
//! liked. It names an **ID from a closed list**; this module resolves the ID.
//!
//! The person's `.bashrc` and `.zshrc` are **never parsed**: parsing someone's rc file to find out
//! what to run is the opposite of a closed list. Discovery ASKS THE SHELL — functions and,
//! since 1.13.1, aliases — which names set an account variable, and the person confirms each
//! candidate before it is registered. Until 1.13.1 only functions were asked: the owner's
//! Linux machines define `claude-me` and `claude-b3` as `alias` lines in `~/.bashrc`, and the
//! detect button found nothing on a machine that had both (ADR-041).
//!
//! ## What a profile is, and what it is not
//!
//! A profile is a label, a variable and a directory. `disponivel` means **the directory
//! exists** — nothing more, and for a credential-only profile on macOS the directory is only
//! a key string. It is not a claim that the login inside it is valid, has not
//! expired, or belongs to the organization on the label. The labels are the user's own
//! words; this code never verifies an identity and must never render one as verified.
//!
//! Credentials are never read, copied, moved or created here. `claude login` stays with
//! the official client.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use tauri::{AppHandle, Manager};

/// Where the registry lives, next to `pastas-autorizadas.json` and `modo-code-bindings.json`.
const ARQUIVO: &str = "contas-claude.json";

/// The ID that means "no `CLAUDE_CONFIG_DIR` at all — whatever the CLI defaults to".
///
/// It is always offered, it has no directory, and it is **never** the destination of a
/// fallback: an unknown or broken ID fails loudly instead of quietly landing here. A named
/// profile that silently resolved to the default would run the turn under an account the
/// user did not choose, and the screen would still say the name they picked.
pub const PADRAO: &str = "padrao";

/// Which environment variable a profile switches accounts with.
///
/// 🔴 A closed enum of exactly two, and it is the whole reason this type exists. The two
/// are NOT interchangeable: `CLAUDE_CONFIG_DIR` moves the entire configuration home —
/// settings, history, `projects/`, `sessions/` — while `CLAUDE_SECURESTORAGE_CONFIG_DIR`
/// moves the credential key and nothing else, which is what "shared configuration,
/// separate logins" means. Storing one directory and guessing the variable would run a
/// turn under a configuration nobody chose, and on macOS it would hand the client a blank
/// home while the screen kept naming the account the person picked.
///
/// Measured on 08/09/2026: the owner's Linux machine separates accounts the first way and
/// the Mac the second. Both are legitimate; the registry has to say which.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Var {
    /// The whole configuration home. The original mechanism (ADR-033, Linux).
    ConfigDir,
    /// The credential key only; the configuration home stays shared.
    SecureStorage,
}

impl Var {
    pub fn nome(self) -> &'static str {
        match self {
            Var::ConfigDir => "CLAUDE_CONFIG_DIR",
            Var::SecureStorage => "CLAUDE_SECURESTORAGE_CONFIG_DIR",
        }
    }

    /// Parses what a file or the page may carry. Unknown text is **not** a variable, and
    /// the caller drops the entry rather than falling back to a guess.
    pub fn de_str(s: &str) -> Option<Self> {
        match s.trim() {
            "CLAUDE_CONFIG_DIR" => Some(Var::ConfigDir),
            "CLAUDE_SECURESTORAGE_CONFIG_DIR" => Some(Var::SecureStorage),
            _ => None,
        }
    }
}

/// One profile. `dir` is empty exactly for [`PADRAO`], and `var` is meaningless there.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Conta {
    pub id: String,
    pub rotulo: String,
    pub dir: String,
    pub var: Var,
}

/// A resolved profile: which variable to set, and to what. Carried together because the
/// pair is the answer — a directory without its variable is half of one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Alvo {
    pub var: Var,
    pub dir: PathBuf,
}

/// Why an ID did not resolve. The page gets the code, not a filesystem detail.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Erro {
    /// The ID is not in the registry.
    Desconhecida,
    /// The ID is known, but its directory is gone.
    Indisponivel,
}

impl Erro {
    pub fn codigo(self) -> &'static str {
        match self {
            Erro::Desconhecida => "conta_desconhecida",
            Erro::Indisponivel => "conta_indisponivel",
        }
    }

    /// User-facing text (Portuguese — product copy, the one carve-out of the language rule).
    pub fn mensagem(self) -> &'static str {
        match self {
            Erro::Desconhecida => "conta desconhecida — escolha uma conta da lista",
            Erro::Indisponivel => {
                "a pasta de configuração desta conta não está mais no lugar — refaça o login \
                 do Claude Code nela ou escolha outra conta"
            }
        }
    }
}

/// The profiles seeded on a machine that has never had this file, given a home directory
/// and the two well-known directories. **Pure**, so the seeding rule has a proof that does
/// not need an `AppHandle` or a real `$HOME`.
///
/// ⚠️ "Well-known" means **known to the Linux machine of ADR-033**, not universal. The two
/// names below are one machine's layout, and a machine that arranges its accounts
/// differently — the owner's Mac does — gets a seed of exactly one entry, the default. The
/// seed is a guess about someone's home directory; it is right to guess conservatively, and
/// it is wrong to present the guess as the only way a profile can come to exist.
///
/// A named profile is seeded **only when its directory already exists**. We do not create
/// directories: an empty `~/.claude-pessoal` invented by us would list as an account and
/// then fail at the first turn, which is worse than not offering it. Absence of the
/// directory is the most reliable "not set up here" signal available without scanning the
/// disk — the same reasoning `cli_config.rs` uses to decide a CLI is not installed.
pub fn semente(home: &Path, existe: &dyn Fn(&Path) -> bool) -> Vec<Conta> {
    let mut contas = vec![Conta {
        id: PADRAO.into(),
        rotulo: "Padrão do sistema".into(),
        dir: String::new(),
        var: Var::ConfigDir, // sem diretório, nada é setado; o campo não é lido
    }];
    for (id, rotulo, pasta) in [
        ("empresa-blue3", "Empresa · Blue3", ".claude-blue3"),
        ("pessoal", "Pessoal", ".claude-pessoal"),
    ] {
        let dir = home.join(pasta);
        if existe(&dir) {
            contas.push(Conta {
                id: id.into(),
                rotulo: rotulo.into(),
                dir: dir.to_string_lossy().to_string(),
                // The two seeded names are configuration homes — that is what they were
                // measured to be on the machine of ADR-033.
                var: Var::ConfigDir,
            });
        }
    }
    contas
}

/// An ID the page may send: lowercase, digits and dashes, starting with an alphanumeric.
///
/// The ID reaches `serde_json` and comes back out in error messages and in the reply the
/// page reads, so the shape is fenced here rather than trusted. It is also the key a
/// hand-edited file can carry, and a key with a slash or a `..` in it is the beginning of
/// a path where a path does not belong.
pub fn id_valido(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && id.starts_with(|c: char| c.is_ascii_lowercase() || c.is_ascii_digit())
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// Is this a directory we are willing to hand to a child process as `CLAUDE_CONFIG_DIR`?
///
/// Absolute, and inside the user's home. The registry file is hand-editable by design (a
/// second machine registers its own paths there), so what comes off the disk is validated
/// on every read — the same posture as `server::load`, which revalidates the stored URL
/// because the rule may have hardened since it was written.
///
/// `/etc` and friends are out not because reading them would break anything, but because a
/// configuration directory outside the user's home is not a thing this feature has any
/// reason to produce, and the narrow rule is the one that can be checked.
pub fn dir_valido(home: &Path, dir: &str) -> bool {
    let p = Path::new(dir);
    !dir.is_empty() && p.is_absolute() && p.starts_with(home)
}

/// Discards whatever does not survive validation, and guarantees [`PADRAO`] is present.
///
/// Discards rather than repairs: a half-understood entry that we "fixed" would run a turn
/// under a directory nobody wrote down. [`PADRAO`] is re-inserted at the front because a
/// hand-edited file that dropped it would leave the user with no way back to the CLI's own
/// default.
pub fn normalizar(home: &Path, contas: Vec<Conta>) -> Vec<Conta> {
    let mut saida: Vec<Conta> = Vec::new();
    for c in contas {
        if c.id == PADRAO {
            continue; // reinserido abaixo, com o rótulo e o dir vazio canônicos
        }
        if !id_valido(&c.id) || !dir_valido(home, &c.dir) || c.rotulo.trim().is_empty() {
            continue;
        }
        if saida.iter().any(|x: &Conta| x.id == c.id) {
            continue;
        }
        saida.push(c);
    }
    saida.insert(
        0,
        Conta {
            id: PADRAO.into(),
            rotulo: "Padrão do sistema".into(),
            dir: String::new(),
            var: Var::ConfigDir, // sem diretório, nada é setado; o campo não é lido
        },
    );
    saida
}

/// Resolve an ID to the directory a child process should get.
///
/// `Ok(None)` is [`PADRAO`]: the child inherits nothing and the CLI picks its own default.
/// `Ok(Some(dir))` is a named profile whose directory is there right now — checked at
/// resolve time, not at load time, because the user may have moved it since the app opened.
///
/// **There is no fallback arm, and that is the point.** Both `claude_models` and `spawn`
/// call this one function, so discovery and the turn cannot end up on different accounts —
/// which is the failure this whole feature exists to make impossible.
pub fn resolver(contas: &[Conta], id: &str) -> Result<Option<Alvo>, Erro> {
    let conta = achar(contas, id).ok_or(Erro::Desconhecida)?;
    if conta.dir.is_empty() {
        return Ok(None);
    }
    let p = PathBuf::from(&conta.dir);
    if p.is_dir() {
        Ok(Some(Alvo { var: conta.var, dir: p }))
    } else {
        Err(Erro::Indisponivel)
    }
}

/// The profile an ID names, with the same reading as [`resolver`]: an empty ID is [`PADRAO`].
/// One lookup for both, so the label the login confirmation shows (1.6.38) is the label of
/// the profile the login then runs on.
pub fn achar<'a>(contas: &'a [Conta], id: &str) -> Option<&'a Conta> {
    let alvo = if id.trim().is_empty() { PADRAO } else { id.trim() };
    contas.iter().find(|c| c.id == alvo)
}

/// Applies the resolved directory to **one child process**.
///
/// 🔴 `Command::env`, never `std::env::set_var`. Two windows can be on two accounts at the
/// same time; a process-wide variable would make whichever window spawned last decide for
/// the other, and the other window's screen would keep showing the account it had picked.
pub fn aplicar(cmd: &mut std::process::Command, alvo: Option<&Alvo>) {
    if let Some(a) = alvo {
        cmd.env(a.var.nome(), &a.dir);
    }
}

/// Where the Usage tab's read of a profile keeps the client's configuration home (1.27.0).
///
/// 🔴 The Claude Code client caches the plan limits in its configuration home
/// (`cachedUsageUtilization` in `.claude.json`). A [`Var::SecureStorage`] profile moves only the
/// credential key, so every such profile shares that home — and, measured on 13/10/2026, the second
/// account read answered with the FIRST one's numbers, to the microsecond. The read therefore runs
/// with a home of its own, here in the app's cache, and never in the profile's directory, which
/// belongs to the person. A [`Var::ConfigDir`] profile already has its own home, and the default
/// account has no other: both return `None`.
pub fn casa_para_uso(alvo: Option<&Alvo>, id: &str, cache: &Path) -> Option<PathBuf> {
    let a = alvo?;
    if a.var != Var::SecureStorage {
        return None;
    }
    // The ID comes from the registry, but it becomes a path component: nothing but [A-Za-z0-9_-].
    let seguro: String = id
        .trim()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    if seguro.is_empty() {
        return None;
    }
    Some(cache.join("uso-claude").join(seguro))
}

// ── descoberta: perguntar ao shell, nunca ler o `.zshrc` ─────────────────────────

/// A profile the shell knows about and the registry does not yet.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Candidato {
    /// The shell function's or alias's name, as the person types it: `claude-me`, `claude-b3`.
    pub alias: String,
    pub var: Var,
    pub dir: String,
    /// The directory exists. Same meaning as `disponivel` elsewhere: nothing about login.
    pub disponivel: bool,
}

/// The separator between a function's or alias's name and its body in [`SCRIPT_ZSH`]/[`SCRIPT_BASH`].
///
/// A control character and not `|` or `\t`: the body is arbitrary shell, and any printable
/// separator is a character the body may legitimately contain.
const SEP: char = '\u{1f}';

/// Asks **zsh** which of its functions and aliases set a Claude account variable, and prints each
/// as `name<SEP>body`, newlines flattened so one definition is one line. A function is what the
/// owner's Mac has (`~/.zshrc`); an alias is what his Linux machines have (`~/.bashrc`).
pub const SCRIPT_ZSH: &str = concat!(
    "for f in ${(k)functions}; do b=${functions[$f]}; case $b in (*CLAUDE_*CONFIG_DIR*) ",
    "print -r -- \"$f\"$'\\x1f'\"${b//$'\\n'/ }\";; esac; done; ",
    "for a in ${(k)aliases}; do b=${aliases[$a]}; case $b in (*CLAUDE_*CONFIG_DIR*) ",
    "print -r -- \"$a\"$'\\x1f'\"${b//$'\\n'/ }\";; esac; done"
);

/// The same for **bash**, whose functions live behind `declare` and whose aliases are listed by
/// `compgen -a` and printed by the `alias` builtin (`alias name='body'`, so the wrapper is peeled off).
///
/// 🔴 **Not `BASH_ALIASES`.** That table exists only from bash 4.0, and the `bash` a Mac has on its
/// `PATH` is 3.2 (the last GPLv2 release Apple ships): there `${!BASH_ALIASES[@]}` is empty, the aliases
/// vanish, and the functions still answer — a half-working discovery that looks like "no aliases". The
/// macOS CI job found it; `compgen -a` and `alias name` work from bash 2.04 on.
pub const SCRIPT_BASH: &str = concat!(
    "for f in $(declare -F | awk '{print $3}'); do b=$(declare -f \"$f\"); case $b in ",
    "*CLAUDE_*CONFIG_DIR*) printf '%s\\x1f%s\\n' \"$f\" \"${b//$'\\n'/ }\";; esac; done; ",
    "q=\"'\"; for a in $(compgen -a); do b=$(alias \"$a\"); b=${b#alias $a=}; b=${b#$q}; b=${b%$q}; case $b in ",
    "*CLAUDE_*CONFIG_DIR*) printf '%s\\x1f%s\\n' \"$a\" \"${b//$'\\n'/ }\";; esac; done"
);

/// Turns the shell's answer into candidates. **Pure**, because this is the half that can be
/// wrong in a way nobody notices: a body that assigns the variable some other way yields a
/// directory that is not the account's, and the screen would name a profile that
/// authenticates somewhere else.
///
/// What is accepted is deliberately narrow — a literal assignment, optionally quoted, whose
/// value expands to a path inside `$HOME` using nothing but `$HOME`/`~`. Anything computed
/// is **dropped, never guessed**: we do not evaluate the user's shell, we read one literal.
pub fn candidatos_de(saida: &str, home: &Path, existe: &dyn Fn(&Path) -> bool) -> Vec<Candidato> {
    let mut out: Vec<Candidato> = Vec::new();
    for linha in saida.lines() {
        let Some((alias, corpo)) = linha.split_once(SEP) else { continue };
        let alias = alias.trim();
        if alias.is_empty() || out.iter().any(|c| c.alias == alias) {
            continue;
        }
        // A ordem importa: o nome longo contém o curto, então procurar o curto primeiro
        // classificaria toda conta de credencial como conta de configuração.
        let (var, pos) = match corpo.find("CLAUDE_SECURESTORAGE_CONFIG_DIR=") {
            Some(i) => (Var::SecureStorage, i + "CLAUDE_SECURESTORAGE_CONFIG_DIR=".len()),
            None => match corpo.find("CLAUDE_CONFIG_DIR=") {
                Some(i) => (Var::ConfigDir, i + "CLAUDE_CONFIG_DIR=".len()),
                None => continue,
            },
        };
        let bruto = &corpo[pos..];
        let valor: String = if let Some(resto) = bruto.strip_prefix('"') {
            match resto.find('"') {
                Some(fim) => resto[..fim].to_string(),
                None => continue,
            }
        } else if let Some(resto) = bruto.strip_prefix('\'') {
            match resto.find('\'') {
                Some(fim) => resto[..fim].to_string(),
                None => continue,
            }
        } else {
            bruto.split_whitespace().next().unwrap_or_default().to_string()
        };
        let Some(dir) = expandir_home(&valor, home) else { continue };
        if !dir_valido(home, &dir) {
            continue;
        }
        let disponivel = existe(Path::new(&dir));
        out.push(Candidato { alias: alias.to_string(), var, dir, disponivel });
    }
    out.sort_by(|a, b| a.alias.cmp(&b.alias));
    out
}

/// `$HOME`, `${HOME}` or a leading `~` become the real home; anything else still carrying a
/// `$` is refused. Expanding further would mean evaluating the shell, which is the line this
/// module does not cross.
fn expandir_home(valor: &str, home: &Path) -> Option<String> {
    let h = home.to_string_lossy();
    let v = valor.trim();
    let v = if let Some(r) = v.strip_prefix("$HOME") {
        format!("{h}{r}")
    } else if let Some(r) = v.strip_prefix("${HOME}") {
        format!("{h}{r}")
    } else if v == "~" {
        h.to_string()
    } else if let Some(r) = v.strip_prefix("~/") {
        format!("{h}/{r}")
    } else {
        v.to_string()
    };
    if v.contains('$') || v.is_empty() {
        return None;
    }
    Some(v)
}

/// Runs the user's shell once and returns what it knows.
///
/// 🔴 **A deliberate gesture, never the boot path.** `is_dir()` is free and the seed uses it
/// at every launch; this starts an INTERACTIVE shell, which sources the person's own config
/// — arbitrary code, theirs, the same their terminal runs on every open. Half a second,
/// measured. It belongs to a button, and the caller is responsible for that.
pub fn descobrir(home: &Path, existe: &dyn Fn(&Path) -> bool) -> Vec<Candidato> {
    let shell = std::env::var("SHELL").unwrap_or_default();
    let (bin, script) = if shell.ends_with("bash") {
        ("bash", SCRIPT_BASH)
    } else {
        ("zsh", SCRIPT_ZSH)
    };
    descobrir_com(bin, script, home, None, existe)
}

/// `descobrir` with the shell and its home passed in, so a test can run a REAL shell against a
/// temporary rc file: what the shell answers is the half no fixture can stand in for (the first
/// version of the alias loop was a guess about `BASH_ALIASES` until it ran, and that guess was wrong on bash 3.2). `casa_do_filho`
/// becomes the child's `HOME`; `None` leaves the person's own.
pub(crate) fn descobrir_com(
    bin: &str,
    script: &str,
    home: &Path,
    casa_do_filho: Option<&Path>,
    existe: &dyn Fn(&Path) -> bool,
) -> Vec<Candidato> {
    // Interactive (`-i`), so it reads rc files — which may prompt or start daemons. Bounded
    // since 1.6.19: unbounded, a prompting rc froze the Settings screen for good.
    let mut shell = crate::processo::comando(bin);
    shell.arg("-ic").arg(script);
    if let Some(casa) = casa_do_filho {
        shell.env("HOME", casa);
    }
    let saida = crate::code_bridge::saida_com_prazo(shell, crate::code_bridge::PRAZO_SHELL_INTERATIVO);
    match saida {
        Ok(o) => candidatos_de(&String::from_utf8_lossy(&o.stdout), home, existe),
        Err(_) => Vec::new(),
    }
}

/// Registers a candidate by **alias**, resolving it natively.
///
/// 🔴 The page sends the alias and a label, never a path — the same fence as ADR-026/031,
/// and the reason this takes a name instead of the pair the page just saw on screen: a
/// compromised page that could send a directory would point the agent's credentials
/// wherever it liked. The path shown to the person is for CONFIRMATION; the one that gets
/// stored is the one the shell just answered on this call.
pub fn registrar_por_alias(app: &AppHandle, alias: &str, rotulo: &str) -> Result<Vec<Conta>, Erro> {
    let home = home();
    let existe = |p: &Path| p.is_dir();
    let cand = descobrir(&home, &existe)
        .into_iter()
        .find(|c| c.alias == alias.trim())
        .ok_or(Erro::Desconhecida)?;
    let id: String = cand
        .alias
        .to_lowercase()
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() || ch == '-' { ch } else { '-' })
        .collect();
    if !id_valido(&id) {
        return Err(Erro::Desconhecida);
    }
    let _trava = travar();
    let (mut contas, selecionada) = registro_travado(app);
    contas.retain(|c| c.id != id);
    contas.push(Conta {
        id,
        rotulo: if rotulo.trim().is_empty() { cand.alias.clone() } else { rotulo.trim().into() },
        dir: cand.dir,
        var: cand.var,
    });
    let contas = normalizar(&home, contas);
    gravar(app, &contas, &selecionada);
    Ok(contas)
}

// ── disco ──────────────────────────────────────────────────────────────────────

fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" })
        .map(PathBuf::from)
        .unwrap_or_default()
}

fn arquivo(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_config_dir().ok()?;
    let _ = std::fs::create_dir_all(&dir);
    Some(dir.join(ARQUIVO))
}

fn do_json(v: &serde_json::Value) -> (Vec<Conta>, String) {
    let contas = v
        .get("contas")
        .and_then(|c| c.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|c| {
                    // Absent means the original mechanism: a file written before this field
                    // existed describes a `CLAUDE_CONFIG_DIR` profile, and reading it as
                    // anything else would change what every fleet entry means on upgrade.
                    // Present but unrecognised drops the entry. Until 1.39.2 it became
                    // `CLAUDE_CONFIG_DIR` (the comment said `normalizar` dropped it, and nothing
                    // did), so a misspelt credential-only profile ran turns under a whole other
                    // configuration home: another account, with nothing on screen saying so.
                    let var = match c.get("var") {
                        None | Some(serde_json::Value::Null) => Var::ConfigDir,
                        Some(t) => Var::de_str(t.as_str()?)?,
                    };
                    Some(Conta {
                        id: c.get("id").and_then(|x| x.as_str()).unwrap_or_default().into(),
                        rotulo: c.get("rotulo").and_then(|x| x.as_str()).unwrap_or_default().into(),
                        dir: c.get("dir").and_then(|x| x.as_str()).unwrap_or_default().into(),
                        var,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let selecionada = v
        .get("selecionada")
        .and_then(|x| x.as_str())
        .unwrap_or(PADRAO)
        .to_string();
    (contas, selecionada)
}

fn para_json(contas: &[Conta], selecionada: &str) -> serde_json::Value {
    serde_json::json!({
        "contas": contas
            .iter()
            .filter(|c| c.id != PADRAO) // o padrão é implícito; gravá-lo convidaria a editá-lo
            .map(|c| serde_json::json!({ "id": c.id, "rotulo": c.rotulo, "dir": c.dir, "var": c.var.nome() }))
            .collect::<Vec<_>>(),
        "selecionada": selecionada,
    })
}

/// The registry as it stands: profiles plus the persisted selection.
///
/// **Never fails.** A missing file seeds from the well-known directories and writes it once
/// (the same shape as `pastas_autorizadas`); corrupted JSON falls back to that seed. A
/// registry that could not be read must not be a Code mode that will not open.
///
/// The persisted selection is revalidated: a profile removed from the file by hand, or a
/// directory that moved, leaves the selection pointing at nothing, and the answer is
/// [`PADRAO`] — the one place falling back to the default is right, because no turn has
/// been launched yet and the user is about to see which account is selected.
pub fn registro(app: &AppHandle) -> (Vec<Conta>, String) {
    carregar_travado(arquivo(app).as_deref(), &home(), &|p| p.is_dir())
}

/// One lock for the registry file. Tauri runs commands on several threads, and a read can move the
/// file aside and write the seed while a writer replaces it. Two reads of a file that does not parse
/// at once, in the same second, made the second move the seed over the copy of the person's file
/// that the first had just kept. A poisoned lock is taken anyway: a panic elsewhere must not lock
/// the person out of their accounts.
static TRAVA: Mutex<()> = Mutex::new(());

fn travar() -> MutexGuard<'static, ()> {
    TRAVA.lock().unwrap_or_else(|e| e.into_inner())
}

/// [`carregar`] under [`TRAVA`]: what [`registro`] runs, without the app, so the lock has a proof.
fn carregar_travado(caminho: Option<&Path>, casa: &Path, existe: &dyn Fn(&Path) -> bool) -> (Vec<Conta>, String) {
    let _trava = travar();
    carregar(caminho, casa, existe)
}

/// [`registro`] for a caller that already holds [`TRAVA`] (a read-modify-write: taking it twice would
/// wait on itself).
fn registro_travado(app: &AppHandle) -> (Vec<Conta>, String) {
    carregar(arquivo(app).as_deref(), &home(), &|p| p.is_dir())
}

/// [`registro`] without the app, so the file rules have a proof.
///
/// **The seed is never written over a file the person has.** Until 1.39.2 a file that did not
/// parse (one stray comma in a hand edit, which this file invites: a second machine registers
/// its paths there) was replaced by the seed on the next read, and every profile in it was
/// gone without a word. Now a file that does not parse is moved aside, next to the original
/// as `contas-claude.json.unreadable-<seconds>`, before the seed takes its place; and a file
/// that exists but cannot be read, or cannot be moved aside, is left alone: the seed is
/// answered for this read and not written.
fn carregar(caminho: Option<&Path>, casa: &Path, existe: &dyn Fn(&Path) -> bool) -> (Vec<Conta>, String) {
    if let Some(p) = caminho {
        match std::fs::read_to_string(p) {
            Ok(texto) => match serde_json::from_str::<serde_json::Value>(&texto) {
                Ok(bruto) => {
                    let (contas, selecionada) = do_json(&bruto);
                    let contas = normalizar(casa, contas);
                    let selecionada = if contas.iter().any(|c| c.id == selecionada) {
                        selecionada
                    } else {
                        PADRAO.to_string()
                    };
                    return (contas, selecionada);
                }
                Err(_) => {
                    let segundos = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_secs())
                        .unwrap_or_default();
                    let ao_lado = nome_ao_lado(p, segundos);
                    if std::fs::rename(p, &ao_lado).is_err() {
                        return (semente(casa, existe), PADRAO.to_string());
                    }
                }
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return (semente(casa, existe), PADRAO.to_string()),
        }
    }

    let contas = semente(casa, existe);
    if let (Some(p), Ok(s)) = (
        caminho,
        serde_json::to_string_pretty(&para_json(&contas, PADRAO)),
    ) {
        escrever(p, &s);
    }
    (contas, PADRAO.to_string())
}

/// Where an unreadable registry is kept: `contas-claude.json.unreadable-<seconds>`, then `-1`, `-2`
/// and so on when that name is taken. `rename` replaces its destination without a word, so two of
/// them in the same second must not share a name.
fn nome_ao_lado(p: &Path, segundos: u64) -> PathBuf {
    let mut base = p.as_os_str().to_owned();
    base.push(format!(".unreadable-{segundos}"));
    let base = PathBuf::from(base);
    if !base.exists() {
        return base;
    }
    (1u32..)
        .map(|n| {
            let mut s = base.as_os_str().to_owned();
            s.push(format!("-{n}"));
            PathBuf::from(s)
        })
        .find(|c| !c.exists())
        .unwrap_or(base)
}

/// The one place that replaces the registry file, so the rule "never write over what the person
/// has" cannot be skipped by a writer. It writes over what this module can account for: a file that
/// is not there, or one that reads and parses (a read-modify-write of the person's own file). A
/// file that exists but cannot be read (saved as UTF-16, no permission) or does not parse is NOT
/// replaced: [`carregar`] moves the latter aside, and the person's bytes stay where they are in
/// every other case. Returns whether it wrote.
fn escrever(p: &Path, texto: &str) -> bool {
    match std::fs::read_to_string(p) {
        Ok(atual) if serde_json::from_str::<serde_json::Value>(&atual).is_err() => return false,
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return false,
        _ => {}
    }
    std::fs::write(p, texto).is_ok()
}

/// Writes the registry. One place, so a caller cannot forget `para_json`'s rule that the
/// default is implicit, and the only writer: every write goes through [`escrever`]. The caller
/// holds [`TRAVA`]. What a refused write was meant to carry (a selection, a new profile) is not
/// kept: the next read answers what the file says, and the person's file stays as it is.
fn gravar(app: &AppHandle, contas: &[Conta], selecionada: &str) {
    if let (Some(p), Ok(s)) = (
        arquivo(app),
        serde_json::to_string_pretty(&para_json(contas, selecionada)),
    ) {
        escrever(&p, &s);
    }
}

/// Persists the selected ID. Rejects an ID that is not in the registry — the selection is
/// state the page proposes, and the page does not get to invent a profile by picking one.
pub fn selecionar(app: &AppHandle, id: &str) -> Result<String, Erro> {
    let _trava = travar();
    let (contas, _) = registro_travado(app);
    let conta = contas.iter().find(|c| c.id == id).ok_or(Erro::Desconhecida)?;
    let escolhida = conta.id.clone();
    gravar(app, &contas, &escolhida);
    Ok(escolhida)
}

/// The registry as the page sees it: IDs, labels, whether the directory is there, and the
/// selection. No paths — the page has no use for one and cannot send one back.
pub fn como_json(app: &AppHandle) -> serde_json::Value {
    let (contas, selecionada) = registro(app);
    serde_json::json!({
        "contas": contas
            .iter()
            .map(|c| {
                let disponivel = c.dir.is_empty() || Path::new(&c.dir).is_dir();
                serde_json::json!({
                    "id": c.id,
                    "rotulo": c.rotulo,
                    "disponivel": disponivel,
                    "motivo": if disponivel { serde_json::Value::Null }
                              else { serde_json::json!(Erro::Indisponivel.mensagem()) },
                })
            })
            .collect::<Vec<_>>(),
        "selecionada": selecionada,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_leitura_de_uso_so_isola_o_perfil_que_divide_a_casa() {
        let cache = Path::new("/cache");
        let so_chave = Alvo { var: Var::SecureStorage, dir: PathBuf::from("/home/p/.claude-cred-b3") };
        let casa_inteira = Alvo { var: Var::ConfigDir, dir: PathBuf::from("/home/p/.claude-b3") };
        assert_eq!(casa_para_uso(Some(&so_chave), "claude-b3", cache), Some(PathBuf::from("/cache/uso-claude/claude-b3")));
        assert_eq!(casa_para_uso(Some(&casa_inteira), "claude-b3", cache), None);
        assert_eq!(casa_para_uso(None, "", cache), None);
        // Never inside the profile's own directory, and never a path the ID could steer.
        assert_eq!(casa_para_uso(Some(&so_chave), "../../etc", cache), Some(PathBuf::from("/cache/uso-claude/______etc")));
    }

    // Used by the Unix-only tests below, whose fixture paths are POSIX (`/home/dev`) and so not
    // absolute on Windows: `dir_valido` rightly refuses them there.
    #[cfg_attr(windows, allow(dead_code))]
    fn casa() -> PathBuf {
        PathBuf::from("/home/dev")
    }

    #[cfg_attr(windows, allow(dead_code))]
    fn conta(id: &str, dir: &str) -> Conta {
        Conta { id: id.into(), rotulo: "Rótulo".into(), dir: dir.into(), var: Var::ConfigDir }
    }

    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn a_semente_so_traz_a_conta_cuja_pasta_existe() {
        // Nenhuma das duas no disco: sobra o padrão, e ele sozinho é resposta legítima.
        let so_padrao = semente(&casa(), &|_| false);
        assert_eq!(so_padrao.len(), 1);
        assert_eq!(so_padrao[0].id, PADRAO);
        assert!(so_padrao[0].dir.is_empty());

        // Só a da empresa: a pessoal NÃO entra, e nada é criado para fazê-la entrar.
        let so_empresa = semente(&casa(), &|p| p.ends_with(".claude-blue3"));
        assert_eq!(so_empresa.len(), 2);
        assert_eq!(so_empresa[1].id, "empresa-blue3");
        assert_eq!(so_empresa[1].dir, "/home/dev/.claude-blue3");

        let ambas = semente(&casa(), &|_| true);
        assert_eq!(
            ambas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec![PADRAO, "empresa-blue3", "pessoal"],
        );
    }

    #[test]
    fn id_desconhecido_falha_em_vez_de_cair_no_padrao() {
        let contas = semente(&casa(), &|_| false);
        assert_eq!(resolver(&contas, "empresa-blue3"), Err(Erro::Desconhecida));
        // 🔴 O caso que a ausência de fallback protege: um id que não existe NÃO pode
        // devolver `Ok(None)`, senão o turno roda no padrão com a tela dizendo outra conta.
        assert_ne!(resolver(&contas, "empresa-blue3"), Ok(None));
    }

    #[test]
    fn o_padrao_resolve_para_nenhum_diretorio() {
        let contas = semente(&casa(), &|_| false);
        assert_eq!(resolver(&contas, PADRAO), Ok(None));
        // String vazia é o mesmo pedido: a página que não manda `accountId` quer o padrão.
        assert_eq!(resolver(&contas, ""), Ok(None));
        assert_eq!(resolver(&contas, "  "), Ok(None));
    }

    /// `achar` reads an ID the way `resolver` does, so the label the login confirmation shows
    /// is the profile the login runs on (1.6.38).
    #[test]
    fn achar_le_o_id_como_o_resolver() {
        let contas = semente(&casa(), &|_| true);
        assert_eq!(achar(&contas, "").map(|c| c.id.as_str()), Some(PADRAO));
        assert_eq!(achar(&contas, "  ").map(|c| c.id.as_str()), Some(PADRAO));
        assert_eq!(achar(&contas, " pessoal ").map(|c| c.id.as_str()), Some("pessoal"));
        assert!(achar(&contas, "nao-existe").is_none());
        assert_eq!(resolver(&contas, "nao-existe"), Err(Erro::Desconhecida));
    }

    #[test]
    fn conta_com_pasta_que_sumiu_e_indisponivel() {
        let contas = vec![conta("pessoal", "/home/dev/.claude-que-nao-existe")];
        assert_eq!(resolver(&contas, "pessoal"), Err(Erro::Indisponivel));
    }

    #[test]
    fn conta_cuja_pasta_existe_resolve_para_ela() {
        // Diretório de verdade num temporário — o mesmo critério do resto deste crate:
        // o que se prova é que `is_dir()` decide, e um mock provaria só a nossa aritmética.
        let dir = std::env::temp_dir().join(format!("shvia-conta-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let c = vec![conta("x", &dir.to_string_lossy())];
        assert_eq!(resolver(&c, "x"), Ok(Some(Alvo { var: Var::ConfigDir, dir: dir.clone() })));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn id_fora_do_formato_e_descartado_na_leitura() {
        assert!(id_valido("empresa-blue3"));
        assert!(id_valido("pessoal"));
        assert!(!id_valido(""));
        assert!(!id_valido("Empresa"));       // maiúscula
        assert!(!id_valido("../etc"));        // caminho onde não cabe caminho
        assert!(!id_valido("com espaço"));
        assert!(!id_valido("-comeca-com-traco"));
        assert!(!id_valido(&"a".repeat(33)));
    }

    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn diretorio_fora_da_casa_do_usuario_e_recusado() {
        assert!(dir_valido(&casa(), "/home/dev/.claude-blue3"));
        assert!(!dir_valido(&casa(), "/etc/claude"));
        assert!(!dir_valido(&casa(), ".claude-blue3")); // relativo
        assert!(!dir_valido(&casa(), ""));
        // Vizinho de nome parecido: `starts_with` de `Path` compara COMPONENTE, então
        // `/home/dev2` não cai dentro de `/home/dev` — o furo de um prefixo de string.
        assert!(!dir_valido(&casa(), "/home/dev2/.claude-blue3"));
    }

    /// The Windows counterpart of the Unix-only fixture tests: a folder inside the profile is
    /// accepted; another profile, a path outside it and a relative one are not.
    #[test]
    #[cfg(windows)]
    fn diretorio_fora_da_casa_do_usuario_e_recusado_no_windows() {
        let casa = PathBuf::from(r"C:\Users\dev");
        assert!(dir_valido(&casa, r"C:\Users\dev\.claude-blue3"));
        assert!(!dir_valido(&casa, r"C:\Windows\claude"));
        assert!(!dir_valido(&casa, ".claude-blue3")); // relative
        assert!(!dir_valido(&casa, ""));
        assert!(!dir_valido(&casa, r"C:\Users\dev2\.claude-blue3"));
    }

    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn normalizar_descarta_o_invalido_e_garante_o_padrao() {
        let entrada = vec![
            conta("empresa-blue3", "/home/dev/.claude-blue3"),
            conta("MAIUSCULA", "/home/dev/.claude-x"),
            conta("fora", "/etc/claude"),
            conta("empresa-blue3", "/home/dev/.claude-outra"), // duplicata: a 1ª vence
            Conta { id: "sem-rotulo".into(), rotulo: "  ".into(), dir: "/home/dev/.c".into(), var: Var::ConfigDir },
        ];
        let saida = normalizar(&casa(), entrada);
        assert_eq!(
            saida.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(),
            vec![PADRAO, "empresa-blue3"],
        );
        assert_eq!(saida[1].dir, "/home/dev/.claude-blue3");
    }

    #[test]
    fn o_padrao_volta_mesmo_se_o_arquivo_o_tiver_perdido() {
        // Arquivo editado à mão sem o padrão: sem esta reinserção o usuário ficaria sem
        // caminho de volta para o diretório default do CLI.
        let saida = normalizar(&casa(), vec![conta("pessoal", "/home/dev/.claude-pessoal")]);
        assert_eq!(saida[0].id, PADRAO);
        assert!(saida[0].dir.is_empty());
    }

    #[test]
    fn aplicar_so_seta_a_variavel_quando_ha_diretorio() {
        let mut cmd = crate::processo::comando("true");
        aplicar(&mut cmd, None);
        assert!(cmd.get_envs().next().is_none(), "o padrão não pode setar CLAUDE_CONFIG_DIR");

        let mut cmd = crate::processo::comando("true");
        let alvo = Alvo { var: Var::ConfigDir, dir: PathBuf::from("/home/dev/.claude-blue3") };
        aplicar(&mut cmd, Some(&alvo));
        let envs: Vec<_> = cmd.get_envs().collect();
        assert_eq!(envs.len(), 1);
        assert_eq!(envs[0].0, std::ffi::OsStr::new("CLAUDE_CONFIG_DIR"));
        assert_eq!(envs[0].1, Some(std::ffi::OsStr::new("/home/dev/.claude-blue3")));
    }

    /// 🔴 The pair is the answer, and this is the half that would silently be wrong: a
    /// securestorage profile applied as `CLAUDE_CONFIG_DIR` hands the client a blank
    /// configuration home while the screen keeps naming the account the person picked.
    /// The shape the owner's Mac actually answers, measured on 09/09/2026 with
    /// `zsh -ic 'whence -f claude-me'`. If the parser stops reading this, detection is
    /// broken for the machine that motivated it.
    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn le_a_funcao_como_o_shell_de_verdade_a_devolve() {
        let corpo = "claude-me () { ( [ -f \"$HOME/.config/ai-memory/env\" ] && . \"$HOME/.config/ai-memory/env\"                      CLAUDE_SECURESTORAGE_CONFIG_DIR=\"$HOME/.claude-cred-pessoal\" exec claude \"$@\" ) }";
        let saida = format!("claude-me\u{1f}{corpo}");
        let c = candidatos_de(&saida, &casa(), &|_| true);
        assert_eq!(c.len(), 1);
        assert_eq!(c[0].alias, "claude-me");
        assert_eq!(c[0].var, Var::SecureStorage);
        assert_eq!(c[0].dir, "/home/dev/.claude-cred-pessoal");
        assert!(c[0].disponivel);
    }

    /// 🔴 The long name CONTAINS the short one. Searching for `CLAUDE_CONFIG_DIR` first
    /// would classify every credential profile as a configuration profile — and that
    /// mistake is invisible: the registry would look right and the turn would run with a
    /// blank configuration home under the name the person picked.
    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn o_nome_longo_nao_e_lido_como_o_curto() {
        let saida = "a\u{1f}CLAUDE_SECURESTORAGE_CONFIG_DIR=\"$HOME/.cred\" exec claude\n\
                     b\u{1f}CLAUDE_CONFIG_DIR=\"$HOME/.casa\" exec claude";
        let c = candidatos_de(saida, &casa(), &|_| true);
        assert_eq!(c.len(), 2);
        assert_eq!(c[0].var, Var::SecureStorage);
        assert_eq!(c[0].dir, "/home/dev/.cred");
        assert_eq!(c[1].var, Var::ConfigDir);
        assert_eq!(c[1].dir, "/home/dev/.casa");
    }

    /// Anything the shell would have to COMPUTE is dropped, never guessed. Evaluating it is
    /// the line this module does not cross, and a half-expanded path is a directory nobody
    /// wrote down.
    #[test]
    fn valor_computado_ou_fora_da_casa_e_descartado() {
        let casos = [
            "x\u{1f}CLAUDE_CONFIG_DIR=\"$BASE/.claude\" exec claude",       // outra variável
            "y\u{1f}CLAUDE_CONFIG_DIR=\"/etc/claude\" exec claude",         // fora do home
            "z\u{1f}CLAUDE_CONFIG_DIR=\"$(pwd)/.claude\" exec claude",      // substituição
            "w\u{1f}CLAUDE_CONFIG_DIR=\"\" exec claude",                    // vazio
            "v\u{1f}exec claude",                                          // não seta nada
        ];
        for caso in casos {
            assert!(
                candidatos_de(caso, &casa(), &|_| true).is_empty(),
                "aceitou o que não devia: {caso}"
            );
        }
    }

    /// Sem aspas e com `~` — as duas formas que uma função escrita à mão costuma ter.
    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn aceita_sem_aspas_e_com_til() {
        let saida = "a\u{1f}CLAUDE_CONFIG_DIR=~/.claude-x exec claude\n                     b\u{1f}CLAUDE_CONFIG_DIR=$HOME/.claude-y exec claude";
        let c = candidatos_de(saida, &casa(), &|_| false);
        assert_eq!(c.len(), 2);
        assert_eq!(c[0].dir, "/home/dev/.claude-x");
        assert_eq!(c[1].dir, "/home/dev/.claude-y");
        assert!(!c[0].disponivel, "pasta que não existe é candidata, mas não disponível");
    }

    #[test]
    fn cada_perfil_seta_a_variavel_que_ele_declara() {
        let mut cmd = crate::processo::comando("true");
        let alvo = Alvo { var: Var::SecureStorage, dir: PathBuf::from("/home/dev/.claude-cred-blue3") };
        aplicar(&mut cmd, Some(&alvo));
        let envs: Vec<_> = cmd.get_envs().collect();
        assert_eq!(envs.len(), 1);
        assert_eq!(envs[0].0, std::ffi::OsStr::new("CLAUDE_SECURESTORAGE_CONFIG_DIR"));
        assert_eq!(envs[0].1, Some(std::ffi::OsStr::new("/home/dev/.claude-cred-blue3")));
    }

    #[test]
    #[cfg(unix)] // POSIX fixture paths (/home/dev): not absolute on Windows
    fn o_json_gravado_nao_carrega_o_padrao_e_guarda_a_selecao() {
        let contas = semente(&casa(), &|_| true);
        let v = para_json(&contas, "pessoal");
        let gravadas = v["contas"].as_array().unwrap();
        assert_eq!(gravadas.len(), 2, "o padrão é implícito, não gravado");
        assert_eq!(v["selecionada"], "pessoal");

        // Ida e volta: o que sai do disco reconstrói o que entrou.
        let (lidas, sel) = do_json(&v);
        assert_eq!(sel, "pessoal");
        assert_eq!(normalizar(&casa(), lidas), contas);
    }

    /// A `var` nobody knows is not a `CLAUDE_CONFIG_DIR`: that guess would run the turn under a
    /// whole other configuration home. Absent still means the original mechanism.
    #[test]
    fn an_unknown_variable_drops_the_profile_instead_of_guessing_one() {
        let v = serde_json::json!({ "contas": [
            { "id": "typo", "rotulo": "Typo", "dir": "/home/dev/.claude-cred-a", "var": "CLAUDE_SECURESTORAGE_DIR" },
            { "id": "number", "rotulo": "Number", "dir": "/home/dev/.claude-cred-b", "var": 7 },
            { "id": "old", "rotulo": "Old file", "dir": "/home/dev/.claude-old" },
            { "id": "cred", "rotulo": "Cred", "dir": "/home/dev/.claude-cred-c", "var": "CLAUDE_SECURESTORAGE_CONFIG_DIR" },
        ]});
        let (lidas, _) = do_json(&v);
        let ids: Vec<(&str, Var)> = lidas.iter().map(|c| (c.id.as_str(), c.var)).collect();
        assert_eq!(ids, vec![("old", Var::ConfigDir), ("cred", Var::SecureStorage)]);
    }

    /// A registry that does not parse is moved aside, never written over; one that parses is read.
    #[test]
    fn an_unreadable_registry_is_kept_beside_the_seed_not_overwritten() {
        let pasta = std::env::temp_dir().join(format!("shvia-registro-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).unwrap();
        let arquivo = pasta.join(ARQUIVO);
        let estragado = r#"{ "contas": [ { "id": "blue3", "rotulo": "Blue3", "dir": "/home/dev/.claude-blue3", }, ] }"#;
        std::fs::write(&arquivo, estragado).unwrap();

        let (contas, sel) = carregar(Some(&arquivo), &casa(), &|_| false);
        assert_eq!(sel, PADRAO);
        assert_eq!(contas, semente(&casa(), &|_| false), "this read answers the seed");

        let guardados: Vec<_> = std::fs::read_dir(&pasta)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().starts_with("contas-claude.json.unreadable-"))
            .collect();
        assert_eq!(guardados.len(), 1, "the unreadable file is kept beside the new one");
        assert_eq!(std::fs::read_to_string(guardados[0].path()).unwrap(), estragado, "byte for byte");
        assert!(serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(&arquivo).unwrap()).is_ok());

        let _ = std::fs::remove_dir_all(&pasta);
    }

    /// The one writer replaces what it can account for and leaves the rest byte for byte.
    #[test]
    fn the_registry_writer_leaves_a_file_it_cannot_read_or_parse_alone() {
        let pasta = std::env::temp_dir().join(format!("shvia-registro-escrever-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).unwrap();
        let arquivo = pasta.join(ARQUIVO);

        assert!(escrever(&arquivo, r#"{"contas":[]}"#), "an absent file is written");
        assert!(escrever(&arquivo, r#"{"contas":[],"selecionada":"padrao"}"#), "a file that parses is replaced");

        let estragado = r#"{ "contas": [ , ] "#;
        std::fs::write(&arquivo, estragado).unwrap();
        assert!(!escrever(&arquivo, "{}"), "a file that does not parse is not replaced");
        assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), estragado);

        // a hand edit saved as UTF-16: it exists, `read_to_string` cannot read it
        let utf16: Vec<u8> = [0xFFu8, 0xFE]
            .into_iter()
            .chain(r#"{"contas":[]}"#.encode_utf16().flat_map(|u| u.to_le_bytes()))
            .collect();
        std::fs::write(&arquivo, &utf16).unwrap();
        assert!(!escrever(&arquivo, "{}"), "a file that cannot be read is not replaced");
        assert_eq!(std::fs::read(&arquivo).unwrap(), utf16, "byte for byte");

        let _ = std::fs::remove_dir_all(&pasta);
    }

    /// `rename` replaces its destination silently, so a second kept copy in the same second needs another name.
    #[test]
    fn a_second_unreadable_registry_in_the_same_second_gets_a_name_of_its_own() {
        let pasta = std::env::temp_dir().join(format!("shvia-registro-nome-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).unwrap();
        let arquivo = pasta.join(ARQUIVO);

        let primeiro = nome_ao_lado(&arquivo, 100);
        assert!(primeiro.to_string_lossy().ends_with(".unreadable-100"));
        std::fs::write(&primeiro, "first").unwrap();
        let segundo = nome_ao_lado(&arquivo, 100);
        assert!(segundo.to_string_lossy().ends_with(".unreadable-100-1"), "{segundo:?}");
        std::fs::write(&segundo, "second").unwrap();
        assert!(nome_ao_lado(&arquivo, 100).to_string_lossy().ends_with(".unreadable-100-2"));
        assert_eq!(std::fs::read_to_string(&primeiro).unwrap(), "first", "the first copy is untouched");

        let _ = std::fs::remove_dir_all(&pasta);
    }

    /// Several reads of a registry that does not parse at once keep the person's bytes once, intact:
    /// the readers after the first find the seed already in place instead of moving it over the kept copy.
    #[test]
    fn concurrent_reads_of_an_unreadable_registry_keep_the_original_bytes() {
        let pasta = std::env::temp_dir().join(format!("shvia-registro-corrida-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&pasta);
        std::fs::create_dir_all(&pasta).unwrap();
        let arquivo = pasta.join(ARQUIVO);
        let estragado = r#"{ "contas": [ { "id": "blue3", "rotulo": "Blue3", "dir": "/home/dev/.claude-blue3", }, ] }"#;
        std::fs::write(&arquivo, estragado).unwrap();

        let largada = std::sync::Arc::new(std::sync::Barrier::new(8));
        let fios: Vec<_> = (0..8)
            .map(|_| {
                let (largada, arquivo) = (largada.clone(), arquivo.clone());
                std::thread::spawn(move || {
                    largada.wait();
                    carregar_travado(Some(&arquivo), &casa(), &|_| false)
                })
            })
            .collect();
        for fio in fios {
            fio.join().unwrap();
        }

        let guardados: Vec<_> = std::fs::read_dir(&pasta)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().contains(".unreadable-"))
            .collect();
        assert_eq!(guardados.len(), 1, "the person's file is kept once");
        assert_eq!(std::fs::read_to_string(guardados[0].path()).unwrap(), estragado, "intact, not the seed");
        assert!(serde_json::from_str::<serde_json::Value>(&std::fs::read_to_string(&arquivo).unwrap()).is_ok());

        let _ = std::fs::remove_dir_all(&pasta);
    }

    // ── aliases (1.13.1, ADR-041) ───────────────────────────────────────────────────────────────────────

    /// 🔴 The shape the owner's LINUX machines answer: the two lines of his `~/.bashrc`, as bash stores
    /// them in bash's alias table. Until 1.13.1 discovery asked only for functions, so a machine that had
    /// both accounts and a perfectly good `claude-me` / `claude-b3` showed an empty selector, and the
    /// detect button found nothing to offer.
    #[test]
    #[cfg(unix)]
    fn os_aliases_do_bashrc_do_dono_sao_candidatos() {
        let saida = format!(
            "claude-me{SEP}CLAUDE_CONFIG_DIR=\"$HOME/.claude-pessoal\" claude\nclaude-b3{SEP}CLAUDE_CONFIG_DIR=\"$HOME/.claude-blue3\"   claude\n"
        );
        let c = candidatos_de(&saida, &casa(), &|_| true);
        assert_eq!(c.len(), 2, "{c:?}");
        assert_eq!((c[0].alias.as_str(), c[0].var, c[0].dir.as_str()), ("claude-b3", Var::ConfigDir, "/home/dev/.claude-blue3"));
        assert_eq!((c[1].alias.as_str(), c[1].var, c[1].dir.as_str()), ("claude-me", Var::ConfigDir, "/home/dev/.claude-pessoal"));
    }

    /// The other machine's layout: credential profiles, as an alias this time.
    #[test]
    #[cfg(unix)]
    fn um_alias_de_perfil_de_credencial_continua_sendo_credencial() {
        let saida = format!("claude-me{SEP}CLAUDE_SECURESTORAGE_CONFIG_DIR=$HOME/.claude-cred-pessoal claude");
        let c = candidatos_de(&saida, &casa(), &|_| true);
        assert_eq!(c.len(), 1);
        assert_eq!((c[0].var, c[0].dir.as_str()), (Var::SecureStorage, "/home/dev/.claude-cred-pessoal"));
    }

    /// An alias that computes its directory, or points outside `$HOME`, is dropped like a function would be.
    #[test]
    #[cfg(unix)]
    fn alias_calculado_ou_fora_do_home_e_descartado() {
        for corpo in [
            "CLAUDE_CONFIG_DIR=$(escolher_conta) claude",
            "CLAUDE_CONFIG_DIR=\"$HOME/$CONTA\" claude",
            "CLAUDE_CONFIG_DIR=/etc/claude claude",
            "CLAUDE_CONFIG_DIR=/home/outro/.claude claude",
        ] {
            assert!(candidatos_de(&format!("x{SEP}{corpo}"), &casa(), &|_| true).is_empty(), "{corpo}");
        }
    }

    /// A temporary `HOME` whose rc file defines what the test needs, for the REAL shell to read.
    #[cfg(unix)]
    fn casa_com_rc(nome: &str, arquivo_rc: &str, conteudo: &str) -> PathBuf {
        let casa = std::env::temp_dir().join(format!("shvia-contas-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&casa);
        std::fs::create_dir_all(&casa).unwrap();
        std::fs::write(casa.join(arquivo_rc), conteudo).unwrap();
        casa
    }

    /// The rc content both real-shell tests use: two account aliases, an account FUNCTION (the old path
    /// must keep working), an alias that is not an account, and one that computes its directory.
    #[cfg(unix)]
    const RC_DE_TESTE: &str = concat!(
        "alias claude-me='CLAUDE_CONFIG_DIR=\"$HOME/.claude-pessoal\" claude'\n",
        "alias claude-b3='CLAUDE_SECURESTORAGE_CONFIG_DIR=\"$HOME/.claude-cred-blue3\"   claude'\n",
        "alias ll='ls -l'\n",
        "alias claude-calc='CLAUDE_CONFIG_DIR=$(pwd)/x claude'\n",
        "claude-fn () { CLAUDE_CONFIG_DIR=\"$HOME/.claude-funcao\" exec claude \"$@\"; }\n",
    );

    #[cfg(unix)]
    fn confere_o_que_o_shell_respondeu(c: &[Candidato], casa: &Path) {
        let nomes: Vec<&str> = c.iter().map(|x| x.alias.as_str()).collect();
        assert_eq!(nomes, vec!["claude-b3", "claude-fn", "claude-me"], "{c:?}");
        let h = casa.to_string_lossy();
        assert_eq!((c[0].var, c[0].dir.clone()), (Var::SecureStorage, format!("{h}/.claude-cred-blue3")));
        assert_eq!((c[1].var, c[1].dir.clone()), (Var::ConfigDir, format!("{h}/.claude-funcao")));
        assert_eq!((c[2].var, c[2].dir.clone()), (Var::ConfigDir, format!("{h}/.claude-pessoal")));
        assert!(c.iter().all(|x| !x.disponivel), "none of the directories exists in the temporary home");
    }

    /// 🔴 The measurement the pure tests cannot make: a REAL interactive bash, reading a real rc file, and
    /// answering through the script. The alias loop first used `BASH_ALIASES`, which bash 3.2 (the macOS
    /// `bash`) does not have; this is what proves the `compgen -a` version answers in the shell discovery starts.
    #[test]
    #[cfg(unix)]
    fn o_bash_de_verdade_responde_aliases_e_funcoes_e_so_as_de_conta() {
        let casa = casa_com_rc("bash", ".bashrc", RC_DE_TESTE);
        let c = descobrir_com("bash", SCRIPT_BASH, &casa, Some(&casa), &|p| p.is_dir());
        confere_o_que_o_shell_respondeu(&c, &casa);
        let _ = std::fs::remove_dir_all(&casa);
    }

    /// The same for zsh — run where zsh exists (macOS CI, the owner's Mac), said out loud where it does not.
    #[test]
    #[cfg(unix)]
    fn o_zsh_de_verdade_responde_aliases_e_funcoes_e_so_as_de_conta() {
        if crate::processo::comando("zsh").arg("--version").output().is_err() {
            eprintln!("SKIPPED (no zsh on this machine): o_zsh_de_verdade_responde_aliases_e_funcoes_e_so_as_de_conta");
            return;
        }
        let casa = casa_com_rc("zsh", ".zshrc", RC_DE_TESTE);
        let c = descobrir_com("zsh", SCRIPT_ZSH, &casa, Some(&casa), &|p| p.is_dir());
        confere_o_que_o_shell_respondeu(&c, &casa);
        let _ = std::fs::remove_dir_all(&casa);
    }

    /// With no account alias or function the answer is empty, not an error.
    #[test]
    #[cfg(unix)]
    fn um_rc_sem_contas_nao_devolve_candidatos() {
        let casa = casa_com_rc("vazio", ".bashrc", "alias ll='ls -l'\n");
        assert!(descobrir_com("bash", SCRIPT_BASH, &casa, Some(&casa), &|_| true).is_empty());
        let _ = std::fs::remove_dir_all(&casa);
    }
}
