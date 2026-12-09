# J5: each native dialog remembers its own last folder, even with two windows at once

**Status: open.** The change is in a draft pull request (version 1.46.25). The functional acceptance stays open until
the test batch runs the script below. This file leaves the queue in the commit that records that run, not before.

## Request (09/12/2026, from the owner, translated from Portuguese)

> In shvia-desktop, fix the persistence of the native dialogs' last folder. I want to be able to attach a file in window
> A and save a file in window B almost at the same time. On the next opening, each dialog must remember the folder I
> chose for that purpose.
>
> Start from the updated origin/master. The base checked was `1d09dff9`, version 1.46.24. Read `AGENTS.md`,
> `.continue/20261205-j5-prazo-selecao-arquivos.md` and `src-tauri/src/code_bridge/dialogos.rs`. Check PRs and
> worktrees before creating the branch.
>
> In `grava_ultima_pasta()`, protect the whole operation of reading, changing one key and writing the map between the
> windows of the same process. Replace the file atomically. Consider reusing `gravar_atomico()`, in
> `code_bridge/cerca/persistencia.rs`. Keep the current format and keep the other keys, including unknown ones. A
> missing file may start a map. If the existing file is unreadable, invalid or cannot be replaced, keep the previous
> content. The preference is local, and writing it is secondary to the dialog's result.
>
> Keep the three moments of writing that are already part of the experience:
> - `arquivos` remembers the folder of the first named file after the success reply is dispatched. Cancel and expiry
>   keep the previous choice.
> - `salvar` remembers the destination folder after the file write ends successfully.
> - `pasta` remembers the parent directory of the chosen folder, even if the later authorization fails. This preference
>   only positions the picker. The authorization keeps its own flow.
>
> On reopening, a removed or unmounted folder must lead to the system's default directory. Restrict the change to the
> persistence of this preference in the Desktop.
>
> Leave writing and running the tests for the batch. This round, statically review the three callers and the diff,
> including `git diff --check`. Keep builds, simulators and opening the app for the batch. Record the script with:
> - two windows updating different keys;
> - two updates of the same key;
> - an unknown key already present;
> - the first write;
> - invalid JSON;
> - a write failure;
> - a cancel;
> - an expiry;
> - an unmounted folder.
>
> For each case, state the dialog's result and the folder expected at the next opening.
>
> Save the request and the full response in `.continue/20261209-j5-last-dialog-folder.md` and link the record in the
> `.continue` index. Include the cause found, the files changed, the static checks, the pending scenarios, the branch,
> the SHA and the PR link. Use US English in the repository and answer in Portuguese in the chat.
>
> Follow the Desktop's version and CHANGELOG convention. Publish a single draft PR, with no land, merge, release or
> deploy. Keep the functional acceptance pending for the batch.

## Response

### Starting point

- **Master:** `origin/master` at `1d09dff` (1.46.24), as given.
- **Open PRs:** only #286 (a Dependabot cargo bump). None touches the dialogs.
- **Worktrees:** none about the dialogs or this preference. This work is in
  `~/x/_wt/SHVIA-DESKTOP/20261209-j5-last-dialog-folder`, on branch `fix/j5-last-dialog-folder`, from `1d09dff`.

### Cause

`grava_ultima_pasta(window, chave, dir)` in `src-tauri/src/code_bridge/dialogos.rs`, until 1.46.24:

```rust
let mut map = ultimas_pastas_path(window)
    .and_then(|p| std::fs::read_to_string(p).ok())
    .and_then(|s| serde_json::from_str(&s).ok())
    .unwrap_or_default();
map.insert(chave.to_string(), serde_json::json!(dir.to_string_lossy()));
if let (Some(p), Ok(s)) = (ultimas_pastas_path(window), serde_json::to_string_pretty(&map)) {
    let _ = std::fs::write(p, s);
}
```

1. **No lock around read, change, write.** Each window of the process opens its own dialogs, and their callbacks can
   finish together. Window A's attachment (`arquivos`) and window B's save (`salvar`) both read the same map, each
   added its key, and the second `std::fs::write` replaced the first. The first purpose lost its new folder, so its
   next dialog opened at the previous one.
