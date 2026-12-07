# F07/D22 — Code mode folder grants and project bindings, saved for real (07/12/2026)

> Activity record. Front **F07** of shvia-web's ecosystem plan («Harden local Code and verify Remote Code boundaries»),
> finding **D22** of the 03/12/2026 ecosystem review. This round is implementation and static review only.
> **Functional validation pending.** F07's overall acceptance stays open: this covers the folder persistence part of
> D22, not the rest of F07 (owner/engine capability, runner consent, Remote Code, browser authorization).

## Identification

| | |
|---|---|
| Plan | shvia-web `.continue/ecosystem-execution.md`, **F07** (P1 · L): «Verify and fix truthful folder persistence for missing, corrupt, legacy and failed writes.» Acceptance includes «resilient grant writes». |
| Review | shvia-web `docs/ECOSYSTEM-REVIEW-20261203.md`, **D22** (Review / P0 / L): «Persistence failures can return success, and unreadable/malformed state can use the legacy migration path. […] preserve existing data across retry and concurrent windows.» Done when: «Write errors are visible, legacy migration is recoverable, denied paths and account changes preserve the chosen boundary.» |
| Desktop | ADR-031 (the fence comes from the gesture), `.continue/estado-atual.md` |
| Version | **1.46.16** (master was 1.46.14; draft #288 holds 1.46.15) |
| Branch | `fix/folder-grant-persistence`, worktree `~/x/_wt/shvia-desktop/20261207-folder-grant-persistence` |
| PR | [#289](https://github.com/samirhvbr/shvia-desktop/pull/289) (draft) |

## Request (07/12/2026, from the owner, translated from Portuguese)

> Fix, in shvia-desktop, the persistence of Code mode's authorized folders and of the project–folder bindings,
> advancing front F07/D22 of the ShvIA ecosystem evolution plan.
>
> Main repository: `~/x/SHVIA/shvia-desktop`.
>
> References: `shvia-web/.continue/ecosystem-execution.md` (F07); `shvia-web/docs/ECOSYSTEM-REVIEW-20261203.md` (D22);
> `shvia-desktop/.continue/estado-atual.md`; the Desktop's ADR-031.
>
> Before starting, check the recent `.continue` records, the updated master and the existing PRs. Check whether another
> session already started an equivalent fix.
>
> **Problem identified.** The Desktop can currently ignore write failures and answer success to the Web. An
> authorizations file that is unreadable or corrupt can also wrongly trigger the migration of the old bindings.
>
> Investigate mainly `src-tauri/src/code_bridge/cerca.rs`, `src-tauri/src/code_bridge/dialogos.rs`,
> `src-tauri/src/code_bridge.rs` and `src-tauri/src/code_bridge/shim.rs`. Follow the `pickFolder`, `getBinding`,
> `setBinding` and `pasta_autorizada` flows to their consumers.
>
> **Requirements.**
> 1. Tell apart a missing file, an empty file, invalid JSON, a read error and a permission error.
> 2. Run the legacy migration only when there is evidence of an installation eligible for the initial migration.
> 3. Prevent a corrupt file from automatically reactivating old authorizations.
> 4. Preserve existing files when reading, parsing or writing fails.
> 5. Implement atomic writes compatible with the supported operating systems.
> 6. Avoid losing simultaneous updates between Desktop windows.
> 7. Propagate real persistence failures to the native bridge. The interface must receive success only when the
>    corresponding operation has completed.
> 8. Return identifiable errors and understandable messages, without exposing unnecessary internal file-system details.
> 9. Preserve the voluntary cancel of the folder picker.
> 10. Keep the authorization dependent on the person's gesture in the native dialog.
> 11. Preserve the comparison of canonical paths and the existing protections against access outside the authorized
>     folder.
> 12. Keep compatibility with old installations and existing valid bindings.
> 13. Allow a new attempt after a recoverable failure, without duplicating records.
> 14. Update the corresponding technical documentation.
>
> **Scope.** Focus on the Desktop's local persistence. Keep the current per-device scope of the authorizations; changes
> to the identity and ownership policy between accounts belong to F02. Do not change the publish pipeline, the updater,
> the release manifest or P1's preview. If a complementary need in shvia-web to show the errors to the user is found,
> record it separately.
>
> **Worktree:** `~/x/_wt/shvia-desktop/<YYYYMMDD>-folder-grant-persistence`.
>
> **Tests are left for the later batch.** This round: implementation and static review of the diff. Do not run
> functional tests, simulators, full builds or installs. Do not use or modify the real authorizations on Samir's Mac.
> Leave these scenarios documented for the batch: first install with no previous files; migration of a valid legacy
> installation; corrupt authorizations file; corrupt bindings file; folder without write permission; write failure with
> a valid previous file; interruption during persistence; two windows authorizing folders at the same time; new attempt
> after the permission is fixed; dialog cancel; Desktop restart preserving authorizations; attempt to access outside the
> authorized folder; regression of paths with accents, spaces and symbolic links; compatibility with macOS, Linux and
> Windows.
>
> **Delivery.** Follow the repository's current conventions. Code, documentation, commits and PR in English (US). Open a
> draft PR, without `land`. No merge, deploy, publish or release. Do not change the artifacts. Do not wait for CI. Keep
> F07's overall acceptance pending.
>
> **Mandatory `.continue` record.** Save the request and the full response of the activity in
> `.continue/<YYYYMMDD>-f07-folder-grant-persistence.md`, including: the F07/D22 identification; the prompt received;
> the initial diagnosis; the cause found; the previous and implemented behavior; the files changed; the technical
> decisions; compatibility with existing installations; the recovery strategy on failure; risks and pending items; the
> full test script for the batch; branch and PR references; suggested text to update the artifact. Update the
> `.continue/README.md` index following the repository's convention, preserving the other sessions' records. Make sure
> the record is versioned and available to the next sessions.
>
> When done, answer in Portuguese with the implementation summary, the PR link, the SHA, the `.continue` file path and
> an explicit statement that functional validation is pending.

## Checked before implementing

- **Master:** fetched at `9d32981` (1.46.13); while this round ran, #287 landed (`97f7722`, 1.46.14) and the work was
  rebased onto it before the first push. Then draft **#288** (`feat/publish-impact-preview`, P1's follow-up) appeared
  holding 1.46.15, so this change is **1.46.16**. #288 touches no file of this change except the version carriers,
  `CHANGELOG.md` and `.continue/README.md`.
- **Equivalent work:** none. PR titles searched for folder, grant, binding, pasta, autoriz, cerca, F07, D22: only #256
  (1.45.1, the dialog opens at the project's folder), #231 and #211, all merged and unrelated to persistence. No branch
  on the remote names the subject. No `.continue` record covers it.
- **Recent `.continue` records:** `20261207-p1-publish-impact-preview.md` (P1, publish pipeline; out of scope here),
  the two J5 records, J4, N13. None touches `cerca.rs`.
- **The flows, traced to their consumers (master 1.46.14):**

  | Flow | Path | What it did with persistence |
  |---|---|---|
  | `pickFolder` | `shim.rs` → `handle_message` → `dialogos::pick_folder` → `cerca::autorizar_pasta` | `autorizar_pasta` returned `()`. `canonicalize` failing returned silently; the write was `let _ = std::fs::write(...)`. The callback always answered `reply(ok=true, {path})`. |
  | fence read | `cerca::pasta_autorizada` → `pastas_autorizadas` | `if let Ok(read) { if let Ok(parse) { return } }`; **anything else** (missing, blank, malformed, unreadable) fell into the migration: seed from the bindings, `let _ = std::fs::write(seed)`. |
  | fence consumers | `code_bridge.rs` (`gitStatus`, `listTree`, `gitDiff`, `readFile`, `setBinding`), `sessao.rs` (`spawn`) | `bool`: refused with `pasta_nao_autorizada`, never with a persistence reason. |
  | `getBinding` | `code_bridge.rs` → `cerca::load_bindings` | Every failure folded into an empty map: `{path: null}`. |
  | `setBinding` | `code_bridge.rs` → fence check → `cerca::set_binding` | An empty `projectId` returned silently; a malformed file was replaced by a map holding only the new entry; the write was dropped. Always `ok: true`. |

- **shvia-web (read-only, `origin/master`):** `public/js/code-mode.js` `pickFolder()` resolves the path or **catches
  every rejection as `null`** (the cancel). The binding comes from the server project (`activeCodePath`); the current
  page does not call `getBinding`/`setBinding`. Spawn errors are read from `e.error` and `e.codigo`;
  `codigo === 'pasta_nao_autorizada'` shows «Autorizar esta pasta», which calls `pickFolder(pasta)`.
- **The app is single-instance** (`tauri-plugin-single-instance`, registered first in `lib.rs`): every window is in one
  process, so a process lock covers concurrent windows.
- **Existing patterns reused:** `contas_claude.rs` keeps a file that does not parse as `<name>.unreadable-<seconds>`
  (1.39.2), and `cli_config/storage.rs` writes credential files by temporary + `sync_all` + rename.

## Cause found

1. **Dropped write results.** `autorizar_pasta`, the migration in `pastas_autorizadas`, and `set_binding` all ended in
   `let _ = std::fs::write(...)`. Nothing could fail visibly, so the page was told «authorized» or «saved» either way.
2. **One branch for every read problem.** `pastas_autorizadas` treated «could not read» and «could not parse» (and a
   blank file) as «first run of the fence», and the first run is the migration. So a damaged list was rewritten from
   the bindings: the folders they named came back, and the damaged file was overwritten without a copy.
3. **Truncate-then-write.** `std::fs::write` truncates the file before writing. A crash or power cut in between leaves
   a blank or partial file, which (2) then turned into a re-migration.
4. **No lock.** Two windows could read the same list, each add its folder and write: the second write dropped the
   first folder.
5. **`load_bindings` folded every failure into an empty map.** `getBinding` answered «no binding» for a file it could
   not read, and `setBinding` wrote over a malformed file.

## Behavior before and after

| Situation | Before (≤ 1.46.14) | Now (1.46.16) |
|---|---|---|
| First install: no list, no bindings | `[]` written on the first fence check | Nothing written until the first pick; then the list and the marker |
| Legacy install: no list, valid bindings, no marker | Seed written | Seed written, then the marker. If the write fails, the seed is this check's answer and the next check retries |
| List missing, marker present | (no marker existed) seeded again | Empty. Nothing comes back from the bindings |
| List blank | Seeded from the bindings, file overwritten | Fence refuses: `pasta_nao_autorizada` + `motivo: autorizacoes_vazias`. A pick writes a list with only that folder |
| List malformed | Seeded from the bindings, file overwritten | Fence refuses: `pasta_nao_autorizada` + `motivo: autorizacoes_corrompidas`. A pick keeps a copy (`.unreadable-<s>`), then writes a list with only that folder |
| List unreadable (permission) | Seeded; overwrite attempted | Fence refuses: `autorizacoes_sem_permissao`. A pick is refused; nothing written |
| List unreadable (other I/O) | Same | `autorizacoes_ilegiveis`, same handling |
| Pick, write fails | `ok: true, {path}` | `ok: false, {error, codigo}` (`autorizacoes_sem_permissao_de_gravacao` / `autorizacoes_nao_gravadas`); list unchanged |
| Pick, folder vanished before it resolved | `ok: true, {path}`, folder not added | `ok: false`, `pasta_inacessivel` |
| Pick, folder already listed | No write; `ok` | Same, also when listed under another spelling or through a link (real path compared) |
| Cancel | `ok: true, {path: null}` | `ok: true, {path: null, canceled: true}`; nothing touched |
| `getBinding`, file malformed or unreadable | `{path: null}` | `ok: false`: `vinculos_corrompidos` / `vinculos_sem_permissao` / `vinculos_ilegiveis` |
| `getBinding`, file blank or missing | `{path: null}` | `{path: null}` |
| `setBinding`, write fails | `ok: true` | `ok: false`: `vinculos_sem_permissao_de_gravacao` / `vinculos_nao_gravados` |
| `setBinding` without `projectId` | `ok: true`, nothing saved | `ok: false`, `projeto_invalido` |
| `setBinding`, file malformed | Replaced by a map with only the new entry | Copy kept (`.unreadable-<s>`), then the same new map |
| `setBinding`, same binding again | Written again | No write; `ok` |
| Two windows pick at once | Last write wins; one folder lost | Both land (one lock) |
| Crash during a write | Blank or partial file (then re-migration) | Old file or new file; at most a stray `.<name>.<uuid>.tmp` |

## Files changed

| File | Change |
|---|---|
| `src-tauri/src/code_bridge/cerca/persistencia.rs` (new) | The persistence layer with no window: `Leitura` (six outcomes), `Falha` (`codigo`, Portuguese sentence, reply bodies), the lock, `lista` (fence read + migration on evidence + marker), `autorizar`, `vinculo`, `vincular`, `gravar_atomico`, `guardar_ao_lado`. |
| `src-tauri/src/code_bridge/cerca.rs` | Window wrappers return `Result`: `pastas_autorizadas`, `autorizar_pasta`, `pasta_autorizada` (`Result<bool, Falha>`, list read before the target resolves), new `cercar` (the panel arms' refusal body), `vinculo`, `vincular`. `load_bindings`, `set_binding`, `bindings_path` and `pastas_autorizadas_path` are gone. The F-12 comment block is now in English and states the migration's evidence. `dentro_de_alguma`, `fora_da_cerca` and `tests_cerca` are unchanged. |
| `src-tauri/src/code_bridge/dialogos.rs` | `pick_folder`: cancel answers `{path: null, canceled: true}`; the parent folder is still remembered; success only after `autorizar_pasta` returns `Ok`; otherwise `ok: false` with the failure. |
| `src-tauri/src/code_bridge.rs` | `getBinding` answers read failures; `setBinding` refuses an empty `projectId`, uses `cercar`, answers write failures; the four panel arms use `cercar`. |
| `src-tauri/src/code_bridge/sessao.rs` | `spawn` matches `pasta_autorizada`'s `Result`: same refusal as before for a folder outside the fence, `recusa_da_cerca("error")` for a list that cannot be read. |
| `src-tauri/src/code_bridge/shim.rs` | Comments only: the reply contract of `pickFolder`, `getBinding`, `setBinding` and of the fence's refusals. The JS code is unchanged. |
| `docs/decisoes.md` | ADR-031, new section «Persistence: what is on disk is what the page is told». |
| `docs/arquitetura.md` | The module row and the «Local persistence» row (marker, replacement, lock, unreadable files). |
| `docs/funcionalidades.md` | The fence entry gets its 1.46.16 paragraph. |
| `CHANGELOG.md`, `version.md` and the six carriers | 1.46.16. |
| `.continue/20261207-f07-folder-grant-persistence.md`, `.continue/README.md` | This record and its index row. |

Not touched: the publish pipeline, the updater, `release-manifest.mjs`, P1's preview, `contas_claude.rs`,
`tauri.conf.json` beyond its version, the Web.

## Technical decisions

1. **A module with no window** (`cerca/persistencia.rs`). Every rule takes a `Locais` (three paths), so the batch can
   test missing, blank, malformed, read-only and concurrent cases in a temporary folder without the app. The window
   wrappers in `cerca.rs` only resolve the app's configuration folder.
2. **A marker file, not a new list format.** Evidence for «never migrated» needs state. Putting it inside
   `pastas-autorizadas.json` (an object instead of an array) would make any earlier version, after a downgrade, fail to
   parse the list. That version would take the failure for a first run, migrate and overwrite it: the bug this change
   removes. `pastas-autorizadas.migrada` sits beside the list; older versions ignore it. Its presence is the evidence;
   its content is not read.
3. **The marker is also written on a valid read.** Installations that migrated before 1.46.16 have a list and no
   marker. Writing it at their first fence check means a list deleted later does not reopen the migration. Failing to
   write it is logged, not returned: the list is already on disk, and the next check retries.
4. **A marker whose presence cannot be ruled out counts as present.** Only a clean «not found» lets the migration run.
5. **Blank is not missing.** A blank file is what a truncate-then-write interrupted leaves; it proves something wrote
   there, so it does not qualify for the migration. It holds nothing, so a pick replaces it directly, with no copy.
6. **Malformed: copy beside, on a requested write only, then replace.** Reads never move or rewrite a damaged file. On
   a pick (or `setBinding`), the file is copied to `<name>.unreadable-<seconds>` (`-1`, `-2`… when taken; created
   exclusively, never overwriting), then the new content replaces the original through the atomic write. Copying
   instead of moving means the target is never absent in between: a failed write leaves the original and the copy,
   and «missing» (the migration's condition) never happens on the way.
7. **Unreadable: never written.** Without reading, there is nothing to merge into, and writing would discard whatever
   is there. The change stops with a code saying permission or I/O; fixing the permission and retrying works.
8. **A blank or malformed list keeps `codigo: pasta_nao_autorizada`, with `motivo`.** The way out is the gesture:
   pick the folder again, which starts the list over. That code is what makes the current Web show «Autorizar esta
   pasta», so the recovery works today without a Web change. An unreadable list gets its own code, because picking
   cannot help there.
9. **The list is read before the target path is resolved.** With a broken list, every path gets the same failure,
   existing or not, so the new reasons add no file-system oracle (`fora_da_cerca`'s rule).
10. **A failed migration write answers the seed for that check.** The seed is exactly what a successful migration
    would hold, so authorizing from it changes nothing about the boundary. Nothing is written, and the next check
    retries. A pick in that state writes seed + folder in one write.
11. **The atomic write:** a hidden temporary in the same folder (`.<name>.<uuid>.tmp`, `create_new`), `write_all`,
    `sync_all` (`F_FULLFSYNC` on macOS), closed (Windows cannot rename an open file), `std::fs::rename` over the
    target. That is `rename(2)` on macOS and Linux, and a replacing rename on Windows (`FileRenameInfoEx` with POSIX
    semantics, or `MoveFileExW(MOVEFILE_REPLACE_EXISTING)`). On Unix the folder is then flushed. On failure the
    temporary is removed. Details kept from the old behavior or from the person's choices:
    - a target marked read-only is refused (`PermissionDenied`), since a rename would go around it;
    - a target that is a symbolic link is written at the file it points to, as `std::fs::write` did;
    - on Unix the new file is created with the old one's permission bits (the umask still applies).
12. **One process lock** (`TRAVA`) around every read-modify-write of both files and around the fence read (which may
    migrate). Lock order cannot invert: no function takes it twice, and `setBinding` checks the fence (lock taken and
    released) before writing (lock taken again). A poisoned lock is taken anyway, as in `contas_claude.rs`.
13. **A retry never duplicates.** A folder is «already listed» when an entry equals it as written or resolves to the
    same real path; the seed is deduplicated too (two projects bound to one folder used to seed it twice). A binding
    equal to what is on disk is not rewritten.
14. **Messages:** Portuguese sentences (product text, like the bridge's other errors), each saying what was left as it
    was and what to do; no path, no OS error text. Codes are stable snake_case. The key follows each arm's existing
    convention: `erro` for the panel and bindings, `error` for the dialog and `spawn`.
15. **`setBinding` without a project is refused** (`projeto_invalido`): «success only when the operation completed».
16. **`ultimas-pastas.json` left as it was.** It only positions the dialogs and authorizes nothing; a damaged one
    already falls back to the default folder.

## Compatibility with existing installations

- **File formats unchanged:** the list is still a JSON array of path strings, the bindings a JSON object of strings.
  Any earlier version reads what 1.46.16 writes. A UTF-8 byte order mark (from a Windows editor) is now tolerated on
  read.
- **Installations that already migrated** (the usual case: earlier versions wrote the list, even `[]`, at their first
  fence check) keep their list as it is. The first fence check writes the marker, and nothing else changes.
- **Installations from before the fence** (a bindings file and no list) still migrate once, as ADR-031 decided.
- **Fresh installations** write nothing until the first pick.
- **Existing valid bindings** are read and answered exactly as before; the bindings file is rewritten only by a
  `setBinding` that changes something.
- **Downgrade:** an older version reads the list and bindings normally and ignores the marker and any `.unreadable-*`
  copy. If the list is then deleted under the older version, its migration runs as it always did.
- **Page contract:** success replies are unchanged (`{path}`, `{ok: true}`, `{path: …}`); `canceled: true` is added to
  the cancel. Failures are new `ok: false` replies. The current Web reads the `pasta_nao_autorizada` refusals as
  before; it swallows a `pickFolder` rejection, which is the Web item below.

## Recovery strategy

| Failure | What is on disk afterwards | How the person gets out |
|---|---|---|
| Write fails (no permission, read-only file, full disk, file held open on Windows) | The previous file, unchanged; the temporary removed | Fix the cause, pick again; the folder is added once |
| Crash or power cut during a write | The previous file or the new one; maybe a stray `.<name>.<uuid>.tmp` | Nothing to do; the stray file is inert |
| List blank | Unchanged until a pick | «Autorizar esta pasta» / pick the folder: the list restarts with it |
| List malformed | Unchanged until a pick; then a `.unreadable-<s>` copy beside the new list | Same; the copy keeps the old entries for whoever wants them back by hand |
| List unreadable | Unchanged | Fix the permission of the app's configuration folder, then retry |
| Bindings malformed | Unchanged until a `setBinding`; then a copy beside the new map | Bind again |
| Migration write fails | Nothing written | Automatic: the seed works for that check and the next check retries |
| Marker write fails | List fine, no marker | Automatic: retried at the next check |

## Risks and pending items

- **Not compiled as a whole app here.** Only `persistencia.rs` and `cerca.rs` were compiled, in an isolated crate with
  a stub window, under `cargo clippy --all-targets -D warnings` for `x86_64-unknown-linux-gnu`, `aarch64-apple-darwin`,
  `x86_64-pc-windows-gnu` and `x86_64-pc-windows-msvc`. The edits in `code_bridge.rs`, `dialogos.rs`, `sessao.rs` and
  `shim.rs` were reviewed by reading. CI's Clippy and `cargo test` on the three systems are their first full compile.
- **shvia-web, recorded separately (not done here):**
  1. `code-mode.js` `pickFolder()` catches every rejection as a cancel, so a failed authorization still shows nothing
     on screen. It should show the reply's sentence (`error`) and keep the cancel quiet (`canceled: true` or
     `path: null`).
  2. The Code panel and the spawn path could map the new codes (`autorizacoes_*`, `vinculos_*`, `pasta_inacessivel`)
     to translated messages instead of showing the Desktop's Portuguese sentence, and show `motivo` beside
     «Autorizar esta pasta».
  3. The Web does not call `getBinding`/`setBinding` today; if it starts, it must treat `ok: false` as «unknown», not
     «no folder».
- **Windows sharing violations.** A program holding the file open without `FILE_SHARE_DELETE` (some antivirus or
  sync tools) makes the rename fail. That is reported (`*_nao_gravadas`) and a retry works; nothing is lost.
- **Stray temporaries after a crash** are not cleaned up. They are hidden, hold folder paths only, and nothing reads
  them.
- **Bindings unreadable at the moment of a first pick on a legacy install:** no seed, and the pick closes the
  migration. The legacy folders then need «Autorizar esta pasta» once each. This is the conservative side of
  requirement 3.
- **Paths that are not valid UTF-8** are still stored with `to_string_lossy`, as before.
- **The fence now takes the process lock** on each check. It is held for a file read (and, once, the marker write);
  the dialog callback and `fora_da_ui` threads wait at most that long.
- `contas_claude.rs` still says, in a doc comment, that its seed has «the same shape as `pastas_autorizadas`». That
  sentence is about the seeding idea and was left alone (outside this scope).
- **Ownership across accounts** (whose grant is it when the signed-in account changes) is F02's, untouched.
- **No test was written.** The batch below says which behaviors deserve one (persistence, migration, concurrency:
  things that break without anyone seeing).

## Script for the test batch

**Never use the owner's real configuration.** The real files live in the app's configuration folder: Linux
`$XDG_CONFIG_HOME/cloud.blue3.shvia/` (usually `~/.config/…`), macOS `~/Library/Application Support/cloud.blue3.shvia/`,
Windows `%APPDATA%\cloud.blue3.shvia\`. Two ways to run the scenarios:

- **Rust, no app (most scenarios):** `#[cfg(test)]` tests in `cerca/persistencia.rs` that build
  `Locais::em(<temporary folder>)` and call `lista`, `autorizar`, `vinculo`, `vincular`, `gravar_atomico` directly.
  These are the tests worth keeping: they cover what breaks without anyone seeing.
- **The app:** Linux with `XDG_CONFIG_HOME=$(mktemp -d)` for a throwaway configuration; macOS and Windows under a
  disposable OS user account. Never by editing or moving the owner's files.

| # | Scenario | Setup | Steps | Expected |
|---|---|---|---|---|
| 1 | First install, no previous files | Empty config folder | Rust: `lista`. App: open Code mode, then pick a folder | `lista` = `[]` and **no file written**. After the pick: `pastas-autorizadas.json` = `[<real path>]` and `pastas-autorizadas.migrada` exists; the page gets `{path}` |
| 2 | Valid legacy installation | `modo-code-bindings.json` = `{"p1": "<dir A>", "p2": "<dir A>", "p3": "<missing dir>", "p4": ""}`, no list, no marker | `lista` | `[<dir A>]` once (deduplicated, missing and empty dropped); the list and marker written. Delete the list, `lista` again: `[]` (the marker closes the migration) |
| 2b | Legacy, migration write refused | As 2, folder read-only (Unix `chmod 555`) | `lista` | Answers `[<dir A>]`, writes nothing, logs one line; after `chmod 755`, the next `lista` writes list + marker |
| 2c | Pre-1.46.16 install with a valid list | Valid list, valid bindings, no marker | `lista`; then delete the list; `lista` | First call writes the marker. After deletion: `[]`, nothing re-seeded |
| 3 | Corrupt authorizations file | List = `[ "/a", ` (truncated JSON); valid bindings with another folder | Rust: `lista`, then `autorizar(B)`. App: start an agent in a bound project | `lista` → `Corrompido`; fence reply `codigo: pasta_nao_autorizada`, `motivo: autorizacoes_corrompidas`, no path in it; **bindings not seeded**. `autorizar(B)` → `pastas-autorizadas.json.unreadable-<s>` holds the exact old bytes, list = `[B]`. App: «Autorizar esta pasta» → pick → the turn runs |
| 3b | Blank authorizations file | List = `""` or `"  \n"` | Same | `motivo: autorizacoes_vazias`; pick → list = `[B]`, no `.unreadable` copy |
| 3c | List is valid JSON of the wrong shape | List = `{"a":1}` | `lista` | `Corrompido` (not migrated) |
| 4 | Corrupt bindings file | Bindings = `{"p1": ` ; no list | `lista`; `vinculo("p1")`; `vincular("p2", "")` | `lista` = `[]` (no migration from a corrupt file); `vinculo` → `vinculos_corrompidos`; `vincular` keeps `modo-code-bindings.json.unreadable-<s>` and writes `{"p2": ""}` |
| 5 | Folder without write permission | Valid list `[A]`; Unix `chmod 555` on the config folder (Windows: deny Write on the folder for the test user) | `autorizar(B)`; App: pick B | `GravacaoSemPermissao` → `codigo: autorizacoes_sem_permissao_de_gravacao`; list still `[A]` byte for byte; no temporary left; the page is **not** told B was authorized |
| 5b | List not readable | `chmod 000` on the list | `lista`, `autorizar(B)` | `autorizacoes_sem_permissao`; nothing written; `chmod 644` → both work |
| 6 | Write failure with a valid previous file | Valid list `[A]`; make the write fail: list file read-only (`chmod 444` / Windows read-only attribute), or a full small filesystem (Linux: loop-mounted tiny ext4 or tmpfs `size=`) | `autorizar(B)` | `ok: false`; list content and permissions unchanged; no `.tmp` left |
| 7 | Interruption during persistence | Valid list `[A]` | Kill the process between `sync_all` and `rename` (debugger breakpoint in `gravar_atomico`, or a test hook) and again before `sync_all` | The list is `[A]` or `[A, B]`, always valid JSON; at most one `.pastas-autorizadas.json.<uuid>.tmp`; next start reads normally |
| 8 | Two windows authorizing at the same time | Valid list `[A]` | Rust: 8–16 threads each `autorizar(<own folder>)`. App: two windows, pick B and C as close together as possible | The final list has A and every new folder, each once |
| 9 | New attempt after fixing the permission | Scenario 5, then `chmod 755` | Pick B again | `Ok`; list `[A, B]`, B once |
| 10 | Dialog cancel | Any state, including a corrupt list | Open the picker and cancel | `{path: null, canceled: true}`, `ok: true`; no file changed (compare mtimes/bytes); a corrupt list stays corrupt and gets no copy |
| 11 | Restart preserving authorizations | Pick A and B; bind a project via `setBinding` | Quit, reopen, use both | Fence passes for A and B; `getBinding` returns the path; files unchanged by the restart (except the marker on a first post-upgrade start) |
| 12 | Access outside the authorized folder | List `[A]` | `readFile(A, "../x")`, `listTree(<sibling A2>)`, `gitDiff(A/sub, ":(top)x")`, `spawn` in `/` and in a symlink inside A pointing out of it | All refused `pasta_nao_autorizada`; with a corrupt list every one gets the same refusal whether the path exists or not; `tests_cerca` still green |
| 13 | Accents, spaces and symbolic links | Folders `Projeto Ação/`, `my proj/`, and a link `L → Projeto Ação` | Pick each; pick `L`; then pick `Projeto Ação` directly; macOS also with an NFD-named folder | Stored as the real path; picking through `L` and directly yields **one** entry; the fence passes for paths given either way; a list file that is itself a symlink is written through and stays a link |
| 14 | macOS, Linux, Windows | Scenarios 1, 3, 5, 7, 8, 10 and 13 on each system | — | Same results. Windows specifics: rename over an existing list works; with the list open in another program without delete sharing the write fails cleanly (`autorizacoes_nao_gravadas`) and succeeds after closing it; the read-only attribute refuses |
| 15 | Downgrade (compatibility) | After 1–3 on 1.46.16, install 1.46.14 | Open Code mode | The older version reads the list and bindings; ignores the marker and `.unreadable-*` |
| 16 | `setBinding` contract | — | `setBinding("", A)`, `setBinding("p", <outside>)`, `setBinding("p", A)` twice | `projeto_invalido`; `pasta_nao_autorizada`; `ok` and a single write (mtime unchanged on the second) |

## Branch and PR

- Branch `fix/folder-grant-persistence`, cut from `origin/master` and rebased onto `97f7722` (1.46.14) before the
  first push. No force-push.
- Draft PR: [#289](https://github.com/samirhvbr/shvia-desktop/pull/289), opened 07/12/2026, not landed. The
  implementation commit is `7a0a5ab`; this note's PR number was added in the commit after it.
- Related: shvia-web F07/D22 (plan and review above), Desktop ADR-031, PR #256 (1.45.1, «Autorizar esta pasta»), #288
  (1.46.15, unrelated, holds the version below this one).

## Response given (summary of the chat answer)

Implementation done and statically reviewed, draft PR opened, no test written or run, no app build, no install, no
real authorization file touched, no land/merge/deploy/publish/release, no artifact edited, CI not awaited.
**Functional validation pending**: the script above is the batch's. F07's overall acceptance stays open. The shvia-web
item (show the `pickFolder` failure instead of treating it as a cancel) is recorded above, not done.

## Suggested text for the panel card (in Portuguese, the panel's language)

> **F07/D22 — Persistência das pastas autorizadas (Desktop 1.46.16, PR em rascunho).** O `pickFolder` só responde
> sucesso depois que a pasta está gravada; falha de leitura ou gravação volta com `codigo` e frase, sem caminho. Lista
> em branco, corrompida ou ilegível não reativa mais os vínculos antigos: a migração legada só roda com lista ausente,
> vínculos válidos e sem a marca `pastas-autorizadas.migrada`. Gravação atômica (temporário + flush + rename) nos três
> sistemas, trava única entre janelas, arquivo corrompido guardado como `.unreadable-<segundos>` antes de recomeçar.
> **Validação funcional pendente** (16 cenários no `.continue/20261207-f07-folder-grant-persistence.md`). Pendência
> separada no Web: o `pickFolder` do `code-mode.js` trata qualquer erro como cancelamento. Aceite geral da F07 segue
> aberto.
