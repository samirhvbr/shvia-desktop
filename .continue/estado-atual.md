# ShvIA Desktop — Estado e Continuidade

> Local development, 2026-12-30 (version 1.53.2). Code can send one new
> turn to a verified local subscription session after an explicit opt-in.
> Closing the window, signing out or changing accounts cancels its waits.
> Only an orderly exit can transfer a live wait to the next app launch.
> Recovery requires the cache index and matching one-use values in app
> data and OS temporary storage.
> Claude reads usage without reopening the waiting session. Both profiles
> retry null usage reports and follow the last confirmed
> level. Desktop includes #338. Live changes still need a compatible Web client.
> The Web client must confirm the actual runner policy and current selection.
> A busy local session in the same folder blocks automatic continuation.
> The Desktop preserves Run limits and the original 12-hour deadline.
> Two consecutive checks must agree on the idle state and window set.
> Usage can change within open sibling windows. A drift of up to 60 seconds
> in each reset timestamp is allowed. Missing telemetry breaks the pair.
> Claude Max and Pro labels were checked against SDK 0.3.358 offline.
> Tests use simulated providers. Real renewals and installed
> sleep inhibitors still need platform validation. The activity summary uses
> the window's verified account. Pauses require explicit plan evidence.
> Changes skips optional Git locks and reports partial lists above 1,000
> files or 256 KiB. Code can check a local review
> against its HEAD and patch. The Git tests use temporary repositories. A signed
> build with the Web review screen still needs validation on each platform.

Local validation on 2026-12-30 (version 1.47.18) covers a stale approval level in open Claude sessions. The Web page must check
`recursos.claudeApproval`, send the level and await confirmation. The standalone Desktop
change leaves Codex and the quota work separate. No rollout is included.

The owning assessment window can request the local Pentest viewer after native
consent. The viewer remains separate in the OS browser, bound to loopback; no
viewer session URL, token or WEB credential reaches the bridge.

The controlled assessment bridge now checks the version of the Pentest engine bundled in the app before
consent and exposes `pentestCompatibility()` for WEB preflight. Supported pair:
Desktop 1.25.x within 1.x, Pentest 1.2.30+ within 1.x (1.26.2: the probe reads `--fork-version`; before it read the upstream version; 1.30.0: the floor is Pentest 1.2.39, the first build that accepts a server name), Linux/macOS. See
[the compatibility contract](../docs/pentest-compatibility.md).