2. **An unreadable or invalid file became an empty map.** `.ok()` and `unwrap_or_default()` turned "could not read" or
   "could not parse" into `{}`, and the write replaced the file with one key, losing every other key, unknown ones
   included.
3. **The write was not atomic.** `std::fs::write` truncates before writing. A crash or a full disk in between left a
   blank or half-written file. That file then hit case 2 on the next write, or made every read fall back to the
   default.

`ultima_pasta` (the read) had no defect of its own. It used a different reader (`read_to_string`, no BOM handling),
and that is aligned now.

### Change (1.46.25)

**`src-tauri/src/code_bridge/dialogos.rs`:**

- **`grava_ultima_pasta(window, chave, dir)`.** It keeps its signature, so the four callers are unchanged.
  - It keeps the early return for a `dir` that is not a folder.
  - It resolves the file and calls `gravar_no_mapa`.
  - A failure prints one line to stderr, with the key and the reason, never a path, and returns. The dialog's answer
    was already decided by the caller and is never touched.
- **`gravar_no_mapa(arquivo, chave, dir)`,** new and window-free, so the batch can drive it in a temporary folder:
  - takes `ULTIMAS_PASTAS`, a new process-wide `Mutex<()>`. A poisoned lock is still taken;
  - reads with the fence's `ler::<MapaDePastas>`:
    - `Valida(m)` → `m`;
    - `Ausente` or `Vazio` → a new map;
    - `Invalida` → stop, file left as it is;
    - `SemPermissao` or `Falhou` → stop, file left as it is;
  - inserts the one key;
  - replaces the file with the fence's `gravar_atomico`.
- **`MapaDePastas`** = `serde_json::Map<String, serde_json::Value>`: a generic object, so unknown keys and values of
  any shape survive the round trip.
- **`ultima_pasta(window, chave)`** reads with the same `ler`. Anything but a valid map gives `None`, which is the
  system's default. The `is_dir()` check of the remembered folder is unchanged.

**`src-tauri/src/code_bridge/cerca.rs`:** `mod persistencia` → `pub(super) mod persistencia`. This only makes `ler`,
`Leitura` and `gravar_atomico` (already `pub(crate)`) reachable from `dialogos.rs`. No fence behavior changes.

**`docs/decisoes.md`:** ADR-027 gets "Two windows, one file (1.46.25, J5)".

**`CHANGELOG.md`, `version.md` and the six version carriers:** 1.46.25, a Z bump (a fix, no new capability), synced
by `scripts/sync-version.mjs`.

### Technical decisions

1. **The fence's writer is reused, not copied.** `gravar_atomico` already does what was asked:
   - a new file beside the target, created exclusively;
   - written and `sync_all`ed;
   - closed, then renamed over the target;
   - the folder flushed on Unix;
   - the temporary removed on any failure, with the target untouched;
   - a read-only target refused, and a symlink followed.

   `ler` already tells missing, blank, valid, invalid, permission denied and other errors apart. A second copy is how
   one of them drifts.
2. **Its own lock, not the fence's `TRAVA`.**
   - `pick_folder` writes the preference and then authorizes. Separate locks mean neither waits on the other.
   - They are never nested: the preference lock is released before `autorizar_pasta` takes the fence's.
   - A slow preference write cannot hold up an authorization.
3. **The lock covers read, change and write. The dialog itself is never inside it.** It is taken in the callback,
   after the person has chosen, and held for a few milliseconds of disk I/O. Reads (`ultima_pasta`) take no lock:
   with an atomic rename a reader sees the old map or the new one.
4. **Blank is treated like missing, malformed is left alone.**
   - A blank file holds nothing to preserve. It is what an earlier version's interrupted `std::fs::write` left, so it
     starts a map, as the fence does with a blank list.
   - A malformed, non-object or unreadable file may hold keys this version cannot see, so it is kept as it is, as
     asked. The cost: while it stays malformed, the preference is not saved, and the dialogs open at the system's
     default or at what the file still names.
   - Unlike the fence's list, it is not copied aside and replaced. That is the owner's choice for a convenience file.
