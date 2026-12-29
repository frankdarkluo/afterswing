"""Exercise serve counts, mixed sessions and overlapping plan targets on a loopback export.

python3 -B tools/serve-rates-smoke.py [http://127.0.0.1:3200/] [screenshots]
All entries are synthetic and created through the UI. No model, clipboard or account.
"""
import json
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
app = urlsplit(url)
if (app.scheme != 'http' or app.hostname not in ('localhost', '127.0.0.1')
        or app.username or app.password or app.query or app.fragment):
    raise SystemExit('Only a loopback Web export is accepted')
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
errors = []
today = '2026-12-27T08:00:00Z'  # Sunday; yesterday is in the same local week.


def local_only(route):
    req = route.request
    dest = urlsplit(req.url)
    if req.method in ('GET', 'HEAD') and (dest.scheme, dest.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    errors.append('Unexpected request to ' + dest.netloc)
    route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))

    def notebook(narrow=False):
        ctx = browser.new_context(viewport={'width': 320, 'height': 680} if narrow else {'width': 390, 'height': 844},
            locale='zh-CN', timezone_id='Asia/Shanghai', service_workers='block', has_touch=True,
            is_mobile=True, color_scheme='dark' if narrow else 'light', reduced_motion='reduce')
        ctx.route('**/*', local_only)
        ctx.route_web_socket('**/*', lambda s: (errors.append('Unexpected WebSocket'), s.close()))
        page = ctx.new_page()
        page.set_default_timeout(6000)
        page.clock.set_fixed_time(today)
        page.on('pageerror', lambda e: errors.append(str(e)))
        return page

    def click(*names):
        for name in names:
            root = page.get_by_role('dialog') if name == '我的计划' else page
            root.get_by_role('button', name=name, exact=isinstance(name, str)).click()

    def fill(name, text):
        field = page.get_by_label(name, exact=True)
        field.fill(text)
        field.blur()

    def see(text):
        expect(page.get_by_text(text).first).to_be_visible()

    def snap(name):
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), name
        if screens:
            page.evaluate('document.fonts.ready')
            page.screenshot(path=screens / (name + '.png'), animations='disabled')

    def trainings():
        rows = page.evaluate('''async () => {
          const read = req => new Promise((ok, fail) => { req.onsuccess=()=>ok(req.result); req.onerror=()=>fail(req.error) })
          const db = await read(indexedDB.open('afterswing-expo'))
          try { return await read(db.transaction('replicas').objectStore('replicas').getAll()) }
          finally { db.close() }
        }''')
        assert not any(r['kind'] == 'coach' and r.get('data') for r in rows), 'private answer persisted'
        return [r['data'] for r in rows if r['kind'] == 'training' and r['owner'] == 'local' and r.get('data')]

    def ask(question, answer):
        before = page.get_by_text(answer).count()
        fill('问教练或补充…', question)
        click('发送')
        see(question)
        expect(page.get_by_text(answer)).to_have_count(before + 1)

    def evidence(name, enable=False):
        click('手动分享给 AI')
        if enable:
            click('开启本机记忆')
        box = page.get_by_role('checkbox', name='同项训练', exact=True)
        expect(box).not_to_be_checked()
        box.click()
        expect(box).to_be_checked()
        snap(name)
        click('预览训练包', '查看原文')
        text = page.get_by_label('训练包全文', exact=True).input_value()
        packet, _ = [json.loads(part) for part in text.split('\n\n') if part.startswith('{')]
        click('修改分享内容')
        expect(box).to_be_checked()
        click('返回初稿')
        return '\n'.join(e['text'] for e in packet.get('memory', {}).get('evidence', []))

    def start_plan():
        click('开始练习', '保存计划', '记录训练')

    def count(focus, amount, situation=None, sample=False):
        click(focus + ' · 修改', '按总数')
        fill('实际总球数', str(amount))
        if sample:
            click(focus + ' · 记进界')
            fill('统计球数', '10')
            fill('进界数', '7')
        if situation:
            click(situation)
        click(focus + ' · 收起')

    def quick(words, n):
        page.goto(url)
        click('随手记')
        fill('今天打得怎么样？', words)
        click(f'识别到 {n} 项练习', '填入练习', '保存')

    page = notebook()
    quick('今天正手上旋两组，每组打了10个球。二发练了30个，最后10个进了7个。', 2)
    see('已记 50 球')
    see('进界 7/10（70%）')
    snap('saved')
    click('完成', '教练')
    ask('本周二发进界率多少？', '开启对话记忆')
    click('安排训练', '手动分享给 AI', '开启本机记忆', '返回初稿', '关闭训练计划')
    page.goto(url + '?coach=1')
    ask('今天二发进界率多少？', '7/10（70%）')
    ask('本周二发进界率多少？', '7/10（70%）')
    snap('week')
    page.clock.set_fixed_time('2026-12-26T08:00:00Z')
    quick('今天二发练了5个，进了0个。', 1)
    see('进界 0/5（0%）')
    page.clock.set_fixed_time(today)
    page.goto(url + '?coach=1')
    ask('今天二发进界率多少？', '7/10（70%）')
    ask('那本周呢？', '7/15（46.7%）')
    ask('那昨天呢？', '0/5（0%）')
    assert len(trainings()) == 2
    snap('weighted')
    page.context.close()

    page = notebook(narrow=True)
    page.goto(url + '?coach=1')
    click('安排训练', '训练重点', '二发入区', '双反准备', '完成选择')
    start_plan()
    count('正手上旋', 55, '对拉')
    count('二发入区', 30, '比赛', sample=True)
    click('双反准备 · 修改', '双反准备 · 练过没数', '比赛', '双反准备 · 收起')
    snap('mixed')
    click('保存到球记')
    see('已记入球记')
    record, = trainings()
    assert sum(b['balls'] for b in record['blocks']) == 85
    assert [b.get('match') for b in record['blocks']] == [None, True, True] and record['practiced'][0]['match']
    click('返回初稿', '训练重点', '清空', '二发入区', '完成选择')
    for stage in ('original', 'unlinked'):
        if stage == 'unlinked':
            click('练习选项', '我的计划', '解除关联', '确认解除')
            see('记录训练')
            click('返回初稿', '调整练量', '自练', '看初稿')
        assert '7/10' not in evidence(stage + '-solo', enable=stage == 'original')
        click('调整练量', '比赛', '看初稿')
        match = evidence(stage + '-match')
        assert match.count('7/10') == 1 and '55 球' not in match and '比赛' in match
    click('关闭训练计划')
    ask('今天共练了几球？', '85 球')
    ask('今天比赛练了几球？', '30 球')
    ask('今天比赛二发进界率多少？', '7/10（70%）')
    ask('今天自练二发进界率多少？', '没有统计实发进界率')
    ask('今天对拉练了几球？', '55 球')
    ask('本周比赛反手练了几球？', '练过，未记球数')
    snap('by-situation')
    click('首页', '日历', '按周看练习明细')
    see('混合练习 · 已记 85 球')
    see('对拉 55 球 · 比赛 30 球')
    see('7/10（70%）')
    see('练过，没数')
    snap('calendar')
    assert trainings() == [record]
    page.context.close()

    for known in (False, True):
        page = notebook(narrow=known)
        page.goto(url + '?coach=1')
        click('安排训练', '训练重点', '清空', '正手深度', '正手上旋', '完成选择', '调整练量', '正手上旋', '定点喂球', '看初稿')
        start_plan()
        count('正手深度', 20, '对拉' if known else None)
        count('正手上旋', 11, '定点喂球')
        click('保存到球记')
        see('已记入球记')
        record, = trainings()
        assert sum(b['balls'] for b in record['blocks']) == 31
        click('返回初稿', '训练重点', '清空', '正手准备', '完成选择', '调整练量', '定点喂球', '看初稿')
        key = 'feed-' if known else 'unknown-'
        assert '11 球' in evidence(key + 'one', enable=True)
        click('训练重点', '正手深度', '完成选择')
        both = evidence(key + 'both')
        click('训练重点', '清空', '正手深度', '正手准备', '完成选择', '调整练量', '正手准备', '定点喂球', '看初稿')
        reverse = evidence(key + 'reversed')
        for text in (both, reverse):
            assert all(text.count(n + ' 球') == 1 for n in ('11', '20')), text
            assert ('实际情境未记' in text) == (not known)
        assert trainings() == [record]
        page.context.close()

    assert not errors, errors
    print('Serve samples, mixed sessions before/after unlink, and multi-focus evidence passed (local only).')
    browser.close()
