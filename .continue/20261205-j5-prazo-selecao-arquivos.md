# J5: a files.pick that runs out while the chosen files are prepared

**Status: open.** The change is in a draft pull request (version 1.46.9). The J5 acceptance stays open until the test
batch runs the script below. This file leaves the queue in the commit that records that run, not before.

## Request (05/12/2026, from the owner, translated from Portuguese)

> Fix the agent's `files.pick` command in shvia-desktop. If I pick files in time, but the request runs out while the
> Desktop prepares the answer, Anna must receive only the `expirou` failure. No name or content of the selection may go
> on to the page.
>
> Work from the updated origin/master in a worktree under `~/x/_wt/shvia-desktop/`. Check whether an equivalent PR
> already exists. Follow the deadline that `aparelho.rs` hands to `pick_files_titulo` in `dialogos.rs`. Use the screen
> capture as the reference for the late discard.
>
> Check the deadline before starting to read each file and immediately before replying with success. If it has run
> out, stop the rest of the selection, discard the files already prepared too, and reply once with `expirou`. The
> message must be true even if part of the reading already happened. Keep the person's cancel, the existing limits and
> the chat's manual attachment, which uses the same picker without a deadline.
>
> Leave the tests for the batch. Record four scenarios to exercise later with made-up files and a controlled clock:
> deadline already past when the choice is confirmed; expiry between two files; expiry after the last file is prepared
> and before the reply; selection finished in time. Include the manual attachment as a regression. In this round,
> implement and review the diff, without running tests or simulators.
>
> Open a draft PR, with no land, merge or deploy. Save the request and the response in this file, in English (US), with
> the change, the evidence per file and the pending script. Keep the J5 acceptance open for the batch.

## Response

