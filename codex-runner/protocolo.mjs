// protocolo.mjs — the translation between Codex's app-server and the SHVIA NDJSON.
//
// This module is PURE on purpose, exactly like `politica.mjs` is for the Claude
// runner: `codex-runner.mjs` runs on import (it spawns a child and owns stdio), so
// anything that lives there cannot be tested. Every decision that can be made from
// data alone lives here, and `protocolo.test.mjs` exercises it.
//
// ## What each side is
//
// - Codex speaks **newline-delimited JSON-RPC** over the stdio of
//   `codex app-server --stdio`. Measured on 09/09/2026: no `Content-Length`
//   framing, one JSON object per line, notifications arrive as `{method, params}`
//   with no `id`, and server-to-client REQUESTS arrive with an `id` that must be
//   answered.
// - SHVIA speaks the NDJSON of `anna` (SHVIA-CODE/docs/embedding.md), which the
//   Claude runner already emits. The bridge and the Code-mode cards consume that
//   and nothing else, so this runner is drop-in for the same reason the Claude one
//   was: only the producer changes.
//
// ## 🔴 The inversion that decides this whole design
//
// The Claude runner DECIDES what to gate — the SDK does not ask, so `politica.mjs`
// answers "allow or card?" for every tool call. **Codex is the other way around:
// its app-server asks us**, with `item/commandExecution/requestApproval` and
// `item/fileChange/requestApproval`, and blocks until the answer comes back.
//
// So here the runner FORWARDS instead of deciding, and the SHVIA card stays the
// single source of permission truth. What we still own is the *policy we ask
// Codex to run under* — `politicaDoNivel` below — because a permissive policy
// would mean Codex never asks, and a card that is never shown is the same as no
// card at all.

/**
 * The ONE policy this engine runs under. There is no level picker for Codex, and
 * that is the honest shape rather than a reduced one.
 *
 * 🔴 Measured on 09/09/2026, three configurations, one answer: **Codex has no
 * "ask about everything" mode.** With `untrusted` + `read-only`, `echo hello` RAN
 * with no card. With `askForApproval.granular` (every flag true, behind the
 * `experimentalApi` capability), it ran with no card again. Codex's own execpolicy
 * decides what is trivially safe, and an integrator cannot turn that off.
 *
 * So Manual/Edit/Auto would be three labels over one behaviour — the approval pill
 * lying three different ways. What Codex DOES guarantee, and what measurement M
 * proved live, is the BOUNDARY: asked to write outside the workspace root, it
 * emitted `execCommandApproval` with the reason *"I need to write to the requested
 * file path outside the current sandbox root"*, and the rejection held — the file
 * was never created.
 *
 * That is the whole promise, and the doc states it with what it does not cover:
 * **inside the project, writes do not ask.**
 *
 * `on-request` + `workspace-write` is what M measured. `granular` is deliberately
 * NOT used: it needs `experimentalApi` on top of an already experimental
 * app-server, and it bought nothing — paying two experimental dependencies for a
 * guarantee neither delivers is the worst trade available.
 */
export const POLITICA = Object.freeze({
  askForApproval: "on-request",
  sandboxMode: "workspace-write",
});

/**
 * `never` must never reach the wire. Kept as a function so the ruler has something
 * to bite: if someone later reintroduces a level picker, this is the invariant that
 * has to survive it.
 *
 * `danger-full-access` is refused too, EXCEPT in the external mode below: there the host has
 * declared that something else confines the process, and the startup ruler measures it.
 */
export function politicaValida(p, { externo = false } = {}) {
  return !!p && p.askForApproval !== "never" && (externo || p.sandboxMode !== "danger-full-access");
}

