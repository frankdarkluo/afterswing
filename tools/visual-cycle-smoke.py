"""Synthetic, local-only exercise of the user-visible shot → retest → correction → removal path.

See tools/pose-smoke.py for the checksum-pinned public photo and local export setup.
The fixture is not a tennis stroke. All interpretations and exercise counts below are simulated.
"""
import hashlib
import json
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
app = urlsplit(url)
if (app.scheme != 'http' or app.hostname not in ('127.0.0.1', 'localhost')
        or app.username or app.password or app.query or app.fragment):
    raise SystemExit('Only a loopback Web export is accepted')
image = Path(sys.argv[2] if len(sys.argv) > 2 else '.review/pose-check/pose.jpg')
if hashlib.sha256(image.read_bytes()).hexdigest() != 'c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b':
    raise SystemExit('Use only the public test image in tools/pose-smoke.py')
screens = Path(sys.argv[3]) if len(sys.argv) > 3 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
key = secrets.token_hex(24)
errors, calls = [], []


def service(route):
    req = route.request
    dest = urlsplit(req.url)
    if req.method in ('HEAD', 'GET') and (dest.scheme, dest.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    if dest.netloc != 'generativelanguage.googleapis.com' or req.method != 'POST':
        errors.append('Unexpected request: ' + req.method + ' ' + dest.netloc)
        return route.abort()
    assert req.headers.get('x-goog-api-key') == key
    assert not any(s in req.post_data for s in [key, '模拟日记', 'landmarks', 'videoFingerprint', 'ownerScope', 'trainingId'])
    parts = req.post_data_json['contents'][0]['parts']
    data = json.loads(parts[0]['text'])
    if data['question'].startswith('连接测试'):
        assert len(parts) == 1 and 'memory' not in data
        reply = {'text': '模拟连接成功'}
    else:
        assert 'memory' not in data and data['card']['cardId'] == 'fh-05'
        assert data['current']['context'] == 'fixed' and data['current']['cameraAngle'] == 'rear'
        frames = [json.loads(part['text']) for part in parts[1::2]]
        assert all(part['inlineData']['mimeType'] == 'image/jpeg' for part in parts[2::2])
        assert len(frames) == [2, 12, 4][len(calls)]
        if len(frames) < 6:
            assert all(f['phase'] in ('preparation', 'ball_bounce') for f in frames)
        calls.append(len(frames))

        def cited(prefix):
            evidence = [{k: f[k] for k in ('frameId', 'timestampMs')} for f in frames
                        if f['frameId'].startswith(prefix + '_') and f['phase'] in ('preparation', 'ball_bounce')]
            return {'finding': 'consistent', 'evidenceFrames': evidence}

        reply = {'cardId': 'fh-05', 'current': cited('current'), 'history': cited('history') if data.get('history') else None,
                 'recommendation': {'sets': 2, 'ballsPerSet': 10}}
    return route.fulfill(json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(reply)}]}}]})