**Before (origin/master `554e913`, 1.46.5).** `aparelho()` starts the request's clock when it reaches the desktop
(`inicio`). It computes the ceiling (`teto`, the smaller of the page's `restante` and 170 s) and opens
`pick_files_titulo(..., Some(inicio + teto))`. In the picker's callback the deadline was checked **once**, right after
the person confirmed. Then the loop read and base64-encoded up to 30 files of up to 10 MB and replied with all of them.
A choice confirmed a second before the deadline reached the page with every name and byte, after the agent had stopped
waiting. The screen capture already had the late rule: a capture that finishes past the ceiling is dropped on the
desktop (`aparelho.rs`, "o pedido expirou durante a captura — a imagem foi descartada").

**After (1.46.9).** The reading moved into `preparar_selecao(caminhos, limite, agora, ler)` in `dialogos.rs`. It checks
`limite` at two points:

1. **before each file's read starts**. Past the deadline, that file is not opened and the rest of the selection stops
   there;
2. **after the last file**.

The callback then serializes the reply. Up to 30 files of up to 10 MB become about 400 MB of base64. It checks the
deadline **once more after the serialization** (3), then hands the reply to the page. Nothing but that hand-over is
left between the last check and the page. The serialization step was added after review of #278:
`code_bridge::reply` was split into `resposta_js` (build) and `enviar_resposta` (send), and every other caller
still uses `reply` unchanged.

Past the deadline the result is `SelecaoPreparada::Expirou(momento)`. Everything already prepared (bytes, names,
`skipped` lines) is dropped with the function's locals. The callback sends **one** reply, `falha_de_prazo(momento)`:
`{ "erro": …, "codigo": "expirou" }` and nothing else. The sentence is chosen by the moment, so it stays true:

| Moment (`MomentoDaLeitura`) | When | `erro` |
|---|---|---|
| `Antes` | the first named file was not read yet (the choice itself came late, or nothing was named) | o pedido expirou antes de os arquivos serem lidos — nenhum arquivo foi lido e nada foi enviado |
| `Durante` | between two files | o pedido expirou durante a leitura dos arquivos — a leitura foi interrompida, o que já tinha sido lido foi descartado e nada foi enviado |
| `Depois` | after the last file, before the reply | o pedido expirou depois de os arquivos serem lidos — tudo foi descartado e nada foi enviado |

The picker's last folder (`ultimas-pastas.json`, key `arquivos`) is now written **after** a success reply. A selection
that expired leaves nothing behind on this machine either.

**Unchanged:**
- the person's cancel (`{ files: [], canceled: true }`, with or without a deadline);
- the 30-file cap, still counted on what the picker returned;
- the 10 MB cap and its `skipped` line (`ler_escolhido`);
- the success body (`files` + `skipped`);
- `aparelho.rs`, which still passes `inicio + teto`;
- the chat's own attachment picker. `pickFiles` → `pick_files` → `pick_files_titulo(..., None)`, and with
  `limite: None`, `preparar_selecao` never expires.

## Evidence per file

Nothing was run except a compile check, clippy and a check of the version carriers. No test, no simulator, no app, no
picker.

| File | What changed | How it was checked in this round |
|---|---|---|
| `src-tauri/src/code_bridge/dialogos.rs` | `pick_files_titulo` keeps the dialog and the cancel, collects the paths (`take(MAX_PICK_FILES)` first, as before) and matches on `preparar_selecao`. New: `SelecaoPreparada`, `MomentoDaLeitura`, `preparar_selecao` (the two checks, the reading, the encoding), `falha_de_prazo` (the one `expirou` body). The folder is remembered after the success reply. | Diff read line by line against the request. `cargo check --locked` passes. A deliberate type error appended to this file made the check fail at that line, which proves the file is compiled; it was removed and the check passed again. `cargo clippy --locked -- -D warnings -A clippy::nonminimal_bool` passes. The `-A` is for an old finding in `resume_owner.rs`, also on master. The first clippy run refused the variant names (`enum_variant_names`), and they were renamed. Built in the worktree's own `target` with empty stand-ins for `binaries/{anna,pentest,traffic-capture}`. |
| `src-tauri/src/code_bridge.rs` | `reply` split into `resposta_js` (builds the reply's JS) and `enviar_resposta` (sends it on the main thread). `reply` = both, the same as before for every other caller. | Read. `cargo check --locked` and `cargo check --locked --tests` (compiles the test code without running it) pass, and clippy with `-D warnings` passes. |
| `src-tauri/src/code_bridge/aparelho.rs` | Not changed. It already passes `Some(inicio + teto)`, and the capture's late discard is the model followed. Its source guard `interruptor_vem_antes_de_qualquer_comando_e_o_dialogo_antes_da_captura` looks for the literal `if limite.is_some_and(\|l\| std::time::Instant::now() > l) {` in `dialogos.rs`. The first push removed it, and the review found that the guard failed. The post-serialization check (3) uses that same condition, so the guard holds again without being edited. It now points at check (3), not at the per-file checks. The batch's behavior tests (scenarios 1 to 3) are what hold those, and should replace this text check. | Read. Grep: the literal appears once in `dialogos.rs`. Not run. |
| `docs/decisoes.md` | ADR-039, new paragraph "A pick made in time can still run out while it is prepared (1.46.9)". | Read against the code. |
| `docs/funcionalidades.md` | The device commands paragraph says that since 1.46.9 a selection that runs out while it is prepared answers only `expirou`. | Read. |
| `CHANGELOG.md`, `version.md` and the five other version carriers | 1.46.9, above master's 1.46.7 (#273 and #274 landed while this was written, and were merged into the branch with no force) and the open #275 (1.46.8). | `node scripts/sync-version.mjs` wrote and re-verified the six carriers, again after the merge. The pre-commit hook checks the index. |
| `.continue/20261205-j5-prazo-selecao-arquivos.md`, `.continue/README.md` | This record, and its line in the queue index. | — |

Not checked here: the Windows (`x86_64-pc-windows-gnu`) and macOS builds, which CI covers; the change has no
platform-specific code. `rustfmt` was not applied to the whole file, because it already differs from the default style
in older code and CI does not check formatting. The new code was kept within 100 columns by hand, except comments and
the three long Portuguese sentences.

## Pending script for the test batch (made-up files, controlled clock)

Drive `preparar_selecao` directly, inside a `#[cfg(test)] mod tests` in `dialogos.rs`, which can reach private items:

- **Clock:** a `std::cell::Cell<std::time::Instant>` starting at `t0`. `agora` returns it.
- **Reader:** `ler` returns made-up bytes per path, for example `format!("conteudo-{name}")`, and can **advance the
  clock** when it reads a given file. No real file is needed for those cases. For the 10 MB case, use a temp file with
  `ler_escolhido` itself.
- **Deadline:** `limite = Some(t0 + teto)`.

In every expired case, also assert that the result carries no name, size or byte: the only reply body is
`falha_de_prazo(momento)`, so `{erro, codigo}` with `codigo == "expirou"`. The folder is returned only in `Pronta`, so
nothing is remembered.

1. **Deadline already past when the choice is confirmed.** `agora` returns `t0 + teto + 1 s` from the start; two named
   paths.
   - Expect `Expirou(Antes)`.
   - `ler` is called **zero** times (count the calls in a `Cell<usize>`).
   - The sentence says nothing was read and nothing was sent.
2. **Expiry between two files.** Three paths `a.txt`, `b.txt`, `c.txt`. `ler("a.txt")` returns bytes and moves the
   clock to `t0 + teto + 1 s`.
   - Expect `Expirou(Durante)`.
   - `ler` is called exactly once: `b.txt` and `c.txt` are never read.
   - The sentence says the reading was interrupted, the part read was discarded and nothing was sent.
3. **Expiry after the last file is prepared, before the reply.** Two paths. The read of the **last** file moves the
   clock past the deadline. The post-serialization check (3) lives in the callback, which needs a window. In the
   app, use a large made-up file and a small `restante` so that the serialization crosses the deadline.
   - Expect `Expirou(Depois)`.
   - `ler` is called twice.
   - The sentence says everything was read and discarded and nothing was sent.
   - No `files` array exists to leak.
4. **Selection finished in time.** Two paths and a clock that stays before the deadline.
   - Expect `Pronta { corpo, pasta }`.
   - `corpo.files` holds both names with `size` and the right base64.
   - `corpo.skipped` is empty.
   - `pasta` is the first file's parent.
   - Add a variant where one file is over 10 MB (a temp file and the real `ler_escolhido`): it lands in `skipped` with
     its name, and the other file is still in `files`.
5. **Regression: the chat's manual attachment (no deadline).**
   - `limite = None`, with a clock that jumps hours between reads: always `Pronta`, every file read, same body as before.
   - With 31 paths: at most 30 are read, the `MAX_PICK_FILES` cap.
   - In the app, the attachment button of a chat (`pickFiles`): pick two files, and both arrive in the composer. Cancel,
     and nothing is attached and no error shows. The next picker opens in the last folder.

Also by hand in the app, with the tray switch on, a page that sends `aparelho('files.pick', …, restante)` with a small
`restante` (e.g. 5 s), and a large made-up file to slow the reading:
- confirm in time, and let the reading cross the deadline: the page receives only `expirou`, with no file;
- the person's cancel still answers `canceled`.

The J5 acceptance is closed by that batch's record, not by this PR.
