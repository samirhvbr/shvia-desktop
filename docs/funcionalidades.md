# Implemented features — ShvIA Desktop

Since **1.47.18**, a compatible Web page can change approval in an open local Claude
session. Check [the live approval protocol](../claude-runner/README.md#live-approval)
before showing the new level. The next tool uses that level even during a turn.
A pending card still needs its own answer. Codex keeps its own sandbox policy.

The current capability map is [project-state.md](project-state.md); the dated implementation
record follows below. Work not yet produced stays in
[`.continue/estado-atual.md`](../.continue/estado-atual.md), decisions in
[decisoes.md](decisoes.md), and packaging/publication instructions in [build.md](build.md).

Since **1.40.3**, native server capabilities require the full approved origin, including
scheme and effective port. Another service on the same hostname does not inherit the bridge.

> **Source review, 2026-10-15, Desktop 1.29.0.** A versioned entry records what changed at
> that time. It is not a claim that the same limit still holds or that every supported OS has
> installed-app acceptance. Later entries and the current contracts supersede earlier behavior.
> This documentation review did not exercise a real engine, account login, OS dialog or deployment.
> The 2026-11-05 review (baseline 1.36.0) added the 1.35.1–1.35.7 entry below and marked the
> 1.32.0 engine-resolution bullet as superseded in part; the other entries keep their wording.

## Reading the current product

- **Continue after a plan reset** (`1.51.0`). On a compatible Web pilot the
  person may authorize one new message during a local Claude or Codex
  plan pause. A wait can last up to 12 hours, survives reload and an orderly restart,
  and requires an OS sleep inhibitor. Since `1.51.1`, macOS launches the
  inhibitor through the shared process helper. The Desktop checks the account, plan,
  session and project before sending. Since `1.52.0`, a compatible pilot also
  accepts an explicit choice before execution. A Run keeps its cost and
  iteration limits, including after a restart. Since `1.52.1`, two matching
  checks after the reset can confirm an idle plan window with zero use and
  no new timestamp. A missing window also requires a valid open sibling.
  Since `1.52.2`, the same open windows can change usage and shift their
  reset timestamps by up to a minute between checks. Incomplete reports
  break the pair and trigger a new check within the original deadline.
  Since `1.52.3`, signing out, switching accounts or closing the owning
  window cancels the wait. A page reload
  or hiding the window in the tray preserves the wait.
  Since `1.52.4`, the Claude account name and usage plan ID can differ in
  format for Max and Pro. They must still identify the same plan.
  Since `1.53.0`, a compatible client must confirm both the runner's
  policy and the current page selection. Another local session working
  in the same folder blocks automatic continuation. Only a clean app
  exit can transfer a live wait to the next launch. Failed deletion
  leaves an inert file. A crash or a missing handoff requires manual action.
  Since `1.53.1`, null Claude usage postpones a check. An offer requires
  agreement with the current session policy. Live changes require Desktop
  #338 and Web support. Recovery after a restart requires a cache index
  and matching single-use values in app data and OS temporary storage.
  Since `1.53.2`, Claude checks usage without touching the saved session
  and verifies the account again when it prepares to resume.
  See [eligibility and cancellation](code/USO-DAS-CONTAS.md#one-new-turn-after-a-plan-reset).

- **Local Code activity** (`1.50.0`). The optional bridge call `sessionSummaries()`
  uses the window's current document, verified account and exact origin.
  It returns `{source: "desktop", observed_at, sessions: [{id, status}]}`.
  `observed_at` is a UTC timestamp. A fresh random ID identifies each process
  generation and is never accepted as permission to control the agent. An open
  request takes precedence (`waiting`) over `running`, followed by `idle`. A
  terminated agent is excluded. An empty list makes no claim about another
  window, a powered-off device or a remote agent. The call neither prolongs
  an idle process nor changes its attachment or log.

- **Code interruption reasons** (`1.49.0`). The bundled Claude and Codex runners expose
  [structured interruption metadata](code/USO-DAS-CONTAS.md#interrupted-turns).
  Engines installed separately must be updated to expose this data to the Web.
  As of 1.50.1 a Run spending cap leaves the final cost and plain warning in
  place so the Web can show the configured stop reason without pausing the queue.
  Since 1.50.3 a plan pause requires a rejected Claude plan window or explicit
  Codex plan evidence for that turn. Billing errors keep their original detail.

- The app shares ShvIA Web's interface and adds native integration. **Local Code** runs anna,
  Claude Code or Codex beside an authorized folder. **Remote Code** runs through the Web's
  Workspace channel; local file bindings and provider profiles are not uploaded for it.
- The installed shell declares capabilities by method/flag presence. A new Web page with an
  older shell, runner or external official client can offer fewer operations. Node.js is needed
  for the Claude/Codex runners, not for ordinary hosted Chat.
- Local agents can keep working while another project is on screen, and resumable sessions
  survive a document reload. Closing the owning window ends its local sessions. The Web screen
  still serves approvals, queue, Run and transcript recording; a live child process alone does
  not provide unattended progress through its next gate.
- Native device/browser actions, assessment execution and subscription connection have their
  own switches, consent and platform limits. Code's approval level does not substitute for
  those native gates. Use [architecture](arquitetura.md) for their boundaries and
  [the capability map](project-state.md) for the platform/acceptance matrix.
- Reload continuity, server-side transcript, app-restart assessment recovery and remote-session
  takeover are separate lifecycles. The architecture's persistence table says which state stays
  on this computer and which service owns the rest.

## A Pentest run can take a test context: an instruction file the person attaches (1.47.0)

The Quick start had no way to tell the agent about a test account, a focus or what to leave alone. Now the page asks the
Desktop to attach an instruction file (`attachPentestContext`): the app opens its own picker, checks the file (regular,
no symbolic link, UTF-8, not blank, at most 64 KiB) and gives the page only the name, the size and an id for
`startPentest` or `resumePentest`. At the spawn the app writes one 0600 copy in the run's private folder and passes
the engine `--instruction-file <copy>`, never the text. The consent names the file and its size, never the text, and says
the text stays in the test's record on this computer, goes to the model's provider, may be quoted in findings, and that a
login must be a test account. The same path carries a note before a manual resume; a retest and an automatic resume
take none. `recursos.pentestContext` (the size limit) tells the page it can offer this. Measured with a scripted model:
none of the payloads the app sends to the server carries the text, and the text does not widen the network scope.
Contract, measurement and the engine's resume-note limits: [PENTEST/authorization.md](PENTEST/authorization.md),
"Test context"; decision in ADR-055. The SHVIA-WEB screen is a separate stage.

## Up to five assessments at once, and a saved run that cannot be read blocks nothing (1.43.0)

The owner asked on 17/11/2026 for several assessments at the same time ("five simultaneous runs is a reasonable number") and
for the "Avaliação em andamento" check to warn, never block. The Desktop held one run: a second start was refused while the
first lived, and one saved run it could not read refused every status, start and resume on the computer (11 to 17/11 on the
owner's Mac, fixed at its cause in 1.42.9). Now up to five runs live at once, a run waiting for the provider's window keeping
its place; each run has its own recovery descriptor (`pentest/recovery/<localId>.json`; the one-run file is still read); every
run-facing bridge call can name its run (`localId`), and a call that names none reaches the run a page before PT-33 was always
shown, so the current page works unchanged; `pentestStatus` adds `runs`, `capacity` and `problems`; a saved run that cannot be
taken back is reported for that run alone and tried again after 30 s. The viewer is still one at a time (another run's
replaces it) and each wait holds the computer awake on its own. Contract: [PENTEST/authorization.md](PENTEST/authorization.md),
"Several runs at once". Not measured: several real runs at once, on a Mac or anywhere; the WEB page that uses the list.

## A wait for the provider's window survives an attempt that fails, a restart and the night (1.41.0)

The first real usage window on the owner's Mac (11/11/2026) closed and nothing tried again. Three things change. An
attempt that cannot be made (the window off the server for a moment, a grant check the network did not answer) is now one
more wait of the same sequence under the same 12-hour ceiling, and its reason is kept: `pentestStatus().autoResume` gains
`lastFailure` (one code) and `failedAttempts`, and `failed` is no longer sent. The plan is written next to the run
(`runs/<id>/auto-resume-plan.json`, private) and the next start of the app takes it back by itself, for a run whose consent
said so (the sentence now says closing or restarting the app does not cancel the wait), the same engine process, and within
12 hours of the window closing. And the computer is held awake during the wait too, through a stand-in process the existing
`caffeinate` / `systemd-inhibit` hold watches. Details and limits: [PENTEST/auto-resume.md](PENTEST/auto-resume.md).

## Local Code resume belongs to the verified account (1.38.0)

The native shell verifies a document's Code credential against its WebView
origin before granting local agent access. A same-account reload can pick
up running agents and their snapshot. A verified account change or sign-out
clears them. Renewed credentials are verified before delivery to an agent.
This capability requires the companion Web support. See [ADR-037](decisoes.md#adr-037--a-reload-does-not-stop-the-agent-the-page-lets-go-of-it-and-the-next-page-takes-it-back).

## The Pentest page can show what the agents are doing (1.37.0)

`pentestActivity({after?})` answers a window of what the local assessment's agents said, the commands they ran and what came back,
for a running or a finished run. It runs the engine's read-only `activity` command (fork 1.2.49) on the run this window owns and
returns it validated: rows of kind `say`, `user`, `call` or `result`, clipped, with the usual credentials masked by the engine
(best effort), newest window first and then everything after the cursor. Nothing leaves this computer from here: no request, no
history record, no file; the page keeps the rows in memory (ADR-048). It needs engine 1.2.49 and a WEB page that calls it; an older
pair shows "Update the Desktop" or the Desktop's own sentence. Details: [PENTEST/activity.md](PENTEST/activity.md).

## The Pentest model key can come from the SHVIA account (1.36.0)

A Pentest authorization can say that the key paying for the approved model is the person's own key for that provider, stored in
their SHVIA account (PT-31). The engine says so when it inspects the grant (`credential` and `credentials`, both `account`) and the
consent dialog then says where the key lives. After the person agrees, this app asks the server for the key over HTTPS with the
grant's bearer, hands it to the one engine process that runs the model through `STRIX_RUN_LLM_API_KEY` (a name the engine never
persists), and wipes its own copy. Nothing is written to disk, nothing reaches the page, and there is no fallback to the local
configuration: a refusal ends the start with `E_ACCOUNT_KEY_MISSING`, `E_ACCOUNT_KEY_UNAVAILABLE` or `E_ACCOUNT_KEY_ENGINE_TOO_OLD`.
The key is asked again at every resume, by hand or by itself, and never for a retest. It needs engine 1.2.47 (pinned since 1.35.7)
and is invisible until the server's switch is turned on and the page offers the option. Details:
[PENTEST/authorization.md](PENTEST/authorization.md#account-model-key-1360) and [ADR-047](decisoes.md).

## Packet capture for the Network "Traffic" tool (1.32.1)

A separate crate (`src-tauri/traffic-capture/`) is the only part of this repository that links `pcap`
(libpcap/Npcap) — modeled on Wireshark's own GUI/`dumpcap` privilege split, so the app never needs OS
capture capability itself. It runs only while a capture runs, for exactly as long as its stdin stays
open (Stop closes it; a dead app closes it too). `code_bridge::traffic` spawns it and answers six
bridge actions (`trafficInterfaces`, `trafficPermissionStatus`, `trafficRequestPermission`,
`trafficStart`, `trafficStop`, `trafficExport`), defined in the shim and flagged by
`recursos.captura`.

`trafficStart` shows a **native confirmation** naming the interface and the filter, and resolves only
once the device is open — a refusal (declined, no permission, invalid filter, unknown interface, busy)
rejects with an `E_CODE: text` the page knows. Rows reach the page as `traffic_packet` events with a
Wireshark-style hex dump of the first 512 bytes; the capture file (pcapng, `0600`, in the app's cache
folder) gets every packet in full and is what Export copies, while capturing or after Stop. A flood
shows a sample of rows and counts the rest; the file stops growing at 512 MiB. A new document in the
window, a closed window or quitting stops the capture and deletes the file.

Measured on Linux with real packets in a throw-away network namespace (`scripts/traffic-e2e.sh`, no
sudo): the whole start-to-export flow against the real sidecar, the exported file read back by libpcap,
a flood of 254,500 datagrams captured whole. **Not verified:** the permission grant on a real interface,
the running app with its dialog and page together, macOS (needs Wireshark's ChmodBPF; not built) and
Windows (not bundled in this version). See [docs/TRAFFIC/README.md](TRAFFIC/README.md).

## Native consent for a scope-only assessment (1.30.4)

The native consent builder required the approved policy to be exactly version 2 — every
WEB-authorized assessment had to be the controlled, identity-bound profile, with its fixed
operations, identities and cases. It now also accepts a version-1 policy with no context at
all: a scope-only authorization (PENTEST "quick start"), where the agent runs with its full
toolset, confined only to the policy's own approved network destination. The consent for
this profile names the target, the approved IP/port and any DNS name pinned to it, instead
of the operation/identity/case lists that do not exist for it; it never asks for a
credentials file (`needs_credentials` is always `false`). A version-1 policy that carries a
context, or a version-2 one that does not, is refused before anything else is read. See
[open-scan-authorization.md in the fork](https://github.com/samirhvbr/strix/blob/master/docs/PENTEST/open-scan-authorization.md)
for the WEB-handoff contract this consumes; the WEB side that issues one does not exist yet.

## How a local assessment ends, and what the person is told (1.34.0)

The first real runs on a Mac (30/10/2026) ended four different ways that looked the same: a provider that refused the
model key (401), one with no balance (402), a healthy one-hour run whose SHVIA authorization lapsed, and a normal one.
From 1.34.0 the watcher that waits for the engine's process announces the end with a native notification (generic text:
no target, model or run name; nothing for a stop the person caused), `pentestStatus().endReason` carries one short code
(`finished`, `stopped`, `budget`, `provider_window`, `authorization`, `key_refused`, `balance`, `incomplete`, `docker_unavailable`, `failed`)
and never a line of the log, and while the process lives the watcher renews its SHVIA grant every two minutes, because the
engine asks nothing while it is parked in a pause or a provider's usage window. The consent shows "sem limite" when the
stored cost limit is the engine's ceiling. Details, sources and what is not done:
[PENTEST/authorization.md](PENTEST/authorization.md), "How a run ends".

## A run resumes by itself when the provider's window closes, and Docker is checked (1.35.0)

A monthly plan is metered in windows of five hours, and the engine stops resumable when one closes. From 1.35.0, when the
consent that started the run said so (a switch that is on by default and can be turned off), this computer resumes the same
run by itself after 10, 30 and 60 minutes and then every hour, up to 12 hours, with the same target, scope and cost limit,
and tells the person with a native notification when the wait starts and when it resumes. It never resumes after a refused
key, a missing balance, a lapsed authorization, a cost limit or a stop by the person, and the wait keeps the SHVIA grant
alive with its own heartbeat. `pentestStatus().autoResume`, `pentestAutoResume()` and `pentestPreflight()` (Docker:
`ready` / `not_running` / `missing`, detection only) are the new page-facing contract. Details:
[PENTEST/auto-resume.md](PENTEST/auto-resume.md).

## A local assessment on a real Mac: awake, honest status and a whole control channel (1.35.1 → 1.35.7)

The first long runs on the owner's Mac (30/10 and 02/11/2026) found what a Linux test could not:

- **Keep-awake (1.35.1).** While the engine lives, the app holds a system assertion tied to its PID: `caffeinate -i -s -w
  <pid>` on macOS, `systemd-inhibit` on Linux (falling back to `--what=idle` when `sleep` is refused). The consent says so,
  and that closing a laptop's lid on battery still makes it sleep. Not measured on a Mac.
  [PENTEST/keep-awake.md](PENTEST/keep-awake.md).
- **Facts for the page (1.35.5).** `pentestStatus()` gains `endReason: "docker_unavailable"` for an engine that exited
  because Docker was not running, `canResume`/`canReview` only when an engine run exists on disk, `startedAtMs` and
  `lastActivityAtMs` (the newest write among the engine's own files).
- **The control channel's owner (1.35.6).** The engine is a one-file launcher that runs the real program as its child, so
  its control descriptor carries the child's PID. The app now accepts the PID it started or one of its descendants (up to
  four levels); token, controller and scan name must still match.
- **Engine 1.2.47 (1.35.7)** answers the control channel in full and keeps the newest 256 live events; it is also the floor
  for the account model key of 1.36.0.
- **Engine kept up to date (1.40.0)**: the install dialog's first button, "Instalar e manter atualizado", leaves a standing agreement; a
  Desktop update that moves the pin then installs the new engine by itself the next time the app opens (same pin, download and
  checks as the dialog, a notification at the end). The page can switch it off, never on (`pentestEngineAutoUpdate`).
- **Engine 1.2.49 (1.38.1)** has the read-only `activity` command that `pentestActivity()` (1.37.0) runs, and runs the sandbox
  image `strix-sandbox:1.3.1` (1.2.48), downloaded again once by a computer that has 1.3.0.
- **Engine 1.2.50 (1.38.12)** masks the credential formats that the 1.2.49 activity window let through (JSON `"password"`,
  `?token=`, `curl -u` and `-b`, a header after the `\n` of encoded arguments, `scheme://user:password@host`, `API_TOKEN=`, and
  Slack, GitLab, Stripe, Google, SendGrid, npm and AWS key ids), bounds the cost of that mask on a hostile line, and normalises
  every field to what `pentestActivity()` accepts, so one odd row no longer holds the whole window back.
- **Engine 1.2.55 (1.42.2)** is the first build with `report-pdf`, the command `savePentestReport()` (1.42.0) runs, so
  `pentestStatus().canSavePdf` is `true` from this pin on (for a run on disk, with a pin of 1.2.55 or later). It also carries what the
  fork delivered since 1.2.50: the ShvIA name and mark on the PDF and the viewer, with no link to the vendor's platform (1.2.51), the
  indentation of code in the PDF (1.2.52), the cached input tokens and the calls that did not report them in each model row of the
  history and of the control snapshot (`cached_input_tokens`, `unknown_cache_attempts`, 1.2.53: the two keys that 1.40.2 sends arrive
  filled instead of null), and the sandbox image `strix-sandbox:1.4.1-shvia-ac827485f0ca`, pinned by digest, with Opengrep 1.31.0 and its
  offline rules (1.2.54), downloaded once by a computer that has 1.3.1.
- **Engine 1.2.57 (1.43.3)** exports the history and the report of a run started from the site's «Executar» (scope-only, no identity
  context), which every engine before it refused (`assessment_history_unavailable`). The sync worker can then send such a run's final
  state and report, so it stops reading RUNNING on the site. Its `context_sha256` is the sha256 of `null`; this app checks only that it is
  64 hex characters. It also carries 1.2.56, which reads the run record up to 64 MiB in both exports and exports a run that stopped before
  its first test.
- **Engine 1.2.58 (1.45.6)** keeps a completed run's result when the run is resumed: the status, the end time and the scan
  results stay until a new `finish_scan` replaces them. Until 1.2.57 every resume reopened the record first, so a resume that only
  looked, or died, left a finished run `running` with no summary for good, and `savePentestReport()` then wrote a PDF without it.
- **Engine 1.2.60 (1.47.4)** gives a resume note (1.47.0) to the root agent on its first resumed turn, also on a run that had
  already completed, and keeps the start's text as the run's instruction, with each note in `resume_instructions` (fork 1.2.59).
  On 1.2.58 the note waited until the agent drained its messages, and a completed run never read it. 1.2.60 also tells browsers
  not to frame the local viewer (backported from upstream v1.8.0).
- **Open Docker (1.39.0)**: on a Mac whose Docker is installed and not answering, `pentestPreflight().docker.canOpen` is `true`
  and `pentestOpenDocker()` hands Docker Desktop to the system (`/usr/bin/open` with the app's own path). It asks Docker first,
  launches only for a daemon that verifiably does not answer, and answers `starting` for 45 s afterwards instead of launching
  again; Linux refuses. No native dialog. The launch itself has not been pressed on a real Mac yet. Contract:
  [PENTEST/auto-resume.md](PENTEST/auto-resume.md).

Details and what was not measured: [PENTEST/authorization.md](PENTEST/authorization.md) and the CHANGELOG entries of each
version.

## Pentest engine ships inside the installer (1.32.0)

The Pentest (controlled assessment) engine used to be something the operator installed and
kept updated by hand on the machine that runs it, the one engine still working that way while
`anna` and the Claude/Codex runners are bundled or self-installing. A Desktop with the right
version still answered "Pentest not detected", because the engine was a separate thing. On
Linux the installer now carries it: updating the Desktop updates the engine. On macOS, from 1.33.0,
the app installs the pinned copy on first use, with the person's consent, because a signed app
cannot start the engine from inside its bundle (see "Installing the engine" in
[pentest-compatibility.md](pentest-compatibility.md)).

- **Resolution.** `code_bridge::pentest::command()` runs the file beside the executable
  (`motores::bundled_bin("pentest")`) and nothing else: no lookup on `PATH`, so a program
  with the same name elsewhere on the machine is never run. A build that carries none answers
  `E_PENTEST_NOT_BUNDLED` before any flow starts, which the page translates, instead of the
  old "update Pentest". **Superseded in part by 1.33.0:** a verified copy the app installed
  itself (`<app data>/pentest-engine/<version>/pentest`) is now preferred, then the bundled one,
  and still never PATH (`code_bridge/pentest/engine.rs`).
- **Staging.** `scripts/stage-pentest.mjs` takes `--from`, `SHVIA_PENTEST_BIN` or the release
  pinned in `pentest-engine.json` (a SHA-256 per platform), and refuses an engine that does not
  run, is below the floor or is not the version the manifest pins. `externalBin` lists it only
  in `tauri.linux.conf.json` and `tauri.macos.conf.json`, so Windows, where the profile is
  refused, never needs one. `./build-local.sh --pentest <path>` and `--no-pentest` choose or skip
  it, and `--no-anna` no longer deletes the folder that holds it. See
  [build.md](build.md#pentest-engine).
- **Names.** The product is Pentest wherever a person reads it. The native summary reports
  `pentestVersion` (it was `strixVersion`), the refusal codes are `E_PENTEST_TOO_OLD`,
  `E_PENTEST_VERSION_UNKNOWN` and `E_PENTEST_NOT_BUNDLED` (they were `E_STRIX_*`), and the history
  snapshot sent to the WEB carries `pentest_version`. The engine's own file format keeps its
  names (`strix_runs/`, `strix_version` in `run.json`), recorded in runs already on disk, and
  `code_bridge/pentest.rs` names them once. A WEB older than this change reads none of the new
  names, so deploy the WEB first.
- **Probe deadline.** 20 s on Linux (up from 5 s) and 60 s on macOS, where one Mac took 15.3 s for the
  first start of the engine and 5.3 s for the next (29/10/2026); the first start of an installed copy gets
  120 s. A one-file build unpacks itself on every start: `--fork-version` takes about 2.6 s on Linux, cold
  or warm (measured). A probe that runs out of time ends the engine's whole process group.
- **Not verified:** a signed macOS build. The hardened runtime can refuse the libraries a
  PyInstaller one-file engine unpacks; `build-local.sh` runs the engine from inside the signed
  `.app` and stops the build if it does not start (build.md explains the two remedies).

This is the third piece: the fork publishes the binaries on its Release (`pentest-binaries.yml`
with `release_tag`, fork 1.2.43), and 1.30.3 had already made the bridge prefer a bundled file.

## Private CLI configuration replacement (1.30.2)

Native CLI configuration writes no longer create or refresh adjacent `.shvia-bak` files.
The original remains until a complete private file is synced and renamed into place;
read errors and changes detected before replacement abort instead of overwriting blindly.
Unix replacements use 0600, macOS staging removes inherited ACLs before writing bytes,
and Windows creation uses a protected DACL. Existing backups are left untouched. There is
no persistent undo copy after success, and snapshot revalidation is not a concurrent-write
lock. See [the ADR-026 security update](decisoes.md#credential-file-replacement-2026-10-15).

## The report digest after the sha2 0.11 bump (1.30.1)

The SHA-256 the assessment report synchronization sends and compares (`request_sha256`) is written out as lowercase hex
byte by byte, because `sha2` 0.11 returns a type with no `LowerHex`. The string is the same 64 characters as with 0.10,
and a test pins it to the FIPS 180-2 vectors.

## The server name in the assessment consent (1.30.0)

An assessment operation may carry the DNS name its site is known by next to the literal IP that was authorized (Pentest
1.2.39, `docs/PENTEST/server-name.md` in the engine repository `samirhvbr/strix`): the connection still goes to the IP, and the name sets the TLS server
name, the certificate check and the `Host` header. Because it changes what the approver agrees to, the native
confirmation prints it on the operation's line (`nome do servidor (SNI e Host): app.example.com`) and refuses a name that is
not a canonical lowercase ASCII DNS name. The supported pair becomes Desktop **1.30.0+** and Pentest **1.2.39+ within 1.x**.

## Claude subscription connected from the desktop (1.29.0)

`claudeSubscriptionConnect({accountId?, accessToken})`, `claudeSubscriptionCode({codigo})` and
`claudeSubscriptionCancel()` (`recursos.assinatura`, Linux and macOS) let ShvIA Web's Settings → Engines connect the
person's Claude subscription without the copy and paste when a **compatible Web page calls these methods**: the shell runs `claude setup-token` on a pseudo-terminal
after a native confirmation, reads the one-year token off the client's screen and puts it on the configured server.
The token never reaches the page; the page hears phases (`claude_assinatura` events). See
[the contract and the runbook](code/ASSINATURA-NO-WORKSPACE.md) and [ADR-043](decisoes.md).

This is the implemented **native half**. The Web half, Settings → Engines calling these
methods when `recursos.assinatura` is true, is SHVIA-WEB 2.114.57 (PR #561, 2026-10-15); the 2026-10-15
review baseline (`25704dbc`) predates it. A real sign-in through the installed app remains a
separate acceptance step.

## The Codex runner where a container is the boundary (1.28.0)

`SHVIA_CODEX_SANDBOX_EXTERNO=<directory>` makes `codex-runner` start its thread with `danger-full-access`, run
every turn under the protocol's `externalSandbox` policy and aim its startup proof at that directory, which the
host guarantees is read-only: a write inside the project must succeed and a write into the directory must be
refused. Without the variable nothing changes. The Workspace's runner container sets it, because Codex's own
Linux sandbox (bubblewrap) cannot run inside a container that keeps Docker's default security profile. A plan
turn is refused there, since a plan turn is read-only by that same sandbox. See
[the Codex engine](code/MOTOR-CODEX-20260909.md#external-sandbox-1280).

## Account plan limits for the Usage tab (1.27.0)

`claudeUsage({accountId})` and `codexUsage()` (`recursos.uso`) give ShvIA Web's Usage
tab the plan limits of each Claude profile and of the Codex account, read by the
engine's own client through `claude-runner --uso` and `codex-runner --uso`, always
as percent used. A credential-only profile reads with a configuration home of its
own in the app's cache, because the client's usage cache is otherwise shared between
accounts. See [the usage contract](code/USO-DAS-CONTAS.md).

## Local assessment PDF (1.42.0)

`savePentestReport()` saves the PDF report of this window's finished local run where the person
picks in the native "Save as" dialog, without the viewer and without the server: the engine renders it
(`strix report-pdf`, Pentest 1.2.55+), the Desktop checks the file and the page learns only whether it
was saved. `pentestStatus().canSavePdf` says when to offer it. See [the PDF boundary](pentest-report-pdf.md).

## Local assessment viewer (1.26.1)

`openPentestViewer()` asks native consent before requesting the selected local
run in a separate OS browser. The server binds to loopback only, one child is
retained, and owner-window/app closure stops it. The WEB page receives no path
or viewer session capability. See [the viewer boundary](pentest-viewer.md).

## Assessment runtime compatibility (1.25.0)

The native bridge reports the installed Pentest version and refuses unsupported
runtime/platform pairs before consent. Start, resume and retest repeat the check,
and the approval names the installed version. Supported baseline: Linux/macOS,
Desktop **1.26.2+ within 1.x** for the corrected fork-build probe and Pentest **1.2.30+ within
1.x** (1.30.0 raised the Pentest floor to **1.2.39**, the first build that accepts a server name). The feature began in 1.25.0, whose probe read the upstream version and incorrectly
accepted other fork builds; 1.26.2 corrected it. Unknown, prerelease and unreviewed major
versions are refused. See
[the compatibility contract](pentest-compatibility.md).

## Private assessment report synchronization (1.22.0)

Fresh native consent explicitly covers report narrative, findings, evidence and
code. The private outbox uploads stopped reports only after metadata receipts and
retries identical request bytes until a bound report receipt arrives. Existing
metadata-only outboxes remain metadata-only. Report generation and downloads run
on WEB; uploaded does not mean generated. Pentest 1.2.27+ is required.

## Durable assessment history (1.21.0)

Unix assessments can synchronize bounded native metadata to their original HTTPS
server after explicit native consent. Private outgoing snapshots survive restart;
receipts bind scan, revision and request bytes before data is acknowledged. Pentest
1.2.26 exports stopped/crashed accounting without changing evidence. Partial and
unknown states remain visible; no raw evidence or target/model credentials upload.
See [the authorization contract](PENTEST/authorization.md).

## Cooperative assessment control (1.20.0)

The owning Unix window can read bounded live telemetry, request operator pause
and acknowledge one operator/test pause with fresh native consent. Private Unix
IPC binds the known Pentest child and launch generation; tokens, socket paths and
raw output never reach the page. Budget and other pause reasons remain unchanged.
Requires Pentest 1.2.25+. See [the control contract](PENTEST/authorization.md#cooperative-native-control-1200).

## Restart recovery (1.18.0)

The latest controlled Unix assessment can be restored from a private durable
native descriptor after restarting the app. Recovery preserves its authority,
identity, budget and uncertain effects, refuses live or ambiguous orphan
processes, and requires fresh native consent before execution. A saved PID is
never signaled. See [the recovery contract](PENTEST/authorization.md#restart-and-orphan-reconciliation-1180).
This source capability does not establish installed-app pilot acceptance.

## Directed private-read retest (1.17.0)

The native bridge selects a vulnerable baseline from a fresh verified review,
checks the owning run and current HTTPS authority, and asks for native consent
before invoking Pentest 1.2.22's deterministic private-read retest. Original
evidence and spending remain intact; paths and credentials stay native-owned.
At 1.17.0 this supported Unix within the current app session. Restart reconciliation was
added in 1.18.0 above; a complete installed-app pilot remains separate evidence. See
[the contract](PENTEST/authorization.md).

## Local assessment evidence review (1.16.0)

The owning window can review its finished assessment with Pentest 1.2.21 or later.
The native bridge verifies the configured HTTPS authority, selects the recorded
run itself, limits the helper output/time and returns an explicit metadata
projection. Essential gaps, uncertainty, stale results and history remain visible.
Review does not run target operations or upload raw artifacts. See
[the contract](PENTEST/authorization.md#offline-evidence-review).

## Controlled local assessment recovery (1.15.0)

The owning window can request manual recovery of its unique recorded run. Desktop
revalidates the live authorization and asks for native consent, then reuses the
same native-owned credentials and history. The consent lists version-2 cases and
explicit business effects. Forced stop also kills descendant processes. At 1.15.0, restart
recovery was not implemented; 1.18.0 added the reconciliation contract above. A complete
interactive pilot remains separate from those source capabilities.

## Controlled local assessments (1.14.0)

The existing native bridge now verifies a WEB assessment grant with Pentest, shows
native consent and selects a private local identity file before starting the
controlled profile. One local process is supervised, with status and interruption
controls. The configured HTTPS origin owns authorization; the page cannot supply
executables, authority URLs or credential paths. See [the implementation contract](PENTEST/authorization.md)
for the Linux/macOS profile, Windows refusal and pending integrated pilot.

## Phase 1 — historical foundation and validation

- **Shell fino Tauri 2** (`0.2.0`): janela com título/ícone **ShvIA**,
  `identifier` `cloud.blue3.shvia`. Uma casca local (`index.html` + `src/main.ts`)
  mostra um splash e **redireciona o WebView para `https://ai.shvia.org`** — daí
  a UI é o próprio Blade do ShvIA ("mesmas funções", ADR-002). **Menor privilégio:**
  nenhum comando nativo exposto à página remota; `withGlobalTauri: false`.
  **Historical boundary:** today's custom native bridge is described in
  [architecture](arquitetura.md); generic remote Tauri `invoke` stays restricted.
- **`version.md` como fonte única** (`0.2.0`): `scripts/sync-version.mjs` propaga a
  versão para `package.json`/`tauri.conf.json`/`Cargo.toml`/lock files (hook
  `prebuild`).
- **Builds verdes** (`0.2.1`): `npm run build` (tsc + vite) e `cargo check`. Precisou
  pinar `time = "=0.3.41"` (o `wry 0.55 → cookie 0.18.1` quebra com o `time` novo);
  `Cargo.lock` versionado p/ build reproduzível.
- **App roda, loga e renderiza** (`0.2.2`): a janela abre, o WebView renderiza e o
  **login por cookie de sessão Sanctum** funciona (same-origin, ADR-005) — abriu já
  logada.
- ✅ **Streaming SSE confirmado** (`0.2.3`) — **risco #1 (ADR-006) derrubado** no
  Linux/WebKitGTK: a resposta do chat **pinta token-a-token** (validado num prompt
  longo, ~30 tok/s). Era o maior risco multiplataforma.

## Fase 2 — polish nativo (em andamento)

- **Multi-janela** (`0.3.0`): menu `Arquivo → Nova janela` (`Ctrl/Cmd+N`) abre
  janelas extras (`win-*`) que **compartilham a sessão** (cookie) — conversas/
  projetos lado a lado. `Ctrl/Cmd+W` fecha; `Ctrl/Cmd+Q` sai.
- **Portal branding** (`1.5.12`, historical): cyan/navy app icon, monochrome tray and matching
  splash. **Shield superseded Portal**; [brand.md](brand.md) points to the active desktop
  sources and archived Portal assets.
- **Estado da janela persistido** + **links externos no navegador** (`0.4.0`): as
  janelas são criadas **no Rust** (`build_shvia_window`); `tauri-plugin-window-state`
  guarda tamanho/posição entre reinícios, e `on_navigation` manda origens fora de
  `SERVER_HOSTS` (`ai.shvia.org`, `ia.shvia.org`, `ia.blue3.com.br` — allowlist
  EXATA de FQDN + esquema desde o `0.9.0`, sem curinga; ver ADR-016) para o
  **navegador do SO** (login é same-origin, não quebra).
- **Tela offline v1** (`0.4.1`): **tarja vermelha "Sistema Offline"** injetada em
  cada página (`on_page_load` + `eval`, via `navigator.onLine`); some ao reconectar
  e é clicável p/ recarregar.
- **Empacotamento local** (`0.4.5`): `tauri build` gera os instaladores
  (`.deb`/`.AppImage`/`.rpm` validados). Scripts `build-local.{sh,ps1,cmd}` cobrem os
  3 SOs — ver [build.md](build.md). Release packaging remains local; tests/lint were later
  added to CI. The historical packaging validation is not acceptance of every current OS build.
- **Menu `Ajuda → Sobre o ShvIA Desktop`** (`0.5.3`): modal "Sobre" (estilo
  Help → About do VS Code) com o **build do desktop** (`version.md`) separado da
  **versão do ShvIA no servidor** — o rodapé da sidebar
  (`.account-mini__version`) dá o valor imediato e `GET /api/v1/health`
  (`version.app`) é consultado **sempre** como fonte viva (corrige se o servidor
  atualizou com a janela aberta); "—" só sem ambos (login/offline). Linha de
  ambiente (Tauri · WebView · SO) e botão **Copiar** p/ colar em chamados.
  Mesmo padrão das outras pontes: injetado por `eval` sob demanda, sem IPC à
  página remota (postura de menor privilégio — [arquitetura.md](arquitetura.md));
  visual pelos design tokens do ShvIA (`var(--token, fallback)`), Esc/backdrop
  fecham, `prefers-reduced-motion` respeitado.
- **About shows the Pentest engine (1.32.2).** Two more rows: *Motor do Pentest*, what is beside the executable (`v1.2.43 (empacotado)`,
  or why there is none: not bundled, unsupported version, no version reported, not offered on Windows), and *Pentest exigido*, the
  engine this Desktop is made to carry (the `version` of `pentest-engine.json`). The probe is slow, so the row says `verificando…`
  and a background thread fills it in. It explains the page's "Pentest not detected".
  **Renamed and completed in 1.35.10:** that second row read as a minimum and is not one, so it is now *Pentest deste app*, and a third
  row, *Pentest mínimo*, shows the minimum the server enforces (`GET /api/v1/version?pentest=1`, `engine_min`: the number
  the `/pentest` page says as "needs X or later"). Both disappear where the engine is not offered (Windows); an older server shows "—".
- **About says why the engine did not start (1.32.3).** An engine that is there and gives no version is no longer one sentence:
  the row names the cause (`encerrado pelo sistema (sinal 9)`, `não respondeu em 20 s`, `saiu com erro 255: <what it wrote>`,
  `o sistema bloqueou a execução`, `arquivo não encontrado`, `resposta ilegível`), and Copiar carries it. The page's code is
  unchanged. On macOS, `build-local.sh` now starts the engine inside the built `.app` in every build and stops if it does not
  answer ([build.md](build.md), "macOS signing").
- **About shows the Workspace's version (1.35.8).** A *Workspace* row under *ShvIA servidor*, the owner's request of
  02/11/2026: the version the server reads from the Workspace's `/health`, asked as `GET /api/v1/version?workspace=1`
  (shvia-web #649) apart from the page-load version gate, so a normal page load never waits on the Workspace. It says
  `v0.35.9`, `não configurado`, `sem resposta`, or `—` with an older server or in the local shell; Copiar carries it.
- **About shows the Codex engine (1.35.9).** A *Motor do Codex* row under *Motor do Code*, the owner's request of
  02/11/2026: the version of the `codex` CLI the Codex runner would start, then the runner's own (`v0.164.0 (runner 1.7.0)`).
  The runner is asked (`codex-runner --codex-version`, runner 1.7.0+), not the PATH, because only its `resolverCodex` knows
  which `codex` it starts. Two Node starts, so the row says `verificando…` and a background thread fills it in. It says
  `não instalado` with no runner, `codex não encontrado (runner …)`, or `? (runner 1.6.0)` for a runner older than the flag,
  which is never asked; Copiar carries it.
- **About shows Claude Code, and names the anna row (1.43.4).** A *Claude Code* row between *Motor do Code (anna)* and
  *Motor do Codex*, the owner's question of 23/11/2026: the Claude Code the Code mode runs, which is the one inside the
  claude-runner's Agent SDK (pinned by its lockfile), not the `claude` on PATH, then the runner (`v2.1.329 (runner 1.43.4)`).
  Asked as `claude-runner --claude-code-version` (runner 1.43.4+), off the UI thread like the Codex row. It says
  `Agent SDK não instalado (runner …)` when the SDK is missing and `? (runner …)` for an older runner. The anna row is now
  labeled *Motor do Code (anna)*, so it is not read as Claude Code.

## Local Code, the bridge and session capabilities

> Written in English per `~/.claude/CLAUDE.md` (02/09/2026). The sections above predate that
> rule and stay in Portuguese until they are next edited.
>
> This section closes finding **F-22**: the document stopped at **0.18.1** while the
> repository was at **1.4.3** — an entire major line missing. The same file had already been
> sanitised once, on 07/08, for the same reason, which is why `scripts/prova-frescor-da-doc.mjs`
> now fails when the gap reopens rather than trusting anyone to notice.

- **Modo Code inside the app** (`1.0.x`): the desktop hosts `anna` as a sidecar and speaks its
  NDJSON protocol, so the agent runs on the developer's machine while the UI stays the ShvIA
  Blade. At introduction it selected gateway or **"Claude Code (assinatura)"** through
  the Agent SDK; Codex is now a third local engine through `codex-runner`, with a live client
  model catalog exposed as `codexModels()`.
- **The model catalogue comes from the SDK, not from a list of ours** (`1.1.28`, `1.1.29`):
  keeping a copy meant the selector offered "Opus" = Opus 4.8 weeks after Opus 5 shipped.
  `--modelos` asks `supportedModels()` instead.
- **`gitDiff` on the bridge** (`1.2.0`) and **`readFile`** (`1.3.0`): the "Changes" tab and the
  "Files" tree have something to open. Both are read-only and confined — see the fence below.
- **Local review identity** (`1.48.0`): `gitStatus` lists individual untracked files and reports
  `truncated` for incomplete path decoding. `gitDiff` includes full index blob identifiers and
  the current HEAD in `revision` if two checks around the read agree. An unborn branch,
  failed check or concurrent checkout leaves it null. A working-tree patch still compares
  against the index, a staged patch against HEAD. The Web checks the patch and its side as
  well as the commit. Since `1.50.2`, `gitStatus` runs with `--no-optional-locks` to skip
  the background index refresh. Desktop reads up to 256 KiB of status data plus one byte
  to detect overflow, and returns at most 1,000 complete entries. A partial path, incomplete
  rename, non-UTF-8 path or omitted entry sets `truncated: true`. Git may still need to
  walk the whole directory before returning output.
- 🔒 **Authorised-folder fence** (`1.4.0`, finding F-12): `gitStatus`, `listTree`, `gitDiff`,
  `readFile` and `spawn` only reach paths the user picked through the **native dialog**. Before
  this, the bridge reached any path the process could.
  Since `1.38.8` the file `gitDiff` opens is fenced too: a relative path without `..`, read
  literally, so `../x` or `:(top)x` from an authorized subfolder no longer reach the rest of the
  repository. A project that is a subfolder of a repository lists only its own changes, and their
  diffs open (they came back empty before).
  Since `1.45.1` the fence's refusal of a `spawn` carries `codigo: pasta_nao_autorizada`, and `pickFolder(inicio)`
  opens the dialog at a folder the page names, so the page can offer «Autorizar esta pasta» on a computer where the
  project's folder (it comes from the server) was never picked (shvia-web #788). Naming a folder only positions the
  dialog: the fence still grows only when the person confirms a folder in it.
  Since `1.46.16` (F07/D22) the list and the bindings are kept truthfully. `pickFolder` answers the folder only once it
  is in the list on disk, `setBinding` answers `ok` only once the binding is, and a file that cannot be read or written
  answers `ok: false` with a `codigo` and a sentence instead of a success. A blank, malformed or unreadable list
  authorizes nothing and no longer brings back the folders the old bindings named; the legacy migration runs only on an
  installation that never had a list. Writes replace the whole file, so a crash leaves the old list or the new one.
  ADR-031, "Persistence".
- 🔒 **The runner stops being the back door** (`1.4.0`, F-13, **ADR-032**): the
  `claude-runner` policy became a testable module (`politica.mjs`), `WebFetch`/`WebSearch` left
  the read-only set, and `preToolUse` delegates to one decision function.
- 🔒 **A catastrophic line always asks** (`1.46.2`): a fork bomb under any spacing or name, and a write onto a raw disk
  (`> /dev/sda`, `cp img /dev/sdb`, `mv`, `tee`, `shred`, `blkdiscard`, `wipefs`, `mke2fs`, `newfs*`, `diskutil erase…`)
  go out as `always` cards. At `auto` five such lines ran with no card at all, and SHVIA-WEB's Approval Full, which tells
  the runner `auto`, asks the person about exactly that short list: the page never saw them.
- **Sidecar PATH** (`1.1.24`, `1.4.0`): a GUI app does not inherit the shell PATH
  (**ADR-030**); the sidecar's PATH is the union of a base, the current one and the extras, so
  `node`, `cargo` and `php` are found.
- **Version carriers proven at build time** (`1.1.22`): six carriers agree or the build fails.
- **Native packaging on Arch, and update that works there** (`1.1.16` → `1.1.19`).
- **Publishing runs as `b3sys`** (`1.3.3`): root no longer opens SSH to the servers.
- **CI on every push** (`1.4.1`, finding G-24): `cargo test`, the runner policy proof, the
  version-carrier proof and `clippy -D warnings`.
- 🔒 **`target=_blank` windows go through the same builder** (`1.4.2`, F-15): they were born
  without `on_navigation`, so an external link navigated **inside** the app — a third-party
  site in a window titled "ShvIA".
- **RustSec advisories measured** (`1.4.3`, DEP-3/F-31): `cargo deny` in CI, and the first run
  found a real vulnerability in the pinned `time`.
- 🔴 **The permission hook comes back from the dead** (`1.4.13`): `preToolUse` referenced an
  `EDIT_TOOLS` that had vanished when the policy was extracted in `1.4.7`, so it threw on every
  tool call — the ADR-032 approval boundary was off the air and nothing said so. The proof
  missed it because it declared its own copy of the set; both sets now come from `politica.mjs`,
  and `prova:runner-version` is the trigger for the half that content tests cannot cover.
- **Subscription auth normalised before every SDK door** (`1.4.14`): the `ANTHROPIC_API_KEY`
  strip sat below the `--modelos` branch, so discovery answered under an API key while turns ran
  on the subscription — measured, the catalogue came back describing "$5/$25 per Mtok".
- **Claude Code account profiles** (`1.4.16`, **ADR-033**): a CONTA selector picks between the
  company and personal subscriptions. The page sends an ID from a closed list; Rust resolves it
  and sets `CLAUDE_CONFIG_DIR` **on the child**, so two windows can hold two accounts at once.
  Discovery and spawn share one resolver, and an ID that does not resolve fails instead of
  quietly landing on the default account. See [code/CONTAS-CLAUDE.md](code/CONTAS-CLAUDE.md).
- **The runner reports the turn errors the SDK actually emits** (`1.4.39`, block B0 of the
  Run): `success` with `is_error` and the `error_*` subtypes draw the error line; the two
  caps come out as `warn`. Before, a 401 ended a turn with no line at all.
- **The Run reaches the engine** (`1.5.0`, blocks B2 and B3 of
  [code/RUN-20260910.md](code/RUN-20260910.md), ADR-034): with `--parada host` the Claude
  runner asks the host before ending a turn (`stop_request`, blocking, 60 s ceiling → stop)
  and takes the run caps from the command line (`maxTurns`, `maxBudgetUsd`); the bridge
  turns the page's `autonomy` object into those flags and declares `recursos.run`. Nothing
  on screen yet — the page (SHVIA-WEB, blocks B4 and B5) is what arms a run.
- **The page can raise a native notification** (`1.5.3`): the shim exposes
  `__shviaCode.notify({title, body})`, fire-and-forget, carrying the bridge token like
  every other message. Until then only the shell's own poll could post `notify`
  (ADR-011); a page posting to the native handler by hand was dropped for lack of the
  token — and is banned on the web side (finding F-16). The Run's gate card (SHVIA-WEB
  block B5) uses it when the window is not in front. Presence of the method is the flag.
- **Several agent sessions per window** (`1.8.0`): `recursos.sessoes`. Until 1.7.1 a window
  held ONE engine process, so switching project in Code mode had to kill the agent that was
  working. Now `spawn({..., sessao})` names a session, `send(o, sessao)` and `kill(sessao)`
  address it, and every event it emits carries `evt.sessao`: each project keeps its own
  agent, and the page files the events of the ones off screen under their project. A page
  that names no session gets the single session of before, byte for byte. At most 8
  sessions per window (`MAX_SESSOES_POR_JANELA`); closing the window ends all of them, and the
  close guard counts any of them.
- **An agent survives a reload of its window** (`1.8.2`, ADR-037): `recursos.retomada`. A
  session spawned with `retomavel: true` is let go of when a new document starts in the window
  (reload, offline bar, a link) instead of ended. Its lines are numbered (`evt.seq`) and logged
  (8 MB), and eval'd only while a page is attached. The next page calls `sessions()` (with busy
  state and the open gates) and `attach(sessao, desde)` to get what it missed and go live again.
  With no page for 15 s a waiting gate or a finished turn produces a native notice. An idle agent
  nobody came back for ends after 10 minutes. The replay log reports a gap rather than claiming
  completeness after it drops old lines. Closing the owning window still ends its local agents;
  this feature does not preserve them through an app restart.
- **PLAN turns** (`1.9.0`): `recursos.plano`. SHVIA-WEB's Approval gained "Plan": the agent reads
  and presents a plan, and writes and runs nothing. The page sends `plano: true` on each user
  message of that mode. The mode is per TURN, so switching Plan → Auto to execute keeps the same
  session and its memory of the plan. **Claude runner:** the hook denies every tool outside
  `LEITURA` before any level or card (`decidirNoPlano`), and reads still pass the fence.
  **Codex runner:** that turn starts with `sandboxPolicy: readOnly`, and the next turn gets back
  the policy `thread/start` reported (`sandboxDoTurno`), so config.toml grants survive.
  `approvalPolicy` is never touched. **anna** needs nothing: every write and command of it
  reaches the page as a gate, and the page refuses them all in Plan.

## Phase 4 — the Run in Code mode (1.5.x)

The plan is [`code/RUN-20260910.md`](code/RUN-20260910.md), the decision is
[ADR-034](decisoes.md#adr-034--the-run-is-a-posture-of-the-turn-and-the-orchestrator-is-a-gateway-profile), and the screen is
[`code/modo-code-run-mockup.html`](code/modo-code-run-mockup.html).

**What the Run is.** Code mode continuing its own turns and stopping only where a person
is needed. It is not a new mode: it is a posture of the turn. The **Autonomia** pill, next
to Aprovação, chooses between *Um turno* and *Até terminar* per project; the approval gate
for commands keeps working inside a run exactly as outside it. Nothing runs or writes
without the person seeing it — the Run changes who types "continue", not who approves.

**Current approval scope:** the selected approval level still applies, including Full where
offered and explicitly enabled. Run does not add per-action confirmation back to that level.
The Web screen drives the continuation; a detached native process is not an autonomous Run worker.

**Who decides, at every stop.** The page asks `POST /api/v1/code/orchestrate` and gets one
decision back — CONTINUE, ASK_HUMAN, DONE or STOP — signed by whoever took it. The rule
tier decides alone and costs nothing: markers first (a run that says it finished, finished),
then the caps, then announced irreversible actions (which never reach a model — policy is
code), then a question-versus-report classifier. Only where the rule stopped on a question
or a handoff, and only if the person pinned an **Orquestrador** profile on the project, is a
gateway model consulted — bounded at 20 s, audited as `origin = code-orch` like any other
inference, and any failure of it falls back to the human signed by the rule.

**What the person sees.** A run bar between turns (Pausar, Retomar, Parar), one line per
decision on the timeline saying who decided and why, a gate card with three exits when it
stops, and a summary when it ends. In the Histórico, a run is one group inside its session,
under the numbers the summary showed.

🔴 **State, honestly, on 12/09/2026.** The server and the page are **in production**
(SHVIA-WEB `2.110.254` through `2.110.258`). The NDJSON protocol that documents
`stop_request` merged in SHVIA-CODE `0.11.22` on 12/09
([#1](https://github.com/samirhvbr/shvia-code/pull/1)). The desktop side — the runner
reporting turn errors, asking the host before ending a turn, and carrying the run caps —
lands with this commit ([shvia-desktop #5](https://github.com/samirhvbr/shvia-desktop/pull/5)).
What is still **not** done is **B9**: the five real runs that measure the rule. Until B9 runs,
no default orchestrator profile exists and Q5 of the plan stays open.

**Not measured yet.** Five real runs on the three engines, rule only (block B9), counting
escalations by signal and false continues. Until that number exists there is **no default
orchestrator profile** — the pill opens on *Regra, sem modelo*.

## Phase 5 — the three gates a new user walks through (1.5.15 → 1.6.0)

Measured on 16/09/2026: someone who installs ShvIA and picks the Claude engine meets **three
gates in order**, and until this phase only the third had any answer on screen.

| gate | before | now |
|---|---|---|
| **1 · no runner** | *"run `claude-runner/install.sh`"* — a file only a cloner has | the source rides in the installer (~124 KB) and a button runs `npm ci` · **1.5.16** — and since **1.13.0** the app runs that install itself at the start, when the machine has no runner and Node 18+ (ADR-040) |
| **2 · no login** | `claude auth login` in a terminal; `/login` does not exist in the panel | URL and code field on screen, verdict from `claude auth status` · **1.5.17 → 1.6.0** |
| **3 · no account** | hand-edited JSON, or `npm run contas` from a clone | Settings detects the shell's aliases and registers the chosen ones · **1.4.28/1.4.29** |

Two defects were found **under** gate 1 while opening it, and both had been shipping silently:

- **1.5.15** — `install.sh` copies its files by a hand-written list that never gained
  `parada.mjs` (the Run's Stop hook, added in 1.5.0). Since then a fresh install refused at
  its own guard, and an existing one kept answering turns **without the Run**. Measured here:
  installed runner `1.4.20` against repository `1.5.14`. `prova:instalador` now reads the
  imports against both lists — the `cp` and `bundle.resources` — as text, because the
  installer's own guard only fires **during** an installation and CI does not install.
- **1.6.0** — the login flow has **two endings**, and 1.5.17 only handled one. The browser can
  finish it with no code pasted; an invalid code does not end the process; the exit code is
  `0` either way. The screen half is in `SHVIA-WEB`.

🔴 **Node is the cost of one choice, not a product requirement.** Measured: `claude` itself is
a self-contained Mach-O binary; the runner is a shell wrapper that `exec`s `node` with the
`.mjs` because it carries the Agent SDK. Whether the runner should speak to the native binary
instead is open, and it is the honest form of "gate 1 still needs Node".

## Phase 6 — hardening after the 23/09 review (1.6.1 → 1.6.26)

A four-front review on 23/09/2026 (bridge, Rust, runners, build/release) found defects that
were shipping silently; each fix below has a proof that fails without it. What changed for
someone who uses or builds the app:

- **Releases carry their installers** (`1.6.6`): `--publish` attaches what it sent to the
  server to the GitHub Release of the same version — the record of what went out, per OS.
- **Windows compiles again** (`1.6.8`): no Windows build was possible from 0.9.0; it is
  compile-checked now, still never run on a real Windows machine.
- **Linux can quit** (`1.6.9`): `Sair` and `Fechar janela` exist in the menu and the tray
  (the predefined items were silently dropped on GTK).
- **The Changes tab works with accents and spaces** (`1.6.10`).
- **Reloading or leaving the page ends that window's agent** (`1.6.11`, historical). Since
  `1.8.2`, sessions declared resumable survive a new document in the same window; non-resumable
  ones still end, and closing the owning window ends its local agents.
- **The Claude engine's approval boundary holds in Auto mode** (`1.6.12` → `1.6.15`):
  network egress, protected paths and destructive commands always ask — through tools and
  through the shell; `~` and symlinks cannot walk out of the read fence; destructive commands
  are recognized by what they do, not how they are spelled.
- **The Codex engine ends a turn whose app-server died** (`1.6.17`), and a malformed host line
  no longer kills either runner (`1.6.18`).
- **Slow bridge work no longer freezes the windows** (`1.6.19`): installs, the login, account
  discovery and `git status` run off the UI thread, and every external call has a deadline.
- **Publishing refuses what it cannot vouch for** (`1.6.20` → `1.6.24`): a failed read of the
  published manifest, a signature from another key, an unsigned Mac build, a stale reused
  bundle, a stale bundled engine; and building without `anna` works.
- **Installing the runner from a terminal finishes** (`1.6.25`); **restarting the login keeps
  it** (`1.6.26`).

## Phase 7 — the engines' runners follow the app (1.7.0 → 1.7.1)

The desktop's minor jumps to 1.7 at the owner's request (25/09/2026); 1.7.0 carries the links to
the web repository made independent of the folder's case (renumbered from 1.6.59).

**1.7.1 — the gate before gate 1: an installed runner the app left behind.** Gate 1 answered *no
runner*; nothing answered *an old one*. The app updates itself, and the runners live outside it.
Measured on the owner's machine on 25/09/2026, with the app at 1.6.58: `codex-runner` 1.4.34,
without `--modelos` (the Codex engine locked MODEL and EFFORT), and `claude-runner` from 21/08. The
app now ships both runners, and at every start reinstalls an installed one that is older than the
bundled one, or has the same version and different files. In 1.7.1 it updated existing installs
only; **1.13.0 also installs missing runners** when Node.js 18+ is available, unless first
installation is disabled with `SHVIA_RUNNERS_AUTO`. It does not downgrade a newer installed
version. Code in `src-tauri/src/code_bridge/atualizacao.rs`,
decision in ADR-036.

**1.44.0 — the Codex CLI follows its releases.** After the runners, at most once every 20 hours, the app runs
`codex-runner --atualizar-codex` (runner 1.8.0, `codex-runner/atualizar.mjs`): the `codex` the runner starts is updated
through the manager that installed it, read from its real path (`brew upgrade --cask codex`, `brew upgrade codex`, or
`npm install -g @openai/codex@<latest>` with the npm of that prefix). An install of any other kind is not touched; a newer
version is announced once. An update is told with both versions, a failure once per newest version with the command to run.
`SHVIA_CODEX_AUTO=0` turns it off. Code in `src-tauri/src/code_bridge/codex_em_dia.rs`, decision in ADR-051.

**1.46.9 — a check that could not be made is not "up to date".** When the npm registry gives no valid version, the
runner (1.8.1) answers `consulta_indisponivel`: nothing is installed and nothing is told. `codex-atualizacao.json` keeps
the last pass in `ultima_tentativa` (result, time, manager, and the installed, queried and obtained versions when known),
in structured fields only. A record from before 1.46.9 has only the date: it keeps the cadence and reads as no known
result. The Homebrew path, the 20-hour cadence and the once-per-version notices are unchanged.

**1.46.27 — Homebrew is up to date only when the version after it is confirmed.** After the one `brew upgrade` (cask or
formula) that exits 0, runner 1.8.2 reads `codex --version` again:
- the same valid version is `em_dia`, and a newer one is `atualizado`, as before;
- no valid version is `versao_nao_confirmada`;
- an older one is `versao_recuou`.

The last two are recorded as such and told once each, never as up to date or updated. A `brew upgrade` that fails with no
confirmed advance is still `falhou`.

**1.46.28 — an old runner's Homebrew "up to date" is inconclusive.** A codex-runner before 1.8.2 answered `em_dia` after
`brew upgrade` whether the version stayed the same, could not be read, or went back. When that runner answered the pass
(it is not replaced while `SHVIA_RUNNERS_AUTO` is off), the app records the result as `inconclusivo` and tells nothing.
The same line from runner 1.8.2 or later stays `em_dia`.

**1.46.29 — same, newer or older needs two valid readings.** When `codex --version` answered `0.171` or
`0.171.0-preview` before a `brew upgrade` that exited 0, and a full version after, runner 1.8.3 answers
`comparacao_inconclusiva`. The app records the version after and tells nothing. Until then that read as up to date or
updated. Older runners' Homebrew lines with such a first reading are read the same way. A failed `brew upgrade` with no
proven advance is still `falhou`.

**1.46.30 — an old runner's "updated" needs a full final version.** A pre-1.8.2 runner's Homebrew `atualizado` whose
final version is not full (`0.172`, `0.172.0-preview`) is recorded as `inconclusivo`, with no «Codex atualizado» and no
final version. `0.171.0` → `0.172.0` stays `atualizado`.

**1.45.0 — Claude Code mode sessions reach the person's ai-memory.** When `ai-memory install-hooks --agent claude-code` has
wired the settings file Claude Code reads for the runner (`$CLAUDE_CONFIG_DIR/settings.json`, else
`~/.claude/settings.json`), the Claude runner replays those native hook commands as SDK hooks: the event JSON on stdin,
detached, the callback returning `{}` at once (capture only). It stands in for the `SessionStart`/`SessionEnd` the SDK does
not fire. Nothing wired, nothing changes; `SHVIA_AI_MEMORY=0` turns it off. Code in `claude-runner/ai-memory.mjs`,
decision in ADR-053.

## Phase 8 — reaching the app from anywhere (1.10.0)

**1.10.0 — the quick window and `shvia://`.** `Ctrl+Shift+Espaço` (`⌘⇧Espaço`) shows a small
ShvIA chat window over any app, on the pointer's screen; the same keys, or closing it, put it
away, and it keeps its conversation. The chord is picked in the tray ("Atalho da janela rápida"),
which also says when another program holds it, or when the session is Wayland, where the way is a
system shortcut for `xdg-open shvia://rapida`. `shvia://` links open the app at the chat, with a
prompt in the composer that is never sent, or at a settings section. The list is closed, and
nothing a link does runs anything. Code in `rapida.rs` and `esquema.rs`, decision in ADR-038.
Not yet exercised in a running app: ADR-038 has the check.

## Phase 9 — correcting the agent mid-turn (1.11.0)

**1.11.0 — steering, on both engines.** What the person types while the agent works in Code mode
goes INTO the turn in flight, instead of waiting for the whole turn to end: Codex through the
app-server's `turn/steer`, Claude through `streamInput` with `priority: "next"`. The runner answers
`steer_applied` when the turn read it and `steer_deferred` when it could not, in which case the
page sends it as the next message; never as an error. The shell declares `recursos.orientar`, so a
page never sends `steer` to an older desktop, whose runner would drop it. Measured against the real Claude Agent SDK and the
real runner on 01/10/2026. The page side is SHVIA-WEB's `code-mode.js`, which now sends steering
when its bridge/engine supports it; a page or runner without that capability uses the queue.

## Phase 10 — the machine as the agent's extension (1.12.0)

**1.12.0 — device commands, behind a tray switch.** The agent can ask this machine for four
things through the page: the device's basic data, a native notification, files the person picks
(the picker's title says the agent asked, and why), and a screen capture, which a native dialog
confirms every time, quoting the agent's reason as the agent's. Everything is off until the person
turns on "Comandos de aparelho para o agente" in the tray; nothing on the page can. Code in
`aparelho.rs`, decision in ADR-039. The Linux capture was measured on GNOME 48; macOS and Windows
are compiled by CI and not yet run. A request the agent has stopped waiting for (170 s, under the server's
180 s) is refused when the person finally answers (`expirou`), so nothing is captured or read for nothing.
Since 1.46.9 the files a person picked in time are also dropped when the request runs out while they are read
or before the reply: the agent gets only `expirou`, and no name or content of the selection reaches the page
(ADR-039, functional validation pending). The agent's side (a tool on the server that asks the page and
waits) belongs to SHVIA-WEB's device/browser tools. Availability still requires a compatible
page, the server's feature configuration and the person's native tray switch; a bridge method
alone does not grant the agent access.

**1.24.0 — the assessment consent names the model and who pays.** When the web authorization approves a model, the
native dialog for starting, resuming and retesting shows it as `Modelo: provider/model` with the payer: the person,
using the credentials on this computer (marked "not verified" when the installed Pentest could not check). The app
refuses before asking if the machine has no credentials for that model, if the source is not `local`, or if the name
is not a plain `provider/model`. Without an approved model the line says the one configured locally in Pentest. The
model itself is pinned by the Pentest process, not by the app: the app passes no model and no key.

**1.23.0 — the agent's own browser on this machine.** A second tray switch, "Navegador do agente nesta máquina",
lets the agent open a window of its own (with its own profile, where the person signs in by hand), read it, and click
or type in it. The person allows each **site** once and each **click and typed text** every time, in a native dialog
that quotes the agent's reason as the agent's; a password or token field is never typed into. The window cannot call
back into the app. Code in `navegador.rs` and `navegador.js`, decision in ADR-042, measured on Linux by
`scripts/medir-navegador-local.sh` (39 of 39); macOS and Windows are not run.

**1.46.0 — taking the agent's browser over and handing it back.** The «Navegador do agente» menu (Assumir o controle,
Ctrl/⌘+Shift+A; Devolver ao agente, Ctrl/⌘+Shift+D), a tray item while the window exists, and SHVIA-WEB's notice above
the composer pause the agent: while the person holds the window every browser command is refused before any dialog or
read, and a «Clicar» given to a dialog that was on screen at the takeover or at a Stop does nothing. Handing back keeps the
site grants and takes the numbers of the last reading. The window belongs to the conversation that opened it; another
conversation's agent, an older takeover and another conversation's «Devolver» are refused. The pages learn only who holds
the window, never where it is. Decision in ADR-054, measured on Linux by the same script (scenario `assumir`, 67 of 67);
macOS, Windows and the tray are not run.

## Phase 11 — the network from this machine (1.31.0)

**1.31.0 — IPv4 Search.** The shell can scan one private IPv4 range (up to a /16) for the ports the person names
(`2000,8000-8080`) and report which addresses answered and what each port did: a TCP connect scan that sends no data, in two
passes so an empty range is cheap, behind a native confirmation, with the limits enforced here and not in the page. The shell
declares `recursos.varreduraIPv4`; the page is SHVIA-WEB's `/network/ipv4-search`. See
[`code/IPV4-SEARCH.md`](code/IPV4-SEARCH.md) and [ADR-044](decisoes.md). Proved on a scripted network and on loopback sockets;
**not** measured on a real network with dropping hosts, nor built on macOS/Windows by this change.

## Limitações conhecidas

- ⚠️ **Microphone and image paste on Linux** (**ADR-008**, re-measured in `1.6.45`): ADR-008
  (0.4.4) found both not working on WebKitGTK. Image paste got a bridge in `0.4.8`, and on
  WebKitGTK 2.52 (Debian 13's) the engine exposes everything both need, including the bridge's synthetic
  paste (`scripts/sonda-webkitgtk.py`). Whether the microphone captures and a real Ctrl+V pastes
  is **unverified** until the owner's two-minute check:
  [`roteiro-microfone-e-colar.md`](roteiro-microfone-e-colar.md). macOS and Windows
  (WKWebView/WebView2) tend to work.

## Notas técnicas

- **CSP × página remota:** o `security.csp` do `tauri.conf.json` governa **só a casca
  local**; na página remota vale o **CSP do servidor ShvIA**.
- **Render em VM/sem GPU:** rodar com `WEBKIT_DISABLE_DMABUF_RENDERER=1` (ADR-006 /
  [build.md](build.md)).
