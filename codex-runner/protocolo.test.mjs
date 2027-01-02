// Rulers for the translation layer. They are the only part of this runner that can
// be tested without a live Codex — `codex-runner.mjs` spawns a child and owns
// stdio, so it runs on import. Same split, and same reason, as `politica.mjs` on
// the Claude side.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  PEDIDOS_QUE_BLOQUEIAM,
  decisaoParaResposta,
  ehDecisao,
  filesOfChange,
  lerSandboxExterno,
  pedidoParaGate,
  POLITICA,
  POLITICA_EXTERNA,
  politicaValida,
  SANDBOX_EXTERNO_DO_TURNO,
  traduzirNotificacao,
  sandboxDoTurno,
} from "./protocolo.mjs";

test("a política é UMA, e é a que a medição M provou", () => {
  // Nao ha seletor de nivel no motor Codex. Manual/Edit/Auto seriam tres rotulos
  // sobre um comportamento so — a pill mentindo de tres jeitos.
  assert.equal(POLITICA.askForApproval, "on-request");
  assert.equal(POLITICA.sandboxMode, "workspace-write");
});

test("`never` e `danger-full-access` nunca são política válida", () => {
  // 🔴 A regua central. `never` faz o Codex nao perguntar NEM na fronteira, e
  // `danger-full-access` tira o sandbox — os dois transformam este motor num modo
  // sem cerca com a pill ainda dizendo "fronteira com cartão". Se alguem
  // reintroduzir seletor de nivel, e aqui que morde.
  assert.equal(politicaValida(POLITICA), true);
  assert.equal(politicaValida({ askForApproval: "never", sandboxMode: "workspace-write" }), false);
  assert.equal(politicaValida({ askForApproval: "on-request", sandboxMode: "danger-full-access" }), false);
  assert.equal(politicaValida(null), false);
});

test("a decisão usa o vocabulário do pedido, que é diferente entre v1 e v2", () => {
  // v1 responde ReviewDecision; v2 responde accept/decline. Mandar o vocabulário
  // errado é recusado pelo servidor, e o turno fica PENDURADO — a falha parece
  // travamento, não erro, e é por isso que isto tem teste.
  assert.deepEqual(decisaoParaResposta("execCommandApproval", "approve"), { decision: "approved" });
  assert.deepEqual(decisaoParaResposta("execCommandApproval", "always"), { decision: "approved_for_session" });
  assert.deepEqual(decisaoParaResposta("execCommandApproval", "reject"), { decision: "denied" });

  const v2 = "item/commandExecution/requestApproval";
  assert.deepEqual(decisaoParaResposta(v2, "approve"), { decision: "accept" });
  assert.deepEqual(decisaoParaResposta(v2, "always"), { decision: "acceptForSession" });
  assert.deepEqual(decisaoParaResposta(v2, "reject"), { decision: "decline" });
});

test("decisão desconhecida NEGA", () => {
  // O default do desconhecido é o não. Um valor novo vindo do host não pode virar
  // aprovação por descuido de tabela.
  assert.deepEqual(decisaoParaResposta("item/fileChange/requestApproval", "talvez"), { decision: "decline" });
  assert.deepEqual(decisaoParaResposta("execCommandApproval", ""), { decision: "denied" });
});

test("pedido de comando vira cartão com o comando à vista", () => {
  const g = pedidoParaGate({
    id: 7,
    method: "item/commandExecution/requestApproval",
    params: { command: ["rm", "-rf", "build"], reason: "limpar artefatos" },
  });
  assert.equal(g.type, "gate_request");
  assert.equal(g.id, "7");
  assert.equal(g.scope, "Bash");
  assert.equal(g.preview.kind, "command");
  assert.equal(g.preview.command, "rm -rf build");
  assert.equal(g.preview.why, "limpar artefatos");
});

test("pedido de arquivo SEM patch não inventa diff", () => {
  // Os params da v2 não carregam o patch (ele veio antes, em notificação). Um
  // cartão mostrando um diff que o agente não propôs seria mentira com diff junto.
  const g = pedidoParaGate({
    id: "abc",
    method: "item/fileChange/requestApproval",
    params: { grantRoot: "/home/u/proj", reason: "editar fora do sandbox" },
  });
  assert.equal(g.scope, "Edit");
  assert.equal(g.preview.kind, "command");
  assert.match(g.preview.command, /apply file changes in \/home\/u\/proj/);
});

