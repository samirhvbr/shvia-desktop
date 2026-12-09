//! The Codex CLI follows its own releases, once a day, from the app (1.44.0).
//!
//! ## Why
//!
//! The app updates itself and its runners (ADR-036, ADR-040); the `codex` the Codex runner starts is the person's own
//! install, and nothing updated it. Measured on the owner's Mac on 23/11/2026: Desktop 1.43.2, runner 1.7.0,
//! `codex-cli 0.163.0` from Homebrew, eight releases behind the 0.171.0 that npm and the Homebrew cask had. The owner
//! asked for it to be automatic.
//!
//! ## The rule
//!
//! At start, after the runners pass (so the runner asked is the one this app brought), at most once every
//! `INTERVALO`: `codex-runner --atualizar-codex` updates the `codex` it starts through the manager that installed it,
//! Homebrew or npm, and answers one JSON line (`codex-runner/atualizar.mjs`). The app only tells:
//!
//! - **updated** → a notification with both versions;
//! - **up to date**, or no `codex` → nothing;
//! - **failed** → a notification with the reason, once per newest version, so an offline machine is not told every day;
//! - **installed some other way** (a standalone install, a checkout) → nothing is run; once per newest version, the
//!   person is told a newer one exists;
//! - **the npm registry gave no valid version** (`consulta_indisponivel`, 1.46.9) → nothing is installed and nothing is
//!   told. Until 1.46.9 this read as up to date;
//! - **Homebrew exited 0, but the version read again after it is not a valid version** (`versao_nao_confirmada`), or
//!   **is older than before** (`versao_recuou`) (1.46.27, runner 1.8.2) → a notification once per case, and a record
//!   that says which. Until 1.46.27 both read as up to date;
//! - **a runner older than `CODEX_CONFIRMA_BREW_DESDE` answered `em_dia` through Homebrew** (`inconclusivo`, 1.46.28)
//!   → nothing is told, and the record says the result is inconclusive. That runner answered the same line whether the
//!   version stayed the same, could not be read after `brew upgrade`, or went back, so the line proves none of them.
//!   Their Homebrew `atualizado` with a `novo` that is not a full `X.Y.Z` (`0.172`, `0.172.0-preview`) is read the same
//!   way (1.46.30): no «Codex atualizado», no `obtida`, and not `falhou`;
//! - **the version read before `brew upgrade` was not a full `X.Y.Z`** (`0.171`, `0.171.0-preview`) while the one after
//!   is (`comparacao_inconclusiva`, 1.46.29, runner 1.8.3) → nothing is told, and the record keeps the version after.
//!   Same, newer or older needs two valid readings. An older runner's Homebrew `em_dia`, `atualizado` or
//!   `versao_recuou` with an incomplete first reading is read the same way.
//!
//! ## The record
//!
//! `codex-atualizacao.json`, in the app's config folder, keeps the time of the last pass (`verificado_em`, which sets the
//! cadence), the notices already given (`avisos`), and since 1.46.9 the last pass itself (`ultima_tentativa`): its
//! result, when it ran, the manager, and the installed, queried and obtained versions when they are known. Only
//! structured fields: the reason a package manager printed is told in the notification, never stored. A record written
//! before 1.46.9 has only the date. It still sets the cadence, but it proves nothing about the version: it reads as no
//! known result, never as up to date.
//!
//! `SHVIA_CODEX_AUTO=0` (also `false`, `no`, `nao`, `off`) switches it off. A runner older than
//! `CODEX_ATUALIZA_DESDE` does not know the flag and would start in host mode with it, so it is never asked.

use std::path::PathBuf;
use std::time::Duration;

use serde::{Deserialize, Serialize};

/// The first `codex-runner` that answers `--atualizar-codex`.
pub(crate) const CODEX_ATUALIZA_DESDE: &str = "1.8.0";

