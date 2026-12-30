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
// What runs the project's code with no card runs isolated (1.54.0).
import { criarIsolamento } from "./isolamento.mjs";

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
const { query } = await import("@anthropic-ai/claude-agent-sdk");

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
  const { metodoDeUso, normalizarUso } = await import("./uso.mjs");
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

const ISOLAMENTO = criarIsolamento({ projeto: PROJECT_DIR });
// What runs outside must not find a program, or a repository, that an isolated command left in the project.
if (ISOLAMENTO.ativo()) Object.assign(process.env, ISOLAMENTO.ambiente);
// In Full the person has already said yes to everything, and nothing is isolated. The host tells it only through `approval`.
let cheio = false;
let isolando = Promise.resolve(false); // whether the turn in flight has the SDK's sandbox on
let avisouSemIsolamento = false;

/** The `sandbox` option, when what the level releases with no card has to be isolated. */
function sandboxDoNivel() {
  if (APROVACAO !== "auto" || cheio) return undefined;
  const aviso = ISOLAMENTO.aviso();
  if (aviso && !avisouSemIsolamento) emit({ type: "warn", message: `isolamento indisponível: ${aviso}. O que roda em Auto sem cartão tem acesso a tudo o que é seu.` });
  avisouSemIsolamento ||= Boolean(aviso);
  return ISOLAMENTO.opcoes();
}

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
  return saidaDoHook(decisao);
}

// The gate preview is `previa` in politica.mjs: it lives beside the verdict it must agree with.

function allowDecision(reason, updatedInput) {
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: reason, ...(updatedInput ? { updatedInput } : {}) } };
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
    return toolName === "Bash" ? soltar(id, toolInput, motivo, input.cwd) : allowDecision(motivo);
  }
  if (!(await perguntar(id, toolName, toolInput, motivo, politica))) return denyDecision("Rejeitado pelo usuário.");
  // What a person approved runs as they approved it, and not in the sandbox.
  return allowDecision("Aprovado pelo usuário.", toolName === "Bash" && (await isolando) ? { ...toolInput, dangerouslyDisableSandbox: true } : undefined);
}

// By tool_use_id: the calls that the person approved in a card, the ones that `soltar` sent out of the sandbox, and what the model wrote
// for the ones that go in it.
const aprovadas = new Set();
const foraSemCartao = new Set();
const isoladas = new Map();

/**
 * After an isolated line that failed (`npm test && git commit …`): git alone runs outside with no card, and the model would ask to take the
 * whole line out, tests included.
 */
async function depoisDaFalha({ tool_use_id, error }) {
  const linha = isoladas.get(tool_use_id)?.command;
  if (!linha || !ISOLAMENTO.gitVaiFora() || !/\bgit\b/.test(linha) || !/Read-only file system|Operation not permitted/.test(String(error))) return {};
  const additionalContext = "No isolamento o .git é só leitura. Rode o git em um comando separado, sem código do projeto na mesma linha: ele roda fora do isolamento e não pede cartão.";
  return { hookSpecificOutput: { hookEventName: "PostToolUseFailure", additionalContext } };
}

/** A Bash call that the level released with no card. What runs the project's code goes isolated. */
async function soltar(id, toolInput, motivo, cwd) {
  if (!(await isolando)) return allowDecision(motivo);
  const { onde, quem } = cheio ? { onde: "fora" } : ISOLAMENTO.destino(toolInput, cwd);
  if (onde === "dentro") {
    isoladas.set(id, toolInput);
    return allowDecision("isolado", { ...toolInput, command: ISOLAMENTO.dentro(toolInput.command), dangerouslyDisableSandbox: false });
  }
  if (onde === "perguntar") {
    // The model asks because of what the project printed, so neither the level nor a remembered answer of the page decides it.
    const cartao = { ...previa("Bash", toolInput), outside_sandbox: true };
    cartao.why = `[fora do isolamento até o fim da sessão, e vale para: ${quem.join(", ").slice(0, 200)}] ${cartao.why}`;
    if (!(await perguntar(id, "Bash", toolInput, "sair do isolamento", "always", cartao))) return denyDecision("Rejeitado pelo usuário.");
    ISOLAMENTO.liberar(quem);
  }
  const { aninhados = [], marcadores = [] } = onde === "fora" ? ISOLAMENTO.indevidos(toolInput.command) : {};
  if (marcadores.length) {
    return denyDecision(`Um comando isolado ainda está rodando, e enquanto isso há arquivos vazios dele no projeto (${marcadores.slice(0, 5).join(", ")}…). ` +
      "Passe ao git add só os arquivos que você mudou, ou espere aquele comando terminar.");
  }
  if (aninhados.length) {
    const cartao = previa("Bash", toolInput);
    cartao.why = `[põe no git ${aninhados.join(", ")}: outro repositório, que um comando sem cartão pode ter deixado, e que o git passa a obedecer] ${cartao.why}`;
    if (!(await perguntar(id, "Bash", toolInput, `repositório aninhado: ${aninhados.join(", ")}`, "always", cartao))) return denyDecision("Rejeitado pelo usuário.");
  }
  foraSemCartao.add(id);
  return allowDecision(motivo, { ...toolInput, dangerouslyDisableSandbox: true });
}

/** Shows the card and BLOCKS until the person decides: true when they approve. `motivo` goes to the runner's log. */
async function perguntar(id, toolName, toolInput, motivo, politica = "confirm", cartao = previa(toolName, toolInput)) {
  if (motivo) process.stderr.write(`[gate] ${toolName}: ${motivo}\n`);
  emit({
    type: "gate_request",
    id,
    scope: toolName,
    // `always` for what ADR-032 asks at any level — the page never auto-approves it (see
    // `decidir` in politica.mjs for the measurement that made this necessary).
    policy: politica,
    preview: cartao,
  });
  const decision = await new Promise((resolve) => pendingGates.set(id, resolve));
  const sim = decision === "approve" || decision === "always";
  if (sim) aprovadas.add(id);
  return sim;
}

