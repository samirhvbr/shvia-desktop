// Shared by the two local subscription runners. Only the native bridge sends
// these messages. A read-only check must finish before the host claims its wait.
import { createHash } from "node:crypto";

export const digest = (...values) => createHash("sha256").update(JSON.stringify(values)).digest("hex");

// Optional control reads must not leave an ordinary turn waiting on an old
// client that accepts the request but never answers it.
export async function boundedRead(read) {
  let timer;
  try {
    return await Promise.race([read(), new Promise(resolve => { timer = setTimeout(resolve, 8000, null); })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

// Agent SDK 0.3.358 returns a display name in accountInfo() and a plan ID
// in usage. Keep the ID in the identity so existing waits still match.
function claudePlan(subscriptionType) {
  if (subscriptionType === "Claude Max" || subscriptionType === "max") return "max";
  if (subscriptionType === "Claude Pro" || subscriptionType === "pro") return "pro";
  return null;
}

export function accountKey(engine, info) {
  const email = info?.email?.trim().toLowerCase();
  if (!email) return null;
  if (engine === "claude") {
    const plan = claudePlan(info.subscriptionType);
    if (info.apiProvider !== "firstParty" || !info.organization?.trim() || !plan) return null;
    return digest(engine, email, info.organization, plan);
  }
  // The protocol has no unique organization id. Only personal subscriptions
  // can be identified by this account response.
  if (engine !== "codex" || info.type !== "chatgpt"
      || !["free", "go", "plus", "pro", "prolite"].includes(info.planType)) return null;
  return digest(engine, email, info.planType);
}

export function claudeMarker(session, cwd, info) {
  if (!session || info?.sessionId !== session || (info.cwd && info.cwd !== cwd)
      || !Number.isSafeInteger(info.lastModified) || info.lastModified <= 0) return null;
  return digest(session, cwd, info.lastModified, info.fileSize);
}

export function codexMarker(session, cwd, thread) {
  const last = thread?.turns?.at(-1);
  if (thread?.id !== session || thread.cwd !== cwd || thread.ephemeral !== false || thread.modelProvider !== "openai"
      || !["idle", "notLoaded", "systemError"].includes(thread.status?.type)
      || !last?.id || last.status !== "failed" || last.error?.codexErrorInfo !== "usageLimitExceeded") return null;
  return digest(session, cwd, last.id, last.completedAt);
}

// A closed sibling bucket also prevents a paid call. Unknown readings and
// purchased overage are not evidence that an included plan window opened.
function readings(windows, target) {
  const seen = new Set();
  const values = windows.filter(value => value != null);
  if (values.some(({ window, used, reset }) => {
    if (!window || seen.has(window)) return true;
    seen.add(window);
    if (used === 0 && reset === null) return false;
    return !Number.isFinite(used) || used < 0 || !Number.isSafeInteger(reset) || reset <= 0;
  })) return null;
  const closed = values.filter(w => w.used >= 100).sort((a, b) => b.reset - a.reset);
  const selected = target ? values.find(w => w.window === target) : closed[0];
  if (target && closed.some(w => w.window !== target)) return null;
  // A meter may report zero without a reset or omit the idle window.
  // Keep the normalized readings private to compare consecutive checks.
  if (target && (!selected || selected.reset === null)) {
    return { window: target, retry: true, windows: values };
  }
  if (!selected) return null;
  return { ...selected, blockedUntil: closed[0]?.reset || null };
}

export function claudeWindows(account, usage, target) {
  const limits = usage?.rate_limits;
  if (!accountKey("claude", account) || claudePlan(account.subscriptionType) !== usage?.subscription_type
      || limits?.extra_usage?.is_enabled) return null;
  // The SDK can advertise a meter while offline. A null report only
  // postpones an existing wait and cannot count toward a renewal.
  if (target && (limits === null || (limits === undefined && usage.rate_limits_available === false))) {
    return { window: target, retry: true };
  }
  if (usage.rate_limits_available !== true || !limits) return null;
  const scoped = limits.model_scoped ?? [];
  if (!Array.isArray(scoped) || scoped.some(w => typeof w?.display_name !== "string" || !w.display_name)) return null;
  const windows = ["five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet"].map(window => {
    const name = window === "seven_day_opus" ? "opus" : window === "seven_day_sonnet" ? "sonnet" : null;
    const value = (name && scoped.find(w => w.display_name.toLowerCase() === name)) || limits[window];
    return value && { window, used: value.utilization, reset: value.resets_at == null ? null : Date.parse(value.resets_at) };
  });
  for (const w of scoped) {
    if (!["sonnet", "opus"].includes(w.display_name.toLowerCase())) windows.push({
      window: "model_" + w.display_name, used: w.utilization, reset: w.resets_at == null ? null : Date.parse(w.resets_at),
    });
  }
  return readings(windows, target);
}

export function codexWindows(account, usage, target) {
  const limits = usage?.rateLimits;
  if (!accountKey("codex", account) || !limits || limits.planType !== account.planType
      || (limits.limitId && limits.limitId !== "codex")
      || (limits.rateLimitReachedType && limits.rateLimitReachedType !== "rate_limit_reached")
      || limits.credits?.hasCredits || limits.credits?.unlimited || limits.individualLimit
      || Object.entries(usage.rateLimitsByLimitId || {}).some(([id, b]) => id !== "codex" &&
        (b?.rateLimitReachedType || [b?.primary, b?.secondary].some(w => w?.usedPercent >= 100)))) return null;
  const reading = readings([limits.primary, limits.secondary].map(w => w && ({
    window: ({ 300: "five_hour", 10080: "seven_day" })[w.windowDurationMins],
    used: w.usedPercent, reset: w.resetsAt == null ? null : Number.isSafeInteger(w.resetsAt) ? w.resetsAt * 1000 : NaN,
  })), target);
  if (target && !reading?.blockedUntil && (usage.ordinaryUsageAllowed === false || limits.rateLimitReachedType)) return null;
  return reading;
}

export function renewal(proof, { identity, marker, reading }, now, previous) {
  if (!proof?.identity || !proof.marker || proof.identity !== identity || proof.marker !== marker
      || !reading || !proof.window || proof.window !== reading.window
      || !Number.isSafeInteger(proof.reset) || proof.reset <= 0 || now < proof.reset) return null;
  if (reading.retry) {
    const retry = { reset: now + 60_000 };
    const windows = reading.windows ?? [];
    // A missing target needs an independently valid, current sibling. Two
    // unavailable responses cannot confirm a reset. The native bridge moves
    // proof.reset to the next check time while preserving the same attempt.
    if (!windows.some(w => w.window === proof.window
      ? w.used === 0 && w.reset === null : w.reset > now && w.used < 100)) return retry;
    // Window names include the target only for zero use without a date.
    // Open siblings can gain usage between probes. Compare their actual
    // reset times since even a fraction of a second can cross a minute.
    const resets = new Map(windows.map(w => [w.window, w.reset]));
    const key = digest(proof.session, identity, marker, proof.window, [...resets.keys()].sort());
    const matches = previous?.key === key && windows.every(({ window, reset }) => {
      const prior = previous.resets.get(window);
      return prior === reset || (prior !== null && reset !== null && Math.abs(prior - reset) <= 60_000);
    });
    return matches ? { ready: true } : { ...retry, sample: { key, resets } };
  }
  if (reading.blockedUntil) return { reset: reading.blockedUntil };
  return reading.reset > now && reading.reset > proof.reset && reading.used < 100 ? { ready: true } : null;
}

// Repeat native Run bounds before preparing either engine. The host checks
// this same snapshot on the ready message before consuming its journal.
function validRun(run) {
  return run === undefined || (Number.isInteger(run?.iteration) && run.iteration >= 1 &&
    Number.isInteger(run.maxIterations) && run.iteration < run.maxIterations && run.maxIterations <= 100 &&
    Number.isFinite(run.costUsd) && run.costUsd >= 0 && Number.isFinite(run.maxCostUsd) &&
    run.costUsd < run.maxCostUsd && run.maxCostUsd <= 10);
}

export function continuation({ enabled, emit, idle, approval, restore, prepare, start }) {
  let check, pending;
  function cancel() {
    if (!check) return;
    clearTimeout(check.timer);
    check.controller.abort();
    check = null;
  }
  function refuse(candidate) {
    if (check !== candidate) return;
    cancel();
    emit({ type: "__quota_refused", attempt: candidate.attempt });
  }
  async function inspect(candidate, previous) {
    try {
      const result = await prepare(candidate.proof, candidate.controller.signal, candidate.run, previous);
      if (candidate !== check) return;
      if (result?.reset) {
        if (result.sample) pending = { attempt: candidate.attempt, sample: result.sample };
        cancel();
        emit({ type: "__quota_blocked", attempt: candidate.attempt, reset: result.reset });
      } else if (result?.ready && idle()) {
        candidate.approval = approval();
        if (!candidate.approval) return refuse(candidate);
        candidate.prepared = result;
        emit({ type: "__quota_ready", attempt: candidate.attempt, approval: candidate.approval,
          ...(candidate.run ? { run: candidate.run } : {}) });
      } else refuse(candidate);
    } catch { refuse(candidate); }
  }
  return function control(msg) {
    if (!enabled || typeof msg.type !== "string" || !msg.type.startsWith("__quota_")) return false;
    if (msg.type === "__quota_restore" && idle() && !check) restore(msg.proof);
    if (msg.type === "__quota_cancel") {
      if (check?.attempt === msg.attempt) cancel();
      if (pending?.attempt === msg.attempt) pending = undefined;
    }
    if (msg.type === "__quota_check" && !check && msg.attempt && msg.proof) {
      // Consume on the next probe only. A refusal, a new attempt or a
      // restarted runner cannot reuse a stale observation.
      const previous = pending?.attempt === msg.attempt ? pending.sample : undefined;
      pending = undefined;
      if (!idle() || !validRun(msg.run)) {
        emit({ type: "__quota_refused", attempt: msg.attempt });
        return true;
      }
      const candidate = { attempt: msg.attempt, proof: msg.proof, run: msg.run, controller: new AbortController() };
      check = candidate;
      candidate.timer = setTimeout(() => refuse(candidate), 60000);
      inspect(candidate, previous);
    }
    if (msg.type === "__quota_commit" && check?.prepared && check.attempt === msg.attempt) {
      if (!idle() || approval() !== check.approval || !(Date.now() < msg.expires) || !msg.text) {
        refuse(check);
        return true;
      }
      clearTimeout(check.timer);
      const current = check;
      check = null;
      emit({ type: "__quota_started", attempt: current.attempt });
      start(msg.text, current.proof, current.prepared, msg.expires);
    }
    return true;
  };
}
