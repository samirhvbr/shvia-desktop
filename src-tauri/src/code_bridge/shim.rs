//! The page side of the bridge: the JS shim that `window.__shviaCode` is, and the per-session
//! capability token it carries (only pages of a complete approved server origin get it, so an embedded
//! cross-origin frame that reaches the native handler is ignored). Split out of
//! `code_bridge.rs` in 1.6.41.

use super::*;

/// The session capability is injected only into a complete approved server origin
/// by `on_page_load`. Every page-to-Rust message must carry it in `__t`.
///
/// Fecha o furo do handler nativo ser alcançável por QUALQUER frame: o
/// `messageHandler`/`window.chrome.webview` existe para todos os frames da
/// webview, então um `<iframe>` cross-origin embutido na página poderia postar
/// `spawn`/`listTree`/`gitStatus` direto. Esse iframe NÃO consegue ler o token
/// (não injetado nele + closure do frame pai é cross-origin), então suas
/// mensagens são descartadas em `handle_message`. Uniforme nos 3 SOs — não
/// depende de API de origem de frame (que o webkit2gtk 2.0 não expõe).
pub(super) static BRIDGE_TOKEN: OnceLock<String> = OnceLock::new();

/// Token da sessão (gerado uma vez por processo). 32 hex, seguro em JS/JSON.
pub fn bridge_token() -> &'static str {
    BRIDGE_TOKEN
        .get_or_init(|| uuid::Uuid::new_v4().simple().to_string())
        .as_str()
}

/// Interpola o token de sessão no placeholder `__SHVIA_BRIDGE_TOKEN__` de um
/// script injetado (BRIDGE_JS e PRICE_ALERT_NOTIFY_JS). Chamado no `on_page_load`.
pub fn inject_token(js: &str) -> String {
    js.replace("__SHVIA_BRIDGE_TOKEN__", bridge_token())
        // `recursos.assinatura` (1.29.0) is true where the shell can give the client a terminal: Unix. The
        // methods exist everywhere, the capability does not, and the page asks the capability.
        .replace("__SHVIA_ASSINATURA__", if cfg!(unix) { "true" } else { "false" })
}

pub(crate) fn inject_code_document(nonce: &str) -> String {
    inject_token(BRIDGE_JS).replace("__SHVIA_CODE_DOCUMENT__", nonce)
}

