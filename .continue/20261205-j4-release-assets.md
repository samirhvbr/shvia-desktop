# J4: installers of the 1.11.0, 1.12.0 and 1.12.1 Releases (read-only inventory)

**Request (05/12/2026):** list which installers of the GitHub Releases 1.11.0, 1.12.0 and 1.12.1 are still available,
and which gaps would need a decision from the owner. Queue item J4 of the «Fila aberta do ShvIA-Desktop» panel.

**Queried:** 2026-12-05 13:14 in São Paulo (UTC−3), and again at 13:16 when this was written. The asset lists were
identical both times. Read only: no installer was downloaded or run. The only files read were the two `release.json`
manifests and the `.sha256` lines, as text on stdout.

## Reference: the distribution planned at the time

From `docs/build.md` at tag `1.11.0` (2026-10-01):

- **Linux x86_64:** `.deb`, `.AppImage` and `.rpm` from the Tauri bundler, plus the Arch `.pkg.tar.zst` and its pacman
  repository files (`shvia.db`, `shvia.files`).
- **macOS:** `.dmg` (for a person) and `.app.tar.gz` (for the updater). At the time the build was Apple Silicon only
  (`aarch64`); the universal Apple Silicon + Intel app came in 1.44.2.
- **Windows:** `.msi` and `-setup.exe` were listed as targets, but `--publish` was "macOS e Linux" only. The first
  Windows installer published was 1.44.1. **Windows is therefore not expected** in these three Releases.

How delivery works (`docs/build.md`, *Distribuição*): installers reach people from the server
(`ai.shvia.org/storage/desktop/`, through `--publish` and the updater), never from GitHub. Since 1.6.6, `--publish`
attaches the same files to the GitHub Release as **the record** of what went out. Two consequences:

- the attach step never fails the build;
- the server's `release.json` is overwritten by each publish.

So a missing GitHub asset shows only that no record was attached. It does not prove that nobody received that version
from the server.

Which files the updater uses: in `release.json`, the artifacts that carry a `signature`. The `.dmg` and the Arch
package carry none. Arch is updated by pacman, not by the app (ADR-028).

## Inventory

«Release with no assets» means the Release exists with zero files. «Platform absent» means the Release has packages,
but none for that platform.

