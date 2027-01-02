import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";

/**
 * The app-server dying on its own must end the runner (1.6.17).
 *
 * Until then nothing listened for the child's exit: a pending request waited for an answer that
 * could not come, and the page sat on "working" forever. Each case runs with a 5 s timeout, so a
 * hang is a FAILURE here, not a skip. The fake app-server follows `catalogue.test.mjs`.
 */
function rodar(corpoDoFalso, args, input, interpreter = process.execPath) {
  const dir = mkdtempSync(join(tmpdir(), "shvia-ciclo-"));
  try {
    const fake = join(dir, "codex");
    writeFileSync(fake, `#!${interpreter}\n${corpoDoFalso}\n`, { mode: 0o755 });
    return spawnSync(process.execPath, [new URL("./codex-runner.mjs", import.meta.url).pathname, ...args, "--cwd", dir], {
      env: { ...process.env, SHVIA_CODEX_BIN: fake }, input, encoding: "utf8", timeout: 5000,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function erros(run) {
  return run.stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.type === "error");
}

test("an app-server that dies before answering `initialize` ends the runner with an error", () => {
  const run = rodar("process.exit(3);", []);
  assert.equal(run.error, undefined, "the runner hung waiting for an answer from a dead process");
  assert.equal(run.status, 1);
  assert.ok(erros(run).some((e) => /encerrou/.test(e.message)), run.stdout);
});

// A shell is gone before the runner writes `initialize`; Node, above, usually is not. The write then
// failed with EPIPE and the runner left without a word.
test("an app-server already gone when `initialize` is written is reported too", () => {
  for (const args of [[], ["--modelos"], ["--uso"]]) {
    const run = rodar("exit 3", args, undefined, "/bin/sh");
    assert.equal(run.status, 1);
    assert.match(run.stdout, /encerrou sem aviso \(código 3\)/, `${args}: ${run.stderr}`);
  }
});

// One that closes its stdin and stays must not leave the runner waiting for an answer.
test("an app-server that closes its stdin and stays ends the runner with an error", () => {
  const run = rodar("exec 0<&-; exec sleep 30", [], undefined, "/bin/sh");
  assert.equal(run.error, undefined, "the runner hung waiting for an answer");
  assert.equal(run.status, 1);
  assert.match(run.stdout, /encerrou sem aviso/);
});

// In `--modelos` the failure is the `erro` line — the only error line the desktop reads in that mode
// (1.16.2); a `type: "error"` there was dropped and read as "update the runner".
test("an app-server that dies mid-request, after the handshake, ends the runner too", () => {
  const run = rodar(`
const rl = require("node:readline").createInterface({ input: process.stdin });
rl.on("line", (l) => {
  const q = JSON.parse(l);
  if (q.method === "initialize") console.log(JSON.stringify({ id: q.id, result: {} }));
  else process.exit(3);
});`, ["--modelos"]);
  assert.equal(run.error, undefined, "the runner hung on the request the dead process never answered");
  assert.equal(run.status, 1);
  const linhas = run.stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(linhas.some((l) => /encerrou/.test(l.erro ?? "")), run.stdout);
  assert.equal(erros(run).length, 0, "a `type: error` line is not one the desktop reads in --modelos mode");
});

test("a rejected turn/start releases the queue without waiting for a turn that never started", () => {
  const run = rodar(`
const rl = require("node:readline").createInterface({ input: process.stdin });
const out = (o) => console.log(JSON.stringify(o));
let turns = 0;
rl.on("line", (l) => {
  const q = JSON.parse(l);
  if (q.method === "initialize") return out({ id: q.id, result: {} });
  if (q.method === "command/exec") {
    const control = JSON.stringify(q.params.command).includes("shvia-sandbox-controle");
    return out({ id: q.id, result: { exitCode: control ? 0 : 2, stdout: "", stderr: "" } });
  }
  if (q.method === "thread/start") return out({ id: q.id, result: { thread: { id: "t1" } } });
  if (q.method === "turn/start") {
    if (++turns === 1) return out({ id: q.id, error: { code: -32600, message: "turn/start refused" } });
    out({ id: q.id, result: { turn: { id: "u2" } } });
    setImmediate(() => {
      out({ method: "item/agentMessage/delta", params: { delta: q.params.input[0].text } });
      out({ method: "turn/completed", params: { threadId: "t1", turn: { id: "u2", status: "completed" } } });
    });
  }
});`, [], '{"type":"user","text":"first"}\n{"type":"user","text":"second"}\n');
  assert.equal(run.error, undefined, `the runner hung after turn/start was refused: ${run.stdout}`);
  assert.equal(run.status, 0, run.stderr);
  const events = run.stdout.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.deepEqual(erros(run).map((e) => e.message), ["turn/start refused"]);
  assert.equal(events.filter((e) => e.type === "turn_done").length, 2, "both host messages must finish");
  assert.deepEqual(events.filter((e) => e.type === "text").map((e) => e.delta), ["second"],
    "the rejected message must not run, and the queued message must still reach the server");
  assert.ok(events.findIndex((e) => e.type === "turn_done") < events.findIndex((e) => e.type === "text"),
    "the rejected turn must finish before the queued turn runs");
});

test("Codex warns once per turn and clears plan evidence on every retry", () => {
  const run = rodar(`
const out = o => console.log(JSON.stringify(o));
require("node:readline").createInterface({input:process.stdin}).on("line", line => {
  const q = JSON.parse(line);
  const reply = result => out({id:q.id, result});
  if (q.method === "initialize") return reply({});
  if (q.method === "command/exec") return reply({
    exitCode: JSON.stringify(q.params.command).includes("shvia-sandbox-controle") ? 0 : 2
  });
  const threadId = "main";
  if (q.method === "thread/start") return reply({thread:{id:threadId}});
  if (q.method !== "turn/start") return;
  const turnId = q.params.input[0].text;
  // The first error already closed the first turn. Its completion arrives
  // after another request but before that request gets its own turn ID.
  if (turnId === "billing") out({method:"turn/completed",params:{threadId,turn:{
    id:"plan",status:"failed",error:{message:"stale",codexErrorInfo:"usageLimitExceeded"}
  }}});
  if (turnId === "completed") out({method:"turn/completed",params:{threadId,turn:{id:"old",status:"completed"}}});
  reply({turn:{id:turnId}});
  const error = {message:turnId, codexErrorInfo:"usageLimitExceeded"};
  const limits = () => out({method:"account/rateLimits/updated",params:{rateLimits:{
    limitId:"codex", rateLimitReachedType:turnId === "credits" ? "workspace_owner_credits_depleted" : "rate_limit_reached"
  }}});
  if (turnId !== "billing") limits();
  if (turnId.startsWith("retry")) {
    for (let i = 1; i <= 10; i++) {
      if (i === 10) limits();
      out({method:"error",params:{threadId,turnId,willRetry:true,error:{message:turnId + " " + i}}});
    }
  }
  if (turnId === "switch") out({method:"account/updated",params:{}});
  if (turnId !== "completed") out({method:"error",params:{threadId,turnId,willRetry:false,error}});
  if (turnId !== "plan") out({method:"turn/completed",params:{threadId,turn:{id:turnId,status:"failed",error}}});
});`, [], ["plan", "billing", "credits", "retry", "retry2", "switch", "completed"].map(text => JSON.stringify({type:"user", text}) + "\n").join(""));
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(erros(run).map(e => [e.message, e.interruption?.kind]), [
    ["plan", "plan_limit"], ["billing", undefined], ["credits", undefined],
    ["retry", undefined], ["retry2", undefined], ["switch", undefined], ["completed", "plan_limit"],
  ]);
  const events = run.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(events.filter(e => e.type === "warn").map(e => [e.message, e.interruption?.kind]), [
    ["retry 1", "provider_retry"], ["retry2 1", "provider_retry"],
  ]);
  assert.equal(events.filter(e => e.type === "turn_done").length, 7);
});

// Codex numbers its requests from 0 and waits for that same number. The card travels to the host as text.
test("the first request reaches the host under a text id, and Codex gets its own number back", async () => {
  const dir = mkdtempSync(join(tmpdir(), "shvia-gate-"));
  const fake = join(dir, "codex");
  writeFileSync(fake, `#!${process.execPath}
const out = (o) => console.log(JSON.stringify(o));
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
  const q = JSON.parse(line);
  if (q.method === "initialize") return out({ id: q.id, result: {} });
  if (q.method === "command/exec") return out({ id: q.id, result: {
    exitCode: JSON.stringify(q.params.command).includes("shvia-sandbox-controle") ? 0 : 2 } });
  if (q.method === "thread/start") return out({ id: q.id, result: { thread: { id: "t1" } } });
  if (q.method === "turn/start") {
    out({ id: q.id, result: { turn: { id: "u1" } } });
    out({ method: "item/started", params: { threadId: "t1", turnId: "u1", item: {
      type: "fileChange", id: "call_1", status: "inProgress", changes: [{ path: "/srv/a.conf", kind: { type: "add" }, diff: "" }] } } });
    return out({ id: 0, method: "item/fileChange/requestApproval", params: { threadId: "t1", turnId: "u1", itemId: "call_1" } });
  }
  if (q.result?.decision) {
    out({ method: "item/agentMessage/delta", params: { delta: JSON.stringify([q.id, q.result.decision]) } });
    out({ method: "turn/completed", params: { threadId: "t1", turn: { id: "u1", status: "completed" } } });
  }
});
`, { mode: 0o755 });
  const run = spawn(process.execPath, [new URL("./codex-runner.mjs", import.meta.url).pathname, "--cwd", dir], {
    env: { ...process.env, SHVIA_CODEX_BIN: fake }, stdio: ["pipe", "pipe", "ignore"], timeout: 8000,
  });
  try {
    const events = [];
    run.stdin.write('{"type":"user","text":"go"}\n');
    for await (const line of createInterface({ input: run.stdout })) {
      const event = JSON.parse(line);
      events.push(event);
      if (event.type === "gate_request") run.stdin.end(JSON.stringify({ id: event.id, decision: "approve" }) + "\n");
    }
    assert.deepEqual(events.filter((e) => e.type === "gate_request"), [{
      type: "gate_request", id: "0", tool_call_id: "call_1", policy: "always", scope: "Edit",
      preview: { kind: "command", command: "apply file changes", why: "/srv/a.conf" },
    }]);
    assert.deepEqual(events.filter((e) => e.type === "text").map((e) => e.delta), ['[0,"accept"]']);
  } finally {
    run.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
