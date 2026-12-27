"""Synthetic, local-only exercise of the user-visible shot → retest → correction → removal path.

See tools/pose-smoke.py for the checksum-pinned public photo and local export setup.
The fixture is not a tennis stroke. All interpretations and exercise counts below are simulated.
"""
import hashlib
import json
from pathlib import Path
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

    def analyze(day):
        page.locator('input[aria-label="本地视频"]').set_input_files(video(day))
        click('慢放与姿态分析', '标记动作阶段')
        media = page.locator('video').first
        for time, label in [(0.101, '标记起点'), (0.401, '标记来球落地'), (0.868, '标记完成准备'), (1.201, '标记终点')]:
            media.evaluate('''async (v, t) => {
              await new Promise(resolve => { v.addEventListener("seeked", resolve, { once: true }); v.currentTime = t })
              await new Promise(requestAnimationFrame)
            }''', time)
            click(label)
        click('开始本机分析')
        see('原始关键帧 · 6 张')
        see('帧姿态推理共')
        print(page.get_by_text('本机用时').first.inner_text(), flush=True)
        # An unlabelled, serve or return clip must not inherit a forehand interpretation or permissions.
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('这拍是底线正手')
        check('在本机保留这拍正手')
        click('这拍是发球')
        expect(btn('看示范 · 上旋发球')).to_be_visible()
        expect(page.get_by_role('checkbox', name='在本机保留这拍正手')).to_have_count(0)
        expect(btn('请教练看这一拍')).to_have_count(0)
        click('这拍是底线正手')
        expect(page.get_by_role('checkbox', name='在本机保留这拍正手')).not_to_be_checked()
        click('定点喂球', '后方')
        check('关键画面中看得清球拍')
        page.get_by_role('checkbox', name='关键画面中看得清球', exact=True).click()

    def simulate(history=False, extras=False):
        click('请教练看这一拍')
        fill('这次想问什么', '这拍正手准备是不是偏晚？')
        expect(btn('发送并复查')).to_be_disabled()
        expect(btn('核对发送画面 · 2 张')).to_be_visible()
        if extras:
            check('仅这一次')
            check('也发送前后画面')
            expect(btn('发送并复查')).to_be_disabled()
        if history:
            check('另发')
        preview = f'核对发送画面 · {(6 if extras else 2) * (2 if history else 1)} 张'
        click(preview)
        expect(btn(preview)).to_have_attribute('aria-expanded', 'true')
        click(preview)
        check('仅这一次')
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
        page.locator('video').first.evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('pose')
        check('保存笔记时')
        check('另存本机骨架序列')
        simulate()
        click('这拍支持假设')
        btn('这拍支持假设').evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('review')
        click('加入下次计划')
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
        fill('实际总球数', '20')
        fill('达标球数', '13')
        click('有帮助')
        check('来球、机位')
        analyze(2)
        check('保存笔记时')
        click('对拉')
        see('更早且同条件 · 0 条')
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
        click('查看留存骨架')
        page.get_by_text('只并排同一手标阶段').first.evaluate("e=>e.scrollIntoView({block:'center'})")
        snap('compare')
        assert calls == [2]
        click('请教练看这一拍')
        fill('这次想问什么', '不要发历史画面，只发今天的')
        check('另发')
        check('仅这一次')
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
        expect(btn('这条判断不对')).to_have_count(0)
        expect(btn('加入下次计划')).to_have_count(0)
        expect(btn('调整计划')).to_have_count(0)
        change_memory()
        see('更早且同条件 · 1 条')
        expect(btn('这条判断不对')).to_have_count(0)
        expect(btn('调整计划')).to_have_count(0)
        click('对照历史画面', '2026-12-01 · 6 帧')
        simulate(True)
        click('保存')
        see('多达标 5 球，达标率高 25 个百分点')
        snap('result')
        second = store()
        assert len(second['assets']) == 2 and sum(a['bones'] for a in second['assets']) == 1
        assert sorted(r['decision']['assessment'] for r in second['reviews']) == ['open', 'support']
        click('查看结果与复测计划', '无提示复测')
        see('无提示复测 · 可修改')
        expect(page.get_by_label('组数', exact=True)).to_have_value('1')
        expect(page.get_by_label('基线总球数', exact=True)).to_have_count(0)
        click('放弃这次调整', '查看本机关键帧')
        see('这条复核引用了历史画面')
        # This time the plan is based on a saved comparison, not a fresh answer.
        click('对照历史画面', '2026-12-01 · 6 帧', '加入下次计划', '采纳下次计划')
        see('下次计划 · 点顶部保存后生效')
        change_memory()
        see('尚未开启本机记忆')
        expect(btn('调整计划')).to_have_count(0)
        change_memory()
        see('更早且同条件 · 1 条')
        expect(btn('调整计划')).to_have_count(0)
        click('取消编辑', '教练')
        fill('问教练或补充…', '我的正手固定喂球已经好很多了，但是和朋友快速对拉时还是来不及。')
        click('发送')
        see('定点喂球和快速对拉不能直接比较')
        see('多达标 5 球')
        snap('transfer')
        click('首页')
        page.get_by_text('模拟日记 · 第二天更从容', exact=True).first.click()
        click('查看本机关键帧')
        click('转体不足')
        expect(btn('这条判断不对')).to_have_count(0)
        click('开拍太晚', '这条判断不对')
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
        see('更早且同条件 · 0 条')
        snap('rally')
        click('保存', '完成')
        third = store()
        assert len(third['rows']) == 3 and third['assets'] == second['assets']
        assert all(r['date'] != '2026-12-03' for r in third['reviews'])
        click('日历', '正手复盘与计划', '2026-12-01', '删除本机视觉证据')
        see('点顶部「保存」后删除画面')
        snap('delete')
        click('保存')
        expect(btn('正手复盘与计划')).to_be_visible()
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
        assert calls == [2, 12, 4] and not errors, errors
        print('OK: real local pose on 3 synthetic clips; simulated sends (2, 12, 4 frames), revocation, retest, '
              'uncued draft, distinct rally, correction, no-save, deletion and local recall')
    except Exception:
        print('errors', errors, 'mock calls', calls, 'screen', page.locator('body').inner_text()[-1150:])
        snap('error')
        raise
    finally:
        browser.close()