test("a card names the tool call it is about, and only when the server does", () => {
  const card = (method, params) => pedidoParaGate({ id: 0, method, params });
  for (const method of ["item/commandExecution/requestApproval", "item/fileChange/requestApproval"]) {
    const gate = card(method, { itemId: "call_7", reason: "x" });
    const call = traduzirNotificacao({ method: "item/started", params: { item: { id: "call_7", type: "commandExecution" } } });
    // The item is a second field, equal to the call and the result.
    assert.equal(gate.tool_call_id, call.id);
    for (const itemId of [undefined, null, "", 7]) assert.equal("tool_call_id" in card(method, { itemId }), false);
  }
});

test("every Codex request asks the person, under a text id", () => {
  assert.equal(PEDIDOS_QUE_BLOQUEIAM.size, 4);
  for (const method of PEDIDOS_QUE_BLOQUEIAM) {
    const gate = pedidoParaGate({ id: 0, method, params: { command: "npm install" } });
    assert.equal(gate.policy, "always", `${method}: the page's Auto level would approve it alone`);
    assert.equal(gate.id, "0", `${method}: the app records an open card only under a text id`);
  }
});

test("a file change card names the files the item brought, or says Codex did not", () => {
  const card = (method, params, files) => pedidoParaGate({ id: 0, method, params }, files).preview;
  const v2 = "item/fileChange/requestApproval";
  const files = filesOfChange([
    { path: "src/a.js", kind: { type: "add" }, diff: "x" },
    { path: "b.js", kind: { type: "update", move_path: "/etc/b.js" }, diff: "" },
  ]);
  assert.deepEqual(files, ["src/a.js", "b.js → /etc/b.js"]);
  assert.deepEqual(card(v2, { itemId: "c", reason: "outside" }, files),
    { kind: "command", command: "apply file changes", why: "src/a.js, b.js → /etc/b.js · outside" });
  assert.match(card(v2, { itemId: "c" }).why, /não informou os arquivos/);
  assert.match(card(v2, { itemId: "c" }, filesOfChange(undefined)).why, /did not name the files/);
  // The v1 request names them itself.
  assert.equal(card("applyPatchApproval", { fileChanges: { "c.js": { type: "delete", content: "" } } }).why, "c.js");
});

test("método que não bloqueia não vira cartão", () => {
  assert.equal(pedidoParaGate({ id: 1, method: "item/tool/call", params: {} }), null);
  assert.equal(pedidoParaGate(null), null);
  assert.ok(PEDIDOS_QUE_BLOQUEIAM.has("applyPatchApproval"));
});

test("a resposta do agente vira texto, e o item completo NÃO repete", () => {
  assert.deepEqual(
    traduzirNotificacao({ method: "item/agentMessage/delta", params: { delta: "oi" } }),
    { type: "text", delta: "oi" },
  );
  // Se `agentMessage` completo virasse texto, a resposta inteira apareceria uma
  // segunda vez embaixo da que foi streamada.
  assert.equal(
    traduzirNotificacao({ method: "item/completed", params: { item: { type: "agentMessage", text: "oi" } } }),
    null,
  );
});

test("uso vem do tokenUsage, em camelCase, e é o do TURNO", () => {
  // 🔴 Este teste nasceu de um defeito que o smoke ao vivo mostrou e nenhum teste
  // puro teria mostrado: a versão anterior lia `params.usage` no `turn/completed`,
  // que NÃO tem esse campo (os params são `{threadId, turn}`), e reportava
  // `tokens: 0` em todo turno. A conta estava certa; a forma é que era inventada.
  assert.equal(traduzirNotificacao({ method: "turn/completed", params: { turn: {} } }), null);

  const e = traduzirNotificacao({
    method: "thread/tokenUsage/updated",
    params: { tokenUsage: { last: { inputTokens: 100, outputTokens: 7, totalTokens: 107 } } },
  });
  assert.equal(e.type, "usage");
  assert.equal(e.tokens, 107);
  // O motor roda FORA do gateway: não há custo auditado a afirmar. `null` com
  // `estimated` é honesto; um número seria invenção.
  assert.equal(e.cost, null);
  assert.equal(e.estimated, true);

  // `last` é o turno; `total` é a thread inteira e subiria para sempre num
  // contador por turno.
  const soTotal = traduzirNotificacao({
    method: "thread/tokenUsage/updated",
    params: { tokenUsage: { last: { inputTokens: 2, outputTokens: 3 }, total: { totalTokens: 9999 } } },
  });
  assert.equal(soTotal.tokens, 5, "caiu no total da thread em vez do turno");
});

