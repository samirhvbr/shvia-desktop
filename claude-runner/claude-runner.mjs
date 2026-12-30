#!/usr/bin/env node
// claude-runner.mjs — motor "Claude Code (assinatura)" para o Modo Code do SHVIA.
//
// Dirige o Claude Agent SDK (@anthropic-ai/claude-agent-sdk) e fala EXATAMENTE o
// mesmo protocolo NDJSON do `anna` (SHVIA-CODE/docs/embedding.md). Por isso é
// drop-in atrás do code_bridge.rs: o bridge e a UI de cards do Modo Code não
// mudam — só troca quem produz o NDJSON.
//
// AUTH: usa as credenciais guardadas por `claude login` (assinatura Pro/Max).
// NUNCA setamos ANTHROPIC_API_KEY; ao contrário, a REMOVEMOS do processo para
// garantir o fallback à assinatura (o SDK daria precedência à API key = pay-per-token).
// O login é do usuário, pelo cliente oficial — este runner nunca o embute.
//
// GATES — AUTORIDADE ÚNICA (Fase 1): a política de permissão é um PreToolUse
// hook + `settingSources: []`. O hook é avaliado ANTES das allow-rules e as
// bypassa, e o settings-vazio impede que o ~/.claude/settings.json PESSOAL do
// usuário auto-aprove escrita/bash sem card. Assim "nada roda/escreve sem o dev
// ver" (regra do produto) fica garantido — os cards do Modo Code são a única
// fonte de verdade de permissão.
//
// Contrato (embedding.md):
//   Host → runner (stdin, 1 linha JSON/msg):
//     {"type":"user","text":"...","images":[{mime,dataBase64}]}  inicia um turno
//        `images` é OPCIONAL e só o motor claude a consome hoje: o SDK aceita
//        `MessageParam` com blocos (text|image|document), então a imagem vai
//        estruturada, nunca em base64 no meio do texto.
//     {"type":"steer","text":"..."}                       orienta o turno em andamento (1.11.0)
//     {"type":"exit"}                                     encerra
//     {"id":"...","decision":"approve"|"always"|"reject"} resposta a um gate_request
//     {"id":"...","decision":"continue"|"stop","message"}   resposta a um stop_request
//   runner → Host (stdout):
//     {"type":"model","model","server"}
//     {"type":"text","delta"}
//     {"type":"tool_call","id","name","arguments"}
//     {"type":"tool_result","id","name","bytes","content"}
//     {"type":"gate_request","id","scope","policy","preview"}   (BLOQUEIA)
//     {"type":"stop_request","id","iteration","last","reason"}  (BLOQUEIA; só com --parada host)
//     {"type":"usage","tokens","cost","estimated"}
//     {"type":"steer_applied","text"}                   o turno leu a orientação (1.11.0)
//     {"type":"steer_deferred","text"}                  não leu: o host decide (a página a manda em seguida)
//     {"type":"turn_done"} | {"type":"error"|"warn","message"}

import * as readline from "node:readline";
// A política de permissão (cerca de leitura, rede e destrutivo) mora em módulo próprio —
// é a única forma de ela ter teste, já que este arquivo roda ao ser importado (F-13/F-29).
import { EDICAO, LEITURA, PATH_ARG, decidirSeguro, previa, decidirNoPlano } from "./politica.mjs";
// The stop handshake of the Run (RUN-20260910, B2) lives in its own pure module for the
// same reason: it is proved by `parada.test.mjs`, and this file cannot be imported by a test.
import { encerrarPendentes, esperarDecisao, montarStopRequest, opcoesDaRun, orcamentoDoTurno, saidaDoHook } from "./parada.mjs";
// Steering the turn in flight (1.11.0): pure for the same reason, proved by `orientacao.test.mjs`.
import { criarOrientacao } from "./orientacao.mjs";
import { accountKey, boundedRead, claudeMarker, claudeWindows, continuation, renewal } from "./quota.mjs";
import { metodoDeUso } from "./uso.mjs";

