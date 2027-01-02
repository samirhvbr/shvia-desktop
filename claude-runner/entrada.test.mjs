import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/**
 * A host line that is valid JSON but not an object — `null` — must not kill a runner (1.6.18).
 *
 * Both runners act on import, and Codex wires the host reader only after its sandbox probe.
 * This shared source check guards one decision. In each host
 * reader the object check sits between `JSON.parse` and the first use of `msg`.
 */
const LEITORES = [
  ["claude-runner/claude-runner.mjs", 'rl.on("line"', "msg.type"],
  ["codex-runner/codex-runner.mjs", "function ligarEntradaDoHost", "ehDecisao(msg)"],
];

test("each host reader rejects a non-object line before touching it", () => {
  const guarda = ["typeof msg !== ", '"object"'].join("");
  for (const [arquivo, inicio, uso] of LEITORES) {
    const fonte = readFileSync(new URL(`../${arquivo}`, import.meta.url), "utf8");
    const a = fonte.indexOf(inicio);
    assert.ok(a >= 0, `${arquivo}: the host reader moved — update this ruler`);
    const parse = fonte.indexOf("JSON.parse(", a);
    const g = fonte.indexOf(guarda, parse);
    const u = fonte.indexOf(uso, parse);
    assert.ok(parse > a && g > parse && g < u, `${arquivo}: \`${uso}\` is reached before the object check`);
  }
});

// Stand in for the SDK only. Each word in the prompt requests a tool on the same turn.
// Report what the runner's real hook returned without ever running a tool.
async function* query({ prompt, options }) {
  if (options.permissionMode !== "default") throw new Error("Unexpected SDK permission mode");
  const inputs = { Bash: { command: "npm test" }, Read: { file_path: ".env" } };
  for (const [index, name] of prompt.split(" ").entries()) {
    const result = await options.hooks.PreToolUse[0].hooks[0]({
      tool_name: name, tool_input: inputs[name], tool_use_id: "call-" + index,
    });
    const text = result.hookSpecificOutput.permissionDecision;
    yield { type: "assistant", message: { content: [{ type: "text", text }] } };
  }
  yield { type: "result", subtype: "success" };
}

function openClaude(t, level, sdkQuery = query) {
  const home = mkdtempSync(join(tmpdir(), "claude-approval-"));
  const sdk = join(home, "node_modules", "@anthropic-ai", "claude-agent-sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "package.json"), JSON.stringify({ type: "module", main: "index.mjs" }));
  writeFileSync(join(sdk, "index.mjs"), "export " + sdkQuery.toString());
  for (const file of readdirSync(new URL("./", import.meta.url))) {
    if (file.endsWith(".mjs") && !file.endsWith(".test.mjs")) {
      copyFileSync(new URL(file, import.meta.url), join(home, file));
    }
  }
  const child = spawn(process.execPath, ["claude-runner.mjs", "--cwd", home, "--aprovacao", level], {
    cwd: home, env: { HOME: home, USERPROFILE: home, SHVIA_AI_MEMORY: "0", SHVIA_SANDBOX: "off" },
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, "exit");
    }
    rmSync(home, { recursive: true, force: true });
  });
  let stderr = "";
  child.stderr.on("data", chunk => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = msg => child.stdin.write(JSON.stringify(msg) + "\n");
  // Read in order so an unexpected acknowledgment or a prematurely resolved card fails the test.
  async function next(type) {
    const { value, done } = await lines.next();
    assert.ok(!done, "Runner closed. " + stderr);
    const event = JSON.parse(value);
    assert.equal(event.type, type, value);
    return event;
  }
  async function gate(id, policy) {
    const event = await next("gate_request");
    assert.equal(event.id, id);
    assert.equal(event.policy, policy);
  }
  async function applied(ticket, level) {
    assert.deepEqual(await next("__approval_applied"), { type: "__approval_applied", ticket, level });
  }
  const verdict = async expected => assert.equal((await next("text")).delta, expected);
  async function done() {
    await next("usage");
    await next("turn_done");
  }
  return { send, next, gate, applied, verdict, done };
}

test("ten Claude retries produce one warning in each of two turns", { timeout: 10000 }, async t => {
  const { send, next, done } = openClaude(t, "manual", async function* query() {
    for (let i = 0; i < 10; i++) {
      yield { type: "system", subtype: "api_retry", usage_limit: { rate_limit_type: "five_hour", resets_at: 1800000000 + i } };
    }
    yield { type: "result", subtype: "success" };
  });
  for (const text of ["first", "second"]) {
    send({ type: "user", text });
    assert.deepEqual((await next("warn")).interruption, {
      kind: "provider_retry", engine: "claude", window: "five_hour", resets_at: new Date(1800000000000).toISOString(),
    });
    await done();
  }
});