/**
 * 🔴 EXTERNAL SANDBOX (1.28.0) — for a host whose own container is the boundary.
 *
 * The runner's promise above rests on Codex's sandbox stopping a write outside the project. On
 * Linux that sandbox is bubblewrap (`landlock` alone is refused by the app-server: *"filesystem-
 * restricted execution requires bubblewrap to isolate app-server sockets"*), and bubblewrap needs
 * to create user and mount namespaces. Measured on 14/10/2026 in the Workspace's runner container
 * (Docker 29, `no-new-privileges`):
 *
 *   default seccomp                       bwrap: No permissions to create a new namespace
 *   seccomp=unconfined                    bwrap: Failed to make / slave: Permission denied
 *   seccomp=unconfined + apparmor=unconfined   works
 *
 * The only configuration where Codex's sandbox runs is the one that takes the CONTAINER's own
 * sandbox away, and the container is what keeps an agent's code off the host. So there the container
 * is the boundary and Codex is told so: `SHVIA_CODEX_SANDBOX_EXTERNO=<dir>` names a directory the
 * host guarantees is read-only (the Workspace passes its read-only engines mount). The runner then
 *
 *   - starts the thread with `danger-full-access` and runs every turn under the protocol's
 *     `externalSandbox` policy ("the process is already in an external sandbox"), network restricted;
 *   - REPLACES the startup proof by the same measurement aimed at the host's guarantee: a write
 *     inside the project must succeed, and a write into `<dir>` must be refused. A host that lied
 *     (the directory is writable) stops the engine before the first turn, exactly like a sandbox
 *     that did not hold;
 *   - refuses PLAN turns: a plan turn is read-only by Codex's own sandbox, which this mode does not
 *     run. Saying so is better than a plan turn that writes.
 *
 * Without the variable nothing changes: the default is Codex's own sandbox.
 */
export const POLITICA_EXTERNA = Object.freeze({
  askForApproval: "on-request",
  sandboxMode: "danger-full-access",
});

/** The policy every turn runs under in the external mode. */
export const SANDBOX_EXTERNO_DO_TURNO = Object.freeze({ type: "externalSandbox", networkAccess: "restricted" });

/**
 * Reads `SHVIA_CODEX_SANDBOX_EXTERNO`.
 *  - unset or empty → `null`: the mode is off.
 *  - an absolute path → `{ fora }`.
 *  - anything else → `{ erro }`: a typo must stop the engine, not silently run without the mode (the
 *    sandbox would then be Codex's own, which fails in the very hosts that set this variable) or,
 *    worse, with the proof aimed at a relative path.
 */
export function lerSandboxExterno(env = process.env) {
  const bruto = env?.SHVIA_CODEX_SANDBOX_EXTERNO;
  if (bruto === undefined || bruto === "") return null;
  if (typeof bruto !== "string" || !bruto.startsWith("/") || bruto.includes("\0") || bruto.includes("..")) {
    return { erro: "SHVIA_CODEX_SANDBOX_EXTERNO precisa ser um caminho absoluto, sem `..`, de uma pasta que o host garante só de leitura." };
  }
  return { fora: bruto.replace(/\/+$/, "") || "/" };
}

/** Why a plan turn does not run in the external mode. */
export const MOTIVO_SEM_PLANO_EXTERNO =
  "o modo Plano é somente leitura pelo sandbox do próprio Codex, e neste ambiente o sandbox é o contêiner: "
  + "o turno não foi executado. Use outro nível de aprovação.";

/** The SHVIA decisions, as the host sends them on stdin. */
const APROVA = new Set(["approve", "always"]);

/**
 * Translate a SHVIA card decision into the value the app-server expects.
 *
 * The vocabularies differ per request, which is why this takes the method: v1
 * `execCommandApproval` answers `ReviewDecision`
 * (`approved` · `approved_for_session` · `denied` · `timed_out` · `abort`), while
 * the v2 `item/*` requests answer `accept` · `acceptForSession` · `decline` ·
 * `cancel`. Sending the wrong vocabulary is rejected by the server, and a
 * rejected answer leaves the turn hanging — the failure looks like a hang, not
 * like an error, so it is worth a table instead of a guess.
 */
export function decisaoParaResposta(method, decision) {
  const aprovou = APROVA.has(decision);
  const paraSempre = decision === "always";

  if (method === "execCommandApproval" || method === "applyPatchApproval") {
    if (!aprovou) return { decision: "denied" };
    return { decision: paraSempre ? "approved_for_session" : "approved" };
  }
  // v2: item/commandExecution/requestApproval · item/fileChange/requestApproval
  if (!aprovou) return { decision: "decline" };
  return { decision: paraSempre ? "acceptForSession" : "accept" };
}

