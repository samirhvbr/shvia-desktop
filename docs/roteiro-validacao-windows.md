# Windows validation runbook (the owner runs it)

> **Why this exists.** The Windows build did not compile from 0.9.0 to 1.6.8. Since 1.6.8 it
> compiles, and since 1.6.37 CI cross-checks it on every change to `src-tauri/`. CI checks the
> `x86_64-pc-windows-gnu` target, while the real build is MSVC (`x86_64-pc-windows-msvc`). Since
> 1.12.4 a `windows-latest` job in `plataformas.yml` also compiles, lints and tests the MSVC target
> and runs `install.ps1` for the Codex runner, so a compile break or a failing test there shows up
> in the PR; it does not RUN the app. The first time the owner's build script ran on Windows
> (26/09/2026) it failed twice where no Linux proof could look (1.7.2, 1.7.3). The first Windows
> installer on a Release is the owner's **1.44.1** (built 26/11/2026), and it is still the only one.
> The owner answered "I'll do it — send the runbook" on 23/09/2026.

## What is known before the Windows machine (02/12/2026)

- **Install: one installer, two months old.** Releases 1.44.2 to 1.45.8 carry Linux and macOS
  files and no Windows file. A person installing today gets 1.44.1, from before the Code mode's
  «Autorizar esta pasta» opens the dialog at the project folder (1.45.1) and before the agent's
  browser stopped counting as an app window (1.45.5).
- **Update: production offers nothing to Windows.** Measured on 02/12/2026 with the call the app
  makes, `GET https://ai.shvia.org/api/v1/desktop/update/<target>/1.44.1?bundle=nsis`:
  `linux-x86_64` and `darwin-aarch64` get `200` with 1.45.8, `windows-x86_64` gets `204`. The
  server reads the platforms of the latest `release.json`, and the latest one has no `windows`.
  So a 1.44.1 install never updates by itself, and *Verificar atualizações…* says there is none.
  That ends only when a Windows build is published with its `release.json` (`build-local.ps1`
  has no `--publish`, see [build](build.md)). Until then the update is running a newer
  installer over the old one, which is what step W2 below does.
- **Runner install: broken on Windows until 1.45.9.** The app ran each bundled runner installer by the
  `\\?\C:\…` path `resource_dir()` gives on Windows, and Windows PowerShell 5.1 stops at its first
  `Join-Path` (`the value of argument "drive" is null`). Measured on a `windows-latest` runner with the
  installed app (CI run 46918061901): the first-start install failed for both runners, and the same
  scripts started by a plain path installed both. The code is the same since 1.7.1, so on 1.44.1
  neither the first start nor *Instalar runner* can install the Claude or Codex engine (read, not run
  there): run `install.ps1` by hand on 1.44.1, or test from 1.45.9.
- **First Code task: no gateway engine on Windows.** No shvia-code Release carries a Windows
  `anna` (0.16.8 has only `anna-x86_64-unknown-linux-musl`), so a Windows build has no bundled
  engine and the default engine answers `anna não encontrado…`. The first read task runs on the
  **Claude (assinatura)** or **Codex** engine, whose runners the app installs at its first start
  when Node 18+ is on the PATH (ADR-040).

## The installer CI builds (since 1.45.9)

`.github/workflows/windows-installer.yml` builds the installers with this repository's own
`build-local.ps1 -NoAnna -NoSign -SkipGitPull`, under Windows PowerShell 5.1, on a clean
`windows-latest` runner, then runs `scripts/windows-installer-smoke.ps1`:

1. installs the newest Windows installer on a Release (1.44.1), checked against its `.sha256`;
2. installs the new build over it, and checks the installed version;
3. checks that the install carries both runner installers;
4. starts the installed app: it must stay up, WebView2 must create its profile, and the first-start
   runner install must leave both runners in `%LOCALAPPDATA%`;
5. runs each bundled runner installer the way the *Instalar runner* button does (Windows
   PowerShell 5.1, `-ExecutionPolicy Bypass -File`), and asks each runner for `--version`.

It does not sign in, authorize a folder or run a Code task: that is section W. Its result table is
on the run's summary page.

**To get the installer without building it:** Actions → *Windows installer* → the newest green
run → *Artifacts* → `ShvIA-<version>-windows-unsigned-test-build` (kept 14 days), or

