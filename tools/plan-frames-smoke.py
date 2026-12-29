"""Run the Web pose → handoff → local memory path, without an account or model API.

python3 -B tools/plan-frames-smoke.py [http://127.0.0.1:3294/] [screenshot-directory]
Use only the pinned public photo from tools/pose-smoke.py. The film is synthetic;
its two serve labels and the pasted AI reply are simulated, not pose conclusions.
"""
import base64
import hashlib
import json
from pathlib import Path
import re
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
errors, downloads = [], []
journal = '模拟随手记：今天练了上旋发球。'
feeling, coach = '模拟感受：出手有些急', '模拟教练：先等抛球'
idea = '抛球和启动的节奏可能不一致，下次先核对。'
personal, instruction, hypothesis, summary = '个人感受', '教练反馈', 'AI 假设', '画面摘要（文字）'
send = '复制文字并下载配图'
permission = '已核对，允许本次导出 2 张图'


def local_only(route):
    req = route.request
    dest = urlsplit(req.url)
    if req.method in ('HEAD', 'GET') and (dest.scheme, dest.netloc) == (app.scheme, app.netloc):
        return route.continue_()
    errors.append('Unexpected request: ' + req.method + ' ' + dest.netloc)
    route.abort()


def check_sheet(page, item, internal):
    # A cyan start and yellow end distinguish the approved frames from every
    # other frame. Check the downloaded JPEG pixels, not just its file name.
    assert item.suggested_filename == 'AfterSwing-frames.jpg'
    raw = item.path().read_bytes()
    assert raw.startswith(b'\xff\xd8') and raw.endswith(b'\xff\xd9') and 5000 < len(raw) < 1_000_000
    assert not any(key.encode() in raw for key in internal if len(key) > 7)
    width, height, pixels = page.evaluate('''async url => {
      const img = new Image(); img.src = url; await img.decode()
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
      return [c.width, c.height, [44, 740].map(x => Array.from(ctx.getImageData(x, 36, 1, 1).data.slice(0, 3)))]
    }''', 'data:image/jpeg;base64,' + base64.b64encode(raw).decode())
    assert (width, height) == (1392, 512), (width, height, pixels)
    for color, expected in zip(pixels, [[0, 255, 255], [255, 255, 0]]):
        assert all(abs(a - b) < 20 for a, b in zip(color, expected)), pixels
    print(f'Checked {width} × {height} JPEG ({len(raw)} bytes), approved frames in order', flush=True)