// ---------------------------------------------------------------- saída NDJSON
function emit(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

// ------------------------------------------------------------------ argumentos
// --model <perfil>  --cwd <dir>   (tudo opcional; espelha o spawn do anna)
// --parada host  --teto-iteracoes N  --teto-custo X   (a Run: RUN-20260910, B2)
function argOf(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : undefined;
}
// `--version` responde e SAI. Sem isto o `engine_status()` do desktop rodava o
// runner com essa flag, ele ignorava, subia em modo host, recebia EOF no stdin e
// saía — devolvendo NDJSON de arranque que a ponte leria como se fosse o número
// da versão. Uma sonda que responde qualquer coisa é pior que uma que não
// responde: a de cima o desktop já sabe classificar ("encontrado, mas não
// respondeu"); a outra vira lixo exibido como fato.
if (process.argv.includes("--version")) {
  const { readFileSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  let v = "desconhecida";
  try {
    const raiz = dirname(fileURLToPath(import.meta.url));
    v = JSON.parse(readFileSync(resolve(raiz, "package.json"), "utf8")).version ?? v;
  } catch { /* instalação sem o package.json ao lado: o desktop mostra o estado, não adivinha */ }
  process.stdout.write(`claude-runner ${v}\n`);
  process.exit(0);
}

// `--claude-code-version` prints the Claude Code version THIS runner runs (bare, as in `2.1.329`) and
// exits; nothing when the Agent SDK is not installed. The runner never starts the `claude` on PATH: the SDK
// carries its own Claude Code, pinned by this runner's lockfile, so the terminal's `claude --version` can
// differ (the owner's Mac on 23/11/2026: terminal 2.1.330, runner 2.1.329). The SDK records the version it
// carries as `claudeCodeVersion` in its package.json, read here without loading the SDK.
if (process.argv.includes("--claude-code-version")) {
  const { readFileSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  let v = "";
  try {
    const raiz = dirname(fileURLToPath(import.meta.url));
    const sdk = resolve(raiz, "node_modules/@anthropic-ai/claude-agent-sdk/package.json");
    v = String(JSON.parse(readFileSync(sdk, "utf8")).claudeCodeVersion ?? "");
  } catch { /* no SDK beside the runner: the desktop says so instead of guessing */ }
  if (v) process.stdout.write(`${v}\n`);
  process.exit(v ? 0 : 1);
}

// ------------------------------------------------------- subscription auth, normalized
//
// This block used to sit BELOW the `--modelos` branch, which exits the process — so model
// discovery ran through a `query()` with `ANTHROPIC_API_KEY` still in the environment
// while turns ran without it. Two authentications in one runner, and the divergence was
// invisible: both answer, and the catalog an API key returns is plausible.
//
// It now runs before EVERY SDK entry point. `--version` stays above it because it answers
// without the SDK at all (that is the whole point of the dynamic import below), and
// stripping an env var to print a version number would be work with no reader.
//
// The removal is from THIS process only — the parent's environment is untouched. We never
// SET the key: the SDK gives it precedence over the subscription, which would silently
// turn a Pro/Max session into pay-per-token billing. The login belongs to the official
// client; this runner never embeds it.
if (process.env.ANTHROPIC_API_KEY) {
  emit({
    type: "warn",
    message:
      "ANTHROPIC_API_KEY presente no ambiente — removida DESTE processo para forçar auth por assinatura (claude login).",
  });
  delete process.env.ANTHROPIC_API_KEY;
}

// O SDK entra por import DINÂMICO, e só depois do `--version` acima. Com o
// `import` estático de antes, a resolução do pacote acontecia ANTES de qualquer
// linha nossa rodar — então numa instalação sem `npm install` o runner morria com
// ERR_MODULE_NOT_FOUND e o desktop lia isso como "binário corrompido", quando o
// diagnóstico certo é "está lá, faltam as dependências". Agora `--version`
// responde mesmo sem o SDK, que é exatamente quando o diagnóstico é mais útil.
const { query, getSessionInfo } = await import("@anthropic-ai/claude-agent-sdk");

const MODEL = argOf("--model"); // 'opus'|'sonnet'|'haiku'|'fable'|id completo
const EFFORT = argOf("--effort"); // 'low'|'medium'|'high'|'xhigh'|'max'
const PROJECT_DIR = argOf("--cwd") || process.cwd();

/**
 * `--modelos`: imprime o catálogo do Claude Code em JSON e sai.
 *
 * Existe porque o seletor de MODELO/ESFORÇO da UI mostrava o catálogo do
 * GATEWAY mesmo com o motor Claude ativo — dois espaços de nomes no mesmo
 * dropdown. `openai/gpt-5.6-sol` não significa nada para o Claude Code, e o
 * seletor de esforço não chegava a lugar nenhum.
 *
 * A lista vem do PRÓPRIO SDK (`supportedModels()`), não de uma cópia nossa:
 * cada linha traz `supportsEffort` e `supportedEffortLevels`, então a UI sabe
 * quais níveis oferecer por modelo e quando desabilitar o seletor — sem a casa
 * manter um catálogo paralelo que envelhece em silêncio.
 *
 * Medido em 21/08: a chamada é de canal de controle e **não consome turno** —
 * a sessão inicializa, responde o controle e encerra sem sampling.
 */
if (process.argv.includes("--modelos")) {
  const q = query({ prompt: "", options: { cwd: PROJECT_DIR, settingSources: [] } });
  try {
    emit({ type: "modelos", modelos: await q.supportedModels() });
  } catch (e) {
    // Falha aqui não é veredito sobre o catálogo — é a listagem sem resposta.
    // A UI cai no fallback dela em vez de mostrar uma lista vazia como se
    // fosse "nenhum modelo disponível".
    emit({ type: "erro", message: `não consegui listar os modelos: ${e?.message ?? e}` });
    process.exitCode = 2;
  } finally {
    await q.interrupt?.().catch(() => {});
  }
  process.exit();
}

/**
 * `--uso`: the plan limits of the account this runner was started under (the desktop sets the
 * profile's variables), as `{type:'uso', plano, janelas}`, and exit. Feeds the Usage tab.
 *
 * A control request like `--modelos`: no turn, no tokens. `persistSession: false` keeps the read out
 * of the session list. The client caches this answer in its configuration home, so a profile that
 * moves only the credential key (`CLAUDE_SECURESTORAGE_CONFIG_DIR`) must also get a home of its own
 * from the desktop — measured 13/10/2026: without it the second account got the first one's numbers.
 */
if (process.argv.includes("--uso")) {
  const { normalizarUso } = await import("./uso.mjs");
  const q = query({ prompt: "", options: { cwd: PROJECT_DIR, settingSources: [], persistSession: false } });
  try {
    const metodo = metodoDeUso(q);
    if (!metodo) {
      emit({ type: "erro", codigo: "uso_indisponivel", message: "esta versão do Claude Code não lê o uso do plano" });
      process.exitCode = 2;
    } else {
      emit(normalizarUso(await q[metodo]({ skipBehaviors: true })));
    }
  } catch (e) {
    emit({ type: "erro", message: `não consegui ler o uso do plano: ${e?.message ?? e}` });
    process.exitCode = 2;
  } finally {
    await q.interrupt?.().catch(() => {});
  }
  process.exit();
}

// ------------------------------------------------- gates pendentes (tool_use_id → resolve)
const pendingGates = new Map();

// Read the current level at each PreToolUse, including later calls in the same turn.
// The host handles Full confirmations. Its engine policy is still Auto, with the usual
// mandatory gates. Never switch the SDK into a permission mode that skips those gates.
function approvalLevel(level) {
  return level === "edit" || level === "auto" ? level : "manual";
}
let APROVACAO = approvalLevel(argOf("--aprovacao"));

/**
 * A Run (docs/code/RUN-20260910.md, B2): `--parada host` installs the `Stop` hook that asks
 * the host before a turn ends; `--teto-custo` becomes the SDK's budget (`--teto-iteracoes` is the
 * page's count of orchestrator rounds and no longer an SDK cap: see `parada.mjs`).
 * Without the flags nothing here is installed and the runner behaves as before 1.5.0 —
 * a host that does not know `stop_request` never receives it (embedding.md).
 */
const RUN = opcoesDaRun(argOf);

// ai-memory (ADR-053): the session events go to the person's ai-memory exactly as their own
// Claude Code would send them — the native hook entries the ai-memory installer wrote into
// `$CLAUDE_CONFIG_DIR/settings.json` (or `~/.claude/settings.json`), replayed as SDK hooks because
// `settingSources: []` keeps that file out. Read once per process; nothing wired → no hooks and the
// runner behaves as before. Capture only: the callbacks decide nothing and add no context.
// This process is the Code mode session, so its exit is the session's end (`SessionEnd`, which the
// SDK does not fire for callback hooks; see `createAiMemory`).
const { createAiMemory, discoverAiMemory, mergeHooks } = await import("./ai-memory.mjs");
const AI_MEMORY = createAiMemory(discoverAiMemory());
const AI_MEMORY_HOOKS = AI_MEMORY.hooks;
process.on("exit", () => AI_MEMORY.end());

// ------------------------------------------------- paradas pendentes (id → resolve)
// The same design as `pendingGates`: the stdin reader resolves by `id`. Ids are `s-N`,
// so they never collide with a tool_use_id. The stdin reader looks here FIRST, because
// the two handshakes share the `id` + `decision` shape.
const pendingStops = new Map();
let stopSeq = 0;
let stopsNoTurno = 0;
let resumedIterationLimit;

/**
 * The `Stop` hook. The model wants to end the turn; the runner asks the host and does
 * what it is told. `continue` → `{decision:'block', reason}` and the model goes on in
 * the same context; `stop` → `{}` and the turn ends as it always did. No answer in 60 s
 * → stop (parada.mjs): a closed page must never hang a turn.
 *
 * `stop_hook_active` is deliberately NOT used as a latch: it turns true on the second
 * stop and never goes back, so the documented `if (stop_hook_active) allow` pattern
 * would give one continuation and end the run. Who limits is the host (loop-work
 * learned this first, ADR-002 of the skill).
 */
async function stopHook(input) {
  stopsNoTurno += 1;
  const id = `s-${++stopSeq}`;
  emit(montarStopRequest({
    id,
    iteration: stopsNoTurno,
    last: input?.last_assistant_message ?? "",
    reason: "model_stopped",
  }));
  const decisao = await esperarDecisao(pendingStops, id);
  if (decisao.motivo === "teto") {
    process.stderr.write(`[parada] ${id}: sem resposta do host em 60 s — o turno encerra\n`);
  }
  if (stopsNoTurno >= resumedIterationLimit) return {};
  return saidaDoHook(decisao);
}

// The gate preview is `previa` in politica.mjs: it lives beside the verdict it must agree with.

function allowDecision(reason) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: reason } };
}
function denyDecision(reason) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } };
}

