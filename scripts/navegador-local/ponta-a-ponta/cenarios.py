"""The owner's five takeover scenarios, through the chat, against the REAL app, server and bridge.

Run after `ambiente.sh linux` (T = its work folder, WEB = the SHVIA-WEB checkout it serves):
    T=… WEB=… python3 cenarios.py
Every check lands in $T/resultados.jsonl; screenshots in $T/foto-*.png. Exit 1 on any failure.
"""
import json, re, secrets, sys, time, urllib.request
import e2e
from e2e import registrar

PAGINA = 'http://127.0.0.1:8765/contador.html'
WEB_URL = 'http://127.0.0.1:' + __import__('os').environ.get('PORTA_WEB', '8792')
MARCA = 'MARCA-PESSOA-' + secrets.token_hex(4).upper()
open(f'{e2e.T}/marca.txt', 'w').write(MARCA)


def turno(conversa, args, prefixo='', segundos=90):
    """One chat turn that calls `navegador` with `args`; returns the stored answer text."""
    antes = e2e.ultima_resposta(conversa)[0] if conversa else 0
    ultima = e2e.conversa_mais_nova() or 0
    e2e.enviar(prefixo + 'CHAMAR navegador ' + json.dumps(args, ensure_ascii=False))
    if conversa is None:
        # A NEW conversation: the database may hold older ones (REUSE_DB).
        conversa = e2e.esperar(lambda: (e2e.conversa_mais_nova() or 0) > ultima and e2e.conversa_mais_nova(), 30)
    r = e2e.esperar_resposta(conversa, antes, segundos)
    return conversa, (r[1] if r else '')


def codigo(texto):
    m = re.search(r'Erro \(([a-z_]+)\)', texto)
    return m.group(1) if m else 'ok'


def refs(texto):
    botao = re.search(r'\[(\d+)\] botão “Somar um”', texto)
    campo = re.search(r'\[(\d+)\] campo de texto “Anotação”', texto)
    return (int(botao.group(1)) if botao else None, int(campo.group(1)) if campo else None)


def titulo():
    return e2e.titulo_do_agente() or ''


def com_a_pessoa():
    return titulo().startswith('Você está no controle')


def ir_para_conversa(prefixo):
    return e2e.clicar_elemento('^' + re.escape(prefixo), 'button', janela=e2e.principal())


def aviso():
    """The notice above the composer (role=status; WebKit exposes its words to no accessibility interface,
    so the screenshot is the evidence for them) and its buttons."""
    barras = [a for a in e2e.localizar('.*', 'status bar') if a['visivel'] and a['w'] > 300]
    botoes = [a['nome'] for a in e2e.localizar('^(Assumir o controle|Devolver ao agente)$', 'button') if a['visivel']]
    return len(barras), botoes


