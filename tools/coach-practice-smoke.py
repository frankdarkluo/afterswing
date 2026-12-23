"""Diary → practice → media → feedback, in disposable local guest notebooks."""
import shutil
import sys
from urllib.parse import parse_qsl, urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
app = urlsplit(url)
if app.scheme != 'http' or app.hostname not in ('127.0.0.1', 'localhost'):
    raise ValueError('Run against a local Expo export')
errors = []


def local_only(route):
    req = route.request
    target = urlsplit(req.url)
    if req.method == 'GET' and (target.scheme, target.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    errors.append(f'Unexpected {req.method} to {target.hostname}')
    route.abort()


def button(page, label):
    return page.get_by_role('button', name=label, exact=True)


def volley(page, link):
    video = page.get_by_label('动作示范', exact=True)
    expect(video).to_be_visible()
    page.wait_for_function("""() => {
      const v = document.querySelector('video')
      return v?.readyState >= 2 && !v.seeking && v.videoWidth > 0
    }""")
    assert video.evaluate("v => v.currentSrc.endsWith('/vo.backhand-light.mp4')")
    # SimpleHTTPRequestHandler need not support byte ranges. Verify actual playback, not an exact seek.
    start = video.evaluate('v => v.currentTime')
    button(page, '播放动作').click()
    page.wait_for_function("""start => {
      const v = document.querySelector('video')
      return !v.error && v.currentTime > start + .08 && v.getVideoPlaybackQuality().totalVideoFrames > 1
    }""", arg=start)
    button(page, '暂停动作').click()
    button(page, '切换左手示范').click()
    assert video.evaluate("v => getComputedStyle(v).transform.startsWith('matrix(-1')")
    # The link must still target the backhand's own chapter, even without WebGL in CI.
    href = urljoin(url, link.get_attribute('href'))
    assert href.startswith(urljoin(url, 'docs/design/v3/viewer3d/') + '?')
    query = dict(parse_qsl(urlsplit(href).query))
    assert query.pop('entry') == 'notebook'
    assert set(query) == {'from', 'stroke', 'phase', 'until', 'mirror', 'view', 'speed', 'parts'}
    assert (query['from'], query['stroke'], query['phase'], query['until'], query['mirror']) == (
        'vo-03', 'vo.backhand', 'step', 'follow', '1')


def tactics(page, link):
    expect(page.locator('video')).to_have_count(0)
    expect(link).to_have_count(0)
    for i, label in enumerate(('先守住斜线', '深球不勉强变线', '站稳再打直线'), 1):
        if i > 1:
            button(page, '下一张').click()
        image = page.get_by_alt_text(label, exact=True)
        expect(image).to_be_visible()
        assert image.get_attribute('src').endswith(f'/tc-change-line-{i}-light.svg')
        image.evaluate('img => img.decode()')
    expect(button(page, '下一张')).to_be_disabled()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    for topic, note, title, cue, why, check in [
        ('截击', '反手截击手腕乱翻。', '手腕乱翻，拍面不稳', '截击瞄中路', '来球和目标都一样', volley),
        ('战术', '相持中过早变直线。', '过早变直线', '等短球再变线', '被深球顶住时变直线', tactics),
    ]:
        with browser.new_context(viewport={'width': 375, 'height': 812}, locale='zh-CN', color_scheme='light',
                                 timezone_id='Asia/Shanghai', service_workers='block') as context:
            context.route('**/*', local_only)
            context.route_web_socket('**/*', lambda ws: (errors.append('Unexpected WebSocket'), ws.close()))
            page = context.new_page()
            page.on('pageerror', lambda exc: errors.append(str(exc)))
            page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
            page.clock.set_fixed_time('2026-12-20T04:00:00Z')
            page.goto(url)

            def click(*labels):
                for label in labels:
                    button(page, label).click()

            click('随手记')
            page.get_by_label('今天打得怎么样？', exact=True).fill(note)
            click('保存', '完成', '教练', '训练记忆设置')
            context_switch = page.get_by_role('switch', name='对话中参考记忆', checked=False)
            context_switch.click()
            click('去问教练')
            field = page.get_by_label('问教练或补充…', exact=True)
            field.fill(f'结合我的{topic}笔记，今天怎么练？')
            click('发送', '为什么这样练')
            expect(page.get_by_text(why)).to_be_visible()
            draft = '我想接着问这一组。'
            field.fill(draft)
            button(page, '看技术卡 · ' + title).press('Enter')
            expect(page.get_by_text(cue, exact=True)).to_be_visible()
            check(page, page.get_by_role('link', name='打开 3D 动作'))
            click('问教练')
            expect(field).to_have_value(draft)
            expect(page.get_by_text(why)).to_be_visible()
            # A spoken cue is a detail of the same trial, not a new note, turn or rating.
            field.fill('上场我只记一句，记啥？')
            click('发送')
            expect(page.get_by_text(cue + '。', exact=True)).to_be_visible()
            expect(field).to_have_value('')
            expect(button(page, '练后感受')).to_have_count(1)
            expect(button(page, '看技术卡 · ' + title)).to_be_visible()
            click('练后感受')
            expect(page.get_by_text(cue, exact=True)).to_be_visible()
            click('没帮助')
            expect(field).to_be_focused()
            expect(field).to_have_value('刚才这个练习，没帮助。')
            expect(button(page, '记入训练档案')).to_have_count(0)
            click('发送')
            expect(button(page, '记入训练档案')).to_be_visible()
            # An unsaved response guides this chat, not the next notebook session.
            field.fill('接下来该坚持还是换个练法？')
            click('发送', '为什么这样练')
            alternative, reason = ('每球短送后停一下', '拍面朝向') if topic == '截击' else ('只打大斜线', '三拍时间')
            expect(page.get_by_text(alternative)).to_be_visible()
            expect(page.get_by_text(reason)).to_be_visible()
            expect(button(page, '练后感受')).to_have_count(1)
            field.fill('换个练法')
            click('发送')
            expect(page.get_by_text('这两组都先放下')).to_be_visible()
            expect(button(page, '练后感受')).to_have_count(0)
            page.reload()
            click('教练')
            field.fill(f'结合我的{topic}笔记，今天怎么练？')
            click('发送')
            expect(button(page, '练后感受')).to_be_visible()
            expect(page.get_by_text(alternative)).to_have_count(0)
            assert not errors, errors
    browser.close()
    print('Diary practice: backhand replay, 3D link, tactical diagrams, draft and session feedback passed')
