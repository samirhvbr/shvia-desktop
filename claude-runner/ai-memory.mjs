// ai-memory.mjs — forwards the Code mode's session events to the person's ai-memory (ADR-053).
//
// The runner starts the Agent SDK with `settingSources: []` (the permission policy is ours alone),
// so the hooks that `ai-memory install-hooks --agent claude-code` writes into the person's Claude
// Code settings never fire inside the app. This module reads those same hook entries and replays
// them as programmatic SDK hooks: the same executable, the same arguments, the same event JSON on
// stdin. Nothing else of the settings file is used — not its permissions, not its other hooks.
//
// What this module guarantees, and the test (`ai-memory.test.mjs`) proves:
//   - no native ai-memory entry in the settings → no hooks, no process, no behaviour change;
//   - a forwarded event never waits for ai-memory: the callback returns `{}` at once, and a missing
//     or failing client cannot block, slow or fail the turn;
//   - no credential passes through here: the native client reads its own token file, and an entry
//     that carries `--auth-token` on its command line is not reused;
//   - the payload (it can hold tool output) goes through a 0600 file that is removed right after
//     the spawn, never through argv, and nothing of it is logged.
//
// Pure apart from `forwardEvent`, so the test imports it; `claude-runner.mjs` runs on import.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";

/**
 * The Claude Code events the ai-memory installer wires for `--agent claude-code`, plus the two it
 * may add later. Every name is an Agent SDK hook event; a settings key outside this list is ignored.
 */
export const FORWARDED_EVENTS = [
  "SessionStart",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PreCompact",
  "PostCompact",
  "Stop",
  "SubagentStart",
  "SubagentStop",
  "Notification",
  "SessionEnd",
];

/** A detached client still running after this long is killed, when the runner is still alive to do it. */
export const KILL_AFTER_MS = 10_000;

/**
 * Splits a POSIX shell command into words, the way `sh` would for the forms the installer writes:
 * bare words, '…' (with the `'"'"'` escape), "…" with backslash escapes, and `$HOME` / `${HOME}`.
 * Anything else a shell would interpret — another variable, `;`, `|`, `&`, redirections, globs,
 * backticks — returns `null`: such a command is not the installer's, and replaying it without a
 * shell would not mean what it means with one.
 */
export function splitCommand(command, home) {
  const words = [];
  let word = "";
  let inWord = false;
  let i = 0;
  const s = String(command);
  const expandVar = () => {
    // at s[i] === "$"
    for (const form of ["${HOME}", "$HOME"]) {
      if (s.startsWith(form, i)) {
        const next = s[i + form.length];
        if (form === "$HOME" && next !== undefined && /[A-Za-z0-9_]/.test(next)) return false;
        word += home;
        i += form.length;
        return true;
      }
    }
    return false;
  };
  while (i < s.length) {
    const c = s[i];
    if (c === " " || c === "\t") {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
      i++;
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) return null;
      word += s.slice(i + 1, end);
      inWord = true;
      i = end + 1;
    } else if (c === '"') {
      i++;
      inWord = true;
      for (;;) {
        if (i >= s.length) return null;
        const d = s[i];
        if (d === '"') {
          i++;
          break;
        }
        if (d === "\\" && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) {
          word += s[i + 1];
          i += 2;
        } else if (d === "$") {
          if (!expandVar()) return null;
        } else if (d === "`") {
          return null;
        } else {
          word += d;
          i++;
        }
      }
    } else if (c === "\\") {
      if (i + 1 >= s.length) return null;
      word += s[i + 1];
      inWord = true;
      i += 2;
    } else if (c === "$") {
      if (!expandVar()) return null;
      inWord = true;
    } else if (";|&<>`*?[]{}()#~\n\r".includes(c)) {
      return null;
    } else {
      word += c;
      inWord = true;
      i++;
    }
  }
  if (inWord) words.push(word);
  return words.length ? words : null;
}

/**
 * Whether `argv` is the native ai-memory hook for Claude Code as the installer writes it:
 * `<…/ai-memory[.exe]> [--data-dir D] hook --event E --agent claude-code …`, with no inline token.
 * The legacy shell hooks (`…/hooks/claude-code/*.sh`) are not: they read the server URL and the
 * token from the environment of Claude Code, which this app does not reproduce.
 */