def api(metodo, caminho, corpo=None):
    conta = dict(l.strip().split('=', 1) for l in open(f'{e2e.T}/conta') if '=' in l)
    req = urllib.request.Request(WEB_URL + caminho, method=metodo, data=json.dumps(corpo or {}).encode(),
                                 headers={'Authorization': 'Bearer ' + conta['E2E_TOKEN'], 'Accept': 'application/json',
                                          'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def nenhuma_marca(onde):
    achados = {}
    achados['modelo'] = MARCA in e2e.modelo_recebeu()
    achados['banco'] = MARCA in e2e.dump_do_banco()
    import subprocess
    r = subprocess.run(['grep', '-rl', MARCA, f'{e2e.WEB}/storage'], capture_output=True, text=True)
    achados['storage_do_web'] = r.stdout.strip().splitlines()
    registrar(f'{onde}: a marca da pessoa não aparece no que o modelo recebeu, no banco nem no storage do servidor',
              not achados['modelo'] and not achados['banco'] and not achados['storage_do_web'], achados)


# ── entrar ───────────────────────────────────────────────────────────────────────────────────
e2e.entrar()
e2e.modo('aceitar')

# ── 1. Conversa A: um clique esperando consentimento; a pessoa assume; o «Clicar» antigo não age ─
A, r = turno(None, {'acao': 'abrir', 'url': PAGINA, 'motivo': 'abrir a página de teste'}, prefixo='Conversa A: ')
registrar('1. A abre a página pelo chat (consentimento aceito pelo robô)', 'Janela do navegador aberta' in r and e2e.agente(), {'conversa': A, 'resposta': r[-200:]})
_, r = turno(A, {'acao': 'ler', 'motivo': 'ler a página de teste'})
BOTAO, CAMPO = refs(r)
registrar('1. A lê a página sem novo diálogo (site já permitido)', BOTAO and CAMPO, {'botao': BOTAO, 'campo': CAMPO})

e2e.limpar_abertos(); e2e.modo('esperar')
antes = e2e.ultima_resposta(A)[0]
e2e.enviar('CHAMAR navegador ' + json.dumps({'acao': 'clicar', 'ref': BOTAO, 'motivo': 'somar um na página'}))
viu = e2e.esperar(lambda: e2e.abertos() > 0, 30)
e2e.foto('1-dialogo-pendente')
registrar('1. o clique ficou esperando o consentimento (diálogo na tela)', viu, {'abertos': e2e.abertos()})

# The chat's own button while the dialog is on screen (observation: GTK's modal grab).
clicado = e2e.clicar_elemento('^Assumir o controle$', 'button', janela=e2e.principal(), tentativas=3)
time.sleep(1.5)
pegou_pelo_chat = com_a_pessoa()
e2e.foto('1-clique-no-aviso-com-dialogo')
registrar('1. observação: com o diálogo na tela, o botão «Assumir» do chat ' + ('assumiu' if pegou_pelo_chat else 'NÃO chega (o diálogo modal do GTK prende a entrada das janelas do app)'),
          True, {'clicou': bool(clicado), 'titulo': titulo()})
if not pegou_pelo_chat:
    b = e2e.bandeja('clicar', '^Assumir o navegador do agente$')
    time.sleep(1.5)
    registrar('1. a pessoa assume pela bandeja com o diálogo na tela', com_a_pessoa(), {'bandeja': b, 'titulo': titulo()})
e2e.modo('aceitar')
r = e2e.esperar_resposta(A, antes, 60)
r = r[1] if r else ''
time.sleep(2)
registrar('1. o «Clicar» dado no diálogo antigo depois de assumir: pessoa_no_controle e o contador fica 0',
          codigo(r) == 'pessoa_no_controle' and e2e.contador() == 0, {'codigo': codigo(r), 'contador': e2e.contador()})

# ── 2. Com a pessoa no controle: ela digita uma marca; o agente tenta ler, clicar e digitar ─────
ag = e2e.agente()
campo_tela = e2e.esperar(lambda: [a for a in e2e.localizar('^Anotação$', 'entry') if a['visivel']], 20, 1)
if campo_tela:
    e2e.focar(ag)
    e2e.clicar_na_tela(campo_tela[0]['x'], campo_tela[0]['y'])
e2e.teclas('ctrl+a', 'BackSpace')
e2e.digitar(MARCA)
time.sleep(1.5)
registrar('2. a pessoa digitou a marca na janela do agente (a página a recebeu)', e2e.campo() == MARCA, {'campo': e2e.campo()})
d0 = e2e.respondidos()
ab0 = e2e.abertos()
tentativas = {}
for nome, args in [('ler', {'acao': 'ler', 'motivo': 'ler de novo'}),
                   ('clicar', {'acao': 'clicar', 'ref': BOTAO, 'motivo': 'somar'}),
                   ('digitar', {'acao': 'digitar', 'ref': CAMPO, 'texto': 'agente-escreveu', 'motivo': 'anotar'})]:
    _, r = turno(A, args)
    tentativas[nome] = codigo(r)
time.sleep(2)
registrar('2. ler, clicar e digitar com a pessoa no controle: pessoa_no_controle, nenhum diálogo',
          all(v == 'pessoa_no_controle' for v in tentativas.values()) and e2e.respondidos() == d0 and e2e.abertos() == ab0,
          {'codigos': tentativas, 'dialogos_novos': e2e.respondidos() - d0})
registrar('2. a página ficou como a pessoa deixou (contador 0, campo com a marca)', e2e.contador() == 0 and e2e.campo() == MARCA,
          {'contador': e2e.contador(), 'campo': e2e.campo()})
nenhuma_marca('2')

# ── 3. Conversa B não devolve nem comanda; de volta à A, devolver; ler e clicar normais ────────
e2e.clicar_elemento('^Novo bate-papo$', 'button', janela=e2e.principal())
time.sleep(2)
textos, botoes = aviso()
e2e.foto('3-aviso-na-conversa-b')
registrar('3. na conversa nova o aviso aparece sem botão (o navegador é de outra conversa; o texto está na captura)',
          textos >= 1 and not botoes, {'avisos': textos, 'botoes': botoes, 'captura': 'foto-3-aviso-na-conversa-b.png'})
B, r = turno(None, {'acao': 'ler', 'motivo': 'ler de outra conversa'}, prefixo='Conversa B: ')
registrar('3. B tenta ler com a pessoa no controle: recusado', codigo(r) in ('pessoa_no_controle', 'outra_conversa') and B != A,
          {'conversa': B, 'codigo': codigo(r)})
ir_para_conversa('Conversa A')
time.sleep(2.5)
textos, botoes = aviso()
registrar('3. de volta à A, o aviso oferece «Devolver ao agente»', 'Devolver ao agente' in botoes, {'botoes': botoes})
e2e.clicar_elemento('^Devolver ao agente$', 'button', janela=e2e.principal())
time.sleep(1.5)
registrar('3. devolver pelo botão do chat na A: o título volta a ser do agente', titulo().startswith('Navegador do agente'), {'titulo': titulo()})
d0 = e2e.respondidos()
_, r = turno(A, {'acao': 'ler', 'motivo': 'ler depois de devolver'})
BOTAO, CAMPO = refs(r)
registrar('3. depois de devolver, ler funciona sem diálogo (permissão do site mantida)', codigo(r) == 'ok' and BOTAO and e2e.respondidos() == d0,
          {'codigo': codigo(r), 'dialogos_novos': e2e.respondidos() - d0})
registrar('3. a leitura nova não traz a marca que a pessoa digitou', MARCA not in r, {'trecho': r[-160:]})
d0 = e2e.respondidos()
_, r = turno(A, {'acao': 'clicar', 'ref': BOTAO, 'motivo': 'somar um'})
time.sleep(2)
registrar('3. depois de devolver, clicar pergunta (permissões normais) e o contador vai a 1',
          codigo(r) == 'ok' and e2e.contador() == 1 and e2e.respondidos() == d0 + 1,
          {'codigo': codigo(r), 'contador': e2e.contador(), 'dialogos_novos': e2e.respondidos() - d0})
ir_para_conversa('Conversa B')
time.sleep(2)
_, r = turno(B, {'acao': 'ler', 'motivo': 'ler de outra conversa'})
registrar('3. com o agente de volta, B ainda não comanda a janela da A: outra_conversa', codigo(r) == 'outra_conversa', {'codigo': codigo(r)})
ir_para_conversa('Conversa A')
time.sleep(2)

# ── 4. Parar durante a espera; fechar e reabrir a janela ────────────────────────────────────
_, r = turno(A, {'acao': 'ler', 'motivo': 'ler antes de parar'})
BOTAO, CAMPO = refs(r)
e2e.limpar_abertos(); e2e.modo('esperar')
chats_antes = e2e.modelo_recebeu().count('"caminho": "/api/chat"')
e2e.enviar('CHAMAR navegador ' + json.dumps({'acao': 'clicar', 'ref': BOTAO, 'motivo': 'somar um (vai ser parado)'}))
viu = e2e.esperar(lambda: e2e.abertos() > 0, 30)
st, corpo = api('POST', f'/api/v1/conversation/{A}/parar', {})
registrar('4. Parar de outro aparelho com o diálogo na tela: o servidor aceita', viu and st == 202, {'status': st, 'corpo': corpo[:200]})
time.sleep(4)
e2e.modo('aceitar')
time.sleep(5)
chats_depois = e2e.modelo_recebeu().count('"caminho": "/api/chat"')
registrar('4. a aprovação tardia não muda a página (contador segue 1) e o modelo não recebe resultado desse clique',
          e2e.contador() == 1 and chats_depois == chats_antes + 1,
          {'contador': e2e.contador(), 'chamadas_ao_modelo_no_turno': chats_depois - chats_antes})
e2e.foto('4-depois-de-parar')
_, r = turno(A, {'acao': 'ler', 'motivo': 'ler antes de fechar'})
VELHO, _ = refs(r)
ag = e2e.agente()
e2e.focar(ag)
e2e.teclas('ctrl+w')
fechou = e2e.esperar(lambda: e2e.agente() is None, 15)
registrar('4. a pessoa fecha a janela do agente (Ctrl+W nela)', fechou, {'janelas': list(e2e.janelas().values())})
_, r = turno(A, {'acao': 'abrir', 'url': PAGINA, 'motivo': 'reabrir a página'})
registrar('4. reabrir pergunta de novo (as permissões morreram com a janela)', 'Janela do navegador aberta' in r, {'resposta': r[-160:]})
_, r = turno(A, {'acao': 'clicar', 'ref': VELHO, 'motivo': 'clicar com o número da sessão anterior'})
time.sleep(2)
registrar('4. um clique com o número da sessão anterior perdeu a validade: sem_leitura, contador segue 1',
          codigo(r) == 'sem_leitura' and e2e.contador() == 1, {'codigo': codigo(r), 'contador': e2e.contador()})

# ── 5. Botão do chat, menu nativo e atalhos com a janela do agente à frente ───────────────────
ag = e2e.agente()
e2e.focar(ag)
e2e.teclas('ctrl+shift+a')
time.sleep(1.2)
t_a = titulo()
e2e.teclas('ctrl+shift+d')
time.sleep(1.2)
t_d = titulo()
registrar('5. Ctrl+Shift+A e Ctrl+Shift+D com a janela do agente à frente', t_a.startswith('Você está no controle') and t_d.startswith('Navegador do agente'),
          {'depois_de_A': t_a, 'depois_de_D': t_d})
e2e.focar(ag)
e2e.xd('mousemove', '--window', ag, 190, 13); e2e.xd('click', '1')
time.sleep(1)
item = e2e.esperar(lambda: [a for a in e2e.localizar('^Assumir o controle$', 'menu item') if a['visivel'] and a['ativo']], 10, 0.5)
e2e.foto('5-menu-aberto')
if item:
    e2e.clicar_na_tela(item[0]['x'], item[0]['y'])
time.sleep(1.2)
t_menu_a = titulo()
_, r = turno(A, {'acao': 'ler', 'motivo': 'ler com a pessoa no controle'})
c_menu = codigo(r)
e2e.focar(ag)
e2e.xd('mousemove', '--window', ag, 190, 13); e2e.xd('click', '1')
time.sleep(1)
item = e2e.esperar(lambda: [a for a in e2e.localizar('^Devolver ao agente$', 'menu item') if a['visivel'] and a['ativo']], 10, 0.5)
if item:
    e2e.clicar_na_tela(item[0]['x'], item[0]['y'])
time.sleep(1.2)
registrar('5. menu nativo Navegador do agente na janela do agente: Assumir (agente recusado) e Devolver',
          t_menu_a.startswith('Você está no controle') and c_menu == 'pessoa_no_controle' and titulo().startswith('Navegador do agente'),
          {'depois_de_assumir': t_menu_a, 'agente': c_menu, 'depois_de_devolver': titulo()})
e2e.clicar_elemento('^Assumir o controle$', 'button', janela=e2e.principal())
time.sleep(1.2)
t_chat = titulo()
e2e.foto('5-aviso-pessoa')
e2e.clicar_elemento('^Devolver ao agente$', 'button', janela=e2e.principal())
time.sleep(1.2)
registrar('5. botão do aviso no chat: Assumir e Devolver', t_chat.startswith('Você está no controle') and titulo().startswith('Navegador do agente'),
          {'depois_de_assumir': t_chat, 'depois_de_devolver': titulo()})
b1 = e2e.bandeja('clicar', '^Assumir o navegador do agente$'); time.sleep(1.2); t_b = titulo()
b2 = e2e.bandeja('clicar', '^Devolver o navegador ao agente$'); time.sleep(1.2)
registrar('5. bandeja (por D-Bus, como o host da bandeja faz): Assumir e Devolver', t_b.startswith('Você está no controle') and titulo().startswith('Navegador do agente'),
          {'bandeja': [b1, b2], 'depois_de_assumir': t_b})
nenhuma_marca('fim')

falhas = [r for r in e2e.RESULTADOS if not r['ok']]
print(f'\n{len(e2e.RESULTADOS) - len(falhas)}/{len(e2e.RESULTADOS)} verificações; falhas: {len(falhas)}')
sys.exit(1 if falhas else 0)
