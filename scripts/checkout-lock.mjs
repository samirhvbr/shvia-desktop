#!/usr/bin/env node
// The checkout lock: one writer of the publish state at a time (1.46.23).
//
// ── Why one implementation ───────────────────────────────────────────────────
// 1.46.22 put the lock in build-local.sh (bash) and a separate check in release-manifest.mjs, which
// only looked for another holder and never took the lock itself. So a generation started by hand
// (`npm run release:manifest`) found the checkout free, began rewriting release.json and the
// generation receipt, and a `build-local.sh --publish` started meanwhile took the lock under it.
// Two hand generations never excluded each other either. Now both sides use this file: build-local.sh
// through the command line below, release-manifest.mjs by importing it. The rules (atomic owner,
// what counts as left behind, who may release) live here only.
//
// ── The rules ────────────────────────────────────────────────────────────────
// - The lock is a directory, src-tauri/target/.build-local.lock, created with mkdir: only one
//   process can create it. Its `owner` file is written to a temporary name inside it and renamed into
//   place, so `owner` is either absent or complete. If that cannot be done, the directory this
//   process just created is removed and the acquisition FAILS: nothing runs unprotected.
// - A lock found taken is judged by `decide()`:
//   - no owner, or an owner that cannot be read or lacks pid, host or run id: taken, unless the
//     lock is older than GRACE_MS (it may be being created right now);
//   - another host: foreign, never cleared here;
//   - same host, the pid alive and (when `ps` can tell) still running the program that took it:
//     held; otherwise: left behind, cleared.
//   Clearing re-reads the owner (and the age) just before moving the directory aside, then removes
//   the moved copy, so a lock that changed meanwhile is never removed.
// - Release removes the lock only when its owner names this run id AND this pid. A process never
//   removes a lock another run holds, even if that lock replaced its own.
// - A child of the holder (the D9 generation in build-local.sh) recognises the lock as its parent's:
//   the owner's run id is the one in SHVIA_MANIFEST_RUN_ID and the owner's pid is the child's parent
//   pid. It neither takes nor releases the lock.
//
// ── Command line (build-local.sh) ───────────────────────────────────────────
//   node scripts/checkout-lock.mjs acquire --mode publish|build --run-id ID --pid PID --marker build-local
//   node scripts/checkout-lock.mjs release --run-id ID --pid PID
// acquire exits 0 when taken, 3 when taken by another run or not safely taken (with the reason on
// stderr), 2 on wrong use. release exits 0 (and says so on stderr when the lock was not this run's).
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const LOCK_DIR = join(ROOT, "src-tauri/target/.build-local.lock");
export const OWNER = join(LOCK_DIR, "owner");
// How long a lock without a readable owner is taken as being created rather than left behind.
export const GRACE_MS = 60_000;

const unique = () => `${process.pid}-${randomBytes(6).toString("hex")}`;

/**
 * The owner as written: JSON since 1.46.23, `key=value` lines in 1.46.22. Returns
 * { raw, owner } where owner is null when the file is absent, unreadable or lacks pid, host or run_id.
 */
export function readOwner(path = OWNER) {
  let raw;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return { raw: null, owner: null };
  }
  let o = null;
  try {
    o = JSON.parse(raw);
  } catch {
    o = {};
    for (const line of raw.split("\n")) {
      const i = line.indexOf("=");
      if (i > 0) o[line.slice(0, i)] = line.slice(i + 1);
    }
  }
  const pid = Number(o?.pid);
  const complete = o && Number.isInteger(pid) && pid > 0 && typeof o.host === "string" && o.host !== ""
    && typeof o.run_id === "string" && o.run_id !== "";
  return { raw, owner: complete ? { ...o, pid } : null };
}

