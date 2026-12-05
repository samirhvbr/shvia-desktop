# N13: which anna would a new package take, and would it pass? (source check)

**Request (05/12/2026):** a read-only query that answers, before a build: «In this terminal, which Anna would be chosen
as the source of a new package, and does its version meet the publishing rules?». Queue item N13 of the «Fila aberta do
ShvIA-Desktop» panel.

## What was implemented (1.46.8)

`scripts/stage-anna.mjs --source-check`, also `npm run anna:check`.

- **Same lookup as the staging.** It is the existing `acharAnna()`: an explicit path (`--from`, which
  `./build-local.sh --anna` passes), then `SHVIA_ANNA_BIN`, then the first `anna` on PATH. The only change in the
  staging code is that this lookup now runs before the target triple, which the query does not need.
- **What it prints:**
  - how the anna was chosen;
  - its path and the version it reports;
  - the floor (`ANNA_MINIMO`, 0.16.5) and the result;
  - the latest `samirhvbr/shvia-code` Release, read the way a `--publish` reads it, and the result;
  - every other anna the terminal can see without choosing it: the rest of PATH in order, then `~/.local/bin`,
    `~/.cargo/bin`, `/usr/local/bin` and `/opt/homebrew/bin`, each marked as on or not on this PATH. The same file
    reached twice is listed once;
  - a `result:` line for a local build and for a `--publish`, and a note that this describes the source of a new
    package.
- **Errors and gaps are said, not passed:**
  - an explicit path (`--from` or `SHVIA_ANNA_BIN`) that does not exist, or that does not report a version, is an
    `ERROR` with exit `1`, as the staging treats it;
  - a Latest that cannot be read is said on the `latest:` line, and the publish verdict is «refuse», as `--publish`
    would decide;
  - `SHVIA_ANNA_ANTIGO_OK=1` shows as «comparison WAIVED».
- **Exit codes:** `0` means a `--publish` would package it; `3` means a build or a publish would refuse it, or no anna
  was found.
- **Scope:** it needs no earlier bundle and no `rustc`, and it exits before anything is copied or removed. Staging,
  `--reuse-check` and publishing behave as before.
- **Docs:** `docs/build.md`, section *Before a build: which anna would a new package take?*, with one example on PATH and
  one with the binary named explicitly.

## How to use it

```sh
cd ~/x/SHVIA/shvia-desktop                      # the checkout the build will run from
node scripts/stage-anna.mjs --source-check      # what this terminal's PATH would give
node scripts/stage-anna.mjs --source-check --from ~/.local/bin/anna   # as ./build-local.sh --anna would
SHVIA_ANNA_BIN=~/.local/bin/anna node scripts/stage-anna.mjs --source-check
```

Run it in the same terminal, or the same kind of session, that will run `./build-local.sh`. The answer depends on
that shell's PATH. It describes the anna a NEW package would take. To know what an installer already carries, read
that package: `Contents/MacOS/anna` in the `.app`, or the `anna-*` file in an extracted AppImage or `.deb`.

## Observed by reading (samirb3, 2026-12-05, no script of this change was run)

- `/usr/bin/anna` reports `anna 0.11.15` (file dated 2026-10-12). `~/.local/bin/anna` reports `anna 0.16.8` (dated
  2026-12-01). `/bin/anna` is the same file as `/usr/bin/anna`.
- In this session's shell, PATH lists `~/.local/bin` before `/usr/bin` (twice, in fact). `which -a anna` gives
  `~/.local/bin/anna` first, so a build here would take 0.16.8.
- In a shell with only the system PATH (`env -i HOME=$HOME sh -c 'command -v anna'`), PATH is
  `/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`, and the answer is `/usr/bin/anna`, which is 0.11.15
  and below the floor. A non-interactive `ssh host cmd` can be that shell. A staging there would refuse it, and a
  `--publish` would too.
- The latest shvia-code Release is 0.16.8 (published 2026-12-01). shvia-code #32 (0.16.9) and #33 (0.17.0) are open.

## Waiting for the test batch

Nothing here was tested, simulated or built, and no machine was changed: no reinstall, no PATH edit. The batch should
run these cases and confirm the output and exit code of each:

1. **Old PATH, newer copy available:** PATH with `/usr/bin` only.
   - Expected: chosen by PATH, `/usr/bin/anna`, 0.11.15, BELOW the floor.
   - Expected: `~/.local/bin/anna` 0.16.8 listed as «NOT on this PATH».
   - Expected: exit `3`.
2. **Explicit path wins:** `--from ~/.local/bin/anna`, or `SHVIA_ANNA_BIN`, with the old one first on PATH.
   - Expected: chosen by the explicit path, 0.16.8.
   - Expected: `/usr/bin/anna` listed as not chosen.
   - Expected: `--from` wins over `SHVIA_ANNA_BIN`.
3. **Missing binary:**
   - `--from /nonexistent/anna`: `ERROR`, exit `1`.
   - No anna anywhere: «chosen: none», exit `3`.
   - A file that does not answer `--version`, named explicitly: `ERROR`, exit `1`.
4. **Latest unavailable:** no network, or the API refusing.
   - Expected: the `latest:` line says it could not be read, and the publish verdict is «refuse».
   - With `SHVIA_ANNA_ANTIGO_OK=1`: «comparison WAIVED», and the publish verdict follows the floor only.
5. **No side effects:** `src-tauri/binaries/` unchanged after any run, with and without an earlier bundle, and on a
   machine without `rustc`.
6. **Nothing else moved:** the staging, `--reuse-check` and `./build-local.sh --publish` paths behave as on 1.46.4.