/// The first `codex-runner` whose Homebrew `em_dia` means the same valid version was read again after `brew upgrade`
/// (N5, runner 1.8.2, app 1.46.27). Before it, that line was also the answer to an unreadable or older version.
pub(crate) const CODEX_CONFIRMA_BREW_DESDE: &str = "1.8.2";

/// At most one pass per this many seconds (20 h: a person who opens the app every morning gets one a day).
pub(crate) const INTERVALO: u64 = 20 * 60 * 60;

/// How long the runner gets: a Homebrew update fetches its own metadata first.
pub(crate) const PRAZO_ATUALIZACAO: Duration = Duration::from_secs(15 * 60);

pub(crate) const REGISTRO: &str = "codex-atualizacao.json";

/// The results a pass can record. `sem_resposta`: the runner ran but printed no line this app reads.
/// `resposta_invalida`: it printed a result this app does not know. An app before 1.46.27 records the two Homebrew
/// results of runner 1.8.2 that way, which is still not up to date. `inconclusivo` (1.46.28) is never a runner's word:
/// this app gives it to an old runner's Homebrew `em_dia` (`brew_sem_confirmacao_de_runner_antigo`).
/// `comparacao_inconclusiva` (1.46.29) comes from runner 1.8.3, or from `brew_sem_leitura_inicial_completa`.
const RESULTADOS: [&str; 10] = [
    "em_dia",
    "atualizado",
    "sem_metodo",
    "falhou",
    "sem_codex",
    "consulta_indisponivel",
    "versao_nao_confirmada",
    "versao_recuou",
    "inconclusivo",
    "comparacao_inconclusiva",
];

/// The managers `atualizar.mjs` names.
const METODOS: [&str; 4] = ["brew-cask", "brew", "npm", "desconhecido"];

/// What the runner answered.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(crate) struct Linha {
    pub(crate) resultado: String,
    #[serde(default)]
    pub(crate) atual: Option<String>,
    #[serde(default)]
    pub(crate) ultima: Option<String>,
    #[serde(default)]
    pub(crate) novo: Option<String>,
    #[serde(default)]
    pub(crate) metodo: Option<String>,
    #[serde(default)]
    pub(crate) erro: Option<String>,
}

/// When the last pass ran, the notices already given (`caso:versão`), and what the last pass found (1.46.9).
#[derive(Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct Registro {
    /// When the last pass ran, whatever it found. It sets the cadence, and on its own proves nothing about the version.
    #[serde(default)]
    pub(crate) verificado_em: u64,
    #[serde(default)]
    pub(crate) avisos: Vec<String>,
    /// None in a record written before 1.46.9: no known result, which is not "up to date".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) ultima_tentativa: Option<Tentativa>,
}

/// The last pass, in structured fields only: no package manager output, no free text.
#[derive(Debug, Default, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct Tentativa {
    /// One of `RESULTADOS`, `sem_resposta` or `resposta_invalida`.
    pub(crate) resultado: String,
    /// When it ran, in seconds since the Unix epoch.
    pub(crate) em: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) metodo: Option<String>,
    /// The `codex` version before the pass.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) instalada: Option<String>,
    /// The latest version the npm registry answered. Absent on the Homebrew path, where Homebrew decides.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) consultada: Option<String>,
    /// The version `codex` answered after an update, after a `brew upgrade` it went back from (`versao_recuou`), or
    /// after one whose first reading was incomplete (`comparacao_inconclusiva`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) obtida: Option<String>,
}