with TemporaryDirectory() as tmp, sync_playwright() as pw:
    film = Path(tmp) / 'synthetic-private-name.mp4'
    filters = ("scale=640:428,setsar=1,drawbox=0:0:32:32:magenta:t=fill,"
               "drawbox=0:0:32:32:cyan:t=fill:enable='lt(t,0.20)',"
               "drawbox=0:0:32:32:yellow:t=fill:enable='between(t,1.13,1.25)'")
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-loop', '1', '-i', str(image), '-vf', filters, '-r', '30',
                    '-t', '2.4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-threads', '1', str(film)], check=True)
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='zh-CN', timezone_id='Asia/Shanghai',
                                  service_workers='block', reduced_motion='reduce')
    context.route('**/*', local_only)
    context.route_web_socket('**/*', lambda socket: (errors.append('Unexpected WebSocket'), socket.close()))
    context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'{app.scheme}://{app.netloc}')

    def open_app():
        p = context.new_page()
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('download', lambda item: downloads.append(item.suggested_filename))
        p.set_default_timeout(8000)
        p.clock.set_fixed_time('2026-12-04T02:00:00Z')
        p.goto(url)
        return p

    page = open_app()

    def btn(name):
        return page.get_by_role('button', name=name, exact=True)

    def click(*names):
        for name in names:
            btn(name).click()

    def box(name):
        return page.get_by_role('checkbox', name=name)

    def field(name):
        return page.get_by_label(name, exact=True)

    def see(text):
        expect(page.get_by_text(text).first).to_be_visible(timeout=20000)

    def snap(name, anchor=None):
        if screens:
            if anchor:
                anchor.evaluate("e => e.scrollIntoView({block: 'center'})")
            page.screenshot(path=screens / (name + '.png'), animations='disabled')

    def store(table):
        return page.evaluate('''async table => {
          const read = req => new Promise((resolve, reject) => {
            req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error)
          })
          const db = await read(indexedDB.open(table === 'exchange' ? 'afterswing-exchange-v1' : 'afterswing-expo'))
          const tx = db.transaction(table).objectStore(table)
          const rows = table === 'exchange' ? JSON.parse(await read(tx.get('local')) || '{"plans":[]}') : await read(tx.getAll())
          db.close(); return rows
        }''', table)

    def training():
        return [row['data'] for row in store('replicas') if 'blocks' in row.get('data', {})]

    def analyze(start, end, enabled):
        for t, label in [(start, '标记起点'), (end, '标记终点')]:
            page.locator('video').first.evaluate('''async (v, t) => {
              await new Promise(resolve => { v.addEventListener('seeked', resolve, {once:true}); v.currentTime = t })
              await new Promise(requestAnimationFrame)
            }''', t)
            click(label)
        click('开始本机分析')
        expect(page.get_by_role('group', name='原始关键帧 · 6 张')).to_be_visible(timeout=20000)
        click('慢放速度和逐帧')
        see('原始关键帧 · 6 张')
        see('帧姿态推理共')
        click('回到球记', '这拍是发球')
        expect(box('保留这拍发球')).not_to_be_checked()
        box('保留这拍发球').click()
        click('训练情境与机位', '自练', '侧面', '训练情境与机位', '技术与感受', '标为上旋发球')
        field('这拍我的感受').fill(feeling if enabled else '仅回看：另一拍的感受')
        field('这拍教练的说法').fill(coach if enabled else '仅回看：另一拍的反馈')
        expect(box('这拍参与分析')).to_be_checked()
        if not enabled:
            box('这拍参与分析').click()

    def preview():
        expect(btn('预览训练包')).to_have_text('预览')
        click('预览训练包')
        dialog = page.get_by_role('dialog')
        expect(dialog).not_to_contain_text('进界率选记')
        expect(dialog).not_to_contain_text('图片可能含')
        click('查看原文')
        text = field('训练包全文').input_value()
        assert all(key not in text for key in internal)
        assert not re.search(r'\b[0-9a-f]{64}\b|\b[0-9a-f]{8}-[0-9a-f-]{27,}\b', text, re.I)
        task, draft = [json.loads(chunk) for chunk in text.split('\n\n') if chunk.startswith('{')]
        assert [t['focus'] for t in task['task']] == ['上旋发球'] and task['task'][0]['situation'] == '自练'
        assert [x['focus'] for x in draft['exercises']] == ['上旋发球']
        assert draft['exercises'][0]['successCriteria'] == '发入对应发球区'
        evidence = task.get('memory', {}).get('evidence', [])
        images = sum(e['type'] == '另附关键帧' for e in evidence)
        # Inspect the expanded tools, not the collapsed section where every
        # download is hidden. Text-only download must not skip image approval.
        expect(btn('下载训练包')).to_have_count(0 if images else 1)
        click('收起原文')
        summary = []
        if len(evidence) > images:
            summary.append(f'{len(evidence) - images} 条')
        if images:
            summary.append(f'{images} 张图')
        row = btn('查看原文')
        expect(row).to_contain_text(' · '.join(summary) if summary else '仅技术卡和初稿')
        for redundant in ('不带图', '0 条', '0 张图', '条文字'):
            expect(row).not_to_contain_text(redundant)
        return text, evidence

    def default_choices():
        for label in ('同项训练', personal, instruction, hypothesis, summary):
            expect(box(label)).not_to_be_checked()
        expect(btn('清空选图')).to_have_count(0)
        expect(btn('关键帧')).to_have_text('关键帧')

    def pick_frames(capture=False):
        click('关键帧')
        available = btn(re.compile('^2026-12-04 · 上旋发球 · '))
        expect(available).to_have_count(1)
        expect(available).to_have_accessible_name(shot_label)
        available.click()
        expect(box(re.compile('^选择.*秒$'))).to_have_count(6)
        for phase in ('起点', '终点'):
            target = box('选择' + phase)
            expect(target).not_to_be_checked()
            target.press('Space') if phase == '起点' else target.click()
            expect(target).to_be_checked()
        if capture:
            expect(btn('关键帧')).to_contain_text('2 张')
            snap('02-pick', box('选择终点'))
        text, evidence = preview()
        frames = [e['text'] for e in evidence if e['type'] == '另附关键帧']
        assert len(frames) == 2 and '起点' in frames[0] and '终点' in frames[1]
        for frame, caption in zip(frames, ('起点 0.10 秒', '终点 1.20 秒')):
            expect(page.get_by_label(frame, exact=True)).to_be_visible()
            expect(page.get_by_text(caption, exact=True)).to_be_visible()
            expect(page.get_by_role('dialog')).not_to_contain_text(frame)
        if capture:
            for w, h in [(320, 680), (390, 844)]:
                page.set_viewport_size({'width': w, 'height': h})
                for theme in ('dark', 'light'):
                    page.emulate_media(color_scheme=theme)
                    expect(page.get_by_role('dialog')).to_have_count(1)
                    for target in (btn('查看原文'), box(permission), btn(send)):
                        expect(target).to_be_in_viewport(ratio=1)
                        bounds = target.bounding_box()
                        assert bounds['height'] >= 44 and bounds['width'] >= 44, bounds
                    snap(f'03-images-{w}-{theme}', page.get_by_text('起点 0.10 秒', exact=True))
            snap('03-images')
        expect(box(permission)).not_to_be_checked()
        expect(box(permission)).to_be_in_viewport(ratio=1)
        expect(btn(send)).to_be_in_viewport(ratio=1)
        expect(btn(send)).to_be_disabled()
        box(permission).press('Space')
        expect(btn(send)).to_be_enabled()
        return text, evidence

    def edit_original(action):
        other.bring_to_front()
        other.get_by_text(journal, exact=True).first.click()
        other.get_by_role('button', name=re.compile('^上旋发球 · ')).first.click()
        if action == 'delete':
            other.get_by_role('button', name='删除这拍', exact=True).click()
        else:
            toggle = other.get_by_role('checkbox', name='这拍参与分析')
            expect(toggle).to_be_checked(checked=action == 'disable')
            toggle.click()
        for name in ('保存', '完成'):
            other.get_by_role('button', name=name, exact=True).click()
        page.bring_to_front()

    def excluded():
        see('依据或授权已变化')
        expect(btn(send)).to_have_count(0)
        expect(field('训练包全文')).to_have_count(0)
        expect(page.get_by_role('dialog').locator('img')).to_have_count(0)
        snap('06-stale')
        click('修改分享内容', '清空选图', '关键帧')
        see('暂无匹配画面')
        click('返回初稿', '练习选项', '我的记忆')
        see('原画面不可用，已停止引用')
        expect(btn('查看关联画面')).to_have_count(0)
        expect(page.get_by_text(idea, exact=True)).to_have_count(0)
        snap('07-stopped')
        click('返回初稿', '手动分享给 AI')
        default_choices()
        for label in (personal, instruction, hypothesis, summary):
            box(label).click()
        text, evidence = preview()
        assert not evidence and all(s not in text for s in (idea, feeling, coach))
        assert downloads == ['AfterSwing-frames.jpg'] and page.evaluate('navigator.clipboard.readText()') == 'not copied'
        assert store('exchange') == saved and training() == initial

    try:
        click('随手记')
        field('今天打得怎么样？').fill(journal)
        page.locator('input[aria-label="本地视频"]').set_input_files(film)
        click('慢放速度和逐帧')
        analyze(0.101, 1.201, True)
        click('留好这拍，继续选')
        see('1 拍待保存')
        analyze(1.301, 2.201, False)
        snap('01-replay-only', box('这拍参与分析'))
        click('保存', '完成')
        initial = training()
        assert len(initial) == 1 and initial[0]['text'] == journal
        row, = store('reviews')
        active, inactive = row['episode'], row['otherShots'][0]['episode']
        assert active['enabled'] and not inactive['enabled'] and active['videoFingerprint'] == inactive['videoFingerprint']
        assert active['frames'][-1]['timestampMs'] < inactive['frames'][0]['timestampMs']
        assert all(s['stroke'] == 'serve' and s['focus'] == '上旋发球' and s['quality']['usable'] for s in (active, inactive))
        shot_label = f"2026-12-04 · 上旋发球 · {active['frames'][0]['timestampMs']/1000:.2f} 秒"
        internal = [film.name, journal, '仅回看：', 'cardId', 'frameId', 'trainingId', 'shotId', 'evidenceKey', 'ownerScope',
                    'videoFingerprint', 'landmarks', 'data:image', active['id'], inactive['id'], active['trainingId'],
                    active['videoFingerprint'], *(f['id'] for f in active['frames'] + inactive['frames'])]
        click('教练', '安排训练', '训练重点', '清空', '上旋发球', '完成选择', '手动分享给 AI', '开启本机记忆')
        default_choices()
        snap('02-choices')
        text, evidence = preview()
        assert not evidence and feeling not in text and coach not in text
        expect(btn('复制训练包')).to_be_enabled()
        click('修改分享内容')
        box(personal).click()
        text, evidence = preview()
        assert not evidence and feeling not in text and coach not in text
        click('修改分享内容')
        expect(box(personal)).to_be_checked()
        box(personal).click()
        box(summary).click()
        text, evidence = preview()
        assert [e['type'] for e in evidence] == ['姿态摘要'] and feeling not in text and coach not in text
        click('修改分享内容')
        box(instruction).click()
        text, evidence = preview()
        assert [e['type'] for e in evidence] == ['姿态摘要', '教练反馈（本人转述）']
        assert coach in text and feeling not in text
        click('修改分享内容')
        box(instruction).click()
        box(personal).click()
        text, evidence = preview()
        assert [e['type'] for e in evidence] == ['姿态摘要', '个人感受']
        assert feeling in text and coach not in text
        click('修改分享内容')
        box(instruction).click()
        text, evidence = preview()
        assert feeling in text and coach in text and '姿态摘要' in {e['type'] for e in evidence}
        expect(btn(send)).to_have_count(0)
        snap('summary-with-notes')
        click('修改分享内容', '返回初稿', '手动分享给 AI')
        default_choices()
        text, evidence = pick_frames(capture=True)
        assert [e['type'] for e in evidence] == ['另附关键帧', '另附关键帧'] and feeling not in text and coach not in text
        assert not downloads and not store('exchange').get('pending')
        # Revisiting the preview keeps the selected frames but not the approval.
        click('修改分享内容')
        expect(btn('关键帧')).to_contain_text('2 张')
        assert preview() == (text, evidence)
        expect(btn(send)).to_be_disabled()
        expect(box(permission)).not_to_be_checked()
        box(permission).click()
        expect(btn(send)).to_be_enabled()
        snap('03-preview', box(permission))
        # Rendered IDs would not appear as plain bytes in the JPEG. Observe
        # the captions while letting the browser draw the actual sheet.
        page.evaluate('''() => {
          window.sheetCaptions = []
          const draw = CanvasRenderingContext2D.prototype.fillText
          CanvasRenderingContext2D.prototype.fillText = function (...args) {
            if (this.canvas.width === 1392) window.sheetCaptions.push(args[0])
            return draw.apply(this, args)
          }
        }''')
        with page.expect_download() as downloaded:
            click(send)
        see('文字已复制')
        assert page.evaluate('navigator.clipboard.readText()') == text
        assert page.evaluate('window.sheetCaptions') == [e['text'] for e in evidence]
        pending = store('exchange')['pending']
        assert pending['notes'] == [] and not pending['practice'] and not pending['visual'] and not pending['profile']
        check_sheet(page, downloaded.value, internal + [pending['requestId'], pending['fingerprint']])
        assert pending['images'] == [{'shotId': active['id'], 'frameId': active['frames'][i]['id']} for i in (0, -1)]
        assert not any(s in str(pending) for s in ('imageDataUrl', feeling, coach, 'landmarks'))
        reply = {'memory': [{'type': 'AI 假设', 'focus': '上旋发球', 'text': idea}]}
        field('粘贴 AI 计划').fill(json.dumps(reply, ensure_ascii=False))
        click('预览计划')
        expect(btn('请选择要保留的内容')).to_be_disabled()
        click('这次提供的材料')
        expect(page.get_by_text('2 张图', exact=True)).to_be_visible()
        click('这次提供的材料')
        box('仅作为 AI 假设保留').click()
        expect(btn('仅保存 1 条记忆')).to_be_enabled()
        click('关联这一拍')
        expect(btn(re.compile('^选这拍 · '))).to_have_count(1)
        expect(btn(re.compile('^查看.*秒$'))).to_have_count(6)
        snap('04-select-shot', btn('关联这一拍'))
        btn(re.compile('^查看起点')).click()
        snap('04-link', btn('选这拍 · ' + shot_label))
        click('选这拍 · ' + shot_label)
        see('本人关联 · ' + shot_label)
        assert not store('exchange').get('memories')
        click('仅保存 1 条记忆')
        see('已保存 1 条记忆')
        saved = store('exchange')
        note, = saved['memories']
        assert not saved['plans'] and 'pending' not in saved and note['shotId'] == active['id']
        assert all(note[k] == v for k, v in reply['memory'][0].items()) and training() == initial
        click('查看关联画面')
        expect(btn(re.compile('^查看.*秒$'))).to_have_count(6)
        snap('05-saved')
        click('返回初稿', '手动分享给 AI')
        default_choices()
        box(hypothesis).click()
        text, evidence = preview()
        assert not evidence and all(s not in text for s in (idea, feeling, coach))
        click('修改分享内容')
        box(summary).click()
        text, evidence = preview()
        assert [e['type'] for e in evidence] == ['姿态摘要', 'AI 假设（待核对）']
        assert idea in text and feeling not in text and coach not in text
        click('修改分享内容')
        box(personal).click()
        box(instruction).click()
        text, evidence = pick_frames()
        assert idea in text and feeling in text and coach in text
        click('查看原文')
        expect(field('训练包全文')).to_have_value(text)
        page.evaluate("navigator.clipboard.writeText('not copied')")
        other = open_app()
        edit_original('disable')
        excluded()
        # Re-enable, then remove the linked shot entirely. The other shot
        # moves into the first storage slot but must not inherit the link.
        click('修改分享内容', '返回初稿', '练习选项', '我的记忆')
        edit_original('enable')
        see(idea)
        click('返回初稿', '手动分享给 AI')
        default_choices()
        pick_frames()
        edit_original('delete')
        excluded()
        remaining, = store('reviews')
        assert remaining['episode']['id'] == inactive['id'] and not remaining.get('otherShots')
        assert not errors, errors
        print('OK: two real local pose inferences on one synthetic film, separate text/image consents, two approved '
              'JPEG frames, explicit local link, cross-tab disable/delete and unchanged journal')
    except Exception:
        print('Errors:', errors, 'downloads:', downloads, 'screen:', page.locator('body').inner_text()[-1050:])
        snap('error')
        raise
    finally:
        browser.close()
