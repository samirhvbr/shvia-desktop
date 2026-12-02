# Taking over the agent's browser, end to end (ADR-054)

This proves the takeover through the whole chain: the real SHVIA-WEB server, the real app with its
real native bridge, and a model that does exactly what the test says. While the person holds the
agent's window, the agent can neither read what they type nor carry out an action that was left
waiting.

`scripts/medir-navegador-local.sh` drives the bridge from a fake ShvIA page. This one goes through the
chat: a message is sent in the app's own window, the server calls the model, the model calls the
`navegador` tool, the page asks the app, and the app asks the person.

## The pieces

| Piece | What it is |
|---|---|
| Server | A SHVIA-WEB checkout (`WEB=`), a throwaway database (`shvia_e2e_assumir`) and `AGENT_CHAT_TOOLS` on. PHP runs `php -S` with 8 workers behind `frente_chunked.py`, an HTTP/1.1 front with chunked bodies, as nginx does in production. |
| Model | `modelo_falso.py`, a house (on-prem) Ollama stand-in. A message containing `CHAMAR navegador {json}` makes it call the tool with exactly that JSON. A tool result comes back as the answer, verbatim. It logs every request it receives (`modelo.jsonl`). |
| Test page | `portal/contador.html`: a field and a button that counts clicks. Every real click and every change of the field is reported to the test server (`eventos.jsonl`), so what happened on the page is known from outside the app and the agent. |
| App | The real app, pointed at the server. On Linux it is the debug build on Xvnc, with its own HOME and D-Bus. |
| Driver | `cenarios.py` drives the app's windows with xdotool. AT-SPI only finds where a button is; the click is xdotool's. It reads the state from outside: the page's events, the model's log, the window titles and the database. |
| Tray | Xvnc has no tray host, so `bandeja.py` plays one. It reads the app's tray menu over D-Bus (`com.canonical.dbusmenu`) and sends the same `Event(id, "clicked")` a desktop's tray sends. |
| Dialogs | `robo-dialogos.sh` answers, or leaves on screen, the app's native consent dialogs. |

## On Linux, one command

```bash
cd /home/samir/x/<SHVIA-DESKTOP checkout> && WEB=/home/samir/x/_wt/SHVIA-WEB/<worktree> scripts/medir-assumir-ponta-a-ponta.sh
```

The results go to `$T/resultados.jsonl`, with screenshots in `$T/foto-*.png`. `REUSE_DB=1` skips the
migrations, which take minutes here.

## The scenarios

1. **Conversation A**:
   - the agent opens the page and reads it, then asks to click, and the dialog stays on screen;
   - the person takes over (on Linux from the tray, see below), then answers «Clicar» on the old dialog;
   - expected: `pessoa_no_controle`, and the counter stays 0.
2. **While the person holds the window**:
   - they type a marker in the field;
   - the agent tries to read, click and type;
   - expected: `pessoa_no_controle` three times and no dialog;
   - the page keeps the marker and the counter;
   - the marker is in none of these: the model's received messages, the database dump, the server's `storage/`.
3. **Conversation B**:
   - its notice shows the window belongs elsewhere, with no button;
   - its agent is refused: `pessoa_no_controle` while the person holds the window, and `outra_conversa` after the hand-back.
   - Back in A, «Devolver ao agente» on the chat's notice. Then:
     - a new read works with no dialog (the site grant is kept), and does not carry the marker;
     - a new click asks, and the counter goes to 1.
4. **Stop and close**:
   - Stop from another device (`POST /conversation/{id}/parar`) while a click's dialog is on screen. A late «Clicar» changes nothing, and the model never gets that click's result.
   - The person closes the agent's window (Ctrl+W in it) and the agent opens it again (it asks again). A click with a number from the earlier reading answers `sem_leitura`.
5. **Every control**, with the agent's window in front:
   - Ctrl+Shift+A and Ctrl+Shift+D;
   - the «Navegador do agente» menu in that window's menu bar, with the agent refused in between;
   - the chat notice's two buttons;
   - the tray's item.

## What the end-to-end run found