impl Tentativa {
    /// What a pass that ran at `em` records of the runner's answer (`None`: it answered no line this app reads).
    pub(crate) fn de(linha: Option<&Linha>, em: u64) -> Tentativa {
        let Some(l) = linha else {
            return Tentativa { resultado: "sem_resposta".into(), em, ..Tentativa::default() };
        };
        let versao = |v: &Option<String>| v.as_deref().and_then(super::motores::versao_limpa);
        let conhecido = RESULTADOS.contains(&l.resultado.as_str());
        let resultado = if conhecido { l.resultado.as_str() } else { "resposta_invalida" };
        Tentativa {
            resultado: resultado.to_string(),
            em,
            metodo: l.metodo.as_deref().filter(|m| METODOS.contains(m)).map(str::to_string),
            instalada: versao(&l.atual),
            consultada: versao(&l.ultima),
            // The version after the command, kept when it is known: newer (`atualizado`), older (`versao_recuou`), or
            // valid with nothing to compare it with (`comparacao_inconclusiva`). `versao_nao_confirmada` has none.
            obtida: if matches!(
                resultado,
                "atualizado" | "versao_recuou" | "comparacao_inconclusiva"
            ) {
                versao(&l.novo)
            } else {
                None
            },
        }
    }
}

/// A `codex-runner` before 1.8.1 answered `em_dia` when the npm registry gave no version. For an npm or unmanaged
/// install that line is recognisable: a registry that answered always comes back as `ultima`. It is read as what it was,
/// so an older runner the app did not replace cannot record an unanswered query as up to date.
fn sem_consulta_de_runner_antigo(mut l: Linha) -> Linha {
    if l.resultado == "em_dia" && l.ultima.is_none() && matches!(l.metodo.as_deref(), Some("npm" | "desconhecido")) {
        l.resultado = "consulta_indisponivel".into();
    }
    l
}

/// A `codex-runner` before `CODEX_CONFIRMA_BREW_DESDE` (1.8.0 and 1.8.1) answered a Homebrew pass (`brew` or
/// `brew-cask`) with `{"resultado":"em_dia","atual":…,"metodo":…}` in three cases:
/// - the version stayed the same;
/// - `codex --version` failed after `brew upgrade`;
/// - the version went back.
///
/// Runner 1.8.2 answers that same line only for the first. Without `novo` the line cannot tell them apart, so what
/// decides is `runner`, the version of the runner this pass asked, read before it ran. From an older runner the line is
/// recorded as `inconclusivo`, never as up to date. Every other result, and the `em_dia` of 1.8.2 or later, is read as
/// it was (N5, 1.46.28).
///
/// The same runners answered `atualizado` whenever `novo`, read as `digits.digits`, compared higher. So `0.171.0` →
/// `0.172` or `0.172.0-preview` came back `atualizado`, and «Codex atualizado» was told with a final version that is not
/// a full one. Runner 1.8.2 sends `atualizado` only with a full `novo`. From an older runner, a Homebrew `atualizado`
/// whose `novo` is not a full version is `inconclusivo` too (1.46.30):
/// - `instalada` is kept, and there is no `obtida`;
/// - nothing is told, and `avisos` is not cleared;
/// - it is not `falhou` either, since the line carries no exit code.
///
/// A full `novo` (`0.171.0` → `0.172.0`) stays `atualizado`.
fn brew_sem_confirmacao_de_runner_antigo(mut l: Linha, runner: &str) -> Linha {
    let sem_confirmacao = match l.resultado.as_str() {
        "em_dia" => true,
        "atualizado" => !versao_completa(l.novo.as_deref()),
        _ => false,
    };
    if sem_confirmacao
        && matches!(l.metodo.as_deref(), Some("brew" | "brew-cask"))
        && super::atualizacao::comparar(runner, CODEX_CONFIRMA_BREW_DESDE)
            == std::cmp::Ordering::Less
    {
        l.resultado = "inconclusivo".into();
    }
    l
}

/// `X.Y.Z` in digits only: the runner's `versaoValida` (1.46.9). `0.171` and `0.171.0-preview` are not.
fn versao_completa(v: Option<&str>) -> bool {
    v.is_some_and(|s| {
        let partes: Vec<&str> = s.split('.').collect();
        partes.len() == 3
            && partes
                .iter()
                .all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()))
    })
}