| Version | Platform | State on GitHub | Installer a person downloads | Updater package (signed in `release.json`) | Checksum | `release.json` |
|---|---|---|---|---|---|---|
| [1.11.0](https://github.com/samirhvbr/shvia-desktop/releases/tag/1.11.0) | Linux x86_64 | present (uploaded 2026-10-01 14:51) | [AppImage](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_amd64.AppImage) (113,080,824 B), [deb](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_amd64.deb), [rpm](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA-1.11.0-1.x86_64.rpm), [Arch pkg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/shvia-desktop-1.11.0-1-x86_64.pkg.tar.zst) + `shvia.db`/`shvia.files` | AppImage, deb and rpm (signed); Arch pkg unsigned (pacman) | one `.sha256` per installer: [AppImage](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_amd64.AppImage.sha256) `2491ac20…f134`, [deb](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_amd64.deb.sha256) `6c4f32ab…fc2f`, [rpm](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA-1.11.0-1.x86_64.rpm.sha256) `464ea8be…dc95`, [pkg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/shvia-desktop-1.11.0-1-x86_64.pkg.tar.zst.sha256) `4ad38045…69e0` | [yes](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/release.json): `linux` (4 artifacts) and `macos` |
| 1.11.0 | macOS Apple Silicon | present (uploaded 2026-10-01 16:18) | [dmg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_aarch64.dmg) (5,968,474 B) | [ShvIA.app.tar.gz](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA.app.tar.gz) (signed) | [dmg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA_1.11.0_aarch64.dmg.sha256) `7f53a318…7ad1`, [app.tar.gz](https://github.com/samirhvbr/shvia-desktop/releases/download/1.11.0/ShvIA.app.tar.gz.sha256) `3ab83fc0…9a1d` | same file, generated 2026-10-01 16:18 |
| 1.11.0 | macOS Intel | not expected (Apple Silicon only until 1.44.2) | — | — | — | — |
| 1.11.0 | Windows | not expected (no Windows publish until 1.44.1) | — | — | — | — |
| [1.12.0](https://github.com/samirhvbr/shvia-desktop/releases/tag/1.12.0) | all | **Release with no assets** (0 files) | — | — | — | none |
| [1.12.1](https://github.com/samirhvbr/shvia-desktop/releases/tag/1.12.1) | macOS Apple Silicon | present (uploaded 2026-10-03 09:06) | [dmg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.12.1/ShvIA_1.12.1_aarch64.dmg) (5,974,241 B) | [ShvIA.app.tar.gz](https://github.com/samirhvbr/shvia-desktop/releases/download/1.12.1/ShvIA.app.tar.gz) (signed) | [dmg](https://github.com/samirhvbr/shvia-desktop/releases/download/1.12.1/ShvIA_1.12.1_aarch64.dmg.sha256) `a01ac37a…8aa3`, [app.tar.gz](https://github.com/samirhvbr/shvia-desktop/releases/download/1.12.1/ShvIA.app.tar.gz.sha256) `39659a2f…1a58` | [yes](https://github.com/samirhvbr/shvia-desktop/releases/download/1.12.1/release.json): `macos` only, generated 2026-10-03 09:06 |
| 1.12.1 | Linux x86_64 | **platform absent** (the Release has the macOS packages) | — | — | — | not in the manifest |
| 1.12.1 | macOS Intel | not expected | — | — | — | — |
| 1.12.1 | Windows | not expected | — | — | — | — |

Times are São Paulo. The full checksums are in the linked `.sha256` files. Whether they match the binaries is left
for the test batch.

## What the dates add, and what they cannot prove

- **1.11.0 reached both platforms on the server.** The Linux files were attached at 14:51. The Mac publish at 16:18
  downloaded the server's manifest first and merged the four Linux entries into its own, which only happens when they
  were on the server.
- **1.12.0 and 1.12.1 were cut ten minutes apart** on 2026-10-02 (Releases at 15:53 and 16:03). 1.12.1 was the
  runner's `hono` security update. Nothing on GitHub says whether 1.12.0 was ever sent to the server.
- **Linux 1.12.1:**
  - The Mac publish of 2026-10-03 09:06 found no Linux entry for 1.12.1 on the server; its manifest has `macos` only.
  - No later publish replaced the Release's `release.json`, so no Linux 1.12.1 was published with a working attach
    step after that.
  - Not ruled out from GitHub: a Linux publish whose attach step failed (it only warns), or a copy made outside
    `--publish`.
  - The next Linux files on GitHub are in [1.12.3](https://github.com/samirhvbr/shvia-desktop/releases/tag/1.12.3)
    (17 assets, 2026-10-03 10:11).
- **The panel's J4 line is out of date.** It says the Releases 1.11.0 to 1.12.1 have no installer. In fact 1.11.0 has
  the full Linux and Apple Silicon set, and 1.12.1 has the Apple Silicon set. Only 1.12.0 has no installer.

## Repeat the check (read only)

```sh
for t in 1.11.0 1.12.0 1.12.1; do
  gh release view "$t" -R samirhvbr/shvia-desktop --json tagName,publishedAt,assets \
    --jq '{tag: .tagName, published: .publishedAt, assets: [.assets[] | {name, size, updatedAt}]}'
done
# Platforms and updater packages in a Release's manifest (prints the JSON, saves nothing):
id=$(gh api repos/samirhvbr/shvia-desktop/releases/tags/1.12.1 --jq '.assets[] | select(.name == "release.json") | .id')
gh api "repos/samirhvbr/shvia-desktop/releases/assets/$id" -H 'Accept: application/octet-stream' \
  --jq '{version, generated_at, platforms: (.platforms | map_values([.artifacts[] | {file, updater: (.signature != null)}]))}'
```

## Decisions still needed (the owner's)

1. **1.12.0, Release with no assets.** Options:
   - leave it as is;
   - add one line to its body: no installer was attached, and 1.12.1 replaced it ten minutes later.

   Building it now would ship a version nobody needs. Recommended: the line in the body.
2. **1.12.1 without Linux.** Options:
   - leave it as is;
   - say in its body that Linux went from 1.11.0 to 1.12.3.

   A Linux build of 1.12.1 now would be a new artifact, not the record of one that went out. Recommended: the note.
3. **Whether the server ever served 1.12.0, or Linux 1.12.1.** This only matters if the history has to be complete.
   GitHub cannot answer it; the server's storage listing or its access log can, and both are on the owner's side.
4. **The panel's J4 line.** Rewrite it with this result in the next panel round. This round does not edit the
   artifact.

**Left for the test batch, not decided here:** each checksum against its binary, an install of each package, and the
updater flow from these versions.
