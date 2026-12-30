#!/usr/bin/env node
// Provas do claude-runner: a montagem do pedido (`montarPrompt`) e a TRADUÇÃO DE
// EVENTO (`traduzirMensagem`), que é o trecho que falha calado.
//
// ⚠️ POR QUE ESTA PROVA EXISTE. O `claude-runner.mjs` tem 367 linhas e não tinha
// prova nenhuma: ele é a metade do Modo Code que roda fora do gateway, com a
// assinatura do dono, e até aqui a única verificação era abrir o app e olhar. A
// imagem chegou nele em 1.1.30 e trouxe a família de defeito que esta casa passou
// a semana consertando — a que falha em SILÊNCIO. Três formas, todas verdes na
// tela:
//
//   1. o turno de TEXTO passar a viajar como iterável "para uniformizar" — muda o
//      caminho de 100% dos pedidos por causa de um caso que talvez nunca aconteça;
//   2. o bloco de texto sair ANTES da imagem — o modelo lê o pedido e depois a
//      figura, e responde sobre a figura errada num turno com várias;
//   3. `text: ""` virar bloco vazio quando se cola imagem sem escrever nada — o
//      SDK recusa, e o erro volta como falha do turno, não como "faltou texto".
//
// Nenhuma das três aparece no `node --check`. Esta prova roda a função REAL,
// extraída do arquivo em produção — testar uma cópia provaria a cópia.
//
// ⚠️ A SEGUNDA METADE, e por que ela importa mais. `traduzirMensagem` transforma
// mensagem do Agent SDK nos eventos que a página consome. Quando a forma de um
// evento do SDK muda, nenhum `case` casa — **nada é emitido e nada falha**. A tela
// do Modo Code emudece e o turno "termina" sem uma linha. Não há exceção, não há
// log, não há vermelho em lugar nenhum: é o defeito perfeito. Cada régua abaixo
// fixa a forma EXATA de um evento; quebrar o contrato passa a doer aqui, em vez
// de doer numa sessão do dono.
//
// Uso: `npm run prova:runner` (sai != 0 se qualquer régua cair).
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fonte = readFileSync(resolve(ROOT, "claude-runner/claude-runner.mjs"), "utf8");

// Recorta a função real. Se o recorte falhar, é ERRO — prova que não achou o que
// mede é prova que não mede, e sair verde aqui seria o defeito de novo.
const m = fonte.match(/^function montarPrompt\(text, images\) \{\n([\s\S]*?)\n\}$/m);
if (!m) {
  console.error("[prova-runner] não achei montarPrompt() em claude-runner.mjs");
  process.exit(1);
}
let sessionId = "sess-1"; // o módulo real tem esta variável no escopo de cima
// `sessionId` entra como PARÂMETRO porque no módulo real ele é uma variável do
// escopo de cima (linha 215) — recortar a função a deixaria livre e o ReferenceError
// só apareceria no caso com imagem, que é justamente o que se quer medir.
const montarPrompt = new Function("text", "images", "sessionId", m[1]);

const t = fonte.match(/^function traduzirMensagem\(message, estado, modelo\) \{\n([\s\S]*?)\n\}$/m);
if (!t) {
  console.error("[prova-runner] não achei traduzirMensagem() em claude-runner.mjs");
  process.exit(1);
}
const traduzirMensagem = new Function("message", "estado", "modelo", t[1]);
const traduzir = (msg, est = { sessionId: undefined, sawTextDelta: false, retryShown: false, custoDaSessao: 0 }) =>
  traduzirMensagem(msg, est, "opus");

const falhas = [];
const conferir = (regua, ok, obtido) => {
  if (ok) return;
  falhas.push(`${regua} — obtido: ${JSON.stringify(obtido)}`);
};

const IMG = [{ mime: "image/png", dataBase64: "AAA" }];
const blocosDe = async (p) => {
  for await (const msg of p) return msg.message.content;
  return null;
};

