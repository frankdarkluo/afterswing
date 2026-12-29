"""Run a real local Full/VIDEO smoke test, not a test of tennis accuracy.

From the repository root, with ffmpeg and Python Playwright/Chromium installed:
  mkdir -p .review/pose-check
  curl -fsS https://storage.googleapis.com/mediapipe-assets/pose.jpg -o .review/pose-check/pose.jpg
  npm run export
  python3 -m http.server 3200 --bind 127.0.0.1 --directory frontend/dist
  # From another terminal:
  python3 tools/pose-smoke.py http://127.0.0.1:3200/ [.review/pose-check/pose.jpg]

Only the checksum-pinned public test photo is accepted. The videos are generated
in a temporary directory; no personal video, API key or online coach is needed.
"""
import hashlib
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright


url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
host = urlsplit(url)
if (host.scheme != 'http' or host.hostname not in ('127.0.0.1', 'localhost', '::1')
        or host.username or host.password or host.query or host.fragment):
    raise SystemExit('Use a local HTTP export URL without any query or credentials.')
image = Path(sys.argv[2] if len(sys.argv) > 2 else '.review/pose-check/pose.jpg')
if not image.is_file() or hashlib.sha256(image.read_bytes()).hexdigest() != \
        'c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b':
    raise SystemExit('Prepare the official MediaPipe test photo per tools/pose-smoke.py. Do not use personal footage.')