// PreToolUse hook — a POLÍTICA inteira do Modo Code. Roda antes de CADA tool,
// bypassa allow-rules. Leitura = allow; o resto vira gate_request e BLOQUEIA
// até a decisão do card. Usa o tool_use_id REAL (casa com o tool_result).
async function preToolUse(input /* PreToolUseHookInput */) {
  try {
    return await julgarChamada(input);
  } catch (e) {
    // Fail closed (1.42.6). The hook used to have no try/catch. A hook that throws makes the SDK drop
    // its verdict and use its own permission check (measured, SDK 0.3.319), so the policy's decision
    // is lost. `decidirSeguro` already turns a policy error into a card; this is for the rest (a card
    // that cannot be built, a plan check that throws), and it denies.
    const nome = input?.tool_name ?? "";
    process.stderr.write(`[política] ${nome}: falhou (${e?.message ?? e}); negado\n`);
    return denyDecision("A política de aprovação falhou ao julgar esta chamada e nada foi executado. Tente de novo, com um passo mais simples.");
  }
}

async function julgarChamada(input) {
  const toolName = input?.tool_name ?? "";
  const toolInput = input?.tool_input ?? {};
  const id = input?.tool_use_id ?? "";

  // A PLAN turn refuses every tool that is not a read, before any level or card can release
  // it (see `decidirNoPlano`). Called on EVERY tool, with the turn's mode: outside a plan turn
  // it returns null. Reads go on to `decidir`, so the fence still applies to them.
  const noPlano = decidirNoPlano(toolName, turnoPlano);
  if (noPlano) {
    process.stderr.write(`[plano] ${toolName}: negado\n`);
    return denyDecision(noPlano.motivo);
  }

  // Um único ponto de decisão, e ele é testável: `politica.mjs`. A ordem lá é cerca ANTES
  // de atalho — leitura só é automática dentro da pasta e fora da denylist de segredos;
  // saída para a rede e comando destrutivo sempre pedem cartão, em qualquer nível.
  //
  // ⚠️ A frase que estava aqui — "o que NENHUM nível libera é o que sai da pasta do
  // projeto" — descrevia uma cerca que **não existia**: `Read` de caminho absoluto e
  // `WebFetch` de qualquer URL eram automáticos, e os dois juntos são a cadeia de
  // exfiltração inteira (F-13). Agora a frase é verdade, e tem teste.
  const { acao, motivo, politica } = decidirSeguro({
    projectDir: PROJECT_DIR,
    toolName,
    toolInput,
    nivel: APROVACAO,
    leitura: LEITURA,
    edicao: EDICAO,
  });
  if (acao === "allow") {
    return allowDecision(motivo);
  }
  return gate(id, toolName, toolInput, motivo, politica);
}