// 1. sem imagem o pedido continua sendo STRING — o caminho de todo turno de texto.
const semImg = montarPrompt("só texto", [], sessionId);
conferir("sem imagem → string crua", typeof semImg === "string" && semImg === "só texto", semImg);
conferir("images ausente → string crua", typeof montarPrompt("x", undefined, sessionId) === "string", null);

// 2. com imagem vira iterável de UM item, e a IMAGEM VEM ANTES do texto.
const comImg = montarPrompt("olha isto", IMG, sessionId);
conferir("com imagem → async iterable", typeof comImg?.[Symbol.asyncIterator] === "function", typeof comImg);
const blocos = await blocosDe(comImg);
conferir("imagem antes do texto", blocos?.map((b) => b.type).join(",") === "image,text",
  blocos?.map((b) => b.type));
conferir("mime viaja no campo próprio", blocos?.[0]?.source?.media_type === "image/png", blocos?.[0]?.source);
conferir("base64 vai cru, sem o prefixo data:", blocos?.[0]?.source?.data === "AAA", blocos?.[0]?.source?.data);
conferir("o texto é o último que o modelo lê", blocos?.[1]?.text === "olha isto", blocos?.[1]);

// 3. imagem colada SEM pedido é um pedido legítimo — e não pode virar bloco vazio.
const soImg = await blocosDe(montarPrompt("   ", IMG, sessionId));
conferir("texto em branco não vira bloco vazio", soImg?.length === 1 && soImg[0].type === "image", soImg);

// ── traduzirMensagem: a forma EXATA de cada evento ───────────────────────────

// `init` é onde o sessionId nasce. Perdê-lo faz o turno seguinte reiniciar a
// conversa em silêncio — o modelo responde do zero e nada acusa.
const ini = traduzir({ type: "system", subtype: "init", session_id: "s-9", model: "claude-opus-5" });
conferir("init guarda o sessionId", ini.estado.sessionId === "s-9", ini.estado);
conferir("init emite `model`", ini.eventos[0]?.type === "model", ini.eventos[0]);
conferir("init leva o modelo do SDK", ini.eventos[0]?.model === "claude-opus-5", ini.eventos[0]);

// Sem `model` no evento, cai no --model da linha de comando — nunca em branco:
// chip vazio no topo do Modo Code parece motor não iniciado.
const semModelo = traduzir({ type: "system", subtype: "init", session_id: "s" });
conferir("sem modelo no evento, usa o --model", semModelo.eventos[0]?.model === "opus", semModelo.eventos[0]);

// `system` que NÃO é init não pode emitir nada — senão o chip do modelo pisca a
// cada mensagem de serviço do SDK.
conferir("system não-init é silencioso", traduzir({ type: "system", subtype: "outro" }).eventos.length === 0, null);

// O delta de texto é o que faz a resposta aparecer letra a letra.
const d = traduzir({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "oi" } } });
conferir("text_delta vira {type:text,delta}", JSON.stringify(d.eventos) === '[{"type":"text","delta":"oi"}]', d.eventos);
conferir("text_delta marca sawTextDelta", d.estado.sawTextDelta === true, d.estado);

// Delta de OUTRO tipo (thinking, input_json) não pode virar texto na tela.
const outroDelta = traduzir({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hmm" } } });
conferir("delta que não é de texto não vira texto", outroDelta.eventos.length === 0, outroDelta.eventos);

// O bloco assistant traz o texto COMPLETO. Depois dos deltas ele duplicaria a
// resposta na tela; é fallback, não caminho normal.
const dep = traduzir({ type: "assistant", message: { content: [{ type: "text", text: "tudo" }] } }, { sessionId: "s", sawTextDelta: true });
conferir("assistant NÃO repete o texto se já houve deltas", dep.eventos.length === 0, dep.eventos);
const sem = traduzir({ type: "assistant", message: { content: [{ type: "text", text: "tudo" }] } });
conferir("sem deltas, o assistant emite o texto", sem.eventos[0]?.delta === "tudo", sem.eventos);

// tool_call: os três campos que a página usa para desenhar a chamada.
const tc = traduzir({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "read_file", input: { path: "a.php" } }] } });
conferir("tool_use vira tool_call com id/name/arguments",
  JSON.stringify(tc.eventos) === '[{"type":"tool_call","id":"t1","name":"read_file","arguments":{"path":"a.php"}}]', tc.eventos);