/**
 * The SDK's `canUseTool` (1.47.19). For what Claude Code protects by itself (a file in `.git`, `.vscode`, `.claude`…) the hook's
 * "allow" is not enough: it asks once more, here, and with nobody to answer it refuses. Until this version a card that the
 * person had approved ended in "which is a sensitive file". Their yes to this very call is the answer; when the level had
 * released it with no card, this is the card.
 *
 * It also asks here to leave the sandbox, which `soltar` has decided, and for each host that an isolated command wants to reach.
 */
async function canUseTool(toolName, toolInput, { toolUseID, decisionReasonType }) {
  if (toolName === "SandboxNetworkAccess") return rede(toolInput, toolUseID);
  const decidida = aprovadas.has(toolUseID) || (decisionReasonType === "sandboxOverride" && foraSemCartao.has(toolUseID));
  const sim = decidida || (await perguntar(toolUseID, toolName, isoladas.get(toolUseID) ?? toolInput, "o Claude Code pede confirmação", "always"));
  return sim ? { behavior: "allow", updatedInput: toolInput } : { behavior: "deny", message: "Rejeitado pelo usuário." };
}

// The question about each host, while the turn lasts: a program tries again, and several times at once.
const perguntasDeRede = new Map();

/** An isolated command wants the network. A yes is for the host, until this process ends; a no is for the turn. */
async function rede({ host }, id) {
  if (!perguntasDeRede.has(host)) {
    const cartao = { kind: "command", command: `rede: ${host}`, why: "[aberta para este endereço, até o fim da sessão] um comando isolado quer usá-la", sandbox_network: true };
    perguntasDeRede.set(host, ISOLAMENTO.aberto(host) ? true : perguntar(id, "SandboxNetworkAccess", { host }, `rede do isolamento (${host})`, "always", cartao));
  }
  if (!(await perguntasDeRede.get(host))) return { behavior: "deny", message: "A pessoa não abriu este endereço." };
  ISOLAMENTO.abrir(host);
  return {
    behavior: "allow",
    updatedInput: { host },
    updatedPermissions: [{ type: "addRules", rules: [{ toolName: "WebFetch", ruleContent: `domain:${host}` }], behavior: "allow", destination: "session" }],
  };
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

async function runTurn(text, images, plano = false) {
  turnoPlano = plano === true;
  const orcamento = orcamentoDoTurno(RUN.maxBudgetUsd, custoDaSessao);
  const sandbox = sandboxDoNivel();
  isolando = Promise.resolve(Boolean(sandbox));
  // An answer is for the call it was given to. A provider that repeated an id in a later turn would find the old one.
  for (const c of [aprovadas, foraSemCartao, isoladas, perguntasDeRede]) c.clear();
  const options = {
    cwd: PROJECT_DIR,
    includePartialMessages: true, // deltas de texto via stream_event
    permissionMode: "default",
    settingSources: [],           // NÃO herda ~/.claude/settings.json do usuário
    canUseTool,
    // The SDK offers this one to a host that has `canUseTool`. The page cannot show its choices, and a card approved would be an
    // empty answer: Claude asks in the text of the conversation, as before.
    disallowedTools: ["AskUserQuestion"],
    ...(sandbox ? { sandbox } : {}),
    hooks: mergeHooks({
      PreToolUse: [{ hooks: [preToolUse] }], // política única de permissão
      ...(sandbox ? { PostToolUseFailure: [{ hooks: [depoisDaFalha] }] } : {}),
      // Only with `--parada host` (RUN-20260910, B2). Absent, the SDK ends the turn
      // as before and no `stop_request` ever leaves this process.
      ...(RUN.parada ? { Stop: [{ hooks: [stopHook] }] } : {}),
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
    ...(orcamento ? { maxBudgetUsd: orcamento } : {}),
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

  // O estado atravessa as mensagens do turno: `sessionId` para o `resume` do
  // turno seguinte, `sawTextDelta` para o fallback de texto do bloco assistant.
  let estado = { sessionId, sawTextDelta: false, custoDaSessao };
  stopsNoTurno = 0; // `iteration` of the stop_request counts within the turn

  consultaAtual = query({ prompt: montarPrompt(text, images), options });
  for await (const message of consultaAtual) {
    orientacao.observar(message);
    const r = traduzirMensagem(message, estado, MODEL);
    estado = r.estado;
    sessionId = estado.sessionId;
    custoDaSessao = estado.custoDaSessao;
    for (const ev of r.eventos) emit(ev);
    // SDK 0.3.358 can throw the same failure on the next iteration. The
    // result already delivered the provider message, usage and turn_done.
    if (message.type === "result" && message.is_error) break;
  }
}

async function pump() {
  if (busy) return;
  const item = queue.shift();
  if (item === undefined) return;
  busy = true;
  try {
    await runTurn(item.text, item.images, item.plano);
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
  if (msg.type === "approval") {
    APROVACAO = approvalLevel(msg.level === "full" ? "auto" : msg.level);
    cheio = msg.level === "full";
    // Into Auto in the middle of a turn: what it releases from here on is isolated too.
    const sandbox = consultaAtual && sandboxDoNivel();
    if (sandbox) isolando = consultaAtual.applyFlagSettings({ sandbox }).then(() => true, () => false);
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
