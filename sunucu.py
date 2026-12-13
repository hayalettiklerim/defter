#!/usr/bin/env python3
"""Yaprak yerel sunucusu: uygulamayi http://localhost uzerinden acar.
Ahenk sesinin hizli (cok cekirdekli) calismasi icin gereken basliklari da ekler. Internet gerekmez."""
import http.server, socket, socketserver, sys, threading, webbrowser, os

os.chdir(os.path.dirname(os.path.abspath(__file__)))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
                      '.json': 'application/json', '.onnx': 'application/octet-stream', '.svg': 'image/svg+xml'}
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()
    def log_message(self, *a):
        pass

def free_port(start=8765):
    for p in range(start, start + 50):
        with socket.socket() as s:
            try:
                s.bind(('127.0.0.1', p)); return p
            except OSError:
                continue
    return 0

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else free_port()
    srv = Server(('127.0.0.1', port), Handler)
    url = f'http://localhost:{port}/'
    print('Yaprak calisiyor:', url)
    print('Kapatmak icin bu pencereyi kapatin (ya da Ctrl+C).')
    if '--no-browser' not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