// tool_result com content em ARRAY (o SDK manda os dois formatos) não pode virar
// "[object Object]" na tela.
const tr = traduzir({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "conteúdo" }] }] } });
conferir("tool_result de array vira JSON, não [object Object]",
  tr.eventos[0]?.content?.includes("conteúdo") && !tr.eventos[0]?.content?.includes("[object"), tr.eventos[0]);
conferir("tool_result conta bytes do que foi enviado",
  tr.eventos[0]?.bytes === Buffer.byteLength(tr.eventos[0]?.content ?? ""), tr.eventos[0]);

// `result` fecha o turno. Sem `turn_done` a interface fica presa em "pensando"
// para sempre, sem erro nenhum — o pior desfecho possível deste arquivo.
const fim = traduzir({ type: "result", usage: { input_tokens: 10, output_tokens: 5 }, total_cost_usd: 0.02 });
conferir("result soma os tokens", fim.eventos[0]?.tokens === 15, fim.eventos[0]);
conferir("custo vai marcado como ESTIMADO (assinatura não fatura por token)",
  fim.eventos[0]?.estimated === true, fim.eventos[0]);
conferir("result SEMPRE fecha com turn_done",
  fim.eventos[fim.eventos.length - 1]?.type === "turn_done", fim.eventos);

// 🔴 07/10/2026 — `total_cost_usd` é o custo da SESSÃO até aqui, não o do turno. Saía como o do turno e a
// página somava: na EOP-2 do dono um turno de 0,5 s e 0 tokens trouxe US$ 15,64 (a história inteira) e a Run
// parou num teto de US$ 10 que não tinha tocado. O custo do turno é a diferença; total MENOR que o
// anterior é sessão nova; resultado sem custo não mexe na linha de base.
const turno1 = traduzir({ type: "result", usage: { input_tokens: 100, output_tokens: 50 }, total_cost_usd: 5 });
conferir("o 1º turno de uma sessão nova: o custo do turno é o total", turno1.eventos[0]?.cost === 5 && turno1.eventos[0]?.cost_session === 5, turno1.eventos[0]);
conferir("o evento diz que `cost` já é do turno (cost_scope)", turno1.eventos[0]?.cost_scope === "turn", turno1.eventos[0]);
conferir("o estado leva o total da sessão ao turno seguinte", turno1.estado.custoDaSessao === 5, turno1.estado);
const turno2 = traduzir({ type: "result", usage: { input_tokens: 0, output_tokens: 0 }, total_cost_usd: 5 }, turno1.estado);
conferir("um turno que não gastou nada custa 0, mesmo com a sessão em US$ 5",
  turno2.eventos[0]?.cost === 0 && turno2.eventos[0]?.cost_session === 5, turno2.eventos[0]);
const turno3 = traduzir({ type: "result", usage: { input_tokens: 10, output_tokens: 10 }, total_cost_usd: 8.5 }, turno2.estado);
conferir("o turno seguinte custa só a diferença (8,5 − 5)", turno3.eventos[0]?.cost === 3.5 && turno3.estado.custoDaSessao === 8.5, turno3.eventos[0]);
const sessaoNova = traduzir({ type: "result", usage: { input_tokens: 1, output_tokens: 1 }, total_cost_usd: 0.4 }, turno3.estado);
conferir("total menor que o anterior é SESSÃO NOVA: o custo do turno é o total dela",
  sessaoNova.eventos[0]?.cost === 0.4 && sessaoNova.estado.custoDaSessao === 0.4, sessaoNova.eventos[0]);
