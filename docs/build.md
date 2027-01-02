# Build & Empacotamento — ShvIA Desktop

Release installers are built **locally on each target OS**, through the versioned
`build-local` wrappers. The shared application interface comes from ShvIA Web; the
package also contains native Rust capabilities, the optional `anna` sidecar and the
Claude/Codex runner resources. A direct `tauri build` does not perform all the wrapper's
staging, credential preflight, manifest and publication steps.

> **Source review — 2026-10-15, baseline `983f2aa` (1.29.0).** This guide was checked against
> build scripts, manifests and workflows. No installer was built, signed, notarized,
> uploaded or accepted on a real device during this review. Credential files were not
> inspected. External credential-setup UI steps below retain their original context;
> this review checked the scripts' selection logic, not Apple's current account screens.

**Historical release policy:** the CI packaging matrix was removed in 0.4.6 for cost.
The later Enterprise decision recorded 50,000 minutes/month and a 10x macOS multiplier;
those figures are historical account/pricing notes, not a current billing audit. The
current workflows run verification and create the GitHub version record; they do not
package or sign release installers. Restoring that pipeline is a separate architecture
decision.

## TL;DR

| SO | Como (na raiz do repo) | Saída |
|----|------------------------|-------|
| **Linux** | `./build-local.sh` | `.deb` + `.AppImage` + `.rpm` |
| **macOS** | `./build-local.sh` | `.dmg` + `.app.tar.gz`, universal (Apple Silicon + Intel) |
| **Windows** | `.\build-local.ps1` (ou duplo-clique `build-local.cmd`) | `.msi` + `-setup.exe` |

