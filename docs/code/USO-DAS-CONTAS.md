# Account usage — the plan limits behind the Usage tab

> Since 1.27.0. The page side is ShvIA Web's Usage tab in the Code panel (`docs/FRONTEND/ABA-USO.md`
> there). This document is the desktop half: how an account's plan limits are read, and why that way.
>
> **Scope reviewed on 2026-10-15:** these are the official clients and local account profiles
> of the computer running Desktop. The read does not query a remote Workspace engine's
> subscription token or prove which account a remote session uses. The Web's ShvIA daily API
> meter is another source. No live account read was performed by this documentation review.

## What the page can ask

Capability by presence: `recursos.uso` in the bridge, and the two methods.

```text
claudeUsage({accountId?}) → {type:'uso', plano, janelas, semJanelas?} | {erro, codigo}
codexUsage()              → {type:'uso', plano, janelas}              | {erro, codigo}

janelas: [{ chave, nome, minutos, usado, renova }]
  chave   'cinco_horas' | 'semanal' | 'semanal_modelo' | 'credito_extra' | 'janela'
  nome    the server's own label for a per-model window ("Fable"), else null
  minutos a 'janela' of unusual length, else null
  usado   PERCENT USED, 0–100, or null when the server had no number
  renova  ISO 8601, or null
codigo: 'uso_indisponivel' | 'runner_sem_uso' | 'uso_falhou' | the engine-absent codes
```

The number is always **percent used**. Both sources already say "used" (`utilization`,
`usedPercent`), so nothing is inverted anywhere; a page that shows "left" would be choosing to.

## Where the numbers come from

**Claude.** `claude-runner --uso` opens a prompt-less query and calls the Agent SDK's `/usage`
reader with `skipBehaviors` — a control request, no turn and no tokens — under the account's profile
variables, exactly as `claudeModels` and `spawn` do. The Claude Code client reads the limits with the
credential it keeps; the desktop never handles a token. `claude-runner/uso.mjs` normalises
`five_hour`, `seven_day`, `model_scoped[]` and, when on, `extra_usage`; the answer's code-named
buckets and its `limits[]` array are undocumented and never reach the page.

The SDK names the reader `usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET` (0.3.287) and
says the name will change. The runner finds it by presence (`getUsage`, `usage`, then any `usage_*`
method); without one it answers `uso_indisponivel` and the page says so.

**Codex.** `codex-runner --uso` asks the app-server `account/rateLimits/read` (no params: the vendored
schema predates them). `codex-runner/uso.mjs` names each window by its **length**, never by its
slot — measured on a `prolite` plan, `primary` was the weekly window and `secondary` was null.

## The usage home of a credential-only profile

🔴 The Claude Code client caches the limits in its configuration home (`cachedUsageUtilization` in
`.claude.json`). A profile on `CLAUDE_SECURESTORAGE_CONFIG_DIR` moves only the credential key, so
every such profile shares that home. Measured on 13/10/2026 with `claude-me` and `claude-b3`: read
one after the other, the second answered with the **first one's numbers**, to the microsecond, while
its own plan (`team` against `max`) came out right.

So the read of such a profile also gets `CLAUDE_CONFIG_DIR`, pointing at a home of its own in the
app's cache — `<app cache>/uso-claude/<account id>` (`contas_claude::casa_para_uso`). Never the
profile's directory: a first trial pointed it there and the client wrote a full configuration home
(`.claude.json`, `projects/`, `sessions/`) into the person's profile folder. With the home in the
app's cache, the two accounts read their own numbers and the profile folders are untouched. A
`CLAUDE_CONFIG_DIR` profile already has its own home, and the default account has no other; neither
gets one.

