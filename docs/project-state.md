# ShvIA Desktop: current product and capability map

**Reviewed:** 2026-11-05 · **Implementation baseline:** `origin/master` at `2dcc057`
(Desktop 1.36.0). The previous review was 2026-10-15 at `983f2aa` (1.29.0). The repository's
current version is whatever [`version.md`](../version.md) says; this page names a version only
where a capability arrived. This review describes source behavior; it does not certify an
installed application, a signed installer, a live login or the current hosted server.

## What the application is today

ShvIA Desktop is a Tauri 2 client for ShvIA. Its local Vite/TypeScript shell starts the
application and handles the offline/server selection experience; the main interface is
loaded from the configured ShvIA Web server. Rust provides native windows, the constrained
bridge and local capabilities. Code uses SHVIA's `anna` engine plus the Claude Code and
Codex runners. This repository holds no Python source; the Pentest engine (a PyInstaller
build of the SHVIA fork of Strix, built in its own repository) ships as a bundled sidecar on
Linux, and on macOS the app installs the pinned copy on first use, with consent (ADR-046),
because a signed app cannot start it from inside its bundle.

| Component | Owns | Update boundary |
|---|---|---|
| ShvIA Web | Account, permissions, shared interface, stored conversations/Code transcript, gateway and workflow APIs | A server deployment can change the interface without changing the installed shell |
| Desktop shell | Native bridge, windows, menus, server selection, files/Git, OS controls, local process supervision, updater and assessment integration | Requires an installed compatible Desktop build |
| Coding engines | `anna`, Claude runner/SDK and Codex runner/client execution | Bundled sources and runtime installation/update paths have their own versions and requirements |
| SHVIA-WORKSPACE | Remote repository environments and agent execution | Remote Code belongs to the Web/Workspace integration, not a local Desktop folder binding |
| External providers | Subscription login, model availability and quota reports | Provider/client state is not established by a local `found` or version check |

The Web screen checks bridge capabilities (`recursos`) before offering native features.
A new server can meet an older shell, so capability checks are more precise than assuming
all actions exist because the page is current. The flags the shim declares today
(`code_bridge/shim.rs`) are `imagem`, `conta`, `run`, `sessoes`, `retomada`, `retomadaPorConta`, `plano`, `orientar`,
`aparelho`, `uso`, `assinatura` (true on Linux/macOS only), `varreduraIPv4` and `captura`; newer
Pentest actions (`pentestInstallEngine`, `pentestEngineAutoUpdate`, `pentestOpenDocker`, `pentestPreflight`, `pentestAutoResume`) are detected by
the method's presence instead. A flag says the shell implements a path, not that it is enabled
or permitted on this machine. Since 1.38.0, local Code requires the companion Web
owner-proof endpoint and handshake. A resumable agent and its UI snapshot belong
to the verified account and exact server origin in that window. The separate compatibility banner compares
the installed Desktop version with the server's `clients.desktop.min_version`; it warns
and can be dismissed. It is not a hard startup block or a minimum-server-version gate.

## Current capabilities and documentation

