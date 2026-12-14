"""Run against the local Expo export. Use an isolated browser context."""
import shutil
import sys
from urllib.parse import urljoin
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 390, 'height': 844}, locale='zh-CN')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def click(text):
        page.get_by_role('button', name=text, exact=True).click()

    def field(name):
        return page.get_by_label(name, exact=True)

    url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3100/'
    page.goto(url)
    expect(page.get_by_text('今天打得怎么样？')).to_be_visible()
    assert not page.locator('#editions').count()
    click('＋')
    click('取消')
    click('看动作示范')
    click('正手')
    click('拍头掉得早')
    page.wait_for_function("document.querySelector('video')?.readyState >= 1")
    click('切换左手示范')
    assert 'mirror=1' in page.get_by_role('link', name='打开 3D 动作').get_attribute('href')
    click('恢复右手示范')
    with page.expect_popup() as opened:
        page.get_by_role("link", name='打开 3D 动作').click()
    viewer = opened.value
    viewer.locator('#pick').wait_for(state='attached')
    viewer.close()
    click('今天')
    click('写第一篇网球笔记')
    # Simulate the browser recognition result. Never send audio while testing.
    page.evaluate('''() => {
        window.SpeechRecognition = class {
            start() {
                setTimeout(() => {
                    this.onresult({results: [[{transcript: '今天练了半小时'}]]})
                    this.onend()
                }, 10)
            }
        }
    }''')
    page.once('dialog', lambda dialog: dialog.accept())
    click('语音输入')
    expect(field('今天打得怎么样？')).to_have_value('今天练了半小时')
    page.context.set_offline(True)
    field('今天打得怎么样？').fill('今天练了一个半小时，正手老下网。')
    expect(field('时长（分钟）')).to_have_value('90')
    click('＋ 记一组')
    field('球数').fill('10')
    field('进球').fill('11')
    click('保存')
    expect(page.get_by_text('进球数不能超过球数')).to_be_visible()
    field('进球').fill('7')
    click('技术、练习方式与感受')
    click('喂球')
    click('复制上一组')
    click('复制上一组')
    click('保存')
    expect(page.get_by_text('3 组 · 30 球', exact=False)).to_be_visible()
    page.context.set_offline(False)
    page.reload()
    click('日历')
    expect(page.get_by_text('本月 1 次 · 已记 90 分钟 · 30 球')).to_be_visible()
    click('我的')
    # C2 keeps the profile page intentionally light. Weekly hit-rate statistics
    # belong outside “我的”; verify the compact reading state instead.
    expect(page.get_by_text('NTRP 待补充 · 球龄待补充 · 持拍手待补充 · 反拍待补充', exact=True)).to_be_visible()
    expect(page.get_by_text('当前目标', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='编辑资料', exact=True)).to_be_visible()
    expect(page.get_by_text('21 / 30', exact=False)).to_have_count(0)
    click('教练')
    field('我刚学两个月，正手老下网怎么办？').fill('正手老下网怎么办？')
    click('发送')
    expect(page.get_by_text('过网留一点余地', exact=True)).to_be_visible()
    click('看技术难点')
    expect(page.get_by_text('常见误区', exact=True)).to_be_visible()
    click('问教练')
    click('没帮助')
    expect(page.get_by_text('已保存在本机')).to_be_visible()
    field('我刚学两个月，正手老下网怎么办？').fill('主要在快速对拉时')
    click('发送')
    expect(page.get_by_text('落地前架好拍', exact=True)).to_be_visible()
    click('今天')
    page.get_by_text('今天练了一个半小时，正手老下网。').click()
    click('删除记录')
    click('确认删除此记录')
    expect(page.get_by_text('还没有记录。')).to_be_visible()
    # Pick a real local video and save the selected moment without uploading media.
    sent = []
    page.on("request", lambda req: sent.append(req.method) if req.method not in ("GET", "HEAD") else None)
    with page.expect_file_chooser() as picker:
        click("选择视频")
    picker.value.set_files("docs/design/v3/flat/fh.flat-light.mp4")
    page.wait_for_function("document.querySelector('video')?.readyState >= 2")
    page.locator('video').evaluate("(v) => {v.currentTime=1.2}")
    page.wait_for_function("!document.querySelector('video').seeking")
    click("标记这一拍")
    expect(field("今天打得怎么样？")).to_have_value("视频 · 1.2 秒　")
    click("保存")
    expect(page.get_by_text("已保存在本机", exact=True)).to_be_visible()
    expect(page.get_by_text("视频 · 1.2 秒")).to_be_visible()
    page.reload()
    expect(page.get_by_text("视频 · 1.2 秒")).to_be_visible()
    assert not sent, sent
    page.goto(url + '?welcome=1')
    click('写第一篇网球笔记')
    field('今天打得怎么样？').fill('体验数据')
    click('保存')
    expect(page.get_by_text("体验记录，刷新后清空", exact=True)).to_be_visible()
    expect(page.get_by_text('体验数据', exact=True)).to_be_visible()
    page.goto(url)
    expect(page.get_by_text('视频 · 1.2 秒')).to_be_visible()
    expect(page.get_by_text('体验数据', exact=True)).to_have_count(0)
    sample = 'sample.html' if url.endswith('prototype.html') else 'docs/design/v3/sample.html'
    page.goto(urljoin(url, sample + '#today'))
    page.locator('#phone .screen').first.wait_for(state='attached')
    print("First run, isolated preview, video annotation, V3 archive, technique and motion links passed")
    assert not errors, errors
    print('Expo Web: offline edits, validation, copy, reload, stats, coach and deletion passed')
    browser.close()