Known limit: the default account still shares `~/.claude` with every credential-only profile the
person runs by hand, so its cached answer can be another account's. The Web's Usage tab hides
the default card beside named profiles unless that default is the account in use. That avoids
the duplicate card; it does not repair the default client's shared cache or verify its identity.
Details and the 14/10/2026 measurement belong to
[the Web Usage tab contract](https://github.com/samirhvbr/shvia-web/blob/master/docs/FRONTEND/ABA-USO.md).

## Interrupted turns

As of 1.49.0 an optional `interruption` on a local runner's error or warning has
`engine`, `kind`, `window` and `resets_at` (UTC, ISO 8601). Since 1.50.3
a failed turn needs explicit evidence of a plan limit.

- Claude requires a rejected five-hour or supported weekly window. Paid
  overage, credit requirements, a shared spending limit and a bare
  `rate_limit` error cannot establish a plan limit. `server_error` and
  `overloaded` signal `unavailable`. The runner finishes at the error result
  so the SDK cannot report the same failure twice.
- Codex uses `usageLimitExceeded` for several failures. The active turn also
  needs an `account/rateLimits/updated` notification with the `codex` limit ID,
  `rateLimitReachedType: "rate_limit_reached"` and no individual limit.
  A retry, account change or new turn clears that evidence. The error may
  arrive in the completion alone. Both window fields remain null.
  `serverOverloaded` signals `unavailable`.
- A Claude SDK `api_retry` or Codex `willRetry` is a `provider_retry` warning
  while the turn is still live. With insufficient evidence the page gets
  the original error. Classification requires no extra provider calls or
  matching of translated messages.

In 1.50.1 the Claude runner handles `error_max_budget_usd` by sending
`usage`, a plain `warn`, then `turn_done`.
The Web can close the Run at the configured cost and leave the queue available.
Even if a prior SDK event mentioned a rejected plan window, the terminal
spending-cap warning carries no interruption metadata.

The effective Claude profile comes from the spawn acknowledgement. Codex gives
no verified account ID. A meter cannot fill a missing account or prove a remote
Workspace reset. Neither runner offers a checkpoint that can resume the same
step exactly once. Sending a new message remains a separate action.

## One new turn after a plan reset

Desktop 1.51.0 adds optional `quotaNewTurn` and `quotaContinuation` capabilities.
The Web pilot requests the former on a named, resumable local session with a
selected catalog model. This enables eligibility checks only. A compatible
Web pilot can collect explicit consent for one execution before it starts
or when its plan pause appears. A successful wait sends one new
message in the same conversation asking the agent to review current progress,
respect approvals and avoid repeating completed work. The original message,
attachments and tool calls are never replayed.

### Approval agreement since Desktop 1.53.0

The Web client must check `recursos.quotaApproval` and request both
`quotaNewTurn: true` and `quotaApproval: true` at spawn. Without this
agreement the session continues to support manual input only. Desktop #334
supplies the underlying bridge. This PR does not deliver the Web controls.

Every offer and wait event carries `selectedApproval`, the choice at the time
of the offer, and `approval`, the effective runner policy. Display both before
consent. Compare the current page selection with the offer at display
time and again when accepting. Send the **current** selection and the
policy the person approved on arm, restore and each check. Copying back
an old selection can conceal a change.

- For Claude, both values must be the same `manual`, `edit` or `auto`.
  Since 1.53.1, a change revokes earlier consent immediately. Sending the
  same choice again on reload preserves it. An open session can make a
  new offer at a different level only after the runner confirms it.
  This requires Desktop #338 and a Web client that checks
  `recursos.claudeApproval` and waits for the matching `send` reply.
  Never substitute the launch setting for a missing confirmation.
- For Codex, `selectedApproval` applies to the page's cards. The effective
  `approval` is `sandbox`. Codex can write in the project without a card.
  The runner requires the human reviewer, on-request approval and the
  standard workspace-write sandbox without extra roots or network access.
  Custom policies, an unconfirmed reviewer or changed settings prevent
  automatic continuation.

Desktop compares the runner's policy at offer and readiness. A missing
or changed value on an authorization request revokes the attempt, even
during verification. Listing and cancellation require no approval fields.
A client that cannot show or confirm these values must keep continuation
manual. The current Web rehearsal does not implement this contract.

### Eligibility

- Claude requires a rejected plan bucket and a failed assistant result with
  a typed rate limit. A first-party personal Pro or Max account must expose
  its identity, organization, subscription and matching usage window.
  Since 1.52.4, Desktop maps `Claude Max` and `Claude Pro` from
  `accountInfo()` to `max` and `pro` for identity and usage checks.
  Those exact IDs also remain valid account labels. The usage report must
  supply the matching ID. A credential-only profile gets its separate usage home. A default profile
  sharing its usage cache with a registered credential-only profile is
  ineligible. Restoring uses the original session ID and requires matching
  local session metadata in the project directory. The SDK receives no
  continuation input until its account check passes.
- Codex requires a [confirmed plan limit](#interrupted-turns) for the
  failed turn in a persistent first-party thread. The app-server must confirm the selected model,
  project, sandbox and approval policy, a personal ChatGPT account and a
  closed five-hour or seven-day plan window. Codex identifies the principal
  with the email and plan returned by `account/read`. Shared plans cannot
  establish a unique organization through that API. The Web sees the
  generic label `codex`. After a restart, `thread/resume` must return the same
  thread and the same last failed turn before `turn/start` can run.
- No automatic continuation is offered for a plan-only
  turn, an authentication or balance failure, a budget stop, a retry by
  the provider, another engine or a remote Workspace. A normal Claude host
  stop callback remains enabled. Missing usage data, an ambiguous identity,
  paid overage and an unresolved approval prevent automatic spending.

### Run limits

Desktop 1.52.0 exposes `quotaRun`. A client must verify that capability before
offering this choice for a Run. Consent uses the same arm request with a
`run` object containing `iteration`, `maxIterations`, `costUsd` and `maxCostUsd`.
The iteration is a positive integer below its cap of at most 100. Cost is
nonnegative and below its cap of at most US$10. A session launched with
caps must keep both original values. An existing session may acquire Run
limits when armed. A second arm cannot change any of the four fields.

The wait journal, pending list and wait, started and refused events preserve
these values. The runner must acknowledge the same limits before the Desktop
can consume the wait. Claude receives the session cost plus only the Run's
remaining allowance as its SDK budget. Its next stop advances the saved
iteration. The Web orchestrator tracks both engines' iterations and costs.
The Codex app-server has no independent dollar cap for a single turn.
A resumed Run counts the new turn once, on `quota_started`. An ordinary
session keeps the original protocol without a `run` field.

### Wait lifecycle

1. A typed plan error can be followed by `quota_offer`. The page receives a
   random attempt ID, the local session name, project ID, engine, account
   label, model, both approval fields, window, reset and deadline. The deadline stays fixed at
   12 hours from the offer. A missing Git HEAD keeps the pause manual.
2. Only an explicit
   `quotaCheck({action: "arm", session, attempt, approval, selectedApproval})`
   can start the wait. The Desktop requires an OS sleep inhibitor from logind on
   Linux, caffeinate on macOS or the execution state API on Windows. It
   releases the inhibitor on cancellation, expiry or claim. An app that
   is closed cannot keep the computer awake or start work.
3. A private record under the application's data directory stores the
   session handle, account and history fingerprints, Git HEAD and the
   minimum launch settings. It omits prompts, titles and credentials.
   A verified page can list its waits through `quotaCheck({action: "pending"})`.
   An active record cannot authorize recovery. On an orderly app exit,
   Desktop marks only live, armed waits for the next launch and saves an
   index of opaque account partitions and attempt IDs in its private cache.
   Since 1.53.1, the cache index and two separate files in app data and OS
   temporary storage must contain the same random value from that exit.
   The temporary file contains only that value. Startup tries to consume
   each file independently before opening windows. If the cache and data
   share an inaccessible volume, the temporary file can still be consumed.
   Clearing temporary files or losing any of the three requires manual
   continuation. If all three locations preserve their old contents and
   cannot be modified during an entire run, no durable record of that
   run can be made. Keep automatic continuation disabled on such storage.
   The first verified
   window of the same account and origin binds its handoff. Desktop consumes
   the record before admitting the wait. A crash, a missing index, an older
   record or a failed handoff leaves continuation manual. Updating the app
   is not guaranteed to run the orderly exit path.
   A `resumeQuota` request with `action: "restore"` and both approval fields
   reopens the runner with the original settings and sends no user input.

   Since 1.52.3, signing out, switching accounts or destroying a window
   revokes all its pending offers and waits, including checks in progress
   and waits restored without a running agent. Desktop releases the sleep
   inhibitor and tries to remove the record. Since 1.53.0, even a
   read-only active file cannot authorize a new process. The owner lock is released
   before cleanup. A new grant requires the same document after cleanup.
   Reloading a page or hiding a window in the tray keeps the wait. Closing
   a different window has no effect.
4. At the reset time,
   `resumeQuota({session, attempt, approval, selectedApproval})` asks the runner
   to recheck identity, session and plan. If the original window is still
   closed, the Desktop schedules another check with at least one minute of
   backoff. Available capacity and a new future reset for the same window
   confirm renewal immediately. Since 1.52.1, the runner can also confirm an
   idle window on two consecutive matching readings after the known reset
   time. It accepts zero use with no next reset. If the original window is
   missing, both reports must instead include another open window with a
   future reset. An unavailable report or an expired sibling alone never
   authorizes a turn. Each retry emits `quota_wait` and keeps the original
   12-hour deadline. Since 1.53.1, Claude's `rate_limits: null` postpones
   an existing wait even when `rate_limits_available` is true. It does
   not create an offer. Recheck after at least a minute. An idle window
   needs two fresh observations after connectivity returns.

   Since 1.53.2, Claude reads usage with a suspended input stream and
   session persistence disabled, including for a separate usage profile.
   The runner checks the saved session before and after the read. Resuming
   a query can change its journal, so the runner resumes only after
   confirming renewal. It verifies the account again on that query before
   allowing the host to commit the new turn.

   As of 1.52.2, the two checks must belong to the same attempt, account
   and session, show the same set of windows, and agree on whether the
   original window is missing or has zero use without a date. Usage in
   another window may rise while it stays below 100%. Compare each window's
   actual reset timestamps with up to 60 seconds of drift in either
   direction, even across minute boundaries. A timestamp appearing or
   disappearing starts a new pair, as does a larger shift. An unavailable
   reading or runner restart discards the first observation.
   A closed sibling window, a changed account or a changed session ends the
   wait. `cancelQuota({session, attempt})`
   or Stop can withdraw consent while the check runs. If a page reload
   loses the reply, repeating the same cancellation returns `cancelled: true`
   for the same owner, window, session and attempt until the deadline.
   The receipt lives in memory and only exists for a completed cancellation.
   A committed turn or a failed journal deletion cannot confirm cancellation.
5. The Desktop rechecks the bound owner, authorized canonical folder,
   Git HEAD, process generation and absence of open gates or competing
   work. The folder check covers registered sessions in this Desktop
   instance across accounts, windows and engines. A busy session, a
   pending decision or another automatic turn awaiting acknowledgment
   blocks the same canonical folder. An unknown busy folder also blocks
   automatic work. External editors and independent apps are outside this
   check. Desktop consumes the wait and reserves the folder before writing
   the continuation message.
   A lost acknowledgment cannot cause a duplicate. The Web sees
   `quota_started` after the runner accepts the message or `quota_refused`
   on a failed check. A later provider error is a separate turn result.

The authorization covers one new turn. Individual operations remain subject
to the engine's existing approval rules. The checks cannot guarantee how a
model interprets the new instruction or when a provider will renew a plan.

## Tests

- `claude-runner/quota.test.mjs` runs the local runners against a synthetic
  SDK and app-server. It covers live and restarted sessions, account changes,
  stale history, cancellations, duplicate confirmations and the bridge payload.
  Both engines exercise missing and zero-usage windows, matching readings,
  absent or expired siblings, changes between probes and explicit renewal.
  They cross a minute boundary with rising usage and check the inclusive
  60-second threshold in both directions.
  Tests also check Run counters and the Claude SDK budget.
- `code_bridge::quota::tests` exercises a disposable local journal with a
  simulated inhibitor. It checks owner binding, claims, cancellation,
  malformed records, caps, one-use restart handoffs and the fixed deadline.
  Unix tests deny directory and file writes during account and window
  teardown. Session tests also exercise concurrent processes and paths
  that resolve to the same directory. OS inhibitors and
  real provider renewals still require installed-client validation.
- `claude-runner/uso.test.mjs`, `codex-runner/uso.test.mjs` — the normalisers, on the real answers of
  13/10/2026 (`npm run prova:politica`).
- `contas_claude::tests::a_leitura_de_uso_so_isola_o_perfil_que_divide_a_casa` and
  `motores::tests_motor::a_resposta_de_uso_tem_uma_forma_so` (`cargo test`).
- `scripts/prova-instalador-copia-os-imports.mjs` now also reads `import("./x.mjs")`: the runner loads
  `uso.mjs` dynamically, and the static-only reading would have let it out of both installers.
