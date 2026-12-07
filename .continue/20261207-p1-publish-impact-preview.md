# P1: what a publish does to each platform's updates, shown before any upload

**Status: open.** The first round (1.46.14) landed with #287, the second (1.46.15) with #288 and the third (1.46.17)
with #290 (merge `330203e`), the fourth
([below](#fourth-round-07122026-a-pending-github-release-attachment-can-be-finished-later), 1.46.18) with #291 (merge
`50acbcc`). The fifth ([below](#fifth-round-07122026-the-recovery-never-overwrites-what-the-release-already-has))
and the sixth ([below](#sixth-round-07122026-exit-0-only-when-the-final-read-confirms-every-file)) landed as 1.46.19
with #292 (merge `1653928`). The seventh
([below](#seventh-round-07122026-the-record-names-every-file-sent-kept-or-not)) landed as 1.46.20 with #293 (merge
`b962a45`). The eighth ([below](#eighth-round-07122026-the-sha256-files-are-confirmed-by-their-own-bytes-as-sent))
landed as 1.46.21 with #294 (merge `881da0a`). The ninth
([below](#ninth-round-07122026-one-build-localsh-run-per-checkout)) landed as 1.46.22 with #295 (merge `daf9895`).
The tenth ([below](#tenth-round-07122026-the-hand-generation-takes-the-lock-and-the-lock-has-one-implementation),
1.46.23) is draft pull request **#296**, the successor of #295, from `fix/manifest-lock-mutex`, without `land`. Every round was implementation and review
by reading only. The scenarios wait for the test batch, and this file leaves the queue in the commit that records that
run. **Linux is still not offered an update:** bringing it back depends on the owner's publish decision (queue card P1
«publicar-linux»), which none of these changes makes.

## Request (07/12/2026, from the owner, translated from Portuguese)

> Implement in shvia-desktop a preview of a publish's impact on each platform's updates, as a preventive improvement
> related to the P1 card «publicar-linux» of the Desktop queue updated on 07/12.
>
> Context: the 1.46.7 publish on the Mac replaced the previous manifest and Linux started receiving HTTP 204. Even Linux
> users below 1.46.2 stopped receiving that version.
>
> Before implementing, check the updated master, equivalent PRs and the whole flow of `build-local.sh`,
> `build-local.ps1` and `scripts/release-manifest.mjs`.
>
> Goal: before any upload, show clearly the publish's impact on each platform.
> 1. Compare the previously published manifest with the real candidate manifest.
> 2. Per platform: the version available before; the version that will be available; platform added, updated,
>    preserved or removed; platform that was already absent.
> 3. Call out explicitly when a platform loses an update that was available.
> 4. Fix messages that promise a merge when the version change actually starts the manifest over.
> 5. Reuse the existing logic and keep the format of `release.json`, signatures, checksums and updater compatibility.
> 6. Keep the current publish policy. Blocking partial publishes is for another round.
> 7. Do not mix artifacts of different versions under a wrong global version.
>
> Work in `~/x/_wt/shvia-desktop/<YYYYMMDD>-publish-impact-preview`. Tests are left for the later batch: implementation
> and static review only, no suites, simulators, installer builds or publishes. Record the batch script: 1.46.2 with Mac
> and Linux → 1.46.7 Mac only, warning that Linux is lost; Windows previously absent, told apart from a loss; a second
> publish of 1.46.7 from Linux keeps the Mac; first publish with no previous manifest; failure to read the remote
> manifest; a publish with several formats of the same platform; compatibility with the existing signing and publish
> flows.
>
> Delivery: follow the repository's version and documentation conventions; commit and PR in English (US); a draft PR
> without `land`; no merge, deploy, publish, tag or production change; do not change the artifact; do not wait for CI.
> Save the request and the full response in `.continue/<YYYYMMDD>-p1-publish-impact-preview.md`, in English (US), with
> goal, diagnosis, implementation, files changed, decisions, risks, pending items and the batch script. Answer in
> Portuguese with a summary, the PR link, the SHA, the `.continue` path and suggested text for the artifact card. Make
> explicit that recovering the Linux distribution still depends on Samir's publish decision.

## Checked before implementing

- **Master:** `9d32981` (1.46.13), fetched 07/12/2026. The worktree was cut from it.
- **Equivalent PRs:** none. The two open PRs are Dependabot's (#285, #286). The closest closed one is #24 (1.6.20, a
  failed read of the published manifest aborts the publish), which is in master.
- **`build-local.sh --publish`, in order:**
  1. `confere_arvore_para_publicar` (the build inputs are committed);
  2. the reuse check or the build;
  3. `fetch_remote_manifest`: downloads `release.json` from `$PUBLIC_BASE/storage/desktop/`. `200` with valid JSON
     replaces the local `release.json`; `404` starts fresh; anything else aborts (1.6.20). `SHVIA_PUBLISH_SEM_MESCLAR=1`
     skips the download;
  4. `release-manifest.mjs` (step D9);
  5. `publish_release`: Mac slices, anna in the app, Apple signature, signature keyids, one `scp` of the files the
     manifest lists plus `release.json`, then the public-URL `sha256` check;
  6. `anexa_na_release_do_github`.
- **`scripts/release-manifest.mjs`:** merges into the local `release.json` only when `version` equals `version.md`
  (and `platforms` exists), by file name within the build's platform. A different version is discarded whole and the
  manifest starts over with the build's platform. Its message on that path said only «recomeçando para a X».
- **`build-local.ps1`:** step 4/4 runs `release-manifest.mjs` for the local Windows manifest. It has no publish, so the
  preview does not apply to it, and it was not changed.
- **The server** (shvia-web `app/Http/Controllers/Api/DesktopUpdateController.php`, read on master): maps `darwin`/`linux`/`windows` to the
  platform; uses `platforms.<p>.version` when present, else the manifest's `version`; answers `204` unless that version
  is greater than the client's; serves macOS the `.app.tar.gz`, Linux the `.AppImage` (default), `.deb` or `.rpm` by
  `?bundle=`, Windows the `-setup.exe` or `.msi`, each falling back to the other; skips an artifact without
  `signature`.

## Diagnosis

- The loss is the documented rule, not a bug in the merge: a new version starts the manifest over, so the first
  platform to publish 1.46.7 (the Mac) left Linux out. Keeping Linux's 1.46.2 entries under `version: 1.46.7` would
  have served 1.46.2 files as 1.46.7, the mix the rule exists to prevent.
- What failed is what the operator was told. `fetch_remote_manifest` printed «publicado hoje: 1.46.2 [linux, macos] —
  o manifesto novo mescla em cima disto», and the only hint of the opposite was a `release-manifest.mjs` line
  («release.json era da 1.46.2; recomeçando para a 1.46.7») that did not say which platforms were dropped. No line
  said that Linux would get `204`, nor that installs below 1.46.2 would stop being offered 1.46.2.
- After the merge step, nothing kept the published manifest: `release.json` is overwritten in place, so a comparison
  needed a copy.

## Implementation (1.46.14)

- **`scripts/publish-impact.mjs` (new), read only.**
  - `offer(manifest, platform, channel)` answers what the server would serve on a channel, by the server's rule above.
  - `impact(published, candidate)` gives, per platform: the version offered before and after, the status (`added`,
    `updated`, `older`, `preserved`, `removed`, `absent`), each channel's before and after, and the losses. A loss is a platform
    removed, a channel removed while the platform stays, or an older version than today.
  - `render(rows, context)` prints a header that says what happens to the manifest (first publish; replaced by
    `SHVIA_PUBLISH_SEM_MESCLAR=1`; same version, merged; new version, started over; or published manifest not read),
    one line per platform with «(this build)» on the building platform, one format line for Linux and Windows when any
    format is or was offered (all formats on it, separated by « · »), then the losses with 🔴, or «No platform loses an
    update it is offered today». An older version reads `OLDER (downgrade)` on the platform line too.
  - It ends with «This preview does not stop the publish». It exits `0` whatever it finds; only a call without
    `--published`, `--nothing-published` or `--published-unknown` exits `2`.
  - The functions are exported for the batch's tests; the CLI runs only when the file is executed.
- **`build-local.sh`:**
  - `fetch_remote_manifest` sets `PUBLISHED_MANIFEST_STATE` (`read`, `none` or `unknown`) and copies the published
    manifest to `PUBLISHED_MANIFEST_COPY` (default `src-tauri/target/release.published.json`, removed at the start of
    each publish so a stale copy is never compared). The default is set inside the function because
    `prova-manifesto-remoto.mjs` runs it cut out of the script, under `set -u`.
  - Under `SHVIA_PUBLISH_SEM_MESCLAR=1` it now downloads the manifest for the preview only: `200` with valid JSON is
    copied, `404` is `none`, anything else is `unknown`. It never becomes `release.json`, and the function still
    returns `0`.
  - The line after the download says whether this build is the same version (merged, the others kept) or a new one
    (started over, nothing of the published version kept, impact shown before the upload).
  - `publish_impact_preview` (new) calls the script with the state, `--replacing` under `SHVIA_PUBLISH_SEM_MESCLAR=1`,
    and `--candidate release.json`. A failure of the script prints that the impact is unknown and the publish goes on.
  - The main flow runs it as step «[D1] impact of this publish on each platform's updates (before any upload)», after
    D9 and before «[D1] publica no servidor (scp)».
  - The header comments that called the manifest merged without the version condition now state it.
- **`scripts/release-manifest.mjs`:** on a version change it prints the previous version, its platforms, and that only
  this build's platform is in the new manifest. Nothing else changed: entries, merge, `release.json` format.
- **Docs:** `docs/build.md` (publish step 2: a new paragraph on the preview), `docs/arquitetura.md` (the manifest line),
  `CHANGELOG.md`.
- **Version:** 1.46.14 (`version.md` and `node scripts/sync-version.mjs`).

## Files changed, with the evidence

| File | Change | Static evidence |
|---|---|---|
| `scripts/publish-impact.mjs` | new: `offer`, `impact`, `render`, CLI | `node --check` passes; reviewed end to end after writing; the channel suffixes and fallbacks compared line by line with `artefatoPara` |
| `build-local.sh` | copy and state in `fetch_remote_manifest`; true merge sentence; `publish_impact_preview`; the new step; comments | `bash -n` passes; the block `prova-manifesto-remoto.mjs` cuts (from `veredito_do_manifesto_remoto` to the end of `fetch_remote_manifest`) still has no line with a lone `}` before the function's end, and needs only `PUBLIC_BASE` under `set -u` |
| `scripts/release-manifest.mjs` | the start-over message | `node --check` passes; no script or test reads the old text (searched `scripts/`, `src-tauri/src`, `docs/`) |
| `docs/build.md`, `docs/arquitetura.md` | the preview and the version condition of the merge | read in place |
| `CHANGELOG.md`, `version.md` and the synced files | 1.46.14 | `node scripts/sync-version.mjs --verificar`: 6 carriers agree |

**Found in the static review, fixed before the commit:** `platformVersion` received the channels' version strings but
read `.version` from them, so every platform would have come out «already absent» and no loss would ever have been
shown. It now returns the first non-null version. Scenarios 1 and 3 below were then traced by hand through `impact` and
`render`.

**Review of 07/12/2026, non-blocking, fixed in a second 1.46.14 commit:**
- The server's controller is now cited by its path, `app/Http/Controllers/Api/DesktopUpdateController.php`, in the
  script header, `CHANGELOG.md`, `docs/build.md` and this file (they named only the class).
- The CHANGELOG said «one line per format»; the script prints all formats on one line, separated by « · ». The text
  now says so, in `docs/build.md` as well; the code is unchanged there.
- A candidate OLDER than the published version read `updated` on the platform line, while the 🔴 list called it
  older. `impact()` now gives the status `older`, printed `OLDER (downgrade)`.
- No test covers `offer()`/`impact()`: scenario 8 of the test batch.

Not run in this round, by the request: the `prova:*` rulers (including `prova:manifesto`), any suite, any build or
publish, and the script itself against sample manifests. `shellcheck` is not installed on this machine and the CI does
not run it.

## Decisions

- **Inform, never block.** The preview cannot fail the publish, and it asks nothing. With a password-protected `scp`,
  the password prompt right after it is a natural pause; with an SSH key there is none. Refusing or confirming a
  partial publish is the owner's separate decision.
- **The server's rule, not the manifest's shape.** "Offered" means what the endpoint would serve: a signed artifact on
  the channel, with the per-platform `version` honoured. So a `.dmg` or a `.pkg.tar.zst` never counts as an update, and
  Windows' two formats count as one offer because each falls back to the other.
- **Per format as well as per platform.** A Linux candidate without `.rpm` keeps Linux "updated" while `rpm` installs
  lose their update; the preview lists that as a loss.
- **No mixing.** The preview reads; it never edits `release.json` and never carries a platform of the published version
  into the candidate. The merge rule is unchanged.
- **The copy under `src-tauri/target/`.** Git ignores it, the bundle scan (`target/release/bundle`) does not reach it,
  and `publish_release` uploads only what the manifest lists, so it never goes up. It stays after the publish as the
  record of what was replaced, and is removed at the start of the next one.
- **`SHVIA_PUBLISH_SEM_MESCLAR=1` reads too.** Replacing the manifest is when a platform is most likely to be lost, so
  the preview is most useful there; the read cannot change the result of that mode.
- **English messages.** The new and corrected operator lines are in English, as the repository's newer lines are; the
  untouched Portuguese lines stay.

## Risks

- The preview copies the server's rule. If `DesktopUpdateController` changes (a new channel, another fallback), the
  preview drifts until this script follows. The script names the server's file and methods; the server does not name
  the script, so a change there will not point here by itself. Scenario 8 of the test batch is where it should show.
- Under `SHVIA_PUBLISH_SEM_MESCLAR=1` the extra download can add up to 20 s when the server is slow.
- If `release-manifest.mjs` fails, the build goes on (as before), `release.json` is still the published copy, and the
  preview shows every platform preserved. The upload in that case was already questionable before this change.
- The preview is only as visible as the log: it does not stop a publish that an SSH key lets run unattended.

## Pending

- The test batch below.
- **The Linux distribution is still not offered an update.** Bringing it back depends on the owner's choice on card P1
  «publicar-linux»: publish Linux at 1.46.7 (the Mac's version, so the manifest keeps the Mac and gains Linux), publish
  both at a newer version, or wait for the batch and anna 0.17.0.
- Blocking or confirming a partial publish: a separate round, if the owner wants it.
- A standalone dry run (the impact without building or uploading) was not asked and not built.

## Script for the test batch

Drive `scripts/publish-impact.mjs` directly with made-up manifests (its functions are exported), and drive
`fetch_remote_manifest` and `publish_impact_preview` cut out of `build-local.sh` against a local HTTP server, the way
`prova-manifesto-remoto.mjs` does. Signatures can be any non-empty string: the preview never verifies them.

1. **1.46.2 with Mac and Linux → 1.46.7 Mac only.** Published: `1.46.2`, `macos` with a signed `ShvIA.app.tar.gz`,
   `linux` with signed `.AppImage`, `.deb` and `.rpm`. Candidate: `1.46.7`, `macos` only.
   - Expected: header «A new version STARTS THE MANIFEST OVER»; `macos 1.46.2 → 1.46.7 updated`;
     `linux 1.46.2 → none REMOVED`, with `AppImage 1.46.2 → none · deb 1.46.2 → none · rpm 1.46.2 → none`;
     `windows none → none already absent (not a loss)`.
   - Expected: one 🔴 loss for Linux, saying every install below 1.46.2 stops being offered an update until Linux
     publishes 1.46.7.
   - Through `fetch_remote_manifest` with `version.md` = `1.46.7`: the line says this build is 1.46.7 and the manifest
     starts over. `release-manifest.mjs` names `[linux, macos]` as dropped.
2. **Windows previously absent.** Same as 1: Windows appears as «already absent (not a loss)» and is not in the loss
   list. Variant: published Windows with only an unsigned `.msi` is also absent.
3. **Second publish of 1.46.7 from Linux.** Published: `1.46.7` with `macos` only. Candidate (after the merge):
   `1.46.7` with `macos` and `linux`.
   - Expected: header «Same version: … merged», `macos 1.46.7 → 1.46.7 preserved`, `linux none → 1.46.7 added`
     «(this build)» on a Linux machine, no loss.
   - `release.json` keeps the Mac entry byte for byte.
4. **First publish.** The server answers `404`. Expected: `PUBLISHED_MANIFEST_STATE=none`, header «No manifest was
   published before», the candidate's platforms added, the others absent, no loss.
5. **The remote manifest cannot be read.**
   - Without `SHVIA_PUBLISH_SEM_MESCLAR`: `502`, a refused connection or `200` with non-JSON still abort in
     `fetch_remote_manifest` (status 1, no `release.json`, no copy); the preview never runs and nothing is uploaded.
   - With `SHVIA_PUBLISH_SEM_MESCLAR=1` and the server down: the function returns 0, `release.json` is untouched,
     state `unknown`; the preview says the published manifest was not read and the upload replaces it.
   - With `SHVIA_PUBLISH_SEM_MESCLAR=1` and `200`: state `read`, header «replaced, not merged», losses listed.
   - `prova-manifesto-remoto.mjs` keeps passing its six cases.
6. **Several formats of one platform.**
   - Published `1.46.2` Linux with signed `.AppImage`, `.deb`, `.rpm` and an unsigned `.pkg.tar.zst`; candidate
     `1.46.7` Linux with signed `.AppImage` and `.deb` only. Expected: `linux 1.46.2 → 1.46.7 updated`, a 🔴 loss for
     `linux (rpm)`; the `.pkg.tar.zst` counts for nothing.
   - Candidate Windows with only a signed `.msi`: both `setup.exe` and `msi` channels offered (fallback).
   - A signed artifact under a platform `version` older than today's: an «older version» loss, and the platform line
     reads `OLDER (downgrade)`, never `updated`.
7. **Compatibility with signing and publishing.**
   - For the same bundle and published manifest, `release.json` is identical to what 1.46.13 wrote, apart from
     `generated_at`.
   - `publish_release` uploads the same file list; `src-tauri/target/release.published.json` never appears in it or in
     the GitHub Release attachments.
   - `prova:manifesto`, `prova:chaves`, `prova:sem-anna`, `prova:apple`, `prova:arvore`, `prova:reuso` and
     `prova:anexa` pass.
   - A real `--publish` (owner's decision) shows the preview between D9 and the `scp`.
8. **The generator fails with an earlier `release.json` present** (second round). Make `release-manifest.mjs` exit 1
   after the merge download (an unreadable bundle file, or a `version.md` that is not semver), with `release.json`
   holding the published copy.
   - Expected: no receipt (removed first thing); `MANIFEST_GEN_STATUS` 1; the preview prints «could NOT be determined:
     the manifest generator (scripts/release-manifest.mjs) exited with 1», «No manifest of this run can be confirmed»,
     the published side's line, and no platform table, no «✓ No platform loses».
   - The publish goes on as before (policy unchanged; see the pre-existing risk in the second round).
9. **The generator exits 0 without artifacts.** An empty bundle, or only artifacts of another version.
   - Expected: `release.json` untouched; a receipt with `status: no-artifacts`, this run's id and the ignored files;
     the preview prints «found no <version> artifact for <platform> and wrote no manifest» and «This run wrote no
     manifest», with no comparison.
10. **The candidate's version is not `version.md`'s.** A receipt `ok` whose sha256 matches a `release.json` of another
    version (written by hand for the test), and a `version.md` with this build's version.
    - Expected: «release.json is version X, and version.md says Y»; no comparison. A leftover of another version without
      a matching receipt fails earlier, on the run id or the sha256.
11. **An invalid or incomplete candidate.** Each case with a receipt whose sha256 matches the file:
    - not JSON;
    - no `version`, or no `platforms`;
    - no artifact for the platform being built;
    - an entry without `sha256`, `size` or `file`;
    - one of the receipt's `files` missing from this platform.

    Expected: the matching «release.json is …» reason, and no comparison. Also `release.json` edited after the
    generation (one byte): «not the file this run generated».
12. **The auxiliary copy cannot be written.** `src-tauri/target` read-only, or `PUBLISHED_MANIFEST_COPY` pointing into a
    missing, unwritable directory, or a `cp` stand-in that writes a short file. Run the real `fetch_remote_manifest`
    cut out of `build-local.sh` under `set -euo pipefail`, as `prova-manifesto-remoto.mjs` does.
    - Expected: the function returns 0 and `release.json` is the downloaded manifest (the merge is unaffected);
      `PUBLISHED_MANIFEST_STATE=unknown`; the warning on stderr; no partial copy left.
    - The preview then says the published manifest was not read, prints the candidate, and lists no loss.
    - Same with `SHVIA_PUBLISH_SEM_MESCLAR=1`, and with `mktemp` failing in that mode: return 0, `release.json`
      untouched.
13. **A new attempt after a failed generation.** Run 8, then run again with the bundle fixed.
    - Expected: the second run removes the first run's published copy and receipt before anything else, gets a new run
      id, and the preview compares the new candidate normally.
    - A receipt left by the first run (copied back by hand) is refused for its run id.
14. **A legitimate same-version candidate with several platforms.** Published `1.46.15` with `macos`; this Linux build
    merges into it.
    - Expected: the receipt lists only the Linux files; the candidate keeps the Mac entries byte for byte and passes
      (the receipt's files are a subset of `linux`, and the Mac entries are complete); header «Same version … merged»,
      `macos preserved`, `linux added`, no loss.
    - A Mac entry missing `sha256` in the published copy (hand-made) makes the candidate «incomplete»: the merge
      carries it, and the preview names it.
15. **`offer()` and `impact()` against the server's rule** (added as scenario 8 by e88f8cf; renumbered in the second
   round so that 8 to 14 follow the owner's list). A small `node:test` file importing the exported functions,
   one case per rule of shvia-web `app/Http/Controllers/Api/DesktopUpdateController.php` (read again on master when the
   test is written):
   - `platforms.<p>.version` wins over the manifest's; an invalid one gives no offer (`204`);
   - each channel's suffix order, and Windows' fallback both ways (`setup.exe` ↔ `msi`);
   - an artifact with an empty or missing `signature` is not offered;
   - `impact()` statuses `added`, `updated`, `older`, `preserved`, `removed`, `absent`, and a removed format listed as
     a loss while the platform stays.
   The script copies the server's rule, and nothing else fails when the two drift apart: this test is where a change
   on the server should show.

16. **An old manifest of the same version with new local artifacts** (third round). The bundle is rebuilt after the
    generation (or `release.json` is the published copy of this version and the generator failed).
    - Expected: `--check-publish` refuses on the receipt or the sha256; when the manifest is this run's but the bundle
      changed after it, `--stage-publish` refuses on the size or sha256 of the first changed file.
    - In each case: «PUBLISH REFUSED», what to do, «Nothing was sent», and no `scp`, no `gh release upload`.
17. **A residual manifest after a generator failure.** The generator exits 1 after the merge download; `release.json`
    is the published copy.
    - Expected: the preview says the impact could not be determined; `--check-publish` refuses «the manifest generator
      … exited with 1» and says to publish again; zero uploads.
18. **A receipt of another run.** Put back the receipt of an earlier run (or run the generator with another
    `SHVIA_MANIFEST_RUN_ID`). Expected: «the generation receipt is not from this run»; zero uploads.
19. **The manifest changed after the generation.** Change one byte of `release.json` after D9.
    - Expected: `--check-publish` refuses on the sha256 («a leftover or a later change»).
    - Variant: change it between `--check-publish` and `--stage-publish` (a stand-in for `confere_chaves_do_manifesto`
      that edits it): `--stage-publish` runs `checkCandidate` again and refuses.
20. **An artifact changed after the generation.** Append a byte to the `.deb` (or replace `ShvIA.app.tar.gz`) after D9.
    - Expected: `--stage-publish` refuses with the file's path and «has N bytes, and release.json declares M».
    - Variant: a file changed while being copied (a stand-in `copyFileSync` that alters the copy) is refused as «changed
      while it was copied», and the stage directory is removed.
21. **A size or SHA-256 mismatch.**
    - Same size, other bytes: «is not the file release.json declares (its sha256 differs)».
    - A `.sha256` file stating another hash or another name: «does not state the sha256 in release.json».
    - A file found twice under the bundle (depth ≤ 3): «is in the bundle more than once».
    - A declared file missing: «is declared in release.json and is not in …».
22. **`SHVIA_PUBLISH_SEM_MESCLAR=1` with an invalid candidate.** Generator failure, or a leftover, in that mode.
    Expected: the same refusals as 17 to 19; the variable changes only the merge; zero uploads.
23. **A legitimate partial publish with a valid candidate.** Published `1.46.15` with macOS and Linux; a Mac publish of
    `1.46.17` alone.
    - Expected: the preview lists the Linux loss with 🔴. `--check-publish` and `--stage-publish` pass.
    - The `scp` (stand-in) receives the staged `.dmg`, `ShvIA.app.tar.gz`, their `.sha256` and `release.json`. The
      GitHub Release step receives the same paths.
24. **A legitimate same-version merge between Mac and Linux.** The Mac published `1.46.17`; the Linux machine publishes
    `1.46.17`.
    - Expected: the candidate keeps the Mac entries (checked for completeness only, not looked for locally).
    - `--stage-publish` copies only the Linux files and `release.json`. No refusal for the absent Mac files.
25. **The preview's copy unavailable, with a valid candidate.** `PUBLISHED_MANIFEST_COPY` in an unwritable directory.
    - Expected: the warning, the preview saying the published side was not read.
    - `--check-publish` and `--stage-publish` pass, since they never read the copy, and the upload proceeds.
26. **Zero uploads in every refused case.** Replace `scp` and `gh` with stand-ins that log their calls and run 8, 9,
    10, 11 and 16 to 22 through `publish_release`.
    - Expected: both logs empty, `publish_release` returns 1, and the main flow stops before `[f121]`.
    - No partial copy is left in `src-tauri/target/publish-stage` after a staging refusal.
27. **A legitimate reuse of an earlier build with a fresh manifest.** `can_reuse_build` reuses the bundle; D9 runs in
    this run with this run's id.
    - Expected: a receipt of this run, both checks pass, and the reused files go up from the stage directory.
    - `can_reuse_build` itself is unchanged: it still reads the `release.json` on disk before the fetch.

## Suggested text for the panel card (in Portuguese, the panel's language), first round

> **Prévia do impacto no publish (1.46.14, PR em rascunho, validação pendente).** Antes de qualquer upload, o
> `./build-local.sh --publish` passa a mostrar, por plataforma e por formato, a versão oferecida hoje e a que ficará
> depois, se a plataforma foi adicionada, atualizada, rebaixada para uma versão mais antiga, preservada, removida ou
> já estava ausente, e destaca em 🔴 toda
> atualização que deixaria de ser oferecida. A linha que dizia «o manifesto novo mescla em cima disto» agora diz quando
> uma versão nova recomeça o manifesto. Nada bloqueia o publish. **O Linux continua sem atualização: a recuperação
> depende da sua escolha neste cartão.**

## Second round (07/12/2026): only a candidate this run generated

**Why.** The owner asked to settle a risk the first round recorded (*Risks*, third item) before the test batch: when
`release-manifest.mjs` fails, or finds no artifact and exits 0 without writing, `build-local.sh` goes on with the
`release.json` it has, which after the merge download is the published copy (or, after a `404` or with
`SHVIA_PUBLISH_SEM_MESCLAR=1`, a leftover of an earlier build). The 1.46.14 preview then compared the published manifest
with itself and printed every platform «preserved» and «✓ No platform loses an update».

**Request (07/12/2026, translated):** the preview must show only the result of this generation and say when there is
no valid candidate. Tell apart the published manifest, the candidate generated by this run, a generation without
artifacts, a failed generation, and an invalid or incomplete manifest. A leftover `release.json` must never pass for a
new candidate; do not rely only on the exit code or the file's date; say the impact could not be determined and print
nothing reassuring then; check that the candidate's version is `version.md`'s and that the platform being built has
artifacts; keep the same-version merge; handle failures of the auxiliary copy under `set -euo pipefail`; keep
`SHVIA_PUBLISH_SEM_MESCLAR=1`; keep signing, checksums, reuse and the Linux and macOS publish; keep the partial-publish
policy (the owner's decision); record separately any pre-existing risk of uploading a leftover manifest that needs a
policy change. Implementation and static review only; scenarios 8 to 14 added to the batch.

### References

- #287, first round: `ec03b70` (1.46.14), merged as `97f7722` at 12:14 UTC on 07/12/2026; Release 1.46.14 created at
  12:14:54 UTC. The request for this round still described #287 as an open draft.
- `e88f8cf`, committed in this worktree by another session (shvia-desktop-2) at 09:15 -03, after the merge, with four
  non-blocking review points from the owner: the controller named by its path; the formats line described as printed;
  the `older` status shown as «OLDER (downgrade)»; a batch scenario for `offer()`/`impact()` (now 15). Its push
  recreated `feat/publish-impact-preview` on GitHub. This round builds on it and keeps all four.
- This round: one commit, 1.46.15, on top of `e88f8cf`.

### Risks found

1. **Self-comparison.** A failed generation, or one without artifacts, left the published copy in `release.json`, and
   the preview compared it with itself: every platform «preserved», «✓ No platform loses».
2. **A leftover passing for a candidate.** After a `404` or under `SHVIA_PUBLISH_SEM_MESCLAR=1`, `release.json` is
   whatever an earlier build left; nothing tied it to this run. Its date and the exit code could not tell.
3. **The preview-only copy could stop the publish.** `mkdir -p` and `cp` of the copy were plain commands inside
   `fetch_remote_manifest`: under `set -e`, a full disk or a read-only `target/` ended the publish over a file only the
   preview reads. The new `mktemp` under `SHVIA_PUBLISH_SEM_MESCLAR=1` could do the same in a mode that never failed
   for that.
4. **An e88f8cf line described code 1.46.14 does not have.** The 1.46.14 CHANGELOG entry gained «older (a
   downgrade)», which the released 1.46.14 does not print.

### Corrections (1.46.15)

- **`scripts/release-manifest.mjs`: a receipt.** It removes `src-tauri/target/release-manifest.receipt.json` before
  anything else and writes it as the last step:
  - `run_id` (from `SHVIA_MANIFEST_RUN_ID`), `status`, `version`, `platform`;
  - for `ok`: `generated_at`, the sha256 of the exact text written to `release.json`, and this build's `files`;
  - for `no-artifacts` (exit 0, nothing written): the files ignored as another version's, plus a log line saying
    `release.json` was not written.

  An early exit or a crash leaves no receipt. A receipt that cannot be written is a warning, and the manifest is not
  affected (the preview will then say it cannot confirm it).
- **`scripts/publish-impact.mjs`: `checkCandidate`.** The candidate is accepted only when every one of these holds:
  - the generator exited 0;
  - the receipt has this run's id and status `ok`;
  - the sha256 of `release.json` is the receipt's;
  - it parses, with a semver version and a platforms object;
  - its version is `version.md`'s;
  - the platform being built has artifacts that include every file of the receipt;
  - every artifact of every platform has file, size and sha256.

  Each failure has a kind (`failed`, `no-artifacts`, `invalid`) and a reason. `renderUndetermined` prints «The impact
  of this upload could NOT be determined: <reason>», what `release.json` may hold, the published side and «No
  comparison is shown», never a table or a «✓».
- **`publish-impact.mjs`: the published side.** `checkPublished` treats a copy without a semver version or a platforms
  object as not read. With the published side unknown, the output now ends with «No loss can be listed» instead of
  stopping after the table. The header names both sides («published before this publish», «candidate generated by
  this run», with their platforms).
- **`publish-impact.mjs`: CLI.** `--run-id` (required, or `--unverified-candidate` for a comparison by hand, which the
  output says), `--generation-exit`, `--receipt`.
- **`build-local.sh`: the run.** It sets `MANIFEST_RUN_ID` (`date +%s`, `$$`, `$RANDOM`) and passes it to the generator.
  It keeps the generator's exit code in `MANIFEST_GEN_STATUS` (`… || { MANIFEST_GEN_STATUS=$?; … }`, so `set -e` still
  does not end the build there, as before). `publish_impact_preview` passes both.
- **`build-local.sh`: the published copy.** It goes through `guarda_copia_do_publicado`: `mkdir -p`, `cp` and `cmp -s`
  as one tested condition, a removed copy on any failure, state `unknown`, a warning, and `return 1` that the callers
  turn into `|| true`. The `rm -f` at the start ignores errors. Under `SHVIA_PUBLISH_SEM_MESCLAR=1`, a failing `mktemp`
  skips the read. The helper sits between `veredito_do_manifesto_remoto` and `fetch_remote_manifest`, inside the block
  `prova-manifesto-remoto.mjs` cuts out, and needs no variable that block lacks.
- **CHANGELOG.** A 1.46.15 entry. In the 1.46.14 entry, «older (a downgrade)» moved out (risk 4); e88f8cf's other
  wording fixes there stay, since they describe 1.46.14 correctly.
- **Docs.** `docs/build.md`: a paragraph on the receipt, after the preview's.

### Technical decisions

- **A receipt, not the exit code or the date.** The exit code cannot tell «wrote nothing» (exit 0, no artifacts) from
  «wrote»; the date of `release.json` cannot tell this run's write from a copy or an earlier build in the same second.
  The run id ties the receipt to this run; the sha256 ties `release.json` to the receipt. The exit code is still used,
  as one more way to fail.
- **The receipt outside `release.json`.** `release.json`'s format, what the server reads and what the reuse check
  hashes stay byte-identical. The receipt lives under `src-tauri/target/`, ignored by git, outside the bundle scan and
  outside the upload list.
- **This build's files, not all of the platform's.** The receipt lists only the entries this run produced. The
  candidate must contain them; other entries of the same platform and version (another Linux machine's) and other
  platforms are the legitimate merge, kept and checked only for completeness.
- **Undetermined is said, not guessed.** No partial table is printed for an invalid candidate: a table built from a
  file that is not this run's would be the same false reassurance in another form.
- **No policy change.** The publish still goes on after any of these outcomes, as in 1.46.14 and before.
- **e88f8cf kept, not folded.** It is pushed and the commit history is not rewritten (no force-push). Its code change
  (`older`) is described under 1.46.15, where it ships.

### Files modified in this round

| File | Change | Static evidence |
|---|---|---|
| `scripts/release-manifest.mjs` | receipt removed first, written last (`ok` / `no-artifacts`), run id from env | `node --check`; every exit path read: the two early `process.exit(1)` and a throw leave no receipt, the `no-artifacts` exit writes one, the normal end writes one after `release.json` |
| `scripts/publish-impact.mjs` | `isManifest`, `checkCandidate`, `checkPublished`, `renderUndetermined`, header labels, CLI flags | `node --check`; each failure path read against the five outcomes; no «✓» outside a confirmed candidate with a read published side |
| `build-local.sh` | `guarda_copia_do_publicado`; error-proof `rm`/`mktemp`; run id and exit code around the generator; both passed to the preview | `bash -n`; every new command in `fetch_remote_manifest` is a tested condition or ends in `|| true`; the cut-out block still ends at `fetch_remote_manifest`'s own `}` and needs only `PUBLIC_BASE` |
| `docs/build.md` | the receipt paragraph | read in place |
| `CHANGELOG.md` | 1.46.15 entry; «older» moved out of 1.46.14 | read in place |
| `version.md` and the synced files | 1.46.15 | `sync-version --verificar`: 6 carriers agree |
| this file, `.continue/README.md` | second round, scenarios 8 to 14, 15 renumbered | read in place |

Not run, by the request: suites, rulers (including `prova:manifesto`), simulators, builds, publishes, the scripts on
sample files. `shellcheck` is still not installed here.

### Pre-existing risk recorded separately (needs a policy change, the owner's decision)

> **Resolved in the third round (1.46.17):** the owner authorized the block, and `publish_release` now refuses this
> case before any upload. The text below is kept as it was written in the second round.

**A publish uploads `release.json` even when this run generated none.** After a failed generation, or one that found
no artifact, `publish_release` still runs with the `release.json` it finds:

- **after a `200` merge download** it is the published manifest. `publish_release` looks up every file it lists for
  this platform by name in the local bundle:
  - when the published version is **another** version, the versioned names (the Mac `.dmg`, the Linux packages) are
    not in the bundle, and the publish aborts before the upload («AUSENTES no bundle»);
  - when it is the **same** version and lists this platform (a retry of a platform already published at this
    version), every name is found:
    the current bundle's files go up next to a manifest that declares the published files' sha256 and signatures. The
    public-URL check after the upload reports the mismatch, but the server already serves those files, and the
    updater refuses a download whose signature does not match. On macOS `ShvIA.app.tar.gz` has no version in its name
    at all. A platform the published manifest does not list finds nothing to upload, and `publish_release` stops;
- **after a `404` or under `SHVIA_PUBLISH_SEM_MESCLAR=1`** it is a leftover of an earlier local build. If its names
  are still in the bundle, it replaces the server's manifest wholesale.

The preview now says, before the upload, that no candidate of this run exists. Stopping the upload in that case (for
example, `publish_release` refusing unless the receipt check passes) changes the publish policy, so it was not done.
This is separate from the partial-publish decision (a platform lost by a valid new version), which also stays with the
owner.

### Pending after this round

- The test batch: scenarios 1 to 15 above.
- The owner's decisions: the pre-existing risk just above; refusing or confirming a partial publish; **the Linux
  publish on card P1 «publicar-linux», on which the recovery of the Linux distribution still depends**.
- Delivery of this round (below).

### Delivery

#287 was merged before this round started. A merged pull request cannot take new commits, so «continue on #287's
branch, keep it a draft» could not be done as written. The commit `884af66` went to the recreated
`feat/publish-impact-preview`, on top of `e88f8cf`. Asked, the owner chose a successor draft pull request: **#288**,
from that branch (`e88f8cf` + `884af66` + this note), without `land`.

### Suggested text for the panel card (second round, in Portuguese)

> **Prévia do impacto no publish: 1.46.14 no master (#287), 1.46.15 com o conserto da prévia, validação pendente.**
> Antes de qualquer upload, o `./build-local.sh --publish` mostra, por plataforma e por formato, a versão oferecida
> hoje e a que ficará depois, e destaca em 🔴 toda atualização que deixaria de ser oferecida. Desde a 1.46.15 ele só
> compara um manifesto gerado nesta execução. Quando o gerador falha, não encontra artefatos ou deixa um `release.json`
> inválido, ele diz que o impacto não pôde ser determinado, em vez de «nenhuma plataforma perde». Nada bloqueia o
> publish. Um risco anterior ficou registrado para decisão sua: o publish sobe o `release.json` mesmo quando esta
> execução não gerou nenhum. **O Linux continua sem atualização: a recuperação depende da sua escolha neste cartão.**

## Third round (07/12/2026): a publish refuses what it cannot prove

**Goal.** Turn what the second round's preview already detects into a mandatory protection: refuse an upload whose
manifest is a leftover, invalid, or does not match the files that go up.

### Prompt received (07/12/2026, from the owner, translated from Portuguese)

> Continue #288 (1.46.15, at `80f63290`). Read the record, especially «Pre-existing risk recorded separately».
> Implement a mandatory protection against publishing leftover, invalid or inconsistent manifests: the publish path must
> use what the preview already detects to prevent inconsistent uploads.
>
> Product decision of this round: block the publish technically when it cannot be proved that the manifest belongs to
> the current generation and matches the files that will be sent. Legitimate partial publishes stay allowed, and the
> loss of a platform caused by a new, valid manifest keeps the existing informative alert. Recovering the Linux
> distribution stays pending and is not part of this change.
>
> Requirements:
> 1. Reuse `checkCandidate()` and the second round's checks, without duplicating rules.
> 2. Before any upload, require all of these:
>    - a successful generation and a valid receipt of the current run;
>    - matching `run_id` and manifest SHA-256;
>    - the version of `version.md`, and the right platform;
>    - a non-empty, valid list of generated files;
>    - the declared local artifacts present.
> 3. Check the size and SHA-256 of the local artifacts actually sent against the candidate.
> 4. Validate the same files that are published.
> 5. Refuse in each of these cases:
>    - a generator error, or a generator that found no artifact;
>    - a missing, invalid or old receipt;
>    - a residual manifest, or one changed after the generation;
>    - a different version;
>    - a missing file, a size or checksum mismatch, or a local artifact other than the declared one.
> 6. Refuse before the first upload, including the GitHub Release attachment.
> 7. Give a clear diagnosis, with what to do: regenerate the manifest or rebuild the package.
> 8. Keep local builds without `--publish`.
> 9. Keep the legitimate publish of a single platform and the same-version merge.
> 10. Keep `SHVIA_PUBLISH_SEM_MESCLAR=1` for the merge, never as a way around integrity.
> 11. Keep the preview and the mandatory check independent.
> 12. A failure of the preview's copy alone must not invalidate a proved candidate.
> 13. Keep the signature, notarization, key, checksum and reuse checks.
> 14. Do not require local files of other platforms kept by the merge.
> 15. Review failures under `set -euo pipefail`.
> 16. Update the docs and the CHANGELOG.
>
> Continue on #288 if it is still open, otherwise check the updated master and open a draft successor, keeping the
> history of the earlier rounds. Tests are for the batch: implementation and
> static review only, no suites, simulators, builds or publishes, no waiting for CI. Add scenarios 16 to 27. Update this
> record, keeping the first two rounds, with the items listed in the request. Commit, push, keep the draft without
> `land`, in English (US). No merge, deploy, release, tag or publish, and do not change the artifact.

### The policy change

Until 1.46.15 nothing about the manifest's provenance stopped a publish: the preview only informed, and `publish_release`
sent whatever `release.json` listed. From 1.46.17 a publish is **refused** when release.json cannot be proved to be
this run's manifest, or when the files that would go up are not the ones it declares. This is the owner's decision of
07/12/2026. The partial-publish policy is unchanged: a valid new manifest that drops a platform still goes up, with the
preview's 🔴 alert.

### Diagnosis and risks found

- **A leftover could be uploaded.** The second round's pre-existing risk: after a failed or empty generation,
  `publish_release` sent the `release.json` it found. On a same-version retry it uploaded the current bundle next to the
  published sha256 and signatures.
- **The upload list was not the checked list.** `publish_release` found each declared file with `find … -print -quit`
  (the first match, silently) and sent it as it was. Nothing compared its size or sha256 with `release.json` before the
  upload. The public-URL check after the upload covered one signed artifact, and only once the server already served it.
- **A window between check and upload.** Even a check in place would leave the whole `scp` (with its password prompt)
  for a file to change on disk before it is read.
- **`--check-publish` alone would not be enough.** A valid receipt proves the manifest, not the bundle: a package
  rebuilt after the generation would still mismatch its manifest.

### Implementation (1.46.17)

- **`scripts/publish-impact.mjs`, `checkCandidate` (shared with the preview):**
  - the receipt's `files` must be a non-empty list of distinct names;
  - the receipt's `platform` must be this machine's.

  The preview and the check use these rules from one place.
- **`publish-impact.mjs --check-publish`:** `checkCandidate` with `verify: true` and the generator's exit code (absent =
  refused). It prints «✔ release.json is this run's manifest …», or refuses (exit 3) with `PUBLISH REFUSED`, the reason,
  what to do per kind and «Nothing was sent».
- **`publish-impact.mjs --stage-publish <dir>`:**
  - the same check, then `verifyLocalArtifacts`. Each artifact of this platform must be found exactly once in the bundle
    (`findInBundle`, the old `find -maxdepth 3 -type f -name` rule), with its size and sha256 (`hashFile`, 1 MiB
    pieces), and with its `.sha256` file agreeing;
  - then `stageForPublish`. The directory must be under `src-tauri/target`. It is emptied, each file is copied and
    hashed again, and `release.json` is written from the checked bytes and hashed against the receipt;
  - it prints the staged paths, one per line, and removes partial copies on a refusal;
  - any unexpected error is a refusal too.
- **`build-local.sh`, `publish_release`:**
  - first `--check-publish`;
  - then the existing checks (Mac slices, anna, Apple signature, keys);
  - then `--stage-publish "$PUBLISH_STAGE"`, whose paths become `arquivos`, plus the pacman database files as before;
  - then the one `scp "${arquivos[@]}" "$PUBLISH_DEST"` (release.json is the last staged path), and `PUBLICADOS` is
    that list for the GitHub Release step.

  The `find` loop and its «AUSENTES» message are replaced by the staging. The main flow removes the stage directory
  after the GitHub Release step. `PUBLISH_STAGE` is `src-tauri/target/publish-stage`.
- **Preview wording:** an undetermined candidate now says the integrity check refuses it; a valid one says partial
  publishes are allowed and the upload still has to pass the integrity check.
- **Docs:** `build-local.sh` header, `docs/build.md` (a 1.46.17 paragraph after the 1.46.15 one), `CHANGELOG.md`
  (1.46.17), version 1.46.17.

### Files modified in this round

| File | Change | Static evidence |
|---|---|---|
| `scripts/publish-impact.mjs` | receipt `files`/`platform` in `checkCandidate`; `hashFile`, `findInBundle`, `verifyLocalArtifacts`, `stageForPublish`, `refuse`, `publishGuard`; two CLI modes; preview wording | `node --check`; each refusal path read; stdout carries only staged paths, every message goes to stderr |
| `build-local.sh` | `publish_release`: check first, staged list before the `scp`; `PUBLISH_STAGE`; cleanup after `[f121]`; header | `bash -n`; `verify_macos_anna \|\| return 1` still precedes the literal `scp "${arquivos[@]}"` that `prova-empacota-sem-anna.mjs` reads; every new command is in an `if` condition |
| `docs/build.md`, `CHANGELOG.md` | the 1.46.17 rules | read in place |
| `version.md` and the synced files | 1.46.17 | `sync-version --verificar`: 6 carriers agree |
| this file, `.continue/README.md` | third round, scenarios 16 to 27 | read in place |

`scripts/release-manifest.mjs` did not change in this round: its receipt already carries what the check needs. Not run,
by the request: suites, rulers, simulators, builds, publishes, the scripts on sample files. `shellcheck` is not
installed here.

### What blocks a publish (from 1.46.17)

Each one refuses in `publish_release`, before the `scp` and the GitHub Release step:

- the generator exited non-zero, or its exit code is unknown;
- the generator found no artifact (receipt `no-artifacts`);
- no receipt, an unreadable one, another run's (`run_id`), a status other than `ok`, an empty or invalid `files` list,
  or another platform;
- `release.json` unreadable, not this run's bytes (a leftover, the published copy, a later change), not valid JSON,
  without a semver version or platforms, another version than `version.md`'s, without this platform's artifacts,
  with an incomplete entry, or without one of this build's files;
- a declared file of this platform missing from the bundle, or found more than once;
- its size or sha256 not the declared one, or its `.sha256` file stating another hash or name;
- a file that changes while it is copied for the upload, or a staged `release.json` that is not the generated one;
- a stage directory outside `src-tauri/target`, or any error inside the check.

### What stays informative only

- The preview: the platform table, the 🔴 losses (a removed platform, a removed format, an older version), «already
  absent», and «the impact could not be determined».
- The published side not read, or its copy impossible to keep (`guarda_copia_do_publicado`): a warning, never a refusal.
- `SHVIA_PUBLISH_SEM_MESCLAR=1`: it replaces instead of merging. It never waives the check.

### Compatibility

- **Kept:**
  - local builds without `--publish`: `publish_release` is not called;
  - the reuse path: D9 always runs, so a reused bundle gets a fresh receipt of this run (scenario 27);
  - a single-platform publish, and the same-version merge: other platforms' entries are not looked for (scenarios 23
    and 24);
  - the Mac slice, anna, Apple signature and notarization, and key checks, in the same order;
  - the post-upload public-URL check;
  - `release.json`'s format and the `.sha256` files;
  - the pacman database files, sent as before, outside the manifest.
- **Stricter:**
  - a file found twice under the bundle is refused (it used to be the first `find` match);
  - a `.sha256` file that disagrees is refused;
  - a same-platform entry kept from another machine must be in this bundle with the declared bytes (it used to be sent
    as found).
- **Different:** the files reach the server and the GitHub Release from `src-tauri/target/publish-stage`, under the
  same names. Scenario 7's «same file list» means the same names from that directory.

### Remaining risks

- **Disk.** The stage directory holds a second copy of this platform's packages (hundreds of MB) until the GitHub
  Release step ends, or until the next publish when a step fails.
- **Time.** Each package is hashed twice (bundle and copy) and copied once: seconds per publish.
- **The rules are copied, not shared, with the server.** The preview copies the server's offer rule, and this check
  copies the merge format. A change in `release-manifest.mjs`'s output needs this script to follow, and scenario 15
  covers the server side only.
- **The receipt is not a signature.** Someone who edits `release.json` and recomputes its sha256 into a receipt with
  this run's id passes. The check protects against leftovers and accidents, not against an attacker on the build
  machine.
- **The pacman database files are not in the manifest** and are not checked. As before, they go up as found.
- **Linux is still not offered an update.** Recovering it depends on the owner's publish decision on card P1
  «publicar-linux».

### Complete test batch (27 scenarios)

The scenarios are detailed in *Script for the test batch* above.

| # | Scenario | Round |
|---|---|---|
| 1 | 1.46.2 Mac and Linux → 1.46.7 Mac only: the Linux loss | 1 |
| 2 | Windows previously absent is not a loss | 1 |
| 3 | A second 1.46.7 publish from Linux keeps the Mac | 1 |
| 4 | First publish, nothing published | 1 |
| 5 | The remote manifest cannot be read | 1 |
| 6 | Several formats of one platform | 1 |
| 7 | Compatibility with signing and publishing | 1 |
| 8 | The generator fails with an earlier release.json present | 2 |
| 9 | The generator exits 0 without artifacts | 2 |
| 10 | The candidate's version is not version.md's | 2 |
| 11 | An invalid or incomplete candidate | 2 |
| 12 | The auxiliary copy cannot be written | 2 |
| 13 | A new attempt after a failed generation | 2 |
| 14 | A legitimate same-version candidate with several platforms | 2 |
| 15 | `offer()` and `impact()` against the server's rule | review of #287 |
| 16 | An old same-version manifest with new local artifacts | 3 |
| 17 | A residual manifest after a generator failure | 3 |
| 18 | A receipt of another run | 3 |
| 19 | The manifest changed after the generation | 3 |
| 20 | An artifact changed after the generation | 3 |
| 21 | A size or SHA-256 mismatch | 3 |
| 22 | `SHVIA_PUBLISH_SEM_MESCLAR=1` with an invalid candidate | 3 |
| 23 | A legitimate partial publish with a valid candidate | 3 |
| 24 | A legitimate same-version merge between Mac and Linux | 3 |
| 25 | The preview's copy unavailable, with a valid candidate | 3 |
| 26 | Zero uploads in every refused case | 3 |
| 27 | A legitimate reuse with a fresh manifest | 3 |

### History of branches, commits and pull requests

| When (07/12/2026) | Branch | Commit | Version | Pull request |
|---|---|---|---|---|
| 1st round | `feat/publish-impact-preview` | `ec03b70` | 1.46.14 | #287, merged as `97f7722` at 12:14 UTC; Release 1.46.14 |
| review of #287, by shvia-desktop-2 | same branch, recreated on GitHub after the merge deleted it | `e88f8cf` | (labelled 1.46.14) | carried by #288 |
| 2nd round | same branch | `884af66` | 1.46.15 | #288, draft |
| 2nd round, record | same branch | `80f6329` | 1.46.15 | #288 |
| 2nd round lands | — | merge `e527326` | 1.46.15 | #288 merged at 12:29:20 UTC, while the third round was being written; Release 1.46.15 at 12:29:42 UTC; the branch was deleted on GitHub |
| 3rd round | `feat/publish-integrity-guard`, cut from master `e527326` (the same tree as `80f6329`) | `83dd73d`, then the commit that names #290 here | 1.46.17 (1.46.16 is held by #289, `fix/folder-grant-persistence`, opened at 12:26 UTC) | **#290**, draft successor of #288, no `land` |

### Suggested text for the panel card (third round, in Portuguese)

> **Prévia e trava do publish: 1.46.14 (#287) e 1.46.15 (#288) no master; 1.46.17 no #290, em rascunho, validação pendente.**
> Antes de qualquer upload, o `./build-local.sh --publish` mostra, por plataforma e por formato, o que cada uma perde.
> Desde a 1.46.17 ele RECUSA o publish quando não consegue provar que o `release.json` é o desta geração ou quando os
> arquivos a enviar não batem com ele em tamanho e sha256. Nesse caso nada vai para o servidor nem para a Release do
> GitHub. Publicação parcial com manifesto válido continua permitida, com o alerta em 🔴. **O Linux continua sem
> atualização: a recuperação depende da sua decisão de publicação neste cartão.**

## Fourth round (07/12/2026): a pending GitHub Release attachment can be finished later

**Request (07/12/2026, from the owner, translated from Portuguese):**

> Fix the recovery of the installers' attachment to the GitHub Release. If the upload to the server succeeded and only
> the attachment failed, I want to finish that step later, with the same files, without rebuilding or repeating the scp.
> #290 is in master at 330203e8. Read this record, check master and the open PRs so as not to duplicate work, and
> follow PUBLICADOS from `publish_release` to `anexa_na_release_do_github` and the final cleanup in `build-local.sh`.
>
> Implement the smallest fix for these cases:
> - when the attachment succeeds, release that run's temporary copies;
> - when gh is missing, the Release does not exist yet, or the upload fails, keep the needed files in a folder of that
>   run's own, which another publish attempt cannot remove or replace;
> - show which version is pending, where the files are, and the exact command to attach them. It must work from another
>   directory and with spaces in the paths, and resume only the GitHub attachment;
> - keep the result honest for the operator (the server upload is done, the attachment is pending), the integrity
>   checks of #290, and partial publishes. The Linux recovery stays outside this front.
>
> Tests are left for the batch: add the success case, the three failures, and a second run while the first is still
> pending. No build, suite or real publish this round. Draft PR, no land, merge, tag, release or deploy. Save the
> response in the same P1 record, with the previous and the new behaviour, what was checked by reading and what is left
> for the batch. English (US) in the repository and on GitHub.

### Checked before changing anything

- **Master and PRs:** master is `330203e` (#290 merged, 1.46.17). The only open PRs are Dependabot's #285 and #286.
  Nothing else touches the attachment.
- **The path of `PUBLICADOS`, by reading `build-local.sh`:**
  - `publish_release` sets it to the paths `publish-impact.mjs --stage-publish` printed (the checked copies in
    `src-tauri/target/publish-stage`, `release.json` last), plus the pacman database files from the bundle, then
    `scp`s them;
  - the main flow calls `anexa_na_release_do_github "$version" "${PUBLICADOS[@]}" >/dev/null`;
  - then it runs `rm -rf "$PUBLISH_STAGE"` whatever happened.
- **`anexa_na_release_do_github`:** returns 0 always and prints its verdict as the last stdout line (`anexado`,
  `sem-gh`, `sem-release`, `falhou`). On the three failures it printed `gh release upload $versao $* --clobber`.
- **`scripts/prova-anexa-na-release.mjs`:** cuts the function out and checks the verdicts and the `gh` calls (upload
  arguments; no upload without a Release), not the messages.

### Behaviour before (1.46.17)

- **The verdict was thrown away** (`>/dev/null`), so the flow could not tell success from failure.
- **The copies were removed either way.** The printed hand command named relative, unquoted paths inside
  `publish-stage`, removed a line later.
  - It pointed at files that no longer existed.
  - It worked only from the repository root and broke on spaces.
  - Without `--repo`, it also needed the repository as the current directory.
- **The next publish empties `publish-stage` anyway** (`stageForPublish`). Finishing the attachment meant another build
  and another `scp`.

### Behaviour now (1.46.18)

> **Superseded in part by the fifth round (1.46.19):** the printed command is no longer `gh release upload … --clobber`, which
> could overwrite another platform's later attachment, but `node <folder>/attach-pending.mjs`. The rest stands.

- The main flow keeps the verdict (`… | tail -n 1`, empty if the call failed).
- **`anexado`:** `rm -rf "$PUBLISH_STAGE"`, as before.
- **Anything else:** `guarda_anexo_pendente "$version" "$verdict" "${PUBLICADOS[@]}"`.
  - **Where the files go.** It moves `publish-stage` to
    `src-tauri/target/release-attach-pending/<version>-<MANIFEST_RUN_ID>/` (one rename; a suffix if the name exists) and
    copies the pacman database files there.
  - **What it prints:**
    - that the server publish is complete and only the attachment is pending, with the reason (no `gh`, no Release yet,
      failed upload, or no result);
    - the folder, and the number of files kept, plus any file it could not keep;
    - the command, built with `printf %q`: `gh release upload <version> <absolute paths> --clobber --repo <owner/repo>`,
      with the repository parsed from `origin` (`git@github.com:`, `ssh://git@github.com/` or `https://github.com/`).
      When `origin` is not a GitHub URL, the command has no `--repo` and the notice says to run it in the repository;
    - a note for «no Release yet» (run it once the Release exists) and for «no gh» (install and log in);
    - the `rm -rf` of the folder for after success.
  - **If the folder cannot be made or the move fails,** it says the files are still in `publish-stage`, that the next
    publish empties it, and to copy them elsewhere.
  - It sets `ANEXO_PENDENTE`. After the timing table the run prints «Server publish complete; GitHub Release attachment
    PENDING for <version> (<folder>)», pointing at the command above.
- **`anexa_na_release_do_github`:** the same verdicts and `gh` calls. It no longer prints its own hand command, since
  the files move.

### Why nothing else removes or replaces the kept folder

- `publish-impact.mjs --stage-publish` removes only its own directory, `publish-stage`.
- `build-local.sh` removes only `src-tauri/target/release/bundle` and `src-tauri/target/<target>/release/bundle`. This
  was checked by a search for `rm -rf … target`, `rmSync(… target` and `cargo clean` in `*.sh`, `*.mjs` and `*.ps1`.
- `MANIFEST_RUN_ID` (seconds, PID, `$RANDOM`) is new for each run. A second run whose attachment also fails gets a
  folder of its own, and the first stays.
- Only a manual `cargo clean` or `rm` removes it. The notice prints the `rm -rf` to run once attached.

### Checked by reading, and what was not run

- **The ruler's contract is kept.** `anexa_na_release_do_github` keeps its verdicts, its `gh release view` before any
  upload, and the upload arguments `release upload <version> <files…> --clobber`. The new function comes after it, so
  the block `prova-anexa-na-release.mjs` cuts out (from the function to its first lone `}`) still holds only the
  function.
- **`set -euo pipefail`.**
  - Every command in `guarda_anexo_pendente` is an `if`/`&&` condition, an assignment ending in `|| true`, or an
    `echo`.
  - Arrays are expanded only when non-empty, since bash 3.2 on macOS treats `"${arr[@]}"` of an empty array as unbound
    under `set -u`.
  - The verdict capture ends in `|| _veredito_anexo=""`.
- **Honesty.** The function runs only after `publish_release` returned 0, so after the `scp` and the public-URL check.
  «The server publish is COMPLETE» is therefore true when it prints. The exit status stays 0.
- **Unchanged:** the 1.46.17 integrity checks (`--check-publish`, `--stage-publish`, the staged `scp` list) and partial
  publishes.
- **Not run:**
  - `bash -n build-local.sh`, `shellcheck` and `prova:anexa`. A privacy plugin of this session refused every shell
    command that names `build-local.sh`, so the file was read and edited with the editor only;
  - no build, suite, ruler or publish, by the request.

### Scenarios for the test batch (28 to 32)

Drive the end of the main flow, with `publish_release` replaced by a stand-in that fills `publish-stage` and
`PUBLICADOS`, or the whole `--publish` with `scp` and `gh` stand-ins, under `set -euo pipefail`.

28. **Attached.** `gh` stand-in: `release view` 0, `release upload` 0.
    - Expected: the verdict `anexado`; `publish-stage` removed; no `release-attach-pending/` entry for this run; no
      pending notice after the timing table; exit 0.
29. **No `gh`.** `GH_BIN` pointing at nothing.
    - Expected: the verdict `sem-gh`; `publish-stage` gone; `release-attach-pending/<version>-<run id>/` holds every
      staged file (artifacts, `.sha256`, `release.json`) plus the pacman database files, byte for byte.
    - Expected: the notice says the server publish is complete and «gh is not installed», with «Install gh and log in
      first». The command lists those absolute paths and `--repo samirhvbr/shvia-desktop`.
    - Run that command with a `gh` stand-in from `/tmp`, and with the repository moved to a path with spaces: it must
      attach exactly those files and nothing else. Exit 0, and the reminder after the timing table.
30. **No Release yet.** `release view` 1.
    - Expected: the verdict `sem-release`; no `release upload` call; files kept as in 29; the notice says «Run it once
      the Release <version> exists».
31. **The upload fails.** `release upload` 1.
    - Expected: the verdict `falhou`; one upload call; files kept as in 29; «the upload to the Release failed»; the
      command, run later with `release upload` 0, succeeds with the same files.
32. **A second run while the first is still pending.** Run 29, then a second publish (a new run id) whose attachment
    also fails, then a third whose attachment succeeds.
    - Expected: the second run's `--stage-publish` empties only `publish-stage`, and the first pending folder is
      untouched, byte for byte. The second failure creates its own folder.
    - Expected: the third success removes only its own `publish-stage`, and both pending folders remain.
    - Each notice names its own folder and command.
    - Variants: a pending folder that cannot be made (`src-tauri/target/release-attach-pending` read-only) prints that
      the files are still in `publish-stage` and that the next publish empties it, with exit 0; a pacman database file
      that cannot be copied is listed as NOT kept.

### Pending

- The batch: scenarios 1 to 32.
- `bash -n`, `shellcheck` (not installed here) and `prova:anexa` on this version.
- **Linux is still not offered an update; recovering it depends on the owner's publish decision.** It is outside this
  front.

## Fifth round (07/12/2026): the recovery never overwrites what the Release already has

### Request (07/12/2026, from the owner, translated from Portuguese)

> Continue #291, branch `fix/release-attach-recovery`; the last head checked was `ad5e1161`. Check the remote and read
> the «Fourth round» section of this record.
>
> Fix only the manual recovery of pending attachments. I want to run the command printed by the publish days later,
> without destroying what another platform already attached to the same Release. Keep the normal publish flow and the
> checks of #290.
>
> Main case: the Mac finishes the upload to the server, but its GitHub attachment stays pending. Later Linux attaches
> to the same version a release.json that already includes Mac and Linux. When the Mac's pending attachment is
> resumed, the more complete manifest must stay intact. A Mac installer still missing can be attached.
>
> Replace the command with a general `--clobber` by a recovery that checks the repository, the tag and each file of the
> pending folder:
> - attach the missing ones without overwriting;
> - skip those already present with identical content;
> - if the same name has different content, or equality cannot be checked, keep the remote and report exactly what
>   stayed pending. This applies to release.json too;
> - if another process attaches the file between the query and the upload, check again without forcing a replacement.
>
> The operator must be able to repeat the recovery after a partial failure, from another directory and with spaces in
> the path. Do not delete the folder or announce completion while items are unresolved. The command must never
> rebuild, repeat the scp, create a tag or publish a Release.
>
> Leave tests for the batch: no build, suite or real upload. Add to this record the scenarios from 33 on: a later
> manifest with Mac and Linux, an identical file already attached, the same name with different content, a resumed
> partial upload, and a concurrent attach. For each, record what must be on GitHub, in the local folder and in the
> message to the operator. Keep explicit the checks that have not run yet, including `bash -n`, `shellcheck` and
> `prova:anexa`. Save the request and the full response here. Commit and push on #291, in English (US); keep the draft,
> with no `land`, merge, tag, release, deploy or artifact change. The Linux distribution's recovery stays outside this
> round.

### Checked before changing anything

- **At the start, #291 was still open:** a draft at `ad5e116`, the same as the remote branch, with master at
  `330203e`. **It was merged at 13:14:50 UTC while this round was written** (merge `50acbcc`, Release 1.46.18 at
  13:15:03 UTC), and its branch was deleted. So this round could not go on #291. Following the owner's earlier choice
  for this situation (a successor draft), it became **1.46.19** in draft **#292**, on `fix/release-attach-no-clobber`, cut from master
  `50acbcc` (the same tree as `ad5e116`). The released 1.46.18 CHANGELOG entry is left as it was released, and
  1.46.19 has its own.
- **The fourth round's command could overwrite another platform's attachment.** It printed
  `gh release upload <version> <files> --clobber --repo <repo>`. In the main case:
  - the Mac's pending folder holds a `release.json` that lists macOS only;
  - a later Linux publish of the same version attaches a `release.json` that lists macOS and Linux (the normal flow,
    with `--clobber`);
  - running the Mac command afterwards replaced that manifest with the macOS-only one.

### What changed (1.46.19)

- **`scripts/attach-pending.mjs` (new), self-contained** (node and `gh` only, no import from the repository).
  - **`--record <folder> --version V --repo R --reason X --run-id ID -- <names>`** writes `pending.json`: schema,
    version, repository, platform, reason, run id, date, and for each file its name, size and sha256, hashed when kept.
    It copies the script into the folder.
  - **The recovery** (`node <folder>/attach-pending.mjs [--repo owner/name]`, or with the folder as an argument):
    - reads `pending.json`;
    - checks the repository (`gh api repos/<repo>` answers with that `full_name`) and the Release by tag (`gh api
      repos/<repo>/releases/tags/<version>`, with `tag_name` equal to the version). A missing Release stops with
      «STILL PENDING», exit 3, and never creates anything;
    - lists the assets page by page (`per_page=100`; gh 2.46 has no `--slurp`).
  - **For each recorded file:**
    - **LOCAL CHANGED**: the kept copy is missing, or its size or sha256 is not the recorded one. Not sent.
    - **No asset of that name:** `gh release upload <tag> <file> --repo <repo>`, **without** `--clobber`.
      - If that fails, it reads the Release again. Another process may have attached it, and then it is compared.
      - Otherwise the file is **FAILED**, saying when the Release could not be read again.
    - **An asset of that name**, compared as follows:
      - an asset not in state `uploaded` is **UNVERIFIED**;
      - another size is **KEPT REMOTE**;
      - GitHub's `digest` (`sha256:…`), when present, decides **already there** or **KEPT REMOTE**;
      - otherwise `gh release download --pattern <escaped name>` into a temporary folder, hashed here. A failure is
        **UNVERIFIED**.
    - **`release.json` kept remote** gets a note saying whether the Release's manifest has the same version and already
      lists every file of this folder's platform with the same file, size and sha256.
    - An error on one file makes that file **UNVERIFIED** and the others go on. An error anywhere else ends with «STILL
      PENDING», exit 3.
  - **After the loop:** a last listing confirms each file attached by this run with its size. If it is not there, the
    file is **UNVERIFIED**.
  - **The report:** one line per file, then:
    - with nothing pending, «All N file(s) are on the Release … with the same content» and the `rm -rf` of the folder
      (by hand), exit 0;
    - otherwise «STILL PENDING: k of N file(s): …», what to do, and exit 3.

    The folder is never deleted by the script.
- **`build-local.sh`, `guarda_anexo_pendente`:**
  - after keeping the files it runs `node scripts/attach-pending.mjs --record …`;
  - it prints `node <folder>/attach-pending.mjs`, quoted with `printf %q`, with `--repo OWNER/NAME` to fill when
    `origin` is not a GitHub URL;
  - it adds notes for «no Release yet» and «no gh», and «Remove the folder only once it reports every file on the
    Release»;
  - if the record cannot be written, it says so and tells the operator to attach by hand without `--clobber`, after
    checking the Release.
- **Unchanged:**
  - the normal flow's first attempt (`anexa_na_release_do_github`, with `--clobber`, as `prova:anexa` measures);
  - the keeping of the files and the notice after the timing table;
  - the #290 checks and partial publishes.
- **Docs and changelog:** `docs/build.md` (step 4) describes the recovery and what 1.46.18 printed instead. The
  CHANGELOG has a 1.46.19 entry.

### What the recovery never does

It calls only `gh api` (GET), `gh release download` and `gh release upload` without `--clobber`. So it never:
- builds, or sends anything to the server;
- creates a tag or a Release;
- deletes an asset, or uses `--clobber`;
- deletes the folder.

### Decisions

- **Same name, other content is pending, release.json included.** That is the rule as asked. In the main case the
  Mac's recovery therefore ends with `release.json` KEPT REMOTE and exit 3, and the note says the Release's manifest
  already lists the Mac files with the same sha256. The operator then knows nothing is missing and can remove the
  folder by hand. The script does not treat that as complete on its own.
- **The script travels with the files.** Copied into the folder, it keeps working after the worktree is removed or
  the checkout moves, and finds its folder by itself (`dirname` of the script), from any directory.
- **Equality is proved, never assumed.** Size first, then GitHub's sha256 `digest`, then a download streamed to disk.
  Any step that cannot finish is UNVERIFIED, and the remote is kept.
- **Concurrency.** There is no `--clobber`, so a name another process attached in between makes the upload fail.
  The Release is read again and the file compared.

### Remaining risks

- **Name normalisation.** GitHub can rename an asset with unusual characters. The Tauri names have none; a renamed
  one would be looked up under its original name.
- **A draft Release** is not found by tag. The recovery reports it as possibly not existing yet.
- **Download cost.** Assets without a `digest` (older uploads) are downloaded to compare: hundreds of MB, once per run.
- **An asset left half-uploaded** (state other than `uploaded`) blocks its name until someone removes it on GitHub.
  The script does not delete it.

### Scenarios for the test batch (33 to 37)

Run `attach-pending.mjs` against a `gh` stand-in (`GH_BIN`) that serves a Release with assets from a folder, logs every
call, and can fail chosen calls. Every case also checks that the log has no `--clobber`, `release create`, `release
delete`, `delete-asset` or tag operation, and that no `scp` or build ran.

33. **A later manifest with Mac and Linux.**
    - Setup: the Mac pending folder holds `ShvIA_<v>_universal.dmg`, `ShvIA.app.tar.gz`, their `.sha256` files and a
      macOS-only `release.json`. The Release has the Linux files and a `release.json` listing macOS and Linux, whose
      macOS entries are the folder's.
    - GitHub afterwards: the four Mac files attached; the Linux files and the Mac+Linux `release.json` untouched.
    - Local folder: unchanged, `pending.json` included.
    - Message: four «attached» lines; «KEPT REMOTE release.json …», with the note that the Release's release.json
      already lists this folder's 2 macos file(s) with the same sha256; «STILL PENDING: 1 of 5 file(s): release.json»;
      exit 3.
34. **An identical file already attached.** The `.dmg` is already on the Release, same bytes. Run it with a `digest`,
    and again without (download path).
    - GitHub: no upload call for it, nothing replaced.
    - Local folder: unchanged.
    - Message: «already there … identical». With every file in that state: «All N file(s) are on the Release …» and
      the `rm -rf` line, exit 0, and the folder still present.
35. **The same name with other content.** The Release's `ShvIA.app.tar.gz.sha256` (or the `.dmg`) has other bytes:
    same size with another digest, then another size.
    - GitHub: the remote file untouched, no upload or delete call for it.
    - Local folder: unchanged.
    - Message: «KEPT REMOTE … it was not overwritten», the file named in «STILL PENDING», exit 3.
    - Variants: the asset in state `starter`, or a failing download, give «UNVERIFIED … the remote was not touched».
36. **A resumed partial upload.**
    - First run: the stand-in fails the upload of the second file, and that asset stays absent. Expected: the others
      «attached», that one «FAILED», exit 3, the folder intact.
    - Second run, the same printed command, from `/tmp`, with the repository copied under a path with spaces (`/tmp/a
      b/…`): the attached ones «already there», the failed one «attached», then «All N file(s)…», exit 0.
    - GitHub: every file once, the earlier ones not re-uploaded.
37. **A concurrent attach.** The stand-in makes the asset appear between the listing and the upload, and fails the
    upload as «already exists».
    - (a) The same bytes appear: «already there», no second upload.
    - (b) Other bytes appear: «KEPT REMOTE», the remote untouched.
    - (c) The re-read fails too: «FAILED … the Release could not be read again», nothing replaced.

    In all three: exit 3 unless every file is resolved, the folder intact, and no `--clobber` in the log.

### Checked by reading, and what has not run

- `node --check scripts/attach-pending.mjs` passes. The script was read end to end after each change. Two defects
  found that way were fixed before the commit:
  - the comparison would have held a whole asset in memory (now streamed to disk);
  - a failed re-read could have broken the next files (now kept only when it succeeds).
- The `prova-anexa-na-release.mjs` contract is untouched: `anexa_na_release_do_github` did not change in this round.
- **Not run:**
  - `bash -n build-local.sh` and `shellcheck` (not installed). The privacy plugin of this session still refuses shell
    commands that name `build-local.sh`, so it was edited with the editor only;
  - `prova:anexa`;
  - the new script against any `gh`, real or stand-in;
  - scenarios 28 to 37;
  - any build, suite, ruler or upload, by the request.

### Pending

- The batch: scenarios 1 to 37. 28 to 32 belong to 1.46.18 (#291), and 33 to 37 to 1.46.19.
- `bash -n`, `shellcheck` and `prova:anexa` on this version.
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

## Sixth round (07/12/2026): exit 0 only when the final read confirms every file

### Request (07/12/2026, from the owner, translated from Portuguese)

> Continue #292, branch `fix/release-attach-no-clobber`. Check the remote head and read «Fifth round»; the reference is
> `e88b27dd`. #291 is merged. Keep other sessions' commits.
>
> Fix the final check of `scripts/attach-pending.mjs`. The operator must get exit 0 and the advice to remove the folder
> only when the recovery can confirm on the Release the content of every file recorded in `pending.json`: «attached»
> and «already there» alike. In the last listing, check each one's name, finished upload state, size and recorded
> SHA-256. Reuse the existing comparison. When GitHub gives no digest, confirm the bytes by download and hash, without
> holding the installer in memory. A file replaced by another of the same size must be detected. The confirmation holds
> for the moment of the final read.
>
> If the final listing fails, even when everything was already on the Release, exit 3. If a file disappeared, changed,
> is incomplete or cannot be compared, name it and give the reason. Keep the folder and do not suggest removing it
> while the check is inconclusive. This final step only reads: no new upload, no overwrite, no asset deleted. Keep the
> rule of another platform's more complete release.json, the normal publish and the #290 checks. The Linux
> distribution stays outside this round.
>
> Implementation and static review only; tests for the batch, with no build, suite, simulator, upload or call to a real
> Release. Add scenarios from 38 in this record: an installer replaced by another of the same size, a previously
> identical file that disappears, a failed listing when everything was already there, and the positive control with
> and without a remote digest. For each, the expected exit, the message to the operator and what happens to the folder.
> Keep the earlier pending checks explicit (`bash -n`, `shellcheck`, `prova:anexa`). Save the request and the full
> response here, keeping the five earlier rounds. English (US). Check #292 again before the push: if it is still open,
> a draft and without `land`, use it; if it was merged, do not recreate the deleted branch. No merge, tag, release,
> deploy or artifact change.

### Checked before changing anything

- **#292:** open, a draft, without labels, at `e88b27d`, the same as the remote branch. No commit from another session.
  Master is still `50acbcc`.
- **The final check of the fifth round** looked only at files this run `attached`, and only at their name and size.
  So it had three gaps:
  - a file «already there» at the start was never looked at again;
  - a file replaced by another of the same size passed;
  - a failed final listing marked only the attached files. When every file was «already there», the run still exited
    0 and suggested `rm -rf`.

### What changed (1.46.19, same version, unreleased)

- **The final confirmation in `recover()`.** After the per-file loop, one listing of the Release (read only). Then, for
  every file in state `attached` or `already there`, `compareAsset` (the existing comparison) runs on the listed asset:
  - **an asset of that name must exist.** Otherwise the file is **NOT CONFIRMED**: «it is not on the Release at the
    final read (it disappeared or was renamed)»;
  - **its upload must be finished.** `compareAsset` now requires `state` to be exactly `uploaded`: another state is
    «upload not finished», and a missing state is «GitHub does not report the asset's upload state». It used to accept
    a missing state;
  - **its size must be the recorded one, then its sha256.** GitHub's `digest` is used when present. Otherwise the
    asset is downloaded with `gh release download` into a temporary folder, hashed in 1 MiB pieces and removed, never
    held in memory. A same-size replacement therefore fails on the sha256;
  - **the result:**
    - the same content keeps the state, with «confirmed at the final read (uploaded, same size and sha256)»;
    - other content, an unfinished upload, a failed download or an error is **NOT CONFIRMED**, with the reason and
      «nothing was replaced».
- **A failed final listing** turns every `attached` and `already there` file into **UNCONFIRMED**. The run prints
  «STILL PENDING: the final listing of the Release failed (…), so nothing can be confirmed, even for files that were
  already there» and exits 3.
- **Exit 0** requires three things:
  - the final listing succeeded;
  - no file is pending;
  - the number confirmed equals the number of files in `pending.json`.

  Only then does it print «All N file(s) recorded in pending.json are confirmed on the Release …, by the final read:
  uploaded, with the recorded size and sha256» and the `rm -rf` of the folder.
- **Otherwise it exits 3** and keeps the folder. The removal by hand is mentioned only when every file left is
  **KEPT REMOTE** (other content kept on purpose, as with another platform's more complete `release.json`): never while
  a check was inconclusive, a file disappeared, an upload failed or a local copy changed.
- **The final step only reads.** It calls `gh api` (GET) and `gh release download`; never upload, `--clobber`, or
  delete. The upload, `--clobber`-free and per file, still happens only in the loop before it, as in the fifth round.
- **Docs:** the script's header, `docs/build.md` (step 4) and the 1.46.19 CHANGELOG entry state the new exit rule.

### Unchanged

- The `release.json` rule: other content under that name is **KEPT REMOTE**, never replaced, with the note on what the
  Release's manifest lists.
- The normal publish and its first attachment attempt (`anexa_na_release_do_github`).
- `guarda_anexo_pendente`, the #290 checks and partial publishes. `build-local.sh` did not change in this round.

### Checked by reading, and what has not run

- `node --check scripts/attach-pending.mjs` passes. `recover()` and `compareAsset()` were read end to end after the
  change.
- The review found one more gap, fixed before the commit: `compareAsset` treated an asset without `state` as
  uploaded.
- **Not run:**
  - the script against any `gh`, real or stand-in;
  - scenarios 28 to 44;
  - `bash -n build-local.sh` and `shellcheck` (not installed). The privacy plugin of this session refuses shell
    commands that name `build-local.sh`; that file did not change in this round;
  - `prova:anexa`;
  - any build, suite, simulator, upload or call to a real Release, by the request.

### Scenarios for the test batch (38 to 44)

The `gh` stand-in of 33 to 37 can change the Release between the per-file loop and the final listing (or between that
listing and a download), can fail the final listing alone, and can serve assets with or without `digest`. Every case
also checks that the final step makes no `release upload`, no `--clobber`, and no delete call.

38. **An installer replaced by another of the same size.**
    - Setup: every file confirmed in the loop. Before the final listing, the stand-in replaces `ShvIA_<v>_universal.dmg`
      with other bytes of the same size. Run it without `digest` (the final step downloads and hashes), and again with
      a `digest` of the new bytes.
    - Expected exit: 3.
    - Message: «NOT CONFIRMED ShvIA_<v>_universal.dmg — at the final read the Release has other content under this name
      (its sha256 on the Release differs); nothing was replaced», then «STILL PENDING: 1 of N file(s): …». No `rm -rf`
      and no removal hint.
    - Folder: intact.
39. **A file identical at first that disappears.**
    - Setup: the `.sha256` of the `.dmg` is «already there» in the loop; the stand-in removes it before the final
      listing.
    - Expected exit: 3.
    - Message: «NOT CONFIRMED … — it is not on the Release at the final read (it disappeared or was renamed)», and «STILL
      PENDING» naming it. No re-upload in this run, no removal hint.
    - Folder: intact. A second run uploads it again in the loop and, confirmed, exits 0.
40. **The final listing fails when everything was already there.**
    - Setup: every file «already there» in the loop; the stand-in fails the final `releases/<id>/assets` call.
    - Expected exit: 3.
    - Message: every file «UNCONFIRMED — the final listing of the Release failed (…)», then «STILL PENDING: the final
      listing of the Release failed (…), so nothing can be confirmed, even for files that were already there». No
      `rm -rf`.
    - Folder: intact.
41. **Positive control, with a remote digest.**
    - Setup: some files attached in the loop, the others already there. The final listing serves each with `state:
      uploaded`, its size and `digest: sha256:<recorded>`.
    - Expected exit: 0. No `release download` call in the final step.
    - Message: each line «confirmed at the final read …», then «All N file(s) recorded in pending.json are confirmed …»
      and «can be removed by hand: rm -rf '<folder>'».
    - Folder: still present; the script never deletes it.
42. **Positive control, without a remote digest.**
    - Setup: as 41, with no `digest` field.
    - Expected exit: 0, with one `release download` per file in the final step.
    - Every temporary `attach-pending-*` folder is removed afterwards. Run with a 300 MB asset under `node
      --max-old-space-size=64` to show the installer is never held in memory.
    - Message and folder: as in 41.
43. **An unfinished or unreported upload state at the final read.**
    - Setup: an asset in state `starter`, or without `state`.
    - Expected exit: 3.
    - Message: «NOT CONFIRMED … at the final read the asset is in state "starter" (upload not finished)», or «… GitHub
      does not report the asset's upload state». No removal hint.
    - Folder: intact.
44. **Only content kept on purpose is left.** The main case of 33: the Mac files confirmed at the final read, and
    `release.json` KEPT REMOTE (the Linux manifest that lists macOS and Linux).
    - Expected exit: 3.
    - Message: «STILL PENDING: 1 of 5 file(s): release.json», and the hint that the folder can be removed by hand if the
      Release's copies are the ones to keep.
    - Folder: intact. The same run with one Mac file NOT CONFIRMED prints no hint.

### Pending

- The batch: scenarios 1 to 44. 33 to 44 belong to #292 (1.46.19).
- `bash -n build-local.sh`, `shellcheck` and `prova:anexa`, still not run (see the fourth and fifth rounds).
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

## Seventh round (07/12/2026): the record names every file sent, kept or not

### Request (07/12/2026, from the owner, translated from Portuguese)

> Open a draft successor PR in shvia-desktop to fix the preparation of the pending-attachment folder. #292 is merged
> into master at 16539287, version 1.46.19. Check master and whether a PR for this fix exists; if not, use a new branch
> and the next free version. Do not recreate #292's branch. Read «Sixth round».
>
> The case: three files went to the server and should be attached to the GitHub Release. The attachment stays pending.
> When the recovery folder is prepared, two files are kept and the copy of the third fails. Days later the operator
> runs the printed command. They must see which the third file is and why it is still pending, even if the other two
> are already confirmed on GitHub.
>
> Follow PUBLICADOS to `guarda_anexo_pendente` and the `--record` mode of `scripts/attach-pending.mjs`.
> - Make the record keep the full expected list, telling intact copies from those missing or incomplete. Do not accept
>   a partial copy as valid.
> - Record size and SHA-256 when there is a trusted reference. When that reference is missing, make the limitation
>   explicit. Finding a file of the same name does not prove equality.
> - The recovery can finish the verifiable items without overwriting anything. While an item is unconfirmed, it must
>   name it, tell the operator how to proceed, exit 3 and keep the folder without suggesting its removal.
> - Also cover a folder that was created while no file could be kept.
> - Keep the old 1.46.19 records readable, and document that they cannot rebuild omitted names.
> - Keep #292's final confirmation, the more complete release.json rule and the normal publish flow. The Linux
>   distribution stays outside this round.
>
> Implementation and static review; tests for the batch, with no build, suite, simulator or real upload. Add scenarios
> from 45 in this record, keeping the 44 earlier ones: a partial copy, no copy kept, a new attempt after putting a
> verifiable file back, and reading an old record. For each, the folder's content, what may change on the Release, the
> message and the exit code. Keep the pending checks listed, including `bash -n`, `shellcheck` and `prova:anexa`. Save
> the request and the full response here and update the index. English (US). Commit and push on the draft successor,
> with no `land`, merge, tag, release, deploy or artifact change.

### Checked before changing anything

- **Master and PRs:** master `1653928` (#292 merged, 1.46.19). Open PRs are only Dependabot's #285 and #286, so nothing
  covers this fix. The next free version is 1.46.20.
- **New branch:** `fix/pending-attach-record`, from master, in a new worktree. #292's branch was not recreated, and the
  previous worktree (clean, already in master) was removed.
- **The path of `PUBLICADOS`, by reading:**
  - `publish_release` fills it with the checked copies from `--stage-publish` plus the pacman database files;
  - the main flow passes it to `anexa_na_release_do_github`, then, unless attached, to `guarda_anexo_pendente`;
  - that function moved `publish-stage` into the folder, copied the rest with `cp -p`, and built `guardados` and
    `faltam`;
  - it passed only the `guardados` names to `attach-pending.mjs --record`, which hashed those kept copies into
    `pending.json` (`schema: 1`, `files`).
- **The defect:** a failed copy was printed once («NOT kept: …») and left out of the record. Days later the recovery
  confirmed the files it knew and exited 0. A `cp` that failed half way left a partial file in the folder. When the
  stage could not be moved, the function reported no folder, and it never handled a folder with nothing kept.

### What changed (1.46.20)

- **`attach-pending.mjs --record` keeps and records in one step.**
  - **Its inputs:** the folder; version, repository, reason and run id; `--stage` (publish-stage); `--manifest` (the
    checked `release.json` in it); `--receipt` (this run's generation receipt); and, after `--`, every path of
    `PUBLICADOS`.
  - **`references()`** trusts the manifest only when its sha256 is the receipt's, and the receipt is this run's. From
    it come:
    - `release.json` itself (its sha256 and size);
    - this platform's artifacts (size and sha256 as declared);
    - each artifact's `.sha256` file: its exact bytes are `<sha256>  <name>` and a newline, so its size and sha256 are
      known.

    Anything else has no reference, and every reason a reference is missing goes to `reference_limits`.
  - **The folder** is created exclusively. When that fails: exit 4, nothing kept, no record.
  - **Each path is kept:** a file inside the stage is renamed into the folder (with a copy as fallback), anything else
    copied. Then it gets a status:
    - **`kept`**: it matches its reference (size and sha256);
    - **`incomplete`**: it does not match, or cannot be checked; the copy is removed;
    - **`missing`**: the copy failed, with the reason; any partial file is removed;
    - **`kept-unreferenced`**: no reference. `kept_size` and `kept_sha256` are recorded, with the note that they are
      no proof of what was sent.

    Each file gets one line in the publish output: «kept and checked», «kept, NO reference», «NOT kept (incomplete)»
    or «NOT kept».
  - **`pending.json`, schema 2:** version, repository, platform, reason, run id, date, `reference_limits` and
    `expected`. Each entry has the name, status, reference kind, size, sha256 (null without a reference), source and
    note. With the record written, it copies the script there and exits 0, even when nothing was kept. A record that
    cannot be written exits 5.
- **`build-local.sh`, `guarda_anexo_pendente`:**
  - it no longer moves or copies files itself. It prints the pending notice, creates the base folder, and calls
    `--record` with every `PUBLICADOS` path (`… || rc=$?`, safe under `set -euo pipefail`);
  - **exit 4:** it lists every file that went to the server and is not on the Release, with its current path, and
    says the checked copies are emptied by the next publish;
  - **exit 5 or any other failure:** it says the record is missing and lists the expected names;
  - **exit 0:** the folder and the command, as before, plus «It names every file it cannot confirm, including any NOT
    kept above».
- **`attach-pending.mjs`, the recovery:**
  - it reads `expected` (schema 2) or `files` (schema 1, mapped to kept files whose reference is the 1.46.19 kept-copy
    hash);
  - the header counts expected and kept files and prints every `reference_limits` entry;
  - **without a reference:** **UNVERIFIABLE**. The file is never uploaded or confirmed. The report gives the kept copy's
    size and sha256 when it exists, and tells the operator to compare it by hand with the server's copy and attach it
    without `--clobber`;
  - **with a reference but no matching local copy:** it is never sent.
    - The Release already has it with the recorded size and sha256: «already there — identical to the recorded
      reference (no local copy needed)», then the final confirmation as usual.
    - Other content: **KEPT REMOTE**.
    - Cannot compare: **UNVERIFIED**.
    - Absent: **NOT KEPT**, with why, the size and sha256 to put back, and the source path.
  - **otherwise** as in #292: an upload without `--clobber`, the comparison, and the final read-only confirmation of
    every `attached` and `already there` file;
  - **exit 0** requires every expected entry confirmed. With a schema 1 record, the success message repeats the
    limitation and conditions the `rm -rf` on checking that day's output;
  - **any other outcome is exit 3.** The pending lines name each file, then explain NOT KEPT (put it back) and
    UNVERIFIABLE (by hand). The removal hint still appears only when every file left is KEPT REMOTE.
- **Docs:** the script's header, `docs/build.md` (step 4) and the 1.46.20 CHANGELOG entry.

### Unchanged

- #292's final read-only confirmation (name, `uploaded`, size, sha256; a failed listing is exit 3).
- The KEPT REMOTE rule for another platform's more complete `release.json`, and its note.
- The normal publish, its first attachment attempt (`anexa_na_release_do_github`, measured by `prova:anexa`) and the
  #290 checks.

### Checked by reading, and what has not run

- `node --check scripts/attach-pending.mjs` passes. `record()`, `references()` and `recover()` were read after the
  change. `isSha` and `sha256Of` are module-level, defined before any call.
- `guarda_anexo_pendente` was read in the editor. Every new command is an `if` condition, `… || rc=$?`, or an `echo`;
  `"$@"` is never empty there.
- **Not run:**
  - `bash -n build-local.sh` and `shellcheck` (not installed). The privacy plugin of this session still refuses shell
    commands that name `build-local.sh`, and in this round it also refused one shell command that edited
    `attach-pending.mjs`, for no reason it stated. Both files were edited with the editor;
  - `prova:anexa`;
  - either script against any `gh`, real or stand-in;
  - scenarios 28 to 50;
  - any build, suite, simulator or upload, by the request.

### Scenarios for the test batch (45 to 50)

Use made-up files in a stage directory, a `release.json` and a generation receipt that match (or not, on purpose), and
the `gh` stand-in of 33 to 44. Every case also checks that no `--clobber`, delete, tag or Release call is made.

45. **A partial copy.**
    - Setup: three files sent, `release.json`, `X.AppImage` and `X.deb`, all with references. The copy of `X.deb`
      fails: an unreadable source, or a stand-in copy that writes half and throws.
    - **Folder:** `release.json` and `X.AppImage`, but no `X.deb` and no partial file, plus `pending.json` (three
      `expected` entries, `X.deb` `missing` with the error, its size and sha256 from the manifest) and
      `attach-pending.mjs`.
    - **Publish message:** two «kept and checked» lines, «NOT kept X.deb — it could not be kept (…)», then the
      folder and the command.
    - **Recovery, `X.deb` absent from the Release:**
      - Release: `release.json` and `X.AppImage` attached, or confirmed if already there; nothing for `X.deb`.
      - Message: two confirmed lines, then «NOT KEPT X.deb — it was not kept when the attachment became pending (…).
        Put the file back in this folder (N bytes, sha256 …; it came from …) and run this command again», and «STILL
        PENDING: 1 of 3 file(s): X.deb». No removal hint.
      - Exit 3.
    - **Variant:** `X.deb` already on the Release with the recorded bytes, attached by hand. «already there —
      identical to the recorded reference (no local copy needed)», confirmed at the final read, exit 0 with the
      `rm -rf`.
46. **Nothing kept.**
    - (a) **The folder is created, and every copy fails.**
      - Folder: only `pending.json` (three `missing` entries) and `attach-pending.mjs`.
      - Publish message: three «NOT kept» lines, the folder and the command.
      - Recovery: three NOT KEPT lines (unless the Release already has them with the recorded bytes), «STILL PENDING:
        3 of 3», exit 3. Nothing is uploaded.
    - (b) **The folder cannot be created** (the base read-only):
      - `--record` exits 4. The publish message says «could not be created, and NO file was kept» and lists the three
        names with their current paths.
      - No command, `ANEXO_PENDENTE` «nothing kept», exit 0 of the publish (the server part succeeded).
    - (c) **The record cannot be written:**
      - exit 5. The message says the record is missing and lists the three expected names.
47. **A new attempt after putting a verifiable file back.** From 45, the operator copies the right `X.deb` (the
    recorded size and sha256) into the folder and runs the same command from another directory, with a space in the
    path.
    - Release: `X.deb` uploaded without `--clobber`. The other two are skipped as already there.
    - Final read: all three confirmed. Message «All 3 file(s) recorded in pending.json are confirmed …» and the
      `rm -rf`. Exit 0.
    - Folder: intact (never removed by the script).
    - **Variant:** a wrong `X.deb` (same name, other bytes) is put back. «NOT KEPT … the copy kept here is missing or
      is no longer the one recorded», not sent, exit 3.
48. **Reading an old record.** A 1.46.19 folder whose `pending.json` is `schema: 1` with two `files` entries (a third
    file was not kept that day and is not named).
    - Message at the start: «⚠️ This record was written by 1.46.19 and lists only the files that were kept: a file
      whose copy failed that day is not named here and cannot be rebuilt from it …».
    - Release: the two files processed as in #292.
    - When both are confirmed: exit 0, «All 2 file(s) … confirmed», the same warning again, and «Once that is checked,
      the folder can be removed by hand». The third name appears nowhere: it cannot be known from the record.
    - When one is not confirmed: exit 3, with the warning repeated in the pending text.
49. **A file without a trusted reference.**
    - (a) A Linux publish whose `PUBLICADOS` includes the pacman database files. Each is recorded `kept-unreferenced`
      with its own size and sha256. In the recovery: «UNVERIFIABLE shvia.db — no trusted reference … compare it by
      hand with the server's copy (storage/desktop/shvia.db) …». It is never uploaded, even when absent, and never
      confirmed, even when a same-named asset exists. Exit 3.
    - (b) The generation receipt unreadable, or not matching `release.json`. `reference_limits` says why, every file
      is `kept-unreferenced`, and every line in the recovery is UNVERIFIABLE. Exit 3, folder kept.
50. **An incomplete copy that "succeeded".** A stand-in copy that returns normally but truncates the file.
    - Record: `incomplete`, «the kept copy (n bytes, sha256 …) is not the one that was sent; it was removed». The
      truncated file is not in the folder.
    - Recovery: as `missing` in 45 (NOT KEPT, put it back), exit 3. A truncated copy is never uploaded.

### Pending

- The batch: scenarios 1 to 50. 45 to 50 belong to 1.46.20.
- `bash -n build-local.sh`, `shellcheck` and `prova:anexa`, still not run.
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

## Eighth round (07/12/2026): the .sha256 files are confirmed by their own bytes, as sent

### Request (07/12/2026, from the owner, translated from Portuguese)

> Continue #293, branch `fix/pending-attach-record`. Check the remote head and read «Seventh round»; the reference is
> `cfa39b87`, version 1.46.20.
>
> Fix the divergence between the publish and the recovery of the `.sha256` files next to the installers. The case:
> `X.dmg.sha256` holds the right hash of `X.dmg` and ends in CRLF. The publish checks the content, copies those bytes
> to the staging and sends them. If the GitHub attachment stays pending, the recovery must recognise, keep and confirm
> exactly that copy. Today it rebuilds a line ending in LF, computes another hash, and can remove the valid copy.
>
> - Keep the formats the publish already accepts, and the bytes it sends.
> - Before the scp, record the size and SHA-256 of the `.sha256` file itself, from the checked copy in the staging.
>   Bind that reference to the matching run and manifest.
> - The installer's hash written inside the `.sha256` is still checked by the #290 flow. It serves another purpose
>   and does not prove the bytes of the text file that holds it.
> - When the folder is prepared and when it is recovered, use that run's reference. If the `.sha256` changes after
>   the check, keep the item pending and do not send it.
> - If the reference is missing or belongs to another run, explain what could not be confirmed. Do not derive a new
>   reference from a copy found days later.
> - Keep earlier records readable, and keep #292's final confirmation, the more complete release.json rule and the
>   handling of items without a reference. The pacman indexes and the Linux distribution decision stay outside this
>   round.
>
> Implementation and static review; tests for the batch, with no build, suite, simulator, scp or upload. Add scenarios
> from 51: the usual LF format, CRLF, already-accepted spacing, a file changed after the staging, and a reference from
> another run. For each, the bytes expected in the folder and on the Release, the message and the exit code. Keep
> scenarios 1 to 50 and the pending `bash -n`, `shellcheck` and `prova:anexa`. Save the request and the full response
> here and update the index. English (US). Check the state before the push, and use #293 if it is still open, a draft
> and without `land`; if it was merged, do not recreate the deleted branch. No merge, tag, release, deploy or artifact
> change.

### Checked before changing anything

- **#293:** open, a draft, without labels, at `cfa39b8`, the same as the remote branch. No other session's commit.
  Master is still `1653928`.
- **What the publish accepts.** `publish-impact.mjs`'s `sidecarAgrees` reads the `.sha256` file and runs
  `trim().split(/\s+/)`. It accepts any whitespace between the hash and the name, around them, and at the end: LF,
  CRLF, tabs, several spaces. `stageForPublish` copies the file's bytes as they are and checks the copy the same way,
  and those bytes are what the `scp` sends.
- **What the seventh round's `--record` did.** `references()` rebuilt each `.sha256` reference as the bytes
  `<sha256>  <name>` with a final LF. A CRLF copy, or any other accepted spacing, therefore had another size and
  sha256. It was recorded `incomplete` and removed, then reported NOT KEPT, though it was exactly what had been sent.

### What changed (1.46.21; written as 1.46.20 on #293, see *Delivery* below)

- **The stage receipt: `publish-impact.mjs`, `stageForPublish`.**
  - After copying each `.sha256` into the stage, it measures the private copy (size and sha256), then checks its
    content with `sidecarAgrees` as before. The bytes recorded are therefore the bytes checked, and the bytes the
    `scp` sends.
  - After `release.json` is written and checked, it writes `.stage-receipt.json` in the stage directory. That file
    holds schema 1, `run_id`, `manifest_sha256` (the generation receipt's), version, platform, date, and `files`
    (name, kind, size and sha256 of every staged copy: artifacts, `.sha256` files and `release.json`).
  - The receipt is not in the printed paths, so it is never sent or attached. It is written before `publish_release`
    reaches the `scp`.
  - A receipt that cannot be written is a warning. The upload is not affected, and that run's `.sha256` files simply
    have no reference if the attachment stays pending.
  - `publishGuard` passes the run id, the version and the platform. The formats accepted and the bytes sent are
    unchanged.
- **The references: `attach-pending.mjs`, `references()`.**
  - The `.sha256` references are no longer rebuilt. They are read from the stage receipt (`--stage-receipt`), only
    inside the branch where the manifest is already trusted.
  - The stage receipt must carry this run's id, and its `manifest_sha256` must be the generation receipt's sha256.
  - Its `.sha256` entries become references of kind «stage receipt (the checked copy that was sent)».
  - When the receipt is missing, unreadable, from another run, or naming another manifest, `reference_limits` says so,
    and every `.sha256` file is `kept-unreferenced`: UNVERIFIABLE in the recovery, never uploaded or confirmed.
  - No reference is derived from a copy found later.
- **`build-local.sh`, `guarda_anexo_pendente`:** passes `--stage-receipt "$PWD/$PUBLISH_STAGE/.stage-receipt.json"`
  to `--record`. Its comment says where each reference comes from.
- **Unchanged:**
  - the record statuses and the recovery's handling of `kept`, `incomplete`, `missing` and `kept-unreferenced`, which
    now get the right reference for `.sha256` files;
  - #292's final confirmation, the KEPT REMOTE rule for `release.json`, and the items without a reference;
  - the 1.46.19 records (schema 1), whose `.sha256` hashes were always measured on the kept copies;
  - the #290 check of the installer hash inside each `.sha256` (`sidecarAgrees`).
- **Docs:** the headers of both scripts, `docs/build.md` (step 4) and the 1.46.20 CHANGELOG entry. The entry notes
  that the first version of this change rebuilt the line.

### Checked by reading, and what has not run

- `node --check` passes on `scripts/publish-impact.mjs` and `scripts/attach-pending.mjs`.
  - `stageForPublish` and `references()` were read after the change.
  - The stage receipt is created after `rmSync` of the stage, so no receipt of an earlier run survives in it.
  - Only paths go to stdout, so the receipt never joins `PUBLICADOS`.
  - The main flow's `rm -rf "$PUBLISH_STAGE"` after a successful attachment removes it.
- `build-local.sh` was edited in the editor (one argument and a comment).
- **Not run:**
  - `bash -n` and `shellcheck` (not installed). The privacy plugin still refuses shell commands that name
    `build-local.sh`;
  - `prova:anexa`;
  - either script;
  - scenarios 28 to 55;
  - any build, suite, simulator, scp or upload, by the request.

### Scenarios for the test batch (51 to 55)

Drive `stageForPublish` with a made-up bundle (an `X.dmg`, its `X.dmg.sha256` in the format of each case, and a
matching `release.json` and generation receipt), then `attach-pending.mjs --record` on the staged paths with the stage
receipt, then the recovery against the `gh` stand-in of 33 to 50. `H` is the lowercase sha256 of `X.dmg`, and every
case also checks that no `--clobber`, delete, tag or Release call is made.

51. **The usual format: `H  X.dmg` + LF** (64 + 2 + 5 + 1 = 72 bytes).
    - Stage receipt: `X.dmg.sha256` with size 72 and the sha256 of those bytes.
    - Folder: those 72 bytes, recorded `kept`.
    - Release: absent before, then attached with exactly those 72 bytes. The final read confirms it (digest, or a
      download hashed).
    - Message: «attached X.dmg.sha256 — confirmed at the final read …». Exit 0, with the other files confirmed.
52. **CRLF: `H  X.dmg` + CR LF** (73 bytes).
    - The publish accepts it and sends those 73 bytes; the stage receipt records 73 and their sha256.
    - Folder: the 73 bytes, recorded `kept`. Never `incomplete`, never removed.
    - Release: the 73 bytes, CR included.
    - Message: as in 51. Exit 0.
    - Regression check: with the seventh round's rebuilt LF reference, the same input was «NOT kept (incomplete)» and
      ended NOT KEPT with exit 3.
53. **Other spacing the check already accepts.** For example a tab instead of two spaces (`H` TAB `X.dmg` LF),
    leading or trailing spaces, several spaces, or no final newline.
    - Each is sent as it is. Its own size and sha256 are in the stage receipt, the folder keeps it byte for byte, the
      Release receives exactly it, and the run exits 0.
    - Control: a line the check refuses (another hash or another name) still refuses the publish at `--stage-publish`,
      as in #290.
54. **The `.sha256` changed after the staging.**
    - (a) Between the `scp` and the keeping, a byte of `publish-stage/X.dmg.sha256` changes.
      - `--record`: «NOT kept (incomplete) X.dmg.sha256 — the kept copy (… bytes, sha256 …) is not the one that was
        sent; it was removed».
      - Folder: no `X.dmg.sha256`; `pending.json` keeps the stage receipt's size and sha256 for it.
      - Recovery, absent on the Release: «NOT KEPT … Put the file back in this folder (N bytes, sha256 …)», not sent,
        exit 3. If the Release already has the sent bytes: «already there — identical to the recorded reference», and
        exit 0 once the rest is confirmed.
    - (b) The kept copy changes in the folder days later.
      - Recovery: «NOT KEPT … the copy kept here is missing or is no longer the one recorded», never sent. The Release
        is unchanged, the folder is kept, and the run exits 3, unless the Release already holds the recorded bytes.
55. **A reference from another run.** `--record` gets a stage receipt whose `run_id` is another run's, or whose
    `manifest_sha256` names another `release.json`, or no stage receipt at all.
    - `pending.json`: `reference_limits` says «the stage receipt is from another run (…)» (or «names another
      release.json», or «could not be read»). The `.sha256` entries are `kept-unreferenced`, with `size` and `sha256`
      null and their own `kept_size` and `kept_sha256`.
    - Folder: the copies are kept as they are.
    - Recovery: the limit is printed at the start. «UNVERIFIABLE X.dmg.sha256 — no trusted reference … the copy kept
      here has N bytes and sha256 …, which is not proof of what was sent …».
    - Release: unchanged for those files, never uploaded, even when absent. The other files proceed. Exit 3, with no
      removal hint. No reference is derived from the copy.

### Delivery: #293 was merged seconds before the push, and the push recreated its branch

- **The race.** #293 was checked once more right before the commit: open, a draft, without labels, at `cfa39b8`. It
  was merged at **14:01:02 UTC** (merge `b962a45`, Release 1.46.20). The commit of this round (`b372891`, still
  labelled 1.46.20) was made at 14:01:03 UTC and pushed at once.
- **The breach.** GitHub had deleted `fix/pending-attach-record` with the merge, and **the push recreated it** with
  `b372891` and no pull request. That is exactly what the request said not to do. A remote branch can be deleted only
  by the owner, so it was left as it is and reported.
- **The owner's choice:** a successor in a new branch. The commit was cherry-picked onto master `b962a45` (the same
  tree as `cfa39b8`) as `fix/sha256-stage-receipt`. It was relabelled **1.46.21** before its first push, with its own
  CHANGELOG entry. The released 1.46.20 entry was restored as it was released, and the stage-receipt comments in both
  scripts and `docs/build.md` now say 1.46.21.
- **Still to do by the owner:** delete the recreated branch with `git push origin --delete fix/pending-attach-record`.
  It holds only `b372891`, whose content is in this successor.
- **Lesson:** a check right before the push leaves a window of seconds. This repository's merges delete the branch,
  so a push to the branch of a pull request that was just merged recreates it.

### Pending

- The batch: scenarios 1 to 55. 45 to 50 belong to 1.46.20 (#293) and 51 to 55 to 1.46.21.
- `bash -n build-local.sh`, `shellcheck` and `prova:anexa`, still not run.
- The owner: delete the recreated `fix/pending-attach-record`.
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

## Ninth round (07/12/2026): one build-local.sh run per checkout

### Request (07/12/2026, from the owner, translated from Portuguese)

> Open a draft successor PR in shvia-desktop to guarantee isolation between two publishes started in the same
> checkout. #294 is merged into master at 881da0a1, version 1.46.21. Check master, the next free version and the open
> PRs. Read «Eighth round». Work on a new branch, without recreating earlier PRs' branches.
>
> Main case:
> 1. Run A generates its manifest, checks the installers and the `.sha256` files and prepares the staging.
> 2. A pauses before the scp.
> 3. Run B starts in the same checkout and prepares other files.
> 4. A goes on.
>
> Today both use `src-tauri/target/publish-stage`, `stageForPublish` removes it before preparing the new copies, and the
> generation receipt is at a shared path too. Guarantee that a run never sends, attaches, records as pending or removes
> the files prepared by the other.
>
> Weigh isolating folders and receipts by `MANIFEST_RUN_ID` against a lock per checkout that prevents incompatible steps
> from overlapping. Choose the simplest solution that covers the whole flow, the manifest generation included, and
> explain the choice. Follow the paths in `build-local.sh`, `scripts/release-manifest.mjs`, `scripts/publish-impact.mjs`
> and `scripts/attach-pending.mjs`.
>
> Keep:
> - the installer and exact `.sha256` byte checks, and the binding of run, manifest and receipts;
> - `PUBLICADOS` and the pending-attachment recovery, which never overwrites;
> - #292's final confirmation and the reading of old records;
> - the normal single-run publish.
>
> Cleanup must remove only the files of the run that ended. An interrupted publish must not block the next one forever.
> If the solution refuses a second simultaneous publish, tell the operator why and how to proceed. Do not change the
> Linux distribution policy, the pacman indexes or the per-platform publish decisions.
>
> Implementation and static review; tests for the batch, with no build, suite, simulator, scp, publish SSH or upload.
> Keep scenarios 1 to 55 and add 56 to 61:
> - 56: two simultaneous publishes in one checkout, with different files;
> - 57: A pauses before the scp and B starts preparing;
> - 58: A succeeds while B still needs its own files;
> - 59: A ends with pending attachments and B finishes normally;
> - 60: a run is interrupted and a new publish starts;
> - 61: the single-publish regression control.
>
> For each: the order of events, the files and receipts that must survive, the expected bytes, the messages and the exit
> codes. Keep `bash -n`, `shellcheck` and `prova:anexa` listed as pending. Save the request and the full response as a
> Ninth round here and update the index. English (US); version bump by the Desktop convention; check the remote state
> before each push and never recreate branches deleted after a merge. A separate draft PR, with no `land`, merge, tag,
> release, deploy or artifact change.

### Checked before changing anything

- **Master and PRs:** master `881da0a` (#294 merged, 1.46.21), so the next free version is 1.46.22. The open PRs are
  only Dependabot's #285 and #286.
- **New branch:** `fix/publish-run-isolation`, in a new worktree; #294's merged worktree was removed. The branch
  `fix/pending-attach-record`, recreated by the eighth round's push, is still on GitHub, waiting for the owner to
  delete it; it was not touched.
- **What two runs in one checkout share,** read along the four files:
  - **the checkout:** `git_sync` (`git pull --ff-only`), `npm ci` and `version:sync` change files the other run reads,
    `version.md` included, which the attachment step reads again at the end;
  - **the bundle** (`src-tauri/target/release/bundle`): a build removes and rewrites it, and `release-manifest.mjs`
    writes the `.sha256` files next to the installers;
  - **the root `release.json`:** written by `fetch_remote_manifest` and the generator, then read by `--check-publish`,
    `--stage-publish`, `confere_chaves_do_manifesto` and the post-upload URL check;
  - **the generation receipt** (`src-tauri/target/release-manifest.receipt.json`), removed and rewritten by each
    generation;
  - **the published copy** (`src-tauri/target/release.published.json`), removed by each fetch;
  - **`publish-stage`**, emptied by `stageForPublish` and holding the stage receipt. B emptying it while A waited for
    its `scp` would leave A's list pointing at missing files or, with the same version, at B's files under the same
    names;
  - only the pending-attachment folders were already per run.

### The decision: a lock per checkout for the whole run, plus a staging directory per run

- **Per-run paths alone do not cover the flow.** The receipts, the copy and the staging could carry the run id, but the
  bundle and the checkout cannot. B's `git pull`, `npm ci`, build or generation would still change what A reads after
  its checks: `version.md`, `release.json` for the key and URL checks, and the bundle files `--stage-publish` hashes.
  Making each consumer per run would touch nearly every step of `build-local.sh`, and would still leave the bundle
  shared.
- **A lock per checkout covers every step at once,** including `git pull` and the manifest generation. It is taken
  right after the options are read and held until the run ends. The incompatible steps are spread over the whole run,
  so the lock covers the whole run rather than only some steps. A local build is locked too: it rewrites the same
  bundle, `release.json` and receipts.
- **The staging still becomes per run** (`publish-stage/<run id>`). The lock already stops two live runs from sharing
  it. But a run killed after its `scp` and before keeping a pending attachment leaves its checked copies there, and they
  are the only record of what it sent. With a shared directory the next run's `stageForPublish` would empty them. Per
  run, the next run never removes another's files, and cleanup removes only the finishing run's directory.
- **The receipt and the copy stay at their shared paths.** Under the lock only one run writes and reads them, and the
  receipts already carry the run id (`checkCandidate` refuses another run's).

### What changed (1.46.22)

- **`build-local.sh`, at the top:**
  - `MANIFEST_RUN_ID` is set once, and the D9 step no longer makes a second id;
  - `BUILD_LOCK_DIR=src-tauri/target/.build-local.lock`;
  - `veredito_da_trava` decides on a lock found taken: free, held or foreign;
  - `trava_o_checkout` takes the lock with `mkdir` and writes `owner` (pid, host, run id, start, mode). It tries up to
    three times, clearing a lock left behind, and refuses a held or foreign one with the message below;
  - `libera_a_trava` removes the lock only if its owner file names this run, or has none.
- **The traps:** `_on_exit` (the `EXIT` trap) releases the lock. `INT`, `TERM` and `HUP` exit through it (exit codes
  130, 143 and 129). SIGKILL cannot run a trap, and the next run clears that lock.
- **After the options:** `trava_o_checkout publish|build`, and `exit 2` when refused. This comes before
  `confere_arvore_para_publicar`, `git_sync` and every write.
- **The stage:** `PUBLISH_STAGE=src-tauri/target/publish-stage/$MANIFEST_RUN_ID`. `stageForPublish` already accepts any
  directory under `src-tauri/target` and empties only that one, and `attach-pending.mjs --record` gets `--stage` and
  `--stage-receipt` from `PUBLISH_STAGE`. Neither script needed a change for it. The cleanup after a successful
  attachment removes only this run's directory.
- **`scripts/release-manifest.mjs`:** before removing the receipt or writing anything, it reads the lock's `owner`.
  When the owner's `run_id` is not `SHVIA_MANIFEST_RUN_ID` and its process is alive, it refuses with exit 1 and
  «another run of build-local.sh holds this checkout … Nothing was written». A process counts as alive when it is on
  another host (unknown), or on this host and `process.kill(pid, 0)` succeeds or answers `EPERM`. `build-local.sh`'s
  own call passes its run id, which is the owner's.
- **Docs:** `docs/build.md` (a «Since 1.46.22 one run per checkout» paragraph, and the stage paths with `<run id>`),
  and the CHANGELOG entry for 1.46.22.

### What the operator sees

- **A second run while one is alive (exit 2, nothing done):**
  - «✗ Another run of build-local.sh is using this checkout: pid P, run R, publish|build, since T.»;
  - the reason: the runs share the checkout, the bundle, `release.json`, the receipts and the copy;
  - «Wait for that run to end, or stop it: a lock left by an interrupted run is cleared by the next run. To build or
    publish in parallel, use another checkout (git worktree add …).».
- **A lock left by an interrupted run:** «⚠️ Cleared a checkout lock left by an interrupted run (pid, run, mode,
  since).» When its staging directory exists, the message also says its copies stay there, and that they are what it
  sent if it reached the `scp` without keeping a pending attachment.
- **A lock from another host:** refused, with the `rm -rf` of the lock to run once nothing runs there.

### Checked by reading, and what has not run

- `node --check` passes on `release-manifest.mjs`, `publish-impact.mjs` and `attach-pending.mjs`.
  `sync-version --verificar` passes (1.46.22).
- **The new shell code was read line by line in the editor.** Every command in the lock functions is an `if` or `case`
  condition, a `… || true` substitution, or an `echo`. `pipefail` is covered by `|| true` on every `sed | head`.
- **One race found and narrowed.** A run could move aside a lock without an owner file that another run had just
  created. The age is now checked again just before the move, next to the owner re-read. A window of milliseconds
  remains between the re-read and the `mv`; see the risks.
- **Not run:**
  - `bash -n build-local.sh` and `shellcheck` (not installed). The privacy plugin of this session refuses shell commands
    that read `build-local.sh`; a line count went through, a syntax check did not;
  - `prova:anexa` and the other `prova:*` rulers;
  - any build, suite, simulator, scp, publish SSH or upload, by the request.

### Remaining limits and risks

- **Same host only.** A lock from another host (a checkout on a network disk) is refused and never cleared
  automatically.
- **PID checks.** A pid reused by another `build-local` process makes a stale lock look held until that process ends.
- **A small race.** Between re-reading a stale lock's owner and moving it aside, another run could clear it and create
  its own. The window is milliseconds and needs three runs starting at once.
- **Outside the lock:** `build-local.ps1`, the Windows script, does not take it. It is a separate checkout in
  practice. Hand-run tools other than `release-manifest.mjs` (`npm run pull`, `npm ci`, `tauri build`) do not check it.
- **Leftover staging directories** of interrupted runs stay until the operator removes them. The next run names them
  when it clears that run's lock.

### Scenarios for the test batch (56 to 61)

Run `build-local.sh --publish` twice in one checkout, with `scp`, `gh` and the build replaced by stand-ins that log
their calls and can pause (a fifo or a sleep). Use two bundles told apart by content (`A.dmg` / `B.dmg`, or the same
names with different bytes). Every case checks that each run's `scp` and GitHub Release calls receive only its own
files.

56. **Two simultaneous publishes, with different files.**
    - Order: A starts and takes the lock. B starts.
    - B: «✗ Another run of build-local.sh is using this checkout: pid <A>, run <A id>, publish, since …», then exit 2.
      Nothing happens before that: no `git pull`, no npm, no build, no fetch, no generation, no stage.
    - Survive untouched: A's lock, A's `release.json`, generation receipt, published copy,
      `publish-stage/<A id>` and its `.stage-receipt.json`.
    - A finishes. Its `scp` list is only `publish-stage/<A id>/*`, byte-identical to A's bundle, and exits 0. The lock
      is removed.
    - B run again afterwards publishes its own files normally.
57. **A pauses before the scp and B starts preparing.**
    - Order: A reaches `publish_release` after `--stage-publish` and the `scp` stand-in blocks. B starts.
    - Expected: B is refused at the lock (exit 2) and never reaches git, the build, D9 or `--stage-publish`.
    - `publish-stage/<A id>` keeps A's copies byte for byte, and the root `release.json` and the receipt stay A's.
    - A resumes and sends exactly its staged copies.
    - Variant: `npm run release:manifest` by hand during A's pause gets «[release-manifest] ✗ another run of
      build-local.sh holds this checkout …», exit 1, with `release.json` and the receipt unchanged.
58. **A succeeds while B still needs its own files.**
    - With the lock, B cannot be inside the checkout while A is.
    - What to measure is the cleanup: A's success removes `publish-stage/<A id>` only. A `publish-stage/<B id>` left by
      an earlier, interrupted B (created by hand for the test) and any `release-attach-pending/*` survive byte for
      byte.
    - B started after A's end takes the lock, stages into `publish-stage/<B id>`, sends only its own files, and exits 0.
59. **A ends with a pending attachment and B finishes normally.**
    - Order: A's `gh` stand-in fails the attachment. A keeps `release-attach-pending/<v>-<A id>/` (record, copies,
      script), exits 0 and releases the lock. B then publishes, and its attachment succeeds.
    - Expected: B never touches A's pending folder, and removes only `publish-stage/<B id>`.
    - A's recovery command, run afterwards, uses A's record and copies (`pending.json`, the stage-receipt references)
      and confirms per #292. B's assets on the Release are never overwritten.
60. **A run is interrupted and a new publish starts.**
    - (a) **A killed with SIGKILL after its `scp`, before the attachment.**
      - Left behind: the lock with A's owner, and `publish-stage/<A id>`.
      - B starts: «⚠️ Cleared a checkout lock left by an interrupted run (pid <A>, run <A id>, publish, since …)», with
        the note that its copies stay in `publish-stage/<A id>` and are what it sent.
      - B takes the lock and finishes. `publish-stage/<A id>` survives byte for byte.
    - (b) **A stopped with Ctrl-C (`INT`) or `kill` (`TERM`).** The `EXIT` trap releases the lock (exit 130 or 143), so
      B finds no lock.
    - (c) **A lock directory without an owner file.**
      - Under a minute old: B is refused as held.
      - Over a minute old: B clears it.
    - (d) **A lock whose pid is alive but runs something else** (a reused pid): cleared as left behind.
    - (e) **A lock from another host:** refused, with the `rm -rf` line, exit 2.
61. **Single-publish regression control.** One `--publish` with no other run.
    - The lock is taken before `git_sync` and released at the end (no `.build-local.lock` left).
    - The staging is `publish-stage/<id>`, removed after a successful attachment.
    - The receipts carry the same id as the lock owner and the stage receipt.
    - `PUBLICADOS`, the `scp` list and the GitHub Release attachments are the same names as before, from the per-run
      directory.
    - Scenarios 1 to 55 still hold.
    - A local build without `--publish` also takes and releases the lock, and leaves no staging directory.

### Pending

- The batch: scenarios 1 to 61. 56 to 61 belong to 1.46.22.
- `bash -n build-local.sh`, `shellcheck` and `prova:anexa`, still not run. For this round, the `prova:*` rulers that cut
  functions out of `build-local.sh` should run too, since the top of the file changed.
- The owner: delete the recreated `fix/pending-attach-record`.
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

## Tenth round (07/12/2026): the hand generation takes the lock, and the lock has one implementation

### Request (07/12/2026, from the owner, translated from Portuguese)

> Continue #295, branch `fix/publish-run-isolation`; check the remote head and read the Ninth round. The reference is
> `40aab463`, version 1.46.22.
>
> Complete the isolation between `build-local.sh` and the hand generation of `release.json`. Main case:
> 1. Someone runs `npm run release:manifest`.
> 2. The generator finds the checkout free and starts working.
> 3. Before it ends, another run starts `build-local.sh --publish` in the same checkout.
> 4. Today the second run can take the lock while the first can still change `release.json` and the generation
>    receipt.
>
> Guarantee mutual exclusion in both orders: whoever starts first keeps it until the end. Two simultaneous hand
> generations must not change the same files either. Keep the legitimate D9 generation: it must recognise the run that
> already holds the lock, without blocking itself or releasing its parent's lock.
>
> Also review taking and releasing the lock:
> - a failed owner write must not let the run go on unprotected;
> - a fresh lock with an absent, incomplete or unreadable owner must not count as free at once;
> - a run must never remove another's legitimate lock;
> - keep the recovery of interrupted runs and the conservative handling of another machine's locks;
> - avoid duplicating rules that can diverge between Bash and Node.
>
> Keep macOS and Linux working, and the normal publish, the per-`MANIFEST_RUN_ID` staging, the receipts, the `.sha256`
> files, the pending attachments and the earlier protections. Do not change `build-local.ps1`, the Linux distribution
> or the publish policy. Do not delete remote branches.
>
> Implementation and static review; tests for the batch, with no build, real generator, suite, simulator, scp, publish
> SSH or upload. Keep scenarios 1 to 61 and add 62 to 69:
> - 62: hand generation first, publish after;
> - 63: publish first, hand generation after;
> - 64: two simultaneous hand generations;
> - 65: the legitimate D9 generation under its parent's lock;
> - 66: a failed owner write;
> - 67: an owner briefly incomplete during acquisition;
> - 68: the hand generator interrupted, and the recovery after;
> - 69: an old run trying to release a lock that already belongs to another.
>
> Record the order of events without relying on sleep, the files that must stay intact, the lock's owner, the messages
> and the exit codes. Keep the pending `bash -n`, `shellcheck`, `prova:anexa` and the other rulers. Save the request and
> the full response as a Tenth round here and update the index. English (US); check the remote before each push;
> continue on #295 if it is open, a draft and without `land`. If it was merged, do not recreate the deleted branch:
> prepare a successor on a new branch with the next free version. No force-push, merge, tag, release, deploy or artifact
> change.

### Checked before changing anything

- **#295 had been merged** at 15:04:16 UTC (merge `daf9895`, Release 1.46.22), and its branch was deleted. So this round
  is a successor on a new branch, `fix/manifest-lock-mutex`, from master `daf9895`, at the next free version, 1.46.23.
  The open PRs are only Dependabot's #285 and #286.
- **The gap in 1.46.22:** `release-manifest.mjs` read the lock's owner and refused only when another live run held it.
  It never took the lock.
  - A hand generation could find the checkout free and start removing the receipt and rewriting `release.json`.
  - A `build-local.sh --publish` started meanwhile found no lock and took it.
  - Two hand generations never saw each other.
- **The weak points of the bash lock:**
  - **Owner write failure:** the run went on holding a lock without an owner file. Another run treated that as taken
    for a minute and then cleared it, so both could run.
  - **Release:** `libera_a_trava` removed the lock when it had no owner file, which might have been another run's
    fresh lock.
  - **Two rule sets:** the stale rules were written in bash and again, differently, in Node (only `kill -0`, no
    command check, no age).

### The decision

**One lock implementation in Node, `scripts/checkout-lock.mjs`**, used by `build-local.sh` through a small command
line and imported by `release-manifest.mjs`.
- **Why Node.** `release-manifest.mjs` is Node and must take the lock itself, while `build-local.sh` already calls
  `node` at many steps. One implementation removes the divergence. A bash-only lock would make the generator call bash
  and parse its output. A Node-only lock costs `build-local.sh` two `node` calls (take and release).
- **Why the same directory and the same rules.** A lock that only one side takes cannot give mutual exclusion in both
  orders. The hand generation now takes the same lock as the publish, for its whole length.
- **Why the D9 generation is recognised by parent pid as well as run id.** A run id alone could be copied from the
  owner file by a hand run.

### What changed (1.46.23)

- **`scripts/checkout-lock.mjs` (new):**
  - `LOCK_DIR` is `src-tauri/target/.build-local.lock`, `OWNER` is `owner` inside it, and `GRACE_MS` is 60 s.
  - **`readOwner()`** reads JSON (1.46.23) or `key=value` (1.46.22). The owner counts only with an integer pid, a host
    and a run id; anything else is no owner.
  - **`stillRunning(pid, marker)`:** `process.kill(pid, 0)`, where `ESRCH` means gone and `EPERM` means alive. Then
    `ps -p pid -o command=`, which must still contain the marker (`build-local`, or `release-manifest`). When `ps`
    cannot answer, the pid counts as alive.
  - **`decide(owner, age, host)`:**
    - no owner: held while the lock is under a minute old, then free;
    - another host: foreign;
    - same host: held when still running, otherwise free.
  - **`acquire({mode, runId, pid, marker})`:**
    - It creates `src-tauri/target`, then tries `mkdir LOCK_DIR` up to three times.
    - **On creating it:** the owner (pid, host, run id, start, mode, marker) is written to `owner.tmp-<pid>-<random>`,
      renamed to `owner` and read back. On any failure the lock is removed, and the result is a refusal (no run goes on
      unprotected).
    - **On finding it taken:** if the lock is gone by the time it is read, it retries. Otherwise it decides:
      - held or foreign is a refusal naming the holder;
      - free reads the owner again (bytes and, without an owner, age) and continues if it changed. It then renames
        the lock to `.stale-<pid>-<random>`, removes that, says so, and names the interrupted run's staging directory
        when there is one.
  - **`release({runId, pid})`:** only when the owner names that run id and that pid. The lock is renamed to
    `.released-…`, then removed. Otherwise «not-ours» or «absent», and nothing is removed.
  - **`heldByParent(runId)`:** the owner's run id is `runId`, its pid is `process.ppid`, and its host is this one.
  - **`refusal(result, who)`:** the message for held, foreign and failed. It is shared by both sides.
  - **The command line:** `acquire --mode M --run-id ID --pid PID --marker TEXT` (exit 0, or 3 refused, or 2 wrong
    use), and `release --run-id ID --pid PID` (exit 0; it says so when the lock was not this run's).
- **`build-local.sh`:**
  - `veredito_da_trava` and the bash lock loop are removed, and `BUILD_LOCK_DIR` is no longer used.
  - `trava_o_checkout` checks that `node` exists, then runs `node scripts/checkout-lock.mjs acquire --mode publish|build
    --run-id $MANIFEST_RUN_ID --pid $$ --marker build-local`.
  - `libera_a_trava` (from the `EXIT` trap) runs `… release --run-id $MANIFEST_RUN_ID --pid $$`.
  - The lock is still taken right after the options, before `git pull`. A refusal is still exit 2. The D9 call is
    unchanged: `SHVIA_MANIFEST_RUN_ID=$MANIFEST_RUN_ID node scripts/release-manifest.mjs`, a direct child of this shell,
    so its parent pid is `$$`.
- **`scripts/release-manifest.mjs`:**
  - 1.46.22's look-only check is replaced. It runs first thing, before the receipt is removed or anything is written.
  - **The D9 generation:** `heldByParent(SHVIA_MANIFEST_RUN_ID)` recognises it, so it works under the parent's lock,
    neither taking nor releasing it.
  - **Any other call** acquires it with mode `release-manifest` and the marker `release-manifest`. Its run id is
    `SHVIA_MANIFEST_RUN_ID` when given, else `release-manifest-<ms>-<pid>`.
    - A refusal prints the shared message and exits 1, having written nothing.
    - The lock is released in `process.on("exit")`, by this run id and pid. `SIGINT`, `SIGTERM` and `SIGHUP` exit
      through it.
- **Docs:** `docs/build.md` (a «Since 1.46.23» paragraph after 1.46.22's) and the 1.46.23 CHANGELOG entry.
  `build-local.ps1` is not changed. A generation it starts takes the lock like any hand run.

### Who holds the lock, by case

| Situation | Owner of `.build-local.lock` | The other side |
|---|---|---|
| `build-local.sh` running | its shell's pid, its `MANIFEST_RUN_ID`, mode `publish` or `build`, marker `build-local` | a hand generation: exit 1; another `build-local.sh`: exit 2 |
| its D9 generation | unchanged (the parent's) | — |
| a hand generation running | the node pid, `release-manifest-…`, mode and marker `release-manifest` | `build-local.sh`: exit 2; another hand generation: exit 1 |
| an interrupted holder (SIGKILL) | left behind; cleared by the next run on the same host | — |
| another host's holder | kept | refused with the `rm -rf` line |

### Checked by reading, and what has not run

- **Syntax:** `node --check` passes on `checkout-lock.mjs` and `release-manifest.mjs`. `sync-version --verificar`
  passes (1.46.23).
- **Rulers:** none runs `build-local.sh` whole; they cut functions out of it. None runs or copies `release-manifest.mjs`
  (searched in `scripts/prova-*`, the `*.test.mjs` files and the workflows), so the new `import` reaches no copied
  script.
- **Two defects found in review and fixed before the commit:**
  - a lock released between a failed `mkdir` and the owner read would have been judged held (age 0). It now retries;
  - the bash release removed an ownerless lock. The Node release never does.
- **Not run:**
  - `bash -n build-local.sh` and `shellcheck` (not installed). The privacy plugin still refuses shell commands that read
    `build-local.sh`, which was edited in the editor;
  - `prova:anexa` and the other `prova:*` rulers;
  - the lock module itself, and any build, generator, suite, simulator, scp, SSH or upload, by the request.

### Remaining limits and risks

- **A small race when clearing a stale lock.** Between the re-read and the rename, another run could clear it and take
  a new one. The window is milliseconds and needs three processes at once.
- **PID reuse.** It is caught through `ps` when the new process runs something else. When `ps` cannot answer, the pid
  counts as alive, which is conservative and needs a wait or a hand removal.
- **A hand generation killed with SIGKILL** leaves a lock its next run clears. A run hung but alive keeps the lock until
  it is stopped.
- **`node` is now needed to take the lock.** It already was for most steps.
- **Outside the lock:** other hand tools (`npm ci`, `tauri build`, `npm run pull`), and `build-local.ps1` itself
  (unchanged), which does not take the lock, though the generation it calls does.

### Scenarios for the test batch (62 to 69)

Order the events with barriers, not `sleep`. Each scenario stops one side at a known point and releases it when the
other has acted:
- `release-manifest.mjs` stopped by an environment hook (or by `node --inspect-brk`) right after `acquire`;
- `build-local.sh` stopped after `trava_o_checkout` by a stand-in `git` that blocks on a FIFO;
- the stand-ins for the build, `scp` and `gh` from 56 to 61.

Every case lists the owner of the lock at each step.

62. **Hand generation first, publish after.**
    1. `npm run release:manifest` takes the lock (owner: its node pid, `release-manifest-…`), removes the receipt and
       stops at the barrier.
    2. `build-local.sh --publish` starts. `checkout-lock.mjs acquire` refuses with «✗ Another run is using this
       checkout: pid <node>, run release-manifest-…, release-manifest, since …», and `build-local.sh` exits 2. No `git
       pull`, build, fetch, generation or staging.
    3. The generator resumes, writes `release.json` and its receipt, exits 0 and releases the lock.

    Intact throughout: the generator's `release.json` and receipt, as it wrote them. Afterwards no `.build-local.lock`
    remains, and a new `--publish` takes the lock and runs normally.
63. **Publish first, hand generation after.**
    1. `build-local.sh --publish` takes the lock (owner: its shell pid, its `MANIFEST_RUN_ID`, `publish`) and stops
       after the lock, or after its `--stage-publish`.
    2. `npm run release:manifest` gets the shared refusal and exits 1. It writes nothing: `release.json`, the
       generation receipt and `publish-stage/<id>` are byte for byte unchanged.
    3. The publish resumes and sends its own files.
    4. Variant: `SHVIA_MANIFEST_RUN_ID=<the publish's id> npm run release:manifest` is refused too, because its parent
       is not the publish's shell.
64. **Two simultaneous hand generations.** G1 takes the lock and stops. G2 gets the refusal, exit 1, writes nothing. G1
    resumes and ends. G2 run again then succeeds. `release.json` and the receipt are only ever G1's, then G2's, never
    interleaved.
65. **The legitimate D9 generation under the parent's lock.** In a single `--publish`, D9 runs `release-manifest.mjs`
    with `SHVIA_MANIFEST_RUN_ID=$MANIFEST_RUN_ID`. `heldByParent` is true (same run id, owner pid = its `ppid`).
    - It does not acquire or release, and does not refuse itself.
    - Its receipt carries the run's id, and the lock stays the parent's until the `EXIT` trap releases it.
    - Exit 0. Scenarios 1 to 61 hold.
66. **A failed owner write.** Make `owner.tmp-*` impossible to write (a read-only `src-tauri/target/.build-local.lock`
    created by a stand-in `mkdir`), or the rename fail.
    - `acquire` removes the lock it created and refuses with «✗ The checkout lock could not be taken safely: the lock's
      owner could not be written (…). Nothing was done.»: exit 3, and `build-local.sh` exits 2 (exit 1 for a hand
      generation).
    - No lock is left. Nothing ran: no `git pull`, no write.
67. **An owner briefly incomplete during acquisition.** A run holds the lock directory with no `owner`, or with a
    1.46.22 `key=value` owner missing `run_id`, or with unreadable bytes.
    - The lock is fresh, under a minute: another run's `acquire` decides held and refuses, naming «an owner not
      readable yet». The lock is untouched.
    - The same lock over a minute old: cleared as left behind, with the message.
    - A 1.46.22 owner that is complete is read and judged like a 1.46.23 one.
68. **The hand generator interrupted, and the recovery after.**
    - (a) Ctrl-C or `kill` (TERM) while it holds the lock: `process.on("exit")` releases it (exit 130 or 143). A
      following `--publish` finds no lock.
    - (b) SIGKILL: the lock remains with the dead pid. The next `build-local.sh` or hand generation prints «⚠️ Cleared a
      checkout lock left by an interrupted run (pid …, run release-manifest-…, …)», takes the lock and proceeds.
    - (c) Its pid reused by an unrelated process: `ps` shows no `release-manifest`, so the lock is cleared as well.
69. **An old run tries to release a lock that already belongs to another.** Run A's lock is removed by hand, or cleared
    as left behind while A was stopped and then resumed. Run B takes the lock. A ends.
    - A's `release --run-id A --pid <A>` sees owner B: it prints «⚠️ The checkout lock now belongs to another run (or
      its owner is unreadable); it was left as it is.» and exits 0.
    - B's lock and owner are byte for byte intact, and B ends normally and releases its own lock.
    - The same for a hand generation's `process.on("exit")` release.

### Pending

- The batch: scenarios 1 to 69. 62 to 69 belong to 1.46.23.
- `bash -n build-local.sh`, `shellcheck`, `prova:anexa` and the other `prova:*` rulers, still not run.
- The owner: delete the recreated `fix/pending-attach-record` (still on GitHub).
- **Linux is still not offered an update. Recovering it depends on the owner's publish decision, outside this round.**