with TemporaryDirectory() as tmp, sync_playwright() as pw:
    def video(day):
        film = Path(tmp) / f'{day}.mp4'
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-loop', '1', '-i', str(image), '-vf', 'scale=640:428', '-r', '30',
                        '-t', str(2 + day/10), '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '1', str(film)], check=True)
        return film

    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='zh-CN', timezone_id='Asia/Shanghai',
                                  service_workers='block')
    context.route('**/*', service)
    context.route_web_socket('**/*', lambda socket: socket.close())
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(7000)

    def stamp(day):
        page.clock.set_fixed_time(f'2026-12-0{day}T02:00:00Z')
        page.goto(url)

    def btn(name):
        return page.get_by_role('button', name=name, exact=True)

    def click(*names):
        for name in names:
            btn(name).click()

    def fill(name, text):
        page.get_by_label(name, exact=True).fill(text)

    def see(text):
        expect(page.get_by_text(text, exact=False).first).to_be_visible(timeout=20000)

    def check(text):
        page.get_by_role('checkbox', name=text).click()

    def snap(file):
        if screens:
            page.screenshot(path=screens / (file + '.png'), animations='disabled')

    def store():
        return page.evaluate('''async () => {
          const db = await new Promise(resolve=>{ const q=indexedDB.open('afterswing-expo');q.onsuccess=()=>resolve(q.result) })
          const tx = db.transaction(['frames', 'reviews', 'replicas'])
          const read = key=>new Promise(resolve=>{const q=tx.objectStore(key).getAll();q.onsuccess=()=>resolve(q.result)})
          const [assets, reviews, rows] = await Promise.all(['frames','reviews','replicas'].map(read)); db.close()
          return {assets:assets.map(a=>({day:a.clip.date, bones:!!a.samples})),reviews, rows}
        }''')

    def analyze(day, left=False, confirm=True):
        page.locator('input[aria-label="本地视频"]').set_input_files(video(day))
        click('慢放速度和逐帧', '标记动作阶段')
        if left:
            click('左手持拍')
        media = page.locator('video').first
        for time, label in [(0.101, '标记起点'), (0.401, '标记来球落地'), (0.868, '标记完成准备'), (1.201, '标记终点')]:
            media.evaluate('''async (v, t) => {
              await new Promise(resolve => { v.addEventListener("seeked", resolve, { once: true }); v.currentTime = t })
              await new Promise(requestAnimationFrame)
            }''', time)
            click(label)
        click('开始本机分析')
        expect(page.get_by_role('group', name='原始关键帧 · 6 张')).to_be_visible(timeout=20000)
        expect(page.get_by_role('switch', name='关键帧')).not_to_be_checked()
        if day == 1:
            snap('pose')
            keep = page.get_by_role('switch', name='关键帧')
            before = keep.bounding_box()
            click('手腕')
            assert keep.bounding_box() == before
            click('画面')
            keep.click()
        click('慢放速度和逐帧')
        see('原始关键帧 · 6 张')
        see('帧姿态推理共')
        print(page.get_by_text('本机用时').first.inner_text(), flush=True)
        if day == 1:
            expect(btn('清除本次分析')).to_have_count(0)
            expect(btn('调整范围与标记')).to_have_count(0)
            click('更多回放操作')
            expect(btn('移除视频')).to_have_count(0)
        click('回到球记')
        if day == 1:
            click('更换视频')
            see('这拍还没保存')
            expect(page.locator('input[aria-label="本地视频"]')).to_have_count(0)
            click('保存')
            see('请先选这拍的动作')
            assert not store()['assets'] and not store()['reviews']
        # An unlabelled, serve or return clip must not inherit a forehand interpretation or permissions.
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('这拍是底线正手')
        if day == 1:
            expect(page.get_by_text('请先选这拍的动作', exact=False)).to_have_count(0)
            expect(page.get_by_role('checkbox', name='保留这拍正手')).to_be_checked()
        else:
            check('保留这拍正手')
        click('这拍是发球')
        expect(btn('看示范 · 上旋发球')).to_be_visible()
        expect(page.get_by_role('checkbox', name='保留这拍正手')).to_have_count(0)
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('这拍是底线正手')
        expect(page.get_by_role('checkbox', name='保留这拍正手')).not_to_be_checked()
        click('定点喂球', '后方')
        if confirm:
            check('关键画面中看得清球拍')
            page.get_by_role('checkbox', name='关键画面中看得清球', exact=True).click()

    def visit_lesson(name, left):
        source = btn('看示范 · ' + name)
        source.click()
        expect(btn('恢复右手示范' if left else '切换左手示范')).to_be_visible()
        click('返回录像')
        expect(source).to_be_in_viewport(ratio=0.95)
        expect(source).to_be_focused()

    def saved_layers():
        # The last selected frame has earlier wrist samples; the first has no trail yet.
        click('全身', '2026-12-04 · 终点 2.200 秒')
        overlay = page.locator('img[alt="2026-12-04 · 终点 · 2.200 秒"] + svg')
        lines = overlay.locator('line')
        trail = overlay.locator('polyline')
        expect(btn('全身')).to_have_attribute('aria-pressed', 'true')
        expect(overlay).to_be_visible()
        assert lines.count() > 2
        btn('手腕').evaluate("e=>e.scrollIntoView({block:'center'})")
        layer_row = btn('手腕').bounding_box()
        analysis = page.get_by_role('checkbox', name='这拍参与分析')
        permission_row = analysis.bounding_box()
        for layer in ('手腕', '肘角', '膝角'):
            click(layer)
            expect(btn(layer)).to_have_attribute('aria-pressed', 'true')
            expect(lines).to_have_count(2)
            if layer == '手腕':
                see('右手腕轨迹 · 不是拍头轨迹')
                assert btn('手腕').bounding_box() == layer_row and analysis.bounding_box() == permission_row
                expect(trail.last).to_have_attribute('points', re.compile(r',\S+ \S+,'))
            else:
                reading = page.get_by_text(re.compile(fr'右{layer[0]} \d+°'))
                expect(reading).to_be_visible()
                see('二维投影角度，不是评分。')
                expect(trail).to_have_count(0)
                reading.evaluate("e=>e.scrollIntoView({block:'center'})")
                snap('saved-elbow' if layer == '肘角' else 'saved-knee')
        click('全身')
        expect(btn('全身')).to_have_attribute('aria-pressed', 'true')
        assert lines.count() > 2
        expect(page.get_by_text(re.compile(r'手腕轨迹|[肘膝] \d+°|二维投影角度'))).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= 320')

    def replay_only():
        for name in ('全身', '手腕', '肘角', '膝角', '姿态摘要', '请教练看这一拍', '按技术卡拟一组'):
            expect(btn(name)).to_have_count(0)
        expect(page.locator('img + svg polyline')).to_have_count(0)
        assert page.locator('img + svg line').count() != 2  # No isolated elbow or knee overlay.
        expect(page.get_by_text(re.compile(r'手腕轨迹|持拍侧[肘膝]角|[肘膝] \d+°|二维投影角度'))).to_have_count(0)
        expect(page.get_by_role('checkbox', name='关键画面中看得清')).to_have_count(0)

    def simulate(history=False, extras=False):
        click('请教练看这一拍')
        fill('这次想问什么', '这拍正手准备是不是偏晚？')
        expect(btn('发送并复查')).to_be_disabled()
        expect(btn('预览发送画面 · 2 张')).to_contain_text('2 张图')
        see('服务商可能留存并收费')
        if extras:
            check('允许本次发送')
            check('也发送前后画面')
            expect(btn('发送并复查')).to_be_disabled()
        if history:
            check('另发')
        count = (6 if extras else 2) * (2 if history else 1)
        preview = f'预览发送画面 · {count} 张'
        expect(page.get_by_role('checkbox', name='允许本次发送')).to_contain_text(f'{count} 张图')
        click(preview)
        expect(btn(preview)).to_have_attribute('aria-expanded', 'true')
        click(preview)
        check('允许本次发送')
        snap('consent')
        click('发送并复查')
        see('画面复查 · ')
        click('画面相符')

    def change_memory():
        other = context.new_page()
        other.goto(url)
        for name in ('我的', '训练档案'):
            other.get_by_role('button', name=name, exact=True).click()
        master = other.get_by_role('switch', name='对话中参考记忆', exact=True)
        previous = master.get_attribute('aria-checked')
        master.click()
        expect(master).to_have_attribute('aria-checked', 'false' if previous == 'true' else 'true')
        other.close()

    try:
        stamp(1)
        click('我的', '教练 API 设置')
        fill('粘贴 API 密钥', key)
        click('测试并保存', '设置训练记忆')
        page.get_by_role('switch', name='对话中参考记忆', exact=True).click()
        click('去问教练', '添加视频复查')
        fill('今天打得怎么样？', '模拟日记 · 第一天正手仓促')
        analyze(1)
        assert not calls and not store()['assets']
        check('保留这拍正手')
        click('留存选项')
        check('另存骨架序列')
        simulate()
        click('这拍支持假设')
        btn('这拍支持假设').evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('review')
        click('加入下次计划')
        expect(page.get_by_label('复测方式', exact=True)).to_have_count(0)
        click('练法与复测')
        expect(page.get_by_label('复测方式', exact=True)).to_be_editable()
        click('练法与复测')
        fill('基线总球数', '20')
        fill('基线达标数', '8')
        snap('plan')
        click('采纳下次计划', '保存', '完成')
        see('基线 · 8/20')
        snap('home')
        first = store()
        assert first['assets'] == [{'day': '2026-12-01', 'bones': True}]
        assert first['reviews'][0]['decision']['assessment'] == 'support'
        assert 'imageDataUrl' not in str(first['reviews']) and 'videoFingerprint' not in str(first['rows'])
        assert calls == [2]
        stamp(2)
        click('开始训练')
        click('条件变了，另记这次训练')
        expect(page.get_by_label('今天打得怎么样？', exact=True)).to_have_value('')
        click('取消编辑', '继续复测')
        fill('今天打得怎么样？', '模拟日记 · 第二天更从容')
        expect(page.get_by_text('达标：', exact=False)).to_have_count(1)
        click('练法与复测')
        expect(btn('练法与复测')).to_have_attribute('aria-expanded', 'true')
        click('练法与复测')
        fill('实际总球数', '20')
        fill('达标球数', '13')
        click('有帮助')
        check('来球、机位')
        analyze(2)
        check('保留这拍正手')
        click('对拉')
        expect(btn('对照历史画面')).to_contain_text('暂无匹配')
        click('定点喂球')
        click('对照历史画面', '2026-12-01 · 6 帧')
        see('这只是时序对照')
        # Only comparable events can be paired. Boundary selections show one image even when both clips have them.
        large = page.locator('img[alt^="2026-12-0"]')
        expect(large).to_have_count(2)
        expect(large.first).to_have_attribute('alt', '2026-12-01 · 来球落地 · 0.400 秒')
        for date, label, time in [('2026-12-01', '起点', '0.100'), ('2026-12-02', '终点', '1.200')]:
            click(f'{date} · {label} {time} 秒')
            expect(large).to_have_count(1)
            expect(large).to_have_attribute('alt', f'{date} · {label} · {time} 秒')
        click('2026-12-02 · 来球落地 0.400 秒')
        expect(large).to_have_count(2)
        click('全身')
        page.get_by_text('只并排同一手标阶段').first.evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('compare')
        assert calls == [2]
        click('请教练看这一拍')
        fill('这次想问什么', '不要发历史画面，只发今天的')
        check('另发')
        check('允许本次发送')
        click('发送并复查')
        see('本次未发送')
        expect(btn('按技术卡拟一组')).to_have_count(0)
        assert calls == [2]
        click('请教练看这一拍')
        simulate(True, extras=True)
        assert calls == [2, 12]
        # Even a completed answer cannot be adopted after another tab revokes memory.
        click('加入下次计划', '采纳下次计划')
        see('下次计划 · 点顶部保存后生效')
        change_memory()
        see('尚未开启本机记忆')
        expect(btn('停用同条件下的判断')).to_have_count(0)
        expect(btn('加入下次计划')).to_have_count(0)
        expect(btn('调整计划')).to_have_count(0)
        change_memory()
        expect(btn('对照历史画面')).to_contain_text('1 条')
        expect(btn('停用同条件下的判断')).to_have_count(0)
        expect(btn('调整计划')).to_have_count(0)
        click('对照历史画面', '2026-12-01 · 6 帧')
        simulate(True)
        click('保存')
        see('多达标 5 球，达标率高 25 个百分点')
        snap('result')
        second = store()
        assert len(second['assets']) == 2 and sum(a['bones'] for a in second['assets']) == 1
        assert sorted(r['decision']['assessment'] for r in second['reviews']) == ['open', 'support']
        expect(btn('修改记录')).to_have_count(0)
        click('修改记录与复测', '无提示复测')
        expect(page.get_by_role('heading', name='无提示复测', exact=True)).to_be_visible()
        expect(page.get_by_label('组数', exact=True)).to_have_value('1')
        expect(page.get_by_label('基线总球数', exact=True)).to_have_count(0)
        click('放弃这次调整', '查看关键帧')
        see('这条复核引用了历史画面')
        # This time the plan is based on a saved comparison, not a fresh answer.
        click('对照历史画面', '2026-12-01 · 6 帧', '加入下次计划', '采纳下次计划')
        see('下次计划 · 点顶部保存后生效')
        change_memory()
        see('尚未开启本机记忆')
        expect(btn('调整计划')).to_have_count(0)
        change_memory()
        expect(btn('对照历史画面')).to_contain_text('1 条')
        expect(btn('调整计划')).to_have_count(0)
        click('取消编辑', '教练')
        fill('问教练或补充…', '我的正手固定喂球已经好很多了，但是和朋友快速对拉时还是来不及。')
        click('发送')
        see('定点喂球和快速对拉不能直接比较')
        see('多达标 5 球')
        snap('transfer')
        click('首页')
        page.get_by_text('模拟日记 · 第二天更从容', exact=True).first.click()
        click('查看关键帧')
        click('转体不足')
        expect(btn('停用同条件下的判断')).to_have_count(0)
        click('开拍太晚', '停用同条件下的判断')
        see('已纠正，不再按这个原因推荐')
        snap('correction')
        click('保存', '完成')
        assert any(r.get('decision', {}).get('assessment') == 'correction' for r in store()['reviews'])
        click('教练')
        fill('问教练或补充…', '最近的正手视频怎么样？')
        click('发送')
        see('你已纠正这次判断')
        snap('corrected')
        # The same setting honours the correction. A rally is separate, and no opt-in means no asset.
        stamp(3)
        click('随手记')
        fill('今天打得怎么样？', '模拟日记 · 第三天对拉，单独记录')
        analyze(3)
        see('已在相同条件下被排除')
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('对拉')
        expect(btn('对照历史画面')).to_contain_text('暂无匹配')
        snap('rally')
        click('保存', '完成')
        third = store()
        assert len(third['rows']) == 3 and third['assets'] == second['assets']
        assert all(r['date'] != '2026-12-03' for r in third['reviews'])
        click('日历', '录像复盘与计划', '2026-12-01', '删除整篇球记')
        see('这篇球记的画面和复盘也会删除')
        click('保留球记', '删除这拍')
        expect(btn('删除整篇球记')).to_be_visible()
        expect(btn('确认删除球记')).to_have_count(0)
        see('点顶部「保存」后删除画面')
        snap('delete')
        click('保存')
        expect(btn('录像复盘与计划')).to_be_visible()
        page.reload()
        see('模拟日记 · 第二天更从容')
        last = store()
        assert last['assets'] == [{'day': '2026-12-02', 'bones': False}]
        assert all(not r.get('decision') and not r.get('plan') for r in last['reviews'])
        assert len(last['rows']) == 3 and any(r.get('outcome', {}).get('successfulAttempts') == 13 for r in last['reviews'])
        click('教练')
        fill('问教练或补充…', '最近的正手视频怎么样？')
        click('发送')
        see('没有确认过的画面观察')
        snap('removed')
        # One film, two manually chosen ranges. Only the first is replay-only.
        page.set_viewport_size({'width': 320, 'height': 680})
        page.emulate_media(color_scheme='dark')
        stamp(4)
        click('随手记')
        fill('今天打得怎么样？', '模拟日记 · 第四天两拍')
        analyze(4)
        expect(page.get_by_role('checkbox', name='这拍参与分析')).to_be_checked()
        click('看回放')
        page.get_by_role('switch', name='本机分析', exact=True).click()
        expect(btn('肘角')).to_have_count(0)
        page.get_by_role('switch', name='关键帧').click()
        click('回到球记')
        expect(page.get_by_role('checkbox', name='这拍参与分析')).not_to_be_checked()
        expect(page.get_by_role('checkbox', name='保留这拍正手')).to_be_checked()
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('这拍是发球')
        expect(page.get_by_role('checkbox', name='这拍参与分析')).to_be_checked()
        check('保留这拍发球')
        click('训练情境与机位', '自练', '侧面', '训练情境与机位', '技术与感受', '标为上旋发球')
        fill('这拍我的感受', '第一拍有点急')
        fill('这拍教练的说法', '先等球')
        check('这拍参与分析')
        click('看回放')
        expect(page.get_by_role('switch', name='本机分析', exact=True)).not_to_be_checked()
        expect(page.get_by_role('switch', name='关键帧')).to_be_checked()
        expect(page.get_by_role('dialog').get_by_text('上旋发球', exact=True)).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.get_by_label('这拍我的感受', exact=True)).to_have_value('第一拍有点急')
        snap('multi-note')
        click('留好这拍，继续选')
        see('1 拍待保存')
        media = page.locator('video').first
        for time, label in [(1.301, '标记起点'), (2.201, '标记终点')]:
            media.evaluate('''async (v, t) => {
              await new Promise(resolve => { v.addEventListener("seeked", resolve, { once: true }); v.currentTime = t })
              await new Promise(requestAnimationFrame)
            }''', time)
            click(label)
        click('开始本机分析')
        expect(page.get_by_role('group', name='原始关键帧 · 6 张')).to_be_visible(timeout=20000)
        click('回到球记')
        click('这拍是反手')
        expect(page.get_by_role('checkbox', name='这拍参与分析')).to_be_checked()
        expect(page.get_by_role('checkbox', name='保留这拍反手')).not_to_be_checked()
        check('保留这拍反手')
        click('留存选项')
        check('另存骨架序列')
        click('训练情境与机位', '对拉', '技术与感受', '标为双反')
        assert len(store()['assets']) == 1
        click('保存', '完成')
        page.reload()
        page.get_by_text('模拟日记 · 第四天两拍', exact=True).first.click()
        before = store()
        fourth = next(r for r in before['reviews'] if r['date'] == '2026-12-04')
        assert len(before['assets']) == 3 and '第一拍有点急' not in str(before['rows'])
        assert fourth['episode']['stroke'] == 'serve' and not fourth['episode']['enabled']
        assert fourth['episode']['feeling'] == '第一拍有点急' and fourth['episode']['coachNote'] == '先等球'
        back = fourth['otherShots'][0]['episode']
        assert back['enabled'] and back['stroke'] == 'backhand' and back['hasSkeleton']
        assert back['frames'][0]['timestampMs'] > fourth['episode']['frames'][-1]['timestampMs']
        assert page.evaluate('document.documentElement.scrollWidth <= 320')
        back_button = page.get_by_role('button', name=re.compile('^双反 · '))
        back_button.click()
        click('查看关键帧')
        visit_lesson('双反', left=False)
        expect(back_button).to_have_attribute('aria-expanded', 'true')
        back_button.click()
        button = page.get_by_role('button', name=re.compile('^上旋发球 · '))
        button.evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('multi-saved')
        button.click()
        # The second click in the same spot must only fold the pictures, not opt into analysis.
        view = btn('查看关键帧')
        view.evaluate("e=>e.scrollIntoView({block:'center'})")
        where = view.bounding_box()
        click('查看关键帧')
        close = btn('收起关键帧')
        expect(close).to_have_attribute('aria-expanded', 'true')
        assert close.bounding_box() == where
        expect(page.locator('img[alt^="2026-12-04 · "]')).to_be_in_viewport()
        page.mouse.click(where['x'] + where['width'] / 2, where['y'] + where['height'] / 2)
        expect(view).to_have_attribute('aria-expanded', 'false')
        expect(page.get_by_role('checkbox', name='这拍参与分析')).not_to_be_checked()
        view.click()
        see('点帧放大')
        expect(page.get_by_role('checkbox', name='这拍参与分析')).not_to_be_checked()
        expect(btn('请教练看这一拍')).to_have_count(0)
        expect(btn('姿态摘要')).to_have_count(0)
        click('删除这拍', '保存', '完成')
        page.get_by_text('模拟日记 · 第四天两拍', exact=True).first.click()
        click('查看关键帧')
        saved_layers()
        click('手腕', '姿态摘要')
        see('持拍侧肘角')
        click('补充情境与机位', '后方')
        check('这拍参与分析')
        replay_only()
        click('保存', '完成')
        final = store()
        fourth = next(r for r in final['reviews'] if r['date'] == '2026-12-04')
        assert fourth['episode']['id'] == back['id'] and not fourth['episode']['enabled']
        assert fourth['episode']['cameraAngle'] == 'rear' and fourth['episode']['context'] == 'rally'
        assert len(final['assets']) == 2 and '第一拍有点急' not in str(final)
        page.reload()
        page.get_by_text('模拟日记 · 第四天两拍', exact=True).first.click()
        click('查看关键帧', '查看留存骨架')
        expect(page.locator('img[alt^="2026-12-04 · "] + svg')).to_be_visible()
        replay_only()
        click('取消编辑')

        # The saved left-handed forehand has no live video URL. Confirm only after re-reading its actual frames.
        stamp(5)
        click('随手记')
        words = '模拟日记 · 第五天左手正手'
        fill('今天打得怎么样？', words)
        analyze(5, left=True, confirm=False)
        check('保留这拍正手')
        visit_lesson('开拍太晚', left=True)
        click('保存', '完成')
        page.reload()
        page.get_by_text(words, exact=True).first.click()
        visibility = page.get_by_role('checkbox', name='关键画面中看得清')
        expect(visibility).to_have_count(0)
        click('查看关键帧', '2026-12-05 · 完成准备 0.867 秒')
        visit_lesson('开拍太晚', left=True)
        expect(page.locator('img[alt^="2026-12-05 · 完成准备"]')).to_be_in_viewport()
        snap('returned-shot')
        click('转体不足')
        expect(visibility).to_have_count(0)
        see('请重新选拍并标记')
        see('正面或前斜')
        expect(btn('按技术卡拟一组')).to_have_count(0)
        click('开拍太晚')
        expect(visibility).to_have_count(2)
        visibility.first.click()
        check('这拍参与分析')
        replay_only()
        check('这拍参与分析')
        expect(visibility).to_have_count(2)
        for box in visibility.all():
            expect(box).not_to_be_checked()
            box.click()
            expect(btn('请教练看这一拍')).to_have_count(0)
            expect(btn('按技术卡拟一组')).to_have_count(0)
        visibility.last.evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('confirm-shot')
        click('保存', '完成')
        renewed = next(r for r in store()['reviews'] if r['date'] == '2026-12-05')
        assert renewed['sourceRevision'] == 2 and renewed['episode']['visibleBall'] and renewed['episode']['visibleRacket']
        assert not renewed.get('plan') and not renewed.get('decision')
        page.reload()
        page.get_by_text(words, exact=True).first.click()
        click('查看关键帧')
        expect(btn('按技术卡拟一组')).to_be_visible()
        click('转体不足')
        see('请重新选拍并标记')
        expect(btn('按技术卡拟一组')).to_have_count(0)
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('开拍太晚')
        click('请教练看这一拍')
        expect(page.get_by_role('checkbox', name='允许本次发送')).not_to_be_checked()
        check('允许本次发送')
        visit_lesson('开拍太晚', left=True)
        click('请教练看这一拍')
        expect(page.get_by_role('checkbox', name='允许本次发送')).not_to_be_checked()
        expect(btn('发送并复查')).to_be_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= 320')
        click('看示范 · 开拍太晚')
        expect(btn('返回录像')).to_be_visible()
        other = context.new_page()
        other.clock.set_fixed_time('2026-12-05T03:00:00Z')
        other.goto(url)
        other.get_by_text(words, exact=True).first.click()
        for name in ('删除这拍', '保存', '完成'):
            other.get_by_role('button', name=name, exact=True).click()
        other.close()
        expect(btn('返回录像')).to_have_count(0)
        click('首页', '继续记录')
        expect(page.get_by_label('今天打得怎么样？', exact=True)).to_have_value(words)
        expect(btn('请教练看这一拍')).to_have_count(0)
        assert calls == [2, 12, 4] and not errors, errors
        print('OK: real local pose on 5 synthetic clips; simulated sends (2, 12, 4 frames), revocation, retest, '
              'uncued draft, distinct rally, correction, deletion, two shots per film, annotations, replay-only, '
              'saved pose layers, left-handed lesson return, saved visibility checks and cross-tab removal')
    except Exception:
        print('errors', errors, 'mock calls', calls, 'screen', page.locator('body').inner_text()[-1150:])
        snap('error')
        raise
    finally:
        browser.close()