5. **The write stays secondary.**
   - `grava_ultima_pasta` returns nothing.
   - In `pick_files_titulo` it runs after `enviar_resposta`.
   - In `save_file` it runs after the file was written and before the reply. That order is unchanged, and the reply
     does not depend on it.
   - The stderr line is the only trace of a failure.
6. **The moments are not moved.** The request asks to keep them, and each caller already writes at the right one (see
   the static review). Only the persistence function changed.

### Static review of the callers

| Caller | Key | When it writes | Cancel / failure | Verdict |
|---|---|---|---|---|
| `pick_files_titulo` (`files.pick` and the chat's `pickFiles`) | `arquivos` | after `enviar_resposta(&win, js)`, with the first named file's parent (`pasta` from `preparar_selecao`) | cancel → `{files: [], canceled: true}` and no write; `Expirou` (before, during or after reading) and the post-serialization expiry → `falha_de_prazo` and no write | unchanged, correct |
| `save_file` (`saveFile`) | `salvar` | after `std::fs::write(&p, &bytes)` succeeds, before the `saved: true` reply | cancel → `{saved: false}`, no write; write error → `{error}`, no write | unchanged, correct |
| `pick_folder` (`pickFolder`) | `pasta` | the chosen folder's parent, before `autorizar_pasta` | cancel → `{path: null, canceled: true}`, no write; authorization failure → the parent was already remembered, as asked | unchanged, correct; separate lock, not nested with the fence's |
| `pentest/report_pdf.rs` (the report PDF) | `salvar` | after `std::fs::write(&path, &pdf)` succeeds | cancel → `{saved: false}`, no write | not among the three named; same function and signature, so it gains the same protection |

`ultima_pasta` is read by the four dialogs before opening (`pick_folder` prefers the page's `inicio` when it is a
folder). A remembered folder that is no longer a folder gives `None`, and the dialog opens at the system's default.

### Static checks

- `git diff --check`: clean.
- `rustfmt --edition 2021 --emit stdout src-tauri/src/code_bridge/dialogos.rs`: parses (exit 0). This was a parse
  check only, not applied; the file's older code is not in rustfmt's default style.
- **The new code is within 100 columns.** The longer lines in the file are older.
- **The source guard** in `aparelho.rs` that `include_str!`s `dialogos.rs` looks for the picker's deadline line, which
  is unchanged.
- **Read, not compiled:**
  - `use super::cerca::persistencia::{gravar_atomico, ler, Leitura}` resolves: `cerca` is a private child of
    `code_bridge`, visible to its sibling `dialogos`, and `persistencia` is now `pub(super)`;
  - the explicit import shadows any glob name;
  - the match on `Leitura` is exhaustive.
- **Rulers:**
  - `node scripts/sync-version.mjs --verificar`: the 6 carriers and `version.md` agree on 1.46.25;
  - `npm run prova:doc`, `prova:guarda` and `prova:tauri-par` pass.
- **Not run:** `cargo check`, `cargo test`, clippy, any build, simulator or the app. They are kept for the batch, as
  asked.

### Pending script for the test batch

**Unit level.** Inside `#[cfg(test)] mod tests` in `dialogos.rs`, drive `gravar_no_mapa` directly in a temporary
folder. It is window-free. Read back with `ler::<MapaDePastas>`, or with `ultima_pasta`'s logic on the same path. Use
real temporary folders as the remembered `dir`s, since `grava_ultima_pasta` skips anything that is not a folder.

**App level.** Two windows of the installed build, with a fresh `ultimas-pastas.json` in the app's config folder:
- Linux: `~/.config/<identifier>/`;
- macOS: `~/Library/Application Support/<identifier>/`;
- Windows: `%APPDATA%\<identifier>\`.

| # | Case | How | Dialog's result | Folder at the next opening |
|---|---|---|---|---|
| 1 | Two windows, different keys | Unit: two threads behind a `Barrier`, one writing `arquivos` = `dirA`, the other `salvar` = `dirB`, repeated (e.g. 1,000 rounds with fresh folders). App: attach in window A from `dirA` and save in window B to `dirB`, confirming both dialogs at nearly the same moment | A: the attachment is sent (`files`). B: `saved: true` with its path | attach: `dirA`; save: `dirB`. The file holds both keys every round, and is valid JSON after each write |
| 2 | Two updates of the same key | Unit: two threads writing `salvar` = `dirX` and `dirY` behind a `Barrier`. App: save in A to `dirX` and in B to `dirY` | both `saved: true` | save: whichever write took the lock last (`dirX` or `dirY`), never a mix and never empty. The other keys are untouched |
| 3 | An unknown key already present | Start with `{"arquivos": "/a", "futuro": {"x": 1}, "outra": "texto"}` (the folders existing), then write `pasta` = `dirP` | as usual (a folder authorized, or its error) | pick folder: `dirP`. `arquivos` is still `/a`, and `futuro` and `outra` are still there with the same values |
| 4 | First write | No `ultimas-pastas.json` (and, in the app, a fresh config folder). Attach from `dirA` | the attachment is sent | attach: `dirA`. The file now exists with that one key. The other dialogs open at the system's default |
| 5 | Invalid JSON | The file holds `{"arquivos": "/a",` (cut), or `[1,2]` (not an object). Save to `dirS` | `saved: true`: the save itself is unaffected | save: the system's default, since the file is not a valid map. The file is byte-identical afterwards, and stderr has one line "last-folder preference 'salvar' not saved: not a JSON object; left as it is". A blank file instead (`""`, `"  \n"`) starts a map: save → `dirS` |
| 6 | Write failure | The file is read-only (`chmod 0444`, or Windows read-only), or the config folder refuses new files. Attach from `dirA` | the attachment is sent: the failure is not the dialog's | attach: the folder the file already named (or the default when it named none). The file is unchanged, no `.ultimas-pastas.json.<uuid>.tmp` is left behind, and stderr has one line "could not be replaced" |
| 7 | Cancel | With `arquivos` = `dirOld`, open the attachment picker and cancel. Repeat for save and pick folder | `files.pick`/`pickFiles`: `{files: [], canceled: true}`. `saveFile`: `{saved: false}`. `pickFolder`: `{path: null, canceled: true}` | each dialog: its previous folder (`dirOld`); the file's modification time is unchanged |
| 8 | Expiry | An agent's `files.pick` with a small `restante`, and the selection confirmed late or prepared past the deadline (the J5 deadline script) | `{erro: …, codigo: "expirou"}`, nothing of the selection | attach: the previous folder. Nothing is written for an expired selection, at any of the three expiry points |
| 9 | Unmounted folder | Remember `salvar` = a folder on a USB stick or network share, then unmount it (or rename the folder) | — | save: the system's default, not an empty view. `ultima_pasta` returns `None` because `is_dir()` is false. The key stays in the file, and a later save to an existing folder overwrites it |

**Also check:**
- **The pick-folder moment.** Pick a folder whose authorization fails (e.g. a list that cannot be written, per
  F07/D22). The reply is the authorization error, and the next pick-folder opens at the parent of the folder chosen.
  The authorization did not happen.
- **The pentest report.** Saving the PDF to `dirR` makes the next save open at `dirR`, and so does `saveFile`: they
  share `salvar`, as before.
- **A UTF-8 BOM** before an otherwise valid file is read (the dialog opens at the remembered folder), and the next
  write keeps the other keys.

## Branch and PR

- **Branch:** `fix/j5-last-dialog-folder`, in worktree `~/x/_wt/SHVIA-DESKTOP/20261209-j5-last-dialog-folder`, from
  `origin/master` `1d09dff` (1.46.24).
- **Commits:**
  - `1fc4569`: "1.46.25 - The native dialogs remember each purpose's last folder…" (code, ADR-027, CHANGELOG,
    version);
  - `8e033db`: this record and its index line;
  - the commit after it: the PR link.
- **PR:** https://github.com/samirhvbr/shvia-desktop/pull/298, a draft with no land, merge, release or deploy.
- The functional acceptance stays open until the batch runs the script above.
