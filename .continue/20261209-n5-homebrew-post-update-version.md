# N5: after a Homebrew upgrade, "up to date" needs the version confirmed (09/12/2026, 1.46.27)

**Status: open.** Round 1 was merged as 1.46.27 (#300, merge `e0d58cb`, codex-runner 1.8.2), and round 2 as 1.46.28
(#301, merge `747d0d6`). Round 3 (1.46.29, codex-runner 1.8.3, an incomplete first reading) is in a draft pull request;
see "Round 3". #302 was merged as 1.46.29 (merge `ee1199d`) with round 3 only. Round 4 (an old runner's `atualizado`
with an incomplete final version) is in draft PR #303 as 1.46.30, on `fix/n5-old-runner-updated-incomplete`; see
"Round 4". The functional acceptance stays open until the test batch runs scenarios 1 to 44. This file leaves the queue in the commit that records
that run, not before. The earlier N5 record (`20261205-n5-codex-update-result.md`, 1.46.9/1.46.10, the npm registry
case) stays as it is.

## Request (from the owner, translated from Portuguese)

> In shvia-desktop on samirb3, fix N5 of the Codex CLI updater through Homebrew. I want the Desktop to record "up to
> date" only when it can confirm that Codex is still on the same version after the `brew upgrade`.
>
> Start with `.continue/20261205-n5-codex-update-result.md`. Check master, the PRs and the worktrees before creating a
> branch of its own. The base I looked at was `153f5a49`, version 1.46.26. Keep the worktree of #299 and the J5 local
> closing note.
>
> Follow the flow of `codex-runner/codex-runner.mjs` and `codex-runner/atualizar.mjs` to `ultima_tentativa` in
> `src-tauri/src/code_bridge/codex_em_dia.rs`. The gap is on the `brew` and `brew-cask` path. Today, if the command exits
> with code zero and the version read afterwards fails or gives a lower version, the return falls into `em_dia`.
>
> Implement the smallest fix that covers formula and cask:
> - With a successful command and the same valid version confirmed, keep `em_dia`. With a confirmed advance, keep the
>   updated result and the observed versions.
> - If the second read fails or comes back invalid, record that the final version could not be confirmed. If a lower
>   valid version comes back, make clear there was a step back. Neither case may appear as "up to date" or "updated".
> - Keep the existing failure when the command exits with an error and there is no confirmed advance. Reuse the results
>   the Desktop already understands when they represent the case correctly. Keep the cadence, the deduplication of the
>   notices and the reading of old records.
> - Make a single upgrade attempt. Keep the npm flow, and keep the manager's raw output out of the record.
>
> Leave the tests for the batch. Document the cases:
> - same version;
> - higher version;
> - lower version;
> - missing version;
> - invalid version;
> - a brew error with no advance;
> - the npm regression.
>
> Give the expected result in the runner, in the record and in the notice to the user. This round, do only a static
> review, a syntax or formatting check of the touched files, and `git diff --check`. No writing or running tests, running
> brew/npm/Codex, opening the Desktop or building.
>
> Open a single draft PR, without labels, following the Desktop's version conventions. Save the request and the full
> response in `.continue/20261209-n5-homebrew-post-update-version.md` and link the record in the index. Include:
> - the cause;
> - the files and lines;
> - the checks made;
> - the pending scenarios;
> - the branch, the opening SHA and the PR link.
>
> Use US English in the repository and on GitHub. Answer in Portuguese with the final SHA checked on the remote and the
> record's path.
>
> No force-push, land, merge, release, deploy or artifact update. Keep the functional acceptance pending for the batch.

## Response

### Starting point

- **Master:** `origin/master` is `153f5a4` (1.46.26), the merge of #299, as given.
- **Open PRs:** only #286 (Dependabot). #277, the earlier N5 PR, is merged (1.46.10).
- **Worktrees:**
  - `20261205-codex-update-check-result` (the earlier N5) and `20261209-j5-blank-last-folder` (#299, merged) are
    untouched;
  - the J5 worktree keeps its uncommitted local note on the CI of #299.
- **This work:** `~/x/_wt/SHVIA-DESKTOP/20261209-n5-homebrew-post-update-version`, branch
  `fix/n5-homebrew-post-update-version`, from `153f5a4`.

### The flow, and the cause

1. **`codex_em_dia.rs` → `passar_pelo_codex`.** At most once per 20 h it runs `codex-runner --atualizar-codex` and reads
   the last JSON line (`Linha`). It writes `ultima_tentativa` (`Tentativa::de`) and maybe notifies (`texto`, deduplicated
   by `avisos`).
2. **`codex-runner.mjs`, the `--atualizar-codex` arm.** It builds the machine for `atualizarCodex`:
   - `versao()` runs `codex --version` and returns its last word if it starts with `digits.digits`, or `""` when the
     command fails or answers nothing like a version;
   - `rodar()` returns `{ ok: status === 0, saida }`.
3. **`atualizar.mjs` → `atualizarCodex`, the Homebrew branch, until 1.46.26:**

   ```js
   const r = m.rodar(cmd, args);
   const novo = m.versao();
   if (novo && maisNova(novo, atual)) return { resultado: "atualizado", atual, novo, metodo };
   if (!r.ok) return { resultado: "falhou", atual, metodo, erro: resumo(r.saida) };
   return { resultado: "em_dia", atual, metodo };
   ```

   With exit 0 and no rise, every other case fell to the last line:
   - `novo` empty (`codex --version` failed after the upgrade);
   - `novo` not `X.Y.Z`;
   - `novo` lower than `atual`.

   The app then recorded `ultima_tentativa.resultado: "em_dia"` and told nothing. The same path serves cask
   (`brew upgrade --cask codex`) and formula (`brew upgrade codex`).

### Change

**`codex-runner/atualizar.mjs`** (runner 1.8.2), the Homebrew branch, lines 97–110:

```js
const r = m.rodar(cmd, args);                 // one attempt, as before
const novo = m.versao();
const confirmada = versaoValida(novo);        // X.Y.Z, the 1.46.9 rule
if (confirmada && maisNova(novo, atual)) return { resultado: "atualizado", atual, novo, metodo };
if (!r.ok) return { resultado: "falhou", atual, metodo, erro: resumo(r.saida) };
if (!confirmada) return { resultado: "versao_nao_confirmada", atual, metodo };
if (maisNova(atual, novo)) return { resultado: "versao_recuou", atual, novo, metodo };
return { resultado: "em_dia", atual, metodo };
```

The doc comment of `atualizarCodex` lists the two new results.

**`src-tauri/src/code_bridge/codex_em_dia.rs`:**
- the module doc's rule list names the two cases;
- `RESULTADOS` (lines 58–67) adds `versao_nao_confirmada` and `versao_recuou`, so they are recorded as themselves, not
  as `resposta_invalida`;
- in `Tentativa::de` (line 138), `obtida` is kept for `atualizado` and now `versao_recuou`, the older version. It never
  exists for `versao_nao_confirmada`;
- `texto` (lines 192–207) has two Portuguese notices, each told once per case:
  - `versao_nao_confirmada` → «O Homebrew terminou sem erro, mas não consegui confirmar a versão do Codex depois (antes
    era {atual}). Confira com: codex --version», key `nao_confirmada:{atual}`;
  - `versao_recuou` → «O Codex voltou de {atual} para {novo}, uma versão mais antiga, depois do brew upgrade. Confira
    com: codex --version», key `recuou:{novo}`.

**Docs and version:**
- ADR-051, "Amendment, 1.46.27 (runner 1.8.2)" (`docs/decisoes.md` line 3445);
- `docs/funcionalidades.md` (line 722);
- `codex-runner/README.md` (line 22);
- `CHANGELOG.md` 1.46.27;
- `codex-runner/package.json` 1.8.1 → 1.8.2;
- `version.md` and its six carriers 1.46.26 → 1.46.27, via `scripts/sync-version.mjs`.

### Technical decisions

1. **Existing results are reused where they say the right thing:**
   - `em_dia` for a confirmed same version;
   - `atualizado` for a confirmed rise, still with `atual` and `novo`;
   - `falhou` for an exit that is not 0 with no confirmed rise, unchanged, with its once-per-version notice.
2. **Two new results for the two cases nothing represented.**
   - `falhou` would have said «Não consegui atualizar o Codex» about a command that finished well. The record stores
     no `erro`, so "the final version could not be confirmed" and "it went back" would not be recorded at all.
   - `consulta_indisponivel` is about the npm registry and is silent.
   - So: `versao_nao_confirmada` and `versao_recuou`, structured, with `novo` and `obtida` carrying the older version.
3. **"Confirmed" means `versaoValida`, `X.Y.Z`.** That is the same rule as the registry check (1.46.9). A rise now
   needs a valid newer version too, where before `novo && maisNova(…)` took anything that compared higher.
4. **Order of the checks:**
   - a confirmed rise first, so an exit that is not 0 after a real rise is still `atualizado`, as before;
   - then the command's failure (`falhou`, as before);
   - then the two new cases;
   - then `em_dia`, which is left only for the same valid version.
5. **Notices:**
   - both new cases are told, because the person's `codex` may now be broken or older;
   - each only once per case, in `avisos`;
   - neither clears `avisos`, which only `atualizado` does;
   - no package manager output goes in them or in the record.
6. **Compatibility:**
   - an app before 1.46.27 that gets these lines from runner 1.8.2 records `resposta_invalida` and tells nothing:
     still not "up to date";
   - runner 1.8.1 stays possible only where the app did not install its own runner. The app reinstalls a runner whose
     files differ, before the pass;
   - records written before (no `ultima_tentativa`, or one with the old results) deserialize as before.
7. **One attempt.** `rodar` is called once on the Homebrew path, and `versao()` once after it. No retry was added.

### Static checks

- `node --check codex-runner/atualizar.mjs`: ok.
- `rustfmt --check --edition 2021 src-tauri/src/code_bridge/codex_em_dia.rs`, compared with master's copy (both exit 1:
  the file's older code is not in rustfmt's default style):
  - master's copy had 136 deviation lines, this branch has 113;
  - `RESULTADOS` is now in the default style;
  - the one deviation of this branch is the changed `obtida` line, which already deviated on master and keeps the file's
    one-line style;
  - the two new `texto` arms add none.
- `git diff --check`: clean.
- **Read-only rulers:**
  - `prova:bump`: the six carriers agree on 1.46.27;
  - `prova:doc`, `prova:guarda` and `prova:tauri-par` pass.
- **Read, not run.** The three existing Homebrew tests of `codex-runner/atualizar.test.mjs` (lines 52–67) still hold:
  - the fake `versao()` repeats the last listed version after `rodar`;
  - "upgrade through brew" is still `atualizado`;
  - "nothing newer" is still `em_dia` (`0.171.0` read again);
  - "brew that fails" is still `falhou`.
- **No source guard** (`include_str!`) reads the touched files.
- **Not run:** any test, `cargo check`, clippy, a build, Homebrew, npm, Codex or the app.

### Pending scenarios for the test batch

Drive `atualizarCodex` with the fake machine of `atualizar.test.mjs`, where `versoes` is `[before, after]`. Drive the
app side with the `Caso` of `codex_em_dia.rs`, giving it the runner line. Never against Homebrew, npm, Codex or a real
notification. Each Homebrew row runs twice, for cask and formula:
- `caminho` `/opt/homebrew/Caskroom/codex/0.171.0/codex` (cask), expecting `rodados` `brew upgrade --cask codex`;
- `caminho` `/opt/homebrew/Cellar/codex/0.171.0/bin/codex` (formula), expecting `brew upgrade codex`.

`rodados` has exactly one entry in every Homebrew row.

| # | Case | Machine | Runner line | Record (`ultima_tentativa`) | Notice |
|---|---|---|---|---|---|
| 1 | Same version | `versoes: ["0.171.0", "0.171.0"]`, `ok: true` | `{resultado: "em_dia", atual: "0.171.0", metodo}` | `resultado: em_dia`, `metodo`, `instalada: 0.171.0`; no `consultada`, no `obtida` | none; `avisos` unchanged |
| 2 | Higher version | `["0.171.0", "0.172.0"]`, `ok: true` (and `ok: false`: still updated) | `{resultado: "atualizado", atual: "0.171.0", novo: "0.172.0", metodo}` | `resultado: atualizado`, `instalada: 0.171.0`, `obtida: 0.172.0` | «Codex atualizado: 0.171.0 → 0.172.0.»; `avisos` cleared |
| 3 | Lower version | `["0.172.0", "0.171.0"]`, `ok: true` | `{resultado: "versao_recuou", atual: "0.172.0", novo: "0.171.0", metodo}` | `resultado: versao_recuou`, `instalada: 0.172.0`, `obtida: 0.171.0` | «O Codex voltou de 0.172.0 para 0.171.0, uma versão mais antiga, depois do brew upgrade. Confira com: codex --version», once: a second pass with the same line tells nothing (`recuou:0.171.0` in `avisos`) |
| 4 | Missing version | `["0.171.0", ""]`, `ok: true` (`codex --version` failed after the upgrade) | `{resultado: "versao_nao_confirmada", atual: "0.171.0", metodo}` | `resultado: versao_nao_confirmada`, `instalada: 0.171.0`; no `obtida` | «O Homebrew terminou sem erro, mas não consegui confirmar a versão do Codex depois (antes era 0.171.0). Confira com: codex --version», once (`nao_confirmada:0.171.0`) |
| 5 | Invalid version | `["0.171.0", "0.172"]`, or `"0.172.0-beta.1"`, `ok: true` | the same as 4 | the same as 4 | the same as 4 |
| 6 | Brew error, no advance | `["0.171.0", "0.171.0"]` (and `["0.171.0", ""]`, `["0.172.0", "0.171.0"]`), `ok: false`, `saida: "Error: …"` | `{resultado: "falhou", atual, metodo, erro: <last error line>}` | `resultado: falhou`, `instalada`; the `erro` is not stored | «Não consegui atualizar o Codex 0.171.0 (Error: …). Para atualizar à mão: brew upgrade [--cask] codex», once per `falhou:<atual>` (unchanged) |
| 7 | npm regression | npm install (`/usr/local/lib/node_modules/@openai/codex/bin/codex.js`): registry `""` → `consulta_indisponivel`; registry = installed → `em_dia` with `ultima`; registry newer and the install rises → `atualizado`; registry newer and the version does not change → `falhou` "a versão não mudou" | as in 1.46.26 (the 1.46.9 table of `20261205-n5-codex-update-result.md`) | as in 1.46.26 | as in 1.46.26 |

**Also check:**
- **Old records:**
  - `{"verificado_em": T, "avisos": [...]}` with no `ultima_tentativa` still waits 20 h after `T`, and is still not read
    as up to date;
  - a record whose `ultima_tentativa.resultado` is `em_dia` from before is read and replaced at the next pass.
- **An app before 1.46.27 with runner 1.8.2** (feed the `Caso` of master's `codex_em_dia.rs` the line of 3 or 4):
  `resultado: resposta_invalida`, and no notice.
- **Deduplication across cases:**
  - after 3, a `falhou` for another version is still told;
  - an `atualizado` clears `avisos`, so a later `versao_recuou` for the same versions is told again;
  - 3 and 4 never clear `avisos`.
- **No manager output in the record:** in 6, `codex-atualizacao.json` holds no `erro` field.

## Branch and PR

- **Branch:** `fix/n5-homebrew-post-update-version`, from `origin/master` `153f5a4` (1.46.26).
- **Commits:**
  - `8187627`: "1.46.27 - The Codex is recorded as up to date after a Homebrew upgrade only when the same version is
    confirmed…" (runner, app, docs, CHANGELOG, version);
  - `1c68174`: this record and its index line. It is the PR's **opening SHA**, `1c68174e1ddb5c0722d7e837316a7055107aaf0d`;
  - the commit after it: the PR link.
- **PR:** https://github.com/samirhvbr/shvia-desktop/pull/300, a draft with no labels, land, merge, release or deploy.
- The functional acceptance stays pending until the test batch runs the scenarios above.

## Round 2 (09/12/2026): an old runner's Homebrew `em_dia` is inconclusive (1.46.28)

### Request (from the owner, translated from Portuguese)

> In shvia-desktop on samirb3, continue N5 with the case of an updated Desktop that still has an old Homebrew runner
> installed. #300 already brought in runner 1.8.2. Check master, and whether a PR already exists for this slice, before
> opening an independent branch.
>
> Fix how the Desktop reads the result:
> - with runner 1.8.1, both `brew` and `brew-cask` can return `em_dia` in three situations: the version stayed the
>   same, the read after the upgrade failed, or the version went back;
> - runner 1.8.2 can return the same JSON after it confirmed the version stayed the same;
> - the absence of `novo` does not tell these cases apart.
>
> Follow the attempt's path in `src-tauri/src/code_bridge/codex_em_dia.rs`. Use the version of the runner that answered
> the attempt and the reported method. For a compatible old runner that returned that ambiguous `em_dia` through
> Homebrew, record an inconclusive result. If there is a notice, explain only what we know: the old runner did not
> confirm whether the version changed. Keep the legitimate `em_dia` of 1.8.2 or later, and the reading of the other
> results.
>
> Keep a single update attempt, the 20-hour cadence, the deduplication of notices, the npm flow and the reading of old
> records. Keep the worktree of #299 and its local J5 note.
>
> For the batch, add the decisive case: the same `em_dia` JSON, received from runners 1.8.1 and 1.8.2, must give
> "inconclusive" and "up to date" respectively. Cover formula and cask, a repeated attempt and the npm regression. Keep
> the seven earlier scenarios. This round, do only a static review, the relevant formatting and `git diff --check`.
> Leave tests, simulators, builds and running Homebrew, Codex or the Desktop for the batch.
>
> Open a single draft PR, without labels, merge, release or deploy. Save the request and the full response in this file,
> in a new section, with:
> - the decision;
> - the checks;
> - the pending scenarios;
> - the PR link.
>
> US English in the repository and on GitHub. Answer in Portuguese with the PR, the branch, the published SHA and the
> record's path. The functional acceptance stays pending.

### Response

**Starting point.**
- Master is `e0d58cb` (1.46.27), the merge of #300, with codex-runner 1.8.2.
- No PR exists for this slice. The only open PR is #286 (Dependabot).
- **Worktrees:**
  - the J5 worktree (`20261209-j5-blank-last-folder`) still holds its uncommitted local note;
  - the round 1 worktree (`20261209-n5-homebrew-post-update-version`) is untouched;
  - this round is in `~/x/_wt/SHVIA-DESKTOP/20261209-n5-old-runner-brew-inconclusive`, on branch
    `fix/n5-old-runner-brew-inconclusive`, from `e0d58cb`.

**The path.**
- `passar_pelo_codex` reads the installed runner's version (`runner = (m.versao_do_runner)()?`) before it asks
  anything. It returns early for a runner older than `CODEX_ATUALIZA_DESDE` (1.8.0).
- It runs the runner once and takes the last JSON line it can read as `Linha`.
- That line went through `sem_consulta_de_runner_antigo` (1.46.9, npm and unmanaged only), then to
  `Tentativa::de` (the record) and `texto` (the notice).
- A Homebrew `em_dia` from 1.8.0 or 1.8.1 therefore reached the record as `em_dia`.

**Decision.**
- **What decides is the runner's version, `runner`,** read before this same pass asked it, and the reported `metodo`.
  The line itself cannot: `{"resultado":"em_dia","atual":…,"metodo":…}` is byte-identical from both runners.
- **New `CODEX_CONFIRMA_BREW_DESDE = "1.8.2"`** (`codex_em_dia.rs` line 52), the first runner whose Homebrew `em_dia`
  is confirmed.
- **New `brew_sem_confirmacao_de_runner_antigo(l, runner)`** (lines 162–181). When `resultado == "em_dia"`, `metodo` is
  `brew` or `brew-cask`, and `comparar(runner, "1.8.2")` is `Less`, the result becomes **`inconclusivo`**.
  - Runners below 1.8.0 are never asked, so in practice this means 1.8.0 and 1.8.1.
  - It is chained after `sem_consulta_de_runner_antigo` in `passar_pelo_codex` (line 271). The two never apply to the
    same line, since one needs npm or unmanaged and the other Homebrew.
- **`inconclusivo` is a known result** in `RESULTADOS` (lines 66–76), so `ultima_tentativa` records it with `metodo`
  and `instalada`. There is no `consultada` (none on Homebrew) and no `obtida` (only `atualizado` and `versao_recuou`
  have one).
- **No notice** (`texto` falls to `_ => None`; the doc comment, lines 195–198, says why).
  - All that is known is that the old runner did not confirm whether the version changed. That is not news the person
    can act on, and the app replaces its runners at start.
  - Telling it once per installed version would mostly repeat for a Codex that is in fact current.
  - `avisos` is unchanged.
- **Unchanged:**
  - the runner (1.8.2), so there is still one `brew upgrade` per pass;
  - the 20-hour cadence;
  - the deduplication;
  - the npm and unmanaged paths;
  - every other result, from any runner;
  - the reading of records written before.
- **Docs:**
  - ADR-051, "Amendment, 1.46.28" (`docs/decisoes.md` line 3473);
  - `docs/funcionalidades.md` (line 731);
  - CHANGELOG 1.46.28;
  - the version, 1.46.27 → 1.46.28 in the six carriers.

**When it happens.** An app at 1.46.27 or later installs its own runner (1.8.2) at start, before this pass, whenever the
installed one is older or its files differ. A 1.8.1 runner answers the pass only when that did not happen:
- `SHVIA_RUNNERS_AUTO` is off;
- or the replacement failed and the old runner was kept (1.38.13).

**Static checks.**
- `git diff --check`: clean.
- **`rustfmt --check --edition 2021` on `codex_em_dia.rs`:** the deviations are identical to master's copy (113 lines,
  all older code). The new condition was wrapped as rustfmt asks, so this round adds none.
- **Read-only rulers:** `prova:bump` (the six carriers agree on 1.46.28), `prova:doc`, `prova:guarda` and
  `prova:tauri-par` pass.
- **The existing Rust tests in `codex_em_dia.rs`, read:** the one `em_dia` line they feed (line 361) comes from runner
  "1.8.0" with no `metodo`. It is not Homebrew, so it stays `em_dia` and silent. Nothing in `atualizar.test.mjs`
  changes, because the runner is unchanged.
- **Not run:** any test, `cargo check`, a build, Homebrew, Codex or the app.

### Pending scenarios for the test batch (round 2)

The seven scenarios of round 1 are kept as they are. Drive these with the `Caso` of `codex_em_dia.rs`. `runner` is the
second argument of `Caso::passar`, and the reply is the JSON line. Run each row for `"metodo":"brew"` and for
`"metodo":"brew-cask"`.

| # | Case | Runner | Runner line | Record (`ultima_tentativa`) | Notice |
|---|---|---|---|---|---|
| 8 | **The decisive case**, old runner | `1.8.1` | `{"resultado":"em_dia","atual":"0.171.0","metodo":"brew"}` | `resultado: inconclusivo`, `metodo: brew`, `instalada: 0.171.0`; no `consultada`, no `obtida` | none; `avisos` unchanged |
| 9 | **The decisive case**, new runner | `1.8.2` | the same bytes as 8 | `resultado: em_dia`, `metodo: brew`, `instalada: 0.171.0` | none |
| 10 | Older compatible runner | `1.8.0` | the same as 8 | `inconclusivo`, as 8 | none |
| 11 | Later runner | `1.9.0` (or `1.10.0`: compared by number) | the same as 8 | `em_dia`, as 9 | none |
| 12 | Repeated attempt | `1.8.1`, the line of 8, passes at `T`, `T + 2 h` and `T + 20 h` | the same | at `T` and `T + 20 h`: `inconclusivo`, `em` the time of each; at `T + 2 h` nothing is asked (cadence) | none at any pass; `avisos` the same after each; `atualizar` called twice, one `brew upgrade` each |
| 13 | Other results from an old runner | `1.8.1` with `atualizado` (`novo` newer), `falhou` (`erro`), `sem_codex` | as given | unchanged: `atualizado` (with `obtida`), `falhou`, `sem_codex` | as before: «Codex atualizado: …» (clears `avisos`); the `falhou` notice once per `falhou:<version>`; none |
| 14 | npm regression | `1.8.1` and `1.8.2`, `{"resultado":"em_dia","atual":"0.171.0","ultima":"0.171.0","metodo":"npm"}` | as given | `em_dia` for both, with `consultada: 0.171.0` | none |
| 15 | npm, old runner without `ultima` (1.46.9 rule) | `1.8.0`, `{"resultado":"em_dia","atual":"0.171.0","metodo":"npm"}` | as given | `consulta_indisponivel`, not `inconclusivo` | none |
| 16 | No `metodo` | `1.8.1`, `{"resultado":"em_dia","atual":"0.171.0"}` (the existing test's line) | as given | `em_dia`: no Homebrew evidence, as before | none |

**Also check:**
- **An old record** (`{"verificado_em": T, "avisos": [...]}`) is read, waits 20 h, and then gets `inconclusivo` from
  the line of 8.
- **An app before 1.46.28** (master's `codex_em_dia.rs` at 1.46.27) given 8 records `em_dia`. That is the gap this
  closes.
- **The record never holds** the runner's raw output, nor an `erro` field.

### Branch and PR

- **Branch:** `fix/n5-old-runner-brew-inconclusive`, from `origin/master` `e0d58cb` (1.46.27).
- **Commits:**
  - `c663ee7`: "1.46.28 - A Homebrew "up to date" from a codex-runner older than 1.8.2 is recorded as inconclusive…"
    (code, ADR-051, funcionalidades, CHANGELOG, version);
  - `583fc3e`: this section and the index line. It is the PR's opening SHA, `583fc3ed57d2afba41dd32d888ae06f35bfc115e`;
  - the commit after it: the PR link.
- **PR:** https://github.com/samirhvbr/shvia-desktop/pull/301, a draft with no labels, land, merge, release or deploy.
- The functional acceptance stays pending until the batch runs scenarios 1 to 16.

## Round 3 (09/12/2026): same, newer or older needs two valid readings (1.46.29, runner 1.8.3)

### Request (from the owner, translated from Portuguese)

> In shvia-desktop on samirb3, continue N5 with the reading of the initial Codex version on Homebrew. I want the Desktop
> to say the version stayed the same, went up or went back only when there are two valid readings to compare.
>
> **Main case.** Before a `brew upgrade`, `codex --version` returns `0.171`. Afterwards it returns `0.171.0`, and
> Homebrew exits successfully. Today that can become `em_dia`. Fix it for both formula and cask. Also cover an initial
> reading with a suffix, such as `0.171.0-preview`: the current comparator drops the suffix and can announce an update
> it could not prove.
>
> Follow the real reading in `codex-runner/codex-runner.mjs`, the decision in `codex-runner/atualizar.mjs` and the
> record of the last attempt in `src-tauri/src/code_bridge/codex_em_dia.rs`.
> - When the initial reading is incomplete and the final one valid, record that the comparison was inconclusive. Keep
>   the known final version, and avoid a message saying the later reading failed.
> - If Homebrew returns an error and there is no proven advance, keep the failure. Do not add another upgrade attempt.
>
> Keep:
> - the current results for two valid versions, for an invalid later reading and for a missing Codex;
> - the npm flow;
> - the compatibility with old runners introduced in #301;
> - the 20-hour cadence and the deduplication of notices.
>
> Start from the updated master. Check for equivalent work and use an independent branch. Keep the J5 worktree.
>
> In this record, add "Round 3" with the request, the decision, the response and the batch scenarios from 17 on. Keep
> scenarios 1 to 16. For each new case, give the two readings, Homebrew's exit, the recorded result and the expected
> notice.
>
> Do only a static review, `node --check` on the changed JS, a formatting check of the touched files and
> `git diff --check`. Leave writing and running tests, simulators, builds and real use of Homebrew, Codex or the Desktop
> for the batch.
>
> Open a single draft PR, without labels, merge, release or deploy. US English in the repository and on GitHub. Answer
> in Portuguese with the PR link, the branch, the version, the published SHA and the record's path. The functional
> acceptance stays pending.

### Response

**Starting point.**
- Master is `747d0d6` (1.46.28), the merge of #301, with codex-runner 1.8.2.
- No PR or branch covers this; the only open PR is #286 (Dependabot).
- The J5 worktree keeps its uncommitted local note. The N5 round 1 and round 2 worktrees are untouched.
- This round is in `~/x/_wt/SHVIA-DESKTOP/20261209-n5-brew-initial-version`, on branch `fix/n5-brew-initial-version`,
  from `747d0d6`.

**The real reading, and the cause.**
1. **`codex-runner.mjs`, `versao()`** runs `codex --version`, takes its last word, and keeps it when it matches
   `/^\d+\.\d+/`. `0.171`, `0.171.0` and `0.171.0-preview` all pass, and only an empty or non-numeric answer gives
   `""`. The first reading is `atual`, and `""` there is `sem_codex`.
2. **`atualizar.mjs`, Homebrew branch, runner 1.8.2.** Only the reading after the upgrade went through `versaoValida`
   (`X.Y.Z`). The first went straight into `maisNova`, which splits on `.` and takes `parseInt(part) || 0`:
   - `0.171` → [0, 171], with the missing part read as 0;
   - `0.171.0-preview` → [0, 171, 0], since `parseInt("0-preview")` is 0.

   So `0.171` → `0.171.0` (exit 0) was neither newer nor older: `em_dia`. `0.171.0-preview` → `0.172.0` was newer:
   `atualizado`, with the notice «Codex atualizado: 0.171.0-preview → 0.172.0.» and `avisos` cleared. And
   `0.172.0-preview` → `0.171.0` was `versao_recuou`. None of them had two versions to compare.
3. **`codex_em_dia.rs`** recorded whatever the runner said. `instalada` keeps the first reading through `versao_limpa`,
   which accepts `0.171` and `0.171.0-preview` as text but says nothing about completeness.

**Decision.**
- **Runner 1.8.3** (`codex-runner/atualizar.mjs` lines 104–117; `codex-runner/package.json` 1.8.2 → 1.8.3). With
  `inicial = versaoValida(atual)` and `confirmada = versaoValida(novo)`, the checks run in this order:
  1. `inicial && confirmada && maisNova(novo, atual)` → `atualizado` (a proven advance, whatever the exit);
  2. exit not 0 → `falhou`, unchanged: with an incomplete first reading no advance can be proven;
  3. `!confirmada` → `versao_nao_confirmada`, unchanged. The later reading did fail, so its message stays true;
  4. **`!inicial` → `comparacao_inconclusiva`, with `atual` and `novo`.** The version after is known; the one before
     cannot be compared;
  5. older → `versao_recuou`, otherwise `em_dia`, both unchanged and now only with two valid readings.

  There is still one `m.rodar` (one `brew upgrade`) and one `m.versao()` after it. `sem_codex` still returns before
  anything runs.
- **App** (`src-tauri/src/code_bridge/codex_em_dia.rs`):
  - **`RESULTADOS`** (lines 71–82) adds `comparacao_inconclusiva`.
  - **`Tentativa::de`** (lines 151–161) keeps `obtida` for it, so the known final version is recorded. `instalada`
    keeps the first reading as it came.
  - **New `versao_completa`** (`X.Y.Z` in digits, the runner's `versaoValida`) and **`brew_sem_leitura_inicial_completa`**
    (lines 197–224), chained in `passar_pelo_codex` after the 1.46.28 rule (line 317).
    - A Homebrew `em_dia`, `atualizado` or `versao_recuou` whose `atual` is not complete becomes
      `comparacao_inconclusiva`. That covers runner 1.8.2, and pre-1.8.2 `atualizado` and `versao_recuou` lines.
    - A pre-1.8.2 `em_dia` is already `inconclusivo` by then and stays so, which keeps #301.
    - From runner 1.8.3 on, such lines cannot arrive, so for it the rule is a no-op.
  - **No notice** (`texto` falls to `_ => None`; its doc comment, lines 241–243, says why). No reading failed, so no
    sentence may say one did, and there is nothing for the person to do. `avisos` is unchanged, and in particular not
    cleared, as an `atualizado` would.
- **Unchanged:**
  - two valid readings, an invalid later reading, `sem_codex` and `falhou`;
  - the npm and unmanaged paths;
  - #301's reading of old runners, and the 1.46.9 npm rule;
  - one attempt per pass;
  - the 20-hour cadence, the deduplication and the reading of old records.
- **Docs:**
  - ADR-051, "Amendment, 1.46.29 (runner 1.8.3)" (`docs/decisoes.md` line 3496);
  - `docs/funcionalidades.md` (line 736);
  - `codex-runner/README.md` (line 29);
  - CHANGELOG 1.46.29;
  - the version, 1.46.28 → 1.46.29 in the six carriers.

**Left as it is (outside this round).** The npm path still compares `ultima` with an incomplete `atual` through
`maisNova`, as asked ("keep the npm flow"). Scenario 30 records what it does today.

**Static checks.**
- `node --check codex-runner/atualizar.mjs`: ok.
- **`rustfmt --check --edition 2021` on `codex_em_dia.rs`** shows no deviation that master's copy lacks. The new and
  changed code is in rustfmt's style, and the old `obtida` line's deviation is gone with it. The remaining deviations
  are master's own older code.
- `git diff --check`: clean.
- **Read-only rulers:** `prova:bump` (the six carriers agree on 1.46.29), `prova:doc`, `prova:guarda` and
  `prova:tauri-par` pass.
- **The existing tests, read:**
  - every `versoes` in `codex-runner/atualizar.test.mjs` is a full version (`0.163.0`, `0.171.0`, `0.164.0`), so none
    changes;
  - every `atual` in the Rust tests is full too.
- **Not run:** any test, `cargo check`, a build, Homebrew, Codex or the app.

### Pending scenarios for the test batch (round 3, from 17)

Scenarios 1 to 16 are kept as they are.

**Runner rows** use the fake machine of `atualizar.test.mjs`, with `versoes: [before, after]`, `ok` and `saida`. Each
runs twice:
- cask: `caminho` `/opt/homebrew/Caskroom/codex/<v>/codex`, one `rodados` entry `brew upgrade --cask codex`;
- formula: `caminho` `/opt/homebrew/Cellar/codex/<v>/bin/codex`, one entry `brew upgrade codex`.

**App rows** use the `Caso` of `codex_em_dia.rs`, with the runner version and the line given.

| # | Readings (before → after) | Homebrew exit | Runner line | Recorded (`ultima_tentativa`) | Notice |
|---|---|---|---|---|---|
| 17 | **Main case:** `0.171` → `0.171.0` | 0 | `{resultado: "comparacao_inconclusiva", atual: "0.171", novo: "0.171.0", metodo}` | `comparacao_inconclusiva`, `metodo`, `instalada: 0.171`, `obtida: 0.171.0` | none; `avisos` unchanged |
| 18 | `0.171.0-preview` → `0.172.0` | 0 | `comparacao_inconclusiva`, `novo: "0.172.0"` (no longer `atualizado`) | `comparacao_inconclusiva`, `instalada: 0.171.0-preview`, `obtida: 0.172.0` | none; no «Codex atualizado», `avisos` not cleared |
| 19 | `0.171.0-preview` → `0.171.0` | 0 | `comparacao_inconclusiva`, `novo: "0.171.0"` | the same shape, `obtida: 0.171.0` | none |
| 20 | `0.172.0-preview` → `0.171.0` | 0 | `comparacao_inconclusiva` (no longer `versao_recuou`) | `obtida: 0.171.0` | none (no «voltou» notice) |
| 21 | `0.171` → `0.171.0` (and `0.171` → `0.172.0`) | not 0, `saida: "Error: …"` | `{resultado: "falhou", atual: "0.171", metodo, erro}` | `falhou`, `instalada: 0.171`; no `erro` stored | «Não consegui atualizar o Codex 0.171 (Error: …). Para atualizar à mão: brew upgrade [--cask] codex», once (`falhou:0.171`) |
| 22 | `0.171` → `""` (`codex --version` failed) | 0 | `versao_nao_confirmada` (unchanged: the later reading did fail) | `versao_nao_confirmada`, `instalada: 0.171`, no `obtida` | the `nao_confirmada:0.171` notice, once |
| 23 | `0.171.0-preview` → `0.172` (after not `X.Y.Z`) | 0 | `versao_nao_confirmada` | as 22 | as 22, with `0.171.0-preview` |
| 24 | Two valid readings: `0.171.0` → `0.171.0`, → `0.172.0`, `0.172.0` → `0.171.0`; and `0.171.0` → `0.172.0` with exit not 0 | 0 (and not 0) | `em_dia`, `atualizado`, `versao_recuou`; `atualizado` (unchanged) | as before | none; «Codex atualizado: …»; the `recuou:` notice; «Codex atualizado: …» |
| 25 | Codex missing: `""` → — | — (nothing runs) | `{resultado: "sem_codex"}`, `rodados` empty | `sem_codex` | none |
| 26 | App, **runner 1.8.2** lines: `{"resultado":"em_dia","atual":"0.171","metodo":"brew"}`; `{"resultado":"atualizado","atual":"0.171.0-preview","novo":"0.172.0","metodo":"brew-cask"}`; `{"resultado":"versao_recuou","atual":"0.172.0-preview","novo":"0.171.0","metodo":"brew"}` | as sent | — | `comparacao_inconclusiva` for all three; `obtida` none, `0.172.0`, `0.171.0` | none for all; `avisos` not cleared by the second |
| 27 | App, **runner 1.8.1**: `em_dia` with `atual: "0.171"`; `atualizado` with `atual: "0.171.0-preview"` | as sent | — | `inconclusivo` (the #301 rule comes first); `comparacao_inconclusiva` with `obtida` | none; none |
| 28 | **App 1.46.28** (master before this PR) given runner 1.8.3's line from 17 | 0 | — | `resposta_invalida`: still not up to date | none |
| 29 | Repeated attempt: the line of 17 at `T`, `T + 2 h`, `T + 20 h` | 0 | — | `comparacao_inconclusiva` at `T` and `T + 20 h`; at `T + 2 h` nothing is asked | none at any pass; one `brew upgrade` per pass; `avisos` unchanged |
| 30 | **npm regression** (unchanged on purpose): npm install, `atual` `0.171`, registry `0.171.0`; and `0.171.0` / `0.171.0`, `""`, `0.172.0` as in 1 to 7 | — | `em_dia` with `ultima` for the first, as today; the rest as in round 1 | as today | as today |

**Also check:**
- **No sentence in any notice says a reading failed** for 17 to 20.
- **`codex-atualizacao.json` never holds an `erro` field.**
- **`instalada` keeps the first reading as it came** (`0.171`, `0.171.0-preview`): `versao_limpa` accepts both.

### Branch and PR

- **Branch:** `fix/n5-brew-initial-version`, from `origin/master` `747d0d6` (1.46.28).
- **Commits:**
  - `136c9c0`: "1.46.29 - A Homebrew pass states the Codex as the same, newer or older only with two valid readings…"
    (runner 1.8.3, app, docs, CHANGELOG, version);
  - `aa3e986`: this section and the index line. It is the PR's opening SHA, `aa3e9860888f8057d42474d7aaea7d711bd046f9`;
  - the commit after it: the PR link.
- **PR:** https://github.com/samirhvbr/shvia-desktop/pull/302, a draft with no labels, land, merge, release or deploy.
- The functional acceptance stays pending until the batch runs scenarios 1 to 30.

## Round 4 (09/12/2026, same PR #302): an old runner's `atualizado` with an incomplete final version

### Request (from the owner, translated from Portuguese)

> Continue N5 on PR #302 of shvia-desktop, branch `fix/n5-brew-initial-version`. Fix in the Desktop the handling of an
> `atualizado` answer from an old runner when the final version Homebrew reports is incomplete or has a suffix. Check
> the head `cc506817` and the PR's state again before editing and before the push.
>
> **Main case.** Runner 1.8.1 with `atual: "0.171.0"`, `novo: "0.172"` and `metodo: "brew-cask"`. The Desktop must:
> - keep `instalada: "0.171.0"`;
> - record the attempt as inconclusive, with `obtida` absent;
> - keep the deduplication of notices;
> - not tell the person "Codex atualizado".
>
> That runner's line does not report Homebrew's exit code, so the record cannot claim the command failed either. Apply
> the rule to `brew` and `brew-cask`, and check the new case `"0.172.0-preview"`.
>
> Reuse the inconclusive result if it already expresses this case. Keep:
> - the proven update from `0.171.0` to `0.172.0`;
> - #301's rule for `em_dia`;
> - runner 1.8.3's behavior;
> - the npm flow;
> - the 20-hour cadence.
>
> Make the fix in the Desktop's reading of the answer, with no new version query and no other upgrade attempt.
>
> Add Round 4 to this record. Keep scenarios 1 to 30 and number the new ones from 31, giving the line received, the
> record and the expected notice. Do only a static review, a formatting check of the Rust part and `git diff --check`.
> Tests, simulators, builds and real use of Homebrew or the Desktop are for the batch.
>
> Publish by fast-forward on #302 itself while it is open and a draft. Keep the J5 worktree. US English in the
> repository and on GitHub. Answer in Portuguese with the PR, the final SHA, the record's path and the checks made. No
> land, merge, release or deploy. The functional acceptance stays pending.

### Response

**Starting point.**
- **#302:** open, a draft, no labels, mergeable, head `cc5068177773d520d5ab793bd8ba7f378c46d172`, equal to the local
  branch. The worktree was clean.
- **Master:** still `747d0d6` (1.46.28) when the round started, so it was prepared on 1.46.29, as the same unmerged
  delivery. Tag `1.46.29` did not exist.
- **Changed before the push.** At the remote check that precedes the push, #302 was already merged:
  - by the owner at 15:22:41Z on 09/12, as merge commit `ee1199d`, with head `cc506817` (round 3 only);
  - Release 1.46.29 published at 15:22:54Z, the tag on `ee1199d`;
  - its branch deleted on the remote.

  The condition for publishing ("on #302 itself while it is open and a draft") no longer held. A push would have
  recreated the deleted branch of a merged PR, so nothing was pushed.
  - Round 4 was moved to a new local branch from the updated master, `fix/n5-old-runner-updated-incomplete`
    (worktree `~/x/_wt/SHVIA-DESKTOP/20261209-n5-old-runner-updated-incomplete`), as a new delivery, 1.46.30.
  - The two commits prepared for #302 (`0a3ffe7`, the fix; `cbf64ad`, this section) stay on the local
    `fix/n5-brew-initial-version`.
- **The J5 worktree** keeps its uncommitted note.

**Where it came from.**
- A runner before 1.8.2 (`atualizar.mjs` until 1.46.26) returned `atualizado` on the Homebrew path whenever
  `novo && maisNova(novo, atual)`. `novo` is whatever `versao()` kept: any `digits.digits` answer.
- `maisNova` reads `0.172` and `0.172.0-preview` as 0.172.0, both higher than `0.171.0`. So that runner sent
  `{"resultado":"atualizado","atual":"0.171.0","novo":"0.172","metodo":"brew-cask"}`. It carries no exit code, since
  the old runner checked `!r.ok` only after a non-advance.
- In the app, until this round:
  - the 1.46.28 rule only took `em_dia`, and the round 3 rule only an incomplete `atual`;
  - so the line stayed `atualizado`: «Codex atualizado: 0.171.0 → 0.172.» was told, `avisos` cleared, and
    `obtida: 0.172` recorded (`versao_limpa` accepts it as text).
- Runner 1.8.2 and later send `atualizado` only with a full `novo` (`versaoValida`), so no newer runner sends this line.

**Decision.**
- **`inconclusivo` is reused.** It is the 1.46.28 result for a line from a runner before 1.8.2 that does not prove
  whether the version changed, which is this case exactly. It already:
  - has no `obtida` (`Tentativa::de` keeps one only for `atualizado`, `versao_recuou` and `comparacao_inconclusiva`);
  - tells nothing (`texto` → `None`);
  - leaves `avisos` alone;
  - is not `falhou`, which the line could not support without an exit code.

  `comparacao_inconclusiva` would not fit: it records the version after as known, and here it is not.
- **`brew_sem_confirmacao_de_runner_antigo`** (`codex_em_dia.rs` lines 178–212) now takes, for a runner older than
  `CODEX_CONFIRMA_BREW_DESDE` (1.8.2) and `metodo` `brew` or `brew-cask`, both:
  - `em_dia`, as before;
  - **`atualizado` whose `novo` is not a full `X.Y.Z`** (`versao_completa`, line 201) → `inconclusivo`.

  The module doc (lines 29–30) and the function's doc (lines 189–197) say so.
- **Order.** The rule runs before `brew_sem_leitura_inicial_completa` (round 3):
  - an old `atualizado` with an incomplete `novo` is `inconclusivo` whatever its `atual`;
  - one with an incomplete `atual` and a full `novo` is still `comparacao_inconclusiva`, keeping `obtida`.
- **Unchanged:**
  - `0.171.0` → `0.172.0` from any runner stays `atualizado`, with its notice;
  - #301's `em_dia` rule;
  - every 1.8.2 and 1.8.3 line;
  - the npm and unmanaged paths;
  - the cadence;
  - no new reading of the version, and no other upgrade.
- **Docs, as moved to 1.46.30:**
  - ADR-051, "Amendment, 1.46.30: an old runner's `atualizado` with an incomplete final version" (`docs/decisoes.md`
    line 3525);
  - `docs/funcionalidades.md`, a 1.46.30 paragraph (line 742);
  - a new **1.46.30** CHANGELOG entry (lines 3–35);
  - the version, 1.46.29 → 1.46.30 in the six carriers.

  The published 1.46.29 entry is kept as it was released. As prepared for #302, these were edits to the 1.46.29 texts.

**A correction to round 3's formatting check.**
- **The claim was wrong.** Round 3 recorded that `rustfmt --check` showed "no deviation that master's copy lacks". That
  comparison printed only the first lines of the `diff` (`| head`), all of them master's own. It hid one round-3
  deviation: the `if matches!(…)` of `brew_sem_leitura_inicial_completa`.
- **Fixed in this round.** It is wrapped as rustfmt asks (lines 235–238). The comparison is now made on the multiset
  of deviation lines, with no truncation.

**Static checks.**
- `git diff --check`: clean.
- **`rustfmt --check --edition 2021` on `codex_em_dia.rs`:** 107 deviation lines on this branch against 113 on
  master's copy. Compared line by line as multisets, **none is present only on this branch**. The remaining ones are
  master's older code.
- **Read-only rulers:** `prova:bump` (the six carriers agree on 1.46.30 on the successor branch), `prova:doc`,
  `prova:guarda` and `prova:tauri-par` pass.
- **On the successor branch,** `rustfmt --check` was compared with master `ee1199d`, which carries round 3's unwrapped
  condition. Master has 113 deviation lines and the branch 107, with none only on the branch.
- **The existing Rust tests, read:**
  - their `atualizado` line (`ATUALIZADO`, runner "1.8.0", `atual` `0.163.0`, `novo` `0.171.0`, `brew-cask`) has a
    full `novo`, so it stays `atualizado` with its notice;
  - the JS runner is not touched in this round.
- **Not run:** any test, `cargo check`, a build, Homebrew or the app.

### Pending scenarios for the test batch (round 4, from 31)

Scenarios 1 to 30 are kept as they are. Drive these with the `Caso` of `codex_em_dia.rs`, giving the runner version
and the line. Unless a row says otherwise, start from a record with `avisos: ["falhou:0.171.0"]`, to see that it is
kept.

| # | Runner | Line received | Recorded (`ultima_tentativa`) | Notice |
|---|---|---|---|---|
| 31 | **Main case**, `1.8.1` | `{"resultado":"atualizado","atual":"0.171.0","novo":"0.172","metodo":"brew-cask"}` | `resultado: inconclusivo`, `metodo: brew-cask`, `instalada: 0.171.0`; no `obtida`, no `consultada` | none; `avisos` still `["falhou:0.171.0"]` |
| 32 | `1.8.1` | the same with `"metodo":"brew"` | the same, `metodo: brew` | none; `avisos` kept |
| 33 | `1.8.1` | `{"resultado":"atualizado","atual":"0.171.0","novo":"0.172.0-preview","metodo":"brew-cask"}` | as 31 | none |
| 34 | `1.8.1` | 33 with `"metodo":"brew"` | as 32 | none |
| 35 | `1.8.0` | the line of 31 | as 31 | none |
| 36 | **Proven update kept**, `1.8.1` | `{"resultado":"atualizado","atual":"0.171.0","novo":"0.172.0","metodo":"brew-cask"}` (and `brew`) | `resultado: atualizado`, `instalada: 0.171.0`, `obtida: 0.172.0` | «Codex atualizado: 0.171.0 → 0.172.0.»; `avisos` cleared |
| 37 | `1.8.2` and `1.8.3` | the line of 36 | as 36 | as 36 |
| 38 | **#301 kept**: `1.8.1`, then `1.8.2` | `{"resultado":"em_dia","atual":"0.171.0","metodo":"brew-cask"}` | `inconclusivo`, then `em_dia` | none; none |
| 39 | `1.8.1`, both readings incomplete | `{"resultado":"atualizado","atual":"0.171","novo":"0.172","metodo":"brew"}` | `inconclusivo` (this round's rule comes first), `instalada: 0.171`, no `obtida` | none |
| 40 | **Round 3 kept**: `1.8.1`, incomplete first reading | `{"resultado":"atualizado","atual":"0.171.0-preview","novo":"0.172.0","metodo":"brew-cask"}` | `comparacao_inconclusiva`, `obtida: 0.172.0` | none; `avisos` kept |
| 41 | Deduplication: `1.8.1`, 31 at `T`, then a `falhou` line for `0.171.0` at `T + 20 h` | 31; then `{"resultado":"falhou","atual":"0.171.0","metodo":"brew-cask","erro":"Error: …"}` | `inconclusivo`; then `falhou` | none; then none, since `falhou:0.171.0` is still in `avisos` because 31 did not clear it |
| 42 | Cadence: `1.8.1`, 31 at `T`, `T + 2 h`, `T + 20 h` | 31 | `inconclusivo` at `T` and `T + 20 h`; at `T + 2 h` nothing is asked | none at any pass; `atualizar` called twice |
| 43 | **npm regression**, `1.8.1` | `{"resultado":"atualizado","atual":"0.171.0","ultima":"0.172.0","novo":"0.172","metodo":"npm"}` | `atualizado`, as today (npm is not touched) | «Codex atualizado: 0.171.0 → 0.172.», as today |
| 44 | Runner 1.8.3's own lines | `comparacao_inconclusiva`, `versao_nao_confirmada`, `versao_recuou`, `em_dia` from rounds 1 to 3 | unchanged | unchanged |

**Also check:**
- **No row writes `erro`, or any package manager output, to the record.**
- **In 31 to 35, the record holds no `falhou`, no `atualizado`, and no `obtida`.**

### Branch, PR and SHA

- **#302:** merged as 1.46.29 (merge `ee1199d`, head `cc506817`, Release 1.46.29) before this round could be pushed.
  Nothing was pushed to it, and its deleted branch was not recreated.
- **Successor, local only:** `fix/n5-old-runner-updated-incomplete`, from `origin/master` `ee1199d`:
  - `b1478b0`: "1.46.30 - A pre-1.8.2 runner's Homebrew "updated" with an incomplete final version is recorded as
    inconclusive…" (code, ADR-051, funcionalidades, the 1.46.30 CHANGELOG entry, version). It is `0a3ffe7`'s change,
    moved to 1.46.30;
  - the commit that adds this section and the index line.
- **Not pushed, and no PR opened.** The round authorized a fast-forward on #302 while it was open and a draft. A new
  pull request needs the owner's go.
- **Kept:** `fix/n5-brew-initial-version`, with `0a3ffe7` and `cbf64ad`, and its worktree; the J5 worktree.
- The functional acceptance stays pending until the batch runs scenarios 1 to 44.

### Publication (09/12/2026)

#### Request (from the owner, translated from Portuguese)

> I authorize publishing round 4 of N5 in a single new shvia-desktop PR, as a draft and without labels. Use branch
> `fix/n5-old-runner-updated-incomplete`, in worktree `~/x/_wt/SHVIA-DESKTOP/20261209-n5-old-runner-updated-incomplete`
> on samirb3. The fix is `b1478b0`, and the record is `dd992f71633c0986d127ccbb25103eeb7d50c14d`.
>
> Right before the push, check again master, that 1.46.30 is free, and that no equivalent successor exists. If the base
> is still `ee1199d` and the version is free, publish the two prepared commits. If the base or the version reservation
> changed, adapt only what is needed to publish the same delivery. Keep the published 1.46.29 entry, #302's old branch
> as it is, and the J5 local note.
>
> In the description, link #302 and explain round 4's case:
> - a runner 1.8.1 can send `atualizado` with `atual: "0.171.0"` and `novo: "0.172"` or `"0.172.0-preview"`;
> - for formula and cask, the Desktop records `inconclusivo`, keeps `instalada`, leaves `obtida` absent and keeps the
>   earlier notices;
> - the runner's line does not report Homebrew's exit code.
>
> With the real PR number, update the Round 4 section of this record and the index. Keep scenarios 1 to 44 and the
> round 3 formatting erratum. In the static review, compare the full `rustfmt --check` output with the base and run
> `git diff --check`; report any new deviation by the part affected.
>
> After the last push, check the head on GitHub. Answer in Portuguese with the successor's link, the branch, the base,
> the version, the final SHA and the record's path. US English in the repository and on GitHub. No fifth functional
> round, local tests, builds, running Homebrew or the Desktop, land, merge, tag, release or deploy. The functional
> acceptance stays for the batch.

#### Outcome

- **Checked right before the push:**
  - `origin/master` was still `ee1199d` (1.46.29);
  - tag `1.46.30` did not exist;
  - no PR and no remote branch existed for `fix/n5-old-runner-updated-incomplete`, and the only open PR was #286
    (Dependabot);
  - the branch was clean at `dd992f71633c0986d127ccbb25103eeb7d50c14d`, a fast-forward over the base.

  Nothing needed adapting: the two prepared commits were published as they were.
- **Static review:**
  - **`rustfmt --check --edition 2021` on `codex_em_dia.rs`, on the full output.** The base's copy (`ee1199d`) has 13
    hunks and 113 deviation lines; this branch has 12 hunks and 107. Compared as multisets of deviation lines, **none is
    present only on this branch**. The 6 that are gone are 1.46.29's unwrapped `brew_sem_leitura_inicial_completa`
    condition, wrapped here. So there is no new deviation to report.
  - `git diff --check origin/master`: clean.
  - **The 1.46.29 CHANGELOG entry:** no line removed against the base.
- **Kept:**
  - the published 1.46.29 entry;
  - `fix/n5-brew-initial-version` (local, with `0a3ffe7` and `cbf64ad`);
  - the J5 worktree's uncommitted note;
  - scenarios 1 to 44 and the round 3 formatting erratum, all above.
- **Published:**
  - **PR:** **https://github.com/samirhvbr/shvia-desktop/pull/303**, against master, linking #302. It is a draft with
    no labels, land, merge, tag, release or deploy;
  - **branch:** `fix/n5-old-runner-updated-incomplete`;
  - **base:** `ee1199d` (1.46.29);
  - **version:** 1.46.30.
- **Commits:**
  - `b1478b0`, the fix;
  - `dd992f7`, the round 4 record;
  - the commit that adds this outcome, which is #303's final head, checked on GitHub after its push.
- The functional acceptance stays pending until the batch runs scenarios 1 to 44.
