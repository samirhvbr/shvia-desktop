"""Helpers that drive the REAL app on the virtual display and read the state from outside it.

Driving: xdotool only (keys and clicks on the app's own windows). AT-SPI is used, when the app's
accessibility bus answers, only to FIND where a button of the chat page is; the click itself is an
xdotool click at that place, as a person's would be.

Reading: the test server's events (what the page really did), the fake model's log (what the model
really received), the window titles (the app's own state), and the throwaway database (what the
chat stored).
"""
import json, os, re, subprocess, time

T = os.environ['T']
TELA = os.environ.get('TELA', ':98')
WEB = os.environ['WEB']
E2E_DB = os.environ.get('E2E_DB', 'shvia_e2e_assumir')
ENV = dict(os.environ, DISPLAY=TELA)
RESULTADOS = []


def xd(*args):
    r = subprocess.run(['xdotool', *map(str, args)], env=ENV, capture_output=True, text=True)
    return r.stdout.strip()


def janelas():
    out = {}
    for i in xd('search', '--name', '.').split():
        n = xd('getwindowname', i)
        if n:
            out[i] = n
    return out


def achar(regex, tentativas=1, pausa=0.5):
    for _ in range(tentativas):
        for i, n in janelas().items():
            if re.search(regex, n):
                return i
        time.sleep(pausa)
    return None


def principal():
    return achar(r'^ShvIA$', 20)


def agente():
    return achar(r'Navegador do agente — ShvIA|Você está no controle')


def titulo_do_agente():
    i = agente()
    return xd('getwindowname', i) if i else None


def focar(i):
    xd('windowraise', i)
    xd('windowfocus', '--sync', i)
    time.sleep(0.4)


def clicar(i, x, y):
    focar(i)
    xd('mousemove', '--window', i, x, y)
    xd('click', '1')
    time.sleep(0.4)


def clicar_na_tela(x, y):
    xd('mousemove', x, y)
    xd('click', '1')
    time.sleep(0.4)


def teclas(*k):
    for t in k:
        xd('key', t)
        time.sleep(0.15)


def digitar(texto):
    xd('type', '--delay', '25', texto)


def _barramento():
    """The D-Bus session of THIS run's app (its HOME is under T), never the desktop's own."""
    for p in os.listdir('/proc'):
        if not p.isdigit():
            continue
        try:
            if open(f'/proc/{p}/comm').read().strip() != 'shvia-desktop':
                continue
            env = dict(l.split('=', 1) for l in open(f'/proc/{p}/environ', 'rb').read().decode(errors='ignore').split('\0') if '=' in l)
        except OSError:
            continue
        if env.get('HOME', '').startswith(T) and env.get('DBUS_SESSION_BUS_ADDRESS'):
            return env['DBUS_SESSION_BUS_ADDRESS']
    return None


def localizar(nome_re, papeis='push button,button,link,toggle button,entry', por_texto=False):
    bus = _barramento()
    if not bus:
        return []
    r = subprocess.run(['python3', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'atspi_achar.py'), nome_re, papeis]
                       + (['texto'] if por_texto else []),
                       env=dict(os.environ, DBUS_SESSION_BUS_ADDRESS=bus), capture_output=True, text=True, timeout=90)
    try:
        return json.loads(r.stdout or '[]')
    except ValueError:
        return []


def clicar_elemento(nome_re, papeis='push button,button,link,toggle button', janela=None, tentativas=10):
    """Finds the element on screen and clicks its centre with xdotool. Returns what it clicked."""
    for _ in range(tentativas):
        achados = [a for a in localizar(nome_re, papeis) if a['visivel']]
        if achados:
            a = achados[0]
            if janela:
                focar(janela)
            clicar_na_tela(a['x'], a['y'])
            return a
        time.sleep(1)
    return None


def foto(nome):
    subprocess.run(['import', '-window', 'root', f'{T}/foto-{nome}.png'], env=ENV, capture_output=True)
    return f'{T}/foto-{nome}.png'


def modo(m):
    with open(f'{T}/modo.txt', 'w') as f:
        f.write(m)


def abertos():
    return sum(1 for f in os.listdir(T) if f.startswith('aberto-'))


def respondidos():
    return sum(1 for f in os.listdir(T) if f.startswith('dialogo-'))


def limpar_abertos():
    for f in os.listdir(T):
        if f.startswith('aberto-'):
            os.remove(f'{T}/{f}')


def eventos():
    try:
        return [json.loads(l) for l in open(f'{T}/eventos.jsonl', encoding='utf-8') if l.strip()]
    except FileNotFoundError:
        return []


def contador():
    vs = [int(e['v']) for e in eventos() if e['k'] == 'contador' and e['v'].isdigit()]
    return max(vs) if vs else 0


def campo():
    vs = [e['v'] for e in eventos() if e['k'] == 'campo']
    return vs[-1] if vs else ''


