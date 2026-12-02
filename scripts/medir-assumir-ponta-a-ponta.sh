#!/usr/bin/env bash
# The takeover's five scenarios (ADR-054) through the whole chain, on this Linux machine, in one command:
# a real SHVIA-WEB server, a deterministic house model, the local test page, and the REAL app (the debug
# build) on a virtual display, driven through its own windows. See docs/roteiro-assumir-navegador.md.
#
#   WEB=~/x/_wt/SHVIA-WEB/<worktree> scripts/medir-assumir-ponta-a-ponta.sh
#   REUSE_DB=1 …   keeps the throwaway database of the last run (skips the migrations, minutes)
# Needs: Xvnc, xdotool, ImageMagick `import`, dbus-run-session, python3 with gi (Atspi, Gio), mysql client.
set -uo pipefail
AQUI=$(cd "$(dirname "$0")" && pwd)
D=$AQUI/navegador-local/ponta-a-ponta
export WEB=${WEB:?WEB must point at a SHVIA-WEB checkout}
export T=${T:-$(mktemp -d "${TMPDIR:-/tmp}/assumir-e2e.XXXXXX")}
"$D/ambiente.sh" linux >"$T/ambiente.out" 2>&1 &
for i in $(seq 1 900); do grep -q 'pronto:\|falhou\|faltando' "$T/ambiente.out" 2>/dev/null && break; sleep 1; done
grep -q 'pronto:' "$T/ambiente.out" || { cat "$T/ambiente.out"; exit 2; }
sleep 6
(cd "$D" && python3 cenarios.py)
codigo=$?
kill "$(cat "$T/ambiente.pid")" 2>/dev/null
echo "trabalho: $T (resultados.jsonl, foto-*.png, modelo.jsonl, eventos.jsonl)"
exit $codigo