test("comando executado vira tool_call e tool_result", () => {
  const call = traduzirNotificacao({
    method: "item/started",
    params: { item: { id: "i1", type: "commandExecution", command: "ls" } },
  });
  assert.equal(call.type, "tool_call");
  assert.equal(call.name, "Bash");
  assert.equal(call.id, "i1");

  const res = traduzirNotificacao({
    method: "item/completed",
    params: { item: { id: "i1", type: "commandExecution", aggregatedOutput: "a\nb" } },
  });
  assert.equal(res.type, "tool_result");
  assert.equal(res.content, "a\nb");
  assert.equal(res.bytes, 3);
});

test("o desconhecido é ignorado, não vira ruído nem quebra", () => {
  // O app-server publica 68 notificações; a maioria é de superfície que o SHVIA
  // não tem. Reencaminhar tudo encheria a timeline; falhar no desconhecido faria
  // de toda release do Codex uma quebra aqui.
  for (const m of ["thread/realtime/started", "marketplace/updated", "fs/changed", undefined]) {
    assert.equal(traduzirNotificacao({ method: m, params: {} }), null);
  }
});

test("erro do servidor chega COM o texto, que vem aninhado", () => {
  // 🔴 O payload real, capturado em 09/09/2026. Lendo `params.message` isto virava
  // "unknown error" — a única cópia do que o servidor disse, descartada.
  const e = traduzirNotificacao({
    method: "error",
    params: {
      error: { message: "Reconnecting... 2/5", additionalDetails: "the model `x` does not exist" },
      willRetry: true,
    },
  });
  assert.match(e.message, /Reconnecting/);
  assert.match(e.message, /does not exist/, "perdeu o additionalDetails, que é a metade útil");
  // Retentativa NÃO é falha: vira aviso, senão a timeline declara morto um turno vivo.
  assert.equal(e.type, "warn");

  const fatal = traduzirNotificacao({ method: "error", params: { error: { message: "boom" } } });
  assert.deepEqual(fatal, { type: "error", message: "boom" });

  // Nunca "unknown error" mudo: sem texto, diz que não veio descrição.
  assert.match(traduzirNotificacao({ method: "error", params: {} }).message, /sem descrição/);
  assert.equal(
    traduzirNotificacao({ method: "configWarning", params: { summary: "projeto não confiável" } }).type,
    "warn",
  );
});

test("Only a terminal error with evidence from the Codex plan interrupts the queue", () => {
  const plan = { limitId: "codex", rateLimitReachedType: "rate_limit_reached" };
  const outcome = (codexErrorInfo, willRetry = false, limits = plan) => traduzirNotificacao({
    method: "error", params: { error: { message: "usage limit", codexErrorInfo }, willRetry },
  }, limits);
  assert.deepEqual(outcome("usageLimitExceeded").interruption, {
    kind: "plan_limit", engine: "codex", window: null, resets_at: null,
  });
  assert.equal(outcome("usageLimitExceeded", true).interruption.kind, "provider_retry");
  assert.equal(outcome("serverOverloaded").interruption.kind, "unavailable");
  assert.equal(outcome("other").interruption, undefined);
  for (const limits of [
    null, {}, { limitId: "codex" }, { ...plan, limitId: "codex_luna" },
    { ...plan, individualLimit: {} }, { ...plan, rateLimitReachedType: "workspace_owner_credits_depleted" },
    { ...plan, rateLimitReachedType: "workspace_member_usage_limit_reached" },
  ]) {
    assert.deepEqual(outcome("usageLimitExceeded", false, limits), { type: "error", message: "usage limit" });
  }
});

test("a decisão do cartão de id ZERO é aceita", () => {
  // 🔴 O app-server numera os pedidos DELE a partir de zero, então o primeiro
  // cartão de toda sessão chega com `id: 0`. A versão anterior testava
  // `msg.id && msg.decision` — zero é falsy, a decisão era descartada, o runner
  // nunca respondia e o turno pendurava para sempre. Congelamento sem erro, no
  // primeiro cartão que a pessoa veria neste motor.
  assert.equal(ehDecisao({ id: 0, decision: "reject" }), true, "id 0 foi descartado de novo");
  assert.equal(ehDecisao({ id: "abc", decision: "approve" }), true);

  // E o que NÃO é decisão continua fora.
  assert.equal(ehDecisao({ type: "user", text: "oi" }), false);
  assert.equal(ehDecisao({ type: "exit" }), false);
  assert.equal(ehDecisao({ id: 3 }), false, "sem decision não é decisão");
  assert.equal(ehDecisao(null), false);
});

// ── validação de payload contra o schema do próprio Codex ────────────────────
import { ESQUEMA_DO_METODO, validarPayload } from "./esquema.mjs";

