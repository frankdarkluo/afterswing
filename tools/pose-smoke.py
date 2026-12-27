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
        page.locator('input[aria-label="本地视频"]').set_input_files(Path(tmp) / (name + '.mp4'))
        click('慢放与姿态分析')

    def expect_text(text):
        expect(page.get_by_text(text, exact=False).first).to_be_visible(timeout=20000)

    def seek(t):
        media.evaluate('''async (v, t) => {
            await new Promise(resolve => { v.addEventListener("seeked", resolve, { once: true }); v.currentTime = t })
            await new Promise(requestAnimationFrame)
        }''', t)

    def check_picture(pts):
        expect_text(f'{pts / 1e6:.3f} 秒')
        assert media.evaluate('v => { const f = new VideoFrame(v); const t = f.timestamp; f.close(); return t }') == pts

    page.goto(url + '?welcome=1')
    click('随手记')
    media = page.locator('video').first
    video('fast')
    seek(0.368)
    click('后一帧')
    expect_text('已核对画面时间戳与帧间隔')
    check_picture(375000)
    click('前一帧')
    check_picture(366667)

    # Without WebCodecs the original approximate seek and adjustable fps remain available.
    page.evaluate('() => { window.originalFrame = VideoFrame; window.VideoFrame = undefined }')
    video('one')
    seek(0.368)
    click('0.25×')
    click('后约一帧')
    assert abs(media.evaluate('v => v.currentTime') - 0.401333) < 0.001
    assert media.evaluate('v => v.playbackRate') == 0.25
    click('调整原片帧率')
    sheet = page.get_by_role('dialog')
    sheet.get_by_role('spinbutton', name='原片帧率').press('End')
    sheet.get_by_role('button', name='完成', exact=True).click()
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
    expect_text('原始关键帧 · 6 张')
    expect_text('早 0.433 秒')
    assert any(path.endswith('pose_landmarker_full.task') for path in resources)
    bones = page.locator('video + svg line')
    expect(bones.first).to_be_visible()
    click('隐藏骨架')
    expect(bones).to_have_count(0)
    click('显示骨架')
    click('回看来球落地 0.800 秒')
    expect_text('手标 · 来球落地')
    check_picture(800000)
    print('Full · 1 person:', page.get_by_text('本机用时', exact=False).first.inner_text())
    click('调整范围与标记')
    click('左手持拍')
    click('录像未镜像')
    click('开始本机分析')
    expect_text('原始关键帧 · 6 张')
    expect(bones.first).to_be_visible()
    print('Full · mirrored left:', page.get_by_text('本机用时', exact=False).first.inner_text())

    page.set_viewport_size({'width': 320, 'height': 680})
    page.emulate_media(color_scheme='dark')
    assert page.evaluate('document.documentElement.scrollWidth <= 320')
    click('调整范围与标记')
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
    edge = page.get_by_role('slider', name='左边界')
    left = int(edge.input_value())
    assert abs(left - 320) <= 2, left
    edge.press('ArrowRight')
    expect(edge).to_have_value(str(left + 1))
    edge.press('ArrowLeft')
    click('确认选框')
    expect(overlay).to_have_count(0)
    assert media.evaluate('v => v.controls && getComputedStyle(v.nextElementSibling).pointerEvents === "none"')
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
    expect_text('框内关键帧 · 5 张')
    stamp = page.get_by_role('button', name='回看来球落地 0.800 秒').locator('img')
    # FFmpeg may preserve a non-square pixel aspect ratio; canvas uses display pixels.
    width, height = media.evaluate('v => [v.videoWidth, v.videoHeight]')
    expect(stamp).to_have_js_property('naturalWidth', width - left)
    expect(stamp).to_have_js_property('naturalHeight', height)
    expect(bones.first).to_be_visible()
    assert bones.evaluate_all("ls => ls.every(l => +l.getAttribute('x1') >= 318 && +l.getAttribute('x2') >= 318)")
    # The recording's selected hand overrides the profile only in the opened lesson.
    click('这拍是接发')
    click('看示范 · 反手接发')
    expect(page.get_by_role('button', name='恢复右手示范')).to_be_visible()
    expect(page.locator('iframe')).to_have_attribute('src', re.compile(r'[?&]mirror=1(?:&|$)'))
    click('返回录像')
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
    click('标记这一拍')
    expect(page.get_by_label('今天打得怎么样？')).to_have_value('视频 · 0.0 秒')
    page.locator('input[aria-label="本地视频"]').set_input_files(
        {'name': 'corrupt.mp4', 'mimeType': 'video/mp4', 'buffer': b'not video'})
    expect_text('无法播放，请尝试 MP4 格式。')
    click('移除视频')
    expect(page.locator('video')).to_have_count(0)
    browser.close()
    assert not errors, errors
    print('OK: local-only playback, marks, worker, person gates, cancel, replace and fallback')
