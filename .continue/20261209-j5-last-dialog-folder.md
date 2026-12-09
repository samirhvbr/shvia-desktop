# J5: each native dialog remembers its own last folder, even with two windows at once

**Status: open.** Round 1 was merged as 1.46.25 (#298, merge `1bf3e33`). Round 2 (1.46.26) is in draft PR #299
(`fix/j5-blank-last-folder`; see "Round 2 → Publication"). The functional acceptance stays open
until the test batch runs the script below. This file leaves the queue in the commit that records that run, not before.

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
    - `Ausente` → a new map;
    - `Vazio` → stop, file left as it is (*corrected in round 2*: round 1 started a new map here);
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
4. **Missing starts a map; blank and malformed are left alone.** *Corrected in round 2.* Round 1 said, and coded:
   "Blank is treated like missing … a blank file holds nothing to preserve … so it starts a map, as the fence does
   with a blank list."
   - The owner's rule: an existing blank file is kept byte for byte, and the update stops before the atomic write. See
     "Round 2" below.
   - The fence's own contract for its list (`autorizar`, where a blank list starts empty) is separate and unchanged.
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

**Erratum to scenario 5 (round 2).** Its last sentence, "A blank file instead (`""`, `"  \n"`) starts a map: save →
`dirS`", no longer holds. An existing blank file is left byte for byte, and the next save opens at the system's
default. The variants, with the missing file and `{}` as positive controls, are under "Round 2 → Scenario 5,
detailed" below. Scenarios 1 to 4 and 6 to 9 are unchanged.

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

## Round 2 (09/12/2026): an existing blank file is left byte for byte

### Request (from the owner, translated from Portuguese)

> Continue PR #298 of shvia-desktop, branch `fix/j5-last-dialog-folder`. Do a second round limited to preserving
> `ultimas-pastas.json` when the file already exists and is empty or blank. The head checked is
> `65286a71f507e2ca7548efaa06237e7cfa726c70`, version 1.46.25.
>
> In `src-tauri/src/code_bridge/dialogos.rs`, adjust `gravar_no_mapa()`. Today `Leitura::Ausente` and `Leitura::Vazio`
> go into the same branch. Apply this rule:
> - **Missing:** create the map on the first valid choice.
> - **A valid JSON object,** including `{}` or an object preceded by a UTF-8 BOM: update only that purpose's key and
>   keep the others.
> - **An existing file that is blank** must end the preference update before the atomic write, with the file kept byte
>   for byte and no temporary created. That covers:
>   - zero bytes;
>   - only spaces, tabs or line breaks;
>   - only a BOM;
>   - a BOM followed by spaces.
>
>   The dialog must finish with its normal result and, on the next opening, use the system's default folder while
>   there is no valid preference.
>
> Apply the rule in the dialogs' writer. The shared reader already gives the needed distinction, and the persistence of
> folder authorizations has its own contract. Keep the lock that covers read, change and write, and the moments when
> `arquivos`, `salvar` and `pasta` record the choice. That includes the caller that saves the PDF and shares the
> `salvar` key.
>
> Correct the statement "a missing or blank file starts a map" in the code comment, in ADR-027, in the existing
> CHANGELOG entry and in the J5 record. Keep the nine planned scenarios. Add an erratum to scenario 5 and detail the
> variants above. Use the missing file and the `{}` object as positive controls. For each case, give the bytes expected
> after the operation, the dialog's result and the folder of the next opening.
>
> Keep the tests for the batch. This round, do only a static review of the branches and callers, `git diff --check`
> and the rulers that only read files. Keep compiling, tests, simulators and opening the app for the functional
> validation.
>
> Save the request and the full response in a Round 2 section of this file. Record:
> - the decision;
> - the files and lines;
> - the checks;
> - the pending scenarios;
> - the PR, branch and published SHA.
>
> Use US English in the repository and answer in Portuguese.
>
> Check the remote head again before the push and publish by fast-forward on #298 itself while it is a draft without
> land. No force-push, merge, release or deploy. The functional acceptance stays pending.

### Response

**Starting point.**
- #298 at `65286a71f507e2ca7548efaa06237e7cfa726c70`: open, a draft, no labels, mergeable. The local branch was at the
  same SHA, and the worktree was clean.
- Master was still `1d09dff` (1.46.24) when the round started, so it was prepared on 1.46.25, as the same delivery.
- **Changed before the push.** At the remote check that precedes the push, #298 was already merged:
  - merged by the owner at 10:46:30Z on 09/12, as merge commit `1bf3e33`, with head `65286a71` (round 1);
  - Release 1.46.25 published at 10:46:44Z;
  - its branch deleted on the remote.

  The condition for publishing on #298 ("while it is a draft without land") no longer held. A push there would have
  recreated the deleted branch of a merged PR, so nothing was pushed.
  - Round 2 was moved to a new local branch from the updated master, `fix/j5-blank-last-folder`, as a new delivery,
    1.46.26.
  - The two commits prepared for #298 (`91bca3c`, the change; `c42ab14`, this record) stay on the local
    `fix/j5-last-dialog-folder`.

**Decision.**
- In `gravar_no_mapa`, `Leitura::Ausente` still starts a map.
- `Leitura::Vazio` now returns early: `Err("blank file; left as it is")`.
  - That is before `mapa.insert`, before the serialization and before `gravar_atomico`, so the file is not opened for
    writing, renamed or touched, and no `.ultimas-pastas.json.<uuid>.tmp` is created.
  - `grava_ultima_pasta` prints its one stderr line and returns. The dialog's answer, already decided by the caller,
    is unchanged.
- **The rule lives in the dialogs' writer only.** The shared reader `ler` (`cerca/persistencia.rs`) already returns
  `Vazio` for all four blank shapes:
  - it strips one UTF-8 BOM (`EF BB BF`), then checks `bytes.iter().all(u8::is_ascii_whitespace)`. That is true for
    zero bytes, spaces, tabs, `\n`, `\r` and form feed;
  - a BOM followed by an object parses as `Valida`, and `{}` as `Valida` of an empty map;
  - the fence's own handling of a blank list (`autorizar` starts it empty) is its contract and is not touched.
- **The reader needed no change.** `ultima_pasta` already answers `None` for anything but `Valida`, so a blank file
  opens every dialog at the system's default until a valid preference exists.
- **Unchanged:**
  - the lock (`ULTIMAS_PASTAS`, taken before the read and held to the end of the write);
  - the four callers and their moments: `arquivos` after the success reply; `salvar` after the file is written,
    `saveFile` and the pentest PDF alike; `pasta`'s parent before the authorization.
- **A note on the rewrite's bytes.** `serde_json` here is built without `preserve_order` (checked with
  `cargo tree --offline -e features -i serde_json`, a metadata query, nothing compiled). So `serde_json::Map` is
  ordered, and `to_string_pretty` writes:
  - the keys in alphabetical order;
  - a two-space indent;
  - no BOM;
  - no final newline.

  A BOM in front of a valid object is therefore not written back. The keys are, which is what this preference needs.
  Round 1 already wrote this way.

