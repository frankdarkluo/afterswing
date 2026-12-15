"""Validate all linked lessons in an isolated local export after npm run pages:prepare."""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import shutil
from threading import Thread
from urllib.parse import parse_qsl, urljoin, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / 'apps/app/dist'
VIEWS = {'正面': 'front', '背后': 'back', '前斜': 'front3q', '俯视': 'top', '侧面': 'side'}


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if not self.path.startswith('/afterswing/'):
            self.send_error(404)
            return
        self.path = self.path.removeprefix('/afterswing')
        super().do_GET()


def check_lesson(page, viewer, card, meta, alternate):
    shot = card['closeup']
    stroke = (alternate or card['anim'])['id']
    film = stroke if alternate else meta.get('flatId', stroke)
    phases = (alternate or shot)['phases']
    page.wait_for_function('''file => {
      const v = document.querySelector('video');
      return v?.currentSrc.endsWith(file) && v.readyState >= 1 && getComputedStyle(v).transform.startsWith('matrix(-1');
    }''', arg=film + '-dark.mp4')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), card['id']
    link = page.get_by_role('link', name='打开 3D 动作').get_attribute('href')
    query = dict(parse_qsl(urlsplit(link).query))
    assert query['from'] == card['id'] and query['stroke'] == stroke
    assert query['phase'] == phases[0] and query['until'] == phases[-1]
    assert query['view'] == VIEWS[shot['view']] and query['mirror'] == '1'
    # Force WebGL here: the viewer would otherwise switch modes based on device speed.
    viewer.goto(urljoin(page.url, link) + '&3d')
    viewer.wait_for_function('() => !!window.viewer3d?.cur?.clip')
    state = viewer.evaluate('''() => {
      const {S, cur} = viewer3d;
      return [S.id, S.speed, S.mirror, cur.clip.parts, cur.clip.start, cur.clip.end, cur.anim.duration_ms];
    }''')
    assert state[:4] == [stroke, shot['speed'], True, shot['parts']], (card['id'], state)
    times = (alternate or shot)['seconds']
    for seconds, t in zip([times[0], times[-1]], state[4:6]):
        assert abs(seconds - t * state[-1] / 1000) < .001, (card['id'], seconds, t)
    return film


def check_mobile_assets(films):
    expected = {sha256((ROOT / f'docs/design/v3/flat/{film}-{theme}.mp4').read_bytes()).digest()
                for film in films for theme in ['light', 'dark']}
    metadata = json.loads((DIST / 'metadata.json').read_text())['fileMetadata']
    for platform in ['android', 'ios']:
        actual = {sha256((DIST / entry['path']).read_bytes()).digest()
                  for entry in metadata[platform]['assets'] if entry['ext'] == 'mp4'}
        assert expected <= actual, (platform, len(expected - actual))
        print(platform, len(expected), 'verified MP4 hashes')


def check(browser, url):
    wiki = json.loads((ROOT / 'content/wiki.json').read_text())
    names = dict(re.findall(r'^## (\w\w) (\S+)', (ROOT / 'content/taxonomy.md').read_text(), re.M))
    page = browser.new_page(viewport={'width': 320, 'height': 740}, locale='zh-CN', color_scheme='dark')
    viewer = browser.new_page(viewport={'width': 360, 'height': 760}, color_scheme='dark')
    errors, films = [], set()
    for tab in [page, viewer]:
        tab.set_default_timeout(10000)
        tab.on('pageerror', lambda exc: errors.append(str(exc)))
        tab.on('response', lambda res: errors.append(res.url) if res.status >= 400 else None)

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()

    page.goto(url)
    click('问教练')
    click('技术')
    total = comparisons = 0
    for category, items in wiki['categories'].items():
        linked = [card for card in items if card['anim']]
        if not linked:
            continue
        click(names[category])
        for card in linked:
            print(card['id'], flush=True)
            meta = wiki['media'][card['id']]
            click(card['name'])
            click('看动作示范')
            click('切换左手示范')
            films.add(check_lesson(page, viewer, card, meta, None))
            total += 1
            if meta.get('alternate'):
                click('看对照动作')
                films.add(check_lesson(page, viewer, card, meta, meta['alternate']))
                comparisons += 1
            assert not errors, errors
            click('恢复右手示范')
            click('返回技术列表')
        click('全部技术')
    assert total, 'no lessons tested'
    check_mobile_assets(films)
    print(total, 'cards;', comparisons, 'comparisons;', len(films), 'films')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(DIST))) as server, sync_playwright() as engine:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = engine.chromium.launch(executable_path=shutil.which('chromium'),
                                         args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        try:
            check(browser, f'http://127.0.0.1:{server.server_port}/afterswing/docs/design/v3/prototype.html')
        finally:
            browser.close()
            server.shutdown()