/// O shim injetado em cada página (`on_page_load`). Define `window.__shviaCode`
/// (a API que a UI do Modo Code no SHVIA-WEB chama) e `window.__shviaDesktop`
/// (flag p/ o web mostrar o Modo Code SÓ onde a ponte existe). Autocontido, ES5,
/// self-guard: sem o handler nativo, não faz nada.
pub const BRIDGE_JS: &str = r#"(function () {
  if (window.__shviaCode) return;
  // Transporte página→Rust por WebView, escolhido por SO:
  //  - WebKit (Linux/macOS): window.webkit.messageHandlers.shviaCode.postMessage(str)
  //  - WebView2 (Windows):   window.chrome.webview.postMessage(str)
  // Rust→página é sempre eval (_reply/_emit). Sem nenhum dos dois → sem Modo
  // Code (fail-safe: não define __shviaCode e o web esconde o toggle).
  var wk = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.shviaCode;
  var w2 = window.chrome && window.chrome.webview;
  if (!wk && !w2) return;
  var documento = '__SHVIA_CODE_DOCUMENT__';
  Object.defineProperty(window, '__shviaCodeDocument', { value: documento });
  function sendNative(str) { if (wk) { wk.postMessage(str); } else { w2.postMessage(str); } }
  var reqs = {}, seq = 0, listeners = [];
  function post(action, data) {
    return new Promise(function (res, rej) {
      var id = documento + '-r' + (++seq);
      reqs[id] = { res: res, rej: rej };
      var msg = { action: action, reqId: id };
      if (data) for (var k in data) msg[k] = data[k];
      msg.__t = '__SHVIA_BRIDGE_TOKEN__'; // token de capacidade (ver bridge_token)
      sendNative(JSON.stringify(msg));
    });
  }
  // Mint only for the account that rendered this document. Keep the proof in this
  // closure and let native code verify it before it touches any local assessment.
  var pentestProof, pentestProofUntil = 0, pentestProofPending;
  function pentestPost(action, args) {
    function unavailable() {
      return { codigo: 'pentest_owner_required', error: 'Não foi possível verificar a conta do Pentest. Recarregue a página e tente novamente.' };
    }
    var account = document.querySelector('meta[name="pentest-account-id"]');
    var csrf = document.querySelector('meta[name="csrf-token"]');
    if (!account || !csrf) return Promise.reject(unavailable());
    if (!pentestProof || Date.now() >= pentestProofUntil) {
      if (!pentestProofPending) {
        pentestProofPending = fetch('/pentest/desktop-token', {
          method: 'POST', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf.content },
          body: JSON.stringify({ account_id: account.content })
        }).then(function (response) {
          if (!response.ok) throw unavailable();
          return response.json();
        }).then(function (data) {
          if (!data || typeof data.token !== 'string' || !data.token) throw unavailable();
          pentestProof = data.token;
          pentestProofUntil = Date.now() + 180000;
          return pentestProof;
        }).catch(function () { throw unavailable(); }).finally(function () { pentestProofPending = null; });
      }
    }
    return (pentestProofPending || Promise.resolve(pentestProof)).then(function (proof) {
      return post(action, Object.assign({}, args, { ownerProof: proof }));
    });
  }

  // Which local run a call is about (PT-33, recursos.pentestRuns, 1.43.0): a localId string, or {localId}. With none the
  // Desktop answers for the run a page before PT-33 was always shown (the newest live one of this window, else the newest).
  function pentestRun(o) {
    if (typeof o === 'string') return { localId: o };
    return o && typeof o.localId === 'string' ? { localId: o.localId } : {};
  }
  // An instruction file attached for this start or resume (recursos.pentestContext, 1.47.0): only the id travels.
  function pentestContext(o) {
    return o && typeof o.contextId === 'string' ? { contextId: o.contextId } : {};
  }

  window.__shviaCode = {
    // sessão do agente
    startPentest: function (o) { return pentestPost('startPentest', o || {}); },
    // Since 1.43.0 (PT-33) also {runs:[one object per run of this window, as the top level], capacity:{active, max},
    // problems:[{localId, reason:'still_running'|'busy'|'record'|'history'|'unavailable'}]}. The top level is the run `o` names.
    pentestStatus: function (o) { return pentestPost('pentestStatus', pentestRun(o)); },
    // Before an assessment (1.35.0): {docker:{state:'ready'|'not_running'|'missing'|'unknown'|'unsupported', canOpen (1.39.0)},
    // credentials:{state:'at_confirmation'}, autoResume:{enabled}}. Detection only: nothing is started or installed.
    pentestPreflight: function () { return post('pentestPreflight'); },
    // Resuming by itself when the provider's usage window closes (1.35.0). `o` = {enabled?: bool, cancel?: bool}; saving the switch
    // off also cancels a wait. Resolves with the same object as pentestStatus().autoResume: {enabled, covered, state:'none'|'waiting'|
    // 'resuming'|'cancelled'|'gave_up'|'failed', attempt, nextAttemptAt (ms since the epoch, or null), waitedMinutes, ceilingMinutes}.
    pentestAutoResume: function (o) { return pentestPost('pentestAutoResume', o || {}); },
    openPentestViewer: function (o) { return pentestPost('openPentestViewer', pentestRun(o)); },
    // The PDF report of THIS window's finished local run, saved where the person picks in the native dialog (1.42.0). It takes
    // nothing: the page names no run, path or file name, and never receives the bytes. Resolves {saved:true} or {saved:false}
    // (the person cancelled); rejects with a sentence when the run is still going, the engine cannot write it or the file cannot
    // be written. Offer it only when pentestStatus().canSavePdf === true.
    savePentestReport: function (o) { return pentestPost('savePentestReport', pentestRun(o)); },
    pentestCompatibility: function () { return post('pentestCompatibility'); },
    pentestInstallEngine: function () { return post('pentestInstallEngine'); },
    // The standing agreement to keep the engine up to date (1.40.0), given only in the install dialog. `o` = {enabled?: false}: with no
    // `enabled` it reads, with `false` it switches the agreement off; `true` is refused (E_PENTEST_AUTOUPDATE_DIALOG_ONLY). Resolves
    // with {enabled}. `pentestCompatibility().engine.autoUpdate` carries the same boolean.
    pentestEngineAutoUpdate: function (o) { return post('pentestEngineAutoUpdate', o || {}); },
    // Open Docker Desktop (1.39.0), on a Mac, when `pentestPreflight().docker.canOpen` is true. Takes no argument. Resolves with
    // {state:'opening'|'starting'|'ready'} (it returns as soon as the app is handed to the system, it does not wait for Docker
    // to answer: keep calling pentestPreflight). Rejects with E_PENTEST_DOCKER_UNSUPPORTED | _NOT_INSTALLED | _UNKNOWN.
    pentestOpenDocker: function () { return post('pentestOpenDocker'); },
    pentestLive: function (o) { return pentestPost('pentestLive', pentestRun(o)); },
    // What the agents of the local assessment are doing (1.37.0), from the engine's own files on this computer: nothing
    // here goes to the server. `o` = {after?: row id}; without it, the newest window. Resolves with {localId, activity:
    // {events:[{id, at, agent, kind:'say'|'user'|'call'|'result', text, tool?, truncated?}], agents:[{id, name, status}],
    // lastId, more}}; send `lastId` back as `after` to follow a running assessment. Credentials are masked by the engine
    // (best effort) and text is clipped. Rejects with a short text when the engine is too old or the run has no files yet.
    pentestActivity: function (o) { return pentestPost('pentestActivity', o || {}); },
    pausePentest: function (localId) { return pentestPost('pausePentest', { localId: localId }); },
    continuePentest: function (o) { return pentestPost('continuePentest', o || {}); },
    stopPentest: function (o) { return pentestPost('stopPentest', pentestRun(o)); },
    // IPv4 Search (recursos.varreduraIPv4, 1.31.0). `o` = {target:'10.100.100.0/22', ports?:'2000,8000-8080', timeoutMs?, probeAll?}.
    // Resolves with {scanId, cidr, addresses, ports, discoveryPorts} AFTER the person confirms in a native dialog; rejects with an
    // 'E_SCAN_*: text' string (E_SCAN_DECLINED when they say no). Progress, hosts as they answer and the final report arrive through
    // onEvent as {type:'ipv4_search_progress'|'ipv4_search_host'|'ipv4_search_done', scanId, ...}.
    ipv4SearchStart: function (o) { return post('ipv4SearchStart', o || {}); },
    ipv4SearchStop: function () { return post('ipv4SearchStop'); },
    // Packet capture for the Network "Traffic" tool (recursos.captura, 1.32.1). Everything below happens on THIS computer's own
    // interfaces; nothing captured goes anywhere but the file the person exports. Errors reject with an 'E_CODE: text' string.
    //   trafficInterfaces()                        -> [{id, name, description, isUp, isLoopback}]
    //   trafficPermissionStatus({interfaceId?})    -> {status: 'ready'|'needs_permission'|'missing_npcap'|'error'}
    //   trafficRequestPermission()                 -> {granted, status, reason?}  (one OS prompt, never silent); reason when not granted:
    //                                                 'cancelled' | 'needs_chmodbpf' (macOS) | 'needs_npcap' (Windows)
    //   trafficStart({interfaceId, filter})        -> {started:true} AFTER a native dialog the person accepts and the device opens
    //   trafficStop()                              -> {stopped}; the capture file stays for trafficExport until the next start
    //   trafficExport()                            -> {exported, path?} through a native save dialog
    // Rows arrive through onEvent as {type:'traffic_packet', total, notShown, packets:[{id,time,src,dst,protocol,length,summary,hex}]};
    // {type:'traffic_status', state:'stopped', reason} and {type:'traffic_error', code, error} say when and why it ended.
    trafficInterfaces: function () { return post('trafficInterfaces'); },
    trafficPermissionStatus: function (o) { return post('trafficPermissionStatus', o || {}); },
    trafficRequestPermission: function () { return post('trafficRequestPermission'); },
    trafficStart: function (o) { return post('trafficStart', o || {}); },
    trafficStop: function () { return post('trafficStop'); },
    trafficExport: function () { return post('trafficExport'); },
    // An instruction file for the next start or resume (recursos.pentestContext, 1.47.0, ADR-055). The Desktop opens its own
    // file picker and checks the file (regular, UTF-8 text, not empty, at most recursos.pentestContext bytes); the page never
    // gets its text or path. Resolves {attached:true, contextId, name, bytes} or {attached:false} (the person cancelled);
    // rejects with a sentence when the file is refused. Pass `contextId` to startPentest({token, contextId}) or
    // resumePentest({localId, contextId}); each id serves one start or resume of this window, then it is gone.
    attachPentestContext: function () { return pentestPost('attachPentestContext', {}); },
    // Drops an attachment the page no longer shows ("Remover"). Resolves {removed}.
    removePentestContext: function (contextId) { return pentestPost('removePentestContext', { contextId: contextId }); },
    resumePentest: function (o) { return pentestPost('resumePentest', Object.assign(pentestRun(o), pentestContext(o))); },
    reviewPentest: function (o) { return pentestPost('reviewPentest', pentestRun(o)); },
    retestPentest: function (localId, baselineRef) { return pentestPost('retestPentest', { localId: localId, baselineRef: baselineRef }); },
    spawn: function (o) { return post('spawn', o || {}); },   // erro de motor ausente vem {error, codigo} — ver claudeModels;  {projectDir, apiKey, model?, effort?, url?, engine?, modelDoClaude?, accountId?, autonomy?}  autonomy:{stopByHost, maxIterations, maxCostUsd} = a Run (RUN-20260910), só no motor claude;  engine:'claude' = assinatura; modelDoClaude:true = model/effort vieram de claudeModels(), nao do gateway; accountId = perfil de conta (ver claudeAccounts); sessao + retomavel:true + meta:{projectId, rotulo} = a sessão sobrevive a um reload e a página seguinte a retoma (recursos.retomada)
    send:  function (o, sessao) { return post('send', sessao ? { payload: o, sessao: sessao } : { payload: o }); }, // {type:'user',text} | {id,decision}; sessao = which session (recursos.sessoes)
    kill:  function (sessao) { return post('kill', sessao ? { sessao: sessao } : null); }, // sem sessao = a sessão única de antes da 1.8.0
    bindAgentOwner: function (token) { return post('bindAgentOwner', { token: token }); },
    clearAgentOwner: function () { return post('clearAgentOwner'); },
    saveAgentResumeState: function (snapshot) { return post('saveAgentResumeState', { snapshot: snapshot }); },
    // Minimal, read-only view for this verified document. A summary ID cannot drive a session.
    sessionSummaries: function () { return post('sessionSummaries'); },
    // A quota operation has its own action. Nest it to preserve the transport action.
    quotaCheck: function (o) { return post('quotaCheck', { quota: o || {} }); },
    resumeQuota: function (o) { return post('resumeQuota', { quota: o || {} }); },
    cancelQuota: function (o) { return post('cancelQuota', { quota: o || {} }); },
    sessions: function () { return post('sessions'); }, // {janela, sessoes:[{sessao, seq, ocupado, encerrada, anexada, abertos, info}]} — as retomáveis desta janela (recursos.retomada)
    attach: function (sessao, desde) { return post('attach', { sessao: sessao, desde: desde || 0 }); }, // {ate, lacuna, encerrada}; as linhas depois de `desde` chegam em seguida pelo onEvent
    onEvent: function (cb) { if (typeof cb === 'function') listeners.push(cb); },
    // pasta / vínculo
    // `inicio` (1.45.1): the folder the dialog opens at. Only a string is passed on; picking still needs the person.
    // -> {path} once the folder is in the authorized list on disk | {path:null, canceled:true} when the person cancels.
    // Rejects with {error, codigo} when the list could not be read or written (1.46.16): nothing was authorized and the
    // list on disk is as it was. `codigo`: autorizacoes_sem_permissao, autorizacoes_ilegiveis,
    // autorizacoes_sem_permissao_de_gravacao, autorizacoes_nao_gravadas, pasta_inacessivel, and since 1.47.8
    // pasta_nome_nao_representavel (the folder's picked or real path is not valid text, so it is not stored).
    pickFolder: function (inicio) { return post('pickFolder', typeof inicio === 'string' && inicio ? { inicio: inicio } : null); },
    // Escolhe arquivos com o diálogo NATIVO, que abre na última pasta usada
    // (o <input type="file"> do WebView não deixa escolher a pasta inicial e
    // caía sempre nos favoritos — queixa de 03/08). Devolve os BYTES, porque
    // a página não tem acesso ao disco: {files:[{name, dataBase64, size}],
    // skipped:[str]}. Cancelar volta {files:[], canceled:true}.
    pickFiles: function () { return post('pickFiles'); },
    // Salva artefato gerado (imagem/código) com diálogo nativo do SO. A PÁGINA
    // manda os bytes — ela tem a sessão autenticada, o Rust não. {name, dataBase64}
    // → {saved:true, path} | {saved:false} quando o usuário cancela.
    saveFile: function (o) { return post('saveFile', o || {}); },
    // The agent's device commands (recursos.aparelho, ADR-039). `comando` is one of
    // aparelhoStatus().comandos; `motivo` is the agent's reason, shown to the person AS the
    // agent's; `args` per command ({titulo, texto} for system.notify). Off in the tray, every
    // command fails with codigo 'desligado'; refused by the person, 'recusado'; answered after the
    // request's ceiling, 'expirou' and nothing is read or captured. `restante` (optional integer, seconds,
    // 1.12.3) is how long the page says the request still has; the desktop takes the smaller of it and
    // its own 170 s, and a `restante` of 0 or less answers 'expirou' without opening anything. Absent
    // (a page that does not send it) means its own 170 s; an older shell ignores the argument.
    // `conversa` (optional, 1.46.0): the conversation the turn belongs to. The agent's browser is opened
    // for one, and another conversation's agent gets `outra_conversa`; an older shell ignores it.
    aparelho: function (comando, motivo, args, restante, conversa) { return post('aparelho', { comando: comando, motivo: motivo || '', args: args || {}, restante: restante, conversa: conversa }); },
    aparelhoStatus: function () { return post('aparelhoStatus'); }, // {ligado, comandos:[...]}
    // Who holds the agent's browser (recursos.navegadorControle, 1.46.0, ADR-054). Each answers
    // {janela, dono:'agente'|'pessoa', sessao, conversa}; every change also arrives as the event
    // {type:'navegador_controle', ...the same fields}. The page only shows it: while the person holds the
    // window, the app refuses every browser command itself (`pessoa_no_controle`).
    navegadorControle: function () { return post('navegadorControle'); },
    // Takes the window from the agent and brings it forward. Fails 'sem_janela' with no window.
    navegadorAssumir: function (conversa) { return post('navegadorAssumir', { conversa: conversa }); },
    // Hands back the takeover `sessao`, from the conversation the window was opened for: 'sessao_antiga'
    // when that takeover already ended, 'outra_conversa' from another conversation.
    navegadorDevolver: function (sessao, conversa) { return post('navegadorDevolver', { sessao: sessao, conversa: conversa }); },
    // The person stopped a turn of `conversa`: whatever the agent asked and is still waiting, a dialog on
    // screen included, does nothing after this. {cancelado: bool}.
    navegadorCancelar: function (conversa) { return post('navegadorCancelar', { conversa: conversa }); },
    // Item D3: grava a config de um cliente de CLI no host. {client, baseUrl, apiKey, model}
    // → {written:true, path, backup:null} | {written:false} when native consent is cancelled.
    // Credential-bearing old contents stay in memory; no persistent backup is created.
    // `client` só aceita 'continue' | 'claude-code' | 'env' — os outros do gerador da web
    // não produzem arquivo.
    writeCliConfig: function (o) { return post('writeCliConfig', o || {}); },
    // -> {path|null}. Rejects with {erro, codigo} (vinculos_sem_permissao, vinculos_ilegiveis, vinculos_corrompidos) when the
    // bindings file cannot be read: that is not "no binding" (1.46.16).
    getBinding: function (pid) { return post('getBinding', { projectId: pid }); },
    // -> {ok:true} once the binding is on disk. Rejects with {erro, codigo}: pasta_nao_autorizada (outside the fence),
    // projeto_invalido (no pid), vinculos_sem_permissao_de_gravacao / vinculos_nao_gravados (nothing changed on disk).
    setBinding: function (pid, path) { return post('setBinding', { projectId: pid, path: path }); },
    // The folder panel's four actions and spawn refuse a folder outside the fence with codigo 'pasta_nao_autorizada'. Since
    // 1.46.16 a blank or malformed authorized list refuses with that same codigo plus motivo 'autorizacoes_vazias' /
    // 'autorizacoes_corrompidas' (picking the folder again starts the list over), and an unreadable list with
    // codigo 'autorizacoes_sem_permissao' / 'autorizacoes_ilegiveis'.
    // painel da pasta (read-only, pelo app)
    gitStatus: function (path) { return post('gitStatus', { path: path }); },
    listTree: function (path) { return post('listTree', { path: path }); },
    // Diff de UM arquivo, para a aba "Alterações" do painel abrir ao clique.
    // → {ok:true, diff, truncated, staged, revision: string | null} | {ok:false, erro}
    // `staged`: o arquivo pode estar no índice (git add) e aí o diff da árvore de
    // trabalho vem VAZIO — a página precisa saber que "vazio" ali significa
    // "já preparado", não "sem mudança".
    gitDiff: function (path, file) { return post('gitDiff', { path: path, file: file }); },
    // Prévia de UM arquivo, para a árvore da aba "Arquivos" abrir ao clique.
    // → {ok:true, content, truncated, binary, bytes} | {ok:false, erro}
    // `binary`: arquivo com NUL vem com content vazio — a página mostra o tamanho,
    // não os bytes. `truncated`: arquivo grande é cortado (é prévia, não editor).
    readFile: function (path, file) { return post('readFile', { path: path, file: file }); },
    // Catálogo do motor Claude Code, perguntado ao Agent SDK (não é o catálogo
    // do gateway). Cada item traz supportsEffort + supportedEffortLevels, para a
    // UI listar o que existe e DESABILITAR o que não se aplica.
    // → {modelos:[{value,resolvedModel,displayName,description,supportsEffort,supportedEffortLevels}]} | {erro, codigo?}
    // `codigo` ('runner_ausente'|'codex_ausente') existe para a tela escolher a LÍNGUA: o `erro`
    // é português e a tela é bilíngue. Sem código conhecido, mostre o `erro` — é a reserva.
    //
    // `{accountId}` escolhe SOB QUAL CONTA o catálogo é perguntado (ADR-033). Sem ele, a
    // conta padrão do CLI. O catálogo é por conta: assinaturas diferentes oferecem modelos
    // diferentes, e uma lista carregada sob outra conta é um alvo que o turno vai recusar.
    codexModels: function () { return post('codexModels', {}); },
    claudeModels: function (o) { return post('claudeModels', o || {}); },
    // The Usage tab (recursos.uso, 1.27.0): an account's plan limits, read by the engine's own client.
    // → {type:'uso', plano, janelas:[{chave, nome, minutos, usado, renova}], semJanelas?} | {erro, codigo}
    //   chave: 'cinco_horas' | 'semanal' | 'semanal_modelo' (nome = the server's label, e.g. 'Fable')
    //          | 'credito_extra' | 'janela' (minutos = its length); usado = PERCENT USED, 0-100 or null
    //   codigo: 'uso_indisponivel' (this engine version cannot read it) | 'runner_sem_uso' (an old
    //           runner ignored the flag) | 'uso_falhou' — and an absent engine's own codes.
    // {accountId} picks the Claude profile, like claudeModels. No tokens: a control request.
    claudeUsage: function (o) { return post('claudeUsage', o || {}); },
    codexUsage: function () { return post('codexUsage', {}); },
    // Perfis de conta do Claude Code desta máquina (ADR-033).
    // → {contas:[{id,rotulo,disponivel,motivo}], selecionada}
    //
    // `disponivel` é o diretório de configuração EXISTIR — não é promessa de login válido,
    // e o rótulo é palavra do usuário, não identidade verificada de organização. A página
    // manda um `id` da lista, NUNCA um caminho: quem traduz id→diretório é o Rust, e é essa
    // a mesma linha do ADR-026 (a página propõe valores) e do ADR-031 (a cerca vem do gesto).
    claudeAccounts: function () { return post('claudeAccounts'); },
    // Pergunta ao SHELL quais funções trocam de conta. Gesto explícito (botão), nunca no
    // boot: sobe um shell interativo. → {candidatos:[{alias,var,dir,disponivel}]}
    // Instala o `claude-runner` a partir da fonte que veio NO INSTALADOR. Gesto
    // explícito: baixa pacote da rede e leva segundos. → {saida} | {erro, codigo}
    // codigo: 'recursos_ausentes' (build sem a fonte) | 'bash_ausente' | 'powershell_ausente' (Windows) | 'instalacao_falhou'
    // O `erro` de 'instalacao_falhou' é a saída INTEIRA do install.sh — mostre como veio.
    // Portão 2 — o login pela tela. `status` é leitura pura e sem cota.
    // → {loggedIn, email, subscriptionType, proveniencia, proveniencia_motivo?} | {erro, codigo}
    //
    // 🔴 `proveniencia` diz se dá para AFIRMAR que a resposta veio do perfil pedido:
    //   'confirmada'      → vale o `loggedIn`
    //   'nao_confirmavel' → TERCEIRO ESTADO ("não consegui perguntar"), NUNCA "não conectado"
    //
    // Perfil de credencial é sempre 'nao_confirmavel', e não é defeito do cliente: a
    // variável dele move só a chave, então o `configDirectory` volta sendo a casa padrão
    // por desenho. Renderizar isso como "não conectado" manda refazer um login de pé.
    claudeAuthStatus: function (o) { return post('claudeAuthStatus', o || {}); },
    // `Start` devolve a URL e DEIXA o cliente vivo esperando o código; `Code` o entrega.
    // Um por vez: começar de novo cancela o anterior (o código só vale para o PKCE que o gerou).
    claudeAuthLoginStart: function (o) { return post('claudeAuthLoginStart', o || {}); },  // → {url, login} | {erro, codigo}; codigo 'cancelado' = the person said no in the native dialog (1.6.38)
    // 🔴 Volta na HORA, e NÃO diz se o login deu certo. O fim chega pelo evento
    // `{type:'claude_login_fim', code}`, e o veredito vem de um `claudeAuthStatus` depois —
    // nunca do stdout (o cliente não promete o que imprime) nem do código de saída, que é
    // `0` nos DOIS finais (medido). E há um segundo final: se a pessoa autorizar na aba do
    // navegador, o processo conclui sem código nenhum e o evento chega sem ninguém ter
    // colado nada.
    claudeAuthLoginCode: function (o) { return post('claudeAuthLoginCode', o || {}); },    // {codigo} → {entregue} | {erro, codigo}
    claudeAuthLoginCancel: function () { return post('claudeAuthLoginCancel'); },
    // Connects the Claude subscription to ShvIA from this machine (recursos.assinatura, 1.29.0): runs
    // `claude setup-token` for the account on a terminal of its own, reads the one-year token off the screen
    // and sends it to the configured server — the token NEVER reaches the page. {accountId?, accessToken}
    // → {fluxo} | {erro, codigo}; the panel's access token is what the page already uses to talk to the server.
    // Progress arrives through onEvent as {type:'claude_assinatura', fluxo, fase, url?, codigo?, mensagem?},
    // fase 'aguardando' (url = the sign-in page, when the client showed one) | 'enviando' | 'conectado' | 'falhou' | 'cancelado'.
    // codigo: 'cancelado' (the person said no in the native dialog, nothing was opened) | 'cli_ausente' | 'spawn_falhou' |
    // 'pty_falhou' | 'sessao_invalida' | 'servidor_inseguro' | 'nao_suportado' | the account codes of claudeAccounts.
    claudeSubscriptionConnect: function (o) { return post('claudeSubscriptionConnect', o || {}); },
    // The code the browser showed, for a browser that could not hand it back by itself. {codigo} → {entregue} | {erro, codigo}
    claudeSubscriptionCode: function (o) { return post('claudeSubscriptionCode', o || {}); },
    claudeSubscriptionCancel: function () { return post('claudeSubscriptionCancel'); },
    claudeRunnerInstall: function () { return post('claudeRunnerInstall'); },
    claudeAccountsDetect: function () { return post('claudeAccountsDetect'); },
    // Cadastra um candidato pelo ALIAS — a página nunca manda caminho. {alias, rotulo?}
    claudeAccountAdd: function (o) { return post('claudeAccountAdd', o || {}); },
    // Persiste a conta escolhida no dispositivo. → {selecionada} | {erro, codigo}
    // Recusa id fora da lista: escolher não pode ser o jeito de inventar um perfil.
    claudeAccountSelect: function (id) { return post('claudeAccountSelect', { accountId: id }); },
    // Estado do motor no disco: {found, bundled, version, path}. `found` é o
    // binário EXISTIR e `version` é ele RESPONDER `--version` — separados de
    // propósito, porque "está lá e não roda" é diagnóstico diferente de "não está
    // lá". `engine`: 'gateway' (anna) | 'claude' (claude-runner).
    //
    // ⚠️ O Rust tratava esta ação desde a 1.0.0 e o wrapper NUNCA a expôs — braço
    // implementado e inalcançável, com um comentário ao lado dizendo que "a página
    // pergunta antes de oferecer o Modo Code". Nenhuma página perguntava.
    //
    // Ela NÃO serve para decidir se a imagem é oferecida: para isso existe
    // `recursos` abaixo, e a diferença importa. Este `post` só existe em cascas
    // que já o expõem — as mesmas que já trazem os motores novos —, então usá-lo
    // como gate responderia sempre "sim". Aqui ele serve para MOSTRAR a versão do
    // motor a quem for pedir suporte.
    engineStatus: function (engine) { return post('engineStatus', { engine: engine || 'gateway' }); },
    // Native OS notification, fire-and-forget (no reqId, no reply): the same `notify`
    // action the shell's own notification poll posts (ADR-011), now reachable from the
    // page — the Run's gate card uses it when the person walked away (RUN-20260910, B5).
    // It exists here because every message without the token is dropped in Rust, so a
    // page posting to the native handler by hand never reached the shell (and is banned
    // on the web side by `prova-voz-passa-pelo-token`, finding F-16). Presence of this
    // method is the capability flag, same design as `recursos`.
    notify: function (o) {
      o = o || {};
      sendNative(JSON.stringify({ action: 'notify', title: String(o.title || ''), body: String(o.body || ''), __t: '__SHVIA_BRIDGE_TOKEN__' }));
    },
    // CAPACIDADES desta casca. Constante local, sem ida ao Rust — a pergunta é
    // "esta versão do app sabe fazer X?", e a resposta está na própria casca.
    //
    // ⚠️ Por que existe. A página do Modo Code vem do SERVIDOR e atualiza a cada
    // deploy; a casca e os motores só mudam quando alguém INSTALA. E os motores nem
    // chegam pelo mesmo caminho: o `anna` viaja embutido no app (`externalBin` em
    // `tauri.conf.json`, item D5), o `claude-runner` NÃO — é instalação separada e
    // opcional, por `claude-runner/install.sh` (deixa um wrapper em `~/.local/bin`).
    // Medido em 08/09: o bundle instalado traz `anna` e `shvia-desktop`, e nada mais.
    // São três ritmos, então uma página nova conversando com uma casca velha é o
    // estado normal, não a exceção. Sem este flag, a página mandaria
    // `images` no payload e a casca velha — que só lê `text` — descartaria a
    // figura em SILÊNCIO: o chip na tela dizendo que foi, o modelo respondendo
    // sem ter visto nada. Ausência do flag é a resposta "não", e é por isso que
    // ele testa presença em vez de comparar número de versão.
    //
    //   imagem: os DOIS motores carregam imagem no turno (anna >= 0.11.4 pelo
    //           campo `images`; claude-runner por blocos do Agent SDK).
    //   conta:  esta casca sabe escolher perfil de conta do Claude Code (ADR-033). Sem o
    //           flag, o web não desenha o seletor CONTA e a régua fica a de antes — que é
    //           o certo, porque um seletor que a casca ignorasse mostraria a conta errada
    //           na tela enquanto o turno rodasse na outra.
    //   run:    this shell carries the Run to the Claude runner (RUN-20260910, B3): the
    //           `autonomy` field of `spawn` becomes `--parada host` and the two caps. Without
    //           the flag the page falls back to continuing BETWEEN turns only, which works on
    //           every shell — presence, never a version number, same as `imagem`.
    //   sessoes: several agent sessions per window (1.8.0). `spawn({..., sessao})` names one,
    //           `send(o, sessao)` and `kill(sessao)` address it, and every event it emits
    //           carries `evt.sessao`. Switching project no longer has to kill the agent that
    //           is working: each project keeps its own. Without a name everything is the one
    //           session of before, so a page that never reads this flag sees no change.
    //   retomada: an agent survives a new document in the window (1.8.2). A session spawned
    //           with `retomavel: true` is let go of on a reload instead of ended; the next
    //           page asks `sessions()` and `attach(sessao, desde)`, and every event carries
    //           `evt.seq`, the number the page hands back as `desde`. Without the flag the
    //           page spawns as before and a reload ends its agents.
    //   plano:  both runners honour a PLAN turn (1.9.0): `plano: true` on the user message makes
    //           the Claude runner deny every tool that is not a read, and the Codex runner run
    //           that turn in a read-only sandbox. Without the flag the page offers Plan only on
    //           the gateway engine, where it refuses every gate itself — on an older shell a
    //           Claude or Codex turn would edit while the screen says "Plan".
    //   orientar: both runners take `{type:'steer',text}` while a turn runs (1.11.0) and answer
    //           `steer_applied` or `steer_deferred`. Without the flag the page sends a plain
    //           `user` message as before: an older runner does not know `steer`, warns that the
    //           message was not recognised, and the correction is LOST. Anna does not know it
    //           either, so the page sends it only to the claude and codex engines.
    //   aparelho: the agent's device commands (1.12.0, ADR-039) — `aparelho(comando, motivo,
    //           args)` and `aparelhoStatus()`. The flag says this shell HAS them, not that they
    //           are on: that is the tray switch, which `aparelhoStatus().ligado` reads and
    //           nothing on the page can change. Without the flag the page offers the agent no
    //           device tool at all.
    //   varreduraIPv4: this shell can scan one private IPv4 range for open ports (1.31.0) —
    //           `ipv4SearchStart` / `ipv4SearchStop`. Presence, never a version number: a page that
    //           does not find it shows "requires the Desktop app" instead of a form that goes nowhere.
    //   captura: live packet capture for the Network "Traffic" tool (1.32.1) — the `traffic*` methods above. Presence says this
    //           shell CAN capture, not that it is allowed to on this machine yet — that is what `trafficPermissionStatus`
    //           answers. Without the flag the page shows the "desktop required" panel, the same way it already does when this
    //           whole object is absent on a plain browser.
    //   navegadorControle: the person can take over the agent's browser and hand it back (1.46.0, ADR-054) —
    //           `navegadorControle`, `navegadorAssumir`, `navegadorDevolver`, `navegadorCancelar`, the
    //           `navegador_controle` event and the fifth argument of `aparelho`. Without it the page shows no
    //           notice and sends no conversation: the app it talks to has no takeover to show.
    //   pentestContext: an instruction file can be attached to a Pentest start or resume (1.47.0, ADR-055) —
    //           `attachPentestContext`, `removePentestContext` and the `contextId` of `startPentest` / `resumePentest`.
    //           The value is the largest file accepted, in bytes. Without it the page shows no "Contexto do teste".
    //   claudeApproval: send({type: "approval", level}, session) resolves with the level
    //           acknowledged by the local Claude runner. Treat rejection as unconfirmed.
    recursos: { claudeApproval: true, quotaContinuation: true, quotaNewTurn: true, quotaRun: true, quotaApproval: true, imagem: true, conta: true, run: true, sessoes: true, retomada: true, retomadaPorConta: true, plano: true, orientar: true, aparelho: true, uso: true, assinatura: __SHVIA_ASSINATURA__, varreduraIPv4: true, captura: true, pentestRuns: 5, navegadorControle: true, pentestContext: 65536 },
    // chamados pelo Rust (eval):
    _reply: function (id, ok, data) { var r = reqs[id]; if (r) { delete reqs[id]; ok ? r.res(data) : r.rej(data); } },
    _emit: function (evt, sessao, seq) { if (evt && typeof evt === 'object') { if (sessao) evt.sessao = sessao; if (seq) evt.seq = seq; } for (var i = 0; i < listeners.length; i++) { try { listeners[i](evt); } catch (e) {} } }
  };
  window.__shviaDesktop = wk ? { platform: 'webkit', bridge: 'webkit' }
                             : { platform: 'windows', bridge: 'webview2' };
})();"#;
