"""Check technique cards in a fresh, local Chromium context (Python Playwright).

After npm run export, start one of these servers and run the corresponding check:
  python3 -m http.server 3220 --bind 127.0.0.1 --directory frontend/dist
  python3 tools/lesson-smoke.py [http://127.0.0.1:3220/]

  node tools/lesson-preview.mjs
  python3 tools/lesson-smoke.py --local-lessons [http://127.0.0.1:3217/]

The opt-in check plays installed excerpts only, never the original recordings.
"""
import argparse
import shutil
from urllib.parse import urljoin, urlsplit
from playwright.sync_api import expect, sync_playwright


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('url', nargs='?')
parser.add_argument('--local-lessons', action='store_true')
args = parser.parse_args()
base = (args.url or f"http://127.0.0.1:{3217 if args.local_lessons else 3220}").rstrip('/') + '/'
host = urlsplit(base)
if (host.scheme != 'http' or host.hostname not in ('127.0.0.1', 'localhost', '::1') or
        host.username is not None or host.password is not None or host.query or host.fragment):
    parser.error('Use a loopback HTTP URL without credentials, query or fragment.')

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'), args=['--disable-background-networking'])
    context = browser.new_context(viewport={'width': 375, 'height': 812}, locale='zh-CN', has_touch=True,
                                  is_mobile=True, service_workers='block')
    context.set_default_timeout(10000)
    errors, played = [], set()
    permitted = None
    unavailable = False

    def local_only(route):
        request = route.request
        target = urlsplit(request.url)
        if (request.method not in ('GET', 'HEAD') or
                (target.scheme not in ('data', 'blob') and (target.scheme, target.netloc) != (host.scheme, host.netloc))):
            errors.append('Unexpected network request')
            return route.abort()
        if '/__lessons/' in target.path:
            if not permitted or request.url != urljoin(base, f'__lessons/{permitted}.mp4'):
                errors.append('Unrequested or mismatched lesson')
                return route.abort()
            if unavailable:
                return route.fulfill(status=404, body='')
            played.add(permitted)
        route.continue_()

    context.route('**/*', local_only)
    context.on('page', lambda tab: tab.on('pageerror', lambda e: errors.append(str(e))))
    page = context.new_page()

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def click(*names):
        for name in names:
            button(name).click()

    def lesson(key, left=False):
        global permitted
        film = page.locator('video[aria-label^="盖奥讲解"]')
        expect(film).to_have_count(0)
        if key not in installed:
            expect(page.get_by_text('视频讲解录制中', exact=True)).to_be_visible()
            expect(button('播放视频讲解')).to_have_count(0)
            return
        expect(button('播放视频讲解')).to_be_visible()
        if left:
            expect(page.get_by_text('原片方向', exact=False)).to_be_visible()
        permitted = key
        click('播放视频讲解')
        expect(film).to_have_attribute('src', f'./__lessons/{key}.mp4')
        expect(page.locator('iframe, video[aria-label="动作示范"]')).to_have_count(0)
        page.wait_for_function("""() => {
          const v = document.querySelector('video[aria-label^="盖奥讲解"]')
          return v?.videoWidth > 0 && v.currentTime > 0 && !v.paused && getComputedStyle(v).transform === 'none'
        }""")
        assert key in played
        click('收起视频讲解')
        expect(film).to_have_count(0)
        permitted = None

    def viewer(stroke, left=False, phase='contact'):
        page.wait_for_function('''([stroke, left, phase]) => {
          const v = document.querySelector('iframe')?.contentWindow?.viewer3d
          return v?.cur && v.S.id === stroke && v.S.mirror === left && !v.S.playing &&
              v.cur.motion.phases[v.S.held]?.name === phase
        }''', arg=[stroke, left, phase])
        frame = page.locator('iframe').element_handle().content_frame()
        expect(frame.locator('#phases button')).to_have_count(3)
        if phase == 'contact':
            expect(frame.locator('#impact-key')).to_be_visible()
            key = {'sv.kick': '拍头向上刷', 'sv.slice': '拍头横向擦'}.get(stroke, '拍头移动方向')
            expect(frame.locator('#impact-key')).to_contain_text(key)
            expect(frame.locator('#impact-key')).to_have_css('font-size', '14px')
        assert frame.locator('#phases button, #play, #quick-view').evaluate_all('''els => els.every(el =>
          parseFloat(getComputedStyle(el).fontSize) === 14 && el.offsetWidth >= 44 && el.offsetHeight >= 44)''')
        assert frame.locator('#phases').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        return frame

    page.goto(base + '#tech')
    search = page.get_by_label('搜索动作或问题')
    expect(search).to_be_visible()
    inventory = page.locator('#afterswing-lessons')
    expect(inventory).to_have_count(int(args.local_lessons))
    installed = set(inventory.evaluate('el => Object.keys(JSON.parse(el.textContent))')) if args.local_lessons else set()
    for term, name in [('上旋正手', '正手上旋'), ('正手上旋球', '正手上旋'), ('发球上旋', '上旋发球'),
                       ('双手反手', '双手反拍'), ('单手反手', '单手反拍')]:
        search.fill(term)
        expect(button(name)).to_be_visible()
    search.fill('')

    for group, name, key in [('正手', '正手上旋', 'fh.topspin'), ('发球', '上旋发球', 'sv.kick'),
                             ('截击', '正手截击', 'vo.forehand'), ('截击', '反手截击', 'vo.backhand')]:
        click(group, name)
        viewer(key)
        lesson(key)
        points = page.get_by_text('动作要点', exact=True)
        expect(points).to_be_visible()
        expect(points).to_have_css('font-size', '14px')
        click('返回技术列表', '全部技术')

    for group, name, key, phase, stops, labels in [
            ('正手', '正手穿越', 'fh.passing', 'contact', ['unit_turn', 'contact', 'follow'], ['转肩', '击球', '随挥']),
            ('高压', '后退高压', 'oh.retreat', 'jump', ['retreat', 'jump', 'land'], ['后撤', '起跳', '落地'])]:
        click(group, name)
        frame = viewer(key, phase=phase)
        assert frame.evaluate('''names => {
          const { loop, motion } = viewer3d.cur
          return [...names, 'contact'].every(name => {
            const t = motion.phases.find(p => p.name === name)?.t
            return loop.start < t && t < loop.end
          })
        }''', stops), f'{key}: the inline loop must include lead-in, contact and follow-through'
        expect(frame.locator('#phases button')).to_have_text(labels)
        frame.locator('#quick-view').click()
        frame.get_by_role('button', name=labels[2], exact=True).click()
        click('切换左手示范')
        viewer(key, True, stops[2])
        lesson(key, left=True)
        expect(viewer(key, True, stops[2]).locator('#quick-view')).to_have_text('换侧面')
        click('恢复右手示范', '返回技术列表', '全部技术')

    # A clip removed after page load must restore both the status and the study viewer.
    if 'fh.topspin' in installed:
        permitted, unavailable = 'fh.topspin', True
        click('正手', '正手上旋', '播放视频讲解')
        expect(page.get_by_text('视频讲解录制中', exact=True)).to_be_visible()
        expect(page.locator('video')).to_have_count(0)
        viewer('fh.topspin')
        click('返回技术列表', '全部技术')
        permitted, unavailable = None, False

    page.set_viewport_size({'width': 320, 'height': 680})
    page.emulate_media(color_scheme='dark')
    click('发球', '侧旋发球', '切换左手示范')
    frame = viewer('sv.slice', True)
    if not args.local_lessons:
        expect(button('练这一项')).to_be_in_viewport(ratio=0.99)
    frame.locator('#play').click()
    frame.wait_for_function('viewer3d.S.playing && viewer3d.S.held < 0')
    for name in ('落拍', '击球', '随挥'):
        step = frame.get_by_role('button', name=name, exact=True)
        step.click()
        expect(step).to_have_attribute('aria-pressed', 'true')
    frame.get_by_role('button', name='换侧面').click()
    expect(frame.locator('#quick-view')).to_have_text('换背面')
    with page.expect_popup() as popup:
        page.get_by_role('link', name='打开 3D 动作').click()
    full = popup.value
    full.wait_for_function('window.viewer3d?.cur && viewer3d.S.held >= 0')
    assert full.evaluate('''() => viewer3d.S.id === 'sv.slice' && viewer3d.S.mirror &&
        viewer3d.cur.motion.phases[viewer3d.S.held].name === 'follow' &&
        document.querySelector('#views .on')?.value === 'side' ''')
    expect(full.locator('#phases [aria-pressed=true]')).to_be_in_viewport(ratio=0.99)
    expect(full.locator('#views [aria-pressed=true]')).to_have_text('侧面')
    assert full.locator('#views button, #phases button').evaluate_all('''buttons => buttons.every(b =>
        b.offsetWidth >= 44 && b.offsetHeight >= 44 && b.getBoundingClientRect().right <= innerWidth + 1)''')
    full.locator('#pick').press('Enter')
    expect(full.get_by_role('dialog', name='选择动作')).to_be_visible()
    full.keyboard.press('Escape')
    expect(full.locator('#pick')).to_be_focused()
    full.set_viewport_size({'width': 680, 'height': 320})
    assert full.locator('#stage').bounding_box()['height'] >= 200
    phases = full.locator('#phases').bounding_box()
    full.locator('#more').click()
    expect(full.locator('#menu')).to_be_in_viewport(ratio=0.99)
    assert full.locator('#phases').bounding_box() == phases
    menu = full.locator('#menu').bounding_box()
    assert menu['y'] + menu['height'] <= phases['y']
    full.locator('#more').click()
    expect(full.locator('#menu')).to_be_hidden()
    full.close()
    lesson('sv.slice', left=True)
    expect(viewer('sv.slice', True, 'follow').locator('#quick-view')).to_have_text('换背面')
    click('恢复右手示范')
    expect(viewer('sv.slice', False, 'follow').locator('#quick-view')).to_have_text('换背面')
    click('返回技术列表', '发球抛球')
    expect(page.locator('iframe')).to_have_count(0)
    expect(page.get_by_role('link', name='打开 3D 动作')).to_have_count(0)
    lesson('sv.toss')
    click('返回技术列表', '全部技术', '截击')
    for title, key in [('引拍过大', 'vo-01'), ('击球点太靠后', 'vo-02')]:
        click(title)
        lesson(key + '-fh')
        click('看动作示范', '看反手截击')
        lesson(key + '-bh')
        if key == 'vo-01' and not args.local_lessons:
            # A plain http.server cannot seek, but each take must retain its own rate.
            film = page.locator('video[aria-label="动作示范"]')
            progress = page.get_by_role('slider', name='动作进度')
            expect(progress).to_be_enabled()
            click('切换速度，当前 0.5 倍', '看正手截击')
            expect(progress).to_be_enabled()
            click('切换速度，当前 0.5 倍', '切换速度，当前 0.25 倍')
            for actions, side, rate in [(('看反手截击',), '反手', 0.25), (('收起示范', '看动作示范'), '反手', 0.25),
                                        (('看正手截击',), '正手', 1)]:
                click(*actions)
                expect(progress).to_be_enabled()
                expect(button(f'看{side}截击')).to_have_attribute('aria-pressed', 'true')
                expect(button(f'切换速度，当前 {rate} 倍')).to_be_visible()
                expect(film).to_have_js_property('playbackRate', rate)
                expect(film).to_have_js_property('paused', True)
        click('返回技术列表')

    click('全部技术', '战术', '过早变直线', '看战术图解', '下一张', '收起图解', '看战术图解')
    expect(page.get_by_alt_text('深球不勉强变线')).to_be_visible()
    button('下一张').press('Enter')
    expect(button('下一张')).to_be_disabled()
    expect(button('上一张')).to_be_focused()
    click('返回技术列表')
    click('全部技术', '正手', '左手闲着', '切换左手示范')
    expect(page.get_by_text('右手闲着', exact=True)).to_be_visible()
    lesson('fh-07', left=True)
    click('返回技术列表', '右手闲着', '就这条问教练')
    expect(page.get_by_label('问教练或补充…')).to_have_value('正手，右手闲着，怎么练？')
    browser.close()
    assert not errors, errors
    assert bool(played) == args.local_lessons, 'The opt-in check needs at least one installed example.'
    print(f'OK: technique search, 3D controls, handedness, side-specific lessons, placeholders; {len(played)} excerpts played.')
