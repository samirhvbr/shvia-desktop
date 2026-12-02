"""A minimal HTTP/1.1 front for `php -S`, so the app talks to the server the way it does in production
(nginx in front of PHP-FPM): one request per connection to PHP, and the response body re-framed as
`Transfer-Encoding: chunked`, one chunk per write of PHP.

Why: `php -S` ends a streamed response by closing the connection (no length, no chunks) and sends
`Connection: close` and Laravel's `Connection: keep-alive` together. Measured on 02/12/2026: behind it,
WebKitGTK sometimes held the last events of the chat's stream (the tool call and the device request)
until more bytes came, so the page answered the app's request only when the tool's 180 s ran out.
Production never serves the app like that, so the measurement must not either.

Usage: python3 -I frente_chunked.py <listen port> <php -S port> [log file]
"""
import asyncio, sys, time

ESCUTA, PHP = int(sys.argv[1]), int(sys.argv[2])
LOG = open(sys.argv[3], 'a', buffering=1) if len(sys.argv) > 3 else None
import os
PING = os.environ.get('PING') == '1'


async def ler_cabecalho(r):
    dados = b''
    while b'\r\n\r\n' not in dados:
        parte = await r.read(65536)
        if not parte:
            return None, b''
        dados += parte
    cab, resto = dados.split(b'\r\n\r\n', 1)
    return cab, resto


async def tratar(cr, cw):
    try:
        while True:
            cab, resto = await ler_cabecalho(cr)
            if cab is None:
                break
            linhas = cab.split(b'\r\n')
            tamanho = 0
            for l in linhas[1:]:
                if l.lower().startswith(b'content-length:'):
                    tamanho = int(l.split(b':', 1)[1].strip())
            while len(resto) < tamanho:
                parte = await cr.read(65536)
                if not parte:
                    break
                resto += parte
            corpo, sobra = resto[:tamanho], resto[tamanho:]
            # One request per connection to PHP, as FPM gets from nginx.
            novas = [linhas[0]] + [l for l in linhas[1:] if not l.lower().startswith(b'connection:')] + [b'Connection: close']
            sr, sw = await asyncio.open_connection('127.0.0.1', PHP)
            sw.write(b'\r\n'.join(novas) + b'\r\n\r\n' + corpo)
            await sw.drain()
            rcab, rresto = await ler_cabecalho(sr)
            if rcab is None:
                break
            rl = rcab.split(b'\r\n')
            tem_tamanho = any(l.lower().startswith(b'content-length:') for l in rl[1:])
            saida = [rl[0]] + [l for l in rl[1:] if not l.lower().startswith((b'connection:', b'transfer-encoding:'))]
            saida.append(b'Connection: keep-alive')
            if not tem_tamanho:
                saida.append(b'Transfer-Encoding: chunked')
            cw.write(b'\r\n'.join(saida) + b'\r\n\r\n')

            def enviar(b):
                if not b:
                    return
                cw.write(b if tem_tamanho else (b'%x\r\n' % len(b)) + b + b'\r\n')

            enviar(rresto)
            await cw.drain()
            sse = b'text/event-stream' in rcab
            while True:
                try:
                    # PING=1 (debugging): an SSE comment after 1.5 s of silence on an event stream.
                    b = await (asyncio.wait_for(sr.read(65536), 1.5) if (PING and sse and not tem_tamanho) else sr.read(65536))
                except asyncio.TimeoutError:
                    enviar(b': ping\n\n')
                    await cw.drain()
                    continue
                if not b:
                    break
                enviar(b)
                await cw.drain()
                if LOG and b'"kind":"device_request"' in b:
                    LOG.write(f'{time.time():.3f} device_request\n')
            if not tem_tamanho:
                cw.write(b'0\r\n\r\n')
                await cw.drain()
            sw.close()
            if sobra:
                break  # a pipelined request: browsers do not send them; close and let the client retry
    except (ConnectionError, asyncio.IncompleteReadError):
        pass
    finally:
        try:
            cw.close()
        except Exception:
            pass


async def main():
    s = await asyncio.start_server(tratar, '127.0.0.1', ESCUTA)
    async with s:
        await s.serve_forever()

asyncio.run(main())
