"""Check compact logging, unchanged edits and a local-only drill replacement.

python3 -B tools/plan-log-smoke.py [http://127.0.0.1:3294/] [screenshot-directory]
Only synthetic guest notebooks and the pinned public photo from pose-smoke.py.
"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3294/'
app = urlsplit(url)
if (app.scheme != 'http' or app.hostname not in ('127.0.0.1', 'localhost')
        or app.username or app.password or app.query or app.fragment):
    raise SystemExit('Only a loopback Web export is accepted')
image = Path('.review/pose-check/pose.jpg')
if hashlib.sha256(image.read_bytes()).hexdigest() != 'c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b':
    raise SystemExit('Use only the public photo in tools/pose-smoke.py')
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
errors = []
focuses = ['正手上旋', '二发入区', '双反准备', '正手准备', '反手切削', '侧旋发球', '网前截击', '回位']


def local_only(route):
    req, dest = route.request, urlsplit(route.request.url)
    if req.method in ('GET', 'HEAD') and (dest.scheme, dest.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    errors.append('Unexpected request: ' + req.method + ' ' + dest.netloc)
    route.abort()


def clock(tab, day):
    tab.clock.set_fixed_time(f'2026-12-{day}T07:00:00Z')


def btn(label):
    return page.get_by_role('button', name=label, exact=True)


def click(*labels):
    for label in labels:
        btn(label).click()


def see(text):
    expect(page.get_by_text(text).first).to_be_visible(timeout=15000)


def fill(label, text):
    page.get_by_label(label, exact=True).fill(text)


def snapshot(store='replicas'):
    return page.evaluate('''async table => {
      const read = r => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error) })
      const db = await read(indexedDB.open(table === 'exchange' ? 'afterswing-exchange-v1' : 'afterswing-expo'))
      try {
        const tx = db.transaction(table).objectStore(table)
        if (table === 'exchange') return JSON.parse((await read(tx.get('local'))) ?? 'null')
        if (table === 'reviews') return await read(tx.count())
        return (await read(tx.getAll())).filter(r => r.owner === 'local' && r.kind === 'training' && r.data)
      } finally { db.close() }
    }''', store)


def capture(name):
    if screens:
        page.screenshot(path=screens / (name + '.png'), animations='disabled')


def check_form(n, filled):
    action = btn('保存到球记' if filled else '记正手上旋')
    expect(action).to_be_enabled()
    expect(action).to_be_in_viewport(ratio=1)
    assert action.get_attribute('aria-pressed') is None
    dialog = page.get_by_role('dialog')
    expect(dialog).not_to_contain_text('已填')
    assert action.bounding_box()['width'] >= page.viewport_size['width'] - 48
    assert dialog.evaluate('''d => [...d.querySelectorAll('[role=button], input')].every(b => {
      const r=b.getBoundingClientRect()
      return r.width >= 44 && r.height >= 44 && r.left >= -1 && r.right <= innerWidth + 1
    })''')
    if not filled:
        expect(btn('保存到球记')).to_have_count(0)
        fields = dialog.get_by_role('textbox')
        expect(fields).to_have_count(2 * n)
        assert fields.evaluate_all('''fields => fields.every((el,i) => {
          const r=el.getBoundingClientRect(), column=fields[i%2].getBoundingClientRect()
          return !el.value && el.placeholder==='—' && r.left===column.left && r.width===column.width
        })''')
    if filled:
        # One menu per uncounted item plus close, feeling, coach, video and save.
        assert dialog.get_by_role('button').count() <= n + 5
        expect(btn('加一拍')).to_be_in_viewport(ratio=1)
        assert '组 ×' not in dialog.inner_text()
        last = btn(focuses[n - 1] + ' · 修改')
        last.scroll_into_view_if_needed()
        expect(last).to_be_in_viewport(ratio=1)
        rect = last.bounding_box()
        assert rect['y'] + rect['height'] <= action.bounding_box()['y']
    capture(f'{n}-' + ('filled' if filled else 'form'))


def open_draft(n, demo=False):
    ctx = browser.new_context(viewport={'width': 320, 'height': 680} if n == 8 else {'width': 390, 'height': 844},
                              color_scheme='dark' if n == 8 else 'light', timezone_id='Asia/Shanghai', locale='zh-CN',
                              has_touch=True, is_mobile=True, service_workers='block', reduced_motion='reduce')
    ctx.route('**/*', local_only)
    ctx.route_web_socket('**/*', lambda s: (errors.append('Unexpected socket'), s.close()))
    ctx.on('page', lambda p: p.on('pageerror', lambda error: errors.append(str(error))))
    global page
    page = ctx.new_page()
    page.set_default_timeout(7500)
    clock(page, 27 if demo else 23)
    page.goto(url + '?coach=1')
    click('安排训练')
    if demo:
        click('训练重点', '清空', '接一发', '二发入区', '正手上旋', '完成选择')
    elif n > 1:
        click('训练重点', *focuses[1:n], '完成选择')
    else:
        click('手动分享给 AI', '开启本机记忆', '返回初稿')


def start(n, demo=False):
    open_draft(n, demo)
    if n == 8:
        last = btn('第 8 项 · 回位')
        last.click()
        expect(last).to_be_in_viewport(ratio=1)
        expect(btn('训练重点')).to_contain_text('回位')
        click('调整练量', '看初稿')
        expect(last).to_have_attribute('aria-pressed', 'true')
        expect(last).to_be_in_viewport(ratio=1)
        capture('8-last')
    click('开始练习')
    dialog = page.get_by_role('dialog')
    expect(dialog).to_have_accessible_name('这次练习')
    expect(btn('保存计划')).to_have_text('保存计划')
    expect(btn('记这次练习')).to_have_count(0)
    if n == 3 and not demo:
        # One disclosure per exercise: the instructions and the icon are the same target.
        row = btn('看示范 · 正手上旋')
        expect(row).to_have_attribute('aria-expanded', 'false')
        expect(row).to_contain_text('1 组 × 10 球')
        expect(dialog.get_by_text('看示范', exact=True)).to_have_count(0)
        rect = row.bounding_box()
        assert rect['height'] >= 44 and rect['width'] >= page.viewport_size['width'] - 48
        row.click(position={'x': 10, 'y': rect['height'] - 12})
        expect(dialog).to_have_count(1)
        expect(dialog.locator('video')).to_have_count(1)
        close = btn('收起示范 · 正手上旋')
        expect(close).to_have_attribute('aria-expanded', 'true')
        close.press('Enter')
        expect(row).to_be_focused()
        expect(dialog.locator('video')).to_have_count(0)
        assert not snapshot() and not (snapshot('exchange') or {}).get('plans')
    if n == 1:
        expect(dialog).not_to_contain_text('1 项')
    if n == 8:
        click('看示范 · 回位')
        expect(dialog.locator('video')).to_be_in_viewport(ratio=.99)
        expect(btn('收起示范 · 回位')).to_be_in_viewport(ratio=.99)
        expect(btn('保存计划')).to_be_in_viewport(ratio=1)
        btn('收起示范 · 回位').press('Enter')
        expect(btn('看示范 · 回位')).to_be_focused()
    click('保存计划')
    expect(btn('记录训练')).to_be_enabled()
    expect(dialog.get_by_role('textbox')).to_have_count(0)
    if n == 1:
        expect(dialog).not_to_contain_text('1 项')
    if n <= 3:
        assert dialog.inner_text().count('正手上旋') == 1
    if n == 8:
        expect(btn('、'.join(focuses))).to_contain_text('正手上旋、二发入区等')
        click('练法与建议量')
        expect(dialog.get_by_text('回位 · 自练', exact=True)).to_be_visible()
        click('练法与建议量')
    plan, = snapshot('exchange')['plans']
    assert not plan.get('runs') and not snapshot()
    click('记录训练')
    if demo:
        expect(btn('记接一发')).to_be_enabled()
        expect(page.get_by_role('dialog').get_by_role('textbox')).to_have_count(6)
    else:
        check_form(n, False)
    assert not snapshot()


def choose(name, status):
    click(name + ' · 修改', name + ' · ' + status, name + ' · 收起')


def tap_twice(button):
    box = button.bounding_box()
    point = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    page.touchscreen.tap(*point)
    page.wait_for_timeout(105)
    page.touchscreen.tap(*point)


def preview_targets(width, height):
    open_draft(3)
    page.set_viewport_size({'width': width, 'height': height})
    page.emulate_media(color_scheme='dark' if width == 320 else 'light')
    page.evaluate('''() => {
      window.copies = []
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => window.copies.push(t) } })
    }''')
    expect(btn('调整练量')).to_contain_text('共')
    before = snapshot('exchange')
    tap_twice(btn('开始练习'))
    expect(btn('保存计划')).to_be_enabled()
    expect(btn('记这次练习')).to_have_count(0)
    expect(page.get_by_role('dialog')).not_to_contain_text('记录练习时会一并保存计划')
    assert snapshot('exchange') == before and not snapshot()
    click('返回初稿', '手动分享给 AI')
    expect(btn('粘回草稿')).to_have_count(0)
    tap_twice(btn('预览训练包'))
    expect(btn('复制训练包')).to_be_enabled()
    expect(btn('修改分享内容')).to_have_text('修改')
    dialog = page.get_by_role('dialog')
    expect(dialog.get_by_text('20 分钟', exact=True)).to_be_visible()
    expect(dialog).not_to_contain_text('训练包预览')
    expect(dialog).not_to_contain_text('3 项 ·')
    expect(btn('查看原文')).to_contain_text('仅技术卡和初稿')
    expect(btn('查看原文')).to_be_in_viewport(ratio=1)
    expect(dialog).not_to_contain_text('7 天内粘回')
    expect(dialog).not_to_contain_text('保留副本')
    assert not page.evaluate('window.copies') and snapshot('exchange') == before
    click('查看原文')
    text = page.get_by_label('训练包全文', exact=True)
    expect(text).to_be_in_viewport(ratio=.99)
    expect(text).not_to_be_focused()
    expect(btn('复制训练包')).to_be_in_viewport(ratio=1)
    assert not page.evaluate('window.copies') and snapshot('exchange') == before
    content = text.input_value()
    btn('复制训练包').press('Enter')
    see('训练包已复制')
    see('7 天内粘回 JSON')
    assert page.evaluate('window.copies') == [content] and snapshot('exchange')['pending']
    tap_twice(btn('放弃本次回填'))
    assert snapshot('exchange')['pending']
    expect(btn('放弃本次回填')).to_be_visible()
    page.context.close()


def entry_targets(width, height):
    start(1)
    page.set_viewport_size({'width': width, 'height': height})
    page.emulate_media(color_scheme='dark' if width == 320 else 'light')
    dialog = page.get_by_role('dialog')
    edit = btn('正手上旋 · 修改')
    name = dialog.get_by_text('正手上旋', exact=True)
    # The label and trailing ellipsis open one editor; tapping either count must not.
    for label in ('正手上旋 组数', '正手上旋 每组球数'):
        field = page.get_by_label(label, exact=True)
        field.tap()
        expect(field).to_be_focused()
        expect(btn('正手上旋 · 按计划')).to_have_count(0)
    box = field.bounding_box()
    page.touchscreen.tap(box['x'] + box['width'] + 24, box['y'] + box['height'] / 2)
    expect(btn('正手上旋 · 按计划')).to_be_visible()
    click('取消')
    name.tap()
    expect(dialog).to_have_count(1)
    click('正手上旋 · 练过没数')
    # The second tap hits the new page at the same coordinates, not the original button.
    tap_twice(btn('正手上旋 · 收起'))
    expect(btn('保存到球记')).to_be_enabled()
    assert not snapshot() and not snapshot('exchange')['plans'][0].get('runs')
    expect(edit).to_have_count(1)
    expect(edit).to_have_accessible_description('练过，没数')
    box = edit.bounding_box()
    assert box['width'] >= width * .85 and box['height'] >= 44
    assert not edit.locator('[role=button],input').count()
    capture(f'{width}-after-double-tap')
    for x in (10, box['width'] - 10):
        edit.tap(position={'x': x, 'y': 22})
        expect(btn('正手上旋 · 练过没数')).to_have_attribute('aria-pressed', 'true')
        click('取消')
    edit.press('Enter')
    click('取消', '写下感受')
    box = btn('完成').bounding_box()
    page.mouse.dblclick(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2, delay=35)
    expect(btn('保存到球记')).to_be_enabled()
    assert not snapshot()
    btn('保存到球记').press('Enter')
    see('已记入球记')
    assert len(snapshot()) == 1
    # A separate unsaved journal must survive another log from this plan.
    click('关闭训练计划')
    page.goto(url)
    click('随手记')
    draft = '还没写好的随手记。'
    fill('今天打得怎么样？', draft)
    click('首页', '查看计划与反馈', '再练一次')
    expect(btn('加一拍')).to_have_count(0)
    choose('正手上旋', '练过没数')
    click('保存到球记')
    see('已记入球记')
    assert len(snapshot()) == 2
    click('关闭训练计划', '继续记录')
    expect(page.get_by_label('今天打得怎么样？', exact=True)).to_have_value(draft)
    page.context.close()


def many(n):
    start(n)
    if n == 8:
        for label, value in [('回位 组数', '100'), ('回位 每组次数', '9999')]:
            fill(label, value)
            assert page.get_by_label(label, exact=True).evaluate('e => e.scrollWidth <= e.clientWidth')
            fill(label, '1')
        fill('回位 组数', '2')
        fill('回位 每组次数', '10')
        page.set_viewport_size({'width': 320, 'height': 375})
        expect(page.get_by_label('回位 每组次数', exact=True)).to_be_in_viewport(ratio=1)
        expect(btn('记正手上旋')).to_be_in_viewport(ratio=1)
        page.set_viewport_size({'width': 320, 'height': 680})
        fill('侧旋发球 组数', '2')
        fill('侧旋发球 每组球数', '10')
        click('侧旋发球 · 记进界', '分开记')
        for label, count in [('一发统计球数', 10), ('一发进界数', 0), ('二发统计球数', 11), ('二发进界数', 7)]:
            fill(label, str(count))
        expect(btn('完成')).to_be_disabled()
        fill('二发统计球数', '10')
        see('一发进界 0/10（0%）')
        click('完成')
        for f in focuses:
            choose(f, '跳过')
        see('都没练就不用记球记')
        expect(btn('保存到球记')).to_be_disabled()
        assert not snapshot()
    for f in focuses[:n]:
        choose(f, '练过没数')
    check_form(n, True)
    click('正手上旋 · 修改')
    expect(btn('正手上旋 · 练过没数')).to_have_attribute('aria-pressed', 'true')
    expect(btn('正手上旋 · 跳过')).to_have_attribute('aria-pressed', 'false')
    click('正手上旋 · 收起')
    if n == 3:
        choose('双反准备', '跳过')
        click('二发入区 · 修改', '改填数量', '按总数')
        fill('实际总球数', '30')
        click('二发入区 · 记进界')
        fill('统计球数', '10')
        fill('进界数', '11')
        expect(btn('二发入区 · 收起')).to_be_disabled()
        expect(page.get_by_text('进界数不能超过统计球数').first).to_be_in_viewport(ratio=1)
        fill('进界数', '7')
        see('7/10（70%）')
        capture('3-serve')
        click('二发入区 · 收起', '关闭训练计划', '继续填写')
        see('实发 30 球')
        see('统计 10 球，进 7')
        expect(btn('保存到球记')).to_be_enabled()
    click('保存到球记')
    see('已记入球记')
    row, = snapshot()
    if n == 3:
        assert sum(b['balls'] for b in row['data']['blocks']) == 30
        items = snapshot('exchange')['plans'][0]['runs'][0]['items']
        assert items[1]['serves'] == [{'type': '二发', 'counted': 10, 'hits': 7}]
    else:
        assert not row['data']['blocks'] and len(row['data']['practiced']) == 8
        assert all('amount' not in p for p in row['data']['practiced'])
        assert all(set(item) == {'focus', 'status'} for item in snapshot('exchange')['plans'][0]['runs'][0]['items'])
    page.context.close()


def quick_entry():
    start(3, demo=True)
    fill('接一发 组数', '2')
    expect(btn('保存到球记')).to_have_count(0)
    expect(btn('记接一发')).to_be_enabled()
    fill('接一发 每组球数', '6')
    fill('二发入区 组数', '3')
    fill('二发入区 每组球数', '10')
    click('二发入区 · 记进界')
    fill('进界数', '7')
    fill('统计球数', '31')
    expect(btn('完成')).to_be_disabled()
    see('统计球数不能超过实际发球数')
    fill('统计球数', '10')
    see('7/10（70%）')
    click('完成', '教练反馈')
    mine = '一想发力，就慢了半拍。'
    coach = '教练说，借力往前挡。'
    ai = 'AI 提醒我留意准备。'
    fill('这项感受', coach)
    click('完成', '写下感受')
    # A second coach quote must not silently replace the first or turn into a personal opinion.
    fill('这项感受', '教练说，另一句。')
    expect(btn('完成')).to_be_disabled()
    click('取消', '写下感受')
    expect(page.get_by_label('这项感受', exact=True)).to_have_value('')
    fill('这项感受', mine)
    click('完成', '教练反馈')
    expect(page.get_by_label('这项感受', exact=True)).to_have_value(coach)
    expect(btn('个人感受')).to_be_disabled()
    click('完成', '接一发 · 修改', '接一发 · AI 假设')
    fill('这项感受', ai)
    click('接一发 · 收起')
    expect(btn('记正手上旋')).to_be_enabled()
    expect(btn('保存到球记')).to_have_count(0)
    see('实发 30 球')
    see('统计 10 球，进 7')
    see(mine)
    for width, height, mode in [(390, 844, 'light'), (320, 680, 'dark')]:
        page.set_viewport_size({'width': width, 'height': height})
        page.emulate_media(color_scheme=mode)
        expect(btn('记正手上旋')).to_be_in_viewport(ratio=1)
        expect(btn('加一拍')).to_be_in_viewport(ratio=1)
        capture(f'{width}-{mode}-log')
        before = btn('加一拍').bounding_box()
        click('加一拍')
        expect(btn('取消加一拍')).to_be_enabled()
        assert btn('取消加一拍').bounding_box() == before
        expect(btn('保存并加一拍')).to_have_count(0)
        expect(btn('记正手上旋')).to_be_enabled()
        assert not snapshot()
        capture(f'{width}-{mode}-add-shot')
        click('取消加一拍')
    click('记正手上旋', '正手上旋 · 教练反馈')
    fill('这项感受', '这项没练，不保留。')
    click('正手上旋 · 跳过', '正手上旋 · 收起')
    expect(btn('保存到球记')).to_be_enabled()
    expect(page.get_by_role('dialog')).not_to_contain_text('已填')
    assert not snapshot()
    before = btn('加一拍').bounding_box()
    click('加一拍')
    expect(btn('保存并加一拍')).to_be_enabled()
    assert btn('取消加一拍').bounding_box() == before and not snapshot()
    click('保存并加一拍')
    expect(page.locator('input[aria-label="本地视频"]')).to_have_count(1)
    row, = snapshot()
    assert sum(b['balls'] for b in row['data']['blocks']) == 42
    assert all(v not in str(row) for v in (mine, coach, ai))
    item, serve, skipped = snapshot('exchange')['plans'][0]['runs'][0]['items']
    assert (item['sets'], item['reps'], item['note'], item['noteType'], item['coachNote'], item['aiNote']) == (
        2, 6, mine, '个人感受', coach, ai)
    assert serve['actual'] == 30 and serve['serves'] == [{'type': '二发', 'counted': 10, 'hits': 7}]
    assert skipped == {'focus': '正手上旋', 'status': '跳过'}
    page.context.close()


def add_local_shot():
    with TemporaryDirectory() as tmp:
        film = Path(tmp) / 'synthetic.mp4'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-loop', '1', '-i', str(image), '-vf', 'scale=640:428,setsar=1',
                        '-r', '30', '-t', '2.3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '1', str(film)], check=True)
        page.locator('input[aria-label="本地视频"]').set_input_files(film)
        click('慢放速度和逐帧', '标记动作阶段')
        for t, label in [(0.101, '标记起点'), (0.401, '标记来球落地'), (0.868, '标记完成准备'), (1.201, '标记终点')]:
            page.locator('video').first.evaluate('''async (v,t) => {
              await new Promise(ok => {v.addEventListener('seeked', ok, {once:true}); v.currentTime=t})
            }''', t)
            click(label)
        click('开始本机分析')
        expect(page.get_by_role('group', name='原始关键帧 · 6 张')).to_be_visible(timeout=15000)
        click('回到球记', '这拍是底线正手', '对拉', '后方')
        page.get_by_role('checkbox', name='保留这拍正手').click()
        click('技术与感受', '标为正手上旋', '保存', '完成')
        assert snapshot('reviews') == 1


def public_draft():
    dialog = page.get_by_role('dialog')
    for choice in ('同项训练', '个人感受', '教练反馈', 'AI 假设', '画面摘要（文字）'):
        expect(dialog.get_by_role('checkbox', name=choice, exact=True)).not_to_be_checked()
    click('预览训练包', '查看原文')
    see('仅技术卡和初稿')
    expect(dialog.locator('img[src^="data:image/jpeg"]')).to_have_count(0)
    text = page.get_by_label('训练包全文', exact=True).input_value()
    assert '2026-12-' not in text.partition('\n')[2]  # The pack heading has today's date.
    task, draft = [json.loads(s) for s in text.split('\n\n') if s.startswith('{')]
    assert set(task) == {'minutes', 'task'} and task['minutes'] == 20
    assert [(t['focus'], t['situation']) for t in task['task']] == [('正手上旋', '对拉')]
    exercise, = draft['exercises']
    return text, exercise


def volume(sets, reps):
    display = ''.join(btn('调整练量').inner_text().split())
    assert display == f'建议练量{sets}组{reps}球/组20分钟', display


def private_retry():
    open_draft(1)
    custom = '斜线起步，最后打直线。'
    note = '斜线开局让我更从容。'
    click('开始练习', '编辑计划')
    instruction = page.get_by_label('怎么练', exact=True)
    public = instruction.input_value()
    click('对墙')
    assert '墙' in instruction.input_value()
    click('发球机')
    assert '发球机' in instruction.input_value() and '墙' not in instruction.input_value()
    click('对拉')
    expect(instruction).to_have_value(public)
    fill('怎么练', custom)
    click('比赛', '对拉')
    expect(instruction).to_have_value(custom)
    fill('组数', '3')
    fill('每组球数', '13')
    expect(btn('预览修改后的计划')).to_have_text('预览')
    click('预览修改后的计划', '保存计划', '记录训练')
    check_form(1, False)
    assert not snapshot()
    # The suggested 3×13, the actual 1×7 and the public 2×10 must stay separate.
    fill('正手上旋 组数', '1')
    fill('正手上旋 每组球数', '7')
    click('正手上旋 · 修改', '对拉', '正手上旋 · 补充感受', '正手上旋 · 有帮助')
    fill('这项感受', note)
    click('正手上旋 · 收起', '保存到球记')
    see('已记入球记')
    row, = snapshot()
    state = snapshot('exchange')
    plan, = state['plans']
    assert [b['balls'] for b in row['data']['blocks']] == [7]
    assert plan['runs'][0]['items'][0]['actual'] == 7
    assert plan['items'] == [{'focus': '正手上旋', 'situation': '对拉', 'instruction': custom, 'sets': 3, 'reps': 13}]
    click('关闭训练计划')
    clock(page, 24)
    page.goto(url + '?coach=1')
    click('安排训练')
    dialog = page.get_by_role('dialog')
    expect(dialog).to_contain_text(custom)
    expect(btn('看依据')).to_contain_text(note.rstrip('。'))
    volume(3, 13)
    capture('1-retry-private')
    click('看依据')
    expect(dialog.get_by_text('1 组 × 7 球', exact=True)).to_be_visible()
    expect(dialog.get_by_text('有帮助', exact=True)).to_be_visible()
    assert dialog.inner_text().count(custom) == dialog.inner_text().count(note) == 1
    for redundant in ('实打 7 球', '本人评价：', '仅在本机查看'):
        expect(dialog).not_to_contain_text(redundant)
    click('看依据')
    click('调整练量')
    expect(page.get_by_label('组数', exact=True)).to_have_value('3')
    expect(page.get_by_label('每组球数', exact=True)).to_have_value('13')
    click('比赛', '看初稿')
    expect(dialog).not_to_contain_text(custom)
    volume(2, 10)
    click('调整练量', '对拉', '看初稿')
    expect(dialog).to_contain_text(custom)
    volume(3, 13)
    click('手动分享给 AI')
    expect(dialog).to_contain_text('2 组 × 10 球')
    text, exercise = public_draft()
    assert exercise == {'focus': '正手上旋', 'instruction': public, 'sets': 2, 'reps': 10}
    assert not any(v in text or v in dialog.inner_text() for v in (custom, '更从容', '3 组 × 13 球', '"memory"'))
    capture('1-retry-public')
    click('修改分享内容', '返回初稿')
    expect(dialog).to_contain_text(custom)
    volume(3, 13)
    # Editing just the sets doesn't grant permission to share the old per-set count.
    click('调整练量')
    fill('组数', '1')
    click('看初稿')
    volume(1, 13)
    click('手动分享给 AI')
    _, exercise = public_draft()
    assert exercise == {'focus': '正手上旋', 'instruction': public, 'sets': 1, 'reps': 10}
    click('修改分享内容', '返回初稿', '调整练量')
    fill('组数', '3')
    click('看初稿')
    volume(3, 13)
    assert snapshot('exchange') == state and snapshot() == [row]
    click('开始练习')
    expect(dialog).to_contain_text(custom)
    see('3 组 × 13 球')
    click('保存计划', '记录训练')
    check_form(1, False)
    new, previous = snapshot('exchange')['plans']
    assert new['items'] == plan['items'] and not new.get('runs') and previous == plan
    assert snapshot() == [row]
    page.context.close()


def alternate():
    rows, state = snapshot(), snapshot('exchange')
    assert len(rows) == 2 and 'pending' not in state
    original = state['plans'][0]['items'][0]['instruction']
    dialog = page.get_by_role('dialog')
    images = dialog.locator('img[src^="data:image/jpeg"]')
    expect(btn('查看原拍')).to_have_count(0)
    click('看依据')
    for detail in ('本人评价：没帮助', '本人评价：有帮助', '姿态摘要', '个人感受', '对拉：一想转肩就更赶。'):
        expect(dialog).to_contain_text(detail)
    expect(images).to_have_count(0)
    btn('看依据').evaluate("e => e.scrollIntoView({block: 'start'})")
    capture('1-local-evidence')
    click('查看原拍')
    expect(images).to_have_count(6)
    frame = btn('查看完成准备 0.87 秒')
    frame.click()
    zoom = page.get_by_alt_text('完成准备', exact=True)
    zoom.evaluate('img => img.decode()')
    expect(zoom).to_be_in_viewport(ratio=1)
    expect(btn('收起大图')).to_be_in_viewport(ratio=1)
    assert zoom.bounding_box()['width'] > 2 * frame.bounding_box()['width']
    capture('1-local-frames')
    click('收起大图')
    expect(zoom).to_have_count(0)
    frame.click()
    expect(zoom).to_be_in_viewport(ratio=1)
    frame.click()
    expect(zoom).to_have_count(0)
    click('查看原拍', '看依据')
    # The home practice reminder beneath the sheet can have the same action.
    dialog.get_by_role('button', name='换个练法', exact=True).click()
    expect(btn('开始练习')).to_be_enabled()
    expect(btn('训练重点')).to_contain_text('对拉')
    expect(page.get_by_label('调整练量', exact=True)).to_contain_text('20')
    expect(dialog).not_to_contain_text(original)
    expect(dialog).to_contain_text('一想转肩就更赶')
    card = dialog.inner_text()
    capture('1-alternate')
    click('看依据')
    expect(dialog).to_contain_text('本人评价：没帮助')
    expect(images).to_have_count(0)
    click('看依据', '手动分享给 AI')
    text, exercise = public_draft()
    preview = page.get_by_label('训练包全文', exact=True)
    assert all(v not in text for v in ('更赶', '模拟训练', '本人评价', '姿态摘要', 'data:image', '"memory"', 'alternate', original))
    assert exercise['focus'] == '正手上旋' and exercise['instruction'] in card
    capture('1-alternate-preview')
    preview.evaluate('e => e.scrollTop = e.scrollHeight')
    capture('1-alternate-exercise')
    click('修改分享内容', '返回初稿', '关闭训练计划')
    expect(dialog).to_have_count(0)
    assert snapshot('exchange') == state and snapshot() == rows


def lifecycle():
    start(1)
    text = '模拟训练：正手上旋对拉。'
    click('记正手上旋', '正手上旋 · 按计划', '正手上旋 · 补充感受', '对拉', '正手上旋 · 没帮助')
    for who, words in [('教练反馈', '老师点评，正手更稳了。'), ('AI 假设', 'AI 认为正手有帮助。')]:
        fill('这项感受', words)
        expect(btn(who)).to_have_attribute('aria-pressed', 'true')
    fill('这项感受', '一想转肩就更赶。')
    expect(btn('个人感受')).to_have_attribute('aria-pressed', 'true')
    click('正手上旋 · 收起', '修改感受', '补充笔记（选填）')
    fill('球记正文', text)
    click('完成', '保存到球记')
    see('已记入球记')
    row, = snapshot()
    state = snapshot('exchange')
    plan, = state['plans']
    assert plan['runs'][0]['items'][0]['feedback'] == '没帮助'
    assert 'rawText' not in row['data'] and '没帮助' not in str(row) and '更赶' not in str(row)
    assert sum(b['balls'] for b in row['data']['blocks']) == 20
    click('关闭训练计划')
    page.goto(url)
    for path in ('ordinary', 'ordinary-again', 'plan', 'visual'):
        if path == 'plan':
            click('查看计划与反馈', '修改记录', '保存修改')
            see('原球记不变')
            click('关闭训练计划')
        else:
            page.get_by_text(text, exact=True).first.click()
            if path == 'visual':
                add_local_shot()
            else:
                click('保存', '完成')
        assert snapshot() == [row], path  # Includes the pending sync change.
        assert snapshot('exchange') == state, path
        click('查看计划与反馈')
        see('再练一次')
        expect(btn('清理失效关联')).to_have_count(0)
        click('关闭训练计划')
    # A second run on the same day is not a second positive day.
    for attempt, day in enumerate((25, 25, 26)):
        clock(page, day)
        page.goto(url)
        click('查看计划与反馈', '再练一次', '记正手上旋', '正手上旋 · 按计划',
              '正手上旋 · 补充感受', '对拉', '正手上旋 · 有帮助', '正手上旋 · 收起', '保存到球记')
        see('已记入球记')
        click('重新安排')
        expect(btn('手动分享给 AI')).to_be_visible()
        expect(btn('开始练习')).to_have_count(int(day == 26))
        if day == 26:
            original = plan['items'][0]
            dialog = page.get_by_role('dialog')
            expect(dialog).to_contain_text('先不看动作提示')
            expect(dialog).not_to_contain_text(original['instruction'].split('。')[0])
            expect(btn('查看示范')).to_have_count(0)
            expect(btn('看依据')).to_contain_text('有帮助')
            expect(btn('看依据')).not_to_contain_text('更赶')
            volume(1, original['reps'])
        else:
            expect(btn('看依据')).to_contain_text('更赶')
        capture(('1-held', '1-held-again', '1-restored')[attempt])
        if not attempt:
            alternate()
        else:
            if day == 26:
                # A new recommendation alone is not proof that the old veto was lifted.
                # Re-adopt the exact formerly rejected instruction through the normal save guard.
                rows = snapshot()
                click('开始练习', '编辑计划')
                expect(page.get_by_label('怎么练', exact=True)).to_have_value(
                    '保持上次的来球和目标，按习惯练「正手上旋」，先不看动作提示。')
                fill('怎么练', original['instruction'])
                fill('组数', str(original['sets']))
                click('预览修改后的计划', '保存计划')
                expect(dialog.get_by_role('button', name='记录训练', exact=True)).to_be_enabled()
                recovered, prior = snapshot('exchange')['plans']
                assert recovered['items'] == [original] and not recovered.get('runs')
                assert [run['items'][0]['feedback'] for run in prior['runs']] == ['有帮助'] * 3 + ['没帮助']
                assert snapshot() == rows
            click('关闭训练计划')
    page.context.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    try:
        for width, height in ((320, 680), (390, 844)):
            preview_targets(width, height)
            entry_targets(width, height)
        many(8)
        many(3)
        quick_entry()
        private_retry()
        lifecycle()
        assert not errors, errors
        print('OK: compact log, 7/10 of 30, intact revisions, local frames, private 3×13 vs public 2×10, uncued recovery')
    finally:
        browser.close()