| Area | Implemented capability | Evidence | Guide / limits |
|---|---|---|---|
| Shared application | Server-loaded ShvIA UI, same-origin session cookies, splash/offline and configured server | `src/main.ts`, `src-tauri/src/server.rs`, `lib.rs` | [Architecture](arquitetura.md); account/database remain on Web |
| Window management | Multiple windows, single-instance focus, saved geometry and menus/tray | `lib.rs`, `tray.rs` | [Features](funcionalidades.md); local sessions belong to their owning window |
| Quick access | Quick window/global shortcut and constrained `shvia://` routes | `rapida.rs`, `esquema.rs` | [Features](funcionalidades.md), ADR-038 in [decisions](decisoes.md) |
| Startup and navigation | OS autostart integration, external links opened by the OS browser | `tray.rs`, `lib.rs` | [Features](funcionalidades.md); OS permissions and actual registration need installed testing |
| Diagnostics and updates | App/server information, health/version reading, automatic/manual update checks, confirmed installation/restart | `diagnostico.rs`, `updater.rs`, `lib.rs` | [Build/distribution](build.md), [architecture](arquitetura.md); updater uses the configured server and signed artifacts |
| Native trust boundary | Full server-origin allowlist (scheme, host, effective port), fixed bridge actions, per-process (app-session) capability token and native folder fence; remote page has no general Tauri command surface | `code_bridge.rs`, `code_bridge/shim.rs`, `code_bridge/cerca.rs` | [Architecture](arquitetura.md); origin/token and folder checks do not establish that all server content is safe |
| Local project files | Native folder/file picker, device-local project bindings, tree/file preview and Git status/diff | `code_bridge/dialogos.rs`, `painel.rs`, `cerca.rs` | [Local Code contract](code/MODO-CODE-20260709.md); previews are bounded, not a general file editor |
| Artifact save | Native save dialog for bytes supplied by the authenticated page | `code_bridge/dialogos.rs` | [Features](funcionalidades.md); runtime WebView behavior requires installed checks |
| Local coding engines | SHVIA/anna gateway, Claude Code and Codex, with distinct catalogs/credentials and runner installation/update paths | `code_bridge/motores.rs`, `claude-runner/`, `codex-runner/` | [Claude runner](../claude-runner/README.md), [Codex runner](../codex-runner/README.md), [Codex engine](code/MOTOR-CODEX-20260909.md) |
| Agent supervision | Approval/stop requests, autonomous Run handshake, plan turns and steering when the engine supports them | `code_bridge.rs`, `shim.rs`, runner policy/protocol modules | [Run design and delivered blocks](code/RUN-20260910.md), [Run acceptance procedure](code/RUN-ORCHESTRATOR.md); interface orchestration still comes from Web |
| Session continuity | Named sessions, per-project background work, bounded replay and reattachment after document reload for resumable sessions | `code_bridge/sessao.rs` | [Features](funcionalidades.md); window closure ends its sessions; reload persistence is not app-restart persistence |
| Code activity | Read-only state per live process in one verified window | `sessionSummaries()` in `code_bridge/shim.rs` | [Features](funcionalidades.md) covers the projection and omitted data |
| Local Code plan wait | One authorized local Claude or Codex turn with preserved Run limits. Two checks can confirm an idle reset despite changing usage and up to a minute of drift in open sibling windows | `code_bridge/quota.rs`, `claude-runner/quota.mjs` | [Requirements and limits](code/USO-DAS-CONTAS.md#one-new-turn-after-a-plan-reset) |
| Claude profiles/login | Registered directory/credential profiles, explicit alias discovery, native login flow and account selection | `contas_claude.rs`, `code_bridge/login.rs`, `motores.rs` | [Claude accounts](code/CONTAS-CLAUDE.md), [login diagnosis](code/MOTOR-CLAUDE-DIAGNOSTICO.md); profile presence is not proof of login |
| Engine plan usage | Claude profile and Codex account usage read through the official clients | `code_bridge/motores.rs`, runner `--uso` paths | [Account usage](code/USO-DAS-CONTAS.md); percent used, unknown stays unknown |
| Claude subscription handoff | Native `claude setup-token`, progress phases and direct submission to the configured Web server | `code_bridge/assinatura.rs`, `assinatura/` | [Subscription connection](code/ASSINATURA-NO-WORKSPACE.md); Linux/macOS, explicit native consent; Web calls it since 2.114.57, real sign-in remains an acceptance step |
| CLI configuration | Generate/merge supported client settings locally after native confirmation that names the file, the server and the model; replace credential-bearing files through a private staged file, without adjacent backups (1.29.2); `env.sh` values are single-quoted shell words and control characters are refused (1.38.8) | `cli_config.rs`, `cli_config/storage.rs` | [ADR-026 update](decisoes.md#credential-file-replacement-2026-10-15), [features](funcionalidades.md); backups made before 1.29.2 are left where they are |
| Device commands | A fixed set of device operations behind native tray enablement and command-specific consent | `code_bridge/aparelho.rs`, `tray.rs` | [Features](funcionalidades.md); `recursos.aparelho` reports implementation, not whether it is enabled |
| Agent browser | Separate local browser window/profile; bounded read/click/type/open/close; site and per-action consent | `code_bridge/navegador.rs`, `navegador.js` | ADR-042 in [decisions](decisoes.md), [features](funcionalidades.md); not control of the person's existing Chrome session |
| Controlled assessments | Native authorization/consent, one supervised local process, status/stop/control, recovery/review/retest and private history/report outbox | `code_bridge/pentest.rs`, `pentest/` | [Authorization](PENTEST/authorization.md), [compatibility](pentest-compatibility.md); supported Unix path only, fresh consent and runtime/version checks |
| Pentest engine distribution | Engine pinned by `pentest-engine.json`; bundled on Linux, installed by the app on first use on macOS after a native dialog, checked against the pinned SHA-256 at every use (1.32.0, 1.33.0) | `pentest/engine.rs`, `pentest/compatibility.rs`, `scripts/stage-pentest.mjs` | [Compatibility](pentest-compatibility.md), [build](build.md#pentest-engine), ADR-046; Windows has no engine |
| Assessment run lifecycle | End reason and native notice (1.34.0), Docker preflight and automatic resume after a provider usage window (1.35.0; it outlives a failed attempt and an app restart, and keeps the computer awake while it waits, 1.41.0), keep-awake while the engine runs (1.35.1), start/last-activity times for the page (1.35.5) | `pentest/ending.rs`, `docker.rs`, `resume.rs`, `awake.rs` | [Authorization](PENTEST/authorization.md#how-a-run-ends-and-what-the-person-is-told-1340), [auto-resume](PENTEST/auto-resume.md), [keep-awake](PENTEST/keep-awake.md) |
| Account model key | For a grant whose approved model says `credential: "account"`, the key is asked of the server after consent and handed to the one engine process (1.36.0) | `pentest/credential.rs` | [Account model key](PENTEST/authorization.md#account-model-key-1360), ADR-047; inactive until the server's switch is on and the page offers it |
| Assessment viewer | Separate OS browser, loopback/private viewer session and child cleanup | `code_bridge/pentest/viewer.rs` | [Viewer](pentest-viewer.md); Web does not receive viewer capabilities or local paths |
| IPv4 Search | TCP connect scan of one private IPv4 range (up to a /16) from this computer, after a native confirmation; limits enforced natively (1.31.0) | `code_bridge/ipv4_search.rs` | [IPv4 Search](code/IPV4-SEARCH.md), ADR-044; `recursos.varreduraIPv4`; the page is SHVIA-WEB's `/network/ipv4-search` |
| Packet capture (Network "Traffic") | Separate privileged sidecar that alone links libpcap; per-capture native confirmation, pcapng export through a save dialog (1.32.1) | `code_bridge/traffic.rs`, `src-tauri/traffic-capture/` | [Traffic](TRAFFIC/README.md), ADR-045; `recursos.captura`; Linux/macOS builds only |
| Version diagnostics | Help → About shows the Desktop build, server, Workspace, Code/Codex engines and the Pentest engine in use, pinned and server minimum (1.32.2–1.35.10) | `lib.rs` (`ABOUT_MODAL_JS`), `code_bridge/pentest/compatibility.rs` | [Features](funcionalidades.md); a row reports what was read, not a compatibility verdict |
| Branding | Shield assets, app/tray/splash icon usage and regeneration | `brand/`, `src-tauri/icons/`, `public/brand-mark.svg` | [Brand guide](brand.md), [asset provenance](../brand/README.md); earlier Portal assets are historical |

## Platform and lifecycle limits

| Capability | Linux | macOS | Windows |
|---|---|---|---|
| Shared interface/native shell | WebKitGTK path | WKWebView path | WebView2 path |
| Local Code bridge/runners | Implemented | Implemented | Implemented with Windows transport/install paths; use the Windows acceptance procedure |
| Claude subscription connect through the app | Implemented | Implemented | Native capability off; use the Web's manual token flow |
| Controlled assessment execution/recovery | Implemented with runtime preflight; engine bundled | Implemented with runtime preflight; engine installed on first use | Explicitly refused |
| IPv4 Search | Implemented | Implemented | Implemented; a refused port is made final with `SIO_TCP_INITIAL_RTO` (best effort) |
| Packet capture | Implemented; measured with real packets in a network namespace; the permission grant (one polkit prompt, for the sidecar only) not yet run on a real interface; not grantable in the AppImage | Implemented, not run; needs BPF access (Wireshark's ChmodBPF) | Not bundled; capture reports unavailable |
| Microphone/image paste | WebView/system behavior needs the [Linux procedure](roteiro-microfone-e-colar.md) | OS permission/WebView acceptance required | OS permission/WebView acceptance required |
| Packaging/updater | Local packaging and publication path | Local signing/notarization/publication path | Local packaging/signing/publication path |

These are implementation boundaries, not a claim that every platform has passed an
installed-device pilot. Platform CI checks compilation/lint; it does not click a native
consent dialog, verify microphone access or prove a shipped installer contains every runtime.

Local session defaults from `sessao.rs`: at most **eight per window**, an **8 MiB** replay
log per session and cleanup of an idle detached session after **ten minutes**. A process
may survive a document reload only when started as resumable. Closing its window ends it;
an app restart is not general local-Code recovery. Controlled assessments have their own
private restart-recovery design and must not be used to imply Code-session persistence.

Codex's external-sandbox mode is an engine deployment option: the host must provide the
read-only boundary and the runner proves it at startup. Its read-only Plan mode is refused
there. This option does not by itself make remote Codex available in ShvIA Web.

## Where data and credentials live

The server owns account data and stored application content. The client still keeps local
state: configured server URL, WebView cookies/storage, project bindings and authorized
folders, Claude profile metadata, engine caches, the tray switches, the agent browser's
separate profile, a Pentest engine the app installed and, while its page lives, a packet
capture file. Assessment descriptors/outboxes are a separate native private store. An
account model key for an assessment is held in memory for one spawn and never written
(ADR-047). See
[architecture and persistence](arquitetura.md) for exact files and boundaries.

The separately reviewed Web baseline of 2026-10-15 (`25704dbc`) did not call the Desktop
subscription-connect methods. Web 2.114.57 (PR #561), merged later that day, does: Settings →
Engines offers the button when the bridge reports `recursos.assinatura`, and the manual token
flow remains (rechecked 2026-10-29 against Web `d8515e79`). This is a source observation, not a
claim about an installed or deployed UI.

A local Claude profile/login is distinct from the subscription token submitted to Web for
remote execution. The latter does not pass through the page in the native connection flow;
its progress notifications do not prove a completed login until the native flow confirms it.
Never describe “no application database” as “no local state” or “no credentials on disk”.

## Build, release and acceptance

[`version.md`](../version.md) is the version source. The synchronization script propagates
it to six carriers, checked by `npm run prova:bump` ([list](build.md#versão)). A documentation
review changes only Markdown and those required version fields; dependency versions and
application code stay the same.

Read [build.md](build.md) before packaging. A frontend build, Rust tests/Clippy, a native
package, OS signature/notarization, published artifacts, a GitHub Release, a matching update
manifest and installed-client acceptance are distinct outcomes. The CI workflows do not
replace the local signed-release process. No installer or runtime update was produced by
this documentation review.

Start from [the documentation index](README.md) for procedures and dated design history.
The [2026-10-15 review record](documentation-review-20261015.md) lists the gaps and code findings
it left for owner decisions; it is not an implementation roadmap approved by a review.
