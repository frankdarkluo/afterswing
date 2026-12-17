"""Check the actual generated package at its project URL in a fresh browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import subprocess
import sys
import threading


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith('/afterswing/'):
            self.send_error(404)
            return
        self.path = self.path.removeprefix('/afterswing')
        super().do_GET()

    def log_message(self, *args):
        pass


dist = Path('apps/app/dist')
for name in ('prototype.html', 'notebook.js'):
    path = Path('docs/design/v3') / name
    if path.read_bytes() != (dist / path).read_bytes():
        raise RuntimeError(f'{name} has not been packaged into dist')
# Both copies can agree while still pointing at yesterday's Expo build.
web = re.search(r'/_expo/static/js/web/index-([a-f0-9]+)\.js', (dist / 'index.html').read_text())
pages = dist / 'docs/design/v3'
if (pages / 'png').exists() or (pages / 'explore').exists():
    raise RuntimeError('Design review output does not belong in the runtime export')
if not web or f'./notebook.js?v={web[1]}"' not in (pages / 'prototype.html').read_text():
    raise RuntimeError('Pages script version does not match the Expo Web entry point')
if (dist / web[0].lstrip('/')).read_bytes() != (pages / 'notebook.js').read_bytes():
    raise RuntimeError('Pages is serving a different bundle from Expo Web')

with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(dist))) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        url = f'http://127.0.0.1:{server.server_port}/afterswing/docs/design/v3/prototype.html'
        subprocess.run([sys.executable, 'scripts/expo-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'scripts/home-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'scripts/review-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'scripts/coach-settings-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'scripts/coach-memory-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'scripts/coach-design-smoke.py', url], check=True)
        if sys.platform.startswith("linux"):
            for flags in ([], ['--headless'], ['--terminal']):
                subprocess.run([sys.executable, 'scripts/coach-launch-smoke.py', *flags], check=True)
    finally:
        server.shutdown()
