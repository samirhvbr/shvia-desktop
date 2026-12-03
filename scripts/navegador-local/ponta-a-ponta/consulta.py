"""Reads the state of an end-to-end run from OUTSIDE the app, for a run driven elsewhere (the Mac).

Runs here, where ambiente.sh serves; the Mac calls it over ssh (scripts/medir-assumir-mac.sh). Each
command prints one line of JSON.

    T=<work folder> WEB=<SHVIA-WEB checkout> python3 consulta.py <command> [arg]

    estado            the page's click counter and field, the last conversation, its last answer
    resposta <id>     the last answer stored in conversation <id> (the tool's result, verbatim)
    marca <texto>     whether <texto> reached the model, the database or the server's storage
"""
import json, re, subprocess, sys
import e2e


def codigo(texto):
    m = re.search(r'Erro \(([a-z_]+)\)', texto or '')
    return m.group(1) if m else ('ok' if texto else None)


cmd = sys.argv[1] if len(sys.argv) > 1 else 'estado'
if cmd == 'estado':
    c = e2e.conversa_mais_nova()
    i, txt = e2e.ultima_resposta(c) if c else (0, '')
    print(json.dumps({'contador': e2e.contador(), 'campo': e2e.campo(), 'conversa': c, 'resposta_id': i,
                      'codigo': codigo(txt), 'resposta': txt[-400:]}, ensure_ascii=False))
elif cmd == 'resposta':
    i, txt = e2e.ultima_resposta(int(sys.argv[2]))
    print(json.dumps({'resposta_id': i, 'codigo': codigo(txt), 'resposta': txt[-600:]}, ensure_ascii=False))
elif cmd == 'marca':
    m = sys.argv[2]
    r = subprocess.run(['grep', '-rl', m, f'{e2e.WEB}/storage'], capture_output=True, text=True)
    print(json.dumps({'modelo': m in e2e.modelo_recebeu(), 'banco': m in e2e.dump_do_banco(),
                      'storage_do_web': r.stdout.split()}, ensure_ascii=False))
else:
    print(json.dumps({'erro': 'comando desconhecido: ' + cmd}))
    sys.exit(2)