test("live approval changes the next tool in both directions and leaves open cards pending", { timeout: 10000 }, async t => {
  const { send, gate, applied, verdict, done } = openClaude(t, "auto");
  send({ type: "user", text: "Bash Read Bash Bash" });
  await verdict("allow");
  await gate("call-1", "always");
  send({ type: "approval", level: "manual", ticket: "one", id: "call-1", decision: "approve" });
  await applied("one", "manual");
  send({ id: "call-1", decision: "reject" });
  await verdict("deny");
  await gate("call-2", "confirm");
  send({ type: "approval", level: "auto", ticket: "two", id: "call-2", decision: "approve" });
  await applied("two", "auto");
  send({ id: "call-2", decision: "reject" });
  await verdict("deny");
  await verdict("allow");
  await done();
});

test("Full uses Auto while preserving mandatory cards and plan restrictions", { timeout: 10000 }, async t => {
  const { send, gate, applied, verdict, done } = openClaude(t, "manual");
  send({ type: "approval", level: "full", ticket: "full" });
  await applied("full", "auto");
  send({ type: "user", text: "Bash Read" });
  await verdict("allow");
  await gate("call-1", "always");
  send({ id: "call-1", decision: "reject" });
  await verdict("deny");
  await done();
  send({ type: "user", text: "Bash", plano: true });
  await verdict("deny");
  await done();
});

test("only valid tickets get an acknowledgment and unknown or missing levels revert to Manual", { timeout: 10000 }, async t => {
  const { send, gate, applied, verdict, done } = openClaude(t, "manual");
  for (const level of ["unknown", undefined]) {
    for (const ticket of [undefined, 42, "", "x".repeat(65)]) {
      send({ type: "approval", level: "auto", ticket });
    }
    send({ type: "user", text: "Bash" });
    await verdict("allow");
    await done();
    send({ type: "approval", level, ticket: "fallback" });
    await applied("fallback", "manual");
    send({ type: "user", text: "Bash" });
    await gate("call-0", "confirm");
    send({ id: "call-0", decision: "reject" });
    await verdict("deny");
    await done();
  }
});

test("a failed Claude result followed by an SDK exception ends the turn once", t => {
  const dir = mkdtempSync(join(tmpdir(), "claude-result-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of readdirSync(new URL("./", import.meta.url))) {
    if (file.endsWith(".mjs") && !file.endsWith(".test.mjs")) {
      copyFileSync(new URL(file, import.meta.url), join(dir, file));
    }
  }
  const sdk = join(dir, "node_modules", "@anthropic-ai", "claude-agent-sdk");
  mkdirSync(sdk, { recursive: true });
  writeFileSync(join(sdk, "package.json"), JSON.stringify({ type: "module", main: "index.mjs" }));
  writeFileSync(join(sdk, "index.mjs"), `
    export async function* query() {
      yield { type: "assistant", error: "rate_limit" };
      yield { type: "result", subtype: "success", is_error: true, result: "Server busy" };
      throw new Error("Claude Code returned an error result: Server busy");
    }
  `);
  const result = spawnSync(process.execPath, ["claude-runner.mjs", "--cwd", dir], {
    cwd: dir, input: '{"type":"user","text":"Example"}\n', encoding: "utf8", timeout: 5000,
    env: { HOME: dir, USERPROFILE: dir, SHVIA_AI_MEMORY: "0" },
  });
  assert.equal(result.status, 0, result.stderr);
  const events = result.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(events.filter(e => ["error", "turn_done"].includes(e.type)), [
    { type: "error", message: "Server busy" }, { type: "turn_done" },
  ]);
});

test("Claude forwards each SDK verdict without interpreting the printed text", { timeout: 10000 }, async t => {
  const { send, next, done } = openClaude(t, "manual", async function* query() {
    yield { type: "user", message: { content: [
      { type: "tool_result", tool_use_id: "ok", content: "Exit code 1", is_error: false },
      { type: "tool_result", tool_use_id: "failed", content: "Permission denied", is_error: true },
      { type: "tool_result", tool_use_id: "unknown", content: "Exit code 7" },
    ] } };
    yield { type: "result", subtype: "success" };
  });
  send({ type: "user", text: "run" });
  for (const [id, content, is_error] of [["ok", "Exit code 1", false], ["failed", "Permission denied", true], ["unknown", "Exit code 7"]]) {
    assert.deepEqual(await next("tool_result"), {
      type: "tool_result", id, name: "", content, bytes: Buffer.byteLength(content),
      ...(is_error === undefined ? {} : { is_error }),
    });
  }
  await done();
});
