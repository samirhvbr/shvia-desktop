# N5: after a Homebrew upgrade, "up to date" needs the version confirmed (09/12/2026, 1.46.27)

**Status: open.** The change is in a draft pull request (version 1.46.27, codex-runner 1.8.2). The functional
acceptance stays open until the test batch runs the script below. This file leaves the queue in the commit that records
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