Saída em `src-tauri/target/release/bundle/`. Opções (Linux/macOS): `--skip-npm-ci`,
`--bundles <deb|appimage|rpm|dmg|app>`, `--anna <path>`, `--no-anna`, `--pentest <path>`,
`--no-pentest`, `--no-traffic`, `--no-sign`, `--skip-git-pull`, `--force` (`-f`), on macOS
`--anna-x86_64 <path>` and `--mac-arm-only` (see [Universal Mac build](#universal-mac-build-1442)), `--publish`
with `--dest <dest>` and `--base-url <url>`, and `--transicao-de-chave` for the one updater-key
transition release (see [Rotating the updater key](#rotating-the-updater-key-prepared-in-1640-publishing-it-is-the-owners-act));
`./build-local.sh --help` prints the script's own list. Windows uses PowerShell parameters:
`-SkipNpmCi`, `-SkipGitPull`, `-Anna <path>`, `-NoAnna`, `-NoSign`; it has no publish/reuse
switch. These are different scripts, not interchangeable command-line syntaxes.

> ⚠️ **Cross-build não rola:** cada SO se builda **no próprio SO**. Para cobrir os
> 3, rode o `build-local` em cada máquina (1 Linux, 1 macOS, 1 Windows).

The platform CI can cross-check Windows GNU Rust from Linux, but that is not the Windows
MSVC installer build. The native WebView, packaging tools and release acceptance still
belong to the target OS. See [the Windows acceptance runbook](roteiro-validacao-windows.md).

## What is packaged and what must exist at runtime

| Component | Build input | Runtime boundary |
|---|---|---|
| Local shell | Root `npm ci`, TypeScript and Vite (`npm run build`) | Offline/loading/settings shell; the main application page is remote |
| Native app | `src-tauri/Cargo.toml`, `Cargo.lock` and OS-specific Tauri dependencies | WebView and OS permissions; capabilities differ by OS |
| SHVIA engine | `scripts/stage-anna.mjs`, then `bundle.externalBin` | Optional `anna` executable matching the build host's target triple |
| Pentest engine | `scripts/stage-pentest.mjs` (release pinned in `pentest-engine.json`), then `bundle.externalBin` in `tauri.linux.conf.json` / `tauri.macos.conf.json` | Linux: ships in the installer. macOS: not bundled by default (`scripts/pentest-bundling.mjs`); the app installs the pinned copy on first use, with consent. Windows: none. Docker and the sandbox image the engine pulls on first use are separate requirements |
| Packet-capture sidecar | `scripts/stage-traffic-capture.mjs` (builds `src-tauri/traffic-capture` with `cargo build --release` and runs it once before staging), then `bundle.externalBin` in `tauri.linux.conf.json` / `tauri.macos.conf.json` | Linux and macOS only; `build-local.sh --no-traffic` skips it. The Linux build machine needs `libpcap-dev`, the `.deb`/`.rpm` depend on `libpcap0.8`/`libpcap`, and capture needs a permission grant at run time ([TRAFFIC/README.md](TRAFFIC/README.md)) |
| Claude runner | Bundled `.mjs`/`.json` and installers under `claude-runner/` | Node, runner installation, SDK and authorized Claude credentials; see [runner README](../claude-runner/README.md) |
| Codex runner | Bundled modules/installers/schema under `codex-runner/` | Node, installed runner and Codex CLI/app-server/login; see [runner README](../codex-runner/README.md) |

`stage-anna.mjs` selects `--from`, then `SHVIA_ANNA_BIN`, then `anna` on PATH. It probes
`--version`, checks the packaging floor and stages the target-named executable.
The minimum is defined in the script; a version merely printed in an old build log is not
a compatibility check. It is `anna` 0.16.5: gateway/memory requests must not follow redirects,
and this also includes 0.16.3's Auto shell approval fixes. Both staging and bundle reuse
reject an engine below that floor. A build machine whose PATH `anna` is older stops the build: install the current one
from SHVIA-CODE (`./install.sh` builds it from source) or pass `--anna <path>`.
**`install.sh` builds whatever its checkout holds, so update the checkout first (1.47.10).** Every refusal that says to
install prints the whole command, run from this repository's root: `git -C ../shvia-code pull --ff-only &&
../shvia-code/install.sh`, naming `../SHVIA-CODE` instead when that is the folder beside this one. The latest-Release
refusal, and the `fix:` line of `--source-check`, also say when that checkout's own `version.md` is behind the Release.
On samirb3 (11/12/2026) the checkout was 7 commits behind 0.17.0, and the old hint, `cd ../shvia-code && ./install.sh`,
would have installed the old engine again.
**A published build also requires the latest anna Release (1.44.1).** `./build-local.sh --publish` passes
`--exigir-ultima`, and both staging and bundle reuse then compare the engine with the latest Release of
`samirhvbr/shvia-code` (public GitHub API): an older one stops the publish, and so does not being able to read the
Release. `SHVIA_ANNA_ANTIGO_OK=1` publishes an older engine on purpose and says so in the log. A build that is not
published is not asked, and `build-local.ps1` (Windows, no `--publish`) does not pass the flag.
**And a published build carries anna (1.45.4).** The Mac 1.45.0 was published without it: the build Mac had no `anna`,
staging warned that the app would ship without the engine and went on, and the warning scrolled by in the log. With
`--exigir-ultima`, finding no anna (`--anna`, then `SHVIA_ANNA_BIN`, then PATH) now stops the staging and names three
ways out: install it with shvia-code's `install.sh`, name it with `--anna <path>`, or publish without it on purpose
with `--no-anna`. Such a publish does not reuse a bundle with no anna either (see [Reuso](#reuso-não-recompila-o-que-já-está-pronto)),
and before the upload a Mac publish checks the app that goes up (see [Publicar](#publicar---publish-macos-e-linux)).
Absence removes a stale staged binary in either case. In a build that is not published the build then goes on, and
`build-local.sh` leaves the missing sidecar out of `externalBin` (`build-local.ps1` passes an empty list). A path named with `--anna` or `SHVIA_ANNA_BIN` that does not exist is not an
absence: it stops the build (1.38.13), because a typo used to publish a release with no Code engine. `--no-anna`/`-NoAnna` therefore means **no bundled SHVIA
engine**, not that every other local/remote Code engine disappears. An independently
installed engine can still be discovered at runtime.

For a release, pass the intended public Anna binary explicitly with `--anna <path>` after
checking its published SHA-256, then inspect the packaged copy's version and hash. The floor
is a minimum, not a download or an exact release pin. Linux 1.40.3 carried Anna 0.16.2 because
it satisfied the old minimum; 1.40.4 raises that minimum rather than relying on a build-log warning.

### Before a build: which anna would a new package take? (1.46.8)

`node scripts/stage-anna.mjs --source-check` (also `npm run anna:check`) answers, in the terminal you run it from,
with the same lookup the staging uses. It prints:

- how the anna was chosen: an explicit path (`--from`, which `./build-local.sh --anna` passes), `SHVIA_ANNA_BIN`, or
  the first `anna` on PATH;
- its path and the version it reports;
- the floor result;
- the comparison with the latest shvia-code Release.

It also lists every other anna the terminal can see without choosing it: the rest of PATH in order, then
`~/.local/bin`, `~/.cargo/bin`, `/usr/local/bin` and `/opt/homebrew/bin`. It needs no earlier bundle and no `rustc`,
and it ends before anything is copied or removed.

```sh
# What a build from this terminal would take from PATH:
node scripts/stage-anna.mjs --source-check

# The binary named explicitly, as ./build-local.sh --anna ~/.local/bin/anna would pass it:
node scripts/stage-anna.mjs --source-check --from ~/.local/bin/anna
```

- **Exit codes.** `0` means a `--publish` would package that anna. `3` means a build or a publish would refuse it, or
  none was found; the `result:` line says which.
- **An explicit path is checked as an error.** A `--from` or `SHVIA_ANNA_BIN` path that does not exist, or a binary
  that does not report its version, is printed as an `ERROR` with exit `1`, as the staging treats it.
- **The latest Release can fail to answer.** If it cannot be read, or `SHVIA_ANNA_ANTIGO_OK=1` waives the comparison,
  the `latest:` line says so instead of passing.

Two cautions:

- **PATH depends on the shell.** On samirb3 (05/12/2026), `/usr/bin/anna` was 0.11.15 and `~/.local/bin/anna` 0.16.8.
  A terminal with `~/.local/bin` first takes 0.16.8. A shell with only the system PATH (read with `env -i sh -c`)
  takes 0.11.15, which is below the floor, and a non-interactive `ssh host cmd` can be that shell. Run the check in
  the terminal that will run the build.
- **This is the source of a NEW package.** What an installer already carries is read from that package, not from
  this terminal: `Contents/MacOS/anna` in the `.app`, or the `anna-*` file in an extracted AppImage or `.deb`.

## Pentest engine

The controlled assessment profile runs a local engine. It used to be something the operator
installed and updated by hand, and a Desktop with the right version (1.30.5) still said
"Pentest not detected" because the engine was a separate thing. On Linux it now ships inside the
installer, so updating the Desktop updates it. **On macOS it does not ship inside the app (1.33.0):
the signed app cannot start it from there, and the app installs the pinned copy on first use, with
the person's consent** (below, and ADR-046).

**What it is.** The SHVIA fork of Strix, frozen with PyInstaller (one file, about 94 to 118
MB per platform) by that repository's `pentest-binaries.yml`, and published on its GitHub
Release as `pentest-<target triple>` plus a `SHA256SUMS`. It is built there, not here: this
repository has no Python source and this build has no `pip` step.

**Where it lands.** When a build carries it, `externalBin` puts it beside the executable:
`/usr/bin/pentest` in the `.deb` (measured: `ShvIA_1.32.0_amd64.deb` is 117.7 MB, the engine 111.8 MB of it, and the packaged
`pentest --fork-version` runs), or `Contents/MacOS/pentest` in a Mac build made with
`SHVIA_BUNDLE_PENTEST_ON_MAC=1` or `--pentest <path>`. The `.rpm` and the AppImage were not built here. Since 1.33.0 the
app uses, in this order, a verified copy it installed itself (`<app data>/pentest-engine/<version>/pentest`, below), then
the one beside the executable (`motores::bundled_bin`), then none: no lookup on PATH, so what runs is always a pinned
build. With neither, it answers `E_PENTEST_NOT_BUNDLED`, which the page translates, instead of "update Pentest". Help →
About shows the engine in use and where it came from (`instalado`, `empacotado` or `não instalado`), the engine this
build pins (`pentest-engine.json`) and, from 1.35.10, the minimum the server asks for, so "Pentest not detected" on the
page can be told apart from a broken engine without opening the bundle.

**Staging.** `scripts/stage-pentest.mjs` takes `--from`, then `SHVIA_PENTEST_BIN`, then the
release pinned in `pentest-engine.json`: a version, the release URL and one SHA-256 per
target triple. A downloaded file is cached under `~/.cache/shvia/pentest-engine/` and is
checked against that hash on every build. What fails the build is a file that is there and
wrong: a hash that differs from the pinned one, an engine that does not run or does not print
a plain `X.Y.Z` for `--fork-version`, one below the floor, or one that prints a different
version than the manifest pins. A path named with `--from`/`--pentest` or `SHVIA_PENTEST_BIN`
that is not a file fails it too (1.38.13). What does not fail it is an absence (no network and no
cache, no asset for the platform): the build goes on without the engine and removes any engine an
earlier build staged. A publish is the exception (1.45.8): `build-local.sh --publish` passes `--publish`, and where
the platform bundles the engine by default (Linux) the same absence stops the build, the way a missing `anna` does
since 1.45.4. `--no-pentest` is the deliberate way to publish without it, and a Mac, which does not bundle the engine
by default, is not asked. `npm run prova:pentest` runs each of those cases against a local HTTP
server and keeps the floor in the script equal to the one in `compatibility.rs`.

**Windows.** The controlled profile refuses to run on Windows, so the engine is declared per
platform and the Windows build never asks for one.

**Raising the engine.** Publish the fork's Release (`pentest-binaries.yml` with `release_tag`),
copy one SHA-256 from its `SHA256SUMS` and one size per platform (`gh api
repos/samirhvbr/strix/releases/tags/<tag> --jq '.assets[] | "\(.name) \(.size)"'`) into
`pentest-engine.json` with the new version, and raise the floor in `stage-pentest.mjs` and `compatibility.rs` together only if
the Desktop needs something the older engine lacks.

**Then renew the samples (1.50.13).** The Desktop reads the engine's answers strictly, and its tests do it over samples of the
real thing (`src-tauri/src/code_bridge/pentest/*-v1-fixture.json`). They stayed those of 1.2.21 to 1.2.49 while the pin went to
1.2.60, so the tests said nothing about the engine that shipped. `pentest-samples.json` now names the engine that wrote them, and
`npm run prova:pentest` fails when it is not the pinned one, or when a sample was edited by hand. To renew, from a checkout of
the fork at the new tag, after `npm run pentest:stage` here:

```bash
uv sync
uv run pytest -q -p tests.conftest -p no:cacheprovider <this repository>/scripts/pentest_samples.py
```

The runs are synthetic, and the pinned binary itself prints the answers about a run directory. The one about a live run comes
from the checkout's own control socket, since no command prints it. Run `cargo test` after it: that is where a changed contract
shows.

**Which platforms the pin carries.** The ones this Desktop is published for: the Mac engine is Apple Silicon only (the app itself is universal since 1.44.2, but no Intel Mac engine is
built) and the Linux packages are x86_64 only, so the pin lists `aarch64-apple-darwin` and `x86_64-unknown-linux-gnu`, and
`npm run prova:pentest` and the Rust test `the_pin_offers_a_file_for_each_platform_and_refuses_a_malformed_one` refuse a pin
that forgets one of them. The pin has one version, and a platform's file has to answer exactly that version, so a platform
with no binary for it cannot stay on an older engine: it is left out, and a build for it carries no engine
(`E_PENTEST_NOT_BUNDLED`). Put the entry back with the binary built for it.

**While GitHub Actions is locked** (since 26/10/2026) the Release's files come from `scripts/build-pentest-local.sh --upload`,
run once on each machine from a clean checkout of the tag (the fork's `docs/PENTEST/pentest-binaries.md`, "Without Actions").
Pin the digest that the `--upload` run prints at its end, not the one of an earlier run without `--upload`: the build does not
reproduce the same bytes twice, and the file on the Release is the one the upload run built. Check the pin against the
Release before committing it: `gh api repos/samirhvbr/strix/releases/tags/<tag> --jq '.assets[] | "\(.name) \(.size) \(.digest)"'`.

**Probe time.** A one-file build unpacks itself on every start: `--fork-version` takes about
2.6 s on Linux, cold or warm (measured). On one Mac it took 15.3 s the first time and 5.3 s the next
(29/10/2026), mostly waiting on the system, so the probe deadline is 20 s on Linux and 60 s on macOS,
and the first start of an installed copy gets 120 s (`docs/pentest-compatibility.md`).

**macOS: measured on one Mac, cause not proved.** A signed 1.32.3 (hardened runtime) carried the
engine and its About said `saiu com erro 255: [PYI-12883:ERROR] Failed to load Python shared library
/var/folders/2d/…` (28/10/2026). The same file starts outside the bundle, which is what
`stage-pentest.mjs` proves on the build machine before bundling it. The likely cause is library
validation: a PyInstaller one-file engine unpacks libraries that are signed ad hoc, and the hardened
runtime refuses libraries that do not carry the app's Team ID. That is the reading that fits, not a
measurement: the system's own reason came after the path, and the first version of About kept 80
characters, which ended inside it (it keeps 200 now). **So a Mac build does not bundle the engine by
default** (`scripts/pentest-bundling.mjs`: Linux yes, macOS only with `SHVIA_BUNDLE_PENTEST_ON_MAC=1`,
Windows never; an engine named with `--pentest` is always bundled) and the app downloads the pinned
copy when the person agrees (below). For a build that does carry the engine, `build-local.sh` runs
`Contents/MacOS/pentest --fork-version` from inside the built `.app`, the way the app does (stdout
only, the same 60 s deadline), **in every macOS build that carries the engine, signed or not**, and
the build does not finish if the engine does not print a version. It reports what happened (the
exit status or signal, or that it did not answer in time) and what the engine wrote to stderr.
A build with no standalone `.app` (`--bundles dmg` deletes it) is refused too, because the engine
could not be shown to start; build with the default bundles or `--no-pentest`.
`npm run prova:motor-no-mac` runs the real function against fake engines (answers, junk, error with
stderr, killed, hangs, no `.app`, no engine, not a Mac).

The two ways to make the BUNDLED copy start each cost something, and neither was taken: build the
engine on the Mac with `--codesign-identity` (its libraries then carry the Team ID) and pass it with
`--pentest`, or add `com.apple.security.cs.disable-library-validation` to the app's entitlements,
which weakens library validation for the whole app, not only the engine. What the app does instead
needs neither.

**Installing the engine on first use (1.33.0).** `code_bridge/pentest/engine.rs`. When the engine in
use is missing or does not start, `pentestCompatibility` says `engine.installable` and the page shows
an "Install the engine" button. It calls `pentestInstallEngine`, which only asks: a native dialog
names the file, size, version, source (`github.com/samirhvbr/strix`, the pinned Release), destination
(`<app data>/pentest-engine/<version>/pentest`) and the start of the SHA-256. Declining changes
nothing; no administrator password is involved. What is fetched is pinned in `pentest-engine.json`
(release, file, SHA-256, and now exact `bytes`), the download is https-only to GitHub's own hosts
with redirects followed by hand, cut at the pinned length, built in a scratch folder, started with
`--fork-version` and moved into place only if it answers the pinned version. The installed copy is
preferred over the bundled one and re-checked against the pinned SHA-256 at every use. Since 1.40.0 the dialog's first button
("Instalar e manter atualizado") also leaves a standing agreement, and a Desktop update that moves the pin then installs the new
engine by itself the next time the app opens (`docs/pentest-compatibility.md`, ADR-046). When raising
the engine (below), the new `bytes` go in with the new hashes, or `npm run prova:pentest` fails.

**Why About says what failed.** Help → About asks the engine the same question the app asks and
names the cause in one sentence: `encerrado pelo sistema (sinal 9)` (a refused signature looks like
this from outside), `não respondeu em 20 s`, `saiu com erro 255: <first line of stderr>` (a
PyInstaller engine that cannot load its libraries says so there), `o sistema bloqueou a execução`,
`arquivo não encontrado`, `resposta ilegível`. The page still gets one code
(`E_PENTEST_VERSION_UNKNOWN`) for all of them.

## Targets por SO

- **Linux** — `.deb` + `.AppImage` (+ `.rpm`), via `targets: "all"` do `tauri.conf.json`,
  **+ `.pkg.tar.zst`** (Arch), que não vem do bundler do Tauri — ver
  [Arch Linux](#arch-linux-pkgtarzst--repo-pacman).
- **macOS** — `.dmg` + `.app.tar.gz`, one universal app for Apple Silicon and Intel since 1.44.2 —
  see [Universal Mac build](#universal-mac-build-1442).

### Universal Mac build (1.44.2)

The Mac build targets `universal-apple-darwin` ([ADR-052](decisoes.md#adr-052--the-mac-build-is-universal-one-app-for-apple-silicon-and-intel)).
The update endpoint gives every Mac the same `.app.tar.gz`, so one app with both slices is what serves Intel
Macs without a second updater file or an endpoint that picks by architecture.

- **Build machine:** Apple Silicon, with `rustup target add x86_64-apple-darwin` and Rosetta
  (`softwareupdate --install-rosetta --agree-to-license`). Every Intel slice is run under Rosetta before it
  is bundled.
- **Sidecars:** `scripts/stage-mac-universal.mjs` (step D8) adds `<name>-x86_64-apple-darwin` and joins it
  with the Apple Silicon one into `<name>-universal-apple-darwin`, the three files Tauri reads.
  - `anna`: built from the shvia-code checkout (`$SHVIA_CODE_DIR`, else the `shvia-code` folder next to this
    repository's main checkout) with `cargo build --release --locked --target x86_64-apple-darwin`. The
    checkout must be clean and at the version of the staged anna, and the Intel binary must answer the same
    `anna X.Y.Z`. `--anna-x86_64 <path>` (or `$SHVIA_ANNA_BIN_X86_64`) names one instead.
  - `traffic-capture`: built from `src-tauri/traffic-capture` for x86_64 and run once with
    `--list-interfaces`.
  - The Pentest engine: refused. No Intel Mac engine is published, and a Mac build does not bundle it by
    default (ADR-046). On an Intel Mac the app offers no engine to install (`engine::offer` finds no
    `x86_64-apple-darwin` entry in `pentest-engine.json`), so Pentest is not available there.
- **Output:** Tauri writes under `src-tauri/target/universal-apple-darwin/release/bundle`; the script moves it to
  `src-tauri/target/release/bundle`, so the manifest, the reuse check and the publish read the usual place.
  The files are `ShvIA_<version>_universal.dmg` and `ShvIA.app.tar.gz`.
- **Gate:** after the build and again before a publish, every executable in `Contents/MacOS` must carry
  `arm64 x86_64` (`lipo -archs`), read from the `.app.tar.gz` that existing installs download. Before a publish,
  `Contents/MacOS/anna` must also be there, with both slices, unless `--no-anna` (1.45.4).
- **`--mac-arm-only`:** an Apple Silicon-only build for a quicker local test. `--publish` refuses it: an
  Intel Mac updated to it could no longer start the app.
- **Windows** — `.msi` (WiX) + `-setup.exe` (NSIS).

## Pré-requisitos

- **Comum:** Node 20.19+ or 22.12+ (the locked Vite requirement; CI uses Node 22), npm and stable Rust. Local runner requirements are additional to the Tauri build toolchain.
- **Linux (Debian/Ubuntu):**
  `sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf`
- **Linux (Arch):**
  `sudo pacman -S --needed base-devel webkit2gtk-4.1 curl wget file openssl libayatana-appindicator librsvg xdotool patchelf`
  (`base-devel` traz `makepkg` + `fakeroot`, que empacotam o `.pkg.tar.zst`)
- **macOS:** `xcode-select --install`.
- **Windows:** Rust + MSVC ("Desktop development with C++") e WebView2 (já vem no Win 11).

Check the WebView2 runtime on the actual Windows machine; the documented MSVC toolchain
and a compiled crate do not prove the WebView/clipboard/microphone or installer works there.
On Linux, install the WebKitGTK development packages for compilation and provide the
runtime packages required by the produced package. The VM workaround below is a runtime
workaround, not evidence of desktop/GPU acceptance.

## Local verification before packaging

Run Node scripts from the repository root. Rust's manifest is under **`src-tauri/`**:
use `--manifest-path src-tauri/Cargo.toml` from the root, or change into that directory
before running Cargo. A bare root-level `cargo clippy` has no manifest to use.

```bash
npm ci
npm run prova:bump
npm run prova:doc
npm run prova:politica
npm run prova:runner-version
```

For Rust checks, first stage every sidecar the platform's Tauri config declares (the Tauri build
script refuses a missing `externalBin` file): a usable `anna` with `npm run anna:stage`, and on
Linux or macOS also the capture sidecar with `npm run traffic-capture:stage` and the engine with
`npm run pentest:stage`. On macOS the last one stages nothing by default (see
[Pentest engine](#pentest-engine)) while `tauri.macos.conf.json` still declares it, so use
`SHVIA_BUNDLE_PENTEST_ON_MAC=1 npm run pentest:stage` or override `externalBin` with
`TAURI_CONFIG`. Then install the Codex runner as described by its
[README](../codex-runner/README.md). The suite contains an installed-runner `--version` smoke
check. Then:

```bash
cargo test --manifest-path src-tauri/Cargo.toml --locked
cargo clippy --manifest-path src-tauri/Cargo.toml --locked --all-targets -- -D warnings
```

A clean checkout has no `src-tauri/binaries/` because those files are ignored. CI prepares
inert `anna-<triple>`, `traffic-capture-<triple>` and `pentest-<triple>` stand-ins before Rust
tests; it never packages those files. Its separate
no-sidecar compile check uses `TAURI_CONFIG='{"bundle":{"externalBin":[]}}'`. Do not ship a
stand-in or mistake that compile override for a working Code engine. The full preparation,
PowerShell prerequisites and additional packaging/signing contract proofs live in
[ci.yml](../.github/workflows/ci.yml) and [plataformas.yml](../.github/workflows/plataformas.yml).

## Versão

`version.md` é a **fonte única**. O `scripts/sync-version.mjs` propaga para
`package.json`, `tauri.conf.json`, `Cargo.toml` e os lock files — roda no `prebuild`
(npm) e via `npm run version:sync` (o `build-local` chama antes de buildar).
The six carriers are `package.json`, `package-lock.json`, `claude-runner/package.json` (the
runner answers `--version` from it), `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and
`src-tauri/tauri.conf.json`; `npm run prova:bump` checks them and the pre-commit hook refuses a
commit whose staged carriers disagree with `version.md`. The Codex runner keeps its own version
in `codex-runner/package.json`, which is not a carrier.

## Rodar o app empacotado numa VM/sem GPU

Em ambiente **remoto/VM/NVIDIA sem acesso a DRM**, o app empacotado pode abrir com
**janela em branco** (quirk do WebKitGTK — ver [decisoes.md](decisoes.md), ADR-006).
Para abrir ali, rode com **`WEBKIT_DISABLE_DMABUF_RENDERER=1`** (render por
software). Não afeta o build, só a execução. Em máquina com GPU real, abre normal.

## Arch Linux (`.pkg.tar.zst` + repo pacman)

O bundler do Tauri 2.x não gera pacote pacman, então ele sai do
[`packaging/arch/PKGBUILD`](../packaging/arch/PKGBUILD), que **reempacota o `.deb`**
recém-gerado em vez de recompilar. Dois caminhos, escolhidos pela distro que roda
o build (o `build-local.sh` detecta por `/etc/os-release`, `ID` + `ID_LIKE`):

| Build roda em | Ferramenta | Resultado |
|---|---|---|
| Arch (ou derivada) | `makepkg` com o PKGBUILD | pacote nativo, com hook de pós-instalação |
| Debian/Ubuntu | `fakeroot fpm -s dir` over the extracted `.deb` payload | Same package name, dependencies, origin marker and root ownership in the tar and `.MTREE` |

The Debian/Ubuntu path requires `fakeroot` as well as `fpm`, `zstd` and
`libarchive-tools`. `fpm` normalizes the tar's ownership to `root:root`, but its
`.MTREE` generation reads filesystem metadata. Running it under `fakeroot` keeps
both consistent when building as an ordinary user; otherwise `pacman -Qkk` reports
UID/GID mismatches for correctly installed files. If `fakeroot` is missing, the
build skips the Arch package and prints the installation command.

`npm run prova:pacman` exercises the real packaging block with a small DEB fixture
on Linux as a non-root user (requires `dpkg-deb`, `fpm`, `fakeroot`, `bsdtar` and
`zstd`). Before publication, install the generated package in an isolated Arch
environment and run `pacman -Qkk shvia-desktop`; it must report no altered files.

As duas rotas têm de entregar pacote **equivalente** — mesmo nome (`shvia-desktop`),
mesmas dependências e o marcador de origem dentro. Não é preciosismo: até a 1.1.17 a
rota `fpm` saía sem o marcador e com outro nome (`shv-ia`), e o pacote publicado dessa
forma entregou ao usuário do Arch um update que falha no fim do download
([ADR-029](decisoes.md#adr-029--o-guard-do-auto-update-não-pode-depender-do-empacotamento)).
A rota `makepkg` segue sendo a preferida — ela é nativa e tem uma lista de deps só —,
mas nenhuma das duas é "best-effort".

Quem instalou o `shv-ia` antigo migra sozinho: o PKGBUILD e o `fpm` declaram
`replaces`/`conflicts` para aquele nome, e o `pacman -Syu` troca o pacote.

> ⚠️ **`-Syu` migra; `-U` NÃO.** Medido em 16/08/2026 num Arch de verdade (pacman
> 7.1.0): `replaces` só é consultado em transação de **sync**. Instalando o arquivo
> à mão com `pacman -U`, o pacman vê apenas o `conflicts`, pergunta *"Remove
> shv-ia?"* e, sem resposta, aborta com **`unresolvable package conflicts
> detected`**. Não é defeito do PKGBUILD — é semântica do pacman —, mas é um beco
> sem saída para quem instala pelo arquivo, que é justamente o caminho de quem não
> tem o repo configurado (ver o fim desta seção). Saída: `pacman -Rdd shv-ia` antes,
> ou responder `y` ao prompt.
>
> Pelo `-Syu`, o mesmo cenário sai limpo: *"Replace shv-ia with
> shvia/shvia-desktop? [Y/n]"* com default **Y**, remove o antigo, instala o novo e
> o marcador `instalado-por` sobrevive à troca.

Avulso, a partir de um `.deb` que já está no disco:

```bash
cd packaging/arch && makepkg -f
SHVIA_DEB=/caminho/x.deb makepkg -f     # apontando outro .deb
```

### No Arch, quem atualiza é o pacman — não o app (ADR-028)

O `tauri-plugin-updater` não tem instalador de pacman: `bundle_type()` só devolve
`Deb`/`Rpm`/`AppImage`/`Msi`/`Nsis`. Como o pacote sai do payload do `.deb`, o
binário chega marcado como **DEB** — e o plugin rodaria `pkexec dpkg -i`, que não
existe no Arch, **depois** de baixar ~80 MB.

Por isso o pacote instala `/usr/share/shvia-desktop/instalado-por` com o conteúdo
`pacman`, e o [`src-tauri/src/updater.rs`](../src-tauri/src/updater.rs) lê esse
arquivo: havendo versão nova, ele **avisa e manda rodar `pacman -Syu`** em vez de
oferecer o download. É um contrato entre os dois arquivos — mudou um, mude o outro.

E o app **não depende só desse contrato** (ADR-029): mesmo sem o marcador, um install
que se diz `deb` num sistema sem `dpkg` é impedimento suficiente para não oferecer o
download. É o que segura o caso de um pacote pacman montado por fora do PKGBUILD —
inclusive um empacotado errado por nós.

O `--publish` sobe, junto dos artefatos, o banco do repositório
(`shvia.db`, `shvia.db.tar.gz`, `shvia.files`, `shvia.files.tar.gz`, gerados por
`repo-add`). Do lado do usuário, em `/etc/pacman.conf`:

```ini
[shvia]
SigLevel = Optional TrustAll
Server = https://ai.shvia.org/storage/desktop
```

`SigLevel = Optional TrustAll` porque o pacote **não é assinado por GPG** — a
assinatura minisign do pipeline cobre os artefatos do updater, e o pacman não a
entende. Assinar o repo com GPG é o passo que falta para tirar o `TrustAll`.

O banco é regerado a cada build e lista **só a versão corrente**: a máquina de build
só tem o pacote que ela acabou de gerar, e o repo existe para servir a última versão.

Sem `repo-add` no PATH (no Debian ele vem em `pacman-package-manager`), o `.pkg` ainda
é publicado — só não há `pacman -Syu`, e a instalação vira `pacman -U <arquivo>`.

## Distribuição

Delivery is **local-first**, as in SHVTERM: users get the installers from the server
(`ai.shvia.org/storage/desktop/`, through `--publish` and the updater), never from GitHub.

**Since 1.6.6 the GitHub Release is the record of what went out.** `--publish` attaches the
files it just sent to the server — installers, their `.sha256`, and `release.json` — to the
Release of the same version (`gh release upload <version> … --clobber`). Before that, every
Release had 0 assets (finding f121), and nothing recorded which installers were published for
which OS: the server's `release.json` is overwritten by each publish. The repository was
confirmed **public** through GitHub metadata on 2026-10-15; do not treat Release assets as
private storage. The earlier storage-cost decision was recorded on 23/09/2026.

The [Release workflow](../.github/workflows/release.yml) creates the version's GitHub record
when `version.md` changes on the default branch. That is separate from producing installers,
publishing them to the download server and accepting an installed update. A Release entry
alone does not prove that every OS has an artifact or that the server serves it.

## Assinatura / notarização

### macOS — ✅ in `build-local.sh`

**Why it matters:** an unsigned app is *"damaged"* to macOS, which offers to **move it to the
trash** when it is opened after a **download or transfer** (the app carries the *quarantine*
attribute). The fix is **sign (Developer ID) + notarize + staple**.

On macOS, `build-local.sh` does it by itself:

1. **Signs.** It finds the `Developer ID Application` cert in the keychain and exports
   `APPLE_SIGNING_IDENTITY`; `tauri build` signs the `.app` with the *hardened runtime*.
2. **Notarizes + staples.** It picks the notarization credential (below) and exports it;
   `tauri build` uploads the app to Apple, waits for the verdict and staples the `.app`, and
   the script does the same for the `.dmg`.
3. **Reports verification.** At the end it runs `codesign --verify`, `spctl` (Gatekeeper)
   and `stapler validate`. The publish gate is narrower: it requires strict `codesign`
   verification for an available `.app` and a stapled ticket for an available `.dmg`.
   `spctl` and the `.app` ticket check in the earlier reporting function do not themselves
   abort publication. See the gate boundary below; this source review did not certify
   any artifact's Developer ID, notarization or Gatekeeper acceptance.

**The credential: an App Store Connect API key (since 1.6.39).** Until 1.6.38 it was the
app-specific password of the Apple ID. That password went to `notarytool` as `--password`, on
the command line of a process that waits minutes for Apple, and anything on the Mac could read
it in `ps` for that long. Tauri's bundler notarizes the `.app` the same way, so changing only
the script's own call would not have closed it. With the API key, `notarytool` gets
`--key <path to .p8> --key-id --issuer`, and nothing secret goes on the command line.

The order `build-local.sh` follows (`escolhe_credencial_de_notarizacao`):

1. `APPLE_API_KEY` + `APPLE_API_ISSUER` + `APPLE_API_KEY_PATH` from the environment.
2. Otherwise, the one `~/.shvia/AuthKey_<KEYID>.p8` (the Key ID comes from the file name)
   with the issuer ID in `~/.shvia/apple-api-issuer`. If there are two keys, it refuses to
   guess: set `APPLE_API_KEY`.
3. Otherwise, the old app-specific password in the keychain (service `shvia-notarize`),
   with a warning each build.
4. Otherwise, an available signing identity can sign the build without notarization.
   The normal DMG publish path then fails its ticket check; an app-only publish has the
   narrower gate described above and must not be called notarization-verified.

When the key is used, `APPLE_ID`/`APPLE_PASSWORD` are **unset**, even if `signing.env`
exported them, so Tauri is never left to choose between two credentials. A half-configured
key (the file without the issuer, or a Key ID naming a file that is not there) is reported by
name before the build goes back to the password. `npm run prova:notarizacao` runs the real
functions against fakes and reads the argv `notarytool` would have received.

#### Creating the key: once, about 5 minutes (the owner's step)

You need the **Account Holder** or **Admin** role in the Apple Developer team (S65UBCTPN5).

1. Open App Store Connect › Users and Access › Integrations › App Store Connect API
   (<https://appstoreconnect.apple.com/access/integrations/api>), tab **Team Keys**. If the page
   first asks to request access to the API, the Account Holder does that once.
2. Click **+** (Generate API Key). Name: `shvia-notarize`. Access: **Developer**, which is
   what Tauri's guide asks for and is enough for notarization. Click **Generate**.
3. Copy the **Issuer ID** shown above the table (a UUID) and save it:
   ```bash
   mkdir -p ~/.shvia && printf '%s\n' 'PASTE-THE-ISSUER-ID' > ~/.shvia/apple-api-issuer
   ```
4. In the new key's row, click **Download**. **Apple lets you download it only once.** It
   saves `AuthKey_<KEYID>.p8`, where `<KEYID>` is the Key ID column. Move it into place:
   ```bash
   mv ~/Downloads/AuthKey_*.p8 ~/.shvia/ && chmod 600 ~/.shvia/AuthKey_*.p8
   ```
   Keep a copy in the password manager, as you do with `updater.key`. If it is lost, revoke
   it on the same page and generate another; nothing already notarized is affected.
5. Check that Apple accepts it (it lists the past submissions, or an empty list):
   ```bash
   xcrun notarytool history --key ~/.shvia/AuthKey_<KEYID>.p8 --key-id <KEYID> \
     --issuer "$(cat ~/.shvia/apple-api-issuer)"
   ```
6. `./build-local.sh` should now print
   `✔ notarização: chave de API <KEYID> (App Store Connect) — nada secreto na linha de comando`.
7. After one notarized build with the key, retire the password. Remove it from the keychain
   (`security delete-generic-password -s shvia-notarize`) and revoke it at
   [account.apple.com](https://account.apple.com) › Sign-In and Security › App-Specific
   Passwords.

On another Mac that builds releases, repeat steps 3–4 with the same `.p8` from the password
manager: one key serves every machine. It never goes in the repo, in `signing.env`, or in chat.
Tauri's own reference: <https://v2.tauri.app/distribute/sign/macos/>.

### Assinatura do updater (obrigatória a partir da 1.0.0)

O par minisign existe desde 28/07/2026 e a **pública** está no `tauri.conf.json`
(ADR-022). A **privada** vive na máquina de release + no cofre, e precisa estar
disponível **antes** do build — sem ela o Tauri não grava os `.sig`, o `release.json`
sai sem o campo `signature` e o servidor passa a responder `204` para todo mundo (o
app nunca oferece o update, em silêncio).

**Configuração da máquina de release: dois arquivos, e nada de `export`.**

```
~/.shvia/updater.key     a chave privada (copiada da outra máquina de release)
~/.shvia/updater.pass    A SENHA e mais nada — sem export, sem aspas
```

```bash
chmod 600 ~/.shvia/updater.key ~/.shvia/updater.pass
./build-local.sh --publish     # build + sobe pro servidor
```

O `build-local.sh` (1.1.9+) lê os dois **sozinho**, sem `signing.env`, sem variável de
ambiente e sem depender do terminal aberto — que é o ponto: `export` morre quando a
janela fecha, e o sintoma disso é "ontem assinava, hoje não", sem nada ter mudado no
repo.

A senha é resolvida nesta ordem, e a primeira que existir vence:

| ordem | de onde | serve para |
|---|---|---|
| 1 | `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` no ambiente | teste pontual |
| 2 | `~/.shvia/updater.pass` (ou `$SHVIA_UPDATER_PASS_FILE`) | os três SOs |
| 3 | keychain, item `shvia-updater` | só macOS |

O keychain (item 3, entrou na 1.1.8) é melhor que arquivo — mas é **só macOS**:
`security` não existe no Linux nem no Windows, e um `signing.env` que o chama sem
guarda devolve senha **vazia em silêncio** ali. Por isso a resolução mora no script e
não no arquivo de credenciais.

O `release-manifest.mjs` avisa em amarelo quando **nada** foi assinado — se esse aviso
aparecer, a chave não chegou ao bundler e o release não serve para auto-update.

### Rotating the updater key (prepared in 1.6.40; publishing it is the owner's act)

The pubkey is **compiled into every installed client**, so a rotation cannot be a swap. It
takes **one transition release** that installed clients still accept (**signed with the OLD
key**) and that already carries the **NEW pubkey**, which every client it installs checks from
then on. Every release after it is signed with the new key.

⚠️ **The cost, chosen with the rotation.** A client that skips the transition release (still on
an older version when the next one is published) can no longer update itself: it rejects the
new key's signature. It has to be reinstalled by hand, from the site or the GitHub Release.
That is why the transition release stays the latest for a while before the next one goes out.

The steps:

1. **Generate the new pair** on the release Mac. `-w` writes `…key` and `…key.pub`, and the
   command asks for the new password:
   ```bash
   npx tauri signer generate -w ~/.shvia/updater-next.key
   printf '%s\n' 'THE-NEW-PASSWORD' > ~/.shvia/updater-next.pass && chmod 600 ~/.shvia/updater-next.*
   ```
   Put both (the key and the password) in the password manager now, next to the current ones.
2. **The transition commit.** Put the content of `~/.shvia/updater-next.key.pub` in
   `src-tauri/tauri.conf.json` → `plugins.updater.pubkey`, bump the version, and write the
   CHANGELOG entry ("…carries the new updater pubkey (key rotation, transition release)").
   Land it.
3. **Build and publish the transition release with the OLD key**, which is still
   `~/.shvia/updater.key`:
   ```bash
   ./build-local.sh --publish --transicao-de-chave     # macOS, then Linux
   ```
   `--transicao-de-chave` declares it. The build reads the previous release's pubkey from
   the last version tag, refuses when it equals the one in `tauri.conf.json` (nothing rotated,
   or the transition already shipped), and checks the signing key and every manifest signature
   against the **previous** pubkey instead of the new one. Without the flag, the old key after a
   pubkey change is refused, and the refusal points to the flag. On Windows, `build-local.ps1`
   signs with whatever `TAURI_SIGNING_PRIVATE_KEY` holds. For this one release, that must be the
   old key.
4. **Hold.** Leave the transition release as the latest long enough for the installed base to
   pass through it. How long is your call. Each client checks 20 s after it starts and every
   6 h (`updater.rs`), so a machine that is used daily passes through within a day. Arch
   installs update through pacman (ADR-028) and never check this key.
5. **Swap the keys** on every release machine (and in the password manager):
   ```bash
   mv ~/.shvia/updater.key ~/.shvia/updater-retired.key && mv ~/.shvia/updater.pass ~/.shvia/updater-retired.pass
   mv ~/.shvia/updater-next.key ~/.shvia/updater.key && mv ~/.shvia/updater-next.pass ~/.shvia/updater.pass
   ```
   Keep the retired key offline. It still signs updates that every pre-transition client
   trusts, which makes it a secret to keep, not to throw away carelessly.
6. **The next release is normal:** `./build-local.sh --publish`. The key proof now requires
   the new key, which matches `tauri.conf.json`.

`npm run prova:transicao` runs the real functions in temp git repositories, with the old
pubkey on a tagged release and the new one on the transition commit.

### Publicar: `--publish` (macOS e Linux)

`./build-local.sh --publish` sobe os artefatos desta plataforma + o `release.json` por
`scp` e **verifica pela URL pública**. Destino padrão em `SHVIA_PUBLISH_DEST`
(sobrescrevível com `--dest`), base pública em `SHVIA_PUBLIC_BASE` (`--base-url`).
Uma senha só — é um `scp` com todos os arquivos; `ssh-copy-id root@HOST` elimina o
prompt de vez.

Três coisas que o passo manual não fazia, e cada uma corresponde a um erro real:

1. **A lista sai do próprio `release.json`.** No macOS o artefato do updater
   (`ShvIA.app.tar.gz`) mora em `bundle/macos/` e o `.dmg` em `bundle/dmg/` — um
   `scp` de um diretório só perde exatamente o arquivo que o updater baixa
   (aconteceu em 28/07/2026). Artefato declarado no manifesto e ausente no disco
   **aborta** a publicação em vez de subir um manifesto quebrado.
2. **O manifesto publicado é baixado ANTES de gerar o novo**, para o merge de
   plataformas acontecer sozinho. Sem isso, publicar do macOS apaga a entrada do
   Windows que estava no servidor, e o sintoma é nenhum: build passa, endpoint
   responde, e só os usuários de Windows param de receber update. Isso substitui o
   passo manual de "copiar o `release.json` de uma máquina para a outra".

   **Since 1.46.14 the publish says when it does NOT merge, and shows the impact before the upload.**
   The download merges only when the published manifest is the same version as this build. A new
   version starts the manifest over with this platform alone, and every other platform is offered
   nothing until it publishes that version too. The Mac publish of 1.46.7 replaced a 1.46.2
   manifest that had macOS and Linux. From then on the server answered `204` to every Linux
   install, including those below 1.46.2, which had been offered 1.46.2. The log had said
   "o manifesto novo mescla em cima disto".
   - The line after the download now says which of the two happens: same version, merged; or a
     new version, starting over with nothing of the published one kept. `release-manifest.mjs`
     names the platforms it drops when it starts over.
   - Between the manifest and the upload, `scripts/publish-impact.mjs` compares the published
     manifest, as `fetch_remote_manifest` kept it (`src-tauri/target/release.published.json`),
     with the `release.json` about to go up. It uses the server's own rule (shvia-web
     `app/Http/Controllers/Api/DesktopUpdateController.php`): the platform's `version` when the entry has one,
     else the manifest's; macOS served the `.app.tar.gz`; Linux the `.AppImage`, `.deb` or `.rpm`
     by `?bundle=`; Windows the `-setup.exe` or `.msi`, each falling back to the other; an
     artifact without `signature` does not count.
   - For each platform it prints the version offered today and after the upload, and whether the
     platform is added, updated, older (a downgrade), preserved, removed or was already absent.
     Where a platform has several formats, one more line gives every format's before and after,
     separated by « · ». Then it lists every update offered today that would not
     be offered after: a platform removed, a format removed, or an older version. A platform that
     was already absent is not a loss.
   - With nothing published (`404`, the first publish) every platform is added or absent. With
     `SHVIA_PUBLISH_SEM_MESCLAR=1` the published manifest is still downloaded, for the preview
     only. When it cannot be read, the preview says the impact on the other platforms is unknown.
     A failed read without that variable still aborts the publish, before the preview, as since
     1.6.20.
   - The preview never stops the publish and never changes `release.json`: the format,
     signatures, checksums and the merge rule are the same. Refusing a partial publish is a
     separate decision.
   - **Since 1.46.15 only a manifest this run generated is compared.** `release-manifest.mjs`
     writes a receipt as its last step (`src-tauri/target/release-manifest.receipt.json`): the
     run's id that `build-local.sh` sets, a status (`ok`, or `no-artifacts` when it wrote nothing)
     and the sha256 of the bytes it wrote. The preview accepts `release.json` only when the
     generator exited 0, the receipt has this run's id and that sha256, the version is
     `version.md`'s, this platform has this build's artifacts and every entry has file, size and
     sha256. Otherwise it says the impact could not be determined, and why, and compares
     nothing: a failed generation, one that found no artifact, a leftover `release.json` or the
     published copy left by the merge never read as «every platform preserved». A failure to keep
     the published copy only makes the preview say the published side was not read.
   - **Since 1.46.17 a publish is REFUSED when that cannot be proved** (the owner's decision of
     07/12/2026). `publish_release` runs the same rules as a mandatory check, separate from the
     preview, twice and before any upload:
     - first thing, `publish-impact.mjs --check-publish`. The generator must have exited 0, and
       its receipt must carry this run's id, status `ok`, a non-empty list of this build's files and
       this platform. The sha256 of `release.json` must be the receipt's, and its version
       `version.md`'s. So a leftover `release.json`, the published copy left by a failed or empty
       generation, a file changed after the generation, or another version is refused before the
       Mac, Apple-signature and key checks even run;
     - right before the `scp`, `--stage-publish src-tauri/target/publish-stage/<run id>` (one
       directory per run since 1.46.22; before, one shared `publish-stage`). Every artifact
       `release.json` lists for this platform must be in the bundle exactly once (it used to be the
       first `find` match), with the size and sha256 `release.json` declares, and its `.sha256` file
       stating the same. It is copied into the stage directory and hashed again there, and
       `release.json` is written there from the bytes that were checked. Those copies are the `scp`
       list and the GitHub Release attachments, so nothing can change between the check and the
       upload. The stage directory is emptied by each publish and released after a successful
       attachment; when the attachment is pending, its files move to a folder of their own
       (step 4 below).

     A refusal prints `PUBLISH REFUSED`, the reason, what to do (run the publish again so the
     manifest is regenerated, or rebuild the package with `--force`) and «Nothing was sent». It
     returns before the `scp` and before the GitHub Release step. `SHVIA_PUBLISH_SEM_MESCLAR=1` changes
     only the merge, never this check. Unchanged:
     - a partial publish with a valid manifest goes through, and the loss of a platform stays
       information;
     - other platforms' entries kept by a same-version merge are only checked for completeness,
       since their files are not on this machine;
     - local builds without `--publish` and the reuse path (it regenerates `release.json` in the same
       run) work as before;
     - a same-platform entry kept from another machine must still be in this bundle, as before, and
       now with the declared bytes.

   **Since 1.46.22 one run per checkout.** Two runs of `build-local.sh` in one checkout share the
   checkout itself (`git pull`, `npm ci`, `version:sync`), the bundle, the root `release.json`, the
   generation receipt and the copy of the published manifest. A second run could rebuild,
   regenerate or re-fetch while the first was between its checks and its `scp`, or while it kept a
   pending attachment. Giving each path a run id would not cover the bundle and the checkout, so
   the run takes one lock and holds it for its whole length.
   - **The lock.** `src-tauri/target/.build-local.lock` is taken with `mkdir` right after the
     options are read, before `git pull`. Its `owner` file holds the pid, host, run id, start and
     mode. It is released by the `EXIT` trap: on success, on an error, on Ctrl-C and on `kill`
     (`INT`, `TERM` and `HUP` now exit through it). Every run takes it, publish or local build.
   - **A second run is refused** before doing anything, with exit 2. The message names who holds
     the lock and why the runs cannot overlap. It says to wait or stop that run, and that parallel
     work needs another checkout (`git worktree add …`).
   - **A lock left by an interrupted run is cleared by the next run.** On the same host, the lock is
     left behind when its pid is gone or no longer runs `build-local`. A lock without an `owner`
     file counts as left behind once it is a minute old. The lock is moved aside before removal,
     after re-reading its owner. A lock held on another host is never cleared: the message gives
     the `rm -rf` to run once nothing runs there.
   - **The staging is per run:** `src-tauri/target/publish-stage/<run id>`. `--stage-publish`
     empties only it, a successful attachment removes only it, and a pending attachment keeps it.
     An interrupted run's staged copies are never removed by the next run, which names them when
     it clears that lock.
   - **The run id** (`MANIFEST_RUN_ID`) is set once at the start. The lock owner, the generation
     receipt, the staging directory, the stage receipt and any pending-attachment folder all carry
     it.
   - **`scripts/release-manifest.mjs` run by hand** (`npm run release:manifest`) refuses to write
     while another live run holds the lock. `build-local.sh` passes its own run id, so its own call
     passes.

   **Since 1.46.23 the hand generation takes the lock too, and the lock has one implementation.**
   In 1.46.22 a hand generation only looked for another holder. It could find the checkout free,
   start rewriting `release.json` and the generation receipt, and a `--publish` started meanwhile
   took the lock under it. Two hand generations never excluded each other either. Now:
   - **One implementation: `scripts/checkout-lock.mjs`.** `build-local.sh` calls it (`acquire` and
     `release`, with its run id and its shell's pid), and `release-manifest.mjs` imports it. The
     rules are written once, in Node.
   - **Mutual exclusion in both orders.** A hand generation takes the lock (mode
     `release-manifest`) before touching anything and keeps it until it exits, releasing it on exit,
     Ctrl-C, `kill` or a closed terminal. Whoever starts first keeps the checkout until the end, and
     the other is refused, writing nothing: `build-local.sh` with exit 2, the generation with exit 1.
   - **The D9 generation of `build-local.sh` works under its parent's lock.** The lock's owner is
     the run named by `SHVIA_MANIFEST_RUN_ID`, and its pid is the generator's parent pid. It neither
     takes nor releases the lock. Anyone else passing that run id is still refused.
   - **The owner is atomic.** It is written to a temporary file inside the lock and renamed into
     place, then read back. If that fails, the lock just created is removed and the run stops:
     nothing runs without a complete owner.
   - **A fresh lock is never taken as free.** A lock without a readable, complete owner (pid, host,
     run id) counts as held for a minute after it was created, then as left behind. 1.46.22's
     `key=value` owners are still read.
   - **Release only by the owner.** A lock is removed only when its owner names the releasing run's
     id and pid, and it is moved aside before removal. A run that finds its lock replaced by
     another's leaves it, and says so. In 1.46.22 a run also removed a lock that had no owner file.
   - **Kept from 1.46.22:** an interrupted run's lock is cleared by the next run (same host, pid gone
     or no longer running the program that took it). Another host's lock is refused with the
     `rm -rf` to run. The staging is per run.

   **Since 1.46.31 `build-local.ps1` takes the lock too, before it changes the checkout.** Until then
   only its D9 generation took the lock, for the generation's own length. Two Windows runs on one
   checkout, or a run and a hand generation, could sync Git, run `npm ci`, sync the version, delete
   the bundle and stage anna under each other. Now:
   - **Taken before the git sync**, through the same `scripts/checkout-lock.mjs acquire`, and held to
     the end. The owner is the PowerShell process (`$PID`) with a run id of its own. A run that finds
     the lock held stops before `git pull`, `npm ci` or any removal, and the reason comes from
     `checkout-lock.mjs`. When the holder is the same PowerShell window (an earlier run there did not
     release it), the script says so.
   - **The D9 generation works under it.** It is started by the script, so its parent pid is the
     owner, and `SHVIA_MANIFEST_RUN_ID` names the run for that call only. `release-manifest.mjs`
     recognises the lock (`heldByParent`) and neither takes nor releases it.
   - **Released in `finally`** (success, error, Ctrl+C), and only while the lock is still this run's.
     The release never throws, so the build's own error is the one that surfaces.
   - **No `--marker`.** The owner is the PowerShell session, whose command line need not name the
     script, so a live pid alone holds the lock.
   - **Unchanged:** `build-local.sh`, the hand generation (`npm run release:manifest`) and the lock's
     rules.

   **Investigating a refusal at step 4/4 on Windows (1.47.6).** The D9 generation can be refused by the lock of the
   very build that started it.
   - **What is covered and what is a hypothesis.** CI covers the normal run: `windows-installer.yml` runs
     `build-local.ps1` in Windows PowerShell with `actions/setup-node`'s `node.exe`, and it passed on #304. The case
     below is a hypothesis from the 1.46.31 record, not reproduced, and is left for the test batch.
   - **The symptom.** Step 4/4 ends with `release-manifest falhou (exit 1)`. Just before it, `checkout-lock.mjs` prints
     "Another run is using this checkout: pid <P> on <host>, run <id>, build, since …".
     - When `<P>` is this window's `$PID` and `<id>` starts with `build-local-ps1-<P>-`, the holder is this same build:
       its own generator did not recognise the lock.
     - The script's `finally` then releases the lock as usual.
   - **What recognition takes.** `release-manifest.mjs` calls `heldByParent` in `scripts/checkout-lock.mjs`, and it
     needs all three of these:
     - **the run id:** the owner's run id equals `SHVIA_MANIFEST_RUN_ID`, which `build-local.ps1` sets to its own run
       id (`build-local-ps1-<pid>-<12 hex>`) for the D9 call only;
     - **the parent pid:** the owner's pid equals the generator's parent pid (`process.ppid`). The owner pid is the
       PowerShell `$PID`, so `node` must be started by this PowerShell directly;
     - **the host:** the owner's host equals the generator's `os.hostname()`.

     If any of the three fails, the generator tries to take the lock itself, finds the build's, and refuses.
     - A refusal that names "another machine" points at the host.
     - One that names this window points at the parent pid or the run id.
   - **The suspected cause: an intermediate process.**
     - **What it is:** `node` resolves to a launcher that starts the real `node.exe` as its own child. Examples are
       some version managers' shims, or a `node.cmd` run through `cmd.exe`.
     - **Why it breaks:** the generator's parent is then the launcher, not `$PID`.
     - **What still works:** the `acquire` at the start of the build, which gets `--pid $PID` explicitly. Only the
       generator's own `process.ppid` changes.
   - **First, `Get-Command node -All`,** in the window that runs the build. It lists every command named `node` that
     PowerShell can run, in the order it resolves them: aliases and functions (from the profile) before applications,
     and applications in `PATH` order. The first line is the one the script runs. Its `CommandType` and `Source`
     show:
     - **an alias or a function:** a wrapper from the profile. Read it with `(Get-Command node).Definition`;
     - **a `.cmd` or `.bat`:** started through `cmd.exe`, so an intermediate by construction;
     - **a `.ps1`:** runs inside this PowerShell, so not an intermediate by itself;
     - **an `.exe`:** the folder it comes from, such as the official installer's `C:\Program Files\nodejs`, an
       nvm-windows link, a Scoop or Chocolatey shim folder, or a Volta folder.

     It does not show whether that `.exe` is Node itself or a launcher. Both appear as an `Application` with a path,
     and a folder name is a hint, not proof.
   - **The process evidence still needed.** Collect it without running the build and without touching the lock:
     - **The parent of `node`.** In the same window, read `$PID`, then `node -p "process.ppid"` and
       `node -p "process.execPath"`.
       - A `ppid` equal to `$PID` means `node` starts directly here.
       - A different one is the intermediate's pid. `execPath` then names the real `node.exe`, which may differ from
         `Get-Command`'s `Source`.
     - **The intermediate itself:**
       `Get-CimInstance Win32_Process -Filter "ProcessId=<ppid>" | Select-Object ProcessId, ParentProcessId, Name, ExecutablePath, CommandLine`.
       Its `ParentProcessId` should be `$PID`.
     - **The failing run's holder line,** as printed in the refusal: pid, host, run id and mode.

     Without this evidence, a refusal at step 4/4 is not attributed to an intermediate.
   - **Keep the lock.**
     - Do not remove `src-tauri\target\.build-local.lock` while a build runs.
     - Do not set `SHVIA_MANIFEST_RUN_ID` by hand.
     - Do not finish a refused build with `npm run release:manifest`. That is a hand generation with its own lock and
       its own run id, not this build's D9 step.
     - If the evidence shows an intermediate, run the build from a window where `node -p "process.ppid"` equals
       `$PID`, for example with the real `node.exe`'s folder first in that window's `PATH`. The generator then
       recognises the lock as designed.
     - Changing what `heldByParent` accepts needs its own measured change.

   **Since 1.45.4 a Mac publish checks that the app carries anna.** Before the upload, the `.app` inside the
   `.app.tar.gz` that goes up must have `Contents/MacOS/anna` with both slices, unless `--no-anna`
   (`verify_macos_anna`, next to the `lipo` check). The reuse path passes through it too. It is the second line
   behind the staging, which already refuses a publish with no anna (see
   [What is packaged](#what-is-packaged-and-what-must-exist-at-runtime)). `npm run prova:sem-anna`.

   **Since 1.6.22 an unsigned Mac build cannot be published.** `--publish` with `--no-sign` is
   refused before anything runs, and at publish time on macOS the `.app` must pass
   `codesign --verify --deep --strict` and the `.dmg` `stapler validate` — the reuse path, which
   never re-signs, passes through this check too. `npm run prova:apple`.

   **Since 1.6.21 the key of every signature is checked before the upload.** The keyid of each
   `signature` in `release.json` must match the pubkey compiled into the clients; a mismatch
   or an unreadable one aborts, and nothing is sent. The build-time key proof never ran on the
   reuse path, and on a fresh clone it was "deferred" before `npm ci` and never ran again —
   it now runs right after `npm ci`. `npm run prova:chaves`.

   **Since 1.6.20 a failed download aborts the publish.** Before, a timeout, a 5xx, a refused
   connection or unreadable JSON all counted as "nothing published", and the upload replaced
   the server's manifest with one holding only this platform — the loss above, triggered by
   a flaky network. Only HTTP 200 (merge) and 404 (first publish ever) are trusted now. To
   discard the published manifest on purpose: `SHVIA_PUBLISH_SEM_MESCLAR=1 ./build-local.sh
   --publish`. Proven by `npm run prova:manifesto` (a local HTTP server, the real function).

   **E o merge é por ARTEFATO, não por plataforma (1.1.19).** "Uma máquina por
   plataforma" deixou de valer no Linux: a Arch gera o `.pkg.tar.zst` (`makepkg`,
   ADR-028) e a Debian não. Enquanto a plataforma inteira era substituída, publicar
   da Debian apagava do manifesto o pacote pacman que a Arch tinha publicado — com
   o mesmo sintoma nenhum do caso acima, só que um nível abaixo e mais difícil de
   ver, porque as duas máquinas escrevem em `linux`. Agora as entradas se acumulam
   por nome de arquivo dentro da versão, o build atual sempre vence no rehash, e o
   log diz quais artefatos foram **preservados** de outra máquina. Versão nova
   continua descartando o manifesto inteiro — nada de outra release sobrevive.
3. **Verificação pela URL pública, não pelo diretório.** Confere o `sha256` do
   artefato assinado baixando-o de verdade — é o que pega upload truncado, cujo
   sintoma seria falha de assinatura sem explicação.

O `.sig` **não** sobe: o conteúdo dele já está embutido no `release.json`.

4. **Then the same files go to the GitHub Release** of the version (see *Distribution*). This
   step **never fails the build**: the server copy is what users download, the Release copy is
   the record. With no `gh`, no Release yet (it is created by `release.yml` when `version.md`
   reaches `master`), or a failed upload, it warns and the attachment stays pending. Proven by
   `npm run prova:anexa`, also in CI.

   **Since 1.46.18 a pending attachment can be finished later with the same files, with no build
   and no second `scp`.** Until then the run printed a `gh release upload` command naming the
   checked copies in `src-tauri/target/publish-stage`, by relative and unquoted paths, and removed
   that folder right after, so the command pointed at nothing.
   - **Attached:** the copies in `publish-stage` are released, as before.
   - **No `gh`, no Release yet, or a failed upload:** `guarda_anexo_pendente` keeps the files in
     `src-tauri/target/release-attach-pending/<version>-<run id>/`: the checked copies of
     `publish-stage` move there, and the pacman database files are copied. Nothing else writes in that folder. `--stage-publish` empties only
     its own staging directory (`publish-stage/<run id>` since 1.46.22), a build removes only `bundle` folders, and each run has a new id. So a
     later publish, even one that fails its attachment too, neither removes nor replaces it.
   - It prints that the server publish is complete and the attachment is pending, and why, and the
     folder. Since 1.46.19 it writes `pending.json` there (version, repository, platform, and each
     file's name, size and sha256) and copies `scripts/attach-pending.mjs` into it. Then it prints the command
     to finish: `node <folder>/attach-pending.mjs`, quoted for the shell, which works from any
     directory, days later, after the checkout moved.
   - **Since 1.46.20 the record names every file the publish sent, kept or not.** Until then a
     file whose copy failed was named once in that day's output and then left out of
     `pending.json`, so a recovery days later could confirm the others and exit 0 without it. The
     keeping and the record are now one step, `attach-pending.mjs --record`, which gets the whole
     `PUBLICADOS` list and records each file in `pending.json` (`schema: 2`, `expected`):
     - **`kept`**: the copy matches its trusted reference in size and sha256. The references come
       from the checked `release.json`, trusted only when its sha256 is the one in this run's
       generation receipt, for `release.json` itself and the artifacts of this platform. Since
       1.46.21, for the `.sha256` files they come from the **stage receipt**
       (`src-tauri/target/publish-stage/<run id>/.stage-receipt.json`); 1.46.20 rebuilt them as
       `<sha256>  <name>` plus LF and called a valid CRLF copy incomplete. `--stage-publish` writes it before
       the `scp`, with the size and sha256 of each checked copy, bound to the run id and the
       manifest's sha256. A `.sha256` file is sent in whatever format the check accepts (LF, CRLF,
       other spacing), so its bytes are recorded as sent, never rebuilt. The installer's hash
       written inside it is still checked by the #290 flow, and says nothing about the text file's
       own bytes. A stage receipt that is missing, or names another run or another manifest, leaves
       the `.sha256` files without a reference, and `reference_limits` says why;
     - **`incomplete`**: a copy that does not match its reference. It is removed and never taken as
       valid;
     - **`missing`**: a copy that failed, with the reason; any partial file is removed;
     - **`kept-unreferenced`**: a file with no trusted reference (the pacman database files, or
       everything when the receipt or the manifest cannot be read, which goes to
       `reference_limits`). Its copy's own size and sha256 are recorded and labelled as no proof.

     A folder created with nothing kept still gets its record. When the folder cannot be created,
     the publish lists every file that went to the server and is not on the Release, and says the
     checked copies are emptied by the next publish.
   - **The recovery and files not kept, or without a reference (1.46.20).**
     - A file with a reference that is not here, or whose copy changed, is never sent. If the
       Release already has it with the recorded size and sha256, it is confirmed. Otherwise it
       stays **NOT KEPT**, with the size, sha256 and source to put it back; once put back, the next
       run sends it.
     - A file without a reference is **UNVERIFIABLE**: never uploaded or confirmed, since a
       same-named asset proves nothing, and left to a check by hand against the server's copy.
     - Either keeps the run at exit 3 with the file named, and the folder is kept with no hint to
       remove it.
     - A 1.46.19 record (`schema: 1`) is still read. It lists only the files kept that day, so a name
       it omitted cannot be rebuilt from it, and the recovery says so at the start and next to any
       advice to remove the folder.
   - **The recovery never overwrites (1.46.19).** In 1.46.18 the printed command was `gh release
     upload … --clobber`, which, run later, could replace what another platform had attached in
     between. `attach-pending.mjs` checks the repository and the tag on
     GitHub (it never creates either), then goes file by file:
     - the kept copy must still be the recorded one (size and sha256), or it is not sent;
     - a name the Release does not have is uploaded **without** `--clobber`;
     - a name it has with the same content (size, then GitHub's sha256 `digest`, else a download
       hashed here) is skipped;
     - other content under the same name, or content that cannot be compared, is left on the
       Release as it is, and the file stays pending, named in the report. `release.json` too: a
       Linux publish of the same version may have attached a manifest that lists macOS and Linux,
       and a late macOS recovery must not replace it. The report says whether that manifest
       already lists this folder's files with the same sha256;
     - an upload that fails (another process may have attached the name in between) reads the
       Release again and compares, never forcing.

     It exits 0 only when a final, read-only listing confirms every file of `pending.json` on the
     Release: the name, an upload in state `uploaded`, the recorded size and the recorded sha256
     (GitHub's `digest`, else a download hashed on disk). This covers files it attached and files
     that were already there, so one replaced by another of the same size, one that disappeared,
     or a half-uploaded one keeps it at 3, named with the reason. A failed final listing is 3 too,
     even when every file was already there. Only then does it print the `rm -rf` of the folder,
     and never while a check was inconclusive. It can be run again after a partial failure, since what is already there
     is skipped. It never builds, sends anything to the server, creates a tag or a Release,
     deletes an asset, or deletes the folder. It prints the `rm -rf` of the folder once nothing is
     pending.
   - The same notice is repeated after the timing table.
   - The run still ends with status 0: the server publish succeeded, and the attachment is the
     record. The integrity checks of 1.46.17 and partial publishes are unchanged.

### `signing.env`: opcional (as credenciais já são resolvidas sozinhas)

**This file loader belongs to `build-local.sh` (macOS/Linux).** The Windows PowerShell
script resolves the updater key from its environment or `~/.shvia/updater.key` and
`updater.pass`; it does not source a POSIX `signing.env`/`build.env`. Signing credentials
are release-machine inputs, never files to inspect or include in a documentation review.

Com `~/.shvia/updater.key` + `~/.shvia/updater.pass` no lugar, **não é preciso arquivo
de credenciais nenhum** — esta seção existe para quem precisa apontar outro destino de
publicação, outra chave, ou guardar a senha no keychain do Mac.

No macOS, para não ter arquivo de senha:

```bash
security add-generic-password -U -s shvia-updater -a "$USER" -w
```

O `security` pede a senha escondida e a guarda no **keychain**, o mesmo lugar onde a
senha de notarização já mora (`shvia-notarize`). O `build-local.sh` consulta esse item
sozinho quando não há `~/.shvia/updater.pass`.

Se ainda quiser o arquivo de credenciais, ele pode ficar no repo
(`cp signing.env.example signing.env && chmod 600 signing.env`) ou **fora dele** —
sobrevive a clone novo, a `git clean -xdf` e a apagar a árvore inteira:

```bash
mkdir -p ~/.config/shvia
cp signing.env.example ~/.config/shvia/build.env && chmod 600 ~/.config/shvia/build.env
```

Mesmo modelo de arquivo, mesmo endereço que o SSHVTERM-DESKTOP já usa
(`~/.config/sshvterm/build.env`): a máquina de release é a mesma, e um hábito só para
os dois repos é menos coisa para lembrar. A ordem de procura é
`$SHVIA_BUILD_ENV` → `./signing.env` → `~/.config/shvia/build.env`, e vence o primeiro
que existir.

O `build-local.sh` carrega o arquivo **sozinho** e **anuncia na primeira linha** qual
deles carregou — "o build saiu assinado ou não" não pode depender de um arquivo
invisível, e com dois endereços possíveis o caminho na tela é o que evita editar um
arquivo enquanto o build lê o outro.

Duas escolhas do formato:

- **Guarda o caminho da chave, não a chave** — via substituição de comando:
  `TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.shvia/updater.key)"`. O arquivo fica com o
  caminho (um `signing.env` vazado sem a chave não assina nada) e a variável recebe o
  conteúdo, que é o que o `tauri build` exige.

  > ⚠️ **Não use `TAURI_SIGNING_PRIVATE_KEY_PATH`.** Ela funciona no
  > `tauri signer sign`, mas o **bundler a ignora** e só reclama no FIM do
  > empacotamento. Descoberto do jeito caro em 28/07/2026: um build do SSHVTERM
  > assinou e notarizou o `.app`, gerou o `.dmg`, e só então morreu com "A public key
  > has been found, but no private key". O preflight recusa esse caso agora.
- **Não é `.env`.** O Vite lê `.env` neste projeto (só expõe `VITE_*` ao bundle, então
  nada daqui vazaria para o JavaScript) — mas `.env` é o nome que toda ferramenta
  procura, e já houve incidente de `.env` sobrescrito nesta máquina. É também o padrão
  já usado no SSHVTERM-DESKTOP.

`signing.env` está no `.gitignore`; o `.example` é versionado. O `.example` usa
`${VAR:-...}`, então um `export` feito no shell **vence** o arquivo — um teste pontual
não é sobrescrito por ele.

### A chave é exigida ANTES de compilar (e é UMA para as três máquinas)

Como o bundle gera artefato de updater, o build **exige**
`TAURI_SIGNING_PRIVATE_KEY`. O script verifica isso no primeiro segundo — o Tauri só
reclamaria no fim do empacotamento (na máquina Linux, em 28/07/2026, custou **2m01s**
de compilação antes de abortar com `A public key has been found, but no private key`).

A variável estar preenchida **não é prova**, então o preflight assina um arquivo
descartável (~1s) e checa as duas coisas que sobram:

1. **A senha abre a chave.** Senha errada aborta o `tauri build` no último passo, e
   leva os minutos de compilação junto.
2. **É a chave do par publicado.** O keyid da assinatura é comparado com o da `pubkey`
   do `tauri.conf.json`. Este é o caro: com a chave de outro par o build termina, o
   release sai, e **todo cliente já instalado recusa o update** — quem está na versão
   antiga fica preso nela, e o próprio updater não conserta isso depois. Não é
   hipótese: esta máquina tem mais de uma chave minisign no disco
   (`~/.shvia/updater.key`, `~/.tauri/*.key`, a do SSHVTERM) e todas são igualmente
   válidas aos olhos do bundler.

Em árvore recém-clonada (sem `node_modules`, que o `npm ci` só instala no passo
seguinte) não há CLI para a prova: o script avisa que adiou e segue — buscar a CLI da
rede dentro de um preflight que se vende como instantâneo seria pior.

O par é **único** (ADR-022): a mesma chave que assina o release do macOS assina o do
Linux e o do Windows. Cada máquina de build precisa dela no ambiente — copiada pelo
gerenciador de senhas, nunca por chat.

Para empacotar sem chave (teste, não publicável): `--no-sign`. O build sai **sem**
artefato de updater em vez de abortar.

### Reuso: não recompila o que já está pronto

Se já existe build **desta versão** no disco e nenhuma fonte mudou, `build-local.sh`
pula `npm ci`/`version:sync`/`tauri build` e vai direto ao manifesto (e à publicação,
com `--publish`). Existe para o caso de esquecer o `--publish` e não pagar um rebuild
inteiro só para subir arquivo que já existe — na prática, 2s em vez de minutos.

"O arquivo existe" **não** é o teste, e o macOS mostra por quê: o artefato do updater
é `ShvIA.app.tar.gz`, sem versão no nome. O script confere o **`sha256` do
`release.json`** (é o que dá identidade ao arquivo) e, além disso, **recompila se
qualquer fonte for mais nova que o artefato** — senão editar código sem bumpar a
versão publicaria binário velho, assinado, como se fosse a versão nova.

**The source list covers what the bundle is made from, not only the code (1.38.13).** Until 1.38.12 it
missed four inputs: `pentest-engine.json`, which is compiled into the app and picks the Linux engine;
`tauri.linux.conf.json` and `tauri.macos.conf.json`, which declare the sidecars and the `.deb`/`.rpm`
dependencies; and `src-tauri/traffic-capture/`, the capture sidecar's source. A commit that only bumped
the Pentest pin was reused and published the old pin. `npm run prova:reuso` now reads every
`tauri*.conf.json` and every `include_str!`/`include_bytes!` in the Rust source, and checks that each
source root is also in `ENTRADAS_DO_BUILD`, the inputs `--publish` refuses to ship uncommitted.

**The engine is checked too (1.35.4).** Staging the `anna` runs only on the rebuild path, so until
1.35.3 a reused bundle ignored `--anna` (the owner's Mac reused 1.35.3 with `--anna` 0.15.3 and kept
the older engine). Before reusing, `scripts/stage-anna.mjs --reuse-check` finds the `anna` this run
would package, with the same lookup it stages with, and compares its version with the staged
`src-tauri/binaries/anna-<triple>`. The build is redone when an `anna` asked for by name
(`--anna`, `$SHVIA_ANNA_BIN`) is another version than the bundle's, when the one on PATH is
**newer**, when the bundle has none and this run would package one, and with `--no-anna` when the
bundle carries one. An older `anna` on PATH does not displace the bundle's. The reuse line says
which engine it keeps ("anna in the bundle: …"). On a publish (1.45.4), a bundle with no `anna` is not
reused when none is found either: the check answers "rebuild" (exit 3), and the staging on that path refuses
the absence before `tauri build` compiles anything. What runs first is the rebuild's preamble: the preflight, the
updater-key check, `npm ci`, `version:sync`, the removal of the old bundle and, on a Mac, the signing setup, which
stops the build first, with its own message, if its credentials are missing.

**And so are the other choices of the run (1.38.13).** `--bundles`, `--pentest`, `--no-pentest` and
`--no-traffic` also act only on the rebuild path, and until 1.38.12 a reused bundle ignored them:
`--bundles deb` published every installer of the build before it, and a default run after a
`--no-pentest` build published without the engine. A finished build now records its `--bundles` in
`src-tauri/target/release/bundle/.bundles` (`all` without the flag), and the reuse needs the same
value; a bundle from before 1.38.13 has no record and is rebuilt once. `stage-pentest.mjs
--reuse-check` compares, by SHA-256, the staged engine with the one this run would bundle (the
named file, the pinned asset, or none on a Mac by default), and `--no-pentest` needs no staged
engine. On a publish (1.45.8), a pin with no asset for a platform that bundles the engine is "rebuild" too, and the
staging on that path refuses it before compiling. The capture sidecar must be staged unless `--no-traffic`, and absent with it.

Para forçar: `--force`, ou apague `src-tauri/target/release/bundle`.

> **Windows:** o `build-local.ps1` ainda **não** tem o `--publish` — publique à mão
> lá, mandando o `-setup.exe`/`.msi` **e** o `release.json`, e confira o `sha256`
> pela URL pública antes de confiar.

### Windows — no code-signing certificate, by decision

The owner answered "only Apple" on 23/09/2026: Apple Developer stays, and there is **no
Windows certificate**. Windows installers go out unsigned, and SmartScreen shows its
"unknown publisher" warning. That warning is the known cost, not a defect to chase.
`build-local.ps1` still signs when `SHVIA_WIN_CERT_THUMBPRINT` or `SHVIA_WIN_PFX` is set,
and without either it builds unsigned and says so.

⚠️ **E14: the trap waiting for the day a certificate exists.** Found in the 23/09 review and
not fixable blind. In `build-local.ps1`, `tauri build` writes the updater's `.sig` first, and
**then** `Invoke-Signing` runs `signtool`, which rewrites the installer's bytes. The manifest
then carries the new sha256 with the **old** `.sig`, and every installed Windows client would
reject that update. The fix is to let Tauri sign during the bundle
(`bundle.windows.signCommand`), so the updater signature is made over the signed bytes. It is
only verifiable with a certificate and a Windows machine building (E1, 1.6.8), so it waits for
both. Until then the ordering is harmless, because nothing is signed.

## CI (GitHub Actions) — testes sim, matriz de release ainda não

**Checks have run through CI since 01–02/09/2026** (finding G-24). The current
[ci.yml](../.github/workflows/ci.yml) runs on pushes to the default branches, pull requests
and manual dispatch. On Ubuntu it prepares Node 22, stable Rust/Clippy and Tauri system
dependencies, then runs:

- The splash's server-settings proof (`prova:bootstrap`), runner policy/protocol tests, the
  runner module-load probe, a real SDK shell-directory regression and the PowerShell
  installer checks.
- Version carriers, the pre-commit guard, document-version freshness and the installer,
  manifest, updater-key, key-transition, Apple-signing, notarization, reuse, no-sidecar,
  Pentest-engine staging (`prova:pentest`), macOS engine start (`prova:motor-no-mac`),
  committed-tree, Windows build-script and Dependabot proofs named by `package.json`.
- With inert stand-ins for the three sidecars: an installed Codex-runner smoke check through
  `cargo test --locked`, Clippy with `--locked --all-targets -- -D warnings`, the capture
  sidecar crate's own `cargo test` and Clippy, a no-sidecar `cargo check --locked`, and
  `cargo-deny check` for advisories, bans, licenses and sources on both lock files (the app's
  and `src-tauri/traffic-capture`'s, against the same `deny.toml`).

The workflow file is the complete gate list; the description above is not a claim that
the latest remote run passed. Several packaging proofs use temporary files, fake tools or
local HTTP servers. They exercise contracts without producing a signed release.

**The release matrix remains absent.** Historically, mac/win/linux `tauri-action`
packaging was removed in 0.4.6 for cost; the Enterprise/10x discussion below records the
owner's September decision rather than current account billing. Restoring CI packaging,
signing and updater publication requires a separate architecture decision. GitHub's
version-record workflow already exists and should not be confused with that missing
installer pipeline.

### Platforms (1.6.37)

**Historical gap closed by the platform workflow:** `ci.yml` runs on Ubuntu, so the code behind `cfg(target_os = "windows")` and
`cfg(target_os = "macos")` — `windows_ipc.rs`, `macos_ipc.rs`, and the gates in `lib.rs`,
`tray.rs`, `updater.rs` and others — was never compiled in CI. The Windows build did not compile
from 0.9.0 to 1.6.8, two months, and nothing said so.
[plataformas.yml](../.github/workflows/plataformas.yml) now runs on matching pushes/PRs
when `src-tauri/**` or that workflow changes, and by manual dispatch:

- **Windows GNU** — `cargo clippy --locked --target x86_64-pc-windows-gnu --all-targets -- -D warnings` on Ubuntu, with
  MinGW-w64: `tauri-build` compiles the icon and manifest resource with
  `x86_64-w64-mingw32-windres` (through `embed-resource`) even for a check.
- **macOS** — `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked` on `macos-latest`, the platform the
  releases are built on, plus the capture sidecar crate's `cargo test` and Clippy (its macOS-only code is compiled there).
- **Windows MSVC** (since 1.12.4) — Clippy with the same locked/all-targets/warnings gate
  and `cargo test --locked` on `windows-latest`, matching the installer toolchain.

All three Cargo jobs run from `src-tauri`. The macOS/MSVC jobs install the Codex runner
before its smoke test, and each platform prepares its own sidecar stand-in. None opens
the GUI or runs an installed update. [Windows acceptance](roteiro-validacao-windows.md)
and [microphone/clipboard acceptance](roteiro-microfone-e-colar.md) remain separate.

The owner's answer on 23/09/2026 was Enterprise, macOS included at the then-recorded 10x
multiplier; the path filter was chosen to scope checks to changes that can affect native
code. This review did not recheck plan, pricing or quota. The platform jobs compile, lint
and test; they do not package or sign, and release builds stay local.

### Windows installer, for validation only (1.45.9)

[windows-installer.yml](../.github/workflows/windows-installer.yml) builds the Windows installers on
`windows-latest` with this repository's `build-local.ps1 -NoAnna -NoSign -SkipGitPull`, under Windows
PowerShell 5.1, and then `scripts/windows-installer-smoke.ps1` installs the newest Windows installer on
a Release, installs the new build over it, starts the installed app (it must stay up, WebView2 must
create its profile and the first-start runner install must finish) and runs the bundled runner
installers the way the *Instalar runner* button does. It runs on manual dispatch and on pull requests
that change `build-local.ps1`, the smoke or the workflow.

It is **not** the release matrix above. With no updater key and no certificate in CI, the installers
are unsigned and carry no updater artifact; they are uploaded as a workflow artifact kept 14 days and
must never be attached to a Release. Why it exists: the only Windows installer on a Release is 1.44.1,
production's updater answers `204` to `windows-x86_64` (measured 02/12/2026), and checking a current
Windows build otherwise needs a Windows machine with Rust and the MSVC Build Tools. Signing in, the
Code folder and the first task stay in [the Windows runbook](roteiro-validacao-windows.md), section W.

### Windows updater rehearsal, through the app (1.46.3)

[windows-updater-rehearsal.yml](../.github/workflows/windows-updater-rehearsal.yml) measures the other way a
Windows install changes version: the app's own updater, asked from *Ajuda → Verificar atualizações…*, against
the server the app is configured for. On a disposable `windows-latest` runner:

1. **build job** (`scripts/windows-updater-rehearsal.ps1 -Phase Build`): two minisign key pairs made for the
   run; test versions A and B (`<X.Y>.9001` and `<X.Y>.9002`) built with `build-local.ps1 -NoAnna -NoSign
   -SkipGitPull -SkipNpmCi`, so the bundler signs the installers and `release-manifest.mjs` writes
   `release.json` as for a release; B signed again with the second key; both private keys deleted before the
   upload. The rehearsal public key reaches the build only through `TAURI_CONFIG`: `tauri.conf.json` keeps
   the production key and the `ai.shvia.org` endpoint, and the phase checks they did not change;
2. **rehearse job** (`-Phase Run`): a CA made for the run, trusted in `LocalMachine\Root`; A installed
   silently; its `server.json` pointed at `https://localhost:8443`, where
   `scripts/updater-rehearsal-server.mjs` answers like SHVIA-WEB's `DesktopUpdateController::show()` (a port
   of its 204 rules and `?bundle=` choice) and logs every request with the reason for its answer. Three
   scenarios from A: no Windows package (`204`), B signed by the second key, and B offered, accepted in the
   native dialog, installed by the updater and running.

It runs on pull requests that change the rehearsal or `src-tauri/src/updater.rs`, and on manual dispatch
(where `builds_from_run` reuses an earlier run's A and B and runs only the rehearsal). The test installers
are kept 2 days for that and must never be attached to a Release: their key no longer exists. Passing here
says the app's update path works on Windows; it does not make an update available to anyone, which still
takes a Windows build published with the real key and its `release.json` on the server.

### Dependabot (1.6.35)

`.github/dependabot.yml` watches every manifest: `cargo` in `src-tauri/`, `npm` at the root and
in `claude-runner/` and `codex-runner/`, and the workflows' `github-actions`, weekly on Monday
morning (São Paulo time). Patch and minor updates come grouped, one PR per directory; each major comes
alone. Vulnerability alerts and security updates were recorded enabled in the repository
settings on 23/09/2026; this review checked the versioned configuration, not the current
settings. The owner chose "complete" over "security + patch/minor only".

**A Dependabot PR is a proposal, never a merge.** Its commit is `Bump x from a to b`, with no
version and no CHANGELOG entry. Merging it as it is breaks the commit rule and publishes no
Release. To land one, take its change into one `X.Y.Z - ...` commit with the CHANGELOG entry
and the bump (`echo X.Y.Z > version.md && node scripts/sync-version.mjs`). **Then leave the PR
alone.** Closing it by hand works like `@dependabot close`: Dependabot does not propose that
update again. That is the wrong message when the commit took a different version, as 1.6.36
did (3.21.0, the first patched `serde_with`, instead of the proposed 3.23.0). Dependabot closes
a PR that `master` no longer needs by itself.

`dtolnay/rust-toolchain` is ignored on purpose. It is pinned to a commit of its `stable`
branch, and Dependabot would move it to the default branch, whose action needs a `toolchain`
input that `ci.yml` does not pass. Update it by hand: the SHA of `stable` and the date in the
comment.

`npm run prova:dependabot` (in CI) fails when a tracked `package.json` or `Cargo.toml` has no
entry, or when an entry points at a directory without one. A new runner directory cannot fall
out of the updates without anyone noticing.
