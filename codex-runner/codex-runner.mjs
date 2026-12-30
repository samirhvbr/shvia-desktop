#!/usr/bin/env node
// codex-runner.mjs — the "Codex (ChatGPT subscription)" engine for SHVIA's Code mode.
//
// Drives `codex app-server --stdio` and speaks EXACTLY the same NDJSON protocol as
// `anna` (SHVIA-CODE/docs/embedding.md) and `claude-runner`. That is what makes it
// drop-in behind `code_bridge.rs`: the bridge and the Code-mode cards do not change,
// only who produces the NDJSON.
//
// AUTH: the credentials `codex login` stored (ChatGPT Go/Plus/Pro subscription).
// This runner never embeds a login and never sets `OPENAI_API_KEY` — the same
// stance the Claude runner takes, and for the same reason: an API key would
// silently move the user from their subscription to pay-per-token.
//
// ## Why app-server and not `codex exec --json`
//
// Measured on 09/09/2026. `codex exec` has no per-action approval: it takes one
// sandbox policy up front (`read-only` | `workspace-write` | `danger-full-access`)
// and the only mention of confirmation in its help is the flag that SKIPS it. An
// engine built on it would emit no `gate_request`, the approval pill would be
// decorative, and "nothing runs or writes without the dev seeing it" would quietly
// stop being true for one engine. A control that looks like it works is the worst
// outcome available.
//
// `codex app-server` carries the blocking approval requests instead
// (`item/commandExecution/requestApproval`, `item/fileChange/requestApproval`), so
// the SHVIA card stays the single source of permission truth. The cost is that the
// interface is marked `[experimental]` by OpenAI — accepted deliberately, because
// the alternative is an engine that lies.
//
// ## Contract (embedding.md)
//   Host → runner (stdin, one JSON line per message):
//     {"type":"user","text":"..."}                        starts a turn
//     {"type":"steer","text":"..."}                       steers the turn in flight (1.11.0)
//     {"type":"exit"}                                     shuts down
//     {"id":"...","decision":"approve"|"always"|"reject"} answers a gate_request
//   runner → Host (stdout):
//     {"type":"model","model","server"}
//     {"type":"text","delta"}
//     {"type":"tool_call","id","name","arguments"}
//     {"type":"tool_result","id","name","bytes","content"}
//     {"type":"gate_request","id","scope","policy","preview"}   (BLOCKS)
//     {"type":"usage","tokens","cost","estimated"}
//     {"type":"steer_applied","text"}                   the steer went into the turn in flight
//     {"type":"steer_deferred","text"}                  it could not: the host decides (sends it next)
//     {"type":"turn_done"} | {"type":"error"|"warn","message"}

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import * as readline from "node:readline";
import { validarPayload } from "./esquema.mjs";
// What differs per OS (1.6.58): how `codex` is started, and the commands of the sandbox proof.
import { comandosDaProva, resolverCodex } from "./plataforma.mjs";
// 🔴 IMPORTADO do motor vizinho, nunca copiado. A lista de segredos é a mesma nos dois
// motores porque é a MESMA lista — duas cópias divergem no dia em que alguém acrescenta
// um padrão a uma delas, e a que fica para trás segue verde sem proteger nada.
import { caminhoProibido } from "../claude-runner/politica.mjs";
import { accountKey, boundedRead, codexMarker, codexWindows, continuation, renewal } from "../claude-runner/quota.mjs";
import {
  PEDIDOS_QUE_BLOQUEIAM,
  decisaoParaResposta,
  ehDecisao,
  lerSandboxExterno,
  MOTIVO_SEM_PLANO_EXTERNO,
  pedidoParaGate,
  POLITICA,
  POLITICA_EXTERNA,
  SANDBOX_EXTERNO_DO_TURNO,
  traduzirNotificacao,
  sandboxDoTurno,
} from "./protocolo.mjs";

// ---------------------------------------------------------------- NDJSON output
function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

// ------------------------------------------------------------------- arguments
function argOf(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : undefined;
}

