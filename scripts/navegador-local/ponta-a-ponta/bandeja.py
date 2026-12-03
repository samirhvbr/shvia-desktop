"""Plays the desktop's tray host: finds the app's tray menu over D-Bus and clicks one of its items.

The app's tray icon is a StatusNotifierItem whose menu is exported as com.canonical.dbusmenu (that is
what GNOME's AppIndicator extension and KDE's tray read). A tray host shows that menu and, on a
click, calls `Event(id, "clicked", …)`, which reaches the app's own menu handler (`tray::tratar_menu`).
Xvnc has no tray host, so this does exactly that call. Run with the app's DBUS_SESSION_BUS_ADDRESS.

Usage: python3 bandeja.py listar | clicar '<label regex>'
"""
import json, re, sys
from gi.repository import Gio, GLib

bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
nomes = bus.call_sync('org.freedesktop.DBus', '/', 'org.freedesktop.DBus', 'ListNames', None,
                      GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, 3000, None).unpack()[0]
ALVO = None
for n in nomes:
    if not n.startswith(':'):
        continue
    try:
        xml = bus.call_sync(n, '/org/ayatana/NotificationItem', 'org.freedesktop.DBus.Introspectable', 'Introspect', None,
                            GLib.VariantType('(s)'), Gio.DBusCallFlags.NONE, 2000, None).unpack()[0]
    except GLib.Error:
        continue
    m = re.search(r'<node name="([^"]+)"', xml)
    if m:
        ALVO = (n, f'/org/ayatana/NotificationItem/{m.group(1)}/Menu')
        break
if not ALVO:
    print(json.dumps({'erro': 'sem menu da bandeja'})); sys.exit(1)

def itens():
    _, layout = bus.call_sync(ALVO[0], ALVO[1], 'com.canonical.dbusmenu', 'GetLayout',
                              GLib.Variant('(iias)', (0, -1, [])), None, Gio.DBusCallFlags.NONE, 3000, None).unpack()
    out = []
    def andar(no):
        ident, props, filhos = no
        if 'label' in props:
            out.append({'id': ident, 'rotulo': props['label'], 'ativo': props.get('enabled', True)})
        for f in filhos:
            andar(f)
    andar(layout)
    return out

if sys.argv[1] == 'listar':
    print(json.dumps(itens(), ensure_ascii=False))
elif sys.argv[1] == 'clicar':
    alvo = [i for i in itens() if re.search(sys.argv[2], i['rotulo'])]
    if not alvo:
        print(json.dumps({'erro': 'item não achado', 'itens': [i['rotulo'] for i in itens()]}, ensure_ascii=False)); sys.exit(1)
    bus.call_sync(ALVO[0], ALVO[1], 'com.canonical.dbusmenu', 'Event',
                  GLib.Variant('(isvu)', (alvo[0]['id'], 'clicked', GLib.Variant('i', 0), 0)), None, Gio.DBusCallFlags.NONE, 3000, None)
    print(json.dumps({'clicou': alvo[0]['rotulo']}, ensure_ascii=False))
