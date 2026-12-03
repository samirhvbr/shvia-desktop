#!/usr/bin/env bash
# The whole chain for the takeover measurement (ADR-054), on this machine: a real SHVIA-WEB server
# (a checkout of it, a throwaway database), a deterministic house model (modelo_falso.py), the local
# test page (portal/contador.html, which reports every click and every change of its field to the test
# server) and, with `linux`, the REAL desktop app on a virtual display, pointed at that server.
#
#   WEB=~/x/_wt/SHVIA-WEB/<worktree> scripts/navegador-local/ponta-a-ponta/ambiente.sh servir
#       server + model + test page only, left running (Ctrl+C stops all). This is what a Mac run
#       reaches through `ssh -L` (scripts/medir-assumir-mac.sh).
#   WEB=… scripts/navegador-local/ponta-a-ponta/ambiente.sh linux
#       the same plus Xvnc, the dialog robot and the app (BIN, default the debug build), then waits.
#
# Ports: web 8792, model 11500, test page 8765, test server 8766, display :98 (VNC 5998).
# The account is created on each run with a random password kept in $T/conta (mode 0600), never
# printed. Nothing here touches the ShvIA you use: its own HOME, D-Bus session, database and ports.
set -uo pipefail
AQUI=$(cd "$(dirname "$0")" && pwd)
FIX=$(cd "$AQUI/.." && pwd)
RAIZ=$(cd "$FIX/../.." && pwd)
MODO=${1:-servir}
WEB=${WEB:?WEB must point at a SHVIA-WEB checkout with vendor/ and a .env for its test database}
T=${T:-$(mktemp -d "${TMPDIR:-/tmp}/assumir-e2e.XXXXXX")}
PORTA_WEB=${PORTA_WEB:-8792}
PORTA_MODELO=${PORTA_MODELO:-11500}
E2E_DB=${E2E_DB:-shvia_e2e_assumir}
TELA=${TELA:-:98}
BIN=${BIN:-$RAIZ/src-tauri/target/debug/shvia-desktop}
PIDS=()
# Where the Mac's ssh finds this run (scripts/medir-assumir-mac.sh): a fixed place, not $TMPDIR.
mkdir -p "$HOME/.cache" && echo "$T" > "$HOME/.cache/assumir-e2e.atual"
echo $$ > "$T/ambiente.pid"   # `kill $(cat $T/ambiente.pid)` stops everything
echo "$WEB" > "$T/web.txt"     # for consulta.py, called over ssh by scripts/medir-assumir-mac.sh

APP=
limpar() {
  touch "$T/parar"
  [ -n "$APP" ] && { kill -- -"$APP" 2>/dev/null; sleep 1; kill -9 -- -"$APP" 2>/dev/null; }
  for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null; done
  # `php -S` workers can outlive their parent: stop whatever still listens on the web port.
  for porta in "$PORTA_WEB" "$((PORTA_WEB + 100))"; do
    for p in $(ss -ltnp "sport = :$porta" 2>/dev/null | grep -oE 'pid=[0-9]+' | cut -d= -f2 | sort -u); do kill "$p" 2>/dev/null; done
  done
}
trap limpar EXIT INT TERM

for f in php python3 curl; do command -v "$f" >/dev/null || { echo "faltando: $f" >&2; exit 2; }; done
[ -f "$WEB/artisan" ] || { echo "WEB=$WEB não é um checkout do SHVIA-WEB" >&2; exit 2; }

# The account: a fresh database (REUSE_DB=1 keeps it), one person, a random password.
umask 077
SENHA=$(head -c 18 /dev/urandom | base64 | tr -d '/+=' | cut -c1-20)
printf 'E2E_EMAIL=e2e-assumir@local.test\nE2E_SENHA=%s\n' "$SENHA" > "$T/conta"
umask 022
WEB_ENV=(
  DB_DATABASE="$E2E_DB" APP_ENV=local APP_DEBUG=false APP_URL="http://127.0.0.1:$PORTA_WEB"
  SESSION_DRIVER=file CACHE_STORE=file QUEUE_CONNECTION=sync
  AGENT_CHAT_TOOLS=true AGENT_DEVICE_COMMANDS=true AGENT_LOCAL_BROWSER=true
  OLLAMA_REMOTE_HOST_1="http://127.0.0.1:$PORTA_MODELO" OLLAMA_REMOTE_HOST_1_LABEL="Casa falsa"
  OLLAMA_REMOTE_HOST_1_DEFAULT_MODEL=casa-falsa:latest OLLAMA_DEFAULT_SERVER=srv1 OLLAMA_MODEL=casa-falsa:latest
  OLLAMA_HOST="http://127.0.0.1:$PORTA_MODELO" OLLAMA_EMBED_HOST="http://127.0.0.1:$PORTA_MODELO"
  MEMORY_ENABLED=false RAG_ENABLED=false
)
if [ "${REUSE_DB:-0}" != 1 ]; then
  echo "── banco $E2E_DB (migrate:fresh, alguns minutos)"
  (cd "$WEB" && env "${WEB_ENV[@]}" php artisan migrate:fresh --force --no-interaction >"$T/migrate.log" 2>&1) \
    || { echo "migrate falhou (veja $T/migrate.log)" >&2; exit 1; }
