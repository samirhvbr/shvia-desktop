#!/usr/bin/env bash
# The takeover measurement (ADR-054) on a Mac, against the SAME server, model and test page that
# `scripts/navegador-local/ponta-a-ponta/ambiente.sh servir` runs on the Linux box (samirb3). The Mac
# reaches them through `ssh -L`; the installed app is pointed at that server for the run and its own
# settings are put back afterwards. The person (or an agent with the Mac's screen) drives the app; this
# script prepares, reads the results from the Linux box, records them, and restores.
#
# On the Linux box, first:
#   WEB=<SHVIA-WEB checkout> scripts/navegador-local/ponta-a-ponta/ambiente.sh servir
#
# On the Mac (bash 3.2 is enough; no `#` comments are needed in what you type):
#   DIR_REMOTO=<path of scripts/navegador-local/ponta-a-ponta on the Linux box> scripts/medir-assumir-mac.sh preparar
#   scripts/medir-assumir-mac.sh conta            the test account: e-mail shown, password copied to the clipboard
#   scripts/medir-assumir-mac.sh estado           click counter, field, last answer (and its code) of the run
#   scripts/medir-assumir-mac.sh marca <texto>    did <texto> reach the model, the database or the server's storage?
#   scripts/medir-assumir-mac.sh anotar <passo> ok|falhou [nota]
#   scripts/medir-assumir-mac.sh relatorio        what was recorded
#   scripts/medir-assumir-mac.sh restaurar        quit the app, put its settings back, close the tunnels
#
# The scenarios, the exact chat messages and what to check after each are in docs/roteiro-assumir-navegador.md.
set -u
REMOTO=${REMOTO:-samir@10.100.100.100}
APP=${APP:-/Applications/ShvIA.app}
ID_DO_APP=${ID_DO_APP:-cloud.blue3.shvia}
CFG="$HOME/Library/Application Support/$ID_DO_APP"
GUARDA="$HOME/.shvia-medir-assumir"
PORTAS="8792 8765 8766"
mkdir -p "$GUARDA"
[ -n "${DIR_REMOTO:-}" ] && echo "$DIR_REMOTO" > "$GUARDA/dir_remoto"
DIR_REMOTO=${DIR_REMOTO:-$(cat "$GUARDA/dir_remoto" 2>/dev/null)}

remoto() {
  ssh -o BatchMode=yes "$REMOTO" "cd '$DIR_REMOTO' && T=\$(cat \$HOME/.cache/assumir-e2e.atual) && WEB=\$(cat \$T/web.txt) && export T WEB && $*"
}

sair_do_app() {
  osascript -e "quit app id \"$ID_DO_APP\"" >/dev/null 2>&1
  for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -f "$APP/Contents/MacOS" >/dev/null || return 0; sleep 1; done
  echo "o app não fechou; feche-o (⌘Q) e repita" >&2; return 1
}

case "${1:-}" in
  preparar)
    [ -n "$DIR_REMOTO" ] || { echo "defina DIR_REMOTO (a pasta ponta-a-ponta no Linux)" >&2; exit 2; }
    ssh -o BatchMode=yes "$REMOTO" true || { echo "sem ssh para $REMOTO" >&2; exit 2; }
    [ "$(remoto "curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8792/login")" = 200 ] \
      || { echo "o servidor de teste não responde no Linux: rode ambiente.sh servir lá" >&2; exit 2; }
    for p in $PORTAS; do
      if lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1; then echo "a porta $p já está em uso neste Mac" >&2; exit 2; fi
    done
    sair_do_app || exit 1
    # The app's own settings, kept to put back: server.json (which server) and tray.json (the switches).
    rm -rf "$GUARDA/cfg" && mkdir -p "$GUARDA/cfg"
    for f in server.json tray.json; do
      if [ -f "$CFG/$f" ]; then cp -p "$CFG/$f" "$GUARDA/cfg/$f"; else : > "$GUARDA/cfg/$f.ausente"; fi
    done
    mkdir -p "$CFG"
    printf '{"url":"http://127.0.0.1:8792"}' > "$CFG/server.json"
    printf '{"close_to_tray":true,"avisou":true,"aparelho":true,"navegador":true}' > "$CFG/tray.json"
    ssh -f -N -M -S "$GUARDA/tunel" -o BatchMode=yes -o ExitOnForwardFailure=yes \
      -L 8792:127.0.0.1:8792 -L 8765:127.0.0.1:8765 -L 8766:127.0.0.1:8766 "$REMOTO" \
      || { echo "o túnel não abriu" >&2; exit 1; }
    [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8792/login)" = 200 ] || { echo "o túnel abriu mas o servidor não responde" >&2; exit 1; }
    : > "$GUARDA/resultados.tsv"
    printf 'mac\t%s\t%s\n' "$(sw_vers -productVersion 2>/dev/null)" "$(defaults read "$APP/Contents/Info" CFBundleShortVersionString 2>/dev/null)" >> "$GUARDA/resultados.tsv"
    open "$APP"
    echo "pronto: o app abre no servidor de teste (http://127.0.0.1:8792). Entre com: $0 conta"
    ;;
  conta)
    remoto "grep '^E2E_EMAIL=' \$T/conta | cut -d= -f2-"
    remoto "grep '^E2E_SENHA=' \$T/conta | cut -d= -f2-" | tr -d '\n' | pbcopy
    echo "(senha da conta de teste copiada para a área de transferência; ela só vale neste banco descartável)"
    ;;
  estado) remoto "python3 consulta.py estado" ;;
  resposta) remoto "python3 consulta.py resposta '${2:?id da conversa}'" ;;
  marca) remoto "python3 consulta.py marca '${2:?o texto que você digitou}'" ;;
  anotar)
    printf '%s\t%s\t%s\t%s\n' "$(date +%H:%M:%S)" "${2:?passo}" "${3:?ok|falhou}" "${4:-}" >> "$GUARDA/resultados.tsv"
    echo "anotado"
    ;;
  relatorio) cat "$GUARDA/resultados.tsv" ;;
  restaurar)
    sair_do_app
    for f in server.json tray.json; do
      if [ -f "$GUARDA/cfg/$f" ]; then cp -p "$GUARDA/cfg/$f" "$CFG/$f"; elif [ -f "$GUARDA/cfg/$f.ausente" ]; then rm -f "$CFG/$f"; fi
    done
    ssh -S "$GUARDA/tunel" -O exit "$REMOTO" >/dev/null 2>&1
    echo "restaurado: as configurações do app voltaram e o túnel fechou (resultados em $GUARDA/resultados.tsv)"
    ;;
  *) sed -n '2,24p' "$0"; exit 2 ;;
esac
