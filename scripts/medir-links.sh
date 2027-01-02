#!/usr/bin/env bash
# Sends the app its own links (ADR-038) while it is open, against the REAL app: the built binary
# runs on a virtual display (Xvnc) inside a private D-Bus session and a throwaway HOME, so it
# touches no ShvIA you have open. On Linux a link arrives on the D-Bus thread, and until 1.50.7
# one that opens a window froze the whole app, which no unit test can see. Not part of CI (it
# needs Xvnc, xdotool and xwininfo). NOT measured here: macOS, Windows, and what the chat does with the text.
#
#   scripts/medir-links.sh            # uses src-tauri/target/debug/shvia-desktop
#   BIN=/path/to/shvia-desktop TELA=:97 scripts/medir-links.sh
set -uo pipefail
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
BIN=${BIN:-$RAIZ/src-tauri/target/debug/shvia-desktop}
TELA=${TELA:-:97}

if [ "${1:-}" = inside ]; then
  "$BIN" >"$HOME/app.log" 2>&1 &
  windows() { xdotool search --onlyvisible --name '^ShvIA$' 2>/dev/null | wc -l; }
  wait_for() { local i; for i in $(seq 1 60); do [ "$(windows)" -ge "$1" ] && return 0; sleep 0.25; done; return 1; }
  wait_for 1 || { echo "FAIL  the app did not open"; tail -5 "$HOME/app.log"; exit 1; }
  sleep 2
  bad=0
  # A second start hands over what it was given and ends by itself; then this many windows are open.
  start() {
    local expected=$1 code; shift
    timeout 6 "$BIN" "$@" >/dev/null 2>&1; code=$?
    if [ $code = 0 ] && wait_for "$expected"; then echo "ok    ${1:-a second start}"
    else echo "FAIL  ${1:-a second start}: exit $code, $(windows) window(s) open, $expected expected"; bad=1; fi
    sleep 2.2 # a link opens at most one window every 2 s (esquema::INTERVALO)
  }
  start 1
  start 2 'shvia://chat?q=resuma%20isto'
  start 3 'shvia://configuracoes/github'
  start 3 'shvia://rapida'
  # Its first time on screen: until 1.50.8 the left edge was on the middle (x 800 of 1600).
  quick=$(for w in $(xdotool search --onlyvisible --name '^ShvIA$'); do xwininfo -id "$w"; done |
    awk '/Absolute upper-left X/ {x = $4} /Width:/ && $2 == 520 {print x}')
  if [ "${quick:-0}" -ge 535 ] && [ "$quick" -le 545 ]; then echo "ok    the quick window is centered"
  else echo "FAIL  the quick window is at x ${quick:-unknown}, 540 expected"; bad=1; fi
  start 3
  kill %1 2>/dev/null; sleep 1; kill -9 %1 2>/dev/null
  exit $bad
fi

for f in Xvnc xdotool xwininfo dbus-run-session python3; do command -v "$f" >/dev/null || { echo "missing: $f" >&2; exit 2; }; done
[ -x "$BIN" ] || { echo "no binary at $BIN (run cargo build in src-tauri)" >&2; exit 2; }
[ -f "$RAIZ/dist/index.html" ] || { echo "no dist/ (npm run build): the app's local shell" >&2; exit 2; }
[ -e "/tmp/.X11-unix/X${TELA#:}" ] && { echo "display $TELA is in use: pick another one (TELA=:98)" >&2; exit 2; }
T=$(mktemp -d "${TMPDIR:-/tmp}/medir-links.XXXXXX")
mkdir -p "$T/.config/cloud.blue3.shvia" "$T/run"; chmod 700 "$T/run"
printf '{"close_to_tray":false,"avisou":true}' >"$T/.config/cloud.blue3.shvia/tray.json"
printf '{"url":"http://127.0.0.1:1420"}' >"$T/.config/cloud.blue3.shvia/server.json"
Xvnc "$TELA" -geometry 1600x1000 -depth 24 -SecurityTypes None -localhost -rfbport "$((5900 + ${TELA#:}))" >"$T/xvnc.log" 2>&1 & X=$!
# A debug build takes its shell from the dev URL.
python3 -I -m http.server 1420 --bind 127.0.0.1 --directory "$RAIZ/dist" >"$T/shell.log" 2>&1 & S=$!
# The desktop portal mounts a folder of its own in the runtime folder.
trap 'kill $X $S 2>/dev/null; fusermount3 -uz "$T/run/doc" 2>/dev/null; rm -rf --one-file-system "$T"' EXIT
sleep 2
env -i PATH="$PATH" BIN="$BIN" HOME="$T" XDG_RUNTIME_DIR="$T/run" LANG=C.UTF-8 DISPLAY="$TELA" GDK_BACKEND=x11 \
  WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 \
  timeout 150 dbus-run-session -- bash "$0" inside 2>/dev/null | grep -v '^SpiRegistry'
