/**
 * The REAL claude-runner and the REAL Agent SDK against a local stand-in for the Messages API that scripts the model.
 * Nothing leaves 127.0.0.1 and no tokens are spent. It is what the proofs use to measure what the SDK does with a call,
 * after the runner has decided about it.
 *
 * Needs `claude-runner/node_modules` (`npm ci` in claude-runner). Without it a proof prints NOT MEASURED and exits 0
 * locally, but exits 1 in CI (CI=true).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUNNER = join(RAIZ, "claude-runner", "claude-runner.mjs");

/** A Bash call as the model makes it. */
export const bash = (command, mais = {}) => ({ name: "Bash", input: { command, description: "proof", ...mais } });

export async function abrirEnsaio(nome) {
  if (!existsSync(join(RAIZ, "claude-runner", "node_modules", "@anthropic-ai", "claude-agent-sdk"))) {
    if (process.env.CI) { console.error("🔴 the runner's SDK is not installed in CI: run `npm ci` in claude-runner first"); process.exit(1); }
    console.log(`[${nome}] NOT MEASURED: claude-runner/node_modules is missing (npm ci in claude-runner). CI runs it.`);
    process.exit(0);
  }
  const base = realpathSync(mkdtempSync(join(tmpdir(), `shvia-${nome}-`)));
  for (const d of ["home", "config"]) mkdirSync(join(base, d));

  // ── the scripted model: turn n makes the calls of `roteiro[n - 1]`, one after the other ──────
  let roteiro = [];
  let ferramentas = [];
  let n = 0;
  function reply(body, block, stop) {
    const msg = { id: `msg_${++n}`, type: "message", role: "assistant", model: body.model || "stand-in",
      content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } };
    if (!body.stream) return { json: { ...msg, content: [block], stop_reason: stop, usage: { input_tokens: 5, output_tokens: 5 } } };
    const start = block.type === "text" ? { type: "text", text: "" } : { type: "tool_use", id: block.id, name: block.name, input: {} };
    const delta = block.type === "text"
      ? { type: "text_delta", text: block.text }
      : { type: "input_json_delta", partial_json: JSON.stringify(block.input) };
    return { sse: [
      { type: "message_start", message: msg },
      { type: "content_block_start", index: 0, content_block: start },
      { type: "content_block_delta", index: 0, delta },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: "message_stop" },
    ] };
  }
  const textOf = (m) => typeof m.content === "string" ? m.content
    : (m.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");

  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      let body = {};
      try { body = JSON.parse(raw || "{}"); } catch { /* not JSON: answered below as a side call */ }
      if (req.method !== "POST" || !req.url.startsWith("/v1/messages") || req.url.includes("count_tokens")) {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify(req.url.includes("count_tokens") ? { input_tokens: 5 } : {}));
      }
      let out;
      const agentLoop = Array.isArray(body.tools) && body.tools.some((t) => t.name === "Bash");
      if (!agentLoop) {
        out = reply(body, { type: "text", text: "ok" }, "end_turn");
      } else {
        ferramentas = body.tools.map((t) => t.name);
        // The turn is named by the last user message carrying a TURN-n marker; the step is how
        // many assistant messages came after it.
        const msgs = body.messages || [];
        let at = -1, turn = null;
        for (let i = msgs.length - 1; i >= 0 && !turn; i--) {
          const hit = msgs[i].role === "user" && textOf(msgs[i]).match(/TURN-(\d)/);
          if (hit) { at = i; turn = hit[1]; }
        }
        const step = msgs.slice(at + 1).filter((m) => m.role === "assistant").length;
        const chamada = turn ? roteiro[turn - 1]?.[step] : undefined;
        out = chamada
          ? reply(body, { type: "tool_use", id: `toolu_${turn}_${step}_${n}`, ...chamada }, "tool_use")
          : reply(body, { type: "text", text: "done" }, "end_turn");
      }
      if (out.json) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(out.json)); }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      for (const e of out.sse) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));

  return {
    base,
    /**
     * Runs the turns through the real runner. `responder(card, send)` is the person: true approves, and `send` writes another line to the
     * runner first. `antes` are lines sent before the first turn. `ferramentas`: what the model was offered.
     */
    rodar({ projeto, nivel, turnos, responder = () => true, antes = [], ambiente = {} }) {
      roteiro = turnos;
      const env = { ...process.env };
      delete env.ANTHROPIC_API_KEY;
      Object.assign(env, {
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`,
        ANTHROPIC_AUTH_TOKEN: "stand-in, not a credential",
        CLAUDE_CONFIG_DIR: join(base, "config"),
        HOME: join(base, "home"),
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
        DISABLE_AUTOUPDATER: "1",
        DISABLE_TELEMETRY: "1",
        DISABLE_ERROR_REPORTING: "1",
        ...ambiente,
      });
      const child = spawn(process.execPath, [RUNNER, "--cwd", projeto, "--aprovacao", nivel], { env, stdio: ["pipe", "pipe", "pipe"] });
      const send = (o) => child.stdin.write(JSON.stringify(o) + "\n");
      const cards = [], results = [], avisos = [];
      let turns = 0, buf = "", stderr = "";
      child.stderr.on("data", (d) => (stderr += d));
      return new Promise((resolve) => {
        const limit = setTimeout(() => child.kill("SIGKILL"), 900_000);
        child.stdout.on("data", (d) => {
          buf += d;
          for (let i; (i = buf.indexOf("\n")) >= 0;) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            let ev; try { ev = JSON.parse(line); } catch { continue; }
            if (ev.type === "gate_request") { cards.push(ev); send({ id: ev.id, decision: responder(ev, send) ? "approve" : "reject" }); }
            if (ev.type === "tool_result") results.push(String(ev.content).trim());
            if (ev.type === "warn") avisos.push(ev.message);
            if (ev.type === "error") results.push(`ERROR ${ev.message}`);
            if (ev.type === "turn_done") send(++turns < turnos.length ? { type: "user", text: `TURN-${turns + 1}` } : { type: "exit" });
          }
        });
        child.on("exit", () => { clearTimeout(limit); resolve({ cards, results, avisos, turns, stderr, ferramentas }); });
        antes.forEach(send);
        send({ type: "user", text: "TURN-1" });
      });
    },
    fechar() {
      server.close();
      // Cleanup is not the measurement, and must never be the verdict. In CI on 24/09/2026 (#71)
      // this rmSync threw ENOTEMPTY — an entry appeared in `base` while it was being removed — and
      // the proof died before printing anything. The cause is NOT known: 10 measured local runs
      // passed, and no process with `base` in its environment was alive after the runner exited
      // (probed at 0, 50, 200 and 1000 ms). So it retries, and a leftover directory is reported.
      try {
        rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch (e) {
        console.warn(`[${nome}] temporary directory left behind: ${base} (${e.code ?? e.message})`);
      }
    },
  };
}