/** Methods that BLOCK the turn until we answer. */
export const PEDIDOS_QUE_BLOQUEIAM = new Set([
  "execCommandApproval",
  "applyPatchApproval",
  "item/commandExecution/requestApproval",
  "item/fileChange/requestApproval",
]);

/**
 * The files of a `fileChange` item (`changes`), as Codex wrote them. A move names both ends: the
 * destination may be outside the project.
 */
export function filesOfChange(changes) {
  if (!Array.isArray(changes)) return [];
  return changes.filter((c) => typeof c?.path === "string" && c.path)
    .map((c) => (typeof c.kind?.move_path === "string" && c.kind.move_path ? `${c.path} → ${c.kind.move_path}` : c.path));
}

/** The runner does not know the page's language, so the sentence comes in both. */
const FILES_NOT_NAMED = "O Codex não informou os arquivos. / Codex did not name the files.";

/**
 * Turn a blocking server request into the `gate_request` the Code-mode card
 * renders. `id` is the JSON-RPC id AS TEXT (1.50.10): the app records an open card only under a text
 * id, and Codex numbers its requests from 0, so its cards were never among the open ones. The host
 * echoes the text back in `{"id","decision"}`, and the runner answers Codex with the original id.
 *
 * `policy` is always `always` (1.50.10). Codex asks only to leave its sandbox, so what is approved
 * runs with the person's own permissions. With `confirm`, the page's Auto level, "Always allow" and
 * "trust this project" answered that on their own.
 *
 * The preview shapes (`command` | `diff`) are the ones the card already knows how
 * to draw, so no client change is needed to show a Codex gate.
 *
 * `tool_call_id` is the item the request is about: the id of the `tool_call` before it and of the
 * `tool_result` after it. Those never carry the request's own number, so without this field a client
 * cannot tell which card a result belongs to. It is absent when the server does not name the item.
 *
 * `files` is what the item said it changes (`filesOfChange`): the v2 request names only the item.
 */
export function pedidoParaGate(msg, files = []) {
  const { id, method, params } = msg || {};
  if (!PEDIDOS_QUE_BLOQUEIAM.has(method)) return null;
  const p = params || {};
  const why = String(p.reason ?? "");
  const item = typeof p.itemId === "string" && p.itemId ? { tool_call_id: p.itemId } : {};
  const card = { type: "gate_request", id: String(id), ...item, policy: "always" };

  if (method === "execCommandApproval" || method === "item/commandExecution/requestApproval") {
    const cmd = Array.isArray(p.command) ? p.command.join(" ") : String(p.command ?? "");
    return { ...card, scope: "Bash", preview: { kind: "command", command: cmd, why } };
  }
  // File change. The v1 `applyPatchApproval` carries the patch itself; the v2
  // request does NOT (its params are threadId/turnId/itemId/grantRoot/reason) —
  // the change arrived earlier, in the `fileChange` item. Inventing a
  // diff here would be worse than saying which file: a card that shows a patch
  // the agent did not propose is a lie with a diff attached.
  const path = String(p.grantRoot ?? p.path ?? "");
  const diff = typeof p.patch === "string" ? p.patch : "";
  if (diff) return { ...card, scope: "Edit", preview: { kind: "diff", path, diff } };
  const named = files.length ? files
    : filesOfChange(Object.entries(p.fileChanges ?? {}).map(([file, kind]) => ({ path: file, kind })));
  // The files go in `why`, not in `command`: the page reads `command` as a command line, and a file
  // name must not be taken for one.
  return {
    ...card,
    scope: "Edit",
    preview: {
      kind: "command",
      command: `apply file changes${path ? " in " + path : ""}`,
      why: [named.join(", ") || FILES_NOT_NAMED, why].filter(Boolean).join(" · "),
    },
  };
}

/**
 * Translate one app-server NOTIFICATION into a SHVIA NDJSON event, or `null` when
 * it carries nothing the Code mode shows.
 *
 * Returning `null` for the unknown is deliberate. The app-server publishes 68
 * notification methods and most are about surfaces SHVIA does not have (realtime
 * audio, marketplace, Windows sandbox setup). Forwarding them as text would fill
 * the timeline with noise; failing on them would make every Codex release a
 * breaking change here.
 */