export function isNativeClaudeHook(argv) {
  if (!Array.isArray(argv) || argv.length < 6 || !argv.every((w) => typeof w === "string")) return false;
  const exe = basename(argv[0].replace(/\\/g, "/")).toLowerCase();
  if (exe !== "ai-memory" && exe !== "ai-memory.exe") return false;
  if (argv.some((w) => w === "--auth-token" || w.startsWith("--auth-token="))) return false;
  let i = 1;
  if (argv[i] === "--data-dir") i += 2;
  return argv[i] === "hook" && argv[i + 1] === "--event" && Boolean(argv[i + 2]) &&
    argv[i + 3] === "--agent" && argv[i + 4] === "claude-code";
}

/** The argv of one hook entry of a Claude Code settings file, in either form the installer writes. */
function entryArgv(hook, home) {
  if (!hook || typeof hook !== "object" || typeof hook.command !== "string") return null;
  if ((hook.type ?? "command") !== "command") return null;
  // Windows form: the executable alone in `command`, the words in `args`.
  if (Array.isArray(hook.args)) return [hook.command, ...hook.args];
  return splitCommand(hook.command, home);
}

/** The settings file Claude Code itself reads for this process: `$CLAUDE_CONFIG_DIR/settings.json`, else `~/.claude/settings.json`. */
export function settingsPath(env = process.env, home = homedir()) {
  const dir = env.CLAUDE_CONFIG_DIR && String(env.CLAUDE_CONFIG_DIR).trim();
  return join(dir || join(home, ".claude"), "settings.json");
}

/**
 * Reads the native ai-memory hooks out of a parsed Claude Code settings object.
 * Returns `{ [event]: { argv, matcher? } }` with one entry per event (the first native one, so a
 * settings file that lists the hook twice still forwards each event once), or `null` when there is
 * none or its executable is not on disk.
 */
export function discoverFromSettings(settings, { home = homedir(), exists = existsSync } = {}) {
  const hooks = settings && typeof settings === "object" ? settings.hooks : null;
  if (!hooks || typeof hooks !== "object") return null;
  const found = {};
  for (const event of FORWARDED_EVENTS) {
    const groups = Array.isArray(hooks[event]) ? hooks[event] : [];
    search: for (const group of groups) {
      for (const hook of Array.isArray(group?.hooks) ? group.hooks : []) {
        const argv = entryArgv(hook, home);
        if (!isNativeClaudeHook(argv)) continue;
        const matcher = typeof group.matcher === "string" && group.matcher !== "" && group.matcher !== "*" ? group.matcher : undefined;
        found[event] = matcher ? { argv, matcher } : { argv };
        break search;
      }
    }
  }
  const events = Object.keys(found);
  if (!events.length) return null;
  // One install, one executable: if it is gone (moved, uninstalled), forward nothing rather than
  // fail a spawn on every event.
  if (!events.every((e) => exists(found[e].argv[0]))) return null;
  return found;
}

/** `discoverFromSettings` over the settings file this process would read; any read or parse error is "not wired". */
export function discoverAiMemory({ env = process.env, home = homedir(), read = (p) => readFileSync(p, "utf8"), exists = existsSync } = {}) {
  if (env.SHVIA_AI_MEMORY === "0") return null;
  let settings;
  try {
    settings = JSON.parse(read(settingsPath(env, home)));
  } catch {
    return null;
  }
  return discoverFromSettings(settings, { home, exists });
}

/**
 * Starts the client for one event and returns without waiting for it. The payload goes through a
 * private temporary file used as the child's stdin and removed right after the spawn (the child
 * keeps its open descriptor), so the runner can exit at any moment — the one-shot mode exits as
 * soon as the turn ends — and the event still arrives.
 */