// The calls that the person approved in a card, by tool_use_id.
const aprovadas = new Set();

/** Shows the card and BLOCKS until the person decides: true when they approve. `motivo` goes to the runner's log. */
async function perguntar(id, toolName, toolInput, motivo, politica = "confirm") {
  if (motivo) process.stderr.write(`[gate] ${toolName}: ${motivo}\n`);
  emit({
    type: "gate_request",
    id,
    scope: toolName,
    // `always` for what ADR-032 asks at any level — the page never auto-approves it (see
    // `decidir` in politica.mjs for the measurement that made this necessary).
    policy: politica,
    preview: previa(toolName, toolInput),
  });
  const decision = await new Promise((resolve) => pendingGates.set(id, resolve));
  const sim = decision === "approve" || decision === "always";
  if (sim) aprovadas.add(id);
  return sim;
}

async function gate(id, toolName, toolInput, motivo, politica) {
  return (await perguntar(id, toolName, toolInput, motivo, politica)) ? allowDecision("Aprovado pelo usuário.") : denyDecision("Rejeitado pelo usuário.");
}

/**
 * The SDK's `canUseTool` (1.47.19). For what Claude Code protects by itself (a file in `.git`, `.vscode`, `.claude`…) the hook's
 * "allow" is not enough: it asks once more, here, and with nobody to answer it refuses. Until this version a card that the
 * person had approved ended in "which is a sensitive file". Their yes to this very call is the answer; when the level had
 * released it with no card, this is the card.
 */
async function canUseTool(toolName, toolInput, { toolUseID }) {
  const sim = aprovadas.has(toolUseID) || (await perguntar(toolUseID, toolName, toolInput, "o Claude Code pede confirmação", "always"));
  return sim ? { behavior: "allow", updatedInput: toolInput } : { behavior: "deny", message: "Rejeitado pelo usuário." };
}

// ------------------------------------------------------------------ loop de turnos
let sessionId; // mantém contexto entre turnos (resume)
// What the SDK has reported as the session's cost so far (`total_cost_usd` is the cost of the SESSION,
// not of one turn: see `traduzirMensagem`). A process starts a new session, so it starts at zero; it is
// what a turn's cost is measured against, and what the turn's budget is added to.
let custoDaSessao = 0;
let busy = false;
let stdinClosed = false; // no modo pipe (one-shot), sair após esvaziar a fila
const queue = [];

// ------------------------------------------------------------- steering (1.11.0)
// A steer goes INTO the turn in flight; the rules, and the measurement against the real SDK,
// are in `orientacao.mjs`, which is the part a test can drive.
let consultaAtual = null; // the turn's Query, while it runs
const orientacao = criarOrientacao({
  emitir: (ev) => emit(ev),
  enfileirar: (texto) => queue.push({ text: texto, images: [], plano: false }),
});

/**
 * Monta o `prompt` do `query()`.
 *
 * Sem imagem, continua sendo **string** — o caminho que rodou até aqui, e trocá-lo
 * por iterável "para uniformizar" mudaria o comportamento de todo turno de texto
 * por causa de um caso que ainda não aconteceu.
 *
 * Com imagem, vira um `AsyncIterable<SDKUserMessage>` de **um item só**. Cabe
 * porque o runner já cria um `query()` POR TURNO com `resume: sessionId` — não é
 * uma sessão de streaming, é um turno que por acaso aceita iterável.
 *
 * Ordem dos blocos: imagens ANTES do texto. É a mesma escolha do anexo de arquivo
 * no Modo Code — a última coisa que o modelo lê é o que se está pedindo.
 */
function montarPrompt(text, images) {
  if (!images || !images.length) return text;

  const blocos = images.map((im) => ({
    type: "image",
    source: { type: "base64", media_type: String(im.mime || "image/png"), data: String(im.dataBase64 || "") },
  }));
  // Texto vazio não vira bloco vazio: o SDK rejeita `text: ""`, e uma imagem colada
  // sem pedido é um pedido legítimo ("olha isto").
  if (text && text.trim()) blocos.push({ type: "text", text });

  return (async function* () {
    yield {
      type: "user",
      message: { role: "user", content: blocos },
      parent_tool_use_id: null,
      session_id: sessionId ?? "",
    };
  })();
}

