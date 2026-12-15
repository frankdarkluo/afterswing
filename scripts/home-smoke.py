"""Exercise Today in a clean, isolated mobile browser against the exported app."""
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 390, 'height': 844}, locale='zh-CN')
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)

    def click(label):
        page.get_by_role('button', name=label, exact=True).click()

    def text(label):
        return page.get_by_text(label, exact=True)

    def font(label, family):
        node = text(label).first
        expect(node).to_be_visible()
        assert family in node.evaluate('(n) => getComputedStyle(n).fontFamily'), label

    page.goto(url)
    font('下次想练什么？', 'AS Reading')
    font('记今天', 'AS Reading')
    for goal, first, drill in [
        ('正手对拉更稳', '引拍', '把球打深一点'),
        ('二发少一点双误', '蓄力', '瞄准发球区中间'),
        ('打完一拍及时回位', '收拍', '打完就动起来'),
    ]:
        choice = page.get_by_role('checkbox', name=goal)
        choice.click()
        expect(choice).to_be_checked()
        click('换一换')
        expect(text(drill)).to_be_visible()
        click('换个练习')
        expect(text(drill)).to_have_count(0)
        click('换一换')
        expect(text('下次重点 · ' + goal)).to_be_visible()
        click(first)
        expect(page.get_by_role('button', name=first)).to_have_attribute('aria-selected', 'true')
        click('看完整动作')
        page.wait_for_function("document.querySelector('video')?.currentTime > 0")
        # Wait for the real media end (including servers without byte ranges). The page must replay without a native hard loop.
        page.evaluate("""() => {
          const v = document.querySelector('video');
          if (v.loop) throw Error('unexpected native loop');
          window.replayProbe = { ended:false, hidden:false, restarted:false };
          const probe = window.replayProbe;
          v.addEventListener('ended', () => { probe.ended = true }, {once:true});
          v.addEventListener('playing', () => { if (probe.ended && v.currentTime < .3) probe.restarted = true });
          const tick = () => {
            if (!v.isConnected || probe.restarted) return;
            for (let el = v; el; el = el.parentElement)
              if (+getComputedStyle(el).opacity < .15) probe.hidden = true;
            requestAnimationFrame(tick);
          };
          tick();
        }""")
        page.wait_for_function('replayProbe.restarted && replayProbe.hidden', timeout=9000)
        click('返回分解')
        click('换一换')

    click('选择首页内容')
    click('动作拆解')
    click('选择首页内容')
    click('固定当前栏目')
    click('换一换')
    page.reload()
    expect(text('动作拆解')).to_be_visible()
    expect(text('下次重点 · 打完一拍及时回位')).to_be_visible()
    click('选择首页内容')
    click('恢复随机展示')
    page.reload()
    expect(page.get_by_role('button', name='换一换')).to_be_visible()
    expect(text('动作拆解')).to_have_count(0)
    click('选择首页内容')
    click('下次想练什么？')
    expect(choice).to_be_checked()
    choice.click()
    expect(choice).not_to_be_checked()
    click('日历')
    font('日历', 'AS Serve')
    font('12', 'AS Reading')
    click('教练')
    font('问教练', 'AS Serve')
    font('技术', 'AS Serve')
    click('我的')
    font('我的', 'AS Serve')
    click('编辑资料')
    click('左手')
    click('保存资料')
    expect(text('已保存在本机')).to_be_visible()
    click('今天')
    font('今天', 'AS Serve')
    font('最近记录', 'AS Reading')
    page.emulate_media(color_scheme='dark')
    page.set_viewport_size({'width': 320, 'height': 680})
    click('换一换')
    click('换一换')
    click('看完整动作')
    page.wait_for_function("document.querySelector('video')?.currentTime > 0")
    assert 'dark.mp4' in page.locator('video').evaluate('v => v.currentSrc')
    assert not page.evaluate("performance.getEntriesByType('resource').some(r => r.name.includes('m1-digits'))")
    saved = page.evaluate("localStorage.getItem('afterswing-home-local')")
    page.goto(url + '?welcome=1')
    text('二发少一点双误').click()
    click('换一换')
    page.reload()
    expect(text('下次想练什么？')).to_be_visible()
    expect(page.get_by_role('checkbox', name='二发少一点双误')).not_to_be_checked()
    assert saved == page.evaluate("localStorage.getItem('afterswing-home-local')")
    assert not errors, errors
    browser.close()
    print('OK: Home rotation, preference isolation, 2D playback, dark mode and two font roles')