export function traduzirNotificacao(msg, rateLimits) {
  const { method, params } = msg || {};
  const p = params || {};

  switch (method) {
    case "item/agentMessage/delta":
      return { type: "text", delta: String(p.delta ?? "") };

    // Reasoning is shown as text so the user sees the engine working. The Code
    // timeline has no separate "thinking" channel, and silence during a long
    // reasoning block reads as a freeze.
    case "item/reasoning/textDelta":
    case "item/reasoning/summaryTextDelta":
      return { type: "text", delta: String(p.delta ?? "") };

    // The agent's plan (its task list), sent whole each time it changes. ShvIA's Code mode shows it
    // in the Tasks tab (SHVIA-WEB docs/FRONTEND/ABA-TAREFAS.md), which reads `plan_update` with the
    // app-server's own shape: `plan[{step, status: pending|inProgress|completed}]`. Until 1.10.2
    // this notification fell to `default` and never left the runner.
    case "turn/plan/updated":
      return {
        type: "plan_update",
        plan: (Array.isArray(p.plan) ? p.plan : []).slice(0, 50).map((s) => ({
          step: String(s?.step ?? ""),
          status: String(s?.status ?? "pending"),
        })),
        explanation: p.explanation ?? null,
      };

    case "item/started": {
      const item = p.item || {};
      if (item.type !== "commandExecution" && item.type !== "fileChange") return null;
      return {
        type: "tool_call",
        id: String(item.id ?? ""),
        name: item.type === "commandExecution" ? "Bash" : "Edit",
        arguments: item,
      };
    }

    case "item/completed": {
      const item = p.item || {};
      if (item.type === "error") {
        return { type: "warn", message: String(item.message ?? "") };
      }
      if (item.type === "commandExecution" || item.type === "fileChange") {
        const outcome = {};
        // -1 is Codex's own mark for a command that never started, not a code.
        if (item.type === "commandExecution" && Number.isSafeInteger(item.exitCode) && item.exitCode !== -1) {
          outcome.exit_code = item.exitCode;
          outcome.is_error = item.exitCode !== 0;
        } else if (["completed", "failed", "declined"].includes(item.status)) {
          outcome.is_error = item.status !== "completed";
        }
        const content = String(item.aggregatedOutput ?? item.output ?? "");
        return {
          type: "tool_result",
          ...outcome,
          id: String(item.id ?? ""),
          name: item.type === "commandExecution" ? "Bash" : "Edit",
          bytes: Buffer.byteLength(content, "utf8"),
          content,
        };
      }
      // `agentMessage` also arrives completed, after its deltas. Emitting it
      // would print the whole answer a second time, under the streamed one.
      return null;
    }

    // 🔴 Usage does NOT come with `turn/completed`. Its params are `{threadId,
    // turn}` and nothing else — reading `params.usage` there reported `tokens: 0`
    // on every turn, which the first live smoke printed and no unit test could
    // have: the shape was wrong, not the arithmetic.
    //
    // It arrives here instead, and in camelCase. Worth stating because
    // `codex exec --json` — the interface measured first — reports the same
    // numbers as `input_tokens`/`output_tokens`, in snake_case. Two interfaces of
    // the same Codex, two vocabularies; the one that counts is the one in use.
    //
    // `last` is this turn; `total` is the whole thread and would climb forever in
    // a per-turn counter.
    case "thread/tokenUsage/updated": {
      const u = p.tokenUsage?.last || {};
      const tokens = Number(
        u.totalTokens ?? (Number(u.inputTokens ?? 0) + Number(u.outputTokens ?? 0)),
      );
      // `estimated: true` is the honest label: this is the engine's own count, and
      // it never went through the SHVIA gateway, so there is no audited cost to
      // state. Claiming a cost we did not measure would be worse than showing none.
      return { type: "usage", tokens, cost: null, estimated: true };
    }

    // Some servers report the failure only on completion. The runner closes
    // the turn on the first terminal notification so an error is shown once.
    case "turn/completed":
    case "turn/failed":
      return p.turn?.status === "failed" && p.turn.error
        ? traduzirNotificacao({ method: "error", params: { error: p.turn.error } }, rateLimits)
        : null;

    // 🔴 The payload is `{error:{message, codexErrorInfo, additionalDetails}, willRetry,
    // threadId, turnId}` — the text is NESTED. Reading `params.message` returned
    // undefined and the runner printed `unknown error`, throwing away the only copy
    // of what the server said. The real message that day was
    // *"The model `gpt-5.5` does not exist or you do not have access to it"* — an
    // answer, replaced by a shrug.
    //
    // `additionalDetails` carries the useful half (`message` was just
    // "Reconnecting... 2/5"), so both are shown when they differ.
    case "error": {
      const e = p.error || p;
      const msg = String(e.message ?? p.summary ?? "");
      const det = String(e.additionalDetails ?? "");
      const texto = [msg, det && det !== msg ? det : ""].filter(Boolean).join(" — ");
      // The same error code covers billing and plans without Codex access.
      // Only the main plan's explicit reason distinguishes the plan limit.
      const planLimit = e.codexErrorInfo === "usageLimitExceeded" && rateLimits?.limitId === "codex"
        && rateLimits.rateLimitReachedType === "rate_limit_reached" && !rateLimits.individualLimit;
      const kind = p.willRetry ? "provider_retry"
        : planLimit ? "plan_limit"
        : e.codexErrorInfo === "serverOverloaded" ? "unavailable" : null;
      return {
        ...(kind ? { interruption: { kind, engine: "codex", window: null, resets_at: null } } : {}),
        // A retry is not a failure yet: it is reported as a warning so the
        // timeline says something is happening, without claiming the turn died.
        type: p.willRetry ? "warn" : "error",
        message: texto || "erro sem descrição vindo do app-server",
      };
    }

    case "warning":
    case "configWarning":
    case "guardianWarning":
    case "deprecationNotice":
      return { type: "warn", message: String(p.summary ?? p.message ?? "") };

    default:
      return null;
  }
}