/**
 * Traduz UMA mensagem do Agent SDK nos eventos do protocolo desta casa
 * (docs/embedding.md). Pura: não emite nada, não lê nem escreve o mundo —
 * devolve `{eventos, estado}` e quem chama despacha.
 *
 * ⚠️ POR QUE ELA FOI EXTRAÍDA. Este era o trecho mais perigoso do runner e o
 * único sem prova: quando a forma de um evento do SDK muda, nenhum `case` casa,
 * **nada é emitido e nada falha** — a tela do Modo Code simplesmente emudece, e
 * o turno "termina" sem uma linha. Erro que não erra é a família de defeito que
 * esta casa passou a semana consertando, e aqui ela estava sem nenhuma régua.
 *
 * O estado que atravessa as mensagens é explícito de propósito:
 *  - `sessionId`  → vai no `resume` do turno seguinte; perdê-lo reinicia a
 *                   conversa em silêncio, com o modelo respondendo do zero;
 *  - `sawTextDelta` → o bloco `assistant` traz o texto COMPLETO. Emiti-lo depois
 *                   dos deltas duplicaria a resposta na tela; é fallback, não
 *                   caminho normal.
 *
 * @param {object} message   mensagem do SDK
 * @param {{sessionId: string|undefined, sawTextDelta: boolean, custoDaSessao?: number}} estado
 * @param {string|undefined} modelo  o `--model` da linha de comando (fallback do rótulo)
 * @returns {{eventos: object[], estado: {sessionId: string|undefined, sawTextDelta: boolean, custoDaSessao: number}}}
 */
function traduzirMensagem(message, estado, modelo) {
  const eventos = [];
  let sessionId = estado.sessionId;
  let sawTextDelta = estado.sawTextDelta;
  let custoDaSessaoAgora = estado.custoDaSessao ?? 0;
  let interruption = estado.interruption;
  const planWindows = ["five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet", "seven_day_overage_included"];
  function reason(kind, bucket, seconds) {
    return {
      kind, engine: "claude", window: planWindows.includes(bucket) || bucket === "overage" ? bucket : null,
      resets_at: Number.isSafeInteger(seconds) && seconds > 0 && seconds < 1e11
        ? new Date(seconds * 1000).toISOString() : null,
    };
  }

  switch (message?.type) {
    case "rate_limit_event": {
      const info = message.rate_limit_info;
      interruption = info?.status === "rejected" && planWindows.includes(info.rateLimitType)
        && !info.isUsingOverage && !info.overageInUse && !info.errorCode && !info.limitScope
        ? reason("plan_limit", info.rateLimitType, info.resetsAt) : null;
      break;
    }
    case "system":
      if (message.subtype === "api_retry") {
        interruption = null;
        const limit = message.usage_limit;
        eventos.push({ type: "warn", message: "O provedor está tentando novamente.",
          interruption: reason("provider_retry", limit?.rate_limit_type, limit?.resets_at) });
      }
      if (message.subtype === "init") {
        sessionId = message.session_id ?? sessionId;
        eventos.push({
          type: "model",
          model: message.model ?? message.data?.model ?? modelo ?? "claude",
          server: "anthropic (assinatura)",
        });
      }
      break;

    case "stream_event": {
      const ev = message.event;
      if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta") {
        sawTextDelta = true;
        eventos.push({ type: "text", delta: ev.delta.text });
      }
      break;
    }

    case "assistant": {
      // The SDK also uses rate_limit for capacity and billing failures. Only
      // the main agent's error can carry a rejected plan window to the result.
      if (message.parent_tool_use_id != null) interruption = null;
      else if (message.error === "overloaded" || message.error === "server_error") interruption = reason("unavailable");
      else if (message.error !== "rate_limit" || interruption?.kind !== "plan_limit") interruption = null;
      for (const block of message.message?.content ?? []) {
        // fallback: se os deltas não vierem, emite o texto completo do bloco
        if (block.type === "text" && !sawTextDelta) {
          eventos.push({ type: "text", delta: block.text });
        }
        if (block.type === "tool_use") {
          eventos.push({ type: "tool_call", id: block.id, name: block.name, arguments: block.input });
        }
      }
      break;
    }

    case "user": {
      // resultados de ferramenta voltam como content do papel user
      for (const block of message.message?.content ?? []) {
        if (block.type === "tool_result") {
          const content =
            typeof block.content === "string" ? block.content : JSON.stringify(block.content);
          eventos.push({
            type: "tool_result",
            id: block.tool_use_id,
            name: "",
            bytes: Buffer.byteLength(content),
            content,
          });
        }
      }
      break;
    }

    case "result": {
      const tin = message.usage?.input_tokens ?? 0;
      const tout = message.usage?.output_tokens ?? 0;
      // 🔴 `total_cost_usd` is the cost of the SESSION so far, not of this turn (the SDK types say
      // "cumulative"; and Claude Code restores the session's cost on `resume`, which is how every turn
      // here is opened). Until 1.13.2 it went out as the turn's cost, and the page added it up: on the
      // owner's EOP-2 a turn of half a second and zero tokens reported US$ 15.64 — the session's whole
      // history — and the Run stopped on a cap of US$ 10 it had not touched; on SHVIA the Run showed
      // US$ 289.98 after twelve turns of about US$ 30 each. The turn's cost is the difference, and a
      // total BELOW the last one is a new session (the cost restarts), whose total is all its own.
      // A result with no cost leaves the baseline alone: reading it as zero would make the next
      // turn's whole history look like that turn's.
      const total = message.total_cost_usd;
      let custoDoTurno = 0;
      if (typeof total === "number" && Number.isFinite(total) && total >= 0) {
        custoDoTurno = total >= custoDaSessaoAgora ? total - custoDaSessaoAgora : total;
        custoDaSessaoAgora = total;
      }
      eventos.push({
        type: "usage",
        tokens: tin + tout,
        cost: custoDoTurno,
        cost_session: custoDaSessaoAgora, // the page keeps the running total next to it
        cost_scope: "turn",               // `cost` is already this turn's: an older runner sent the session's under the same name
        estimated: true, // sob assinatura o custo USD é indicativo, não faturado por token
      });
      // ⚠️ O SDK NUNCA manda `subtype: "error"` num `result`. Até a 1.4.38 era o
      // único subtipo que este `case` reconhecia, e ele não existe: medido nos tipos
      // da 0.3.258 (10/09/2026), um turno que morre num erro de API chega como
      // `success` com `is_error: true` e o texto em `result`; os outros desfechos
      // chegam como `error_during_execution`, `error_max_turns`,
      // `error_max_budget_usd` ou `error_max_structured_output_retries`, com a
      // lista em `errors`. Nenhum casava — e um 401 fechava a timeline como
      // `usage` + `turn_done`, sem linha de erro. É a família de defeito que a
      // prova deste arquivo existe para pegar: erro que não erra.
      //
      // Teto estourado (`maxTurns`, `maxBudgetUsd` — os tetos da run, B2 do
      // RUN-20260910) NÃO é erro: é o runner parando onde mandaram parar. Sai
      // como `warn`, a forma que o `anna` usa para o teto dele, e o turno fecha
      // normalmente — quem decide se continua é a página, e a linha diz por quê.
      const sub = String(message.subtype ?? "success");
      if (sub === "error_max_turns") {
        const n = message.num_turns != null ? ` (${message.num_turns})` : "";
        eventos.push({ type: "warn", message: `teto de iterações do turno atingido${n}: o agente parou aqui; mande outra mensagem para seguir` });
      } else if (sub === "error_max_budget_usd") {
        eventos.push({ type: "warn", message: "teto de custo do turno atingido: o agente parou aqui; mande outra mensagem para seguir" });
      } else if (sub !== "success" || message.is_error) {
        const lista = Array.isArray(message.errors) ? message.errors.filter(Boolean).map(String) : [];
        const texto = lista.length ? lista.join(" · ") : (message.result ? String(message.result) : `erro no turno (${sub})`);
        eventos.push({ type: "error", message: texto, ...(interruption ? { interruption } : {}) });
      }
      eventos.push({ type: "turn_done" });
      break;
    }
  }

  return { eventos, estado: { sessionId, sawTextDelta, custoDaSessao: custoDaSessaoAgora, interruption } };
}