**Files and lines (after this round):**

| File | Lines | Change |
|---|---|---|
| `src-tauri/src/code_bridge/dialogos.rs` | 159–172 | `gravar_no_mapa`'s doc comment: a missing file starts a map; a valid map (`{}` and BOM included) gets the key; an existing blank file is left byte for byte, with no temporary, and the default folder until a valid preference exists |
| `src-tauri/src/code_bridge/dialogos.rs` | 181–183 | `Leitura::Ausente => MapaDePastas::new()`; `Leitura::Vazio => return Err("blank file; left as it is".into())`, with a one-line comment |
| `docs/decisoes.md` | 1553–1562 | ADR-027 "Two windows, one file": the missing / valid / blank / malformed rule, and a note that the first version of the paragraph said otherwise |
| `CHANGELOG.md` | 3–33 | A new **1.46.26** entry with this change. It names the error in the 1.46.25 entry, "A missing or blank file starts a map", which is kept as it was published with Release 1.46.25: published release notes are not rewritten |
| `.continue/20261209-j5-last-dialog-folder.md` | the Change list, decision 4, the erratum after the script, this section | the statement corrected in place, marked "corrected in round 2", and the erratum to scenario 5 |

**Static review.**
- **The branches of `gravar_no_mapa`** (`Valida`, `Ausente`, `Vazio`, `Invalida`, `SemPermissao | Falhou`) are
  exhaustive. Only `Valida` and `Ausente` reach `insert` and `gravar_atomico`.
- **The lock** is taken on the function's first line and dropped at its end, so the early returns release it too.
- **The callers have no change since `65286a71`** (`git diff 65286a71` on `report_pdf.rs` is empty, and the
  `dialogos.rs` hunks are only the two above):
  - `pick_files_titulo`, `save_file`, `pick_folder` and `pentest/report_pdf.rs` call `grava_ultima_pasta` at the same
    points;
  - none of them reads its result, which is `()`.