const semCusto = traduzir({ type: "result", usage: { input_tokens: 1, output_tokens: 1 } }, turno3.estado);
conferir("resultado sem custo vale 0 e NÃO zera a linha de base",
  semCusto.eventos[0]?.cost === 0 && semCusto.estado.custoDaSessao === 8.5, semCusto);
const proximoDepoisDoSemCusto = traduzir({ type: "result", usage: { input_tokens: 1, output_tokens: 1 }, total_cost_usd: 9 }, semCusto.estado);
conferir("…e o turno depois dele custa a diferença certa, não a história inteira",
  proximoDepoisDoSemCusto.eventos[0]?.cost === 0.5, proximoDepoisDoSemCusto.eventos[0]);

// O que o `runTurn` faz com isso não é função pura — vive no laço de turnos —, então estas três são
// checagem de FONTE, na forma exata de cada guarda (não basta o nome estar no arquivo): o custo da
// sessão atravessa o turno e volta, o orçamento do turno é o teto SOBRE o custo da sessão, e o teto de
// iterações da Run não vira `maxTurns` do SDK.
conferir("runTurn leva o custo da sessão de um turno ao outro (entra no estado e volta dele)",
  /let estado = \{ sessionId, sawTextDelta: false, retryShown: false, custoDaSessao \};/.test(fonte) && /custoDaSessao = estado\.custoDaSessao;/.test(fonte), null);
conferir("o orçamento do SDK é o teto sobre o custo da sessão (orcamentoDoTurno), não o teto cru",
  /const orcamento = orcamentoDoTurno\(RUN\.maxBudgetUsd, custoDaSessao\);/.test(fonte) && /maxBudgetUsd: orcamento \}/.test(fonte) && !/maxBudgetUsd: RUN\.maxBudgetUsd/.test(fonte), null);
