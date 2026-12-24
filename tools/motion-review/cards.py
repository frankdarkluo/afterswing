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
DIST = ROOT / 'frontend/dist'
VIEWS = {'正面': 'front', '背后': 'back', '前斜': 'front3q', '俯视': 'top', '侧面': 'side'}


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def translate_path(self, path):
        if path.partition('?')[0] in ('/afterswing/', '/afterswing/index.html'):
            return str(ROOT / 'index.html')
        return super().translate_path(path.removeprefix('/afterswing'))

    def do_GET(self):
        if not self.path.startswith('/afterswing/'):
            self.send_error(404)
            return
        # With a plain 200 response Chromium clamps every MP4 seek to zero.
        span = re.fullmatch(r'bytes=(\d+)-(\d*)', self.headers.get('Range', ''))
        if span and self.path.endswith('.mp4'):
            file = Path(self.translate_path(self.path))
            if not file.is_file():
                self.send_error(404)
                return
            data = file.read_bytes()
            start = int(span[1])
            end = min(int(span[2] or len(data) - 1), len(data) - 1)
            if start > end:
                self.send_error(416)
                return
            self.send_response(206)
            self.send_header('Content-Type', 'video/mp4')
            self.send_header('Accept-Ranges', 'bytes')
            self.send_header('Content-Range', f'bytes {start}-{end}/{len(data)}')
            self.send_header('Content-Length', str(end - start + 1))
            self.end_headers()
            self.wfile.write(data[start:end + 1])
            return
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
    assert query['entry'] == 'notebook'
    assert query['from'] == card['id'] and query['stroke'] == stroke
    assert query['phase'] == phases[0] and query['until'] == phases[-1]
    assert query['view'] == VIEWS[shot['view']] and query['mirror'] == '1'
    # Skip speed adaptation, and verify GPU rendering rather than a software fallback.
    viewer.goto(urljoin(page.url, link) + '&3d')
    viewer.wait_for_function('() => !!window.viewer3d?.cur?.clip')
    assert viewer.evaluate('!!viewer3d.gl'), card['id']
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
    expected = {sha256((ROOT / f'content/media/flat/{film}-{theme}.mp4').read_bytes()).digest()
                for film in films for theme in ['light', 'dark']}
    metadata = json.loads((DIST / 'metadata.json').read_text())['fileMetadata']
    for platform in ['android', 'ios']:
        actual = {sha256((DIST / entry['path']).read_bytes()).digest()
                  for entry in metadata[platform]['assets'] if entry['ext'] == 'mp4'}
        assert expected <= actual, (platform, len(expected - actual))
        print(platform, len(expected), 'verified MP4 hashes')


