"""Round-trip a synthetic multi-exercise training plan on a loopback Web export.

python3 -B tools/plan-exchange-smoke.py [http://127.0.0.1:3200/] [screenshots]
No real notebook, video, account, remote model or persistent browser profile is used.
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
day = '2026-12-20T04:00:00Z'


def local_only(route):
    req = route.request
    dest = urlsplit(req.url)
    if req.method in ('GET', 'HEAD') and (dest.scheme, dest.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    errors.append('Unexpected request: ' + req.method + ' ' + dest.netloc)
    route.abort()


def encoded(value):
    return json.dumps(value, ensure_ascii=False, indent=2)


def exercises_only(template):
    assert set(template) == {'exercises'} and template['exercises']
    for item in template['exercises']:
        keys = {'focus', 'instruction', 'sets', 'reps'}
        if item['focus'] in ('一发入区', '二发入区', '平击发球', '上旋发球', '侧旋发球'):
            keys.add('successCriteria')
            assert item['successCriteria'] == '发入对应发球区'
        assert set(item) == keys, item


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='zh-CN',
                                  timezone_id='Asia/Shanghai', service_workers='block', reduced_motion='reduce')
    context.route('**/*', local_only)
    context.route_web_socket('**/*', lambda s: (errors.append('Unexpected WebSocket'), s.close()))
    context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'{app.scheme}://{app.netloc}')

    def new_tab():
        tab = context.new_page()
        tab.on('pageerror', lambda e: errors.append(str(e)))
        tab.set_default_timeout(7000)
        tab.clock.set_fixed_time(day)
        return tab

    page = new_tab()
    dialog = page.get_by_role('dialog')

    def btn(name):
        return page.get_by_role('button', name=name, exact=True)

    def click(*names):
        for name in names:
            if name in ('我的计划', '我的记忆'):
                dialog.get_by_role('button', name=name, exact=True).click()
            else:
                btn(name).click()

    def field(label):
        return page.get_by_label(label, exact=True)

    def check(name):
        return page.get_by_role('checkbox', name=name)

    def see(text):
        expect(page.get_by_text(text).first).to_be_visible()

    def choose_memory(name, focus='正手上旋', quote=None):
        # The original wording becomes editable in place. Even on a short,
        # bottom-aligned sheet the source checkbox should stay under the thumb.
        choice = check(name)
        expect(choice).not_to_be_checked()
        expect(choice).to_have_accessible_description(focus)
        choice.scroll_into_view_if_needed()
        expect(choice).to_be_in_viewport(ratio=1)
        before = choice.bounding_box()
        if quote:
            line = dialog.get_by_text(quote, exact=True).bounding_box()
            assert line['y'] + line['height'] <= before['y']
        assert before['height'] >= 44 and before['width'] >= page.viewport_size['width'] - 48
        choice.click(position={'x': before['width'] - 5, 'y': before['height'] / 2})
        expect(choice).to_be_checked()
        page.evaluate('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
        after = choice.bounding_box()
        assert all(abs(before[k] - after[k]) <= 1 for k in before), (name, before, after)
        expect(dialog).to_have_count(1)

    def review_error(title):
        action = btn(title)
        expect(action).to_be_disabled()
        expect(action).to_be_in_viewport(ratio=1)
        warning = dialog.get_by_role('alert')
        expect(warning).to_be_in_viewport(ratio=1)
        box = warning.bounding_box()
        assert box['y'] + box['height'] <= action.bounding_box()['y']

    def review_footer(title):
        # Move only the form, never the action under test.
        first, last, action = check('采纳这份计划'), btn('重新粘贴'), btn(title)
        first.scroll_into_view_if_needed()
        expect(first).to_be_in_viewport(ratio=1)
        expect(action).to_be_in_viewport(ratio=1)
        before = action.bounding_box()
        assert min(before['width'], before['height']) >= 44
        last.scroll_into_view_if_needed()
        expect(last).to_be_in_viewport(ratio=1)
        expect(first).not_to_be_in_viewport()
        expect(action).to_be_in_viewport(ratio=1)
        assert action.bounding_box() == before
        end = last.bounding_box()
        assert end['y'] + end['height'] <= before['y']

    def snap(name):
        # Check the actual phone viewport before temporarily fitting a tall sheet
        # into a second, uncut reference image. Never change application styles.
        assert page.locator('[role=dialog] :is(button,[role=button],[role=checkbox],input,textarea)').evaluate_all(
            'els => els.every(el => {const r=el.getBoundingClientRect();return r.left>=-1 && r.right<=innerWidth+1})'
        ), name
        if not screens:
            return
        page.evaluate('document.fonts.ready')
        original = page.viewport_size
        page.screenshot(path=screens / f'{name}.png', animations='disabled')
        if dialog.count() != 1:
            return
        extra = dialog.evaluate('''el => Math.max(0, ...[...el.querySelectorAll('div')]
          .filter(v=>['scroll','auto'].includes(getComputedStyle(v).overflowY))
          .map(v=>v.scrollHeight-v.clientHeight))''')
        if extra > 1:
            try:
                page.set_viewport_size({**original, 'height': original['height'] + int(extra / .95) + 28})
                dialog.evaluate('''el=>{ for (const v of el.querySelectorAll('div')) v.scrollTop=0 }''')
                page.screenshot(path=screens / f'{name}-full.png', animations='disabled')
            finally:
                page.set_viewport_size(original)

    def database(name, store, all_rows=False):
        return page.evaluate('''async ([name,store,allRows]) => {
          const read=req=>new Promise((ok,fail)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)})
          const db=await read(indexedDB.open(name))
          try {
            const s=db.transaction(store).objectStore(store)
            return await read(allRows ? s.getAll() : s.get('local'))
          } finally { db.close() }
        }''', [name, store, all_rows])

    def ledger():
        raw = database('afterswing-exchange-v1', 'exchange')
        return json.loads(raw) if raw else {'plans': []}

    def trainings():
        return {row['id']: row['data'] for row in database('afterswing-expo', 'replicas', True)
                if row['kind'] == 'training' and row['owner'] == 'local' and row['data']}

    def preview(name=None, from_picker=False):
        if not from_picker:
            click('手动分享给 AI')
        click('预览训练包', '查看原文')
        text = field('训练包全文').input_value()
        assert not any(s in text for s in ('模拟私密', 'trainingId', 'ownerScope', 'videoFingerprint', 'landmarks',
            '"requestId"', '"cardId"', '"id"', '"ref"', '"kind"', '"review"', '"verificationMethod"', '"source"'))
        pack, template = [json.loads(chunk) for chunk in text.split('\n\n') if chunk.startswith('{')]
        memory = pack.get('memory', {})
        count = len(memory.get('evidence', [])) + int(bool(memory.get('facts')))
        row = btn('收起原文')
        expect(row).to_contain_text(f'{count} 条' if count else '仅技术卡和初稿')
        for redundant in ('条文字', '不带图', '7 天内粘回', '保留副本'):
            expect(dialog).not_to_contain_text(redundant)
        exercises_only(template)
        if name:
            snap(name)
        return text, pack, template

    def download(label, filename):
        with page.expect_download() as transfer:
            click(label)
        item = transfer.value
        assert item.suggested_filename == filename
        return item.path().read_text(encoding='utf-8')

    def copy(text):
        click('复制训练包')
        see('训练包已复制')
        assert page.evaluate('navigator.clipboard.readText()') == text

    def paste(reply):
        field('粘贴 AI 计划').fill('```json\n' + encoded(reply) + '\n```')
        expect(btn('预览计划')).to_have_text('预览')
        click('预览计划')

    def ask(question, answer):
        field('问教练或补充…').fill(question)
        click('发送')
        see(answer)

    try:
        page.goto(url)
        click('我的', '训练档案', '编辑资料', '左手', '双反', '有')
        field('当前目标').fill('模拟私密目标')
        field('教练当前要求（可选）').fill('模拟私密教练备注')
        click('保存资料')
        see('左手持拍')
        click('首页', '随手记')
        diary = '模拟私密球记：今天和球友练了正手对拉。'
        field('今天打得怎么样？').fill(diary)
        click('保存', '完成')
        page.goto(url + '?coach=1')
        click('安排训练')
        see('下次训练')
        original, = trainings().values()
        assert original['text'] == diary
        snap('draft')
        text, base, old = preview()
        assert 'memory' not in base and old['exercises'][0]['focus'] == '正手上旋'
        assert ledger() == {'plans': []}
        skill = download('单独下载 Skill', 'SKILL.md')
        assert skill == (Path(__file__).resolve().parents[1] / 'core/coaching/skills/afterswing-plan/SKILL.md').read_text()
        assert download('下载训练包', 'AfterSwing-plan.md') == text
        see('请在下载列表')
        old_ticket = ledger()['pending']
        click('放弃本次回填', '确认放弃本次回填', '训练重点', '二发入区', '双反准备')
        see('已选 3 / 8')
        snap('pick')
        click('完成选择')
        snap('three')
        click('手动分享给 AI', '开启本机记忆')
        for name in ('训练档案', '同项训练', '个人感受', '教练反馈', 'AI 假设', '画面摘要（文字）'):
            expect(check(name)).not_to_be_checked()
        check('训练档案').click()
        snap('memory')
        text, pack, template = preview('preview', from_picker=True)
        expect(btn('收起原文').get_by_text('1 条', exact=True)).to_be_visible()
        assert [t['focus'] for t in pack['task']] == ['正手上旋', '二发入区', '双反准备']
        assert pack['memory'] == {'facts': {'hand': '左手', 'backhand': '双反'}}
        copy(text)
        pending = ledger()
        assert pending['pending']['requestId'] != old_ticket['requestId'] and not pending['plans']
        assert '左手' not in encoded(pending)
        snap('paste')

        # The reply intentionally has no transport ID. Matching a name is not
        # authentication. A same-focus old draft still needs the player's review.
        reply = {'exercises': [
            {'focus': '正手上旋', 'instruction': '放慢斜线对拉节奏，拍头从球下方向前上方挥。', 'sets': 3, 'reps': 12},
            {'focus': '二发入区', 'instruction': '站在底线，用舒适的速度向对角发球区中间发球。',
             'sets': 3, 'reps': 10, 'successCriteria': '发入对应发球区'},
            {'focus': '双反准备', 'instruction': '接慢速喂球，球落地前让双手跟着转肩。', 'sets': 2, 'reps': 8},
        ], 'memory': [
            {'focus': '正手上旋', 'type': '个人感受', 'text': '节奏一快，我就会忘记转肩。'},
            {'focus': '双反准备', 'type': '教练反馈', 'text': '教练提醒双手先带到身侧。'},
            {'focus': '二发入区', 'type': 'AI 假设', 'text': '抛球位置可能影响节奏，需要另拍核对。'},
        ]}
        if screens:
            (screens / 'AfterSwing-plan.md').write_text(text, encoding='utf-8')
            (screens / 'reply.json').write_text(encoded(reply) + '\n', encoding='utf-8')
        page.reload()
        ask(encoded(reply), '没有发送或保存')
        assert ledger() == pending
        field('问教练或补充…').fill('')
        click('安排训练', '粘回 AI 计划')
        expect(btn('预览计划')).to_be_disabled()
        paste({'exercises': [{**old['exercises'][0], 'focus': '回位'}]})
        see('请至少保留一个')
        for patch in ({'source': 'external'}, {'outcome': {'attempts': 10}}, {'evidenceRefs': ['E1']},
                      {'exercises': [{**reply['exercises'][0], 'successCriteria': '上旋'}]},
                      {'exercises': [{**reply['exercises'][0], 'instruction': 'https://example.invalid/'}]}):
            paste({**template, **patch})
            see('请按初稿格式')
        paste(old)
        see('同名的旧回复也可能匹配')
        expect(check('采纳这份计划')).not_to_be_checked()
        expect(btn('请选择要保留的内容')).to_be_disabled()
        click('重新粘贴')
        assert ledger() == pending
        paste(reply)
        check('采纳这份计划').click()
        click('编辑计划', '移除双反准备')
        expect(btn('采纳 2 项')).to_be_enabled()
        click('重新粘贴')
        paste(reply)
        expect(check('采纳这份计划')).not_to_be_checked()
        check('采纳这份计划').click()
        expect(btn('采纳 3 项')).to_be_enabled()
        click('这次提供的材料')
        expect(dialog.get_by_text('1 条', exact=True)).to_be_visible()
        see('档案 · 左手 · 双反')
        click('这次提供的材料')
        expect(check('采纳这份计划')).to_be_checked()
        for name in ('这是我自己的感受', '这是我转述的教练意见', '仅作为 AI 假设保留'):
            expect(check(name)).not_to_be_checked()
        check('采纳这份计划').click()
        expect(btn('请选择要保留的内容')).to_be_disabled()
        check('采纳这份计划').click()
        click('编辑计划')
        field('组数').first.fill('21')
        review_error('采纳 3 项')
        # Declining an invalid edit must not lock the player out of correcting it.
        check('采纳这份计划').click()
        expect(btn('请选择要保留的内容')).to_be_disabled()
        check('采纳这份计划').click()
        expect(btn('采纳 3 项')).to_be_disabled()
        click('编辑计划')
        expect(field('组数').first).to_have_value('21')
        field('组数').first.fill('4')
        field('每组球数').first.fill('20')
        click('预览修改后的计划')
        choose_memory('这是我自己的感受', quote=reply['memory'][0]['text'])
        field('记忆内容').fill('打了 10 球，进 7 球。')
        review_error('采纳 3 项 · 保存 1 条记忆')
        feeling = '节奏一快，我会忘记先转肩。'
        field('记忆内容').fill(feeling)
        check('这是我转述的教练意见').click()
        check('采纳这份计划').click()
        expect(btn('仅保存 2 条记忆')).to_be_enabled()
        expect(btn('仅保存 2 条记忆')).to_be_in_viewport(ratio=1)
        check('采纳这份计划').click()
        accept = '采纳 3 项 · 保存 2 条记忆'
        expect(btn(accept)).to_be_enabled()
        snap('review')
        review_footer(accept)
        page.emulate_media(color_scheme='dark')
        page.set_viewport_size({'width': 320, 'height': 680})
        field('记忆内容').first.fill('')
        review_error(accept)
        field('记忆内容').first.fill(feeling)
        expect(btn(accept)).to_be_enabled()
        review_footer(accept)
        snap('review-narrow-count')
        page.set_viewport_size({'width': 390, 'height': 844})
        page.emulate_media(color_scheme='light')
        assert ledger() == pending and list(trainings().values()) == [original]

        # Another open review must not re-consume the same local receipt.
        other = new_tab()
        other.goto(url + '?coach=1')
        for name in ('安排训练', '粘回 AI 计划'):
            other.get_by_role('button', name=name, exact=True).click()
        other.get_by_label('粘贴 AI 计划', exact=True).fill(encoded(reply))
        other.get_by_role('button', name='预览计划', exact=True).click()
        other.get_by_role('checkbox', name='采纳这份计划', exact=True).click()
        confirm = other.get_by_role('button', name='采纳 3 项', exact=True)
        expect(confirm).to_be_visible()
        page.bring_to_front()
        click(accept)
        see('记录训练')
        expect(confirm).to_have_count(0)
        other.close()
        page.bring_to_front()
        saved = ledger()
        assert 'pending' not in saved and len(saved['plans']) == 1
        assert [m['type'] for m in saved['memories']] == ['个人感受', '教练反馈']
        assert saved['memories'][0]['text'] == feeling and '抛球位置' not in encoded(saved)
        assert not saved['plans'][0].get('runs') and list(trainings().values()) == [original]
        first = saved['plans'][0]['items'][0]
        assert (first['sets'], first['reps']) == (4, 20)
        snap('log')

        click('记录训练')
        for focus in ['正手上旋', '二发入区', '双反准备']:
            click(focus + ' · 修改', focus + ' · 跳过', focus + ' · 收起')
        expect(btn('保存到球记')).to_be_disabled()
        click('正手上旋 · 修改', '正手上旋 · 按计划', '正手上旋 · 收起',
              '双反准备 · 修改', '双反准备 · 练过没数', '双反准备 · 收起',
              '二发入区 · 修改', '改填数量', '按总数', '二发入区 · 记进界')
        field('实际总球数').fill('30')
        field('统计球数').fill('10')
        field('进界数').fill('11')
        expect(btn('二发入区 · 收起')).to_be_disabled()
        field('进界数').fill('7')
        expect(field('达标球数')).to_have_count(0)
        expect(field('本场感受')).to_have_count(0)
        snap('train')
        click('二发入区 · 收起', '正手上旋 · 修改', '正手上旋 · 补充感受', '对拉')
        item_note = '慢下来以后更容易转肩。'
        field('这项感受').fill(item_note)
        click('正手上旋 · 收起感受', '正手上旋 · 收起', '双反准备 · 修改', '双反准备 · 补充感受', '喂球')
        coach_note = '教练说，先带双手再迎球。'
        field('这项感受').fill(coach_note)
        click('双反准备 · 收起感受', '双反准备 · 收起', '修改感受', '补充笔记（选填）')
        field('本场感受').fill('模拟私密整场感受')
        field('球记正文').fill('模拟私密本场球记')
        click('完成', '保存到球记')
        see('已记入球记')
        see('再练一次')
        snap('feedback')
        run, = ledger()['plans'][0]['runs']
        assert [r['status'] for r in run['items']] == ['完成', '调整', '练过']
        assert run['items'][2]['coachNote'] == coach_note and not run['items'][2].get('note')
        rows = trainings()
        assert len(rows) == 2
        row = rows[run['trainingId']]
        assert row['text'] == '模拟私密本场球记'
        assert [b['balls'] for b in row['blocks']] == [20, 20, 20, 20, 10, 20]
        assert row['blocks'][4]['hits'] == 7 and 'hits' not in row['blocks'][5]
        assert row['practiced'][0]['category'] == 'bh'
        assert all(p not in encoded(row) for p in (item_note, coach_note, '整场感受', 'instruction', 'planId', 'noteType'))
        click('关闭训练计划')
        ask('我上次带回的计划怎么样？', '最近一次记录')
        see('7/10（70%）')
        ask('我的记忆有哪些？', feeling)
        see('教练反馈（本人转述）')
        snap('local-recall')

        # No previous switch is inherited. Ball counts, exact words and the
        # profile are independent opt-ins, and a withdrawn note invalidates a return.
        page.goto(url)
        click('查看计划与反馈', '重新安排')
        _, plain, _ = preview()
        assert 'memory' not in plain
        click('修改分享内容')
        check('同项训练').click()
        _, counted, _ = preview(from_picker=True)
        expect(btn('收起原文').get_by_text('3 条', exact=True)).to_be_visible()
        expect(dialog.get_by_text('2026-12-20 · 训练', exact=True)).to_have_count(1)
        see('二发进界 7/10（70%）')
        assert set(counted['memory']) == {'evidence'}
        events = counted['memory']['evidence']
        assert len(events) == 3 and all(e['type'] == '训练' for e in events)
        assert '7/10（70%）' in encoded(events) and '练过，没数' in encoded(events)
        assert all(p not in encoded(events) for p in (feeling, item_note, coach_note))
        click('修改分享内容')
        check('教练反馈').click()
        coach_only, _, _ = preview(from_picker=True)
        assert coach_note in coach_only and item_note not in coach_only and feeling not in coach_only
        click('修改分享内容')
        check('个人感受').click()
        snap('retest')
        text, renewed, followup = preview('re-export', from_picker=True)
        assert 'facts' not in renewed['memory']
        assert all(p in text for p in (feeling, item_note, coach_note)) and '抛球位置可能' not in text
        if screens:
            (screens / 'AfterSwing-next.md').write_text(text, encoding='utf-8')
        copy(text)
        click('返回初稿', '练习选项', '我的记忆')
        snap('shelf')
        click('编辑正手上旋记忆')
        corrected = '慢对拉时我能记得先转肩。'
        field('记忆内容').fill(corrected)
        click('保存记忆')
        see(corrected)
        click('忘掉双反准备记忆', '确认忘掉')
        expect(btn('忘掉双反准备记忆')).to_have_count(0)
        kept, = ledger()['memories']
        assert kept['text'] == corrected and trainings() == rows
        click('返回初稿', '粘回 AI 计划')
        paste(followup)
        see('依据或初稿已变化')
        click('放弃本次回填', '确认放弃本次回填', '练习选项', '我的计划')
        click('修改记录')
        field('正手上旋 组数').fill('3')
        field('正手上旋 每组球数').fill('12')
        click('保存修改')
        see('已更新原球记')
        revised = trainings()
        assert len(revised) == 2 and [b['balls'] for b in revised[run['trainingId']]['blocks']] == [12, 12, 12, 10, 20]
        click('再练一次')
        for focus in ['正手上旋', '二发入区', '双反准备']:
            click(focus + ' · 修改', focus + (' · 练过没数' if focus == '正手上旋' else ' · 跳过'), focus + ' · 收起')
        click('保存到球记')
        see('已记入球记')
        repeat = trainings()
        assert len(repeat) == 3 and len(ledger()['plans'][0]['runs']) == 2
        click('关联球记')
        dialog.get_by_text(diary, exact=True).click()
        expect(btn('正手上旋 · 按计划')).to_have_count(0)
        expect(field('二发入区 组数')).to_have_count(0)
        click('正手上旋 · 关联这项', '二发入区 · 跳过', '双反准备 · 跳过', '确认关联')
        see('已关联，原球记不变')
        assert trainings() == repeat and len(ledger()['plans'][0]['runs']) == 3
        click('关联球记')
        see('还没有可关联的球记')
        click('返回计划', '重新安排')

        # Same-day runs share a heading only. One uncounted drill, one
        # adjusted drill and a linked record must remain distinct.
        click('手动分享给 AI')
        expect(check('同项训练')).not_to_be_checked()
        expect(check('个人感受')).not_to_be_checked()
        expect(check('教练反馈')).not_to_be_checked()
        check('同项训练').click()
        click('预览训练包')
        expect(btn('查看原文').get_by_text('5 条', exact=True)).to_be_visible()
        expect(dialog.get_by_text('2026-12-20 · 训练', exact=True)).to_have_count(1)
        expect(dialog.get_by_text('正手上旋', exact=True)).to_have_count(1)
        see('3 组 × 12 球')
        see('练过，没数（实际情境未记）')
        see('已关联球记')
        see('二发进界 7/10（70%）')
        snap('grouped-repeats')
        click('修改分享内容', '返回初稿')

        # A memory-only answer is supported. Hypotheses are never selected by default.
        text, _, _ = preview()
        copy(text)
        paste({'memory': [reply['memory'][2]]})
        expect(btn('请选择要保留的内容')).to_be_disabled()
        choose_memory('仅作为 AI 假设保留', '二发入区', reply['memory'][2]['text'])
        click('仅保存 1 条记忆')
        see('AI 假设（待核对）')
        assert len(ledger()['plans']) == 1 and len(ledger()['memories']) == 2
        snap('hypothesis')

        # Adjacent A,A,B,A notes share exactly one heading for the first pair.
        # Grouping never combines records, sources, edits, or removal decisions.
        click('返回初稿')
        text, _, _ = preview()
        copy(text)
        coach_tip = '教练提醒我把转肩做完。'
        paste({'memory': [reply['memory'][0], {**reply['memory'][1], 'focus': '正手上旋', 'text': coach_tip}]})
        page.emulate_media(color_scheme='dark')
        page.set_viewport_size({'width': 320, 'height': 680})
        expect(dialog.get_by_text('逐条选择，可修改。没勾选的不会留下。')).to_have_count(0)
        choose_memory('这是我自己的感受')
        expect(check('这是我转述的教练意见')).not_to_be_checked()
        choose_memory('这是我转述的教练意见', quote=coach_tip)
        click('仅保存 2 条记忆')
        expect(dialog.get_by_text('我的记忆', exact=True)).to_be_visible()
        expect(dialog).not_to_contain_text('仅本机')
        expect(dialog.get_by_text('2026-12-20 · 正手上旋', exact=True)).to_have_count(2)
        expect(dialog.get_by_text('2026-12-20 · 二发入区', exact=True)).to_have_count(1)
        see('教练反馈（本人转述）')
        see('AI 假设（待核对）')
        snap('shelf-grouped')
        grouped = ledger()['memories']
        assert [m['text'] for m in grouped] == [reply['memory'][0]['text'], coach_tip, reply['memory'][2]['text'], corrected]
        btn('编辑正手上旋记忆').nth(1).click()
        expect(field('记忆内容')).to_have_value(coach_tip)
        click('取消')
        btn('忘掉正手上旋记忆').nth(1).click()
        see('不会移除原球记或录像')
        expect(dialog.get_by_text(coach_tip, exact=True)).to_have_count(1)
        click('取消')
        assert ledger()['memories'] == grouped
        for remaining in (3, 2):
            btn('忘掉正手上旋记忆').first.click()
            click('确认忘掉')
            expect(btn('忘掉正手上旋记忆')).to_have_count(remaining - 1)
            assert ledger()['memories'] == grouped[-remaining:] and trainings() == repeat
        page.set_viewport_size({'width': 390, 'height': 844})
        page.emulate_media(color_scheme='light')
        click('忘掉二发入区记忆', '确认忘掉')
        expect(btn('忘掉二发入区记忆')).to_have_count(0)
        click('忘掉正手上旋记忆', '确认忘掉')
        see('还没有留下记忆')
        click('返回初稿', '练习选项', '我的计划', '移除计划', '确认移除')
        see('还没有计划')
        assert not ledger()['plans'] and not ledger().get('memories') and trainings() == repeat

        # Cross-tab revocation and seven-local-day expiry also work on narrow dark UI.
        page.emulate_media(color_scheme='dark')
        page.set_viewport_size({'width': 320, 'height': 680})
        page.goto(url + '?coach=1')
        click('安排训练', '训练重点', '清空')
        field('搜索训练重点').fill('正手准备')
        click('正手准备', '完成选择', '调整练量', '定点喂球', '10 分钟', '看初稿', '手动分享给 AI')
        check('训练档案').click()
        check('画面摘要（文字）').click()
        snap('narrow-memory')
        text, fixed, candidate = preview('narrow-send', from_picker=True)
        expect(btn('收起原文').get_by_text('1 条', exact=True)).to_be_visible()
        assert fixed['task'][0]['situation'] == '定点喂球' and fixed['minutes'] == 10
        assert fixed['memory'] == {'facts': {'hand': '左手'}}
        copy(text)
        paste(candidate)
        check('采纳这份计划').click()
        expect(btn('采纳 1 项')).to_be_visible()
        snap('narrow-review')
        other = new_tab()
        other.goto(url)
        for name in ('我的', '训练档案'):
            other.get_by_role('button', name=name, exact=True).click()
        master = other.get_by_role('switch', name='对话中参考记忆', exact=True)
        expect(master).to_be_checked()
        master.click()
        expect(master).not_to_be_checked()
        other.close()
        page.bring_to_front()
        expect(btn('采纳 1 项')).to_have_count(0)
        click('粘回 AI 计划')
        see('本机记忆已关闭')
        expect(field('粘贴 AI 计划')).to_have_count(0)
        assert not ledger()['plans']
        snap('narrow-revoked')
        page.clock.set_fixed_time('2026-12-27T04:00:00Z')
        page.goto(url + '?coach=1')
        click('安排训练', '粘回 AI 计划')
        see('训练包已过期')
        expect(btn('预览计划')).to_have_count(0)
        click('放弃本次回填', '确认放弃本次回填', '开始练习', '保存计划')
        see('记录训练')
        assert ledger()['plans'][0]['source'] == 'local'
        snap('narrow-local')
        click('移除计划', '确认移除')
        see('还没有计划')
        assert not ledger()['plans'] and not ledger().get('pending') and trainings() == repeat

        # A diary can suggest counts without saving either counts or quotes.
        page.emulate_media(color_scheme='light')
        page.set_viewport_size({'width': 390, 'height': 844})
        page.goto(url)
        click('随手记')
        words = '今天正手上旋两组，每组打了 10 个球。教练说我引拍有点晚，提前转肩之后舒服多了。二发练了30个，最后10个进了7个。'
        field('今天打得怎么样？').fill(words)
        expect(btn('填入练习')).to_have_count(0)
        click('识别到 2 项练习')
        see('正手上旋 · 2 组 × 10 球')
        see('二发 · 30 球，最后 10 球进 7 球')
        snap('diary-capture')
        click('填入练习')
        expect(field('今天打得怎么样？')).to_have_value(words)
        assert trainings() == repeat
        click('保存')
        see('已记 50 球')
        see('进界 7/10（70%）')
        expect(page.get_by_text('4 组 · 50 球')).to_have_count(0)
        rows = trainings()
        added, = rows.keys() - repeat.keys()
        assert rows[added]['text'] == words and not ledger().get('memories')
        blocks = rows[added]['blocks']
        assert [b['balls'] for b in blocks] == [10, 10, 20, 10]
        assert [b.get('serve') for b in blocks] == [None, None, '二发', '二发']
        assert all('hits' not in b for b in blocks[:3]) and blocks[3]['hits'] == 7
        click('完成', '教练', '安排训练', '手动分享给 AI', '开启本机记忆', '返回初稿', '练习选项', '我的记忆', '从球记摘取')
        see('教练说我引拍有点晚')
        see('提前转肩之后舒服多了')
        for name in ('这是我转述的教练意见', '这是我自己的感受'):
            expect(check(name)).not_to_be_checked()
        expect(btn('保存选中的记忆')).to_be_disabled()
        choose_memory('这是我转述的教练意见')
        quote = '教练提醒我正手引拍再早一点。'
        field('记忆内容').fill(quote)
        field('记忆内容').blur()
        snap('diary-review')
        click('保存选中的记忆')
        see('已保存 1 条记忆')
        saved, = ledger()['memories']
        assert saved['type'] == '教练反馈' and saved['text'] == quote and saved['origin'] and rows == trainings()
        click('返回初稿')
        assert 'memory' not in preview()[1]
        click('修改分享内容')
        check('教练反馈').click()
        text, pack, _ = preview(from_picker=True)
        event, = pack['memory']['evidence']
        assert event['type'] == '教练反馈（本人转述）' and quote in event['text']
        assert all(p not in text for p in ('引拍有点晚', '舒服多了', '最后10个', saved['origin']))
        click('修改分享内容', '返回初稿', '训练重点', '二发入区', '完成选择', '手动分享给 AI')
        check('同项训练').click()
        snap('diary-volume')
        text, counts, _ = preview(from_picker=True)
        latest = [e['text'] for e in counts['memory']['evidence'] if e['text'].startswith(rows[added]['date'])]
        assert len(latest) == 2 and '2 组 × 10 球' in latest[0] and '实发 30 球 · 进界 7/10（70%）' in latest[1]
        assert all(p not in text for p in (quote, '引拍有点晚', '舒服多了'))

        # Changing the source stops recall and sharing of the old excerpt.
        page.goto(url)
        page.get_by_text(words, exact=True).click()
        field('今天打得怎么样？').fill('今天练了正手上旋和二发。')
        click('保存', '完成', '教练')
        ask('我的正手上旋记忆', '没有找到对应的已确认记忆')
        click('安排训练', '练习选项', '我的记忆')
        see('原记录不可用，已停止引用')
        expect(dialog.get_by_text(quote)).to_have_count(0)
        click('忘掉正手上旋记忆')
        expect(dialog.get_by_text(quote)).to_have_count(0)
        click('取消')
        click('返回初稿', '手动分享给 AI')
        check('教练反馈').click()
        assert 'memory' not in preview(from_picker=True)[1]
        assert not errors, errors
        print('OK: offline scoped Skill and plan export; editable multi-item return; optional memory; '
              'partial serve stats; journal creation, update, reuse and linking; local recall; withdrawal, '
              'stale return, replay, cross-tab revocation, expiry, light and narrow dark UI; '
              'reviewed diary counts, selective quote adoption and source correction')
    except Exception:
        print('errors', errors, 'screen', page.locator('body').inner_text()[-1800:])
        if screens:
            page.screenshot(path=screens / 'error.png', animations='disabled')
        raise
    finally:
        browser.close()
