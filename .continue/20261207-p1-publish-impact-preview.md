# P1: what a publish does to each platform's updates, shown before any upload

**Status: open.** The change is in a draft pull request (version 1.46.14). This round was implementation and static
review only. The scenarios below wait for the test batch, and this file leaves the queue in the commit that records
that run. **Linux is still not offered an update:** bringing it back depends on the owner's publish decision (queue card
P1 «publicar-linux»), which this change does not make.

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
8. **`offer()` and `impact()` against the server's rule.** A small `node:test` file importing the exported functions,
   one case per rule of shvia-web `app/Http/Controllers/Api/DesktopUpdateController.php` (read again on master when the
   test is written):
   - `platforms.<p>.version` wins over the manifest's; an invalid one gives no offer (`204`);
   - each channel's suffix order, and Windows' fallback both ways (`setup.exe` ↔ `msi`);
   - an artifact with an empty or missing `signature` is not offered;
   - `impact()` statuses `added`, `updated`, `older`, `preserved`, `removed`, `absent`, and a removed format listed as
     a loss while the platform stays.
   The script copies the server's rule, and nothing else fails when the two drift apart: this test is where a change
   on the server should show.

## Suggested text for the panel card (in Portuguese, the panel's language)

> **Prévia do impacto no publish (1.46.14, PR em rascunho, validação pendente).** Antes de qualquer upload, o
> `./build-local.sh --publish` passa a mostrar, por plataforma e por formato, a versão oferecida hoje e a que ficará
> depois, se a plataforma foi adicionada, atualizada, rebaixada para uma versão mais antiga, preservada, removida ou
> já estava ausente, e destaca em 🔴 toda
> atualização que deixaria de ser oferecida. A linha que dizia «o manifesto novo mescla em cima disto» agora diz quando
> uma versão nova recomeça o manifesto. Nada bloqueia o publish. **O Linux continua sem atualização: a recuperação
> depende da sua escolha neste cartão.**