```powershell
gh run list -R samirhvbr/shvia-desktop -w windows-installer.yml -L 1
gh run download <run id> -R samirhvbr/shvia-desktop -n ShvIA-<version>-windows-unsigned-test-build
```

To make a fresh one from `master`: `gh workflow run windows-installer.yml -R samirhvbr/shvia-desktop`.
These installers are **unsigned test builds, without updater artifacts: never attach them to a
Release.** A Release's Windows files still come from `build-local.ps1` on the owner's machine,
with the updater key.

## The updater rehearsal CI (since 1.46.3)

`.github/workflows/windows-updater-rehearsal.yml` runs the update the way the app does it, which
the installer CI above does not: an installed test version A asks *Ajuda → Verificar atualizações…*
on a test HTTPS server that answers like production's `DesktopUpdateController`, and the app's
updater does the rest. Each scenario starts from A:

| Scenario | The server | What must happen |
|---|---|---|
| 1. Update available | `200` offering B, signed with the run's key | the question shows A and B while A is still installed; *Instalar e reiniciar*; the updater checks the signature, starts the installer and exits; the app comes back running B (the running executable's version, and B's own check reaching the server as B) |
| 2. Invalid signature | `200` offering the same B, signed by a second key | the app says the update could not be completed; no installer starts; A stays installed and opens again |
| 3. No Windows package | `204` (`release.json` without `windows`) | the manual check says this is the latest version; nothing is downloaded |

The keys exist only for the run (the production key never reaches CI), the test installers can
never update from `ai.shvia.org`, and the result table is on the run's summary page, with the
server's request logs, screenshots and UI Automation dumps in the `windows-updater-rehearsal-evidence`
artifact. **A green run says the update path works on Windows; it does not publish anything.**
A person still gets an update only when a Windows build signed with the real key is published with
its `release.json`.

## W. Install, update, sign in, authorize a folder, first read task (about 20 minutes)

The record the owner asked for on 02/12/2026. Fill the header first, then mark each step ✅ or ❌.
For a ❌, write **the exact step** (W-number and what was clicked) and **the first error line**,
copied, not paraphrased, plus what the screen said.

| | |
|---|---|
| App version under test (*Ajuda → Sobre*) | |
| Installer file and where it came from (CI run id, or a Release) | |
| Windows edition and build (`winver`) | |
| WebView2 runtime version (*Ajuda → Diagnóstico…*, or `edge://version` in Edge) | |
| Node version (`node --version`), or "none" | |

| # | Do | Expected |
|---|---|---|
| W1 | On a machine without ShvIA, install **1.44.1** from its Release (`ShvIA_1.44.1_x64-setup.exe`). SmartScreen: *More info* → *Run anyway* | It installs; *Ajuda → Sobre* says 1.44.1 |
| W2 | Quit ShvIA (tray → *Sair do ShvIA*). Run the new installer (CI artifact) | It installs over 1.44.1 without asking to uninstall; *Sobre* says the new version; the window keeps its size and place |
| W3 | *Ajuda → Verificar atualizações…* | Today: "no update" (production has no Windows build; see above). Write down what it says |
| W4 | Sign in at the ShvIA login page | The dashboard opens; a chat answer **streams** token by token |
| W5 | Wait up to five minutes after the first start, then open Code mode → engine **Claude (assinatura)** (or **Codex**) | No "runner não encontrado": the app installed the runner at its start. If Node is missing, the app says so in a notification |
| W6 | Code mode → *Vincular pasta do projeto*, pick a folder with a few files (a path with an accent or a space is a better test) | The native dialog opens; Files lists the folder; Changes shows `git status` if it is a repository |
| W7 | Send "liste os arquivos desta pasta e leia o README" | The engine answers with the files of THAT folder. If it says «pasta não autorizada», press «Autorizar esta pasta», pick the same folder, and write down whether the task then runs |
| W8 | Send a second, longer task and press **Parar** mid-turn | It stops; Task Manager shows no `node.exe` left for it |

If W7 fails with «pasta não autorizada» even after the folder was picked in the dialog, that is a
defect, not a setting: copy `%APPDATA%\cloud.blue3.shvia\pastas-autorizadas.json` and
`modo-code-bindings.json` (same folder) into the report; they hold folder paths only.

