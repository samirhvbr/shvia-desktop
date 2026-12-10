# P1: build-local.ps1 takes the checkout lock before it changes the checkout (09/12/2026, 1.46.31)

**Status: open.** The change is in draft PR [#304](https://github.com/samirhvbr/shvia-desktop/pull/304) (version 1.46.31). Its validation stays open until the test
batch runs the script below. This file leaves the queue in the commit that records that run, not before. The P1 record
(`20261207-p1-publish-impact-preview.md`) keeps its history. Its two "Outside the lock: `build-local.ps1` … does not
take it" notes (ninth and tenth rounds) describe the state this delivery changes.

## Request (from the owner, translated from Portuguese)

> In shvia-desktop on samirb3, resolve P1's pending item in `build-local.ps1`. Today the script can sync Git, install
> dependencies and clean the packages folder while another run uses the same checkout. The lock only comes in at the
> end, when PowerShell calls the `release.json` generator. (Links: the P1 record and the Windows script at
> `a3da95b1`.)
>
> Make PowerShell acquire the existing lock of `scripts/checkout-lock.mjs` before the first operation that changes the
> checkout. If another run already owns the lock, show the reason and stop before `git pull`, `npm ci` or the cleaning.
> When the manifest generator is called by the build itself, it must recognise the owner and go on under the same lock.
> Keep the manual use of the generator and the behavior of the Bash script. Make sure a run releases only its own lock,
> and that the build's original failure stays visible.
>
> Work in an independent worktree. Check master, the PRs, the worktrees and the next free patch version before starting
> and before the push. Publish a single draft PR, without labels. Keep the local notes of N5 and J5.
>
> Record the request, the response and the script in `.continue/20261209-p1-windows-checkout-lock.md`, with a link in
> the index. Leave for the batch the cases of:
> - two builds on the same checkout;
> - a concurrent manual generator;
> - the generator called by the build itself;
> - a failure during the build;
> - two independent checkouts.
>
> This round, do only a static review, a syntax analysis without running the script, and `git diff --check`.
>
> Use US English in the repository and on GitHub. Answer in Portuguese with the PR, branch, version, SHA and the
> record's path. No builds or tests, no opening the Desktop, no publishing installers, land, merge or deploy.

## Response

### Starting point

- **Master:** `origin/master` at `a3da95b` (1.46.30, the merge of #303). The next free patch is **1.46.31**: tag
  `1.46.31` does not exist.
- **Open PRs:** only #286 (Dependabot).
- **Earlier lock work:** #295 (1.46.22, `build-local.sh`'s whole-run lock) and #296 (1.46.23, the hand generation takes
  the lock, one implementation) are merged. Neither touched `build-local.ps1`.
- **Worktrees:**
  - `20261207-manifest-lock-mutex` (#296's) is old and untouched;
  - this work is in `~/x/_wt/SHVIA-DESKTOP/20261209-p1-windows-checkout-lock`, branch `fix/p1-windows-checkout-lock`,
    from `a3da95b`;
  - the J5 (`20261209-j5-blank-last-folder`) and N5 (`20261209-n5-old-runner-updated-incomplete`) worktrees keep their
    uncommitted local notes.

### The cause

- `build-local.sh` runs `node scripts/checkout-lock.mjs acquire` right after reading its options and holds the lock to
  its end (1.46.22; one implementation since 1.46.23).
- `build-local.ps1` at `a3da95b` never did. In order, it:
  1. checks the updater key, read only;
  2. runs `scripts/git-sync.mjs`, which can restore manifests and `git pull --ff-only`;
  3. runs `npm ci`;
  4. runs `npm run version:sync`;
  5. removes `src-tauri\target\release\bundle`;
  6. stages or removes anna (`src-tauri\binaries`);
  7. writes `build-local.tauri-config.json` and runs `tauri build`;
  8. signs;
  9. runs `node scripts/release-manifest.mjs`.

  Only step 9 took the lock: the generator, called with no `SHVIA_MANIFEST_RUN_ID`, takes it for its own length as any
  hand run does. Steps 2 to 8 ran unprotected. So a second Windows run, or a hand generation, on the same checkout
  could change Git, `node_modules`, the version carriers, the bundle and the sidecar under the first.

### Change (`build-local.ps1`, plus docs and version)

| Lines | What |
|---|---|
| 136–148 | The block comment: what was wrong, and the rules below. |
| 149–150 | `$script:LockRunId = 'build-local-ps1-<pid>-<12 hex>'` and `$script:LockHeld`. |
| 152–178 | **`Enter-CheckoutLock`**. |
| 180–190 | **`Exit-CheckoutLock`**. |
| 276–279 | `Enter-CheckoutLock`, then `try {`, right before `Step "[git] …"`. The body to the end of the script is left at its indentation, with a comment saying so. |
| 402–412 | The D9 call: `SHVIA_MANIFEST_RUN_ID` is saved, set to `$script:LockRunId`, `Invoke-Native "release-manifest"` runs, and the variable is restored in an inner `finally` (removed if it was unset). |
| 419–422 | `} finally { Exit-CheckoutLock }` at the end of the script. |

**`Enter-CheckoutLock`:**
- **Without `node`** it throws "node not found … Nothing was changed". `node` was already needed by every later step.
- **It runs** `node scripts/checkout-lock.mjs acquire --mode build --run-id <id> --pid $PID`, with
  `$ErrorActionPreference = Continue`, as `Invoke-Native` does, so the CLI's stderr refusal is shown, not turned into an
  error.
- **On any exit other than 0** (3 held, foreign or unsafe; 2 misuse):
  - it reads the lock's `owner`, and when its `pid` is this `$PID`, prints that the holder is this same PowerShell
    window and what to do;
  - then it throws "the checkout lock was not taken (exit N): nothing was synced, installed or removed".

**`Exit-CheckoutLock`:**
- **Only when this run took the lock,** it runs `node scripts/checkout-lock.mjs release --run-id <id> --pid $PID`.
- **`release` removes the lock only when its owner is this run id and this pid.** Otherwise it says so and leaves it.
- **It never throws:** an error is caught and printed as a warning.

**Other files:**
- `docs/build.md` (line 790): "Since 1.46.31 `build-local.ps1` takes the lock too".
- `CHANGELOG.md`: 1.46.31.
- `.continue/estado-atual.md`: its header now describes 1.46.31, with a summary of 1.46.6 to 1.46.31. At 1.46.5 it was
  26 patches behind, past `prova:doc`'s tolerance of 25, which CI runs.
- **Version:** 1.46.31 in the six carriers.

**Not changed:**
- `build-local.sh`;
- `scripts/checkout-lock.mjs`;
- `scripts/release-manifest.mjs`;
- the hand generation (`npm run release:manifest`).

### Technical decisions

1. **The existing lock, through its command line.** It is the same `acquire` and `release` `build-local.sh` uses, with
   the same rules and refusal text. Nothing new is written in PowerShell about who holds what.
2. **Taken before the git sync.** The steps before it only read (`tauri.conf.json`, the updater key files, environment
   variables), so the first change to the checkout is already under the lock. A refusal happens before `git pull`,
   `npm ci`, `version:sync` or any removal.
3. **The owner pid is the PowerShell process (`$PID`).**
   - **The generator recognises it.** `release-manifest.mjs`'s `heldByParent(SHVIA_MANIFEST_RUN_ID)` needs the owner's
     pid to be the generator's parent pid, and `node` started by the script has the script's PowerShell as parent.
   - **The run id is the lock's own** (`build-local-ps1-<pid>-<random>`). It is unique per run, even in the same window.
4. **`SHVIA_MANIFEST_RUN_ID` is set for the D9 call only, and restored.** `.\build-local.ps1` runs in the caller's
   session, so a variable left set would make a later hand generation in that window pose as this run: its receipt
   would carry the old run id.
5. **Released in `finally`, never thrown from.**
   - `finally` runs on success, on a terminating error (before or after the script's `trap`, which re-throws with
     `break`) and on Ctrl+C.
   - The release cannot replace the build's error, so the original failure, and the trap's "ERRO: build abortou", stay
     what is shown.
6. **No `--marker`.** `build-local.sh` passes `--marker build-local`, and `checkout-lock.mjs` then checks with `ps` that
   the owner pid still runs that program. Here the owner is the PowerShell session, whose command line need not name
   the script (an interactive window). Windows has no `ps`, and the check is skipped. But with Git's `usr\bin` on PATH,
   a `ps` that cannot see the marker would make a live run's lock look left behind, and another run would clear it.
   Without a marker, a live pid holds the lock.
7. **The body keeps its indentation.** About 140 lines inside the `try` stay as they were, so the diff shows only what
   changed. The comment at the `try` says where it ends.

### Remaining risks

- **A lock left in a still-open window.** Because the owner is the session's pid, a lock this window failed to release
  is held while the window stays open. That can only happen if `finally` did not run, for example when the PowerShell
  host itself is killed with the window still open. The refusal then names this window, and the fix is a new window or
  removing the lock by hand.
- **A `node` shim.** If `node` resolves to a launcher that starts the real `node.exe` as its own child (some version
  managers' shims), the generator's parent is the shim, not this PowerShell. `heldByParent` then fails, and the D9
  generation is refused by its own run's lock: the build stops at step 4/4 with the refusal. This is not measured. A
  plain Node install, or nvm-windows' symlinked `node.exe`, starts node directly.
- **A reused pid.** A session that ended and whose pid was reused by another process makes its leftover lock look held
  until that process ends, as `checkout-lock.mjs` already documents for any run.
- **Other hand tools** (`npm ci`, `tauri build`, `npm run pull`) still do not check the lock, as on the Bash side.
- **The real parse is CI's.** No `pwsh` on this machine, so `npm run prova:ps1` printed NOT MEASURED. The CI job runs
  it: the parse, definition order, the functions cut out and run, and the `--config` path.

### Static checks

- `git diff --check` against the base: clean.
- **A structural check of `build-local.ps1` that does not run it:** braces, parentheses and brackets balance outside
  strings, here-strings, comments and escapes. It is balanced on this branch, and on master's copy as a control. It is
  not PowerShell's parser.
- **Every function is defined before its first call at script level:**
  - `Enter-CheckoutLock` at 152, called at 278;
  - `Exit-CheckoutLock` at 181, called at 421;
  - `Invoke-Native`, `Step`, `Invoke-GitSync`, `Show-BuildSummary` and `Invoke-Signing` as before.

  That is `prova:ps1`'s second measurement, done here by reading.
- **No `$` in any `npx` line** (`prova:ps1`'s fourth rule): no `npx` line was added or changed.
- `npm run prova:ps1`: NOT MEASURED here (no `pwsh`). CI runs it.
- **Read-only rulers:** `prova:bump` (the six carriers agree on 1.46.31), `prova:doc` (passes after the
  `estado-atual.md` header update), `prova:guarda` and `prova:tauri-par` pass.
- **The privacy plugin** refuses any shell command that names `build-local.sh`. That file was not read or changed in
  this round, and the comparison with it rests on `docs/build.md` and `checkout-lock.mjs`.
- **Not run:** the script, any build, test, installer or Desktop.

### Script for the test batch

**Setup:**
- a Windows machine with Node, Rust and the VS Build Tools;
- one checkout `C:\x\shvia-desktop` and, for 5, a second one from `git worktree add`;
- runs in separate PowerShell windows.

**Ordering:**
- order the events by watching for the lock directory `src-tauri\target\.build-local.lock` and its `owner` file (pid,
  run id, mode), not by fixed waits;
- to hold a run at a known point, set `-SkipNpmCi` and pause it at `Step` (e.g. with a breakpoint, `Set-PSBreakpoint`
  on `Invoke-GitSync`), or let `tauri build` give the time.

**Every case also checks:**
- no `owner` left behind after a run ends;
- `SHVIA_MANIFEST_RUN_ID` unset in the window afterwards, if it was unset before.

1. **Two builds on the same checkout.**
   - **Window A** runs `.\build-local.ps1 -NoSign -SkipGitPull`. Once the lock exists with A's `$PID`, window B runs
     the same.
   - **B stops before its git sync.** Its output has `checkout-lock.mjs`'s "Another run is using this checkout: pid
     <A> …" and "the checkout lock was not taken (exit 3): nothing was synced, installed or removed".
   - **B touched nothing:** no `git-sync` line, no `npm ci`, and the bundle folder and `node_modules` timestamps
     unchanged.
   - **A finishes normally,** and the lock is gone afterwards.
   - **Variant: B is started from A's own window after A ended abnormally** (a stale lock with this window's pid, left
     by hand for the test). The extra line says the holder is this window.
2. **A concurrent manual generator.**
   - **Generator first.** With A holding the lock (in `tauri build`), `npm run release:manifest` in another window is
     refused with exit 1 and writes nothing: `release.json` and `src-tauri\target\release-manifest.receipt.json`
     unchanged.
   - **Reverse order.** Start `npm run release:manifest` on a slow bundle, so it holds the lock in mode
     `release-manifest`. A build started meanwhile stops before its git sync, with the generation named as the holder.
3. **The generator called by the build itself.**
   - A full run reaches step 4/4. `release-manifest.mjs` neither refuses nor takes a second lock: the lock's `owner`
     during that step is still the build's run id and pid.
   - It writes `release.json` and a receipt whose `run_id` is the build's (`build-local-ps1-…`).
   - After the run, the lock is gone and `SHVIA_MANIFEST_RUN_ID` is back to what it was.
   - **Control:** run the build from a window where `SHVIA_MANIFEST_RUN_ID` was set beforehand to `xyz`. Afterwards it
     is `xyz` again.
4. **A failure during the build.**
   - **Each failing step releases the lock and keeps its own error.** Make `tauri build` fail (e.g. a broken
     `src-tauri\tauri.conf.json` in a throwaway branch), then `npm ci` (a bad lockfile), then the generator (an empty
     bundle that makes it exit non-zero). In each:
     - the script ends with that step's own error ("tauri build falhou (exit N)", …) and the trap's "ERRO: build
       abortou";
     - no lock error masks it;
     - the lock is released.
   - **Ctrl+C during `tauri build`:** the lock is released.
   - **Closing the window mid-run:** the lock stays with a pid that is gone, and the next run clears it ("Cleared a
     checkout lock left by an interrupted run").
5. **Two independent checkouts.** Builds in `C:\x\shvia-desktop` and in a `git worktree` of it run at the same time.
   Each takes its own `src-tauri\target\.build-local.lock`, and neither is refused.

**Also, as regressions:**
- **`build-local.sh` on Linux or macOS** behaves as in 1.46.23 (its lock, refusal and D9 generation).
- **`npm run release:manifest` alone, with no build running,** takes and releases the lock.
- **`build-local.cmd`** (double-click) runs the same script, with the same lock.

## Follow-up (10/12/2026, 1.47.6): investigating a refusal at step 4/4

Documentation only. The five scenarios above and the "Remaining risks" are unchanged. The `node` shim risk stays a
hypothesis for the batch.

### Request (from the owner, translated from Portuguese)

> In shvia-desktop on samirb3, document in docs/build.md how to investigate a refusal by the checkout lock at step 4/4
> of the Windows build. The P1 record lists an open case when node starts the generator through an intermediate
> process. Check in build-local.ps1 and scripts/checkout-lock.mjs how the host, the run id and the parent's PID decide
> whether the generator recognises the lock. Explain what Get-Command node -All can identify and what process
> evidence would still be needed. #304's CI covers the normal run on Windows. Keep the intermediate case as a
> hypothesis for the batch and keep the lock in every instruction.
>
> Check master again and whether an equivalent delivery already exists. If the gap persists, open a single
> documentation PR as a draft and without labels, following the Desktop's convention. Save the request, the response
> and the script in US English in .continue/20261209-p1-windows-checkout-lock.md. Keep the five scenarios and #304's
> local note. Do only a review by reading and git diff --check. Scripts, builds, Windows tests and functional
> acceptance are out of this round. Answer in Portuguese with the PR, the SHA and the record's path.

### Checks before the work

- **Master:** `origin/master` `a3ed6f4` (1.47.4). The owner's link is at that SHA.
- **#304:** merged (1.46.31). Its local closing note is an uncommitted change to this file in
  `~/x/_wt/SHVIA-DESKTOP/20261209-p1-windows-checkout-lock`, and it was not touched.
  - This section sits before "Branch and PR", away from the lines that note changes: the top and the end.
- **No equivalent delivery:**
  - `docs/build.md` explained why the D9 generation recognises the lock, but not how to investigate a refusal;
  - no open PR or branch covers it;
  - the only open PR is #310, which holds 1.47.5.

### How recognition works (read in the code)

**The owner is written by the build.** `build-local.ps1:149` makes the run id
`build-local-ps1-<$PID>-<12 hex>`. Line 162 runs
`node scripts/checkout-lock.mjs acquire --mode build --run-id <id> --pid $PID`.
- `acquire` (`checkout-lock.mjs:121`) writes `pid` (the PowerShell `$PID`, given explicitly), `host`
  (`os.hostname()`), `run_id`, `mode` and no marker.
- An intermediate `node` launcher does not change it.

**The D9 call.** `build-local.ps1` sets `SHVIA_MANIFEST_RUN_ID` to that run id around line 406 and runs
`node scripts/release-manifest.mjs` at line 408.

**The generator's check.** `release-manifest.mjs:74–88` calls `heldByParent(RUN_ID)` (`checkout-lock.mjs:204`). It
is true only when all three of these hold:
- the owner's `run_id` equals the variable;
- the owner's `pid` equals the generator's `process.ppid`;
- the owner's `host` equals the generator's `hostname()`.

**Otherwise** the generator calls `acquire` for itself (mode `release-manifest`). It finds the build's lock: same
host, live pid, so `decide()` (line 106) returns `held`. It prints the refusal naming the build as the holder and exits
1. `Invoke-Native` turns that into "release-manifest falhou (exit 1)", and the script's `finally` releases the build's
lock.

**Which condition can fail:**
- **The run id** reaches the child through the environment.
- **The host** is the same machine for both `node` processes.
- **The parent pid** is the one that depends on how `node` is started. A launcher between PowerShell and `node.exe`
  becomes the parent.
- So a step 4/4 refusal naming this window's pid and run id fits the intermediate hypothesis, and one naming "another
  machine" points at the host.

**What CI covers.** `.github/workflows/windows-installer.yml:56–71` sets up Node with `actions/setup-node` and runs
`./build-local.ps1 -NoAnna -NoSign -SkipGitPull` in Windows PowerShell 5.1. That is the normal path, `node.exe`
started directly, and it passed on #304 (the local closing note lists the run).

### What was written (`docs/build.md:809–868`)

1. **What is covered and what is a hypothesis.**
2. **The symptom,** and how to tell it names this same build.
3. **The three conditions,** and what each part of the message points at.
4. **The suspected cause,** and why the build's own `acquire` is not affected.
5. **`Get-Command node -All`:**
   - it lists every `node` PowerShell can run, in resolution order (aliases and functions, then applications in
     `PATH` order);
   - its first line is what the script runs;
   - it tells an alias or function (profile wrapper), a `.cmd`/`.bat` (through `cmd.exe`: an intermediate by
     construction), a `.ps1` (runs in this PowerShell) and an `.exe` with its folder;
   - it **cannot** tell a launcher `.exe` from Node itself.
6. **The process evidence still needed,** collected without running the build or touching the lock:
   - `$PID` against `node -p "process.ppid"`, and `node -p "process.execPath"`;
   - the intermediate's `Win32_Process` row (`ProcessId`, `ParentProcessId`, `Name`, `ExecutablePath`,
     `CommandLine`);
   - the refusal's holder line.
7. **Keep the lock:**
   - no removal while a build runs;
   - no `SHVIA_MANIFEST_RUN_ID` by hand;
   - no `npm run release:manifest` to finish a refused build;
   - run from a window where `node`'s parent is `$PID`;
   - any change to what `heldByParent` accepts is its own measured change.

**Also changed:** `CHANGELOG.md` (1.47.6) and the version in `version.md` and the six carriers. This version is
1.47.6, because 1.47.5 is held by the draft #310.

**Not changed:** `build-local.ps1`, `scripts/checkout-lock.mjs`, `scripts/release-manifest.mjs` and the lock's rules.

### Checks (this round)

- **Read:** every quoted line above in `build-local.ps1`, `checkout-lock.mjs`, `release-manifest.mjs` and
  `windows-installer.yml`.
- **`git diff --check`:** clean.
- **The version was bumped by hand in the seven files.** The repository's commit hook reported
  "ok: 6 portador(es) + version.md concordam em 1.47.6".
- **Not run, as asked:** `build-local.ps1`, `checkout-lock.mjs`, any build, any Windows test, the probe commands in the
  guide.

### Batch steps for the intermediate hypothesis (H1–H4)

These do not replace scenarios 1–5. Run them in the Windows PowerShell window that would run the build, in the
checkout `C:\x\shvia-desktop`.

- **H1, resolution.** Record:
  - `Get-Command node -All | Format-Table CommandType, Name, Version, Source -AutoSize`;
  - for an alias or a function, `(Get-Command node).Definition`.
- **H2, parent.** Record:
  - `$PID`, `node -p "process.ppid"` and `node -p "process.execPath"`;
  - when the two pids differ, the intermediate's row:
    `Get-CimInstance Win32_Process -Filter "ProcessId=<ppid>" | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine`.
- **H3, a direct `node`.**
  - **When** H2 shows `ppid = $PID`: a full `.\build-local.ps1 -NoSign -SkipGitPull` reaches step 4/4 without a
    refusal, as scenario 3.
  - **Expected:** the lock's `owner` during that step is still the build's run id and pid.
- **H4, an intermediate.** Only on a machine where `node` resolves to a launcher (for example a Scoop or Volta shim,
  or a `node.cmd`).
  - **Do this:** run the same build and record the step 4/4 output.
  - **Expected if the hypothesis holds:**
    - checkout-lock's refusal names this window's `$PID` and a `build-local-ps1-<PID>-…` run id;
    - then "release-manifest falhou (exit 1)" and the trap's "ERRO: build abortou";
    - the lock is gone afterwards and `SHVIA_MANIFEST_RUN_ID` is restored.
  - **Then:** put the real `node.exe`'s folder (from H2's `execPath`) first in that window's `PATH`, confirm
    `node -p "process.ppid"` equals `$PID`, and run again: H3's result.
  - **If H4's run passes instead,** the hypothesis is wrong for that launcher, and the record says which launcher was
    tried.

**In every H case:**
- the lock is never removed by hand while a build runs;
- `SHVIA_MANIFEST_RUN_ID` is never set by hand.

### PR and SHA (this round)

- **Branch:** `docs/p1-step4-lock-refusal`, from `origin/master` `a3ed6f4` (1.47.4).
- **Commits:**
  - `adeb595`: "1.47.6 - docs/build.md says how to investigate a checkout lock refusal at step 4/4 of the Windows
    build" (guide, CHANGELOG, version);
  - the commit that adds this section;
  - the commit that adds the PR link.
- **PR:** [#311](https://github.com/samirhvbr/shvia-desktop/pull/311), draft, no labels, opened on 10/12/2026 at head
  `1d326fb`. The published head is in the chat answer.
- The functional acceptance stays pending, and so does the intermediate hypothesis.

## Branch and PR

- **Branch:** `fix/p1-windows-checkout-lock`, from `origin/master` `a3da95b` (1.46.30).
- **Commits:**
  - `32690ac`: "1.46.31 - build-local.ps1 takes the checkout lock before it changes the checkout…" (script, docs,
    `estado-atual.md`, CHANGELOG, version);
  - `00a2ab6`: the commit that adds this record and its index line;
  - the commit that adds the PR link.
- **PR:** [#304](https://github.com/samirhvbr/shvia-desktop/pull/304), draft, no labels, opened on 09/12/2026 at head
  `00a2ab6`.
- Validation stays pending until the batch runs the script above.