// Whether the turn running now is a PLAN turn (1.9.0). Per turn, never per process: the
// person plans, reads the plan, switches Approval to Auto and says "go" — and the agent that
// executes is the same session, with the plan in its memory.
let turnoPlano = false;

function turnOptions(run) {
  const orcamento = orcamentoDoTurno(RUN.maxBudgetUsd, custoDaSessao);
  return {
    cwd: PROJECT_DIR,
    includePartialMessages: true, // deltas de texto via stream_event
    permissionMode: "default",
    settingSources: [],           // NÃO herda ~/.claude/settings.json do usuário
    canUseTool,
    // The SDK offers this one to a host that has `canUseTool`. The page cannot show its choices, and a card approved would be an
    // empty answer: Claude asks in the text of the conversation, as before.
    disallowedTools: ["AskUserQuestion"],
    hooks: mergeHooks({
      PreToolUse: [{ hooks: [preToolUse] }], // política única de permissão
      // A Run may start in a session opened before the user selected it.
      ...(RUN.parada || run ? { Stop: [{ hooks: [stopHook] }] } : {}),
    }, AI_MEMORY_HOOKS), // ai-memory capture, after ours and never deciding (ADR-053)
    // The run's cost cap, straight to the SDK. A hit cap comes back as `error_max_budget_usd`, which
    // `traduzirMensagem` turns into `warn` + `turn_done`. The SDK counts the SESSION's cost against it
    // (the cost is restored on `resume`), so the cap is added to what the session had already cost when
    // this turn opened: "this turn may spend this much", as the warning says. Against the bare cap, a
    // session past US$ 10 could not run another turn.
    //
    // There is no turn cap from the Run. `--teto-iteracoes` is the number of the ORCHESTRATOR's rounds,
    // which the page counts and enforces at every stop; the SDK's `maxTurns` counts the agent's own
    // tool rounds, and one Run is one held-open turn — a hundred of those is an hour of work, and the
    // SDK threw "Reached maximum number of turns (100)" on iteration 2 of a Run capped at 100.
    // The SDK measures lifetime session spend. Carry only the unused
    // allowance of the interrupted Run into its authorized continuation.
    ...(run ? { maxBudgetUsd: orcamentoDoTurno(run.maxCostUsd - run.costUsd, custoDaSessao) }
      : orcamento ? { maxBudgetUsd: orcamento } : {}),
    ...(MODEL ? { model: MODEL } : {}),
    // `effort` guides how deeply the model reasons ('low'…'max'). It goes in only when asked for:
    // without the flag Claude Code applies its default for the model, and sending an invented value
    // would be choosing for someone who did not ask. That default moves with the client: this said
    // `high`, and SDK 0.3.358 asks for `medium` on Opus 5.6, Sonnet 5.6, Haiku 5.5 and Fable 5.2
    // (measured 28/12/2026 against a local stand-in for the API). Which levels each model accepts
    // comes from `supportedModels()` (see `--modelos`), not from a list of ours.
    ...(EFFORT ? { effort: EFFORT } : {}),
    ...(sessionId ? { resume: sessionId } : {}),
  };
}

