"""Check the actual generated package at its project URL in a fresh browser."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil
import subprocess
import sys
import threading

from playwright.sync_api import expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith('/afterswing/'):
            self.send_error(404)
            return
        super().do_GET()

    def translate_path(self, path):
        # The repository index is the Pages entry. dist/index.html remains the Expo export.
        if path.partition('?')[0] in ('/afterswing/', '/afterswing/index.html'):
            return str(Path('index.html').resolve())
        return super().translate_path(path.removeprefix('/afterswing'))

    def log_message(self, *args):
        pass


def check_entries(base):
    # Exercise HTTPS-only sharing without publishing or contacting a real site.
    site = 'https://pages.example/afterswing/'
    errors = []
    with sync_playwright() as engine:
        browser = engine.chromium.launch(executable_path=shutil.which('chromium'),
            args=['--no-proxy-server', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'])
        page = browser.new_page(viewport={'width': 375, 'height': 812}, locale='zh-CN', service_workers='block')
        page.set_default_timeout(5000)
        page.on('pageerror', lambda e: errors.append(str(e)))

        def local(route):
            req = route.request
            if req.method != 'GET' or not req.url.startswith(site):
                errors.append('Unexpected outbound request')
                return route.abort()
            response = page.request.get(base + req.url.removeprefix(site), max_redirects=0)
            if not response.ok:
                errors.append(req.url)
            route.fulfill(response=response)

        page.context.route('**/*', local)
        page.context.route_web_socket('**/*', lambda ws: ws.close())
        page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}})")

        def click(label):
            page.get_by_role('button', name=label, exact=True).click()

        def save(note):
            page.get_by_label('今天打得怎么样？', exact=True).fill(note)
            click('保存')
            expect(page.get_by_text('已保存', exact=True)).to_be_visible()

        def old_link(suffix, target):
            page.goto(site + 'docs/design/v3/prototype.html' + suffix, wait_until='commit')
            expect(page).to_have_url(site + target)

        def check_saved_and_share():
            expect(page.get_by_text('今天练了六球。', exact=True)).to_be_visible()
            expect(page.get_by_text('今天练了五球。', exact=True)).to_have_count(0)
            click('我的')
            click('复制球友体验链接')
            assert page.evaluate('window.copied') == site

        page.goto(site)
        expect(page).to_have_url(site)
        click('随手记')
        save('今天练了五球。')
        old_link('', '')
        page.get_by_text('今天练了五球。', exact=True).click()
        save('今天练了六球。')
        page.reload()
        expect(page.get_by_text('今天练了六球。', exact=True)).to_be_visible()
        old_link('?welcome=1#tech', '?welcome=1#tech')
        expect(page.get_by_role('button', name='正手', exact=True)).to_be_visible()
        click('首页')
        expect(page.get_by_text('临时体验 · 刷新后清空', exact=True)).to_be_visible()
        expect(page.get_by_text('今天练了六球。', exact=True)).to_have_count(0)
        old_link('?source=discard#today', '#today')
        check_saved_and_share()
        page.goto(site + 'index.html?source=discard#today')
        check_saved_and_share()
        browser.close()
    assert not errors, errors
    print('Pages: legacy links return to the project root, preserving saved notes and isolated previews')


dist = Path('frontend/dist')
# The local journal must still boot offline. Do not ship the rest of core or the server with it.
modules = {Path('core/coaching/notebook.mjs'), Path('core/feedback/intent.mjs'),
           Path('core/feedback/context.mjs'), Path('core/feedback/speech.mjs'), Path('core/training/time.mjs')}
skill = Path('core/coaching/skills/afterswing-plan/SKILL.md')
if {p.relative_to(dist) for p in (dist / 'core').rglob('*') if p.is_file()} != modules | {skill}:
    raise RuntimeError('Unexpected or missing public core file')
if (dist / skill).read_bytes() != skill.read_bytes():
    raise RuntimeError('The downloadable plan skill is out of date')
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
for name in ('manifest.webmanifest', 'sw.js'):
    if Path(name).read_bytes() != (dist / name).read_bytes():
        raise RuntimeError(f'Pages and Expo must serve the same {name}')
# Both copies can agree while still pointing at yesterday's Expo build.
web = re.search(r'/_expo/static/js/web/index-([a-f0-9]+)\.js', (dist / 'index.html').read_text())
pages = dist / 'docs/design/v3'
if any((pages / folder).exists() for folder in ('png', 'explore', 'flat', 'stills', 'type', 'home', 'icons')):
    raise RuntimeError('Design proofs or duplicate media do not belong in the runtime export')
phases = dist / 'content/media/stills/phases'
comparison = {f'fh.topspin-backswing-{theme}.png' for theme in ('light', 'dark')}
if not phases.is_dir() or {p.name for p in phases.iterdir()} != comparison:
    raise RuntimeError('Expected only the two app.html comparison images in stills/phases')
if 'notebook.js' in (pages / 'prototype.html').read_text():
    raise RuntimeError('The old Pages URL should only redirect, not launch another notebook')
entry = Path('index.html').read_text()
if (not web or f'src="./docs/design/v3/notebook.js?v={web[1]}"' not in entry or
        'href="./frontend/assets/type/type.css"' not in entry):
    raise RuntimeError('Project entry must use the same versioned Pages bundle and project-relative assets')
if (dist / web[0].lstrip('/')).read_bytes() != (pages / 'notebook.js').read_bytes():
    raise RuntimeError('Pages is serving a different bundle from Expo Web')

with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(dist))) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        base = f'http://127.0.0.1:{server.server_port}/afterswing/'
        check_entries(base)
        subprocess.run([sys.executable, 'tools/journal-smoke.py', base + 'journal/'], check=True)
        for suite in ('pwa', 'pwa-install', 'expo', 'home', 'review', 'coach-settings', 'coach-memory', 'coach-practice', 'coach-design'):
            subprocess.run([sys.executable, f'tools/{suite}-smoke.py', base], check=True)
        if sys.platform.startswith("linux"):
            for flags in ([], ['--headless'], ['--terminal']):
                subprocess.run([sys.executable, 'tools/coach-launch-smoke.py', *flags], check=True)
    finally:
        server.shutdown()