fi
(cd "$WEB" && env "${WEB_ENV[@]}" E2E_SENHA="$SENHA" E2E_CONTA="$T/conta" php artisan tinker --execute '
  App\Models\User::where("email", "e2e-assumir@local.test")->delete();
  $u = App\Models\User::factory()->create(["first_name" => "Pessoa", "last_name" => "Teste", "email" => "e2e-assumir@local.test",
    "password" => bcrypt(getenv("E2E_SENHA")), "work_group" => "expert", "is_active" => true, "is_verified" => true,
    "email_verified_at" => now(), "locale" => "pt_BR", "lgpd_strict" => false,
    "default_server_key" => "srv1", "default_model" => "casa-falsa:latest"]);
  // A token for "another device": the Stop of scenario 4 comes from it, not from the app window.
  file_put_contents(getenv("E2E_CONTA"), "E2E_TOKEN=".$u->createToken("e2e-outro-aparelho")->plainTextToken."\n", FILE_APPEND);
  echo "conta ".$u->id;' >"$T/semear.log" 2>&1) || { echo "semear falhou (veja $T/semear.log)" >&2; exit 1; }

: > "$T/eventos.jsonl"; : > "$T/modelo.jsonl"
python3 -I "$AQUI/modelo_falso.py" "$T" "$PORTA_MODELO" >"$T/modelo.log" 2>&1 & PIDS+=($!)
printf '' > "$T/cenario.txt"
python3 -I "$FIX/servidor.py" "$T" >"$T/servidor.log" 2>&1 & PIDS+=($!)
# `php -S` with several workers, not `artisan serve`: the chat's answer is ONE long request (the stream)
# and the page answers the app's device request with ANOTHER while it runs. With one worker (what
# `artisan serve` gave here) the answer waited behind the stream until the tool's 180 s ran out.
# Laravel's router script takes the current folder as the public one. PHP listens on an inner port; the
# app and the Mac's tunnel reach a small front (frente_chunked.py) that speaks HTTP/1.1 with chunked
# bodies, as nginx does in production. Straight to `php -S` (a body ended by closing the connection),
# WebKitGTK sometimes held the chat stream's last events until more bytes came (measured 02/12).
PORTA_PHP=$((PORTA_WEB + 100))
(cd "$WEB/public" && env "${WEB_ENV[@]}" PHP_CLI_SERVER_WORKERS=8 php -S "127.0.0.1:$PORTA_PHP" \
  ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php >"$T/web.log" 2>&1) & PIDS+=($!)
python3 -I "$AQUI/frente_chunked.py" "$PORTA_WEB" "$PORTA_PHP" "$T/frente.log" >"$T/frente.out" 2>&1 & PIDS+=($!)
for i in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:$PORTA_WEB/login" && break; sleep 1; done
echo "web     http://127.0.0.1:$PORTA_WEB   (conta em $T/conta)"
echo "modelo  http://127.0.0.1:$PORTA_MODELO   (o que recebeu: $T/modelo.jsonl)"
echo "página  http://127.0.0.1:8765/contador.html   (o que aconteceu nela: $T/eventos.jsonl)"

if [ "$MODO" = linux ]; then
  for f in Xvnc xdotool import dbus-run-session; do command -v "$f" >/dev/null || { echo "faltando: $f" >&2; exit 2; }; done
  [ -x "$BIN" ] || { echo "binário não encontrado: $BIN" >&2; exit 2; }
  [ -f "$RAIZ/dist/index.html" ] || { echo "falta dist/ (npm run build)" >&2; exit 2; }
  Xvnc "$TELA" -geometry 1600x1000 -depth 24 -SecurityTypes None -localhost -rfbport "${PORTA_VNC:-5998}" >"$T/xvnc.log" 2>&1 & PIDS+=($!)
  python3 -I -m http.server 1420 --bind 127.0.0.1 --directory "$RAIZ/dist" >"$T/casca.log" 2>&1 & PIDS+=($!)
  sleep 2
  echo aceitar > "$T/modo.txt"
  DISPLAY=$TELA "$FIX/robo-dialogos.sh" "$T" & PIDS+=($!)
  H=$T/home; mkdir -p "$H/.config/cloud.blue3.shvia" "$H/.local/share" "$H/.cache"
  printf '{"close_to_tray":false,"avisou":true,"aparelho":true,"navegador":true}' >"$H/.config/cloud.blue3.shvia/tray.json"
  # PORTA_APP lets a logging proxy sit between the app and the server (debugging); default: the server.
  printf '{"url":"http://127.0.0.1:%s"}' "${PORTA_APP:-$PORTA_WEB}" >"$H/.config/cloud.blue3.shvia/server.json"
  HOME=$H XDG_CONFIG_HOME=$H/.config XDG_DATA_HOME=$H/.local/share XDG_CACHE_HOME=$H/.cache \
    DISPLAY=$TELA WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 SHVIA_RUNNERS_AUTO=0 \
    setsid dbus-run-session -- "$BIN" >"$T/app.log" 2>&1 & APP=$!
  echo "app     $BIN em $TELA (vnc 127.0.0.1:${PORTA_VNC:-5998}); log $T/app.log"
fi
echo "pronto: $T"
wait