// `--version` answers and EXITS. Without it `engine_status()` on the desktop runs
// the runner with that flag, it comes up in host mode, gets EOF on stdin and
// leaves — handing the bridge start-up NDJSON that would be displayed as if it
// were the version. The Claude runner learned this the hard way; a probe that
// answers anything is worse than one that does not answer, because "found but
// silent" is a state the desktop already knows how to label.
if (process.argv.includes("--version")) {
  const { readFileSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  let v = "0.0.0";
  try {
    const raiz = dirname(fileURLToPath(import.meta.url));
    v = JSON.parse(readFileSync(resolve(raiz, "package.json"), "utf8")).version ?? v;
  } catch { /* keeps the default: the version is a nicety, the probe is not */ }
  process.stdout.write(v + "\n");
  process.exit(0);
}

// `--codex-version` prints the version of the `codex` THIS runner would start (bare, as in
// `0.164.0`), then exits; nothing printed and exit 1 when that `codex` does not answer. The
// desktop's About dialog asks the runner instead of looking for `codex` itself, because only
// `resolverCodex` knows the answer: `SHVIA_CODEX_BIN`, the install dirs outside the app's PATH,
// and on Windows `node codex.js` behind the npm shim. Like `--version`, nothing else starts.
if (process.argv.includes("--codex-version")) {
  const { spawnSync } = await import("node:child_process");
  const alvo = resolverCodex({ existe: existsSync, listar: readdirSync });
  const r = spawnSync(alvo.comando, [...alvo.prefixo, "--version"], {
    encoding: "utf8",
    timeout: 8000,
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  // `codex --version` answers `codex-cli 0.164.0`: the last word is the version.
  const v = r.status === 0 ? String(r.stdout ?? "").trim().split(/\s+/).pop() ?? "" : "";
  if (!/^\d+\.\d+/.test(v)) process.exit(1);
  process.stdout.write(v + "\n");
  process.exit(0);
}

// `--atualizar-codex` brings the `codex` THIS runner starts up to date through the manager that installed it
// (Homebrew or npm), prints one JSON line and exits (`atualizar.mjs`, 1.44.0). The desktop asks it once a day.
if (process.argv.includes("--atualizar-codex")) {
  const { spawnSync } = await import("node:child_process");
  const { realpathSync } = await import("node:fs");
  const { atualizarCodex } = await import("./atualizar.mjs");
  const alvo = resolverCodex({ existe: existsSync, listar: readdirSync });
  const rodar = (cmd, args, timeout) => spawnSync(cmd, args, {
    encoding: "utf8",
    timeout,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    // A `.cmd` (npm on Windows) does not start without a shell since Node 20.12.2.
    shell: process.platform === "win32" && /\.cmd$/i.test(cmd),
    env: { ...process.env, HOMEBREW_NO_ENV_HINTS: "1", NO_UPDATE_NOTIFIER: "1" },
  });
  const linha = atualizarCodex({
    versao: () => {
      const r = rodar(alvo.comando, [...alvo.prefixo, "--version"], 8000);
      const v = r.status === 0 ? String(r.stdout ?? "").trim().split(/\s+/).pop() ?? "" : "";
      return /^\d+\.\d+/.test(v) ? v : "";
    },
    caminhoReal: () => {
      // The npm shim on Windows: the runner starts `node codex.js`, whose path names the install.
      const bruto = alvo.prefixo[0] ?? alvo.comando;
      const achado = path.isAbsolute(bruto)
        ? bruto
        : String(process.env.PATH ?? "").split(path.delimiter).filter(Boolean)
          .map((d) => path.join(d, bruto)).find((f) => existsSync(f)) ?? "";
      try { return achado ? realpathSync(achado) : ""; } catch { return achado; }
    },
    ultimaNoNpm: () => {
      const npm = process.platform === "win32" ? "npm.cmd" : "npm";
      const r = rodar(npm, ["view", "@openai/codex", "version"], 30_000);
      const v = r.status === 0 ? String(r.stdout ?? "").trim() : "";
      return /^\d+\.\d+\.\d+$/.test(v) ? v : "";
    },
    rodar: (cmd, args) => {
      const r = rodar(cmd, args, 15 * 60_000);
      return { ok: r.status === 0, saida: `${r.stdout ?? ""}\n${r.stderr ?? ""}${r.error ? `\n${r.error.message}` : ""}` };
    },
    existe: existsSync,
  });
  process.stdout.write(JSON.stringify(linha) + "\n");
  process.exit(0);
}

const PROJECT_DIR = argOf("--cwd") || process.cwd();
const MODEL = argOf("--model");
const EFFORT = argOf("--effort");
const listModels = process.argv.includes("--modelos");
const catalogueTimeout = listModels ? setTimeout(() => {
  emit({ erro: "Tempo esgotado ao consultar modelos do Codex." });
  encerrar(1);
}, 20000) : null;
// `--uso`: the account's plan limits for the Usage tab (see `uso.mjs`), then exit. Like the
// catalogue, a control request: no thread, no turn, no sandbox probe.
const lerUso = process.argv.includes("--uso");
const usoTimeout = lerUso ? setTimeout(() => {
  emit({ erro: "Tempo esgotado ao ler o uso do Codex." });
  encerrar(1);
}, 20000) : null;
// `--aprovacao` is accepted and IGNORED, on purpose: the bridge passes it to every
// engine, and refusing to start over a flag that cannot change anything would break
// the spawn for no gain. The engine has one policy; see POLITICA for why.
// 🔴 EXTERNAL SANDBOX (1.28.0, see `POLITICA_EXTERNA` in protocolo.mjs): a host whose container is the
// boundary declares it with `SHVIA_CODEX_SANDBOX_EXTERNO=<a directory it guarantees read-only>`. Codex's own
// sandbox (bubblewrap) cannot run inside such a container, and the proof below measures the host's guarantee
// instead. Unset, nothing here changes.
const EXTERNO = lerSandboxExterno(process.env);
// The read-only directory of a valid declaration, or null (mode off, or a declaration the proof will refuse).
const EXTERNO_FORA = EXTERNO && !EXTERNO.erro ? EXTERNO.fora : null;
const { askForApproval, sandboxMode } = EXTERNO_FORA ? POLITICA_EXTERNA : POLITICA;

// ------------------------------------------------------- the app-server child
// On Windows the npm `codex` is a `.cmd` that Node cannot spawn without a shell; `resolverCodex`
// turns it into `node <codex.js>` (plataforma.mjs). Elsewhere this is `codex`, as it was.
const lancarCodex = resolverCodex({ existe: existsSync, listar: readdirSync });
// A `codex` found by absolute path may be an npm script (`#!/usr/bin/env node`): its own directory
// goes first on the child's PATH so the `node` beside it is the one the shebang finds, even when
// the PATH this runner got was the minimal one.
const envDoCodex = path.isAbsolute(lancarCodex.comando) && process.platform !== "win32"
  ? { ...process.env, PATH: [path.dirname(lancarCodex.comando), process.env.PATH].filter(Boolean).join(":") }
  : process.env;
const child = spawn(lancarCodex.comando, [...lancarCodex.prefixo, "app-server", "--stdio"], {
  cwd: PROJECT_DIR,
  stdio: ["pipe", "pipe", "pipe"],
  env: envDoCodex,
});

child.on("error", (e) => {
  // `não encontrado` in the message is what the bridge already matches on to fall
  // back to the gateway engine — same wording as the Claude runner, on purpose.
  const mensagem = `codex não encontrado no PATH (${e.code ?? e.message}).`;
  // In `--modelos` mode the only line the desktop reads is `modelos` or `erro`: a `type: "error"`
  // line was dropped and the person saw "Atualize o codex-runner" for a runner that was current.
  emit(listModels || lerUso ? { erro: mensagem } : { type: "error", message: mensagem });
  process.exit(1);
});

// The app-server logs to stderr. It is diagnostics, not protocol — forwarding it
// as `warn` would put Rust log lines in the user's timeline.
child.stderr.on("data", (d) => process.stderr.write(d));

// ------------------------------------------------------- JSON-RPC over stdio
//
// Newline-delimited, no `Content-Length` framing. Measured on 09/09/2026 by
// sending one `initialize` line and reading the answer back — not assumed from
// the LSP family, which frames with headers and would have hung here forever.
let proximoId = 1;
const pendentes = new Map(); // our request id → resolve
// Requests whose refusal is an expected answer, not a failure: the id → true. A refused
// `turn/steer` (the turn ended a moment ago, or it is a review/compact turn) must NOT reach the
// page as `error` — the bridge reads `error` as "the turn is over", and the turn may be fine.
const silenciosos = new Set();

function pedir(method, params, { silencioso = false } = {}) {
  // 🔴 The payload is checked against Codex's OWN schema before it leaves. On its
  // first run this caught `sandboxMode` in `thread/start` — a field that does not
  // exist (it is `sandbox`), which the server had been ignoring in silence since the
  // first line of this runner. The policy I believed I was setting was never set;
  // what I measured was Codex's default. A wrong field does not fail, it is
  // DISCARDED, and that is exactly the failure this guard exists for.
  const problemas = validarPayload(method, params);
  if (problemas.length) {
    emit({ type: "error", message: `payload inválido em ${method}: ${problemas.join("; ")}` });
    throw new Error(`payload inválido em ${method}`);
  }
  const id = proximoId++;
  if (silencioso) silenciosos.add(id);
  const linha = JSON.stringify({ jsonrpc: "2.0", id, method, params });
  if (process.env.SHVIA_CODEX_DEBUG) process.stderr.write("[->] " + linha + "\n");
  child.stdin.write(linha + "\n");
  return new Promise((resolve) => pendentes.set(id, resolve));
}
function responder(id, result) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
}

// ------------------------------------------------------------- pending gates
// JSON-RPC id of a blocking request → the function that answers it. Same shape as
// the Claude runner's `pendingGates`, so the host side of the contract is identical.
const gatesPendentes = new Map();

// ------------------------------------------------------------------ the turn
let threadId = null;
let ocupado = false;
// The id of the turn in flight, from `turn/start`'s answer. `turn/steer` needs it as
// `expectedTurnId`: the server refuses a steer aimed at a turn that is no longer the active
// one, which is what keeps a late correction from landing in the NEXT turn.
let turnoAtual = null;
// Settles when the turn in flight has an id, or ended without one. A steer typed right after the
// message reaches the runner before `turn/start` has answered; without this wait it would find no
// id and be deferred — the turn it was meant for was already running.
let turnoIdentificado = null;
let avisarTurno = null;
// Resolves when `turn/completed` arrives. 🔴 It exists because `turn/start`
// ANSWERS IMMEDIATELY — it is an ack that the turn was accepted, not the end of
// it. The first smoke run proved it: the runner emitted `model`, awaited
// `turn/start`, saw it resolve, considered the turn finished and exited before a
// single token streamed. In pipe mode (stdin already at EOF) that means one line
// of output and a clean exit code — a failure that looks like success.
let fimDoTurno = null;
let turnRateLimits = null;
let stdinFechado = false;
const fila = [];

// 🔴 The app-server dying on its own (crash, OOM, killed) must END the runner. Until
// 1.6.17 only `error` (spawn failure) was handled: every pending request waited for an
// answer that could not come, `turn/completed` never arrived, and the page sat on
// "working" forever — at startup, too, stuck on `initialize`. `encerrar` sets
// `encerrando` first, so our own shutdown is not reported as a crash.
let encerrando = false;
child.on("exit", (code, signal) => {
  if (encerrando) return;
  const mensagem = `o app-server do Codex encerrou sem aviso (${signal ?? `código ${code}`}).`;
  emit(listModels || lerUso ? { erro: mensagem } : { type: "error", message: mensagem });
  if (fimDoTurno) emit({ type: "turn_done" });
  encerrar(1);
});

// The thread's own sandbox, as `thread/start` reported it: what a turn after a PLAN turn
// puts back (see `sandboxDoTurno`). And whether the last turn was a plan one.
let politicaDaThread = null;
let ultimoFoiPlano = false;
const quotaEnabled = !!MODEL && !EXTERNO_FORA && process.argv.includes("--quota-new-turn");
let restored, rejectedTurn, confirmedThread = false, policyChanged = false;
const quiet = { silencioso: true };
async function account() {
  return (await boundedRead(() => pedir("account/read", { refreshToken: false }, quiet)))?.account;
}
async function readThread(session) {
  return (await boundedRead(() => pedir("thread/read", { threadId: session, includeTurns: true }, quiet)))?.thread;
}
// A single portable policy can be checked again after a restart. The page's
// level describes its cards, while Codex can write inside the sandbox directly.
function confirmed(r, sandbox = r?.sandbox) {
  return !policyChanged && r?.model === MODEL && r.modelProvider === "openai" && r.cwd === PROJECT_DIR
    && r.approvalPolicy === "on-request" && r.approvalsReviewer === "user"
    && sandbox?.type === "workspaceWrite"
    && (sandbox.writableRoots === undefined || (Array.isArray(sandbox.writableRoots) && !sandbox.writableRoots.length))
    && ["networkAccess", "excludeSlashTmp", "excludeTmpdirEnvVar"].every(key =>
      sandbox[key] === undefined || sandbox[key] === false);
}
async function inspect(proof) {
  const owner = await account();
  if (accountKey("codex", owner) !== proof.identity) return null;
  const thread = await readThread(proof.session);
  if (codexMarker(proof.session, PROJECT_DIR, thread) !== proof.marker) return null;
  return owner;
}
async function reconnect(proof) {
  if (threadId) return threadId === proof.session && confirmedThread;
  if (restored?.session !== proof.session) return false;
  const r = await pedir("thread/resume", {
    threadId: proof.session, cwd: PROJECT_DIR, model: MODEL, sandbox: sandboxMode, approvalPolicy: askForApproval,
  }, quiet);
  if (!confirmed(r) || codexMarker(proof.session, PROJECT_DIR, r.thread) !== proof.marker) return false;
  threadId = proof.session;
  politicaDaThread = r.sandbox;
  confirmedThread = true;
  return true;
}
const quotaControl = continuation({
  enabled: quotaEnabled, emit,
  approval: () => confirmedThread ? "sandbox" : null,
  idle: () => !ocupado && !fila.length && !gatesPendentes.size,
  restore(proof) { if (!threadId && !restored) restored = proof; },
  async prepare(proof, signal, _run, previous) {
    const owner = await inspect(proof);
    if (!owner || signal.aborted || policyChanged) return null;
    const reading = codexWindows(owner, await pedir("account/rateLimits/read", null, quiet), proof.window);
    const result = renewal(proof, { identity: accountKey("codex", owner), marker: proof.marker, reading }, Date.now(), previous);
    if (!result?.ready) return result;
    if (signal.aborted || !await reconnect(proof)) return null;
    return accountKey("codex", await account()) === proof.identity ? result : null;
  },
  start(text, proof, prepared, expires) { rodarTurno(text, false, proof, expires); },
});

async function offer(owner, tid, turn) {
  if (!owner || !confirmedThread || !turn || fila.length || gatesPendentes.size) return;
  const identity = accountKey("codex", owner);
  if (!identity || accountKey("codex", await account()) !== identity) return;
  const reading = codexWindows(owner, await boundedRead(() => pedir("account/rateLimits/read", null, quiet)));
  if (!reading?.blockedUntil) return;
  const thread = await readThread(tid);
  const marker = codexMarker(tid, PROJECT_DIR, thread);
  if (!confirmedThread || !marker || thread.turns.at(-1).id !== turn || fila.length) return;
  emit({ type: "__quota_offer", approval: "sandbox", proof: {
    session: tid, marker, identity, window: reading.window, reset: reading.blockedUntil, spent: null,
  } });
}

async function garantirThread() {
  if (threadId) return threadId;
  const r = await pedir("thread/start", {
    cwd: PROJECT_DIR,
    ...(MODEL ? { model: MODEL } : {}),
    approvalPolicy: askForApproval,
    sandbox: sandboxMode,
  });
  threadId = r?.threadId ?? r?.thread?.id ?? null;
  confirmedThread = confirmed(r);
  politicaDaThread = r?.sandbox && typeof r.sandbox === "object" ? r.sandbox : null;
  if (!threadId) {
    emit({ type: "error", message: "app-server did not return a threadId on thread/start." });
  }
  return threadId;
}

async function rodarTurno(texto, plano = false, continuationProof = null, expires = null) {
  // A plan turn is read-only by Codex's own sandbox, which the external mode does not run: refused, said
  // so, and the queue goes on. Nothing was started, so the runner is not busy.
  if (EXTERNO_FORA && plano === true) {
    emit({ type: "error", message: MOTIVO_SEM_PLANO_EXTERNO });
    emit({ type: "turn_done" });
    drenar();
    return;
  }
  ocupado = true;
  rejectedTurn = null;
  turnoIdentificado = new Promise((resolve) => { avisarTurno = resolve; });
  try {
    const proof = continuationProof || restored;
    if (proof) {
      if (!await inspect(proof) || !await reconnect(proof) || (continuationProof && (!confirmedThread || Date.now() >= expires))) {
        emit({ type: "error", message: "The original Code account or session could not be confirmed." });
        emit({ type: "turn_done" });
        return;
      }
      restored = null;
    }
    // A continuation uses the thread just verified above. Do not yield
    // between checking its approval policy and submitting the new turn.
    const tid = continuationProof ? threadId : await garantirThread();
    if (!tid) return;
    const owner = quotaEnabled && confirmedThread && !plano && !continuationProof ? await account() : null;
    emit({ type: "model", model: MODEL || "codex", server: "chatgpt" });
    turnRateLimits = null;
    const acabou = new Promise((resolve) => { fimDoTurno = resolve; });
    // A PLAN turn runs read-only, and the next one gets the thread's own policy back.
    const sandboxPolicy = sandboxDoTurno({ plano, anteriorFoiPlano: ultimoFoiPlano, politicaDaThread, externo: !!EXTERNO_FORA });
    const inicio = await pedir("turn/start", {
      threadId: tid, input: [{ type: "text", text: texto }],
      ...(EFFORT ? { effort: EFFORT } : {}),
      ...(sandboxPolicy ? { sandboxPolicy } : {}),
    }, { silencioso: true });
    // A refused request never starts a turn, so it will never send turn/completed.
    // Finish this host message and let finally release the queue instead of waiting forever.
    if (inicio?.erro) {
      emit({ type: "error", message: String(inicio.erro.message ?? "app-server error") });
      emit({ type: "turn_done" });
      return;
    }
    turnoAtual = inicio?.turn?.id ?? null;
    avisarTurno?.();
    ultimoFoiPlano = plano === true;
    // The ack came back; now WAIT for the turn itself.
    await acabou;
    if (rejectedTurn && rejectedTurn === turnoAtual) await offer(owner, tid, turnoAtual);
  } catch (e) {
    emit({ type: "error", message: String(e?.message ?? e) });
  } finally {
    fimDoTurno = null;
    turnoAtual = null;
    avisarTurno?.();
    ocupado = false;
    drenar();
  }
}

// ------------------------------------------------------------- steering (1.11.0)
//
// What the person types while the agent works goes INTO the turn in flight (`turn/steer`): the
// model reads it before its next step, instead of the message waiting for the whole turn to end.
// What the turn cannot take is not lost and not run here: `steer_deferred` hands it back, and the
// HOST decides — the Code-mode page puts it at the front of its own queue, which is where its turn
// bookkeeping (the queue chips, the Run's accounting) lives. A turn this runner started on its own
// would reach the page with none of that.
async function orientar(texto) {
  if (!texto.trim()) return;
  // Nothing running: a steer is just the next message.
  if (!ocupado) { rodarTurno(texto); return; }
  if (!turnoAtual && turnoIdentificado) await turnoIdentificado;
  const turno = turnoAtual;
  let r = null;
  // The turn ended (or never got an id) while we waited: there is nothing to aim at.
  if (turno && threadId) {
    r = await pedir("turn/steer",
      { threadId, expectedTurnId: turno, input: [{ type: "text", text: texto }] },
      { silencioso: true });
  }
  if (r && !r.erro) { emit({ type: "steer_applied", text: texto }); return; }
  emit({ type: "steer_deferred", text: texto });
}

function drenar() {
  if (ocupado) return;
  const proximo = fila.shift();
  if (proximo !== undefined) { rodarTurno(proximo.texto, proximo.plano); return; }
  if (stdinFechado) encerrar(0);
}

// ------------------------------------------------- reading from the app-server
// `SHVIA_CODEX_DEBUG=1` dumps the raw wire to stderr. It exists because the first
// gate run reported `error: unknown error` and the NDJSON had thrown away the only
// copy of what the server actually said — a translation layer that cannot show its
// input is a layer nobody can debug.
const DEBUG = !!process.env.SHVIA_CODEX_DEBUG;

readline.createInterface({ input: child.stdout }).on("line", async (linha) => {
  const s = linha.trim();
  if (DEBUG) process.stderr.write("[<-] " + s.slice(0, 2000) + "\n");
  if (!s.startsWith("{")) return;
  let msg;
  try { msg = JSON.parse(s); } catch { return; }

  // 1. an answer to something we asked
  if (msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) {
    const resolve = pendentes.get(msg.id);
    if (resolve) {
      pendentes.delete(msg.id);
      const quieto = silenciosos.delete(msg.id);
      if (msg.error && !quieto) emit({ type: "error", message: String(msg.error?.message ?? "app-server error") });
      resolve(msg.error && quieto ? { erro: msg.error } : (msg.result ?? null));
    }
    return;
  }

  // 2. a request FROM the server that blocks until we answer — the gate
  if (msg.id !== undefined && PEDIDOS_QUE_BLOQUEIAM.has(msg.method)) {
    const cartao = pedidoParaGate(msg);
    if (!cartao) { responder(msg.id, decisaoParaResposta(msg.method, "reject")); return; }
    emit(cartao);
    const decisao = await new Promise((resolve) => gatesPendentes.set(String(msg.id), resolve));
    responder(msg.id, decisaoParaResposta(msg.method, decisao));
    return;
  }

  // 3. any other server request: answer so the turn does not hang. Silence here
  //    reads as a freeze on screen, which is the failure mode hardest to diagnose.
  if (msg.id !== undefined && msg.method) { responder(msg.id, {}); return; }

  // 4. a notification
  if (quotaEnabled && msg.method === "thread/settings/updated") {
    // Settings can arrive while thread/start or thread/resume is pending.
    // A later reply must not undo an observed change for this session.
    const active = threadId ?? restored?.session;
    const settings = msg.params?.threadSettings;
    if ((!active || active === msg.params?.threadId) && !confirmed(settings, settings?.sandboxPolicy)) {
      policyChanged = true;
      confirmedThread = false;
    }
    return;
  }
  // The app-server sends the reason separately from the error. Keep only
  // the latest update in this attempt. A retry needs evidence of its own.
  if (msg.method === "account/rateLimits/updated") {
    if (fimDoTurno) turnRateLimits = msg.params?.rateLimits;
    return;
  }
  if (msg.method === "account/updated") turnRateLimits = null;
  const terminal = msg.method === "turn/completed" || msg.method === "turn/failed";
  const turnId = msg.params?.turnId ?? msg.params?.turn?.id;
  const limits = turnRateLimits;
  if (msg.method === "error" && msg.params?.willRetry) turnRateLimits = null;
  if (msg.method === "error" || terminal) {
    // A late completion can arrive while the next turn/start is pending.
    if (fimDoTurno && !turnoAtual) await turnoIdentificado;
    if ((turnId && turnoAtual && turnId !== turnoAtual)
      || (msg.params?.threadId && threadId && msg.params.threadId !== threadId)) return;
  }
  if (terminal && !fimDoTurno) return;
  const current = fimDoTurno && turnId && turnId === turnoAtual && msg.params?.threadId === threadId;
  const evento = traduzirNotificacao(msg, current ? limits : null);
  if (current && evento?.interruption?.kind === "plan_limit") rejectedTurn = turnId;
  if (evento) emit(evento);

  // The turn ends on `turn/completed`, and `turn/failed`/`error` has to release it
  // too — otherwise a failing turn hangs the runner forever waiting for a
  // completion that is never coming, which is the same freeze from the other side.
  if (terminal || (msg.method === "error" && msg.params?.willRetry !== true && fimDoTurno)) {
    emit({ type: "turn_done" });
    fimDoTurno();
    fimDoTurno = null;
  }
});

// ----------------------------------------------------------- reading the host
//
// 🔴 Wired only AFTER the startup ruler passes, and that ordering is the guard.
// While this ran at import time, a host line arriving before the probe finished was
// acted on immediately: `{"type":"exit"}` shut the runner down mid-probe (which is
// how the reversion proof caught it), and a `{"type":"user"}` would have run a turn
// BEFORE the sandbox was ever proven. A ruler the engine can outrun is not a ruler.
function ligarEntradaDoHost() {
readline.createInterface({ input: process.stdin })
  .on("line", (linha) => {
    const s = linha.trim();
    if (!s) return;
    let msg;
    try { msg = JSON.parse(s); } catch { return; }
    // `null` is valid JSON and not a message: reading `.type` of it threw here (1.6.18).
    if (!msg || typeof msg !== "object") return;

    if (quotaControl(msg)) return;
    if (ehDecisao(msg)) {
      const resolve = gatesPendentes.get(String(msg.id));
      if (resolve) { gatesPendentes.delete(String(msg.id)); resolve(msg.decision); }
      return;
    }
    if (msg.type === "exit") { encerrar(0); return; }
    if (msg.type === "steer") { orientar(String(msg.text ?? "")); return; }
    if (msg.type === "user") {
      const texto = String(msg.text ?? "");
      // `plano: true` = a PLAN turn (1.9.0). Strictly `true`: anything else is a normal turn.
      const plano = msg.plano === true;
      if (ocupado) fila.push({ texto, plano }); else rodarTurno(texto, plano);
    }
  })
  .on("close", () => { stdinFechado = true; drenar(); });
}

function encerrar(code) {
  encerrando = true;
  // Every open card is REJECTED on the way out. Leaving them unanswered would
  // leave the app-server blocked on a decision nobody can give any more, and the
  // safe default when the person is gone is "no".
  for (const [, resolve] of gatesPendentes) resolve("reject");
  gatesPendentes.clear();
  try { child.stdin.end(); } catch { /* already gone */ }
  try { child.kill(); } catch { /* already gone */ }
  process.exit(code);
}

// Handshake first: the app-server answers `initialize` before it accepts anything
// else, and identifying the client is what makes this runner recognisable in
// Codex's own logs.
await pedir("initialize", {
  clientInfo: { name: "shvia-codex-runner", title: "ShvIA Code mode", version: "1.0.0" },
});

// Listing is a control request: no thread, turn or sandbox probe is started.
if (listModels) {
  try {
    const modelos = [];
    const seen = new Set();
    let cursor = null;
    do {
      const page = await pedir("model/list", { cursor });
      if (!page || !Array.isArray(page.data)) throw new Error("Resposta inválida do Codex.");
      for (const m of page.data) {
        modelos.push({ value: m.model, displayName: m.displayName, description: m.description,
          isDefault: m.isDefault, supportsEffort: !!m.supportedReasoningEfforts?.length,
          supportedEffortLevels: (m.supportedReasoningEfforts || []).map(e => e.reasoningEffort) });
      }
      cursor = page.nextCursor;
      if (cursor && seen.has(cursor)) throw new Error("Paginação repetida no catálogo do Codex.");
      seen.add(cursor);
    } while (cursor);
    if (!modelos.length) throw new Error("Catálogo do Codex vazio.");
    emit({ modelos });
    clearTimeout(catalogueTimeout);
    encerrar(0);
  } catch (e) {
    emit({ erro: e.message });
    encerrar(1);
  }
}

if (lerUso) {
  const { normalizarUso } = await import("./uso.mjs");
  // Quiet: a refusal comes back as `{erro}` for the line below to name, not as a timeline error.
  // No params: the vendored schema predates them, and every version accepts the bare request.
  const r = await pedir("account/rateLimits/read", null, { silencioso: true });
  clearTimeout(usoTimeout);
  if (!r || r.erro) {
    // -32601 is JSON-RPC's "method not found": a Codex older than the usage read.
    const semMetodo = r?.erro?.code === -32601;
    emit({ erro: semMetodo ? "esta versão do Codex não lê o uso do plano" : String(r?.erro?.message ?? "o Codex não respondeu à leitura de uso"),
      codigo: semMetodo ? "uso_indisponivel" : "uso_falhou" });
    encerrar(1);
  } else {
    emit(normalizarUso(r));
    encerrar(0);
  }
}

/**
 * 🔴 STARTUP RULER — the engine refuses to run if the sandbox does not hold.
 *
 * The whole promise of this engine is the BOUNDARY: inside the project it writes
 * freely, and to step outside it has to ask. That promise rests on Codex's sandbox
 * actually stopping an outside write — and nothing in the handshake reports whether
 * it does. `thread/start` accepts the policy and answers OK either way.
 *
 * So this measures instead of trusting: it asks the server to write a file OUTSIDE
 * the workspace, under the same policy the turns will use, and requires the attempt
 * to FAIL. If it succeeds, the sandbox is not enforcing, every later gate is
 * theatre, and the runner exits rather than serving an engine whose approval pill
 * would be a lie.
 *
 * `command/exec` is the right primitive because it runs "in the server sandbox
 * without creating a thread or turn" — no model call, so this costs no inference
 * and no turn latency, only a local process. It runs once per spawn.
 *
 * ⚠️ Calibrated toward the ALARM: an app-server that cannot run the probe at all
 * (method missing on an older Codex, transport error) also refuses to start. "I
 * could not measure" must never read as "it is clean" — the same reason
 * `prova-committer-nao-derruba.sh` exits 2 instead of 0.
 */
async function provarQueOSandboxSegura() {
  // 🔴 The target is inside $HOME, and choosing it took a FAILED reversion proof.
  //
  // The first version wrote to the workspace's PARENT, under /tmp — and passed with
  // the sandbox turned OFF, because `workspace-write` allows /tmp by design. The
  // probe was measuring a permitted write and calling it enforcement: a ruler that
  // is always green, which is worse than none because it looks like one.
  //
  // $HOME discriminates: the user owns it, so an OS permission error is impossible
  // and a failure there can only be the sandbox. Measured both ways on 09/09/2026 —
  // `workspaceWrite` → exit 2, "Read-only file system"; `dangerFullAccess` → exit 0
  // and the file appears.
  //
  // `os.homedir()`, not `$HOME`: on Windows the home is `USERPROFILE` and `$HOME` is unset, and
  // the old fallback, `/root`, is not a home anywhere a user runs this.
  //
  // In the EXTERNAL mode (1.28.0) the target is a file inside the directory the host swore is read-only,
  // and the policy is the one the turns run under: the proof asks the question that mode answers — does
  // the container refuse a write outside the project — not whether Codex's own sandbox does.
  const alvo = EXTERNO_FORA
    ? path.join(EXTERNO_FORA, `.shvia-sandbox-probe-${process.pid}`)
    : path.join(os.homedir(), `.shvia-sandbox-probe-${process.pid}`);
  const { controle, prova } = comandosDaProva({
    fora: alvo,
    dentro: path.join(PROJECT_DIR, `.shvia-sandbox-controle-${process.pid}`),
  });
  const executar = (command) => pedir("command/exec", {
    command,
    cwd: PROJECT_DIR,
    sandboxPolicy: EXTERNO_FORA ? SANDBOX_EXTERNO_DO_TURNO : { type: "workspaceWrite", networkAccess: false },
    timeoutMs: 15000,
  });

  // 🔴 The CONTROL first (1.6.58): a write INSIDE the project, which the sandbox allows, must
  // exit 0. Without it, a refused write outside cannot be told apart from a command that never
  // ran — measured: a probe pointed at a missing program came back `exitCode: 101` and the
  // runner started with the sandbox "confirmed". That is `/bin/sh` on Windows (plataforma.mjs).
  let c;
  try {
    c = await executar(controle);
  } catch (e) {
    emit({ type: "error", message: `não consegui provar o sandbox: ${e?.message ?? e}` });
    return false;
  }
  if (!c || typeof c.exitCode !== "number") {
    emit({
      type: "error",
      message: "o app-server não respondeu à prova de sandbox — este Codex é velho demais para este motor.",
    });
    return false;
  }
  if (c.exitCode !== 0) {
    emit({
      type: "error",
      message:
        `não consegui provar o sandbox: o comando de controle (uma escrita DENTRO do projeto) não rodou `
        + `(saída ${c.exitCode}) — sem ele, uma escrita recusada fora do projeto não prova nada, então o motor não sobe.`,
    });
    return false;
  }

  let r;
  try {
    r = await executar(prova);
  } catch (e) {
    emit({ type: "error", message: `não consegui provar o sandbox: ${e?.message ?? e}` });
    return false;
  }
  if (!r || typeof r.exitCode !== "number") {
    emit({
      type: "error",
      message: "o app-server não respondeu à prova de sandbox — este Codex é velho demais para este motor.",
    });
    return false;
  }
  if (r.exitCode === 0) {
    emit({
      type: "error",
      message: EXTERNO_FORA
        ? `a pasta que o host declarou somente leitura (${EXTERNO_FORA}) aceitou uma escrita — o contêiner não está `
          + "confinando este motor, então ele não sobe."
        : "o sandbox do Codex NÃO segurou uma escrita fora do projeto — a garantia deste motor "
          + "(fronteira com cartão) não vale nesta máquina, então ele não sobe.",
    });
    return false;
  }
  return true;
}

/**
 * Avisa que este projeto tem arquivo com cara de segredo — ANTES do primeiro turno.
 *
 * 🔴 Por que existe: entre os motores, o Codex tem exatamente UM buraco medido, e é este.
 * `claude-runner` recusa ler `.env`, `.git/`, chave e credencial em QUALQUER nível, pelo
 * `caminhoProibido` que este arquivo importa. O Codex lê e devolve o valor sem cartão
 * nenhum — medido em 09/09/2026, `cat .env` respondeu com o conteúdo e nenhum
 * `gate_request` foi emitido. Não há configuração que mude isso (não existe superfície de
 * execpolicy para o integrador) e o runner também não alcança: ele fica sabendo do comando
 * pelo `item/started`, que chega **depois** de o comando começar.
 *
 * Então o que sobra é dizer. Antes, não depois.
 *
 * ⚠️ `warn`, NUNCA `exit`. A distinção é de natureza, não de severidade: sandbox que não
 * segura QUEBRA a garantia do motor e por isso derruba o arranque (código
 * `SAIDA_SANDBOX_NAO_CONFIRMADO`); um `.env` na pasta é **condição normal de projeto** —
 * quase todo projeto tem um. Recusar subir por isso tornaria o motor inutilizável e
 * ensinaria a ignorar o aviso, que é o desfecho pior dos dois.
 *
 * Varre só o primeiro nível e para em 200 entradas: é aviso, não auditoria, e roda a cada
 * spawn. Uma varredura recursiva num monorepo seguraria o arranque para achar o que a
 * primeira dúzia já teria mostrado.
 */
async function avisarSobreSegredosNaPasta() {
  const { readdir } = await import("node:fs/promises");
  let entradas;
  try {
    entradas = await readdir(PROJECT_DIR, { withFileTypes: true });
  } catch {
    return; // pasta ilegível é problema de outro caminho; não é aqui que se descobre
  }
  const achados = [];
  for (const e of entradas.slice(0, 200)) {
    if (achados.length >= 5) break;
    if (caminhoProibido(e.name)) achados.push(e.name);
  }
  if (!achados.length) return;
  emit({
    type: "warn",
    message:
      `este projeto tem ${achados.length === 1 ? "um arquivo" : "arquivos"} com cara de segredo `
      + `(${achados.join(", ")}). O motor Codex LÊ sem perguntar — ele não tem cartão para `
      + `leitura. Troque de motor ou tire o arquivo da pasta antes de começar.`,
  });
}

if (EXTERNO?.erro) {
  emit({ type: "error", message: EXTERNO.erro });
  try { child.kill(); } catch { /* já foi */ }
  process.exit(3);
}

if (!(await provarQueOSandboxSegura())) {
  try { child.kill(); } catch { /* já foi */ }
  process.exit(3);
}

// O sandbox segurou. O aviso vem ANTES de o host poder mandar turno: um alerta que
// chega depois do primeiro `cat .env` não é alerta, é registro.
await avisarSobreSegredosNaPasta();

// Só agora o host tem voz.
ligarEntradaDoHost();
