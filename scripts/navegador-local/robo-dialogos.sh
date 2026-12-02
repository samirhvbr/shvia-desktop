#!/usr/bin/env bash
# Answers the app's native dialogs on the virtual display by CLICKING the button: the left one
# accepts ("Abrir", "Clicar", ...), the right one refuses, as /modo says; with "esperar" it leaves
# the dialog on screen and only marks it as seen (aberto-<id>). It also keeps a screenshot of each
# dialog's text, so the wording can be read as the person would read it.
#
# It also acts as the person at the machine when the page asks (/acao, ADR-054):
#   pessoa-digita   finds the agent's window BY ITS TITLE while the person holds it, and types in it
#   tecla:<keys>    presses <keys> (xdotool syntax) in the agent's window, e.g. tecla:ctrl+shift+d
#   foto-menu:<n>   opens the agent window's "Navegador do agente" menu and keeps a screenshot (menu-<n>.png)
# Every action logs what it found (`robo` events), and the file is emptied when it is done.
# Usage: robo-dialogos.sh <work folder>   (DISPLAY must be the virtual one)
T=$1; n=0
log() { curl -s -G "http://127.0.0.1:8766/log" --data-urlencode "k=$1" --data-urlencode "v=$2" >/dev/null; }
janela_do_agente() { xdotool search --name "$1" 2>/dev/null | head -1; }
while [ ! -e "$T/parar" ]; do
  acao=$(cat "$T/acao.txt" 2>/dev/null)
  if [ -n "$acao" ]; then
    case $acao in
      pessoa-digita)
        id=$(janela_do_agente '^Você está no controle')
        if [ -n "$id" ]; then
          log robo_titulo "$(xdotool getwindowname "$id")"
          xdotool windowfocus --sync "$id" 2>>"$T/robo.log"; sleep 0.5
          xdotool type --delay 80 pessoa 2>>"$T/robo.log"
          log robo "digitou na janela $id"
        else
          log robo "nao achou a janela pelo titulo de controle: $(xdotool search --name 'ShvIA' getwindowname %@ 2>/dev/null | tr '\n' '|')"
        fi ;;
      foto-menu:*)
        id=$(janela_do_agente 'Navegador do agente — ShvIA|Você está no controle')
        if [ -n "$id" ]; then
          xdotool windowfocus --sync "$id" 2>>"$T/robo.log"; sleep 0.4
          # The third item of the menu bar, as GTK lays it out: Arquivo, Editar, Navegador do agente, Ajuda.
          xdotool mousemove --window "$id" 190 13 click 1 2>>"$T/robo.log"; sleep 1
          import -window root "$T/menu-${acao#foto-menu:}.png" 2>/dev/null
          xdotool key Escape 2>>"$T/robo.log"
          log robo "menu fotografado: ${acao#foto-menu:}"
        fi ;;
      tecla:*)
        id=$(janela_do_agente 'Navegador do agente — ShvIA|Você está no controle')
        if [ -n "$id" ]; then
          xdotool windowfocus --sync "$id" 2>>"$T/robo.log"; sleep 0.5
          xdotool key "${acao#tecla:}" 2>>"$T/robo.log"
          log robo "tecla ${acao#tecla:} na janela $id ($(xdotool getwindowname "$id"))"
        else
          log robo "nao achou a janela do agente para a tecla ${acao#tecla:}"
        fi ;;
    esac
    sleep 1; : > "$T/acao.txt"
  fi
  for id in $(xdotool search --name '^Navegador do agente$' 2>/dev/null); do
    modo=$(cat "$T/modo.txt" 2>/dev/null || echo aceitar)
    if [ "$modo" = esperar ]; then touch "$T/aberto-$id"; continue; fi
    eval "$(xdotool getwindowgeometry --shell "$id" 2>/dev/null)" || continue
    [ -n "${WIDTH:-}" ] || continue
    # With no window manager nothing keeps a dialog on top: a window raised after it (the end-to-end run
    # raises the app's windows to click them) would take the robot's click. A person brings it forward.
    xdotool windowraise "$id" 2>/dev/null; sleep 0.3
    n=$((n+1)); import -window "$id" "$T/dialogo-$n-$modo.png" 2>/dev/null
    if [ "$modo" = recusar ]; then fx=$((WIDTH * 3 / 4)); else fx=$((WIDTH / 4)); fi
    xdotool mousemove --window "$id" "$fx" $((HEIGHT - 18)) click 1 2>>"$T/robo.log"
    echo "dialogo $n ($modo) id=$id ${WIDTH}x${HEIGHT} clique em $fx,$((HEIGHT - 18))" >> "$T/robo.log"
    sleep 1.5
  done
  sleep 0.4
done