/// Same, newer or older needs two valid readings (N5, 1.46.29). Before runner 1.8.3, a Homebrew pass compared the
/// version read before `brew upgrade` as it was. `0.171` and `0.171.0-preview` both counted as 0.171.0, so `0.171` →
/// `0.171.0` came back `em_dia`, and a preview → release `atualizado`. Runner 1.8.3 answers `comparacao_inconclusiva`
/// there. From an older runner, a Homebrew `em_dia`, `atualizado` or `versao_recuou` whose `atual` is not a full
/// version gets that result here: the version after (`novo`, when sent) is kept, and nothing is told.
///
/// It runs after `brew_sem_confirmacao_de_runner_antigo`, so a pre-1.8.2 `em_dia`, or `atualizado` with an incomplete
/// `novo`, stays `inconclusivo`. Two valid readings, `falhou`, `versao_nao_confirmada` and every npm or unmanaged line
/// are read as they were.
fn brew_sem_leitura_inicial_completa(mut l: Linha) -> Linha {
    if matches!(
        l.resultado.as_str(),
        "em_dia" | "atualizado" | "versao_recuou"
    ) && matches!(l.metodo.as_deref(), Some("brew" | "brew-cask"))
        && !versao_completa(l.atual.as_deref())
    {
        l.resultado = "comparacao_inconclusiva".into();
    }
    l
}

/// Everything the pass touches, injected, so the tests drive it without a machine.
pub(crate) struct Maquina<'a> {
    pub(crate) registro: Option<PathBuf>,
    pub(crate) agora: u64,
    pub(crate) env: &'a dyn Fn(&str) -> Option<String>,
    /// The installed `codex-runner`'s version, or None without one.
    pub(crate) versao_do_runner: &'a dyn Fn() -> Option<String>,
    /// `codex-runner --atualizar-codex`: its stdout, or why it could not run.
    pub(crate) atualizar: &'a dyn Fn() -> Result<String, String>,
    pub(crate) avisar: &'a dyn Fn(&str),
}

/// The notification for a result, and the case it is remembered under when it must not repeat. Up to date, no `codex`
/// and `consulta_indisponivel` say nothing: a query that could not be made is neither a success nor news to the person.
/// `inconclusivo` says nothing either (1.46.28). All that is known is that an old runner did not confirm whether the
/// version changed, and the app replaces its runners at start. The record keeps it. `comparacao_inconclusiva`
/// (1.46.29) says nothing too: the version after is known and recorded, and only the comparison with an incomplete
/// first reading could not be made. No reading failed, so no sentence may say one did.
pub(crate) fn texto(l: &Linha) -> Option<(String, Option<String>)> {
    let atual = l.atual.as_deref().unwrap_or("?");
    match l.resultado.as_str() {
        "atualizado" => Some((format!("Codex atualizado: {atual} → {}.", l.novo.as_deref().unwrap_or("?")), None)),
        "falhou" => {
            let comando = match l.metodo.as_deref() {
                Some("brew-cask") => "brew upgrade --cask codex",
                Some("brew") => "brew upgrade codex",
                _ => "npm install -g @openai/codex@latest",
            };
            let porque = l.erro.as_deref().filter(|e| !e.is_empty()).unwrap_or("sem detalhe");
            Some((
                format!("Não consegui atualizar o Codex {atual} ({porque}). Para atualizar à mão: {comando}"),
                Some(format!("falhou:{}", l.ultima.as_deref().unwrap_or(atual))),
            ))
        }
        "sem_metodo" => {
            let ultima = l.ultima.as_deref().unwrap_or("?");
            Some((
                format!(
                    "Há Codex {ultima} (este computador tem {atual}). Ele não foi instalado pelo Homebrew nem pelo npm, então o ShvIA não o atualiza: atualize do jeito que instalou."
                ),
                Some(format!("sem_metodo:{ultima}")),
            ))
        }
        // N5 (1.46.27): `brew upgrade` exited 0 and the version after it is unknown or older. Neither is up to date,
        // and each is told once per case (the version before, or the older one found).
        "versao_nao_confirmada" => Some((
            format!(
                "O Homebrew terminou sem erro, mas não consegui confirmar a versão do Codex depois (antes era {atual}). Confira com: codex --version"
            ),
            Some(format!("nao_confirmada:{atual}")),
        )),
        "versao_recuou" => {
            let novo = l.novo.as_deref().unwrap_or("?");
            Some((
                format!(
                    "O Codex voltou de {atual} para {novo}, uma versão mais antiga, depois do brew upgrade. Confira com: codex --version"
                ),
                Some(format!("recuou:{novo}")),
            ))
        }
        _ => None,
    }
}

