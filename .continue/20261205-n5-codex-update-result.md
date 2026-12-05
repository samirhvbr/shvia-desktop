# N5: the Codex update check tells "could not check" from "up to date" (05/12/2026, 1.46.9)

Status: draft pull request, **functional validation pending**. Nothing here was run against npm, Codex, the app or a
notification.

## The request

The owner asked, for the Codex CLI check tied to item N5 of the Desktop queue:

- when npm does not report the latest version, it must be possible to tell "the check could not be made" from "Codex is up
  to date", without running another update;
- follow what `ultimaNoNpm()` returns, in `codex-runner/atualizar.mjs`, to the native record in
  `src-tauri/src/code_bridge/codex_em_dia.rs`;
- a query without a valid version returns its own "query unavailable" result: nothing is installed and no success notice is
  given. The Homebrew flow, the current cadence and the deduplication of notices stay as they are;
- the record the Desktop already uses keeps the last result and the time of the attempt, plus the installed, queried and
  obtained-after-update versions only when known. An old record holding only the date does not prove the version was
  current. Only structured fields, never the package manager's raw output;
- tests are left for the batch. The pull request lists four scenarios: query unavailable, version confirmed current, update
  completed, and reading an old record. The expectation in `codex-runner/atualizar.test.mjs` that requires `em_dia` without
  network is identified for adjustment in the same pull request during the batch. The real notice on the Mac stays pending
  under N5.

## What was there

`codex-runner.mjs` implements `ultimaNoNpm()` as `npm view @openai/codex version`. It returns `""` when npm fails or
answers anything other than `X.Y.Z`. On the npm and unmanaged paths, `atualizarCodex()` then did
`if (!ultima || !maisNova(ultima, atual)) return { resultado: "em_dia", … }`. So an unanswered registry and a confirmed
current version produced the same `resultado`. The only difference was that the first had no `ultima`. The app's record
(`codex-atualizacao.json`) kept only `verificado_em` and `avisos`, so after the pass nothing showed which of the two had
happened.

## What changed

- **Runner 1.8.1 (`codex-runner/atualizar.mjs`).** `versaoValida()` accepts only `^\d+\.\d+\.\d+$`. Anything else from
  `ultimaNoNpm()` returns `{ resultado: "consulta_indisponivel", atual, metodo }` before any install command. `em_dia` on
  that path now always carries `ultima`. The Homebrew branch is untouched.
- **App (`codex_em_dia.rs`).**
  - **Result handling.** `consulta_indisponivel` gives no notification and leaves `avisos` as they were. A runner before
    1.8.1 answers `em_dia` without `ultima` for `metodo` `npm` or `desconhecido`; the app reads that as
    `consulta_indisponivel`, since an answered registry always comes back as `ultima`.
  - **What the record keeps.** Every pass that ran writes `ultima_tentativa`:
    - `resultado`, a known result, `sem_resposta` or `resposta_invalida`;
    - `em`, the attempt time in Unix seconds;
    - `metodo`, only a known manager;
    - `instalada`, `consultada` and `obtida`, each only when known and only if it reads as a version. `obtida` appears
      only after `atualizado`.
  - **What it never keeps.** The runner's `erro` (the package manager's output line) still goes to the notification of a
    failure, and is never written to the record.
  - **Old records.** `verificado_em` keeps driving the 20-hour cadence. A record without `ultima_tentativa`, written
    before 1.46.9, deserializes with `None`: no known result, never "up to date".
- `motores::versao_limpa` became `pub(super)`, so the record validates versions the way the About dialog does.
- Docs: ADR-051 amendment (`docs/decisoes.md`), `docs/funcionalidades.md`, `codex-runner/README.md`, CHANGELOG 1.46.9.

Checked: `cargo clippy --locked --all-targets -- -D warnings` is clean (with `-A clippy::nonminimal_bool`, as on master
with this toolchain), and `node --check` passes on the runner module. No test was run or written.

## The record, with made-up data

`codex-atualizacao.json`, in the app's config folder, after a pass whose npm query got no version:

```json
{
  "verificado_em": 1796500000,
  "avisos": [
    "falhou:0.181.0"
  ],
  "ultima_tentativa": {
    "resultado": "consulta_indisponivel",
    "em": 1796500000,
    "metodo": "npm",
    "instalada": "0.180.0"
  }
}
```

The same machine a day later, after an update through npm (`avisos` cleared, as an update always did):

```json
{
  "verificado_em": 1796586400,
  "avisos": [],
  "ultima_tentativa": {
    "resultado": "atualizado",
    "em": 1796586400,
    "metodo": "npm",
    "instalada": "0.180.0",
    "consultada": "0.181.0",
    "obtida": "0.181.0"
  }
}
```

A record written before 1.46.9, which proves nothing about the version:

```json
{
  "verificado_em": 1796413600,
  "avisos": []
}
```

## Scenarios pending for the batch

None of these was run. Each runs with the fake machine of `atualizar.test.mjs` or the `Caso` of `codex_em_dia.rs`, never
against npm, Codex, the app or a real notification.

| Scenario | Input | Runner line | Record (`ultima_tentativa`) | Notice |
|---|---|---|---|---|
| Query unavailable | npm install, `ultimaNoNpm()` gives `""` or a non-version line | `consulta_indisponivel`, `atual`, `metodo`; `rodar` never called | `resultado: consulta_indisponivel`, `em`, `metodo`, `instalada`; no `consultada`, no `obtida` | none; `avisos` unchanged |
| Query unavailable, unmanaged install | standalone `codex`, registry silent | `consulta_indisponivel` (no longer `em_dia`, and not `sem_metodo`) | as above, `metodo: desconhecido` | none |
| Query unavailable, older runner | runner 1.8.0 answers `{"resultado":"em_dia","atual":"0.180.0","metodo":"npm"}` | read by the app as `consulta_indisponivel` | as above | none |
| Version confirmed current | npm install, registry answers the installed version | `em_dia` with `ultima` | `resultado: em_dia`, `instalada`, `consultada` | none |
| Homebrew, nothing newer | cask, `brew upgrade` no-op | `em_dia`, no `ultima` (unchanged) | `resultado: em_dia`, `metodo: brew-cask`, `instalada`; no `consultada` | none |
| Update completed | npm install, registry newer, `codex --version` newer after | `atualizado` | `resultado: atualizado`, `instalada`, `consultada`, `obtida` | «Codex atualizado: A → B.»; `avisos` cleared |
| Reading an old record | `{"verificado_em": T, "avisos": […]}` | pass at T + 2 h: none (cadence); at T + 20 h: one pass | until that pass, `None`; never read as `em_dia`; then written | per result, dedup unchanged |

**The expectation to adjust in this pull request during the batch:** `codex-runner/atualizar.test.mjs:88`, in the test "no
codex, no registry: nothing to do and nothing run" (lines 85 to 90). The fake npm install with `ultima: ""` (`semRede`) is
asserted to give `em_dia`. It now gives `consulta_indisponivel`. Line 89 (`semRede.rodados` is empty) still holds and is
the part that proves nothing was installed. Until it is adjusted, `prova:politica` in CI fails on that line.

**Still pending under N5:** the real Codex notice on the MacBook, inside the app. This change does not touch the notice
texts.
