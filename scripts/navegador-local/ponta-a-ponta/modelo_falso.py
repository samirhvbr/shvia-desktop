"""A deterministic stand-in for a house Ollama server, for the end-to-end takeover measurement.

It speaks just enough of Ollama's API for SHVIA-WEB's OllamaDriver (/api/tags, /api/show, /api/chat
streaming NDJSON with `message.tool_calls`, /api/generate, the embedding endpoints) and decides
nothing: the person's message says what to call.

- A user turn whose text contains `CHAMAR navegador {json}` makes the model call the `navegador` tool
  with exactly that JSON as its arguments (the LAST such line of the LAST user message).
- A turn whose last message is a tool result makes the model answer with that result, verbatim,
  after the line `RESULTADO DA FERRAMENTA:`. So what the tool returned is what the chat shows and
  what the database stores, with nothing paraphrased in between.
- Anything else gets `ok`.

Every request body is appended to <work folder>/modelo.jsonl: what the model RECEIVED is the
evidence that something the person typed never reached it.

Usage: python3 -I modelo_falso.py <work folder> [port, default 11500]
"""
import json, os, re, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SAIDA = sys.argv[1]
PORTA = int(sys.argv[2]) if len(sys.argv) > 2 else 11500
MODELO = 'casa-falsa:latest'
CHAMADA = re.compile(r'CHAMAR navegador (\{.*\})')


def registrar(caminho, corpo):
    with open(os.path.join(SAIDA, 'modelo.jsonl'), 'a', encoding='utf-8') as f:
        f.write(json.dumps({'t': time.time(), 'caminho': caminho, 'corpo': corpo}, ensure_ascii=False) + '\n')


def texto(m):
    c = m.get('content')
    if isinstance(c, str):
        return c
    if isinstance(c, list):
        return ' '.join(p.get('text', '') for p in c if isinstance(p, dict))
    return ''


def decidir(corpo):
    """(content, tool_calls) for one /api/chat request."""
    msgs = corpo.get('messages') or []
    if not msgs:
        return 'ok', None
    ultima = msgs[-1]
    if ultima.get('role') == 'tool':
        return 'RESULTADO DA FERRAMENTA:\n' + texto(ultima), None
    usuario = next((m for m in reversed(msgs) if m.get('role') == 'user'), None)
    achados = CHAMADA.findall(texto(usuario)) if usuario else []
    if achados:
        nomes = [((t.get('function') or {}).get('name')) for t in (corpo.get('tools') or [])]
        if 'navegador' not in nomes:
            return 'SEM_FERRAMENTA: o turno não ofereceu navegador (ofereceu: %s)' % ', '.join(n for n in nomes if n), None
        try:
            args = json.loads(achados[-1])
        except ValueError:
            return 'JSON_INVALIDO', None
        return '', [{'function': {'name': 'navegador', 'arguments': args}}]
    return 'ok', None


class Modelo(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def responder(self, obj, status=200):
        b = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        if self.path.startswith('/api/tags'):
            return self.responder({'models': [{'name': MODELO, 'model': MODELO, 'size': 1, 'digest': 'falso',
                                               'details': {'family': 'llama', 'parameter_size': '8B', 'quantization_level': 'Q4_K_M'}}]})
        if self.path.startswith('/api/version'):
            return self.responder({'version': '0.12.0'})
        if self.path.startswith('/api/ps'):
            return self.responder({'models': []})
        return self.responder({}, 404)

    def do_HEAD(self):
        self.send_response(200); self.send_header('Content-Length', '0'); self.end_headers()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        try:
            corpo = json.loads(self.rfile.read(n) or b'{}')
        except ValueError:
            corpo = {}
        registrar(self.path, corpo)
        if self.path.startswith('/api/show'):
            return self.responder({'capabilities': ['completion', 'tools'], 'details': {'family': 'llama', 'parameter_size': '8B'},
                                   'model_info': {'llama.context_length': 32768}, 'modelfile': '', 'template': ''})
        if self.path.startswith('/api/embed'):
            vetor = [0.0] * 768
            if self.path.startswith('/api/embeddings'):
                return self.responder({'embedding': vetor})
            entradas = corpo.get('input')
            k = len(entradas) if isinstance(entradas, list) else 1
            return self.responder({'model': MODELO, 'embeddings': [vetor] * k})
        if self.path.startswith('/api/generate'):
            if corpo.get('stream') is False:
                return self.responder({'model': MODELO, 'response': 'Teste do navegador', 'done': True, 'done_reason': 'stop'})
            return self.fluxo([{'model': MODELO, 'response': 'Teste do navegador', 'done': False},
                               {'model': MODELO, 'response': '', 'done': True, 'done_reason': 'stop', 'prompt_eval_count': 5, 'eval_count': 3}])
        if self.path.startswith('/api/chat'):
            conteudo, chamadas = decidir(corpo)
            msg = {'role': 'assistant', 'content': conteudo}
            if chamadas:
                msg['tool_calls'] = chamadas
            fim = {'model': MODELO, 'message': {'role': 'assistant', 'content': ''}, 'done': True, 'done_reason': 'stop',
                   'prompt_eval_count': 10, 'eval_count': 5}
            if corpo.get('stream') is False:
                return self.responder({'model': MODELO, 'message': msg, 'done': True, 'done_reason': 'stop',
                                       'prompt_eval_count': 10, 'eval_count': 5})
            return self.fluxo([{'model': MODELO, 'message': msg, 'done': False}, fim])
        return self.responder({}, 404)

    def fluxo(self, linhas):
        self.send_response(200)
        self.send_header('Content-Type', 'application/x-ndjson')
        self.send_header('Transfer-Encoding', 'chunked')
        self.end_headers()
        for l in linhas:
            b = (json.dumps(l, ensure_ascii=False) + '\n').encode()
            self.wfile.write(('%x\r\n' % len(b)).encode() + b + b'\r\n')
            self.wfile.flush()
        self.wfile.write(b'0\r\n\r\n')


ThreadingHTTPServer(('127.0.0.1', PORTA), Modelo).serve_forever()