> **Ler primeiro.** Notas de continuidade: o que está **em aberto**. O que já
> está implementado mora em [`../docs/funcionalidades.md`](../docs/funcionalidades.md),
> e o porquê das decisões em [`../docs/decisoes.md`](../docs/decisoes.md).
> Previous release notes as of **2026-12-10**. Versions below refer to master unless a
> line names a platform's package: what each platform has received, and what Anna a package carries, is in *Onde
> estamos*, 05/12/2026 (not reviewed since). From 1.46.6 to 1.46.31, all on 07–09/12/2026, the functional validation
> of each item below is pending unless it says otherwise; the CHANGELOG has the detail and each `.continue/` record the
> test batch:
> - **1.47.4** = the pin moves to engine 1.2.60 (Release `shvia-v1.2.60`): a resume note reaches the root agent on its
>   first resumed turn, also on a completed run, and the run keeps its start instruction (fork 1.2.59); the local viewer
>   refuses to be framed (1.2.60). Open: a real resume with a note on the packaged binary.
> - **1.47.0** = a Pentest run takes a test context: the person attaches an instruction file (or a note before a
>   resume) through the Desktop's own picker; the engine gets the path of a private copy, the page only name and size
>   (ADR-055, `docs/PENTEST/authorization.md` "Test context"). Open: the SHVIA-WEB screen (second stage), the native
>   dialogs on a Mac, a real model, and phase 2, a secret channel not kept in clear (fork #70, open). The late resume
>   note was fixed in the fork's 1.2.59 and is pinned since 1.47.4.
> - **1.46.31** = `build-local.ps1` takes the checkout lock before it changes the checkout (P1;
>   [20261209-p1-windows-checkout-lock.md](20261209-p1-windows-checkout-lock.md)); this update of the header is part of it.
> - **1.46.27 to 1.46.30** = N5: after a Homebrew upgrade, «em dia» only with the same version confirmed; an old runner's
>   Homebrew answers, and an incomplete first or final reading, are inconclusive
>   ([20261209-n5-homebrew-post-update-version.md](20261209-n5-homebrew-post-update-version.md)).
> - **1.46.25 and 1.46.26** = J5: the native dialogs' last folder, written under one lock and replaced atomically, with
>   an existing blank file left as it is ([20261209-j5-last-dialog-folder.md](20261209-j5-last-dialog-folder.md)).
> - **1.46.24** = the build starts again (the Tauri npm pair back on the crate's 2.12).
> - **1.46.14 to 1.46.23** = P1: a publish's impact on each platform's updates shown before any upload, the GitHub
>   Release attachment recovery, and the checkout lock for `build-local.sh` and the hand generation
>   ([20261207-p1-publish-impact-preview.md](20261207-p1-publish-impact-preview.md)).
> - **1.46.16** = F07/D22: Code mode's authorized folders and bindings saved for real
>   ([20261207-f07-folder-grant-persistence.md](20261207-f07-folder-grant-persistence.md)).
> - **1.46.12 and 1.46.13** = dependency updates (RUSTSEC-2026-0649/0650; Dependabot of 07/12).
> - **1.46.11** = J5: a `files.pick` that runs out while files are prepared answers only `expirou`.
> - **1.46.10** = N5: an unanswered npm registry recorded as such, not as up to date.
> - **1.46.9** = the macOS Diagnostics line on where a shvia:// link goes (J5, open on a Mac).
> - **1.46.6 to 1.46.8** = the Claude account proposal brief, the 1.11.0–1.12.1 Release asset inventory, and which anna
>   a new package would take.
>
> 1.46.5 = the earlier note of this header, with no code change. 1.46.4 = `browser.read` keeps room for a long page's
> main content when a menu would fill its 150 elements; functional validation pending. 1.46.3 = the Windows updater rehearsed through the app on a disposable runner with test keys, and an
> update refused by its signature explained in Portuguese; open: a real Windows machine and a signed installer. 1.46.2 = a
> fork bomb in any spelling and a write onto a raw disk ask as always cards, so SHVIA-WEB's Approval Full floor sees them.
> 1.46.1 = the takeover measured through the whole chain on Linux/X11 (28 of 28), with a Mac runbook
> ([roteiro-assumir-navegador.md](../docs/roteiro-assumir-navegador.md)); not run on macOS, Windows or Wayland.
> Previously, 1.46.0 = the person takes the agent's browser over and hands it back
> (ADR-054): the app refuses every browser command while they hold it, a yes the agent was waiting for loses its effect,
> the window belongs to one conversation, and SHVIA-WEB shows who holds it. Open: macOS, Windows and the tray, and the
> WEB notice against this app with a real model. Previously, 1.45.6 = the pin moves to engine 1.2.58 (Release `shvia-v1.2.58`): resuming a
> completed run keeps its status, end time and results until a new `finish_scan`, so «Retomar» on an ended run and its PDF no
> longer lose the summary; open: a real resume of a completed run on the 1.2.58 binary. Previously, 1.45.0 = Claude Code mode sessions reach the person's ai-memory by replaying
> the native hooks its installer wrote into the Claude Code settings (ADR-053, `SHVIA_AI_MEMORY=0` turns it off). Open: an app
> Release, and a run on the owner's Mac once ai-memory is installed there. Previously, 1.44.0 = the app keeps the person's Codex CLI current once a day through
> the manager that installed it (Homebrew or npm; ADR-051, `SHVIA_CODEX_AUTO=0` turns it off); 1.43.4 = the About dialog
> has a Claude Code row (the Agent SDK's, not the terminal's `claude`) and names the anna row. Open: a real Homebrew upgrade
> and the whole pass inside the app on a Mac. Previously, 1.43.3 = the pin moves to engine 1.2.57 (Release `shvia-v1.2.57`), which
> exports the history and report of a run started from the site's «Executar» (no identity context), so the owner's five runs of
> 06/11 to 21/11 can close on the site; it also carries 1.2.56 (exports read `run.json` up to 64 MiB; a run with no catalog exports);
> open: those five runs actually closing after the update, on the owner's Mac. Previously, 1.43.0 = up to five assessments at once (PT-33): one recovery descriptor per run,
> `localId` on every run-facing call (none = the run a page before PT-33 got), `pentestStatus().runs/capacity/problems`, and a
> saved run that cannot be read reported for that run instead of blocking everything; open: the WEB page that lists the runs,
> names the run in each call and turns the "Avaliação em andamento" check into information, and several real runs at once on a
> Mac. Previously, 1.42.9 = the run record (`run.json`) read past 2 MiB (the FALTA of 11 to 17/11 on the owner's Mac).
> Previously, 1.42.2 = the pin moves to engine 1.2.55 (the fork's Release `shvia-v1.2.55`), the
> first build with the `report-pdf` command 1.42.0 runs, so `canSavePdf` turns on; it also carries 1.2.51 to 1.2.54 (the ShvIA PDF,
> the indentation of code in it, the two cache keys 1.40.2 sends, the Opengrep sandbox image) and its `report-pdf` was run over a
> synthetic run on the published Mac file and, in an amd64 container, on the published Linux file; open: the save dialog on a Mac, a
> real run's PDF, and a real run on a Mac with the 1.4.1 sandbox image. Previously, 1.42.0 = the page can ask the Desktop to save the PDF report of the finished local
> run where the person picks (`savePentestReport`, `canSavePdf` in `pentestStatus`; the engine's new `report-pdf` command, Pentest
> 1.2.55; no viewer, no server); open then: the engine 1.2.55 Release and the pin that turns `canSavePdf` on, the dialog on a Mac.
> Previously, 1.41.0 = a wait for the provider's usage window no longer
> ends on an attempt that fails (it waits for the next step and keeps why: `autoResume.lastFailure`), outlives an
> app restart (the plan is written next to the run and the next start takes it back) and keeps the computer awake;
> open: the WEB page still shows `lastFailure` nowhere, and the whole path against a real five-hour window on a Mac,
> including an update during the wait ([auto-resume](../docs/PENTEST/auto-resume.md)). Previously,
> 1.40.0 = the install dialog's first button keeps the
> engine up to date: a Desktop update that moves the pin installs the new engine by itself (a standing
> agreement the page can switch off, never on; PT-39 step b); open: the whole path on a Mac across a real
> Desktop update. Previously, 1.39.0 = the page can ask the Desktop
> to open Docker Desktop on a Mac when Docker does not answer (`pentestOpenDocker`,
> `docker.canOpen` in `pentestPreflight`; PT-39 step a); open: one real press of the
> button on a Mac, the launch compiles everywhere but was not run on one. The Pentest
> engine is pinned at 1.2.55 since 1.42.2 (at 1.2.50 since 1.38.12, whose activity-window mask holds the formats 1.2.49 let
> through, measured over a synthetic run); a real run with it on a Mac, and the mask over
> a target's real output, are still open. Previously, 1.38.1 = the pin at 1.2.49, the first
> build with the `activity` command 1.37.0 runs, and 1.38.0 = local Code reload resume now
> verifies the dashboard account and origin in the native bridge (ADR-037).
> The companion Web support must be deployed before this shell. An installed
> account switch and same-account reload remain platform acceptance checks.
> Previously, 1.37.0 = the page can ask what the local assessment's agents are doing (`pentestActivity`, PT-32 / PT-40 slice 2, ADR-048: the engine's new read-only `activity` command, validated here, never sent to the server; open then: the engine 1.2.49 pin, done in 1.38.1, and a real run on a Mac). 1.36.0 = the Pentest model key can come from the SHVIA account (PT-31, ADR-047: asked of the server after consent, handed to one engine process through `STRIX_RUN_LLM_API_KEY`, never kept; open: the WEB page option that creates an account grant and turns the switch on, and a real run on a Mac). 1.35.0 = a local assessment resumes by itself when the provider's usage window closes (10, 30 and 60 minutes, then hourly, up to 12 hours; only when the consent that started the run said so, switch on by default, cancellable; the wait renews the SHVIA grant itself because the process watcher's heartbeat ends with the process; `pentestStatus().autoResume`, `pentestAutoResume()`) and `pentestPreflight()` reports whether Docker answers (`docker info`, detection only; the consent warns, nothing blocks); open: the WEB page does not use any of it yet, the wait is not persisted across an app restart, nothing was exercised against a real usage window or a real resume, and the engine still says `available` for a MiniMax with no key ([the contract](../docs/PENTEST/auto-resume.md)). 1.34.0 = a local assessment tells the person when it ends and why (a native notification from the watcher, `pentestStatus().endReason`, one short code read from the engine's `result.json` or the tail of its log, never a line of it), keeps its SHVIA grant alive with a heartbeat while the process lives, and the consent says "sem limite" for the engine's ceiling; the two things it left open (resuming by itself, a real Docker check) came in 1.35.0. 1.33.4 = the first real click on a Mac got through the consent, the download and the SHA-256 and then "did not answer in 20 s" (the same file took 15.3 s cold and 5.3 s warm in a terminal): the install's first start gets 120 s, the macOS probe 60 s, and a timed-out engine's whole process group is ended (`saida_com_prazo_em_grupo`); not yet measured inside the app. 1.33.0 = the Pentest engine is installed on first use, with the person's consent, where the signed app cannot start the one it carries (a Mac): `pentestCompatibility` carries `engine.{source,installable,version,bytes}`, the new `pentestInstallEngine` asks in a native dialog and downloads the pinned copy into the app's data folder (https to GitHub only, pinned length and SHA-256, started before it is kept, re-checked at every use; ADR-046), and a Mac build no longer bundles the engine by default (`scripts/pentest-bundling.mjs`); not yet run on a real Mac. 1.32.3 = About names why the engine did not start (it kept 80 characters of stderr, which hid the reason; 200 now) and the macOS build guard starts the bundled engine in every build. 1.32.2 = About shows the Pentest engine rows. 1.32.1 = packet capture for the Network "Traffic" tool, working end to end on Linux with real packets: a native confirmation per capture, six `traffic*` bridge methods (they were missing from the shim), the page's own contract and events, a hex dump, a valid pcapng, Export while capturing and after Stop, a private file deleted with the page or the app (`docs/TRAFFIC/README.md`, ADR-045); open: the permission grant on a real interface, the app with its dialog and page together, macOS (needs Wireshark's ChmodBPF) and Windows (not bundled). 1.32.0 = the Pentest engine ships inside the installer on Linux and macOS (`scripts/stage-pentest.mjs`, `pentest-engine.json` pinned by SHA-256, `externalBin` per platform; no lookup on PATH; `E_PENTEST_NOT_BUNDLED`; the summary key is `pentestVersion`; the probe waits 20 s). Open: a signed macOS build was not run, `build-local.sh` runs the engine from inside the signed `.app` and stops the build if it does not start (`docs/build.md`, "Pentest engine"). 1.31.0 = IPv4 Search: the shell scans one private IPv4 range (up to a /16) for the ports the person names and reports what answered — a TCP connect scan that sends no data, in two passes, behind a native confirmation, with the limits (private ranges only, 1,024 ports) enforced here and not in the page (`ipv4SearchStart`/`ipv4SearchStop`, `recursos.varreduraIPv4`; the page is SHVIA-WEB's `/network/ipv4-search` — [docs/code/IPV4-SEARCH.md](../docs/code/IPV4-SEARCH.md), ADR-044; not yet run across a real network with dropping hosts). 1.30.1–1.30.10 are patches, in the CHANGELOG. 1.30.0 = the assessment consent names the server an operation presents over its pinned IP (Pentest 1.2.39's `server_name`: SNI, certificate check and `Host`; only a canonical ASCII DNS name is printed, anything else refuses the consent; the supported Pentest floor is 1.2.39). 1.29.0 = the Claude subscription connected from the desktop (`claudeSubscriptionConnect`, `recursos.assinatura`; `claude setup-token` on a pseudo-terminal, the token straight to the server and never to the page; Linux and macOS — [docs/code/ASSINATURA-NO-WORKSPACE.md](../docs/code/ASSINATURA-NO-WORKSPACE.md), ADR-043; the sign-in itself is the owner's runbook, not run here). 1.28.0 = the Codex runner takes a host whose container is the boundary (`SHVIA_CODEX_SANDBOX_EXTERNO`; the Workspace runs it, see `docs/code/MOTOR-CODEX-20260909.md`). 1.27.0 = each account's plan limits for ShvIA Web's Usage tab (`claudeUsage`, `codexUsage`, `recursos.uso`; both runners gain `--uso`; a credential-only Claude profile reads with its own configuration home in the app's cache, because the client's usage cache is shared — [docs/code/USO-DAS-CONTAS.md](../docs/code/USO-DAS-CONTAS.md)). 1.26.2 = the Strix version probe now asks `strix --fork-version` (1.25.0 range-checked the upstream `--version`, which accepted every fork build); its refusals carry stable codes the WEB page translates. 1.24.0 = the assessment consent names the approved model and the payer (the person, local credentials), and refuses an unknown source or a model this machine cannot pay for (Strix 1.2.29 supplies the block). 1.23.0 = the agent's own browser on this machine (ADR-042; `browser.*` behind a second tray switch, measured on Linux only; the server half is SHVIA-WEB's, landed as 2.114.4; it was written as 1.19.0 and renumbered when the pentest line took 1.20.0 to 1.22.0). Separately consented durable report synchronization and native metadata synchronization, cooperative native control and bounded live telemetry, native restart recovery, directed private-read retest, offline evidence review and version-2 case consent are implemented; see [the contract](../docs/PENTEST/authorization.md) for the supported profile and conservative orphan refusal and pending integrated pilot. 1.7.0 = the links to the web repository (ex-1.6.59, #75),
> 1.7.1 = the runners follow the app (ex-1.6.60, #76, ADR-036), 1.7.2/1.7.3 = the Windows build's
> `--config`, 1.8.0 = several agent sessions per window (`recursos.sessoes`, #79, published 26/09),
> 1.8.1 = the bipartite Shield identity (published 27/09), 1.8.2 = an agent that survives a reload
> (`recursos.retomada`, ADR-037; meant for 1.8.0 as #81, which was merged into #79's branch, then
> re-cut as #83 for a 1.8.1 that Shield took), 1.9.0 = PLAN turns on both runners (`recursos.plano`,
> ex-#82), 1.10.0 = the quick window on a global shortcut and the `shvia://` scheme (ADR-038; not
> yet exercised in a running app — the check is in the ADR). 1.10.2 = the Codex runner forwards the agent's plan (#91, the
> Tasks tab), 1.11.0 = steering a turn in flight on both runners (`steer` → `steer_applied` /
> `steer_deferred`); its page side is SHVIA-WEB's `code-mode.js` (#442), 1.12.0 = the agent's device commands
> behind a tray switch (`recursos.aparelho`, ADR-039; the round trip on the server is SHVIA-WEB's, not built yet),
> 1.13.0 = the app installs the runners a machine is missing at its start, instead of leaving the first install to a button
> (ADR-040, 06/10; `engineStatus` answers `installing`, and the page's wording for it is SHVIA-WEB #479), 1.13.1 = account
> discovery asks the shell for aliases too (ADR-041). Together with SHVIA-WEB 2.111.22 Code
> mode keeps a project's agent working while another project, Chat, Configurações or a reload is on
> screen; Plan needs SHVIA-WEB's Plan approval (#382). Nothing else queued from the owner's comparison page
> on the desktop: I4 (device commands) is this 1.12.0, and the `navegador` item is 1.23.0 (written as 1.19.0).

> ⚠️ **Saneado em 02/09/2026** (achado F-22): descrevia a **1.1.34** com o repo em 1.4.3.
> Foi o **terceiro** saneamento manual deste arquivo pelo mesmo motivo — daí a régua
> `scripts/prova-frescor-da-doc.mjs`, que falha quando a distância reabre em vez de esperar
> alguém reparar. Instrução não conserta o que já falhou três vezes.
>
> O que entrou desde a 1.1.34 está em [`../docs/funcionalidades.md`](../docs/funcionalidades.md)
> §"Phase 3": cerca de pastas autorizadas (F-12), política do runner (F-13/ADR-032),
> `gitDiff`/`readFile` na ponte, publish por `b3sys`, CI em todo push, janela de
> `target=_blank` pela função canônica (F-15) e advisories do Rust medidos (F-31).
>
> ⚠️ **Saneado antes em 07/08/2026.** Este arquivo estava descrevendo a **0.8.0** —
> catorze versões atrás — e listava como pendência coisa entregue há semanas
> (offline v2, updater, tray, anna no instalador). Quem lesse ia refazer trabalho
> pronto. As seções abaixo foram reconstruídas a partir do `git log` real, e o
> que não deu para confirmar está marcado como **não reavaliado**, não como
> pendente.

## Onde estamos

**05/12/2026 — master at 1.46.4, and what each platform has.**

- **Master:** `version.md` is the answer. It said 1.46.4 on `origin/master` (merge `e85845a`) when this was written,
  and this note moves it to 1.46.5 without code. Neither has a package: the Releases of 1.45.9, 1.46.3 and 1.46.4
  carry no files.
- **Published packages** (GitHub Release asset lists, read on 05/12): 1.46.0, 1.46.1 and 1.46.2 each carry the Mac
  files (`ShvIA_<version>_universal.dmg`, `ShvIA.app.tar.gz`) and the Linux files (`.deb`, `.rpm`, AppImage,
  `.pkg.tar.zst`). No Release after 1.44.1 has a Windows installer. The
  [Desktop queue panel](https://claude.ai/artifact/GsGYV37Y4YB5sEU8GoNYLB) measured on 05/12 that the updater serves
  1.46.2 to macOS and Linux and answers 204 to Windows.
- **Anna inside a package, only where there is evidence of that package:** the Mac 1.45.0 app has no `anna` in
  `Contents/MacOS` ([CHANGELOG](../CHANGELOG.md), 1.45.4), and neither has the Mac 1.45.3 (inspected on 01/12). The
  Mac and Linux 1.45.7 packages carry Anna 0.16.8, inspected in the published packages on 01/12. Both inspections are
  recorded on the panel. Nobody looked inside the 1.46.0–1.46.2
  packages. That they carry Anna rests on the publish guards described under *Herança*, not on an inspection.
- **Still to check in a real package:**
  - the next Mac publish, or 1.46.2: `Contents/MacOS/anna` in `ShvIA.app.tar.gz` and in the `.dmg`, `lipo -archs`
    giving both slices, and `anna --version` equal to the latest shvia-code Release at publish time;
  - the Linux `.deb` and AppImage: `usr/bin/anna` and its version;
  - the installed app's Diagnostics saying «(do instalador)» for the engine;
  - Windows: a signed installer built on a Windows machine, still to be made
    ([roteiro-validacao-windows.md](../docs/roteiro-validacao-windows.md)).

**23/09/2026 — 1.6.8 to 1.6.34: the robustness sweep (block E), then the owner's answers
(block F).** 1.6.8 made the Windows build compile again; 1.6.9–1.6.11 gave Linux a working Quit,
fixed the Changes tab for paths with accents and spaces, and ended a window's agent when its page
reloads. 1.6.12–1.6.16 closed the Claude engine's side of the Code-mode approval boundary —
must-ask cards go out as `policy: "always"` and survive the page's Auto mode, the read fence
resolves `~` and symlinks, destructive commands and the shell's network/secret paths always ask;
the page's side landed in SHVIA-WEB 2.110.452. 1.6.17–1.6.19 hardened both runners and moved slow
bridge work off the UI thread with deadlines; 1.6.20–1.6.25 hardened `build-local.sh --publish`
(manifest read, signing keys, the Apple signature, bundle reuse, packaging without `anna`, the
runner installer); 1.6.26–1.6.31 fixed the Claude login generation, stalled update checks, huge
file reads, engine shutdown and the IPC origin checks (on-prem server on Windows, loopback only
by port). **All 19 open owner decisions were answered on the panel on 23/09**, and block F carries
them out: 1.6.32 (the Claude Code profile follows the latest Opus), 1.6.33 (a pre-commit hook
refuses a half-bumped commit — the 1.6.3 guard), 1.6.34 (`--publish` refuses a build input that
is not committed), 1.6.35–1.6.36 (Dependabot on every manifest, the repository's alerts on, and
the first alert closed), 1.6.37 (Windows and macOS compiled in CI), 1.6.38 (a native dialog
before the Claude login), 1.6.39 (notarization by an App Store Connect API key), 1.6.40 (the
updater key rotation prepared), 1.6.41 (`code_bridge.rs` split into seven modules), 1.6.42
(`pre-push` regenerated from repodocs), 1.6.43 (the product answers recorded — see *Decisões em
aberto* below). Each version's detail is in [`../CHANGELOG.md`](../CHANGELOG.md).

**23/09/2026 — 1.6.3 to 1.6.7, and where the open questions live now.** 1.6.3 finally left the
disk (its first push was half a bump — the third time; the guard is an open owner decision).
1.6.4–1.6.5 made `cargo deny` agree with `cargo audit` and check licenses, bans and sources, not
only advisories; 1.6.6 attaches the installers to the GitHub Release on `--publish` (f121).
**The owner's open decisions are no longer kept here:** they are answered on the panel
[Fila aberta do ShvIA-Desktop](https://claude.ai/artifact/GsGYV37Y4YB5sEU8GoNYLB), and the
executable queue is `.loop/QUEUE.md` (local to the working copy, not versioned). The section
*Decisões em aberto* below is kept only as the reason each one exists.

> ⚠️ **Saneado em 09/09/2026, quarta vez.** O cabeçalho dizia 1.4.3 e este parágrafo dizia
> **1.1.19** — dezoito versões atrás do cabeçalho que já estava atrasado. Quem passou a
> acusar foi a régua do F-22, ao cruzar a tolerância de 25 patches no bump da 1.4.29: ela
> mede o cabeçalho, não o corpo, e o corpo estava pior. Vale como medição da régua também —
> ela pega a distância, não a mentira.

**1.6.0 — os três portões de quem instala.** Medido em 16/09: quem instala o ShvIA e escolhe
o motor Claude atravessa **runner ausente → sem login → sem conta**, nessa ordem, e até esta
semana só o terceiro tinha resposta na tela. O runner passou a viajar no instalador (1.5.16) e
o login ganhou URL e campo de código (1.5.17 → 1.6.0). **The screen halves landed in
`SHVIA-WEB` on 16/09** (2.110.308 login on the screen, 2.110.310 accounts from Settings), **but
gate 2 has not closed**: the main login path has never run end to end on a real install.

🔴 **Dois defeitos estavam embaixo do portão 1, calados.** O `install.sh` não copiava o
`parada.mjs` desde a 1.5.0, então **a Run não existia em nenhuma máquina que não reinstalou** —
esta aqui estava com o runner 1.4.20 contra o repo 1.5.14. Isso é pré-requisito do **B9**, que
teria medido nada no motor Claude. Corrigido na 1.5.15, com régua que lê os imports contra as
duas listas.

⚠️ **Estado de conta nesta máquina, em 17/09:** o slot padrão está **deslogado** e o
`claude-me` está logado. Os dois por gesto meu durante medição, não por uso. O `claude-b3`
responde `loggedIn: false`, e **isso é leitura, não conclusão** — a proveniência por leitura
não é afirmável para perfil de credencial (ver o runbook).

**1.4.29** — o Modo Code alcança mais de uma conta do Claude Code: um perfil grava **qual
variável** ele seta (1.4.28), e `npm run contas` cadastra as que a máquina já tem
perguntando ao shell (1.4.29). O diagnóstico do motor virou runbook em
[`../docs/code/MOTOR-CLAUDE-DIAGNOSTICO.md`](../docs/code/MOTOR-CLAUDE-DIAGNOSTICO.md), e o
instalador do runner passou a conferir a própria instalação antes de dizer que deu certo
(1.4.22). O que mudou em cada versão está no [`../CHANGELOG.md`](../CHANGELOG.md) — não é
copiado para cá.

~~**Em aberto, e é a próxima peça:** a tela de Configurações que substitui o
`npm run contas`.~~ **Landed in SHVIA-WEB 2.110.310 (16/09)** — `public/js/app.js` calls
`claudeAccountsDetect` and `claudeAccountAdd` (measured on its `origin/master`, 23/09). The
design decision is in [`contas-claude-macos.md`](contas-claude-macos.md).

**Em aberto desde 10/09/2026, e é a frente seguinte: a Run.** O Modo Code passa a
continuar os turnos sozinho e a parar só onde um humano é necessário — uma pill
(Autonomia) ao lado da Aprovação, uma barra viva entre turnos, e as decisões do
orquestrador visíveis na timeline. O orquestrador é um perfil do gateway, escolhido
independente do coder. **Nada implementado.** Plano em blocos, contratos e a tela
proposta em [`../docs/code/RUN-20260910.md`](../docs/code/RUN-20260910.md); decisão em
ADR-034. O primeiro bloco (B0) era um defeito do runner que o plano achou: o `case
"result"` comparava com um subtipo que o SDK não emite, então erro de API encerrava o
turno sem linha de erro. **Corrigido na 1.4.39**, com prova por reversão.

🔴 **Onde cada lado está, medido em 12/09/2026 — agora os dois lados estão no mesmo
lugar.** No SHVIA-WEB, B4, B5, B6 e B7 **pousaram**: o endpoint e a regra, a máquina de
estados e a tela, a camada de modelo com a pill Orquestrador, e o Histórico agrupado por
run. No SHVIA-CODE, B1 **pousou** na `0.11.22` (12/09). Aqui, B0, B2 e B3 pousam com este
commit. A casca passa a declarar `recursos.run`; antes disso a página não armava run
nenhuma — tratava a capacidade ausente como trata orquestrador ausente, parando na pessoa.
B8 (esta doc) está feito na 1.5.7.

⚠️ **O que NÃO pousou é o B9** — as cinco runs reais que medem a regra, nos três motores.
Nada do Run foi exercitado contra um turno de verdade; o que existe são provas de módulo
puro e o CI. Enquanto o B9 não rodar, não há perfil padrão de orquestrador e o Q5 do plano
segue aberto.

✅ **Revisar os blocos do WEB produziu três PRs de correção, e os três POUSARAM em
11/09/2026** — `SHVIA-WEB` #123, #124 e #125 (2.110.259–2.110.261). Um deles era o portão de
permissão que a camada de modelo nunca teve: o único caminho de inferência daquele
repositório que despachava sem `enforceProfileLimits`, e dava para nomear como orquestrador
um perfil que o papel da pessoa proíbe. Hoje a chamada está em `RunModelTier.php:127`. Outro
corrigiu três bordas do agrupamento do Histórico, uma delas documentada no plano e não
implementada.

> 🔴 **Esta frase dizia "e eles estão abertos… esses defeitos estão em produção" até
> 16/09/2026** — cinco dias depois de os três terem sido mesclados. A afirmação envelheceu
> sozinha, como toda afirmação sobre estado de terceiro, e **a régua do F-22 passou verde o
> tempo todo**: ela compara o CABEÇALHO deste arquivo com o `version.md`, e o cabeçalho
> estava em dia. É a mesma classe do saneamento de 09/09, quando o cabeçalho dizia 1.4.3 e o
> corpo dizia 1.1.19 — a régua mede distância, não mentira.
>
> **Estender a régua ao corpo foi tentado e medido em 16/09, e NÃO funciona aqui.** O modo
> "maior versão citada" que serve ao `funcionalidades.md` lê deste arquivo o **`7.1.0` do
> pacman** (linha 138) como se fosse afirmação dele: seis majors à frente do repositório, um
> número que ninguém acredita — exatamente o absurdo que o comentário do próprio script cita
> como o que ensina a ignorar uma régua. E a frase que apodreceu aqui fala de **PR de outro
> repositório**, que este clone não tem como conferir offline. Fica registrado para ninguém
> refazer a tentativa: **esta classe de podridão não tem guarda mecânica barata; ela se
> conserta relendo.**

**B9 é o que falta de verdade, e é do dono:** cinco runs reais, só regra, nos três motores.
Sem esse número não existe perfil padrão de orquestrador — a pill abre em *Regra, sem
modelo*, e é assim que fica.

**Herança, para não ser lida como estado atual:** o app se auto-atualiza (ADR-022), tem
bandeja nos 3 SOs (ADR-024),
diagnóstico próprio (ADR-025), diálogo de arquivo nativo (ADR-027) e empacota
para Linux (deb/rpm/AppImage/**pacman**), macOS (dmg) e Windows (msi/nsis).

**Anna in the installer: only when the build that made it staged one** (corrected on 05/12/2026; until then this
said Anna has travelled inside the installer since 0.18.0, which the Mac 1.45.0 and 1.45.3 packages contradicted; see
*Onde estamos*, 05/12/2026). Versions in parentheses below are the Desktop versions that brought each rule to master.
- **Default publish** (`./build-local.sh --publish`, macOS and Linux): it requires an Anna (`--anna <path>`, then
  `$SHVIA_ANNA_BIN`, then PATH) at the latest shvia-code Release (Desktop 1.44.1). A missing one stops the publish
  before anything compiles (Desktop 1.45.4), and a Mac publish also checks that the app going up has
  `Contents/MacOS/anna` with both slices.
- **`--publish --no-anna`:** the deliberate way to publish without the bundled engine.
- **Local build, binary absent:** a build that is not published warns, leaves `anna` out of `externalBin` and still
  produces an installer without it. On Windows, `build-local.ps1` has no publish, and the CI builds with `-NoAnna`.
- **Bundled versus found:** the bundled Anna is the file beside the app's executable, and the app runs it first. Without
  it, the app finds an Anna installed on the machine: PATH, then `~/.local/bin`; on Windows, `where`, then
  `%LOCALAPPDATA%\Programs\anna`. Diagnostics and `engineStatus.bundled` tell the two apart: «(do instalador)»
  versus «(do sistema)». An Anna found on the machine is not evidence about the package.

Details: [docs/build.md](../docs/build.md#what-is-packaged-and-what-must-exist-at-runtime), plus its
[reuse](../docs/build.md#reuso-não-recompila-o-que-já-está-pronto) and
[publish](../docs/build.md#publicar---publish-macos-e-linux) sections.

As fases F1 e F2 estão entregues. O detalhe do que funciona está em
[`../docs/funcionalidades.md`](../docs/funcionalidades.md); como buildar, em
[`../docs/build.md`](../docs/build.md).

## Pendências ativas

### 0. ✅ Atualização das duas plataformas — RESOLVIDO em 22/08/2026

**O que estava aberto às 19h30:** o manifesto publicado estava na **1.1.29 com
`linux` apenas** enquanto o repo estava na 1.1.34 — quem usa macOS não recebia
nem o aviso de versão nova. **Foi publicado no mesmo dia**: o manifesto agora
está em **1.1.34 com `linux` e `macos`**, e o app instalado aqui é o 1.1.34.

**A regra que isso ensinou, e que continua valendo** (é o motivo desta seção
ficar aqui em vez de sumir): o `release-manifest.mjs` **recomeça o manifesto
quando a VERSÃO muda** e só mescla plataformas *da mesma versão*. Publicar de uma
máquina só, depois de bumpar, **apaga os artefatos da outra plataforma**. Para o
manifesto ter as duas:

1. buildar e publicar numa máquina;
2. buildar e publicar na outra **sem bumpar a versão entre uma e outra**.

Bumpou no meio? A segunda publicação recomeça o manifesto e derruba a primeira.

### 1. O caminho `makepkg` (Arch) nunca rodou de verdade — 1.1.16

A 1.1.16 trocou a geração do pacote Arch de `fpm` (conversão do `.deb`) para
`makepkg` nativo com [`../packaging/arch/PKGBUILD`](../packaging/arch/PKGBUILD),
e ligou o repositório pacman no `--publish`. **O `makepkg` nunca foi executado:**
foi escrito numa máquina Debian.

> **Atualizado em 12/08/2026 (1.1.18).** Duas correções ao texto original: esta
> máquina **tem** `bsdtar` e `repo-add` (o segundo vem em
> `pacman-package-manager`), e os dois já rodaram — o `shvia.db` do repo sai
> daqui. O que continua sem rodar é só o `makepkg` + PKGBUILD.
>
> E a parte "sem o marcador, o app tenta o update e falha" **saiu do papel**: o
> pacote publicado na 1.1.17 foi o convertido por `fpm`, e no Arch do Samir o
> update falhou no fim do download. Consertado na 1.1.18 — a rota `fpm` passou a
> injetar o marcador, e o app ganhou um guard que não depende dele
> ([ADR-029](../docs/decisoes.md#adr-029--o-guard-do-auto-update-não-pode-depender-do-empacotamento)).

> **Atualizado em 15/08/2026, 22:20 — a árvore agora está pronta para essa passada.**
> O commit da 1.1.19 (`437357e`) subiu `version.md` e `CHANGELOG.md` mas **deixou os
> cinco portadores de versão em 1.1.18** (`package.json`, `package-lock.json`,
> `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`) — o bump da 1.1.18 (`dace855`) tinha
> tocado os cinco, é o padrão do repo. Quem rodasse o `makepkg` antes disso ia validar
> um pacote carimbado **1.1.18**, e o teste do auto-update mediria a coisa errada
> justamente na versão que conserta o manifesto. Completado em `964b6e9`.

> **RODOU em 16/08/2026 — num Arch de verdade, e a mecânica passou.** Não era
> preciso máquina Arch: um container `archlinux` descartável (pacman 7.1.0, makepkg
> 7.1.0) serve, com o repo montado **read-only** e tudo acontecendo fora dele.
> O payload usado foi o `.deb` **1.1.18** que está no disco, com o `version.md` da
> cópia ajustado junto — pacote internamente honesto, e o caminho padrão do PKGBUILD
> exercitado inteiro, inclusive a derivação do nome do `.deb` a partir do `pkgver`.
> **O que a mecânica NÃO cobre é a versão:** validar o artefato 1.1.19 exige um
> `tauri build` 1.1.19 de verdade.

| # | Ponto do checklist | Resultado |
|---|---|---|
| 1 | `makepkg` produz o `.pkg.tar.zst`? | ✅ `shvia-desktop-1.1.18-1-x86_64.pkg.tar.zst`, 6,48 MB. ⚠️ o `makepkg` confere as **deps de runtime** antes de empacotar e aborta sem elas — num Arch de verdade estão instaladas (o `build-local.sh` as lista nos pré-requisitos); no container foi preciso `--nodeps` |
| 2 | `pacman -U` instala e o marcador aparece? | ✅ instala; `/usr/share/shvia-desktop/instalado-por` = `pacman`; binário de 7,99 MB e o sidecar `usr/bin/anna` vieram no payload |
| 3 | O app avisa para rodar `pacman -Syu`? | 🟡 **metade provada**: o contrato bate — [`updater.rs:76`](../src-tauri/src/updater.rs) lê exatamente `/usr/share/shvia-desktop/instalado-por` e compara com `"pacman"`, que é o que o PKGBUILD escreve. A outra metade (o aviso na tela) é comportamento de app rodando e continua sem medição |
| 4 | `replaces=('shv-ia')` migra? | ✅ **pelo `-Syu`**, que é o caminho real: *"Replace shv-ia with shvia/shvia-desktop? [Y/n]"*, default Y, o antigo sai, o marcador sobrevive. ⚠️ **pelo `-U` não migra** — `replaces` só vale em transação de sync; ali o pacman vê só o `conflicts` e aborta com `unresolvable package conflicts detected`. Semântica do pacman, não defeito nosso, mas é beco sem saída para quem instala pelo arquivo → registrado em [`build.md`](../docs/build.md#arch-linux-pkgtarzst--repo-pacman) |

**O que sobrou de verdade:** um build 1.1.19 (para carimbar o artefato publicável) e
o aviso na tela do ponto 3. A pergunta *"o `makepkg` funciona?"*, que era a razão de
este item existir, está respondida.

Contexto e o porquê: [ADR-028](../docs/decisoes.md), ADR-029 e
[`../docs/build.md`](../docs/build.md#arch-linux-pkgtarzst--repo-pacman).

### ~~2. `release-manifest.mjs` derruba o `.pkg` do manifesto~~ — ENTREGUE na 1.1.19

O merge passou a ser **por artefato** dentro da plataforma, chaveado pelo nome do
arquivo: o `.pkg` da Arch sobrevive a um publish da Debian, o build atual vence no
rehash, e o log diz o que foi preservado de outra máquina. Versão nova continua
descartando o manifesto inteiro. O porquê e o comportamento estão em
[`../docs/build.md`](../docs/build.md) (§`--publish`, item 2); o detalhe de
implementação, no `CHANGELOG.md` da 1.1.19.

### 3. WebKitGTK no Linux — **não reavaliado desde julho/2026**

**Re-measured on 23/09/2026 (1.6.45)**, and the old text was partly stale. Image paste has
had a bridge since 0.4.8 (02/07), two days after ADR-008, and nobody measured again. On
WebKitGTK 2.52.6 the engine exposes everything both features need (`getUserMedia`, the
devices, the async clipboard API), and the bridge's synthetic paste delivers its image
(`scripts/sonda-webkitgtk.py`, offscreen, no microphone opened, clipboard untouched). What is
left needs a person: the owner's two-minute check,
[`../docs/roteiro-microfone-e-colar.md`](../docs/roteiro-microfone-e-colar.md). If it fails,
the native workarounds are written there.

### 4. Windows — validação ao vivo

A ponte do Modo Code no Windows (WebView2) entrou na ADR-010. 🔴 **The claim that the
cross `cargo check` passes stopped being true at 0.9.0 (19/07)**: the origin check called
`args.Source()` with a signature webview2-com-sys 0.38 never had, so **no Windows build was
possible until 1.6.8** — and nothing noticed, because CI runs only on Linux and no Windows
build was attempted. Fixed in 1.6.8 and measured with
`cargo clippy --target x86_64-pc-windows-gnu --all-targets -- -D warnings` (MSVC cannot be
checked from Linux: `llvm-rc`/`lib.exe`). **O loop nunca foi validado numa máquina Windows
real.** The sub-item "put `anna.exe` on PATH" did not simply go away: a Windows installer carries `anna.exe` only
when `build-local.ps1` staged one (`-Anna <path>`, `$SHVIA_ANNA_BIN` or PATH), and `-NoAnna` leaves it out. Without
it, the app looks for `anna.exe` with `where` and in `%LOCALAPPDATA%\Programs\anna` (see *Herança*). This file
does not record whether 1.44.1, the only Windows installer published, carries it.

Falta também o **Authenticode EV** (o macOS já tem Developer ID + notarização +
staple no `build-local.sh`).

### ~~5. "Novo chat" da aba Code não faz nada visível~~ — ENTREGUE no SHVIA-WEB 2.114.164

Built in SHVIA-WEB #713 (merged 10/11/2026; production serves it on 13/11/2026). The folder card's "Novo chat" empties
the window once the record has taken the conversation, and the conversation stays an item of the history. The sidebar
and rail buttons, which only reset the Chat face, are hidden on the Code face. The decision is in SHVIA-WEB's
`docs/FRONTEND/PAINEL-CODE-EM-ABAS.md`. The specification left this queue in 1.42.3; it stays in the history
(`git show 9a4b3d7:.continue/NOVO-CHAT-ABA-CODE-20260930.md`).

## Decisões em aberto (confirmar com o time)

**Answered by the owner on the panel on 23/09/2026.** Kept here as the record of what was
asked, with where each answer now lives:

- [x] **Online-only is acceptable** — "Aceitável — documenta". The README's signed trade-off
      now says it is confirmed.
- [x] **Certificates** — "Só Apple": Apple Developer stays; there is **no Windows code-signing
      certificate**, so Windows installers keep the SmartScreen warning. What to do the day one
      exists (E14) is in [`../docs/build.md`](../docs/build.md), "Windows". The **updater key
      rotation** was answered separately: "rotate — prepare the transition" (1.6.40, the runbook
      in `docs/build.md`); generating the key and publishing it is the owner's act.
- [x] **Screens of its own** — "Pode ter telas próprias":
      [ADR-035](../docs/decisoes.md#adr-035--the-desktop-may-have-screens-of-its-own).
- [x] **DEV URL** — `dev.shvia.org`, which the owner is creating (it did not resolve on
      23/09). How to point the app at it: [`../docs/arquitetura.md`](../docs/arquitetura.md),
      "Pointing the app at DEV".
- [x] **Directory case** (`SHVIA-DESKTOP` on this disk, `shvia-desktop` on GitHub) — no action:
      the repository's name is the lowercase one, and the uppercase directory is this machine's
      leftover, left as it is by the owner's choice.

## Ponteiros

- O que já funciona: [`../docs/funcionalidades.md`](../docs/funcionalidades.md)
- Build/empacotamento: [`../docs/build.md`](../docs/build.md)
- Arquitetura: [`../docs/arquitetura.md`](../docs/arquitetura.md) · ADRs:
  [`../docs/decisoes.md`](../docs/decisoes.md)
- Escopo/fases: [`escopo-projeto.md`](escopo-projeto.md)
- Pacote Arch nos repos irmãos: [`arch.md`](arch.md)
