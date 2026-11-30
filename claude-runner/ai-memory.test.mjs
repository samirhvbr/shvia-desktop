import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAiMemory, discoverAiMemory, forwardEvent } from "./ai-memory.mjs";

/**
 * The Code mode's session events reach the person's ai-memory (ADR-053).
 *
 * Run: `node --test claude-runner/` (CI runs it through `npm run prova:politica`).
 *
 * Two things can break without anyone seeing it, and each has one test: which hook entries of the
 * person's Claude Code settings are taken as "ai-memory is wired here" (and which are refused), and
 * whether an event really leaves the runner with the installer's arguments and the event JSON on
 * stdin, without the callback waiting for it.
 */

const HOME = "/Users/someone";
const BIN = "/Users/someone/.local/bin/ai-memory";

function settingsWith(hooks) {
  return JSON.stringify({ permissions: { allow: ["Bash(*)"] }, hooks });
}

test("discovery takes the installer's native entries, one per event, and nothing else", () => {
  const native = (event, extra = "") => ({
    type: "command",
    command: `${BIN} --data-dir '${HOME}/Library/Application Support/ai-memory' hook --event ${event} --agent claude-code --server-url 'https://mem.example.invalid'${extra}`,
  });
  const settings = settingsWith({
    SessionStart: [{ matcher: "", hooks: [
      { type: "command", command: `${HOME}/.local/share/ai-memory/hooks/claude-code/session-start.sh` }, // legacy shell hook
      native("session-start"),
      native("session-start"), // listed twice: still forwarded once
    ] }],
    Stop: [{ hooks: [native("stop", " --capture-assistant")] }],
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: `"$HOME/.local/bin/ai-memory" hook --event pre-tool-use --agent claude-code --server-url https://mem.example.invalid` }] }],
    PostToolUse: [{ hooks: [{ type: "command", command: `${BIN} hook --event post-tool-use --agent claude-code --server-url u --auth-token secret` }] }], // inline token: refused
    UserPromptSubmit: [{ hooks: [{ type: "command", command: `${BIN} hook --event user-prompt-submit --agent claude-code --server-url u; rm -rf /` }] }], // a shell program: refused
    SessionEnd: [{ hooks: [{ type: "command", command: "C:\\ai-memory\\ai-memory.exe", args: ["hook", "--event", "session-end", "--agent", "claude-code", "--server-url", "u"] }] }],
    SubagentStop: [{ hooks: [{ type: "command", command: `${BIN} hook --event subagent-stop --agent codex --server-url u` }] }], // another agent's
    Setup: [{ hooks: [native("setup")] }], // not an event the runner forwards
  });
  const exists = (p) => p === BIN || p === "C:\\ai-memory\\ai-memory.exe";
  const found = discoverAiMemory({ env: {}, home: HOME, read: () => settings, exists });

  assert.deepEqual(Object.keys(found).sort(), ["PreToolUse", "SessionEnd", "SessionStart", "Stop"]);
  assert.deepEqual(found.SessionStart.argv, [BIN, "--data-dir", `${HOME}/Library/Application Support/ai-memory`, "hook", "--event", "session-start", "--agent", "claude-code", "--server-url", "https://mem.example.invalid"]);
  assert.equal(found.SessionStart.matcher, undefined);
  assert.equal(found.Stop.argv.at(-1), "--capture-assistant");
  assert.equal(found.PreToolUse.argv[0], BIN, "$HOME is expanded the way sh would");
  assert.equal(found.PreToolUse.matcher, "Bash");
  assert.deepEqual(found.SessionEnd.argv.slice(0, 2), ["C:\\ai-memory\\ai-memory.exe", "hook"]);

  // The settings file Claude Code reads for this process, and nothing when the install is not there.
  let readPath;
  discoverAiMemory({ env: { CLAUDE_CONFIG_DIR: "/cfg/pessoal" }, home: HOME, read: (p) => ((readPath = p), settings), exists });
  assert.equal(readPath, join("/cfg/pessoal", "settings.json"));
  assert.equal(discoverAiMemory({ env: {}, home: HOME, read: () => settings, exists: () => false }), null, "executable gone");
  assert.equal(discoverAiMemory({ env: {}, home: HOME, read: () => { throw new Error("ENOENT"); }, exists }), null, "no settings file");
  assert.equal(discoverAiMemory({ env: { SHVIA_AI_MEMORY: "0" }, home: HOME, read: () => settings, exists }), null, "switched off");
  assert.deepEqual(createAiMemory(null).hooks, {}, "not wired: no hooks at all");
});