export function forwardEvent(argv, input, { env = process.env, tmp = tmpdir(), spawnFn = spawn } = {}) {
  let path;
  let fd;
  try {
    const body = JSON.stringify(input ?? {});
    path = join(tmp, `shvia-ai-memory-${process.pid}-${randomBytes(8).toString("hex")}.json`);
    fd = openSync(path, "wx", 0o600);
    writeSync(fd, body);
    closeSync(fd);
    fd = openSync(path, "r");
    const cwd = input && typeof input.cwd === "string" && existsSync(input.cwd) ? input.cwd : undefined;
    const child = spawnFn(argv[0], argv.slice(1), {
      stdio: [fd, "ignore", "ignore"],
      detached: true,
      windowsHide: true,
      ...(cwd ? { cwd } : {}),
      env: { ...env, ...(cwd ? { CLAUDE_PROJECT_DIR: cwd } : {}) },
    });
    child.on("error", () => {}); // a client that vanished after discovery: nothing to say, nothing to retry
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* already gone */ }
    }, KILL_AFTER_MS);
    timer.unref();
    child.on("exit", () => clearTimeout(timer));
    child.unref();
  } catch {
    // Never let the memory capture reach the session: a full disk or a refused spawn loses one event.
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* already closed */ }
    }
    if (path) {
      try { unlinkSync(path); } catch { /* the OS removes it with the temp dir */ }
    }
  }
}

/** The fields every Claude Code hook input carries, copied from a real input to build the two synthetic ones. */
function baseOf(input) {
  const base = {};
  for (const k of ["session_id", "transcript_path", "cwd", "permission_mode"]) {
    if (input && input[k] !== undefined) base[k] = input[k];
  }
  return base;
}

/**
 * The ai-memory capture for one runner process, from what `discoverAiMemory` found (`null` → inert).
 *
 * `hooks` are the SDK entries, `{ Event: [{ matcher?, hooks: [cb] }] }`. Each callback forwards and
 * resolves `{}` — no decision, no added context — so it sits beside the runner's own PreToolUse
 * policy and Stop handshake without changing either.
 *
 * The Agent SDK (measured with 0.3.329 on 30/11/2026) does not fire `SessionStart` or `SessionEnd`
 * for callback hooks: one turn gives `UserPromptSubmit`, the tool events and `Stop`. Without them
 * ai-memory would hold every Code mode session as never started and never ended, and offer it as an
 * unfinished session to recover. So the runner stands in for the client: the first event of a
 * session id it has not seen sends a `SessionStart` (`source: "startup"`) built from that event's own
 * fields, and `end()` — called when the runner process exits, which is the end of the Code mode
 * session — sends `SessionEnd`. A real `SessionStart`/`SessionEnd` from a later SDK is forwarded as
 * it comes and suppresses the stand-in, so the two never double.
 */
export function createAiMemory(found, forward = forwardEvent) {
  const hooks = {};
  const started = new Set();
  const ended = new Set();
  let last; // base fields of the newest event, for `end()`
  if (!found) return { hooks, end() {} };

  const note = (event, input) => {
    const id = input?.session_id;
    if (!id) return;
    last = baseOf(input);
    if (event === "SessionStart") started.add(id);
    if (event === "SessionEnd") ended.add(id);
    if (!started.has(id)) {
      started.add(id);
      if (found.SessionStart) forward(found.SessionStart.argv, { ...last, hook_event_name: "SessionStart", source: "startup" });
    }
  };

  for (const [event, { argv, matcher }] of Object.entries(found)) {
    const cb = async (input) => {
      note(event, input);
      forward(argv, input);
      return {};
    };
    hooks[event] = [matcher ? { matcher, hooks: [cb] } : { hooks: [cb] }];
  }
  // The stand-in start needs some event of the session to ride on, even when the install wired none
  // the SDK fires (a settings file with only SessionStart): `UserPromptSubmit` opens every turn.
  if (found.SessionStart && !hooks.UserPromptSubmit) {
    hooks.UserPromptSubmit = [{ hooks: [async (input) => (note("UserPromptSubmit", input), {})] }];
  }

  return {
    hooks,
    end(reason = "other") {
      if (!last || !found.SessionEnd || ended.has(last.session_id)) return;
      ended.add(last.session_id);
      forward(found.SessionEnd.argv, { ...last, hook_event_name: "SessionEnd", reason });
    },
  };
}

/** Merges two SDK `hooks` objects, keeping every matcher of both, `base` first. */
export function mergeHooks(base, extra) {
  const out = { ...base };
  for (const [event, matchers] of Object.entries(extra)) out[event] = [...(out[event] ?? []), ...matchers];
  return out;
}