const quotaEnabled = process.argv.includes("--quota-new-turn") && !!MODEL &&
  typeof getSessionInfo === "function";
const usageHome = argOf("--quota-read-home");
let restored;

async function marker() {
  if (!sessionId) return null;
  return claudeMarker(sessionId, PROJECT_DIR, await getSessionInfo(sessionId, { dir: PROJECT_DIR }));
}

// An empty input stream holds back the new user message until the *same*
// query has identified its account and the native host commits its wait.
function heldQuery({ signal, run, options = turnOptions(run) } = {}) {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const prompt = (async function* () {
    const text = await pending;
    if (text) yield {
      type: "user", message: { role: "user", content: text },
      parent_tool_use_id: null, session_id: sessionId,
    };
  })();
  const q = query({ prompt, options });
  const close = () => {
    signal?.removeEventListener("abort", close);
    release(null);
    q.close?.();
  };
  signal?.addEventListener("abort", close, { once: true });
  return { q, release, close, run };
}

// SDK 0.3.358 updates the session journal as soon as a query resumes it.
// Read usage without resuming so a delayed check cannot invalidate its own proof.
async function readQuota(proof, signal) {
  const options = { cwd: PROJECT_DIR, settingSources: [], persistSession: false };
  // Even an empty string can start a model request. Never release a user
  // message to either of these control queries.
  const client = heldQuery({ signal, options });
  let meter = client;
  try {
    const account = await client.q.accountInfo();
    const identity = accountKey("claude", account);
    if (signal.aborted || !identity || identity !== proof.identity) return null;
    if (usageHome) {
      meter = heldQuery({ signal, options: {
        ...options, env: { ...process.env, CLAUDE_CONFIG_DIR: usageHome },
      } });
      if (accountKey("claude", await meter.q.accountInfo()) !== identity || signal.aborted) return null;
    }
    const method = metodoDeUso(meter.q);
    if (!method) return null;
    const reading = claudeWindows(account, await meter.q[method]({ skipBehaviors: true }), proof.window);
    return { identity, reading };
  } finally {
    if (!signal.aborted) {
      if (meter !== client) meter.close();
      client.close();
    }
  }
}

const quotaControl = continuation({
  enabled: quotaEnabled, emit,
  approval: () => APROVACAO,
  idle: () => !busy && !queue.length && !pendingGates.size && !pendingStops.size,
  restore(proof) {
    if (!sessionId && proof?.session) {
      restored = proof;
      sessionId = proof.session;
      custoDaSessao = proof.spent;
    }
  },
  async prepare(proof, signal, run, previous) {
    if ((argOf("--teto-iteracoes") || argOf("--teto-custo")) &&
        (!run || Number(argOf("--teto-iteracoes")) !== run.maxIterations || RUN.maxBudgetUsd !== run.maxCostUsd)) return null;
    if (run && (!Number.isFinite(proof.turnCost) || proof.turnCost < 0 || run.costUsd < proof.turnCost)) return null;
    if (sessionId !== proof.session || proof.marker !== await marker() || signal.aborted) return null;
    const usage = await readQuota(proof, signal);
    if (!usage || signal.aborted || sessionId !== proof.session) return null;
    const result = renewal(proof, { ...usage, marker: await marker() }, Date.now(), previous);
    if (signal.aborted || !result?.ready) return result;
    const held = heldQuery({ signal, run });
    if (accountKey("claude", await held.q.accountInfo()) !== proof.identity || signal.aborted) return null;
    return { ...result, held };
  },
  start(text, proof, { held }) {
    queue.push({ text, held });
    pump();
  },
});