- `git diff --check`: clean.
- **`rustfmt --emit stdout` parses the file** (exit 0), as a parse check only. The new code is within 100 columns.
- **Read-only rulers:**
  - `node scripts/sync-version.mjs --verificar` (`prova:bump`): the 6 carriers and `version.md` agree on 1.46.26;
  - `prova:doc`, `prova:guarda` and `prova:tauri-par` pass.
- **Not run:** `cargo check` or test, clippy, any build, simulator or the app.

### Scenario 5, detailed (supersedes its last sentence)

**Setup:**
- the operation is a successful save to the folder `dirS`. The same holds for a successful attachment (`arquivos`) or
  folder pick (`pasta`);
- `<dirA>` and `<dirS>` stand for the folders' paths as JSON strings;
- "default" is the system's default folder of the dialog;
- after the operation, check the file's bytes (`xxd`), its modification time and inode, and that no
  `.ultimas-pastas.json.*.tmp` exists.

| Case | File before (bytes) | File after (bytes) | Dialog's result | Next save opens at | stderr |
|---|---|---|---|---|---|
| C1, control: missing | no file | `{\n  "salvar": "<dirS>"\n}` (new file) | `saved: true`, with the path | `dirS` | — |
| C2, control: `{}` | `{}` | `{\n  "salvar": "<dirS>"\n}` | `saved: true` | `dirS` | — |
| C3: BOM + object | `EF BB BF` `{"arquivos":"<dirA>"}` | `{\n  "arquivos": "<dirA>",\n  "salvar": "<dirS>"\n}`: both keys, BOM not written back | `saved: true` | `dirS`; the next attachment opens at `dirA` | — |
| 5a: zero bytes | (empty) | unchanged: 0 bytes, same mtime and inode, no temporary | `saved: true` | default | `last-folder preference 'salvar' not saved: blank file; left as it is` |
| 5b: blanks only | e.g. `20 09 0A 0D 0A` (space, tab, LF, CR LF) | unchanged, byte for byte | `saved: true` | default | the same line |
| 5c: lone BOM | `EF BB BF` | unchanged: 3 bytes | `saved: true` | default | the same line |
| 5d: BOM + blanks | `EF BB BF 20 20 0A` | unchanged | `saved: true` | default | the same line |
| 5e: malformed (round 1) | `{"arquivos": "/a",` | unchanged | `saved: true` | default (the file is not a valid map) | `… not a JSON object; left as it is` |
| 5f: not an object (round 1) | `[1,2]` | unchanged | `saved: true` | default | the same line as 5e |

**Also:**
- **In 5a to 5d, every dialog opens at the default,** not only the save. That holds until the file holds a valid
  object, for example after a person or a later version replaces it, or deletes it, which makes C1 apply.
- **The same blank cases with an attachment or a folder pick:**
  - the attachment is still sent (`files`);
  - the folder pick still answers its authorization result;
  - the file is unchanged.
- **The pentest PDF** (`salvar`): the same row results as `saveFile`.

Scenarios 1 to 4 and 6 to 9 are unchanged. Scenario 4 (first write) is C1.

### Branch, PR and SHA

- **#298:** merged as 1.46.25 (merge `1bf3e33`, head `65286a71`, Release 1.46.25), so nothing could be published on
  it.
- **Successor, local only:** `fix/j5-blank-last-folder` (worktree `~/x/_wt/SHVIA-DESKTOP/20261209-j5-blank-last-folder`),
  from `origin/master` `1bf3e33`.
  - `b2509bb`: "1.46.26 - An existing blank ultimas-pastas.json is left byte for byte…" (code, ADR-027, the 1.46.26
    CHANGELOG entry, version). It is `91bca3c`'s change with the version moved to 1.46.26.
  - The commit that adds this section and the index line.
- **Not pushed, and no PR opened.** The round's authorization covered a fast-forward on #298 while it was a draft
  without land. A new pull request needs the owner's go.
- **Kept:** the branch `fix/j5-last-dialog-folder`, with `91bca3c` and `c42ab14`, and its worktree.
- The functional acceptance stays pending for the batch.

### Publication (09/12/2026)

#### Request (from the owner, translated from Portuguese)

