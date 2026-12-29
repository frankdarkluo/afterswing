"""Exercise technique → choose conditions → draft → same technique on a public loopback Web export.

python3 -B tools/lesson-plan-smoke.py [http://127.0.0.1:3200/] [screenshots]
Uses a temporary Chromium profile, synthetic player details and no model connection.
"""
import json
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
host = urlsplit(url)
if (host.scheme != 'http' or host.hostname not in ('127.0.0.1', 'localhost', '::1') or
        host.username is not None or host.password is not None or host.query or host.fragment):
    raise SystemExit('Only a loopback Web export is accepted')
out = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if out:
    out.mkdir(parents=True, exist_ok=True)
errors = []


def local_only(route):
    req = route.request
    dest = urlsplit(req.url)
    if req.method in ('GET', 'HEAD') and (dest.scheme, dest.netloc) == (host.scheme, host.netloc):
        return route.continue_()
    errors.append('Unexpected request: ' + req.method + ' ' + dest.netloc)
    route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--disable-background-networking'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale='zh-CN', timezone_id='Asia/Shanghai',
                              has_touch=True, is_mobile=True, service_workers='block', reduced_motion='reduce')
    ctx.route('**/*', local_only)
    ctx.route_web_socket('**/*', lambda socket: (errors.append('Unexpected WebSocket'), socket.close()))
    page = ctx.new_page()
    page.set_default_timeout(9000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    dialog = page.get_by_role('dialog')

    def btn(name):
        return page.get_by_role('button', name=name, exact=True)

    def click(*names):
        for name in names:
            btn(name).click()

    def snap(name):
        page.evaluate('document.fonts.ready')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), name
        scope = dialog if dialog.count() else btn('练这一项')
        # The card's teaching text uses 14px; the practice sheet keeps its own scale.
        assert scope.evaluate('''el => {
          const compact = el.getAttribute('role') === 'dialog'
          const controls = [el, ...el.querySelectorAll('[role=button],[role=checkbox]')]
          return controls.every(e => {
            const r = e.getBoundingClientRect()
            return r.left >= -1 && r.right <= innerWidth + 1 && r.width >= 44 && r.height >= 44
          }) && [...el.querySelectorAll('div,span')].every(e =>
            e.children.length || !e.innerText.trim() || !e.offsetHeight ||
            (compact ? parseFloat(getComputedStyle(e).fontSize) >= 13 : getComputedStyle(e).fontSize === '14px'))
            && (!compact || controls.slice(1).some(e => [...e.querySelectorAll('div')]
              .some(v => v.innerText && parseFloat(getComputedStyle(v).fontSize) >= 14)))
        }'''), name
        if out:
            page.screenshot(path=out / (name + '.png'), animations='disabled')

    def practice(card, name):
        click(card)
        action = btn('练这一项')
        action.evaluate("e=>e.scrollIntoView({block:'center'})")
        expect(action).to_be_in_viewport(ratio=0.98)
        if page.locator('iframe').count():
            page.wait_for_function("() => document.querySelector('iframe')?.contentWindow?.viewer3d?.S.held >= 0")
        if card == '击球点偏后':
            title = page.get_by_text('动作示范', exact=True)
            assert title.evaluate('el => el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1')
        snap(name + '-card')
        action.click()

    def empty():
        expect(dialog.get_by_text('已选 0 / 8')).to_be_visible()
        expect(btn('完成选择')).to_be_disabled()
        expect(dialog.locator('[aria-pressed=true]')).to_have_count(0)

    def conditions(*focuses):
        for focus in focuses:
            expect(dialog.get_by_role('button', name=focus, exact=True)).to_be_visible()
        expect(dialog.get_by_text('请选择情境', exact=True)).to_have_count(len(focuses))
        expect(btn('看初稿')).to_be_disabled()
        assert dialog.locator('[aria-pressed=true]').all_inner_texts() == ['20 分钟']

    def preview(items):
        click('看初稿', '手动分享给 AI')
        expect(dialog.locator('[aria-checked=true]')).to_have_count(0)
        click('预览训练包', '查看原文')
        expect(dialog.get_by_text('仅技术卡和初稿')).to_be_visible()
        text = dialog.get_by_label('训练包全文', exact=True).input_value()
        pack, template = [json.loads(s) for s in text.split('\n\n') if s.startswith('{')]
        assert 'memory' not in pack and '模拟私密' not in text
        assert [(t['focus'], t['situation']) for t in pack['task']] == items
        assert [e['focus'] for e in template['exercises']] == [f for f, _ in items]
        click('修改分享内容', '返回初稿')

    def close(card):
        click('关闭训练计划')
        expect(dialog).to_have_count(0)
        expect(page.get_by_text(card, exact=True).first).to_be_visible()
        expect(btn('练这一项')).to_be_in_viewport(ratio=0.98)

    try:
        page.goto(url)
        click('我的', '训练档案', '编辑资料', '左手')
        page.get_by_label('当前目标', exact=True).fill('模拟私密目标')
        click('保存资料')
        expect(page.get_by_text('左手持拍').first).to_be_visible()
        click('教练', '技术', '正手', '正手上旋')
        frame = page.frame_locator('iframe')
        step = frame.get_by_role('button', name='随挥', exact=True)
        step.click()
        frame.locator('#quick-view').click()
        click('练这一项')
        conditions('正手上旋')
        snap('390-conditions')
        click('对拉', '看初稿', '手动分享给 AI')
        # Even after explicit local recall is enabled, nothing is selected to take out.
        click('开启本机记忆')
        expect(dialog.get_by_role('checkbox')).to_have_count(6)
        expect(dialog.locator('[aria-checked=true]')).to_have_count(0)
        dialog.get_by_role('checkbox', name='训练档案').click()
        click('预览训练包')
        expect(btn('查看原文').get_by_text('1 条', exact=True)).to_be_visible()
        click('修改分享内容', '返回初稿')
        close('正手上旋')
        expect(step).to_have_attribute('aria-pressed', 'true')
        expect(frame.locator('#quick-view')).to_have_text('换侧面')
        expect(btn('恢复右手示范')).to_be_visible()
        btn('返回技术列表').scroll_into_view_if_needed()
        snap('390-resume')
        play = frame.locator('#play')
        play.click()
        expect(play).to_have_attribute('aria-label', '暂停')
        click('练这一项')
        expect(dialog).to_be_visible()
        expect(play).to_have_attribute('aria-label', '播放')
        stop = play.evaluate('() => viewer3d.S.t')
        close('正手上旋')
        assert play.evaluate('(_, t) => !viewer3d.S.playing && viewer3d.S.t === t', stop)
        click('返回技术列表')
        practice('开拍太晚', '390-preparation')
        conditions('正手准备')
        click('定点喂球')
        preview([('正手准备', '定点喂球')])
        close('开拍太晚')
        click('看动作示范', '播放动作')
        film = page.locator('video[aria-label="动作示范"]')
        page.wait_for_function('() => document.querySelector("video")?.currentTime > 0')
        expect(film).to_have_js_property('paused', False)
        click('练这一项')
        expect(dialog).to_be_visible()
        assert film.evaluate('v => v.paused && !v.ended && v.currentTime > 0')
        stop = film.evaluate('v => v.currentTime')
        close('开拍太晚')
        assert film.evaluate('(v, t) => v.paused && v.currentTime === t', stop)
        click('返回技术列表')

        page.set_viewport_size({'width': 320, 'height': 680})
        page.emulate_media(color_scheme='dark')
        practice('击球点偏后', '320-contact')
        empty()
        expect(dialog.get_by_role('button', name='正手深度')).to_have_attribute('aria-pressed', 'false')
        snap('320-blank')
        close('击球点偏后')
        click('返回技术列表', '全部技术', '发球')
        practice('一发和二发', '320-serve')
        empty()
        click('一发入区', '二发入区', '完成选择')
        conditions('一发入区', '二发入区')
        click('自练')
        expect(btn('看初稿')).to_be_disabled()
        snap('320-conditions')
        click('比赛')
        preview([('一发入区', '自练'), ('二发入区', '比赛')])
        close('一发和二发')
        click('返回技术列表', '全部技术', '反手')
        practice('双手反拍', '320-backhand')
        empty()
        close('双手反拍')
        assert not errors, errors
        print('OK: explicit and ambiguous guides and issues; per-item conditions, no inherited sharing, original lesson restored.')
    except Exception:
        if out:
            page.screenshot(path=out / 'error.png', animations='disabled')
        print(errors, page.locator('body').inner_text()[-900:])
        raise
    finally:
        browser.close()