def check_switches(viewer, url):
    # Unlike still exports, the stroke picker reuses figures in the same WebGL scene.
    base = urljoin(url, 'docs/design/v3/viewer3d/index.html')
    def palm_at_release():
        return viewer.evaluate('''() => {
          const {cur:{fig, rig, motion}, S} = viewer3d;
          S.playing = false;
          const release = motion.handModes.find((mode, i, modes) =>
            mode.v === 'relaxed' && modes[i - 1]?.v === 'throat');
          if (!release) throw Error('No supporting-hand release');
          S.t = release.t;
          viewer3d.draw();
          const mesh = fig.opening[0];
          return mesh.localToWorld(mesh.getVertexPosition(0, rig.root.position.clone())).toArray();
        }''')

    # Compare each outward release to its own fresh render. The serve starts with
    # the ball in hand, then takes the throat before letting go for the volley.
    fresh = {}
    for stroke in ('sl.backhand', 'sv.serve_volley', 'lb.forehand'):
        viewer.goto(base + '?3d&stroke=' + stroke)
        viewer.wait_for_function('id => window.viewer3d?.cur?.anim.id === id', arg=stroke)
        fresh[stroke] = palm_at_release()
    viewer.goto(base + '?3d&stroke=sv.flat&view=side')
    viewer.wait_for_function('() => window.viewer3d?.cur?.anim.id === "sv.flat"')
    for category, stroke, az in [('切削', 'sl.backhand', -180), ('切削', 'sl.approach', -180),
                                 ('切削', 'sl.forehand', 0), ('发球', 'sv.serve_volley', 0),
                                 ('挑高球', 'lb.forehand', 0),
                                 ('切削', 'sl.backhand', -180), ('发球', 'sv.flat', 0)]:
        viewer.click('#pick')
        viewer.locator('#cats').get_by_text(category, exact=True).click()
        viewer.click(f'#list button[value="{stroke}"]')
        viewer.wait_for_function('id => viewer3d.cur.anim.id === id', arg=stroke)
        state = viewer.evaluate('''() => {
          const {cur:{rig, fig, anim, motion}, orbit, S} = viewer3d;
          const patch = fig.band.quaternion.clone();
          S.playing = false;
          for (const p of motion.phases) {
            S.t = p.t;
            viewer3d.draw();
            if (fig.band.parent !== fig.foreSkin || !patch.equals(fig.band.quaternion))
              throw Error('Wristband patch slipped on ' + anim.id + ' at ' + p.name);
          }
          return [rig.outwardRelease, fig.holds.throat.turnPower, orbit.az, !!orbit.anim,
                  JSON.stringify(rig.tossHold) === JSON.stringify(anim.ball_spec?.toss?.hold)];
        }''')
        outward = stroke in fresh
        assert state == [outward, 1.2 if outward else .6, az, False, True], (stroke, state)
        if outward:
            assert palm_at_release() == fresh[stroke], f'Switching to {stroke} moved the supporting hand'

    # The same lesson must not come back from 2D as a full take shot from the other side.
    anim = json.loads((ROOT / 'content/motion/anim3d/sl.backhand.json').read_text())
    times = {p['name']: p['t'] for p in anim['phases']}
    viewer.goto(base + '?3d&stroke=sl.backhand&phase=unit_turn&until=through&parts=forearm_r,hand_r,racket&from=sl-04')
    viewer.wait_for_function('() => !!window.viewer3d?.cur?.clip')
    viewer.click('#views button[value="front"]')
    viewer.click('#flip')
    viewer.click('#more')
    viewer.click('#open-flat')
    viewer.locator('.study-rail button', has_text='击球').first.click()
    viewer.get_by_role('button', name='连续动画').click()
    at_contact = '''t => {
      const v = document.querySelector('#flat video');
      return v?.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - t) < .0001;
    }'''
    contact = times['contact'] * anim['duration_ms'] / 1000
    viewer.wait_for_function(at_contact, arg=contact)
    viewer.locator('#flat flat-player button').last.click()
    for mirrored in [False, True]:
        viewer.click('#flip')
        viewer.wait_for_function('m => document.querySelector("#flat flat-player").hasAttribute("mirror") === m',
                                 arg=mirrored)
        viewer.wait_for_function(at_contact, arg=contact)
    viewer.get_by_role('link', name='返回 3D 观摩').click()
    viewer.wait_for_function('() => !!window.viewer3d?.cur?.clip')
    state = viewer.evaluate('''() => {
      const {S, cur, orbit} = viewer3d;
      return [S.id, S.mirror, S.speed, orbit.az, cur.clip.parts, cur.clip.start, cur.clip.end];
    }''')
    assert state == ['sl.backhand', True, .25, 90, ['forearm_r', 'hand_r', 'racket'],
                     times['unit_turn'], times['through']], state
    assert dict(parse_qsl(urlsplit(viewer.url).query))['from'] == 'sl-04'
    # A lost context must not restart the lesson, reset the hand or replace the camera.
    viewer.get_by_role('button', name='击球', exact=True).click()
    viewer.wait_for_function('viewer3d.S.held >= 0 && viewer3d.S.phase === viewer3d.S.held')
    pose = '() => [viewer3d.S, viewer3d.orbit.az, viewer3d.cur.clip]'
    before = viewer.evaluate(pose)
    viewer.evaluate("viewer3d.gl.getContext().getExtension('WEBGL_lose_context').loseContext()")
    viewer.wait_for_function('!viewer3d.gl && !viewer3d.S.flat && !!document.querySelector("#view").getContext("2d")')
    assert viewer.evaluate(pose) == before
    print('WebGL picker, 2D/3D lesson round trip and context loss verified')


def check(browser, url):
    wiki = json.loads((ROOT / 'content/wiki/wiki.json').read_text())
    names = dict(re.findall(r'^## (\w\w) (\S+)', (ROOT / 'content/taxonomy/taxonomy.md').read_text(), re.M))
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
    click('教练')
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
            if other := meta.get('alternate'):
                labels = {'dr.backhand': '看反手放小球', 'vo.backhand': '看反手截击'}
                click(labels.get(other['id'], '看对照动作'))
                films.add(check_lesson(page, viewer, card, meta, other))
                comparisons += 1
            assert not errors, errors
            click('恢复右手示范')
            click('返回技术列表')
        click('全部技术')
    assert total, 'no lessons tested'
    check_switches(viewer, url)
    assert not errors, errors
    check_mobile_assets(films)
    print(total, 'cards;', comparisons, 'comparisons;', len(films), 'films')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(DIST))) as server, sync_playwright() as engine:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = engine.chromium.launch(executable_path=shutil.which('chromium'),
                                         args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        try:
            check(browser, f'http://127.0.0.1:{server.server_port}/afterswing/')
        finally:
            browser.close()
            server.shutdown()