test("campo inventado é RECUSADO — foi assim que o `sandboxMode` apareceu", () => {
  // 🔴 O caso real, na primeira execução do validador: este runner mandava
  // `sandboxMode` para o `thread/start` desde a primeira linha. O campo NÃO existe
  // (é `sandbox`), e o servidor o descartava em silêncio — a política que eu
  // achava estar definindo nunca foi definida, e o que eu media era o default do
  // Codex. Campo errado não falha: ele SOME.
  const p = validarPayload("thread/start", { cwd: "/x", sandboxMode: "workspace-write" });
  assert.equal(p.length, 1);
  assert.match(p[0], /sandboxMode.*não existe/);

  // E a forma certa passa.
  assert.deepEqual(validarPayload("thread/start", { cwd: "/x", sandbox: "workspace-write", approvalPolicy: "on-request" }), []);
});

test("campo obrigatório ausente é recusado", () => {
  assert.match(validarPayload("turn/start", { threadId: "t" })[0], /obrigatório `input`/);
  assert.deepEqual(validarPayload("turn/start", { threadId: "t", input: [] }), []);
});

test("tipo errado é recusado", () => {
  assert.match(validarPayload("command/exec", { command: "ls" })[0], /devia ser array/);
  assert.deepEqual(validarPayload("command/exec", { command: ["ls"] }), []);
});

test("método que não mandamos não é afirmado", () => {
  // Não inventa reprovação sobre o que este runner não envia — uma régua que opina
  // sobre o que não conhece vira ruído e some do radar de quem a lê.
  assert.deepEqual(validarPayload("thread/list", { qualquer: 1 }), []);
  assert.ok(Object.keys(ESQUEMA_DO_METODO).includes("initialize"));
});

// ── a lista de segredos é IMPORTADA, não copiada ─────────────────────────────
import { caminhoProibido } from "../claude-runner/politica.mjs";
import { readFileSync } from "node:fs";

test("o aviso de segredo usa a MESMA lista do outro motor", () => {
  // 🔴 A régua é sobre a fonte, não sobre o resultado. Copiar os padrões para cá
  // passaria em qualquer teste de comportamento e divergiria no dia em que alguém
  // acrescentasse um padrão de um lado só — e a cópia que ficasse para trás seguiria
  // verde sem proteger nada. Então o que se trava é o `import`.
  const fonte = readFileSync(new URL("./codex-runner.mjs", import.meta.url), "utf8");
  assert.match(fonte, /from "\.\.\/claude-runner\/politica\.mjs"/, "a lista deixou de ser importada");
  assert.ok(!/function caminhoProibido/.test(fonte), "alguém copiou a função para cá");

  // E a lista importada reconhece o que precisa reconhecer.
  for (const nome of [".env", ".env.local", "id_rsa", "chave.pem", ".git"]) {
    assert.equal(caminhoProibido(nome), true, `${nome} deixou de contar como segredo`);
  }
  // `.env.example` é o contraexemplo que a lista já trata — nunca foi segredo.
  assert.equal(caminhoProibido(".env.example"), false);
  assert.equal(caminhoProibido("README.md"), false);
});

// ── PLAN turns (1.9.0) ────────────────────────────────────────────────────────
test("a plan turn runs read-only, and only the sandbox is overridden", () => {
  assert.deepEqual(sandboxDoTurno({ plano: true }), { type: "readOnly" });
  assert.deepEqual(sandboxDoTurno({ plano: true, anteriorFoiPlano: true }), { type: "readOnly" });
});

test("a normal turn after a normal turn sends no override at all", () => {
  assert.equal(sandboxDoTurno({}), null);
  assert.equal(sandboxDoTurno({ plano: false, anteriorFoiPlano: false, politicaDaThread: { type: "workspaceWrite" } }), null);
});

test("the turn after a plan turn puts back the THREAD's own policy, not one typed here", () => {
  const daThread = { type: "workspaceWrite", networkAccess: true, writableRoots: ["/srv/extra"] };
  assert.deepEqual(sandboxDoTurno({ plano: false, anteriorFoiPlano: true, politicaDaThread: daThread }), daThread,
    "what config.toml granted (network, extra roots) survives a plan turn");
  // Only when the server did not report its policy does the fallback appear.
  assert.deepEqual(sandboxDoTurno({ anteriorFoiPlano: true, politicaDaThread: null }), { type: "workspaceWrite" });
});

test("`plano` counts only when it is literally true", () => {
  for (const v of ["true", 1, "sim", {}]) assert.equal(sandboxDoTurno({ plano: v }), null, JSON.stringify(v));
});