/**
 * Is this host line a card decision (and not a turn, an exit, or noise)?
 *
 * 🔴 It exists as a function because of the shape it replaced: `msg.id && msg.decision`.
 * The app-server numbers ITS requests from ZERO, so the first approval card of every
 * session carries `id: 0` — falsy — and the decision was dropped on the floor. The
 * runner never answered, the server kept waiting, and the turn hung forever. On screen
 * that is a freeze with no error, which is the failure mode that costs the most to
 * diagnose, and it would have hit the FIRST card a person ever saw in this engine.
 *
 * Measured on 09/09/2026, in the run that proved the sandbox boundary gates.
 */
export function ehDecisao(msg) {
  return !!msg && msg.id !== undefined && msg.id !== null && typeof msg.decision === "string";
}

/**
 * The `sandboxPolicy` a turn is started with (1.9.0), or null to send none.
 *
 * A PLAN turn (the page's Approval "Plan", `plano: true` on the user message) runs READ-ONLY:
 * Codex may read and run commands that write nothing, and a write fails in the sandbox. If it
 * asks to escalate, the request reaches the page as a card, and the page refuses every card in
 * Plan. `approvalPolicy` is NOT touched: `never` must never reach the wire (`politicaValida`),
 * and read-only does not need it.
 *
 * `turn/start` overrides last "for this turn and subsequent turns", so the turn AFTER a plan
 * turn must put the thread's own policy back. That is the one `thread/start` returned
 * (`politicaDaThread`), which keeps whatever the user's config.toml granted (network, extra
 * roots). A policy typed here would silently drop those. `workspaceWrite` with defaults is only
 * the fallback for a server that did not report it.
 */
export function sandboxDoTurno({ plano = false, anteriorFoiPlano = false, politicaDaThread = null, externo = false } = {}) {
  // The external mode has one policy for every turn that runs; a plan turn is refused by the runner
  // before it gets here (see `MOTIVO_SEM_PLANO_EXTERNO`), so `plano` is not read.
  if (externo) return SANDBOX_EXTERNO_DO_TURNO;
  if (plano === true) return { type: "readOnly" };
  if (anteriorFoiPlano) return politicaDaThread && typeof politicaDaThread === "object" ? politicaDaThread : { type: "workspaceWrite" };
  return null;
}