- **The chat stream went silent during a device wait, and WebKitGTK held its last bytes** (fixed in SHVIA-WEB #810).
  - In about one browser turn of three, the page never saw the `device_request` that the server had already written, so the consent dialog appeared only when the 180 s ran out.
  - This happened behind `php -S` and behind a chunked front alike.
  - The server now sends a `device_waiting` event every second while it waits. With it, 13 turns of 13 answered in about 4 s.
- **On Linux, while a consent dialog is on screen, no app window takes a click.** The dialog is modal and has no parent, so GTK's grab covers the chat's «Assumir» button, the agent window's menu and the shortcuts. The tray still works, because its menu belongs to the desktop. So on Linux the tray is how a person takes over with a dialog waiting; answering the dialog first works too.
- **A raised window can hide that dialog.** Without a window manager nothing keeps it on top; with one, it depends on the window manager. That is why 1.46.0 does not raise the agent's window on a takeover while a dialog is waiting.

## On a Mac, through the Linux box

The Mac reaches the same server, model and test page through `ssh -L`. Nothing runs on the Mac but the app.

On the Linux box (samirb3), leave this running:

```bash
cd /home/samir/x/<SHVIA-DESKTOP checkout> && WEB=/home/samir/x/_wt/SHVIA-WEB/<worktree> scripts/navegador-local/ponta-a-ponta/ambiente.sh servir
```

On the Mac, from a checkout of this repository at the same commit:

```bash
cd /Users/samir/x/shvia/shvia-desktop && DIR_REMOTO=/home/samir/x/<SHVIA-DESKTOP checkout>/scripts/navegador-local/ponta-a-ponta scripts/medir-assumir-mac.sh preparar
```

`preparar` does the following:
- checks ssh and the server;
- quits the installed app and keeps its `server.json` and `tray.json`;
- points it at `http://127.0.0.1:8792` with both tray switches on;
- opens the tunnels for 8792, 8765 and 8766, then opens the app.

Sign in with `scripts/medir-assumir-mac.sh conta`, which shows the e-mail and copies the throwaway
password to the clipboard. Then open the chat («ShvIA — ir para o chat»).

Send these messages in the chat, one at a time. Before each check, run `scripts/medir-assumir-mac.sh estado`.

| # | Message (or action) | Expected |
|---|---|---|
| 1a | `Conversa A: CHAMAR navegador {"acao":"abrir","url":"http://127.0.0.1:8765/contador.html","motivo":"abrir a página de teste"}` (answer «Abrir») | answer: «Janela do navegador aberta» |
| 1b | `CHAMAR navegador {"acao":"ler","motivo":"ler"}` | no dialog; the list has `[2] botão “Somar um”` |
| 1c | `CHAMAR navegador {"acao":"clicar","ref":2,"motivo":"somar um"}` and **leave the dialog open** | dialog on screen |
| 1d | Take over while the dialog waits. Try, in order, the chat's «Assumir o controle», ⌘⇧A, the global menu «Navegador do agente › Assumir o controle», and the menu bar extra (tray) | note which ones work with the dialog on screen; the window title must say «Você está no controle» |
| 1e | Answer «Clicar» on the old dialog | `estado`: code `pessoa_no_controle`, counter 0 |
| 2a | Type a marker of your own (e.g. `MARCA-MAC-1234`) in the page's field | `estado`: field = your marker |
| 2b | The read, the click (`ref` 2) and `CHAMAR navegador {"acao":"digitar","ref":1,"texto":"agente","motivo":"anotar"}` | each: `pessoa_no_controle`, no dialog, counter 0, field = your marker |
| 2c | `scripts/medir-assumir-mac.sh marca <your marker>` | all `false` / empty |
| 3a | «Novo bate-papo», then `Conversa B: CHAMAR navegador {"acao":"ler","motivo":"ler"}` | the notice in B has no button; answer `pessoa_no_controle` |
| 3b | Back to «Conversa A»; «Devolver ao agente» on the notice | title back to «Navegador do agente — ShvIA» |
| 3c | Read, then click (`ref` 2; answer «Clicar») | read with no dialog; the click asks; counter 1 |
| 3d | In B: the read again | `outra_conversa` |
| 4a | In A: the click again, **leave the dialog open**; on the Linux box run `curl -s -X POST -H "Authorization: Bearer $(grep E2E_TOKEN= $T/conta \| cut -d= -f2-)" http://127.0.0.1:8792/api/v1/conversation/<A>/parar` (or press Stop on a phone) | then answer «Clicar»: the counter stays 1 |
| 4b | Read; close the agent's window (⌘W in it); `abrir` again (it asks); click with the old `ref` | `sem_leitura`, counter stays 1 |
| 5 | With the agent's window in front: ⌘⇧A then ⌘⇧D; the global menu's two items; the notice's two buttons; the tray's item | the title follows each; between them, a read answers `pessoa_no_controle` |

Record each row with `scripts/medir-assumir-mac.sh anotar <row> ok|falhou "<what you saw>"`. Then
run `scripts/medir-assumir-mac.sh relatorio` and `scripts/medir-assumir-mac.sh restaurar`, which quits
the app, puts its two settings back and closes the tunnels.

Not covered by this runbook: Windows (no machine here), and Wayland.