function lockAgeMs(path = LOCK_DIR) {
  try {
    return Date.now() - statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/** Whether `pid` is alive on this host, and, when `ps` can tell, whether its command still contains `marker`. */
export function stillRunning(pid, marker) {
  try {
    process.kill(pid, 0);
  } catch (e) {
    if (e.code !== "EPERM") return false; // ESRCH: gone
  }
  if (!marker) return true;
  const ps = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  if (ps.error || ps.status === null) return true; // cannot tell: alive is the safe answer
  const cmd = String(ps.stdout || "").trim();
  if (cmd === "") return ps.status === 0; // some ps print nothing for a live pid they cannot show
  return cmd.includes(marker);
}

/**
 * The decision on a lock found taken: "held", "foreign" or "free" (left behind: may be cleared).
 * `owner` is readOwner().owner; `ageMs` the lock directory's age; `host` this host.
 */
export function decide(owner, ageMs, host = hostname(), running = stillRunning) {
  if (!owner) return ageMs > GRACE_MS ? "free" : "held";
  if (owner.host !== host) return "foreign";
  return running(owner.pid, owner.marker) ? "held" : "free";
}

function describe(owner) {
  if (!owner) return "an owner not readable yet";
  return `pid ${owner.pid} on ${owner.host}, run ${owner.run_id}, ${owner.mode ?? "?"}, since ${owner.started ?? "?"}`;
}

/**
 * Takes the lock for (mode, runId, pid, marker). Returns { ok: true } or { ok: false, why, holder }.
 * Never leaves a lock of its own without a complete owner.
 */
export function acquire({ mode, runId, pid = process.pid, marker = null, host = hostname() }) {
  try {
    mkdirSync(dirname(LOCK_DIR), { recursive: true });
  } catch (e) {
    return { ok: false, why: `${dirname(LOCK_DIR)} cannot be created (${e.message})` };
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    let created = false;
    try {
      mkdirSync(LOCK_DIR);
      created = true;
    } catch (e) {
      if (e.code !== "EEXIST") return { ok: false, why: `the lock cannot be created (${e.message})` };
    }
    if (created) {
      const tmp = join(LOCK_DIR, `owner.tmp-${unique()}`);
      const data = { pid, host, run_id: runId, started: new Date().toISOString(), mode, marker };
      try {
        writeFileSync(tmp, `${JSON.stringify(data)}\n`);
        renameSync(tmp, OWNER);
        const back = readOwner();
        if (!back.owner || back.owner.run_id !== runId || back.owner.pid !== pid) throw new Error("the owner read back is not this run");
        return { ok: true };
      } catch (e) {
        // Our own lock, created a moment ago: removed, so nothing runs unprotected and nobody waits for it.
        try {
          rmSync(LOCK_DIR, { recursive: true, force: true });
        } catch {}
        return { ok: false, why: `the lock's owner could not be written (${e.message}); nothing runs without it` };
      }
    }
    const seen = readOwner();
    // Released between our mkdir and this read: no decision to take, try again.
    try {
      statSync(LOCK_DIR);
    } catch {
      continue;
    }
    const verdict = decide(seen.owner, lockAgeMs(), host);
    if (verdict === "held") return { ok: false, why: "held", holder: seen.owner };
    if (verdict === "foreign") return { ok: false, why: "foreign", holder: seen.owner };
    // Left behind. Read again just before moving it aside: if it changed, it is not the one judged.
    const again = readOwner();
    if (again.raw !== seen.raw) continue;
    if (!again.owner && lockAgeMs() <= GRACE_MS) continue;
    const aside = `${LOCK_DIR}.stale-${unique()}`;
    try {
      renameSync(LOCK_DIR, aside);
    } catch {
      continue; // someone else moved it first
    }
    rmSync(aside, { recursive: true, force: true });
    process.stderr.write(`    ⚠️ Cleared a checkout lock left by an interrupted run (${describe(seen.owner)}).\n`);
    if (seen.owner?.run_id) {
      const stage = join(ROOT, "src-tauri/target/publish-stage", seen.owner.run_id);
      try {
        if (statSync(stage).isDirectory()) {
          process.stderr.write(`       Its staged copies stay in ${stage}, since no run removes another's. If that run\n`);
          process.stderr.write("       reached the scp without keeping a pending attachment, they are what it sent. Remove that\n");
          process.stderr.write("       folder by hand once it is not needed.\n");
        }
      } catch {}
    }
  }
  return { ok: false, why: "the lock changed while it was being checked, three times; another run is probably starting" };
}

/** Removes the lock only when its owner is this run id and this pid. Returns what happened. */
export function release({ runId, pid = process.pid }) {
  const now = readOwner();
  if (!now.owner) return now.raw === null ? "absent" : "not-ours";
  if (now.owner.run_id !== runId || now.owner.pid !== pid) return "not-ours";
  const aside = `${LOCK_DIR}.released-${unique()}`;
  try {
    renameSync(LOCK_DIR, aside);
  } catch {
    return "absent";
  }
  rmSync(aside, { recursive: true, force: true });
  return "released";
}

/** Whether this process is a child of the run that holds the lock (the D9 generation of build-local.sh). */
export function heldByParent(runId, ppid = process.ppid) {
  if (!runId) return false;
  const { owner } = readOwner();
  return !!owner && owner.run_id === runId && owner.pid === ppid && owner.host === hostname();
}

/** The message for a refusal, shared by build-local.sh (through the CLI) and release-manifest.mjs. */
export function refusal(result, who) {
  const lines = [""];
  if (result.why === "held") {
    lines.push(`  ✗ Another run is using this checkout: ${describe(result.holder)}.`);
    lines.push("    build-local.sh and a hand generation (npm run release:manifest) share the checkout, the bundle,");
    lines.push("    the root release.json, the manifest receipts and the copy of the published manifest, so this");
    lines.push(`    ${who} would change what that run checks, sends or keeps. Nothing was done.`);
    lines.push("    Wait for that run to end, or stop it: a lock left by an interrupted run is cleared by the next run.");
    lines.push("    To work in parallel, use another checkout (git worktree add …).");
  } else if (result.why === "foreign") {
    lines.push(`  ✗ This checkout is locked by a run on another machine (${describe(result.holder)}).`);
    lines.push("    This machine cannot tell whether it is still running. Nothing was done.");
    lines.push(`    If no run is active there, remove the lock by hand: rm -rf '${LOCK_DIR.replace(/'/g, "'\\''")}'`);
  } else {
    lines.push(`  ✗ The checkout lock could not be taken safely: ${result.why}. Nothing was done.`);
  }
  return lines.join("\n");
}

function main(argv) {
  const opt = (n) => {
    const i = argv.indexOf(n);
    return i >= 0 && i + 1 < argv.length ? argv[i + 1] : null;
  };
  const cmd = argv[0];
  const runId = opt("--run-id");
  const pid = Number(opt("--pid"));
  if (!runId || !Number.isInteger(pid) || pid <= 0 || (cmd !== "acquire" && cmd !== "release")) {
    process.stderr.write("usage: checkout-lock.mjs acquire --mode M --run-id ID --pid PID [--marker TEXT]\n");
    process.stderr.write("       checkout-lock.mjs release --run-id ID --pid PID\n");
    return 2;
  }
  if (cmd === "acquire") {
    const r = acquire({ mode: opt("--mode") || "build", runId, pid, marker: opt("--marker") });
    if (r.ok) return 0;
    process.stderr.write(`${refusal(r, "run")}\n`);
    return 3;
  }
  const r = release({ runId, pid });
  if (r === "not-ours") process.stderr.write("    ⚠️ The checkout lock now belongs to another run (or its owner is unreadable); it was left as it is.\n");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exit(main(process.argv.slice(2)));
}