test("the agent's plan leaves the runner as plan_update, whole, for ShvIA's Tasks tab (1.10.2)", () => {
  const ev = traduzirNotificacao({
    method: "turn/plan/updated",
    params: {
      threadId: "t", turnId: "u", explanation: "two steps",
      plan: [{ step: "Read the spec", status: "completed" }, { step: "Patch the runner", status: "inProgress" }],
    },
  });
  assert.deepEqual(ev, {
    type: "plan_update",
    plan: [{ step: "Read the spec", status: "completed" }, { step: "Patch the runner", status: "inProgress" }],
    explanation: "two steps",
  });
  // A malformed notification still gives an event with an empty plan, never a throw.
  assert.deepEqual(traduzirNotificacao({ method: "turn/plan/updated", params: {} }).plan, []);
});

// ── The external sandbox mode (1.28.0): the host's container is the boundary ──────────────────────

test("`danger-full-access` is a valid policy ONLY where the host declared the external mode", () => {
  assert.equal(politicaValida(POLITICA_EXTERNA), false, "without the declaration it is still the fence-less mode this ruler exists for");
  assert.equal(politicaValida(POLITICA_EXTERNA, { externo: true }), true);
  assert.equal(politicaValida({ askForApproval: "never", sandboxMode: "danger-full-access" }, { externo: true }), false,
    "`never` is refused in the external mode too: the approval cards are not given up");
  assert.equal(POLITICA_EXTERNA.askForApproval, "on-request");
});

test("the declaration is a directory path, or nothing, or an error that stops the engine", () => {
  assert.equal(lerSandboxExterno({}), null);
  assert.equal(lerSandboxExterno({ SHVIA_CODEX_SANDBOX_EXTERNO: "" }), null, "set but empty is off, like unset");
  assert.deepEqual(lerSandboxExterno({ SHVIA_CODEX_SANDBOX_EXTERNO: "/opt/shvia/motores" }), { fora: "/opt/shvia/motores" });
  assert.deepEqual(lerSandboxExterno({ SHVIA_CODEX_SANDBOX_EXTERNO: "/opt/shvia/motores///" }), { fora: "/opt/shvia/motores" }, "a trailing slash does not change where the proof writes");
  for (const ruim of ["motores", "./motores", "/a/../etc", "C:\\x", "/a\0b"]) {
    assert.ok(lerSandboxExterno({ SHVIA_CODEX_SANDBOX_EXTERNO: ruim }).erro, `${JSON.stringify(ruim)} must be an error, not a silent "mode off"`);
  }
});

test("every turn of the external mode carries the externalSandbox policy, plan flag or not", () => {
  for (const args of [{}, { plano: true }, { anteriorFoiPlano: true }, { politicaDaThread: { type: "dangerFullAccess" } }]) {
    assert.deepEqual(sandboxDoTurno({ ...args, externo: true }), SANDBOX_EXTERNO_DO_TURNO, JSON.stringify(args));
  }
  assert.equal(SANDBOX_EXTERNO_DO_TURNO.type, "externalSandbox");
  assert.equal(SANDBOX_EXTERNO_DO_TURNO.networkAccess, "restricted");
  assert.equal(Object.isFrozen(SANDBOX_EXTERNO_DO_TURNO), true, "a shared policy object must not be mutable by a caller");
});

test("command completion carries the app-server verdict and only a known integer exit code", () => {
  const result = (fields) => traduzirNotificacao({ method: "item/completed", params: {
    item: { type: "commandExecution", id: "i", aggregatedOutput: "Exit code 1", ...fields },
  } });
  const base = { type: "tool_result", name: "Bash", id: "i", bytes: 11, content: "Exit code 1" };
  assert.deepEqual(result({ status: "completed", exitCode: 0 }), { ...base, is_error: false, exit_code: 0 });
  assert.deepEqual(result({ status: "failed", exitCode: 124 }), { ...base, is_error: true, exit_code: 124 });
  assert.deepEqual(result({ status: "declined", exitCode: null }), { ...base, is_error: true });
  assert.deepEqual(result({ status: "failed" }), { ...base, is_error: true });
  assert.deepEqual(result({ exitCode: 7 }), { ...base, is_error: true, exit_code: 7 });
  assert.deepEqual(result({ status: "inProgress", exitCode: "0" }), base);
  assert.deepEqual(result({ exitCode: 0.5 }), base);
  assert.deepEqual(result({ status: "failed", exitCode: -1 }), { ...base, is_error: true });
  for (const [status, is_error] of [["completed", false], ["failed", true], ["declined", true]]) {
    assert.deepEqual(result({ type: "fileChange", status }), { ...base, name: "Edit", is_error });
  }
});
