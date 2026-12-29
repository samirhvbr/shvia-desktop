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

export function accountKey(engine, info) {
  const email = info?.email?.trim().toLowerCase();
  if (!email) return null;
  if (engine === "claude") {
    if (info.apiProvider !== "firstParty" || !info.organization?.trim()
        || !["max", "pro"].includes(info.subscriptionType)) return null;
    return digest(engine, email, info.organization, info.subscriptionType);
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
  const values = windows.filter(Boolean);
  if (!values.length || values.some(({ window, used, reset }) => {
    if (!window || seen.has(window)) return true;
    seen.add(window);
    return !Number.isFinite(used) || used < 0 || !Number.isSafeInteger(reset) || reset <= 0;
  })) return null;
  const closed = values.filter(w => w.used >= 100).sort((a, b) => b.reset - a.reset);
  const selected = target ? values.find(w => w.window === target) : closed[0];
  if (!selected) return null;
  return { ...selected, blockedUntil: closed[0]?.reset || null };
}

export function claudeWindows(account, usage, target) {
  const limits = usage?.rate_limits;
  if (!accountKey("claude", account) || !usage?.rate_limits_available || !limits
      || account.subscriptionType !== usage.subscription_type || limits.extra_usage?.is_enabled) return null;
  const scoped = limits.model_scoped ?? [];
  if (!Array.isArray(scoped) || scoped.some(w => typeof w?.display_name !== "string" || !w.display_name)) return null;
  const windows = ["five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet"].map(window => {
    const name = window === "seven_day_opus" ? "opus" : window === "seven_day_sonnet" ? "sonnet" : null;
    const value = (name && scoped.find(w => w.display_name.toLowerCase() === name)) || limits[window];
    return value && { window, used: value.utilization, reset: Date.parse(value.resets_at) };
  });
  for (const w of scoped) {
    if (!["sonnet", "opus"].includes(w.display_name.toLowerCase())) windows.push({
      window: "model_" + w.display_name, used: w.utilization, reset: Date.parse(w.resets_at),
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
  return readings([limits.primary, limits.secondary].map(w => w && ({
    window: ({ 300: "five_hour", 10080: "seven_day" })[w.windowDurationMins],
    used: w.usedPercent, reset: Number.isSafeInteger(w.resetsAt) ? w.resetsAt * 1000 : null,
  })), target);
}

export function renewal(proof, { identity, marker, reading }, now) {
  if (!proof?.identity || !proof.marker || proof.identity !== identity || proof.marker !== marker
      || !reading || proof.window !== reading.window || now < proof.reset) return null;
  if (reading.blockedUntil) return { reset: reading.blockedUntil };
  return reading.reset > now && reading.reset > proof.reset && reading.used < 100 ? { ready: true } : null;
}

export function continuation({ enabled, emit, idle, restore, prepare, start }) {
  let check;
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
  async function inspect(candidate) {
    try {
      const result = await prepare(candidate.proof, candidate.controller.signal);
      if (candidate !== check) return;
      if (result?.reset) {
        cancel();
        emit({ type: "__quota_blocked", attempt: candidate.attempt, reset: result.reset });
      } else if (result?.ready && idle()) {
        candidate.prepared = result;
        emit({ type: "__quota_ready", attempt: candidate.attempt });
      } else refuse(candidate);
    } catch { refuse(candidate); }
  }
  return function control(msg) {
    if (!enabled || typeof msg.type !== "string" || !msg.type.startsWith("__quota_")) return false;
    if (msg.type === "__quota_restore" && idle() && !check) restore(msg.proof);
    if (msg.type === "__quota_cancel" && check?.attempt === msg.attempt) cancel();
    if (msg.type === "__quota_check" && !check && msg.attempt && msg.proof) {
      if (!idle()) {
        emit({ type: "__quota_refused", attempt: msg.attempt });
        return true;
      }
      const candidate = { attempt: msg.attempt, proof: msg.proof, controller: new AbortController() };
      check = candidate;
      candidate.timer = setTimeout(() => refuse(candidate), 60000);
      inspect(candidate);
    }
    if (msg.type === "__quota_commit" && check?.prepared && check.attempt === msg.attempt) {
      if (!idle() || !(Date.now() < msg.expires) || !msg.text) { refuse(check); return true; }
      clearTimeout(check.timer);
      const current = check;
      check = null;
      emit({ type: "__quota_started", attempt: current.attempt });
      start(msg.text, current.proof, current.prepared, msg.expires);
    }
    return true;
  };
}