The sections below are the full runbook, building from source; with the CI installer, start at 2.

## 0. Once per machine

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup ; rustup default stable
# Visual Studio Build Tools with "Desktop development with C++" (the MSVC linker)
git clone https://github.com/samirhvbr/shvia-desktop ; cd shvia-desktop
# For step 7 (the Claude and Codex engines). Each login opens the browser once.
npm install -g @anthropic-ai/claude-code ; claude login
npm install -g @openai/codex ; codex login
```

## 1. Build

```powershell
git pull
.\build-local.ps1 -NoAnna -NoSign
```

Since 1.6.50 the script decides this by itself. `-NoAnna` builds without the engine, and the
script tells Tauri there is no sidecar. `-NoSign` skips Authenticode and, when this machine has no
updater key, builds without updater artifacts, which is right for validation. If you have
`anna.exe` (SHVIA-CODE's Windows build), use `-Anna C:\path\anna.exe` instead of `-NoAnna`: that
covers step 7's gateway engine. If `~\.shvia\updater.key` and `updater.pass` are on this machine,
the script reads them, as `build-local.sh` does.

**Expected:** `src-tauri\target\release\bundle\nsis\ShvIA_<version>_x64-setup.exe` and
`...\msi\ShvIA_<version>_x64_en-US.msi`. Note the build time. It is unsigned by decision
("only Apple", `docs/build.md`).

## 2. Install and first launch

| # | Do | Expected |
|---|---|---|
| 2.1 | Run the `-setup.exe` | SmartScreen "Windows protected your PC": **expected** (unsigned). *More info* → *Run anyway* |
| 2.2 | Open ShvIA | Splash with the logo and "ai.shvia.org", then the ShvIA login page |
| 2.3 | Log in, open a chat, send a message | The answer **streams** in token by token (SSE), it does not arrive all at once |
| 2.4 | Resize and move the window, quit (tray → *Sair do ShvIA*), open again | Same size and place, still logged in |

## 3. Window, tray, menus

| # | Do | Expected |
|---|---|---|
| 3.1 | Close the window with the X | The app **keeps running in the tray**: closing collapses on all three OSes |
| 3.2 | Left-click the tray icon | The window comes back |
| 3.3 | Right-click the tray icon | *Servidor: ai.shvia.org*, *Abrir o ShvIA*, *Verificar atualizações…*, *Iniciar com o sistema*, *Fechar mantém rodando aqui*, *Sair do ShvIA* |
| 3.4 | Tick *Iniciar com o sistema*, restart Windows | ShvIA starts with Windows. Untick it afterwards |
| 3.5 | Menu *Arquivo → Nova janela* (Ctrl+N), then *Recarregar* (Ctrl+R) | A second window opens, and a reload does not log you out |
| 3.6 | Click an external link in a chat | It opens in the **default browser**, not inside the app |

## 4. Notifications

| # | Do | Expected |
|---|---|---|
| 4.1 | Trigger any server event that notifies (a price alert, a routine result) | A Windows toast appears |
| 4.2 | Look at the taskbar icon | **No badge**, by design: Windows has no badge count in the plugin (ADR-017) |

## 5. Help

| # | Do | Expected |
|---|---|---|
| 5.1 | *Ajuda → Diagnóstico…* | Versions, OS, server, engine status. **Copy it into the report**: it is the best single piece of evidence |
| 5.2 | *Ajuda → Verificar atualizações…* | "No update" or equivalent: no Windows build is published in the manifest yet |

## 6. Code mode: the WebView2 bridge (`windows_ipc.rs`)

| # | Do | Expected |
|---|---|---|
| 6.1 | Open Code mode, pick a folder with the native dialog | The dialog opens. The panel shows the file tree and `git status` |
| 6.2 | Open a file from the tree, and a diff from *Changes* | Contents show, including a path with accents or spaces |
| 6.3 | Save a generated image (any "save" action) | The native save dialog opens and writes the file |

## 7. Engines

| # | Do | Expected |
|---|---|---|
| 7.1 | Engine **gateway (anna)** — only if you built with `-Anna` | Found (*bundled*). A small task ("liste os arquivos da pasta") answers |
| 7.2 | Set `SHVIA_RUNNERS_AUTO=0` (since 1.13.0 the app installs a missing runner at its start, so the message below would never show), restart, then pick engine **Claude (assinatura)** with no runner installed | `claude-runner não encontrado — use o botão Instalar runner ou rode claude-runner\install.ps1 …` |
| 7.3 | Press **Instalar runner** (or run `.\claude-runner\install.ps1` in PowerShell) | The output ends with `✓ claude-runner instalado em …\shvia-claude-runner (Agent SDK …)`. **No black console window** opens at any point |
| 7.4 | Engine Claude: a small task ("liste os arquivos da pasta"), then a longer one, and press **Parar** mid-turn | The small one answers. *Parar* stops the turn, and Task Manager shows **no `node.exe` left behind** for it (1.6.57 runs `node` directly, not a `.cmd`) |
| 7.5 | Run `.\codex-runner\install.ps1`, then pick engine **Codex** | Install ends with `✓ codex-runner … instalado`. Then **one of three, all informative** — write down which: **(a)** it starts and a small task answers; **(b)** "o sandbox do Codex NÃO segurou…": the sandbox does not hold on this Windows, and the engine refuses by design; **(c)** "o comando de controle … não rodou": the proof could not run even inside the project. (b) and (c) are the next item, not a failure of this runbook |
| 7.6 | Keep the *Changes* tab open while an engine works | **No console window** flashes for `git status` or for the engine (1.6.57) |

## Known gaps (found while writing this runbook, 23/09/2026)

- ✅ **Fixed in 1.6.50: `build-local.ps1` now does what `build-local.sh` does.** With no `anna`
  staged it tells Tauri there is no sidecar, instead of failing at the end of the build. It reads
  or requires the updater key **before** `npm ci`, instead of failing at the end of the bundle.
  Proven with PowerShell in CI (`npm run prova:ps1`); this machine is the first real run. A
  release build still needs the key, the same one as on the Mac (ADR-022).
- ✅ **Fixed in 1.7.2: the first real run failed where the proof could not look.** The override
  went only into `$env:TAURI_CONFIG`, which the Rust build reads and the Tauri CLI's bundler does
  not, so the build compiled for 13 minutes and then asked for `binaries\anna-<triple>.exe`. It
  now goes as `tauri build --config <file>`, and `prova:ps1` checks the call itself.
  1.7.3: the path is literal text, because `npx` here is npm's `npx.ps1`, which re-runs the
  statement in its own scope, where the script's `$script:` variables do not exist.
- ✅ **Since 1.6.56–1.6.58 the Claude and Codex engines have a Windows path** (the owner:
  "Sim, precisa dos dois no Windows"). `install.ps1` installs each runner (proved under pwsh in
  CI). The app runs them as `node <runner>.mjs` and never through the terminal `.cmd`, the
  install button runs the `.ps1`, and no process opens a console window. On the Codex side, the
  npm `codex.cmd` is resolved to `node codex.js`, and the sandbox proof now has a control, so a
  command that cannot run is no longer read as a sandbox that holds. Before 1.6.58 it was, and
  `/bin/sh` cannot run on Windows.
- **Unknown until this machine: does Codex's own sandbox hold on Windows?** It is experimental
  there. The app-server protocol has a Windows sandbox check and setup (`windowsSandbox/readiness`,
  `windowsSandbox/setupStart`, read from its schema) that the runner does not call yet. Step 7.5 says which case this
  machine is, and (b) or (c) decides whether calling that setup is the next item.

## Report

Paste the section W header first. A ❌ note is the exact step and the first error line.

| step | ✅/❌ | note |
|---|---|---|
| W1 install 1.44.1 | | |
| W2 update to the new installer | | |
| W3 *Verificar atualizações…* (what it said) | | |
| W4 sign in, streaming answer | | |
| W5 runner installed at the first start (engine: ___) | | |
| W6 folder picked, Files and Changes | | |
| W7 first read task (after «Autorizar esta pasta»? yes/no) | | |
| W8 *Parar*, no `node.exe` left | | |
| 1 build (time: ___ min; skipped with the CI installer) | | |
| 2.1–2.4 | | |
| 3.1–3.6 | | |
| 4.1–4.2 | | |
| 5.1–5.2 | | *(paste the Diagnóstico text below)* |
| 6.1–6.3 | | |
| 7.1–7.6 (7.5: a, b or c) | | |
