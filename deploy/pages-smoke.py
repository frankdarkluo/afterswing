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


dist = Path('frontend/dist')
# The local journal must still boot offline. Do not ship the rest of core or the server with it.
modules = {Path('core/coaching/notebook.mjs'), Path('core/feedback/intent.mjs'),
           Path('core/feedback/context.mjs'), Path('core/feedback/speech.mjs'), Path('core/training/time.mjs')}
if {p.relative_to(dist) for p in (dist / 'core').rglob('*') if p.is_file()} != modules:
    raise RuntimeError('Unexpected or missing shared journal module')
if any((dist / path).exists() for path in ('legacy', 'backend', 'tools', 'deploy', 'supabase',
                                            'frontend/src', 'frontend/app', '.env', '.env.local')):
    raise RuntimeError('Unexpected source or configuration in Web export')
worker = (dist / 'frontend/journal/sw.js').read_text()
for path in modules:
    if f'../../{path.as_posix()}' not in worker or path.read_bytes() != (dist / path).read_bytes():
        raise RuntimeError(f'{path} is not packaged for offline use')
for name in ('prototype.html', 'notebook.js'):
    path = Path('docs/design/v3') / name
    if path.read_bytes() != (dist / path).read_bytes():
        raise RuntimeError(f'{name} has not been packaged into dist')
# Both copies can agree while still pointing at yesterday's Expo build.
web = re.search(r'/_expo/static/js/web/index-([a-f0-9]+)\.js', (dist / 'index.html').read_text())
pages = dist / 'docs/design/v3'
if any((pages / folder).exists() for folder in ('png', 'explore', 'flat', 'stills', 'type', 'home', 'icons')):
    raise RuntimeError('Design proofs or duplicate media do not belong in the runtime export')
phases = dist / 'content/media/stills/phases'
comparison = {f'fh.topspin-backswing-{theme}.png' for theme in ('light', 'dark')}
if not phases.is_dir() or {p.name for p in phases.iterdir()} != comparison:
    raise RuntimeError('Expected only the two app.html comparison images in stills/phases')
if not web or f'./notebook.js?v={web[1]}"' not in (pages / 'prototype.html').read_text():
    raise RuntimeError('Pages script version does not match the Expo Web entry point')
if (dist / web[0].lstrip('/')).read_bytes() != (pages / 'notebook.js').read_bytes():
    raise RuntimeError('Pages is serving a different bundle from Expo Web')

with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(dist))) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f'http://127.0.0.1:{server.server_port}/afterswing/'
        url = base + 'docs/design/v3/prototype.html'
        subprocess.run([sys.executable, 'tools/journal-smoke.py', base + 'journal/'], check=True)
        subprocess.run([sys.executable, 'tools/expo-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/home-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/review-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/coach-settings-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/coach-memory-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/coach-practice-smoke.py', url], check=True)
        subprocess.run([sys.executable, 'tools/coach-design-smoke.py', url], check=True)
        if sys.platform.startswith("linux"):
            for flags in ([], ['--headless'], ['--terminal']):
                subprocess.run([sys.executable, 'tools/coach-launch-smoke.py', *flags], check=True)
    finally:
        server.shutdown()
