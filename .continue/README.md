# `.continue/` — área de trabalho em andamento (WIP)

Pasta de **rascunho de documentação e contexto** de trabalho em andamento:
roteiros de implementação, specs em discussão, notas de features sendo
construídas, briefings para "continuar" depois.

## Como funciona

- **Versionada no git (de propósito — NÃO está no `.gitignore`).** Assim, ao abrir
  o projeto em outra máquina/ambiente, o contexto vem junto e dá pra *continuar* de
  onde parou.
- **Fora do build/empacotamento.** Nada daqui vai para os instaladores.
- O IDE **Continue** também usa esta pasta para configuração própria.

## Arquivos

| Arquivo | Papel |
|---------|-------|
| [`estado-atual.md`](estado-atual.md) | **Ler primeiro.** O que está em aberto. Saneado em 07/08/2026 — antes descrevia a 0.8.0 estando o repo na 1.1.16. |
| [`20261207-f07-folder-grant-persistence.md`](20261207-f07-folder-grant-persistence.md) | **Open (F07/D22):** Code mode's authorized folders and project bindings are saved for real (1.46.16, draft PR #289). A failed write is reported to the page, and a blank, malformed or unreadable list no longer reopens the legacy migration. The writes are atomic, and one lock covers every window. The record has the diagnosis, the decisions, the shvia-web item and the test batch's 16 scenarios. F07's overall acceptance stays open. |
| [`20261207-p1-publish-impact-preview.md`](20261207-p1-publish-impact-preview.md) | **Open:** queue card P1 «publicar-linux», preventive part. `--publish` shows, before any upload, what it does to each platform's updates and calls out every update lost (1.46.14, landed with #287). The second round (1.46.15, landed with #288) compares only a manifest this run generated; the third (1.46.17, #290) refuses a publish whose manifest or files cannot be proved; the fourth (1.46.18, #291) keeps a pending GitHub Release attachment's files; the fifth and sixth (1.46.19, #292) finish it later without overwriting what the Release already has, and exit 0 only when a final read confirms every file; the seventh (1.46.20, #293) records every file sent, kept or not, so a missing one never passes as done; the eighth (1.46.21, #294) confirms each .sha256 by its own bytes as sent (LF, CRLF); the ninth (1.46.22, #295) allows one build-local.sh run per checkout and gives each run its own staging directory; the tenth (1.46.23, draft #296) makes the hand generation take the same lock, with one lock implementation (scripts/checkout-lock.mjs). The diagnosis of the 1.46.7 Mac publish that dropped Linux, the decisions, the conditions that block a publish, and the test batch's 69 scenarios. Linux itself still waits for the owner's publish decision. |
| [`20261209-p1-windows-checkout-lock.md`](20261209-p1-windows-checkout-lock.md) | **Open (P1, draft [#304](https://github.com/samirhvbr/shvia-desktop/pull/304)):** `build-local.ps1` takes the checkout lock (`scripts/checkout-lock.mjs`) before the git sync and holds it to the end (1.46.31); its D9 generation works under it, only this run's lock is released, and the build's own error stays visible. The request, the cause, the decisions, the risks, the static checks and five scenarios for the test batch. |
| [`20261205-j5-prazo-selecao-arquivos.md`](20261205-j5-prazo-selecao-arquivos.md) | **Open:** queue item J5. A `files.pick` that runs out while the chosen files are prepared answers only `expirou`, and nothing of the selection reaches the page (1.46.9, draft PR). The change, the evidence per file, and the test batch's script (four scenarios with made-up files and a controlled clock, plus the manual attachment regression). The acceptance stays open until that batch runs. |
| [`20261209-j5-last-dialog-folder.md`](20261209-j5-last-dialog-folder.md) | **Open (J5):** the native dialogs' last folder (`ultimas-pastas.json`) is written under one process-wide lock and replaced atomically (1.46.25, #298 merged); since 1.46.26 (round 2, draft PR [#299](https://github.com/samirhvbr/shvia-desktop/pull/299)) an existing blank file is left byte for byte, so attaching in one window and saving in another at once keeps both keys, and a malformed or unreadable file is left as it was. The request, the cause, the static review of the callers and nine scenarios for the test batch. Draft PR [#298](https://github.com/samirhvbr/shvia-desktop/pull/298). |
| [`20261209-n5-homebrew-post-update-version.md`](20261209-n5-homebrew-post-update-version.md) | **Open (N5):** after a Homebrew `brew upgrade` (cask or formula) that exits 0, the Codex is recorded as up to date only with the same valid version read again (1.46.27, codex-runner 1.8.2); no valid version is `versao_nao_confirmada` and an older one `versao_recuou`, each recorded and told once. The request, the flow and cause, the static checks and seven scenarios for the test batch. [#300](https://github.com/samirhvbr/shvia-desktop/pull/300) merged as 1.46.27. Round 2 (1.46.28): a Homebrew `em_dia` from a runner older than 1.8.2 is recorded as `inconclusivo`, with nine more scenarios (8 to 16), [#301](https://github.com/samirhvbr/shvia-desktop/pull/301) merged as 1.46.28. Round 3 (1.46.29, runner 1.8.3): same, newer or older only with two valid readings; an incomplete first one is `comparacao_inconclusiva` (scenarios 17 to 30), [#302](https://github.com/samirhvbr/shvia-desktop/pull/302) merged as 1.46.29. Round 4 (1.46.30, draft PR [#303](https://github.com/samirhvbr/shvia-desktop/pull/303)): an old runner's `atualizado` with an incomplete final version is `inconclusivo` (scenarios 31 to 44). |
| [`arch.md`](arch.md) | Pacote Arch (`.pkg.tar.zst`) nos três repos de desktop. Aqui só o que segue em aberto: SSHVTERM-DESKTOP e GITHUB-DESKTOP ainda na rota antiga (`fpm`). |
| [`RETOMADA-CONTAS-CLAUDE-20260906.md`](RETOMADA-CONTAS-CLAUDE-20260906.md) | **Open:** the manual validation of the Claude Code account picker (six steps in the app, plus macOS/Windows). The delivery itself is in `master` and in `docs/code/CONTAS-CLAUDE.md`; only the part that needs a person's desktop session is still open. Came from the route repository on 08/09/2026. |
| [`20261205-j4-release-assets.md`](20261205-j4-release-assets.md) | **Open:** read-only inventory of the 1.11.0, 1.12.0 and 1.12.1 Release assets (queue item J4), with the owner's decisions it leaves. Checksums against binaries, installs and the updater flow are left for the test batch. |
| [`20261205-n13-anna-source-check.md`](20261205-n13-anna-source-check.md) | **Open:** the read-only `stage-anna.mjs --source-check` (queue item N13): which anna a new package would take from this terminal, and whether it passes the floor and the latest Release. The scenarios wait for the test batch. |
| [`20261205-j5-macos-link-handler.md`](20261205-j5-macos-link-handler.md) | **Open (J5):** the macOS Diagnostics line «Destino dos links shvia://» (1.46.9) is built and not yet seen on a Mac. It records the request, the reading evidence and the four cases to check, then ADR-038's link rehearsal. |
| [`escopo-projeto.md`](escopo-projeto.md) | Escopo, arquitetura e riscos de 30/06. O **plano de fases está quase todo entregue** e traz aviso no topo — ler como pendência faria alguém refazer coisa pronta. |

Removido em 28/07/2026: `NEW-escopo-projeto.md` — era a especificação de **provedores de
nuvem no gateway**, ou seja, assunto do SHVIA-**WEB**, parada neste repo por engano e com
o trabalho entregue há muito (os três drivers existem). O conteúdo está preservado em
[`SHVIA-WEB/docs/ARQUIVO/NEW-provedores-nuvem-gateway.md`](https://github.com/samirhvbr/shvia-web/blob/master/docs/ARQUIVO/NEW-provedores-nuvem-gateway.md).

## Convenção

Quando uma nota/roteiro **amadurece e vira doc estável**, migre para
**[`/docs`](../docs/)** (versionada e perene) e remova daqui — mantendo o
`.continue/` enxuto, só com o que está realmente em andamento.