def modelo_recebeu():
    try:
        return open(f'{T}/modelo.jsonl', encoding='utf-8').read()
    except FileNotFoundError:
        return ''


def _mycnf():
    caminho = f'{T}/my.cnf'
    if not os.path.exists(caminho):
        env = {}
        for l in open(f'{WEB}/.env', encoding='utf-8'):
            m = re.match(r'^(DB_HOST|DB_PORT|DB_USERNAME|DB_PASSWORD)=(.*)$', l.strip())
            if m:
                env[m.group(1)] = m.group(2).strip('"')
        old = os.umask(0o077)
        with open(caminho, 'w') as f:
            f.write('[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' % (
                env.get('DB_HOST', '127.0.0.1'), env.get('DB_PORT', '3306'), env.get('DB_USERNAME', 'root'), env.get('DB_PASSWORD', '')))
        os.umask(old)
    return caminho


def sql(q):
    r = subprocess.run(['mysql', f'--defaults-extra-file={_mycnf()}', '-N', '-B', E2E_DB, '-e', q], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr)
    return [l.split('\t') for l in r.stdout.splitlines()]


def dump_do_banco():
    r = subprocess.run(['mysqldump', f'--defaults-extra-file={_mycnf()}', '--skip-extended-insert', E2E_DB], capture_output=True, text=True)
    return r.stdout


def ultima_resposta(conversa):
    linhas = sql(f"select id, replace(replace(content, '\\n', ' '), '\\t', ' ') from messages where conversation_id={int(conversa)} and role='assistant' order by id desc limit 1")
    return (int(linhas[0][0]), linhas[0][1]) if linhas else (0, '')


def conversas():
    return [int(l[0]) for l in sql('select id from conversations order by id')]


def esperar(cond, segundos=30, pausa=0.5):
    fim = time.time() + segundos
    while time.time() < fim:
        v = cond()
        if v:
            return v
        time.sleep(pausa)
    return None


def registrar(nome, ok, evidencia):
    RESULTADOS.append({'nome': nome, 'ok': bool(ok), 'evidencia': evidencia})
    print(('  ok      ' if ok else '  FALHOU  ') + nome + ' :: ' + json.dumps(evidencia, ensure_ascii=False)[:600], flush=True)
    with open(f'{T}/resultados.jsonl', 'a', encoding='utf-8') as f:
        f.write(json.dumps(RESULTADOS[-1], ensure_ascii=False) + '\n')


def enviar(texto, conversa_atual=None):
    """Types a message in the chat's composer of the app's main window and sends it with Enter."""
    w = principal()
    focar(w)
    a = clicar_elemento(r'^Pergunte|^Pergunta|^Mensagem|^Ask', 'entry', janela=w)
    if not a:
        raise RuntimeError('composer not found')
    teclas('ctrl+a', 'BackSpace')
    digitar(texto)
    teclas('Return')
    return a


def chamar(conversa_antes, args):
    """Sends `CHAMAR navegador {args}` and returns the conversation the turn went to."""
    enviar('CHAMAR navegador ' + json.dumps(args, ensure_ascii=False))


def esperar_resposta(conversa, depois_de, segundos=60):
    def nova():
        i, txt = ultima_resposta(conversa)
        return (i, txt) if i > depois_de and txt.strip() else None
    return esperar(nova, segundos)


def conversa_mais_nova():
    c = conversas()
    return c[-1] if c else None


def entrar():
    """Signs in through the app's own window with this run's account, then opens the chat."""
    conta = dict(l.strip().split('=', 1) for l in open(f'{T}/conta') if '=' in l)
    w = principal()
    campo = esperar(lambda: [a for a in localizar('^Email$|^E-mail$', 'entry') if a['visivel']], 60, 1)
    if not campo:
        raise RuntimeError('login form not found')
    clicar(w, campo[0]['x'], campo[0]['y'])
    digitar(conta['E2E_EMAIL'])
    teclas('Tab')
    digitar(conta['E2E_SENHA'])
    teclas('Return')
    if not esperar(lambda: clicar_elemento('ir para o chat', 'link', janela=w, tentativas=1), 60, 2):
        raise RuntimeError('chat link not found after sign-in')
    if not esperar(lambda: localizar(r'^Pergunte', 'entry'), 60, 2):
        raise RuntimeError('composer not found')


def bandeja(*args):
    """The tray menu over D-Bus (bandeja.py): `listar`, or `clicar <regex>`."""
    r = subprocess.run(['python3', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bandeja.py'), *args],
                       env=dict(os.environ, DBUS_SESSION_BUS_ADDRESS=_barramento() or ''), capture_output=True, text=True, timeout=30)
    try:
        return json.loads(r.stdout or '{}')
    except ValueError:
        return {'erro': r.stderr[-300:]}
