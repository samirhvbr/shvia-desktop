"""Prints, as JSON, where the app's accessible elements whose name matches a pattern are on screen.

Run with DBUS_SESSION_BUS_ADDRESS of the app's own session (e2e.py finds it). Only LOCATES: the click
is xdotool's, at the centre of what this returns.
Usage: python3 atspi_achar.py '<regex>' [role,role,...] [texto]
With `texto`, the pattern is matched against the element's text content as well as its name (the
words of a paragraph are its text, not its name).
"""
import json, re, sys
import gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi

padrao = re.compile(sys.argv[1])
papeis = set(sys.argv[2].split(',')) if len(sys.argv) > 2 and sys.argv[2] else None
POR_TEXTO = len(sys.argv) > 3 and sys.argv[3] == 'texto'


def texto_de(a):
    try:
        n = Atspi.Text.get_character_count(a)
        return Atspi.Text.get_text(a, 0, n) if n else ''
    except Exception:
        return ''
achados = []


def andar(a, prof=0):
    if a is None or prof > 60 or len(achados) > 50:
        return
    try:
        papel, nome = a.get_role_name(), a.get_name() or ''
    except Exception:
        return
    alvo = nome
    if POR_TEXTO and not padrao.search(nome):
        alvo = texto_de(a)
    if padrao.search(alvo) and (papeis is None or papel in papeis):
        try:
            e = a.get_extents(Atspi.CoordType.SCREEN)
            if e.width > 1 and e.height > 1 and e.x >= 0 and e.y >= 0:
                st = a.get_state_set()
                achados.append({'papel': papel, 'nome': alvo[:300], 'x': e.x + e.width // 2, 'y': e.y + e.height // 2,
                                'w': e.width, 'h': e.height, 'ativo': st.contains(Atspi.StateType.ENABLED),
                                'visivel': st.contains(Atspi.StateType.SHOWING)})
        except Exception:
            pass
    try:
        n = a.get_child_count()
    except Exception:
        return
    for i in range(n):
        try:
            andar(a.get_child_at_index(i), prof + 1)
        except Exception:
            pass


d = Atspi.get_desktop(0)
for i in range(d.get_child_count()):
    app = d.get_child_at_index(i)
    if app is not None and app.get_name() == 'shvia-desktop':
        andar(app)
print(json.dumps(achados, ensure_ascii=False))
