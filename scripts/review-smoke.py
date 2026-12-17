"""Exercise local-only training review and synchronised playback against an Expo web export."""
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3200/'
with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':390,'height':844},locale='zh-CN',timezone_id='Asia/Shanghai')
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('request',lambda req:errors.append(req.method) if req.method not in ('GET','HEAD') else None)
    page.on('response',lambda res:errors.append(res.url) if res.status>=400 else None)
    def click(s):
        page.get_by_role('button', name=s, exact=True).click()
    def text(s):
        return page.get_by_text(s, exact=True)
    def field(s):
        return page.get_by_label(s,exact=True)
    page.clock.set_fixed_time('2026-12-15T04:00:00Z')
    page.goto(url+'?welcome=1&section=drill')
    expect(text('上场试一试')).to_be_visible()
    seen=set()
    for i in range(48):
        if i == 24:
            page.emulate_media(color_scheme='dark')
            page.set_viewport_size({'width':320,'height':680})
        heading = page.get_by_role('button',name='看动作拆解',exact=True).locator('../..').locator(':scope > [role=button]').first
        title = heading.get_attribute('aria-label')
        assert title and title not in seen, title
        seen.add(title)
        heading.click()
        dialog = page.get_by_role('dialog')
        if title != '落地前转好肩':
            expect(dialog.get_by_text(title, exact=True).first).to_be_visible()
        else:
            expect(dialog.get_by_text('想象胸前有盏手电筒')).to_be_visible()
        click('关闭学习页')
        click('换一换')
    page.set_viewport_size({'width':390,'height':844})
    page.emulate_media(color_scheme='light')
    print('OK: 48 different practices, on-court diagram and sheet links in both themes')
    page.goto(url)
    click('选择首页内容')
    click('上场试一试')
    click('换个练法')
    expect(text('斜线过河')).to_be_visible()
    click('看动作拆解')
    click('记作下次重点')
    page.reload()
    click('下次重点 · 正手对拉更稳')
    expect(page.get_by_role('dialog').get_by_text('斜线过河')).to_be_visible()
    click('记下这次练习')
    expect(text('练习 · 斜线过河')).to_be_visible()
    field('今天打得怎么样？').fill('第一拍还是短了。')
    click('更多信息')
    field('日期').fill('2026-12-08')
    click('保存')
    click('日历')
    click('再记一次这个练习')
    field('今天打得怎么样？').fill('这次连着打深了三球。')
    click('保存')
    click('日历')
    expect(text('这次有什么不同？')).to_be_visible()
    expect(text('第一拍还是短了。')).to_be_visible()
    click('有帮助')
    expect(text('已更新练习反馈')).to_be_visible()
    page.reload()
    click('日历')
    click('上周')
    expect(text('这次有什么不同？')).to_have_count(0)
    click('下周')
    expect(text('这次有什么不同？')).to_be_visible()
    click('再看练习')
    expect(page.get_by_role('dialog').get_by_text('斜线过河')).to_be_visible()
    click('关闭学习页')
    click('展开整月')
    click('2026-12-08，1条记录')
    click('查看原记录')
    click('删除记录')
    click('确认删除此记录')
    click('日历')
    expect(text('这次有什么不同？')).to_have_count(0)
    expect(text('这次连着打深了三球。')).to_be_visible()
    print('OK: Switch and retain a drill, compare two training days, respond and remove a source')
    page.goto(url+'?welcome=1&section=calendar')
    expect(text('训练示例 · 不存入日历')).to_be_visible()
    click('没帮助')
    click('退出示例')
    expect(text('还没有记录。')).to_be_visible()
    click('＋')
    with page.expect_file_chooser() as picker:
        click('选择视频')
    picker.value.set_files('docs/design/v3/flat/fh.flat-light.mp4')
    page.wait_for_function("document.querySelector('video')?.readyState >= 2")
    page.locator('video').evaluate('(v) => {v.currentTime=1.2}')
    page.wait_for_function("!document.querySelector('video').seeking")
    click('和示范对照')
    click('正手上旋')
    def aligned(at):
        page.wait_for_function("""(t) => {
            const [v, ref] = document.querySelectorAll('video')
            return v && ref && !v.seeking && !ref.seeking &&
              Math.abs(v.currentTime - t) < .03 && Math.abs(ref.currentTime - ref.duration*.62) < .03
        }""",arg=at)
    aligned(1.2)
    click('同步慢放 · 0.5×')
    page.wait_for_function("""() => {
        const [a,b]=document.querySelectorAll('video')
        return a.currentTime>.1 && !a.paused && !b.paused && a.playbackRate===.5 && b.playbackRate===.5 &&
          Math.abs(b.currentTime-a.currentTime-(b.duration*.62-1.2))<.09
    }""")
    click('暂停对照')
    click('晚 0.04 秒')
    aligned(1.24)
    click('对照引拍')
    click('对照击球')
    aligned(1.24)
    page.emulate_media(color_scheme='dark')
    aligned(1.24)
    click('换动作')
    click('双手反拍')
    expect(text('双手反拍 · 示范')).to_be_visible()
    click('左手示范')
    assert page.locator('video').evaluate_all("""videos => videos.length === 2 &&
        getComputedStyle(videos[0]).transform === 'none' &&
        new DOMMatrix(getComputedStyle(videos[1]).transform).a === -1""")
    click('把对照时间记到笔记')
    click('只看我的录像')
    expect(field('今天打得怎么样？')).to_have_value('视频 · 1.24 秒　双手反拍 · 击球（手动对齐）')
    click('保存')
    page.goto(url)
    expect(text('这次连着打深了三球。')).to_be_visible()
    assert not errors, errors
    browser.close()
    print('OK: Local video, phase alignment, half-speed clocks, mirror, annotation and preview isolation')