conferir("o teto de iterações da Run NÃO entra nas opções do SDK como maxTurns",
  !/\.\.\.\(RUN\.maxTurns/.test(fonte) && !/maxTurns: RUN/.test(fonte), null);

// E o erro não pode engolir o fechamento: sem `turn_done`, a tela trava mesmo
// tendo mostrado o erro.
const err = traduzir({ type: "result", subtype: "error", result: "estourou" });
conferir("result de erro emite error E turn_done",
  err.eventos.map((e) => e.type).join(",") === "usage,error,turn_done", err.eventos.map((e) => e.type));

// ⚠️ O SDK NUNCA manda `subtype: "error"` num `result` — a régua acima fixa um
// contrato que só existia neste arquivo. Medido nos tipos da 0.3.258 (10/09/2026):
// o erro chega como `subtype: "success"` com `is_error: true` e o texto em `result`
// (turno que morreu num erro de API), ou como `error_during_execution` /
// `error_max_turns` / `error_max_budget_usd` / `error_max_structured_output_retries`,
// com a lista em `errors`. Até a 1.4.38 nenhum desses casava com o `if`, e um turno
// morto por 401 fechava a timeline como `usage` + `turn_done` — sem linha de erro,
// que é a família de defeito que este arquivo existe para pegar. Com os tetos da
// run (B2 do RUN-20260910), o silêncio esconderia um teto estourado.
const tipos = (r) => r.eventos.map((e) => e.type).join(",");
const api401 = traduzir({ type: "result", subtype: "success", is_error: true, result: "API Error: 401 Unauthorized", usage: { input_tokens: 1, output_tokens: 0 } });
conferir("success com is_error é ERRO na tela, e o texto é o do result",
  tipos(api401) === "usage,error,turn_done" && api401.eventos[1]?.message?.includes("401"), api401.eventos);
const exec = traduzir({ type: "result", subtype: "error_during_execution", is_error: true, errors: ["a ferramenta morreu no meio"] });
conferir("error_during_execution é ERRO na tela, com o texto de `errors`",
  tipos(exec) === "usage,error,turn_done" && exec.eventos[1]?.message?.includes("morreu"), exec.eventos);
// Teto estourado NÃO é erro: é o runner parando onde mandaram parar. Vira `warn`
// (a forma que o `anna` usa para o teto dele) e fecha o turno — a página decide se
// continua, e a linha diz por que parou.
const teto = traduzir({ type: "result", subtype: "error_max_turns", is_error: true, errors: [] });
conferir("error_max_turns é AVISO + turn_done, não erro", tipos(teto) === "usage,warn,turn_done", teto.eventos);
const custo = traduzir({ type: "result", subtype: "error_max_budget_usd", is_error: true, errors: [] });
conferir("error_max_budget_usd é AVISO + turn_done, não erro", tipos(custo) === "usage,warn,turn_done", custo.eventos);
conferir("A spending cap stays a plain warning so Code can close the Run normally",
  custo.eventos[1].message.includes("teto de custo") && !("interruption" in custo.eventos[1]), custo.eventos);
const rejected = traduzir({ type: "rate_limit_event", rate_limit_info: {
  status: "rejected", rateLimitType: "five_hour", resetsAt: 1800000000,
} });
const capped = traduzir({ type: "result", subtype: "error_max_budget_usd", is_error: true, total_cost_usd: 0.5 }, rejected.estado);
conferir("A spending cap takes precedence over earlier rate-limit metadata without dropping the cost",
  tipos(capped) === "usage,warn,turn_done" && capped.eventos[0].cost === 0.5
  && capped.eventos.every(ev => !ev.interruption), capped.eventos);
const limited = traduzir({ type: "result", is_error: true }, rejected.estado);
conferir("A rejected plan window survives until a failed result",
  limited.eventos[1].interruption?.kind === "plan_limit" && limited.eventos[1].interruption?.window === "five_hour"
  && limited.eventos[1].interruption?.resets_at === new Date(1800000000000).toISOString(), limited.eventos);
const retry = traduzir({ type: "system", subtype: "api_retry", usage_limit: { resets_at: 1800000000 } });
conferir("An internal retry does not close a turn", tipos(retry) === "warn" &&
  retry.eventos[0].interruption?.kind === "provider_retry", retry.eventos);
const ordinary = traduzir({ type: "result", is_error: true, result: "rate limit" });
conferir("Error text cannot identify a quota", !ordinary.eventos[1].interruption, ordinary.eventos);

// The SDK also calls a temporary throttle, high demand and missing usage credits "rate_limit".
function failedClaudeTurn(...messages) {
  let state;
  for (const msg of messages) state = traduzir(msg, state).estado;
  return traduzir({ type: "result", subtype: "success", is_error: true, result: "Provider detail" }, state).eventos[1];
}
const refusal = (rateLimitType, extra = {}) => ({ type: "rate_limit_event",
  rate_limit_info: { status: "rejected", rateLimitType, resetsAt: 1800000000, ...extra } });
const throttle = { type: "assistant", error: "rate_limit" };
for (const [label, messages] of [
  ["bare rate limit", [throttle]],
  ["no window", [refusal(undefined), throttle]],
  ["unknown window", [refusal("unknown"), throttle]],
  ["overage", [refusal("overage", { overageDisabledReason: "out_of_credits" }), throttle]],
  ["paid credits", [refusal("five_hour", { isUsingOverage: true }), throttle]],
  ["credits required", [refusal("five_hour", { errorCode: "credits_required" }), throttle]],
  ["shared spend cap", [refusal("seven_day", { limitScope: "group_pool" }), throttle]],
  ["billing error", [refusal("five_hour"), { type: "assistant", error: "billing_error" }]],
  ["subagent failure", [refusal("five_hour"), { ...throttle, parent_tool_use_id: "child" }]],
  ["recovered request", [refusal("five_hour"), { type: "assistant" }, throttle]],
  ["retry", [refusal("five_hour"), { type: "system", subtype: "api_retry" }, throttle]],
  ["a repeated retry", [{ type: "system", subtype: "api_retry" }, refusal("five_hour"), { type: "system", subtype: "api_retry" }, throttle]],
]) {
  const failure = failedClaudeTurn(...messages);
  conferir(`Claude preserves the provider error for ${label}`,
    failure.type === "error" && failure.message === "Provider detail" && !failure.interruption, failure);
}
for (const window of ["five_hour", "seven_day", "seven_day_opus", "seven_day_sonnet", "seven_day_overage_included"]) {
  const failure = failedClaudeTurn(refusal(window), throttle);
  conferir(`Claude identifies the rejected ${window} window`,
    failure.interruption?.kind === "plan_limit" && failure.interruption.window === window, failure);
}
for (const error of ["overloaded", "server_error"]) {
  const failure = failedClaudeTurn(refusal("five_hour"), { type: "assistant", error });
  conferir(`Claude reports ${error} as unavailable`, failure.interruption?.kind === "unavailable", failure);
}
// E o turno normal continua limpo: `success` sem `is_error` não ganha nem aviso.
const limpo = traduzir({ type: "result", subtype: "success", is_error: false, result: "pronto" });
conferir("success sem is_error fecha limpo (só usage e turn_done)", tipos(limpo) === "usage,turn_done", limpo.eventos);

// Mensagem de tipo desconhecido não pode explodir nem inventar evento: SDK novo
// manda tipos que este runner não conhece, e derrubar o turno por isso seria
// trocar uma funcionalidade que falta por uma sessão perdida.
conferir("tipo desconhecido é ignorado sem estourar", traduzir({ type: "coisa_nova" }).eventos.length === 0, null);
conferir("mensagem nula é ignorada sem estourar", traduzir(null).eventos.length === 0, null);

// ── `--version`: a sonda de que o desktop depende ────────────────────────────
//
// ⚠️ Não é detalhe de conveniência. O `engine_status()` do desktop roda o binário
// com `--version` e trata a saída como o NÚMERO. Até a 1.1.32 o runner ignorava a
// flag, subia em modo host, recebia EOF no stdin e saía — devolvendo NDJSON de
// arranque, que a ponte mostraria como se fosse a versão. Sonda que responde
// qualquer coisa é pior que sonda que não responde: "encontrado, mas não
// respondeu" o desktop sabe classificar; lixo exibido como fato, não.
//
// E o subprocesso roda SEM `npm install` neste repo, de propósito: é assim que se
// prova que o `--version` não depende do SDK.
{
  const { execFileSync } = await import("node:child_process");
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "claude-runner/package.json"), "utf8"));
  let saida = "";
  try {
    saida = execFileSync(process.execPath, [resolve(ROOT, "claude-runner/claude-runner.mjs"), "--version"],
      { encoding: "utf8", timeout: 15000 }).trim();
  } catch (e) {
    saida = `ERRO: ${e?.message ?? e}`;
  }
  conferir("--version responde e sai com 0", saida.startsWith("claude-runner "), saida);
  // ⚠️ O que esta régua prova E o que ela NÃO prova. Ela lê o `package.json` do
  // runner e compara — então prova que o runner REPORTA o próprio portador, não
  // que o portador está em dia. Dessincronizar os dois juntos passa aqui (medido:
  // a reversão voltou verde). Quem prova a sincronia é o `npm run prova:bump`,
  // onde `claude-runner/package.json` entrou como portador na 1.1.33 — e lá a
  // mesma reversão derruba o build nomeando o arquivo. Duas provas, cada uma com
  // a sua metade; escrever aqui que esta cobre as duas seria o verde mentindo.
  conferir("--version reporta o portador do próprio runner",
    saida === `claude-runner ${pkg.version}`, saida);
  conferir("--version não vaza NDJSON de arranque", !saida.includes('{"type"'), saida);
}

if (falhas.length) {
  console.error(`[prova-runner] FALHOU: ${falhas.length} régua(s)`);
  for (const f of falhas) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log("[prova-runner] OK: prompt, SDK events, interruption reasons and version.");