/// One pass. Returns what the runner answered, or None when nothing was asked.
pub(crate) fn passar_pelo_codex(m: &Maquina) -> Option<Linha> {
    // The same spellings as `SHVIA_RUNNERS_AUTO`.
    if super::atualizacao::instalacao_desligada((m.env)("SHVIA_CODEX_AUTO").as_deref()) {
        return None;
    }
    let mut registro: Registro = m
        .registro
        .as_ref()
        .and_then(|a| std::fs::read_to_string(a).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if m.agora.saturating_sub(registro.verificado_em) < INTERVALO {
        return None;
    }
    let runner = (m.versao_do_runner)()?;
    if super::atualizacao::comparar(&runner, CODEX_ATUALIZA_DESDE) == std::cmp::Ordering::Less {
        return None;
    }

    let linha = match (m.atualizar)() {
        Ok(saida) => saida
            .lines()
            .rev()
            .find_map(|l| serde_json::from_str::<Linha>(l.trim()).ok())
            .map(sem_consulta_de_runner_antigo)
            .map(|l| brew_sem_confirmacao_de_runner_antigo(l, &runner))
            .map(brew_sem_leitura_inicial_completa),
        Err(porque) => Some(Linha {
            resultado: "falhou".into(),
            atual: None,
            ultima: None,
            novo: None,
            metodo: None,
            erro: Some(porque),
        }),
    };
    // A pass that ran counts, whatever it found: a machine that cannot update is asked again tomorrow, not at every start.
    registro.verificado_em = m.agora;
    registro.ultima_tentativa = Some(Tentativa::de(linha.as_ref(), m.agora));
    if let Some(l) = &linha {
        if let Some((corpo, caso)) = texto(l) {
            match caso {
                Some(c) if registro.avisos.contains(&c) => {}
                Some(c) => {
                    registro.avisos.push(c);
                    (m.avisar)(&corpo);
                }
                None => {
                    registro.avisos.clear();
                    (m.avisar)(&corpo);
                }
            }
        }
    }
    if let Some(a) = &m.registro {
        if let Some(dir) = a.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(a, serde_json::to_string_pretty(&registro).unwrap_or_else(|_| "{}".into()));
    }
    linha
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct Caso {
        dir: PathBuf,
        avisos: RefCell<Vec<String>>,
        perguntas: RefCell<u32>,
    }

    impl Drop for Caso {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    impl Caso {
        fn novo(nome: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("shvia-codex-em-dia-{nome}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            Caso { dir, avisos: RefCell::default(), perguntas: RefCell::default() }
        }

        fn passar(&self, agora: u64, runner: Option<&str>, resposta: Result<&str, &str>, env: Option<&str>) -> Option<Linha> {
            let runner = runner.map(str::to_string);
            passar_pelo_codex(&Maquina {
                registro: Some(self.dir.join(REGISTRO)),
                agora,
                env: &|k| if k == "SHVIA_CODEX_AUTO" { env.map(str::to_string) } else { None },
                versao_do_runner: &|| runner.clone(),
                atualizar: &|| {
                    *self.perguntas.borrow_mut() += 1;
                    resposta.map(str::to_string).map_err(str::to_string)
                },
                avisar: &|c| self.avisos.borrow_mut().push(c.to_string()),
            })
        }
    }

    const DIA: u64 = 24 * 60 * 60;
    const ATUALIZADO: &str = r#"{"resultado":"atualizado","atual":"0.163.0","novo":"0.171.0","metodo":"brew-cask"}"#;
    const FALHOU: &str = r#"{"resultado":"falhou","atual":"0.163.0","ultima":"0.171.0","metodo":"npm","erro":"EACCES"}"#;

    #[test]
    fn an_update_is_told_with_both_versions_and_the_next_pass_waits_a_day() {
        let c = Caso::novo("atualizado");
        let l = c.passar(10 * DIA, Some("1.8.0"), Ok(ATUALIZADO), None).unwrap();
        assert_eq!(l.resultado, "atualizado");
        assert_eq!(*c.avisos.borrow(), vec!["Codex atualizado: 0.163.0 → 0.171.0.".to_string()]);
        // Two hours later nothing is asked; a day later it is.
        assert!(c.passar(10 * DIA + 2 * 3600, Some("1.8.0"), Ok(ATUALIZADO), None).is_none());
        assert_eq!(*c.perguntas.borrow(), 1);
        c.passar(11 * DIA, Some("1.8.0"), Ok(r#"{"resultado":"em_dia","atual":"0.171.0"}"#), None).unwrap();
        assert_eq!(*c.perguntas.borrow(), 2);
        assert_eq!(c.avisos.borrow().len(), 1, "up to date is silent");
    }

    #[test]
    fn a_failure_is_told_once_per_newest_version_with_the_command_to_run() {
        let c = Caso::novo("falhou");
        c.passar(10 * DIA, Some("1.8.0"), Ok(FALHOU), None);
        c.passar(11 * DIA, Some("1.8.0"), Ok(FALHOU), None);
        assert_eq!(c.avisos.borrow().len(), 1, "the same failure is not repeated every day");
        assert!(c.avisos.borrow()[0].contains("EACCES") && c.avisos.borrow()[0].contains("npm install -g @openai/codex@latest"));
        c.passar(12 * DIA, Some("1.8.0"), Ok(&FALHOU.replace("0.171.0", "0.172.0")), None);
        assert_eq!(c.avisos.borrow().len(), 2, "a newer version is a new case");
    }

    #[test]
    fn an_install_the_app_does_not_manage_is_only_told_about() {
        let c = Caso::novo("sem-metodo");
        c.passar(10 * DIA, Some("1.8.0"), Ok(r#"{"resultado":"sem_metodo","atual":"0.164.0","ultima":"0.171.0","metodo":"desconhecido"}"#), None);
        assert!(c.avisos.borrow()[0].starts_with("Há Codex 0.171.0 (este computador tem 0.164.0)"));
    }

    #[test]
    fn switched_off_an_old_runner_or_no_runner_asks_nothing() {
        let c = Caso::novo("desligado");
        assert!(c.passar(10 * DIA, Some("1.8.0"), Ok(ATUALIZADO), Some("0")).is_none());
        assert!(c.passar(10 * DIA, Some("1.7.0"), Ok(ATUALIZADO), None).is_none());
        assert!(c.passar(10 * DIA, None, Ok(ATUALIZADO), None).is_none());
        assert_eq!(*c.perguntas.borrow(), 0);
        assert!(c.avisos.borrow().is_empty());
    }

    #[test]
    fn a_runner_that_cannot_run_is_a_failure_told_once() {
        let c = Caso::novo("sem-runner");
        let l = c.passar(10 * DIA, Some("1.8.0"), Err("timed out"), None).unwrap();
        assert_eq!(l.resultado, "falhou");
        c.passar(11 * DIA, Some("1.8.0"), Err("timed out"), None);
        assert_eq!(c.avisos.borrow().len(), 1);
    }
}