> Publishing the second J5 round of the native dialogs of shvia-desktop is authorized, as one successor PR, a draft
> without land. Publish the fix already prepared on samirb3; do not restart the implementation. Use the worktree
> `~/x/_wt/SHVIA-DESKTOP/20261209-j5-blank-last-folder`, branch `fix/j5-blank-last-folder`. From the Mac, access is
> by SSH to samirb3. The base checked is `1bf3e33`, the merge of #298 and Release 1.46.25. The commits prepared for
> 1.46.26 are `b2509bb` (code, ADR-027, CHANGELOG and version) and `91b8456` (record and index).
>
> 1. Read AGENTS.md and the Round 2 section of this record. Update `origin/master` and check again the branch, the
>    version, the PRs and the tags. If the same delivery already has a PR, use it. If master moved, check the content
>    and that the version is free before publishing. Keep #298, the published 1.46.25 entry and the old branch.
> 2. Review the whole diff:
>    - in `gravar_no_mapa()`, a missing file may create the map, and a valid object updates only that purpose's key;
>    - an existing blank file (zero bytes, only spaces, tabs or line breaks, only a BOM, or a BOM followed by spaces)
>      must leave before the atomic write, kept byte for byte, with no temporary;
>    - a failure to save the preference does not change the dialog's normal result, including when saving the PDF;
>    - keep the lock, the shared reader and the persistence of the authorizations.
> 3. Run only static checks: `git diff --check`, `rustfmt` in check mode on the changed file, and the rulers
>    `prova:bump`, `prova:doc`, `prova:guarda` and `prova:tauri-par`. Keep the nine scenarios and the erratum to
>    scenario 5. Leave compiling, tests and opening the dialogs for the batch.
> 4. Check the remote again right before the push. Publish `fix/j5-blank-last-folder` by fast-forward and open the PR
>    as a draft against master. In the body, explain what already shipped in 1.46.25 and what 1.46.26 corrects. No
>    force-push, merge, land, tag, release, deploy or artifact update.
> 5. Add the publication's outcome to this Round 2 section, keeping the history of the wait. Save:
>    - the full answer;
>    - the real PR link;
>    - the branch and the base;
>    - the fix's SHA;
>    - the checks run.
>
>    Update the index and check the remote head after the last push. US English in the repository, the answer in
>    Portuguese. Keep the functional acceptance pending until the batch.

#### Outcome

- **Where.** The work was done on samirb3, where the worktree is, so no SSH hop was needed.
- **Checked before publishing:**
  - `origin/master` was still `1bf3e33` (1.46.25);
  - tag `1.46.26` did not exist, so the version was free;
  - no PR and no remote branch existed for this delivery;
  - the only open PR is #286 (Dependabot);
  - the branch had exactly `b2509bb` and `91b8456` over `1bf3e33`.

  #298, the published 1.46.25 CHANGELOG entry (no line removed) and the local `fix/j5-last-dialog-folder` (with
  `91bca3c` and `c42ab14`) are untouched.
- **The diff was reviewed again:**
  - only `Valida` and `Ausente` reach `insert` and `gravar_atomico`;
  - `Vazio` returns first;
  - the lock (`ULTIMAS_PASTAS`, taken on the function's first line) and the shared reader are unchanged;
  - `cerca.rs` and `cerca/persistencia.rs` are not in the diff;
  - `grava_ultima_pasta` returns `()`, so no caller's answer depends on it: `saveFile` replies `saved: true` after
    the write, and the pentest PDF returns `{"saved": true}` right after the call.
- **Static checks:**
  - `git diff --check origin/master`: clean;
  - `rustfmt --check --edition 2021` on `dialogos.rs` exits 1 on this branch and on master's copy, with the same 10
    hunks and the same 71 lines once the color codes are stripped. All of them are in older code, and none in the
    changed lines, so the change adds no formatting deviation;
  - `prova:bump` (`sync-version`: the 6 carriers and `version.md` agree on 1.46.26), `prova:doc`, `prova:guarda` and
    `prova:tauri-par`: pass;
  - the record still has scenarios 1 to 9, the erratum to scenario 5, and its nine variant rows (C1 to C3, 5a to
    5f).
- **Not run:** a build, `cargo check` or test, a simulator, the app or a dialog.
- **Published:**
  - the remote was checked again right before the push: master `1bf3e33`, no branch, no tag;
  - `fix/j5-blank-last-folder` was pushed as a new branch, a fast-forward over master;
  - the draft PR is open against master: **https://github.com/samirhvbr/shvia-desktop/pull/299**, with no land,
    merge, tag, release or deploy.
- **Branch:** `fix/j5-blank-last-folder`. **Base:** `1bf3e33` (1.46.25).
- **Commits:**
  - `b2509bb`, the fix: code, ADR-027, the 1.46.26 CHANGELOG entry and the version;
  - `91b8456`, the record and the index;
  - the commit that adds this outcome, the PR's final head, checked on the remote after its push.
- The functional acceptance stays pending until the test batch runs the nine scenarios, with scenario 5's variants.