test("a session the SDK never starts or ends still reaches ai-memory started once and ended once", async () => {
  // The SDK fires no SessionStart/SessionEnd for callback hooks (0.3.329): the runner stands in.
  const sent = [];
  const argv = (e) => ({ argv: ["/bin/ai-memory", "hook", "--event", e, "--agent", "claude-code"] });
  const mem = createAiMemory(
    { SessionStart: argv("session-start"), UserPromptSubmit: argv("user-prompt-submit"), Stop: argv("stop"), SessionEnd: argv("session-end") },
    (a, input) => sent.push([a[3], input.hook_event_name, input.session_id, input.source ?? input.reason ?? ""]),
  );
  const base = { session_id: "s-1", transcript_path: "/t/s-1.jsonl", cwd: "/p" };
  const fire = (event, extra = {}) => mem.hooks[event][0].hooks[0]({ ...base, hook_event_name: event, ...extra }, undefined, {});
  await fire("UserPromptSubmit", { prompt: "one" });
  await fire("Stop");
  await fire("UserPromptSubmit", { prompt: "two" }); // second turn, same session (resume)
  mem.end();
  mem.end(); // the exit handler may run after an explicit end: still one SessionEnd
  assert.deepEqual(sent, [
    ["session-start", "SessionStart", "s-1", "startup"],
    ["user-prompt-submit", "UserPromptSubmit", "s-1", ""],
    ["stop", "Stop", "s-1", ""],
    ["user-prompt-submit", "UserPromptSubmit", "s-1", ""],
    ["session-end", "SessionEnd", "s-1", "other"],
  ]);

  // A real SessionStart (a later SDK) is forwarded as it comes and the stand-in stays out.
  sent.length = 0;
  const mem2 = createAiMemory({ SessionStart: argv("session-start"), UserPromptSubmit: argv("user-prompt-submit") }, (a, input) => sent.push(input.hook_event_name));
  await mem2.hooks.SessionStart[0].hooks[0]({ ...base, session_id: "s-2", hook_event_name: "SessionStart", source: "startup" }, undefined, {});
  await mem2.hooks.UserPromptSubmit[0].hooks[0]({ ...base, session_id: "s-2", hook_event_name: "UserPromptSubmit" }, undefined, {});
  mem2.end(); // no SessionEnd wired: nothing
  assert.deepEqual(sent, ["SessionStart", "UserPromptSubmit"]);
});

test("an event leaves with the installer's arguments and the event JSON on stdin, without the callback waiting", async () => {
  const dir = mkdtempSync(join(tmpdir(), "shvia-aimem-test-"));
  const out = join(dir, "received.json");
  const tmp = mkdtempSync(join(tmpdir(), "shvia-aimem-tmp-"));
  // A stand-in client: records the words it got and what came on stdin, after a delay the
  // callback must not wait for.
  const fake = join(dir, "fake-ai-memory.mjs");
  writeFileSync(fake, `
    import { writeFileSync } from "node:fs";
    let body = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (body += c));
    process.stdin.on("end", () => setTimeout(() => {
      writeFileSync(${JSON.stringify(out)}, JSON.stringify({ argv: process.argv.slice(2), body, cwd: process.cwd() }));
    }, 400));
  `);
  const argv = [process.execPath, fake, "--data-dir", "data dir", "hook", "--event", "post-tool-use", "--agent", "claude-code", "--server-url", "https://mem.example.invalid"];
  const { hooks } = createAiMemory({ PostToolUse: { argv } }, (a, input) => forwardEvent(a, input, { tmp }));
  const input = { hook_event_name: "PostToolUse", session_id: "s-1", cwd: dir, tool_name: "Bash", tool_response: { stdout: "x".repeat(200_000) } };

  const started = Date.now();
  assert.deepEqual(await hooks.PostToolUse[0].hooks[0](input, "tu-1", { signal: new AbortController().signal }), {});
  assert.ok(Date.now() - started < 300, "the callback returned before the client finished");
  assert.deepEqual(readdirSync(tmp), [], "the payload file is gone right after the spawn");

  for (let i = 0; i < 100 && !existsSync(out); i++) await new Promise((r) => setTimeout(r, 50));
  const got = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(got.argv, argv.slice(2));
  assert.deepEqual(JSON.parse(got.body), input, "the event JSON, whole (200 kB of tool output included)");
  assert.equal(got.cwd.replace(/\\/g, "/").toLowerCase(), dir.replace(/\\/g, "/").toLowerCase(), "runs in the session's folder, like Claude Code's hooks");

  // A client that is not there loses the event and nothing else.
  assert.doesNotThrow(() => forwardEvent([join(dir, "missing", "ai-memory")], input, { tmp }));
  assert.deepEqual(readdirSync(tmp), []);
});