async function runTurn(text, images, plano = false, held = null) {
  turnoPlano = plano === true;

  // O estado atravessa as mensagens do turno: `sessionId` para o `resume` do
  // turno seguinte, `sawTextDelta` para o fallback de texto do bloco assistant.
  let estado = { sessionId, sawTextDelta: false, custoDaSessao };
  stopsNoTurno = held?.run?.iteration ?? 0;
  resumedIterationLimit = held?.run?.maxIterations ?? Infinity;

  const automatic = !!held;
  if (restored && !held) {
    // A manual message after canceling a restored wait also belongs to the
    // original session. Never fall through to a brand-new one.
    if (images?.length || await marker() !== restored.marker) throw new Error("The original Code session changed.");
    held = heldQuery();
    try {
      if (accountKey("claude", await held.q.accountInfo()) !== restored.identity) throw new Error("The Code account changed.");
    } catch (error) { held.close(); throw error; }
  }
  restored = null;
  consultaAtual = held?.q ?? query({ prompt: montarPrompt(text, images), options: turnOptions() });
  held?.release(text);
  const mayOffer = quotaEnabled && !automatic && !turnoPlano;
  const identity = mayOffer ? boundedRead(() => consultaAtual.accountInfo())
    .then(account => accountKey("claude", account)).catch(() => null) : null;
  let plan, turnCost, rejected = false, denied = false;
  for await (const message of consultaAtual) {
    orientacao.observar(message);
    if (message.type === "assistant" && message.error) {
      if (message.error === "rate_limit") rejected = true;
      else denied = true;
    }
    const r = traduzirMensagem(message, estado, MODEL);
    estado = r.estado;
    sessionId = estado.sessionId;
    custoDaSessao = estado.custoDaSessao;
    for (const ev of r.eventos) {
      if (ev.type === "error" && ev.interruption?.kind === "plan_limit") plan = ev.interruption;
      if (ev.type === "usage" && Number.isFinite(message.total_cost_usd) && message.total_cost_usd >= 0) turnCost = ev.cost;
      emit(ev);
    }
    // SDK 0.3.358 can throw the same failure on the next iteration. The
    // result already delivered the provider message, usage and turn_done.
    if (message.type === "result" && message.is_error) break;
  }
  // A typed plan rejection and a recoverable, unchanged local session are
  // both required. A bare 429, credential failure or budget stop stays manual.
  if (mayOffer && rejected && !denied && plan?.window && plan.resets_at && !queue.length) {
    try {
      const owner = await identity;
      const state = owner && await marker();
      if (state && !queue.length) emit({ type: "__quota_offer", approval: APROVACAO, proof: {
        session: sessionId, marker: state, identity: owner,
        window: plan.window, reset: Date.parse(plan.resets_at), spent: custoDaSessao, turnCost,
      } });
    } catch { /* Missing history keeps the pause manual. */ }
  }
}

async function pump() {
  if (busy) return;
  const item = queue.shift();
  if (item === undefined) return;
  busy = true;
  try {
    await runTurn(item.text, item.images, item.plano, item.held);
  } catch (e) {
    emit({ type: "error", message: String(e?.message ?? e) });
    emit({ type: "turn_done" });
  } finally {
    consultaAtual = null;
    orientacao.encerrarTurno();
    busy = false;
    if (queue.length) pump();
    else if (stdinClosed) process.exit(0); // one-shot: turno acabou, stdin em EOF
  }
}

// --------------------------------------------------------------- leitor de stdin
const rl = readline.createInterface({ input: process.stdin });

rl.on("line", (raw) => {
  const line = raw.trim();
  if (!line) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    emit({ type: "warn", message: "linha stdin não-JSON ignorada" });
    return;
  }
  // `null`, a number, a string: valid JSON, not a message. Until 1.6.18 reading `.type` of
  // `null` threw inside this handler and killed the runner mid-session.
  if (!msg || typeof msg !== "object") {
    emit({ type: "warn", message: "linha stdin que não é objeto ignorada" });
    return;
  }
  if (quotaControl(msg)) return;
  if (msg.type === "approval") {
    APROVACAO = approvalLevel(msg.level === "full" ? "auto" : msg.level);
    // A write to stdin alone cannot prove an older runner understood the request.
    if (typeof msg.ticket === "string" && msg.ticket.length > 0 && msg.ticket.length <= 64) {
      emit({ type: "__approval_applied", ticket: msg.ticket, level: APROVACAO });
    }
    return; // Never interpret a level change as an answer to a pending gate or stop.
  }
  if (msg.type === "exit") {
    rl.close();
    process.exit(0);
  }
  if (msg.type === "steer") {
    // `busy` and the query are set in the same tick a turn starts, so a turn never runs without it.
    const r = orientacao.orientar(String(msg.text ?? ""), busy ? consultaAtual : null, sessionId);
    if (r === "enfileirada") pump();
    return;
  }
  if (msg.type === "user") {
    // A fila guardava STRING. Com imagem isso a perderia: o turno enfileirado
    // sairia depois sem os blocos, bem-formado e sem a figura — silêncio com cara
    // de sucesso. Guarda o PAR, e a imagem viaja presa ao pedido que a trouxe.
    // `plano: true` = a PLAN turn (1.9.0). Strictly `true`: anything else is a normal turn.
    queue.push({ text: String(msg.text ?? ""), images: Array.isArray(msg.images) ? msg.images : [], plano: msg.plano === true });
    pump();
    return;
  }
  if (msg.id && msg.decision) {
    // A stop decision first: same `id` + `decision` shape as the gates, different map.
    const parada = pendingStops.get(msg.id);
    if (parada) {
      parada(msg);
      return;
    }
    const resolve = pendingGates.get(msg.id);
    if (resolve) {
      pendingGates.delete(msg.id);
      resolve(msg.decision);
    } else {
      emit({ type: "warn", message: `decisão para gate desconhecido: ${msg.id}` });
    }
    return;
  }
  emit({ type: "warn", message: "mensagem stdin não reconhecida" });
});

// stdin fechou com gate pendente → nega (seguro), igual ao anna
rl.on("close", () => {
  for (const [, resolve] of pendingGates) resolve("reject");
  pendingGates.clear();
  encerrarPendentes(pendingStops); // stop pendente sem host vira `stop`, igual ao gate
  stdinClosed = true;
  if (!busy && queue.length === 0) process.exit(0); // one-shot já ocioso
});