with TemporaryDirectory() as tmp, sync_playwright() as engine:
    for name, transform in [('one', 'scale=640:428'), ('fast', 'scale=320:214'),
                            ('two', 'scale=320:214,split=2[a][b];[a][b]hstack'),
                            ('none', 'scale=320:214,drawbox=color=gray:t=fill')]:
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-loop', '1', '-i', str(image), '-filter_complex', transform,
                        '-r', '120' if name == 'fast' else '30', '-t', '2.2', '-pix_fmt', 'yuv420p',
                        '-c:v', 'libx264', '-threads', '1',
                        str(Path(tmp) / (name + '.mp4'))], check=True)

    browser = engine.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 390, 'height': 844}, locale='zh-CN', service_workers='block')
    page.set_default_timeout(20000)
    errors = []
    resources = []
    offline = False

    def local_only(route):
        request = route.request
        target = urlsplit(request.url)
        if (request.method not in ('GET', 'HEAD') or
                (target.scheme not in ('data', 'blob') and (target.scheme, target.netloc) != (host.scheme, host.netloc))):
            errors.append(f'Unexpected request: {request.method} {target.hostname}')
            return route.abort()
        if '/assets/pose/' in target.path:
            resources.append(target.path)
            if offline and target.path.endswith('.task'):
                return route.abort()
        route.continue_()

    page.context.route('**/*', local_only)
    page.on('pageerror', lambda error: errors.append(str(error)))

    def click(name):
        page.get_by_role('button', name=name, exact=True).click()

    def video(name):
        if name == 'fast':
            # Record the first layout before the separate decoder finishes, even on a fast CPU.
            page.evaluate('''() => {
              const observer = new MutationObserver(() => {
                const start = document.querySelector('dialog[open] [aria-label="开始本机分析"]')
                if (!start) return
                const strip = document.querySelector('dialog[open] [aria-label="录像定位"]')
                window.beforePreview = [start.getBoundingClientRect().top, strip?.children.length,
                  strip?.getAttribute('aria-hidden'), strip?.querySelectorAll('button').length]
                observer.disconnect()
              })
              observer.observe(document.body, {childList:true, subtree:true})
            }''')
        page.locator('input[aria-label="本地视频"]').set_input_files(Path(tmp) / (name + '.mp4'))
        expect(page.get_by_role('dialog', name='这一拍的回放')).to_be_visible()
        expect(page.get_by_role('slider', name='定位这一拍')).to_be_visible()
        if name == 'fast':
            expect(page.get_by_role('group', name='录像定位').get_by_role('button')).to_have_count(4)
            y = page.get_by_role('button', name='开始本机分析').bounding_box()['y']
            assert page.evaluate('window.beforePreview') == [y, 4, 'true', 0]
        expect(page.get_by_role('button', name='前一帧')).to_have_count(0)
        click('慢放速度和逐帧')

    def expect_text(text):
        expect(page.get_by_text(text, exact=False).first).to_be_visible(timeout=20000)

    def seek(t):
        media.evaluate('''async (v, t) => {
            await new Promise(resolve => { v.addEventListener("seeked", resolve, { once: true }); v.currentTime = t })
            await new Promise(requestAnimationFrame)
        }''', t)

    def check_picture(pts):
        dialog = page.get_by_role('dialog', name='这一拍的回放')
        expect(dialog.get_by_text(re.compile(r'^\d+\.\d{2,3} 秒$'))).to_have_count(1)
        expect(dialog.get_by_role('slider', name='定位这一拍')).to_have_attribute('aria-valuetext', f'{pts / 1e6:.3f} 秒')
        expect(page.get_by_role('button', name='前一帧', exact=True).locator('..').get_by_text(
            f'{pts / 1e6:.3f} 秒', exact=True)).to_be_visible()
        assert media.evaluate('v => { const f = new VideoFrame(v); const t = f.timestamp; f.close(); return t }') == pts

    def analyzed(title='原始关键帧 · 6 张'):
        expect(page.get_by_role('group', name=title)).to_be_visible(timeout=20000)
        expect(page.get_by_text('本机用时')).to_have_count(0)
        expect(page.get_by_role('button', name='画面', exact=True)).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('video + svg line')).to_have_count(0)
        # An inline wrist explanation used to move the analysis switch under the knee button.
        knee = page.get_by_role('button', name='膝角', exact=True)
        expect(page.get_by_role('switch', name='关键帧')).to_have_count(0)  # Welcome preview
        target = knee.bounding_box()
        click('手腕')
        assert knee.bounding_box() == target
        page.mouse.click(target['x'] + target['width'] / 2, target['y'] + target['height'] / 2)
        expect(knee).to_have_attribute('aria-pressed', 'true')
        expect(toggle).to_be_checked()
        click('全身')
        click('慢放速度和逐帧')
        expect_text(title)

    def check_lens(side, left=0):
        click('手腕')
        expect_text(side + '手腕轨迹 · 不是拍头轨迹')
        still = page.locator('video + svg image')
        original = page.get_by_role('button', name='回看来球落地 0.800 秒', exact=True).locator('img')
        expect(still).to_have_count(1)
        assert still.get_attribute('href') == original.get_attribute('src')
        assert int(still.get_attribute('x')) == left
        expect(page.get_by_role('button', name='继续播放原片')).to_be_visible()
        trail = page.locator('video + svg polyline').last
        expect(trail).to_have_attribute('points', re.compile(r',\S+ \S+,'))
        assert trail.evaluate('(p, x) => [...p.points].every(v => v.x >= x)', left)
        for layer in ('膝角', '肘角'):
            click(layer)
            expect(page.get_by_role('button', name=layer, exact=True)).to_have_attribute('aria-pressed', 'true')
            reading = page.get_by_text(re.compile(fr'{side}{layer[0]} \d+°'))
            expect(reading).to_be_visible()
            expect_text('二维投影角度，不是评分。')
            # The reading must sit on the actual picture, not in a separate column.
            tag, video = reading.bounding_box(), media.bounding_box()
            for axis, length in (('x', 'width'), ('y', 'height')):
                assert video[axis] <= tag[axis] <= video[axis] + video[length] - tag[length] + 1
            expect(bones).to_have_count(2)
            expect(trail).to_have_count(0)
        click('后一帧')
        expect_text('这帧没有量测')
        expect(still).to_have_count(0)
        expect(page.get_by_text(re.compile(r'[肘膝] \d+°'))).to_have_count(0)
        expect(bones).to_have_count(0)
        click('前一帧')
        check_picture(800000)
        expect(page.get_by_text(re.compile(fr'{side}肘 \d+°'))).to_be_visible()
        click('继续播放原片')
        expect(media).to_have_js_property('paused', False)
        expect(still).to_have_count(0)
        expect(page.get_by_text(re.compile(r'[肘膝] \d+°'))).to_have_count(0)
        click('回看来球落地 0.800 秒')
        check_picture(800000)
        click('全身')
        expect(still).to_have_count(1)
        assert still.get_attribute('href') == original.get_attribute('src')
        click('画面')
        expect(still).to_have_count(0)
        expect(media).to_have_js_property('controls', False)
        expect(page.get_by_role('slider', name='定位这一拍')).to_be_visible()
        click('全身')
        expect(still).to_have_count(1)

    page.goto(url + '?welcome=1')
    click('随手记')
    expect(page.locator('[aria-label="录像定位"]')).to_have_count(0)
    media = page.locator('video').first
    video('fast')
    expect(page.get_by_role('dialog').get_by_text(re.compile('多人.*框选'))).to_have_count(1)
    toggle = page.get_by_role('switch', name='本机分析', exact=True)
    expect(toggle).to_be_checked()
    toggle.click()
    expect(page.get_by_role('button', name='开始本机分析')).to_have_count(0)
    strip = page.get_by_role('group', name='录像定位').get_by_role('button')
    expect(strip).to_have_count(4)
    # All frames of the public fixture show the same non-black picture. A
    # decoded-but-not-yet-presented first frame used to give a black thumbnail.
    assert strip.locator('img').evaluate_all('''async images => {
        await Promise.all(images.map(i => i.decode()))
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const ctx = canvas.getContext('2d')
        return images.every(image => {
            ctx.drawImage(image, 0, 0, 1, 1)
            return ctx.getImageData(0, 0, 1, 1).data.slice(0, 3).some(value => value > 15)
        })
    }''')
    strip.last.click()
    page.wait_for_function("() => { const v=document.querySelector('video');return v.paused && !v.seeking && v.currentTime>2 }")
    page.get_by_role('slider', name='定位这一拍').press('Home')
    page.wait_for_function("() => { const v=document.querySelector('video');return !v.seeking && v.currentTime===0 }")
    toggle.click()
    assert not resources
    seek(0.368)
    click('后一帧')
    expect_text('已核对画面时间戳与帧间隔')
    check_picture(375000)
    click('前一帧')
    check_picture(366667)

    # A thumbnail-only decode failure ends the placeholder without moving the analysis button.
    page.evaluate('''() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function(video, ...args) {
        if (video instanceof HTMLVideoElement && !video.isConnected && video.muted) {
          CanvasRenderingContext2D.prototype.drawImage = draw
          throw Error('No preview')
        }
        return draw.call(this, video, ...args)
      }
    }''')
    page.locator('input[aria-label="本地视频"]').set_input_files(Path(tmp) / 'one.mp4')
    expect_text('预览不可用，请拖动进度条。')
    expect(page.locator('[aria-label="录像定位"]')).to_have_count(0)
    assert page.get_by_role('button', name='开始本机分析').bounding_box()['y'] == page.evaluate('window.beforePreview[0]')
    seek(0.368)
    assert not resources

    # Without WebCodecs the original approximate seek and adjustable fps remain available.
    page.evaluate('() => { window.originalFrame = VideoFrame; window.VideoFrame = undefined }')
    video('one')
    seek(0.368)
    click('0.25×')
    click('后约一帧')
    assert abs(media.evaluate('v => v.currentTime') - 0.401333) < 0.001
    assert media.evaluate('v => v.playbackRate') == 0.25
    page.get_by_role('combobox', name='调整原片帧率').select_option('120')
    expect_text('8.3 毫秒/步')
    click('前约一帧')
    assert abs(media.evaluate('v => v.currentTime') - 0.393) < 0.001
    page.evaluate('() => { window.VideoFrame = window.originalFrame }')

    video('one')
    seek(0.368)
    click('0.25×')
    click('后一帧')
    expect_text('已核对画面时间戳与帧间隔')
    check_picture(400000)
    click('前一帧')
    check_picture(366667)
    click('标记动作阶段')
    click('标记完成准备')
    seek(0.393)
    click('标记来球落地')
    expect_text('请为不同阶段选择不同画面')
    seek(0.832)
    click('标记来球落地')
    assert not resources, 'The model started without an analysis request'
    click('开始本机分析')
    analyzed()
    expect_text('早 0.433 秒')
    assert any(path.endswith('pose_landmarker_full.task') for path in resources)
    bones = page.locator('video + svg line')
    expect(bones.first).to_be_visible()
    click('画面')
    expect(bones).to_have_count(0)
    click('全身')
    click('回看来球落地 0.800 秒')
    expect_text('手标 · 来球落地')
    check_picture(800000)
    check_lens('右')
    print('Full · 1 person:', page.get_by_text('本机用时', exact=False).first.inner_text())
    click('调整范围与标记')
    click('左手持拍')
    click('录像未镜像')
    click('开始本机分析')
    analyzed()
    expect(bones.first).to_be_visible()
    print('Full · mirrored left:', page.get_by_text('本机用时', exact=False).first.inner_text())

    # Demo handedness follows this shot, regardless of recording mirroring.
    # The film remains in its original orientation and the manual toggle still works.
    for button in ('更多回放操作', '和示范对照', '双手反拍'):
        click(button)
    expect(page.get_by_role('button', name='右手示范', exact=True)).to_be_visible()
    assert page.locator('video').evaluate_all("""videos => videos.length === 2 &&
        getComputedStyle(videos[0]).transform === 'none' &&
        new DOMMatrix(getComputedStyle(videos[1]).transform).a === -1""")
    click('右手示范')
    expect(page.get_by_role('button', name='左手示范', exact=True)).to_be_visible()
    click('只看我的录像')
    page.set_viewport_size({'width': 320, 'height': 680})
    page.emulate_media(color_scheme='dark')
    assert page.evaluate('document.documentElement.scrollWidth <= 320')
    click('调整范围与标记')
    expect(page.locator('video + svg image')).to_have_count(0)
    click('重新分析这一拍')
    click('取消分析')
    expect_text('已取消，未保留分析结果。')
    click('开始本机分析')
    video('two')
    click('开始本机分析')
    expect_text('检测到多人')

    # Drag across the black bars on a narrow viewport. Only the right-hand player should survive the crop.
    click('框选球员')
    overlay = page.locator('svg[aria-label="球员选框"]')
    overlay.scroll_into_view_if_needed()
    bounds = overlay.bounding_box()
    x, y = bounds['x'], bounds['y']
    assert not media.evaluate('v => v.controls')
    page.mouse.move(x + bounds['width'] / 2, y + 8)
    page.mouse.down()
    page.mouse.move(x + bounds['width'] + 3, y + bounds['height'] - 8, steps=6)
    page.mouse.up()
    click('微调边界')
    edges = page.get_by_role('slider', name=re.compile('边界$'))
    expect(edges).to_have_count(4)
    assert edges.evaluate_all('els => els.every(e => e.offsetWidth >= 44 && e.offsetHeight >= 44)')
    edge = page.get_by_role('slider', name='左边界')
    left = int(edge.input_value())
    assert abs(left - 320) <= 2, left
    edge.press('ArrowRight')
    expect(edge).to_have_value(str(left + 1))
    edge.press('ArrowLeft')
    click('确认选框')
    expect(overlay).to_have_count(0)
    assert media.evaluate('v => !v.controls && getComputedStyle(v.nextElementSibling).pointerEvents === "none"')
    expect(page.get_by_role('slider', name='定位这一拍')).to_be_visible()
    confined = page.get_by_role('checkbox', name='只分析标记之间')
    expect(confined).to_have_count(0)
    seek(0.368)
    click('标记动作阶段')
    click('标记完成准备')
    seek(0.832)
    click('标记来球落地')
    expect(confined).not_to_be_checked()
    confined.check()
    click('录像未镜像')
    click('左手持拍')
    click('开始本机分析')
    analyzed('框内关键帧 · 5 张')
    stamp = page.get_by_role('button', name='回看来球落地 0.800 秒').locator('img')
    # FFmpeg may preserve a non-square pixel aspect ratio; canvas uses display pixels.
    width, height = media.evaluate('v => [v.videoWidth, v.videoHeight]')
    expect(stamp).to_have_js_property('naturalWidth', width - left)
    expect(stamp).to_have_js_property('naturalHeight', height)
    expect(bones.first).to_be_visible()
    assert bones.evaluate_all("ls => ls.every(l => +l.getAttribute('x1') >= 318 && +l.getAttribute('x2') >= 318)")
    click('回看来球落地 0.800 秒')
    expect_text('手标 · 来球落地')
    check_lens('左', left)
    # The recording's selected hand overrides the profile only in the opened lesson.
    click('回到球记')
    expect(media).to_be_hidden()
    click('这拍是接发')
    click('看示范 · 反手接发')
    expect(page.get_by_role('button', name='恢复右手示范')).to_be_visible()
    expect(page.locator('iframe')).to_have_attribute('src', re.compile(r'[?&]mirror=1(?:&|$)'))
    click('返回录像')
    replay = page.get_by_role('button', name='看回放', exact=True)
    width = replay.bounding_box()['width']
    assert width > page.viewport_size['width'] * .8
    replay.click(position={'x': width - 12, 'y': 22})
    check_picture(800000)
    expect(stamp).to_be_visible()
    expect(bones.first).to_be_visible()
    click('调整范围与标记')
    click('重选球员')
    click('取消框选')
    expect(page.get_by_text('框内关键帧', exact=False)).to_have_count(0)
    expect(bones).to_have_count(0)
    click('恢复全幅')
    click('框选球员')
    click('微调边界')
    page.get_by_role('slider', name='右边界').press('ArrowLeft')
    click('确认选框')
    video('none')
    expect(page.get_by_role('button', name='框选球员', exact=True)).to_be_visible()
    expect(confined).to_have_count(0)
    click('开始本机分析')
    expect_text('没有检测到人')
    offline = True
    video('one')
    click('开始本机分析')
    expect_text('本机姿态模型暂时不可用')
    click('更多回放操作')
    click('标记这一拍')
    expect(page.get_by_label('今天打得怎么样？')).to_have_value('视频 · 0.0 秒')
    page.locator('input[aria-label="本地视频"]').set_input_files(
        {'name': 'corrupt.mp4', 'mimeType': 'video/mp4', 'buffer': b'not video'})
    expect_text('无法播放，请尝试 MP4 格式。')
    click('更多回放操作')
    click('移除视频')
    expect(page.locator('video')).to_have_count(0)
    browser.close()
    assert not errors, errors
    print('OK: local-only playback, marks, worker, person gates, cancel, replace and fallback')
