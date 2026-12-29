"""Exercise Home in a clean, isolated mobile browser against the exported app."""
import shutil
import sys
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3200/'
with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 390, 'height': 844}, locale='zh-CN', timezone_id='Asia/Shanghai')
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

    def focus(goal):
        return page.get_by_role('button', name='下次重点 · ' + goal, exact=True)

    def check_marks(theme):
        marks = page.locator(f'img[src$="/icons/app-mark-{theme}.svg"]')
        expect(marks).to_have_count(2)  # Wordmark and Home tab.
        marks.evaluate_all('els => Promise.all(els.map(el => el.decode()))')

    def check_indicator(moving=False):
        page.wait_for_function('''moving => {
          const tab = document.querySelector('[aria-current=page]')?.getBoundingClientRect()
          const mark = document.querySelector('[data-testid=tab-indicator]')?.getBoundingClientRect()
          if (!tab || !mark) return false
          const gap = Math.abs(tab.x + tab.width / 2 - mark.x - mark.width / 2)
          return moving ? gap > 1 && gap < tab.width - 1 : gap <= 1
        }''', arg=moving)

    page.goto(url)
    font('常见难点', 'AS Reading')
    font('随手记', 'AS Reading')
    font('今天打得怎么样？', 'AS Serve')
    check_marks('light')
    for label in ('首页', '教练', '我的', '换一换', '选择首页内容'):
        button = page.get_by_role('button', name=label, exact=True)
        assert button.evaluate("e => !e.innerText.trim() && e.offsetHeight >= 44 && e.offsetWidth >= 44"), label
        expect(button.locator('img[src$="/icons/app-mark-light.svg"]' if label == '首页' else 'svg')).to_be_visible()
    expect(page.get_by_role('button', name='首页', exact=True)).to_have_attribute('aria-current', 'page')
    dialog = page.get_by_role('dialog')

    def section(name):
        click('选择首页内容')
        click(name)

    def inside(name):
        dialog.get_by_role('button', name=name, exact=True).click()

    for i, (question, goal, first, drill) in enumerate([
        ('正手对拉容易打短？', '正手对拉更稳', '引拍', '把球打深一点'),
        ('二发一紧张就双误？', '二发少一点双误', '蓄力', '瞄准发球区中间'),
        ('打完总忘了回位？', '打完一拍及时回位', '收拍', '打完就动起来'),
    ]):
        click(question)
        expect(dialog.get_by_text(drill, exact=True)).to_be_visible()
        inside(first)
        stage = dialog.get_by_role('button', name=first, exact=True)
        expect(stage).to_have_attribute('aria-pressed', 'true')
        expect(stage.get_by_text(first, exact=True)).to_have_css('font-size', '13px')
        inside('看完整动作')
        page.wait_for_function("document.querySelector('[role=dialog] video')?.currentTime > 0")
        expect(dialog.locator('video')).to_have_js_property('controls', False)
        expect(dialog.get_by_role('button', name='暂停动作')).to_be_focused()
        assert dialog.get_by_role('slider', name='动作进度').evaluate('e => e.offsetWidth >= 44 && e.offsetHeight >= 44')
        inside('半速播放')
        page.wait_for_function("document.querySelector('[role=dialog] video')?.playbackRate === 0.5")
        inside('恢复原速')
        page.wait_for_function("document.querySelector('[role=dialog] video')?.playbackRate === 1")
        # Wait for the real media end (including servers without byte ranges). The page must replay without a native hard loop.
        page.evaluate("""() => {
          const v = document.querySelector('[role=dialog] video');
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
        inside('返回分解')
        expect(stage).to_have_attribute('aria-pressed', 'true')
        expect(dialog.get_by_role('button', name='看完整动作')).to_be_focused()
        inside('记作下次重点' if i == 0 else '改为下次重点')
        expect(focus(goal)).to_be_visible()
        expect(text(goal)).to_have_count(1)
        if i == 0:
            focus(goal).get_by_text(goal, exact=True).click()
            expect(dialog.get_by_text(drill, exact=True)).to_be_visible()
            inside('关闭学习页')
            expect(dialog).not_to_be_visible()
        section('场上练习')
        expect(text(drill)).to_be_visible()
        expect(text(goal)).to_have_count(1)
        expect(text('全部 24 题')).to_have_count(0)
        click('换一换')
        expect(text(drill)).to_have_count(0)
        section('常见难点')

    # All 24 questions open without silently replacing the selected focus.
    seen = set()
    for n in range(8):
        rows = page.locator('#root [role=button][aria-label$="？"]')
        expect(rows).to_have_count(3)
        questions = rows.evaluate_all("els => els.map(el => el.getAttribute('aria-label'))")
        assert not seen.intersection(questions)
        for question in questions:
            click(question)
            expect(dialog.get_by_text(question, exact=True)).to_be_visible()
            expect(dialog.get_by_role('button', name='看相关技术卡')).to_be_visible()
            inside('关闭学习页')
        seen.update(questions)
        click('换一换')
    assert len(seen) == 24
    expect(focus('打完一拍及时回位')).to_be_visible()
    expect(text('全部 24 题')).to_have_count(0)
    click('选择首页内容')
    page.get_by_role('button', name='练习目录', exact=True).press('Enter')
    expect(dialog).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.get_by_role('button', name='选择首页内容', exact=True)).to_be_focused()
    section('练习目录')
    icons = dialog.locator('svg image[href*="/home/"]')
    expect(icons).to_have_count(24)
    expect(dialog.locator('svg filter')).to_have_count(0)
    page.emulate_media(color_scheme='dark')
    check_marks('dark')
    expect(dialog.locator('svg filter')).to_have_count(24)
    assert icons.evaluate_all('''els => els.every(el => {
        const id = el.getAttribute('filter').slice(5, -1)
        return el.ownerSVGElement.querySelector('filter')?.id === id &&
            document.querySelectorAll('#' + id).length === 1
    })''')
    page.set_viewport_size({'width': 320, 'height': 680})
    last = dialog.get_by_role('button', name='截完一拍接不上下一拍？')
    last.press('Enter')
    expect(dialog.get_by_role('button', name='返回练习目录')).to_be_focused()
    page.keyboard.press('Escape')
    expect(last).to_be_focused()
    expect(last).to_be_in_viewport(ratio=0.98)
    inside('双反总慢半拍？')
    for phase in ['ready', 'unit_turn']:
        expect(dialog.locator(f'image[href$="bh.two_handed-{phase}-dark.png"]')).to_be_visible()
    inside('换个说法')
    expect(text('肩和球拍一起转')).to_be_visible()
    inside('看比喻')
    inside('换个练法')
    inside('看慢动作')
    page.wait_for_function('''() => {
      const v = document.querySelector('[role=dialog] video')
      return v?.currentTime > 0 && v.playbackRate === 0.5 && v.currentSrc.endsWith('bh.two_handed-dark.mp4')
    }''')
    expect(dialog.get_by_role('button', name='看相关技术卡')).to_be_in_viewport(ratio=0.98)
    inside('返回分解')
    expect(dialog.get_by_role('button', name='看慢动作')).to_be_focused()
    page.set_viewport_size({'width': 390, 'height': 844})
    page.emulate_media(color_scheme='light')
    expect(dialog.locator('image[href$="bh.two_handed-ready-light.png"]')).to_be_visible()
    inside('返回练习目录')
    inside('双反总慢半拍？')
    inside('看相关技术卡')
    expect(text('开拍太晚')).to_be_visible()
    click('返回反手')
    click('全部技术')
    for category in ('正手','反手','切削','截击','发球','高压','接发球','挑高球','放小球','步法','战术','体能','心理'):
        expect(page.get_by_role('button', name=category, exact=True).locator('svg')).to_have_count(1)
    click('首页')
    section('动作拆解')
    expect(text('全部 24 题')).to_have_count(0)
    click('选择首页内容')
    click('固定当前栏目')
    section('常见难点')
    page.reload()
    expect(text('动作拆解')).to_be_visible()
    expect(focus('打完一拍及时回位')).to_be_visible()
    click('选择首页内容')
    click('恢复随机展示')
    page.reload()
    expect(page.get_by_role('button', name='换一换')).to_be_visible()
    expect(text('动作拆解')).to_have_count(0)
    section('常见难点')
    # Freeze a swap partway through. Opening the menu must not leave the next group dimmed.
    page.clock.set_fixed_time('2026-12-28T04:00:00Z')
    click('换一换')
    practice = page.get_by_test_id('home-practice')
    expect(practice).not_to_have_css('opacity', '1')
    click('选择首页内容')
    click('关闭选择')
    expect(practice).to_have_css('opacity', '1')
    # A planned day and an impression survive reload independently, without logging a session.
    click('日历')
    click('练习回访')
    click('选一天')
    year, month, day = [dialog.get_by_role('spinbutton', name=unit, exact=True) for unit in '年月日']
    expect(day).to_have_attribute('aria-valuemin', '29')
    year.press('ArrowUp')
    expect(month).to_have_attribute('aria-valuenow', '1')
    expect(day).to_have_attribute('aria-valuemax', '4')
    day.press('Home')
    inside('完成')
    expect(text('下次计划 · 2027 年 1 月 1 日')).to_be_visible()
    click('记下感受')
    click('没帮助')
    expect(text('换个观察点')).to_be_visible()
    click('首页')
    expect(focus('打完一拍及时回位')).to_have_count(0)
    page.reload()
    click('日历')
    click('练习回访')
    click('换一天')
    for column, value in zip((year, month, day), ('2027', '1', '1')):
        expect(column).to_have_attribute('aria-valuenow', value)
    inside('先不定日期')
    expect(text('下次计划 · 下次上场')).to_be_visible()
    click('没帮助 · 更改')
    click('清除感受')
    click('记下这次练习')
    expect(text('练习 · 打完就动起来')).to_be_visible()
    click('取消编辑')
    expect(text('练习回访')).to_be_visible()
    click('首页')
    click('下次重点 · 打完一拍及时回位')
    inside('取消下次重点')
    expect(focus('打完一拍及时回位')).to_have_count(0)
    click('日历')
    expect(text('练习回访')).to_have_count(0)
    font('训练月历', 'AS Serve')
    font('12', 'AS Reading')
    check_indicator()
    click('教练')
    font('问教练', 'AS Serve')
    font('技术', 'AS Serve')
    # RN Web uses Date.now for tweens. Changing the preference must finish this one
    # and skip the next, even without another tick of the clock.
    page.clock.set_fixed_time('2026-12-28T04:00:00.075Z')
    check_indicator(moving=True)
    page.emulate_media(reduced_motion='reduce')
    check_indicator()
    click('我的')
    check_indicator()
    font('我的', 'AS Serve')
    expect(text('随挥笔记')).to_have_count(0)
    expect(text('仅存本机')).to_have_count(0)
    expect(page.get_by_role('button', name='添加头像', exact=True)).to_be_visible()
    click('训练档案')
    expect(text('打球习惯与目标')).to_have_css('font-size', '14px')
    click('编辑资料')
    expect(text('持拍手')).to_have_css('font-size', '14px')
    click('左手')
    click('保存资料')
    expect(text('已保存')).to_be_visible()
    expect(text('打球习惯')).to_have_css('font-size', '14px')
    click('首页')
    for label in ('AfterSwing', '随挥笔记'):
        expect(page.get_by_role('img', name=label, exact=True)).to_be_visible()
    expect(text('最近记录')).to_have_count(0)
    click('随手记')
    words = '今天去打了球。' + '前半程比较紧，后半程开始放松了。' * 3
    page.get_by_label('今天打得怎么样？', exact=True).fill(words)
    click('保存')
    check = page.get_by_test_id('save-check')
    expect(check.locator('path')).to_have_attribute('stroke-dashoffset', '0')
    click('完成')
    expect(check).to_have_count(0)
    font('最近记录', 'AS Reading')
    page.emulate_media(color_scheme='dark')
    page.set_viewport_size({'width': 320, 'height': 680})
    check_indicator()
    preview = text(words)
    assert preview.evaluate('el => el.scrollWidth > el.clientWidth && el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1')
    preview.click()
    expect(page.get_by_label('今天打得怎么样？', exact=True)).to_have_value(words)
    click('取消编辑')
    section('动作拆解')
    zoom = page.add_style_tag(content='html { zoom: 1.25 }')
    page.route('**/flat/*-dark.mp4', lambda route: route.abort(), times=1)
    click('看完整动作')
    retry = page.get_by_role('button', name='示范未能播放，点此重试')
    expect(retry).to_be_focused()
    back = page.get_by_role('button', name='返回分解', exact=True)
    before_retry = back.bounding_box()
    retry.press('Enter')
    page.wait_for_function("document.querySelector('video')?.currentTime > 0")
    assert 'dark.mp4' in page.locator('video').evaluate('v => v.currentSrc')
    assert back.bounding_box() == before_retry
    seek = page.get_by_role('slider', name='动作进度')
    assert seek.evaluate('e => e.offsetWidth >= 44 && e.offsetHeight >= 44')
    zoom.evaluate('e => e.remove()')
    assert not page.evaluate("performance.getEntriesByType('resource').some(r => r.name.includes('m1-digits'))")
    click('教练')
    composer = page.get_by_label('问教练或补充…', exact=True)
    composer.fill('今天二发总出界，怎么练？')
    click('发送')
    # Measure the entire action row before any click can scroll it into view.
    actions = page.get_by_role('button', name='练后感受', exact=True).locator('..')
    expect(actions).to_be_in_viewport(ratio=1)
    assert actions.evaluate('e => e.getBoundingClientRect().bottom') <= composer.locator('..').bounding_box()['y']
    click('新对话')
    # The profile was set to left-handed above. The full arc and half-speed film must agree.
    composer.fill('正手对拉怎么打得又深又稳？')
    click('发送')
    pose = page.locator('image[href$="fh.flat-contact-side-dark.png"]')
    expect(pose).to_be_visible()
    assert pose.evaluate('el => el.getScreenCTM().a < 0')
    click('看慢动作')
    page.wait_for_function("""() => {
      const v = document.querySelector('video')
      return v?.currentTime > 0 && v.playbackRate === 0.5 && v.currentSrc.endsWith('fh.flat-dark.mp4')
    }""")
    assert page.locator('video').evaluate('v => new DOMMatrix(getComputedStyle(v).transform).a === -1')
    click('返回分解')
    expect(pose).to_be_visible()
    saved = page.evaluate("localStorage.getItem('afterswing-home-local')")
    page.goto(url + '?welcome=1')
    click('二发一紧张就双误？')
    inside('记作下次重点')
    click('换一换')
    page.reload()
    expect(text('常见难点')).to_be_visible()
    expect(focus('二发少一点双误')).to_have_count(0)
    assert saved == page.evaluate("localStorage.getItem('afterswing-home-local')")
    # A direct link is read-only until the player decides to save or ask.
    page.goto(url + '?practice=backhand&welcome=1')
    expect(text('想象胸前有盏手电筒')).to_be_visible()
    inside('关闭学习页')
    click('教练')
    click('遇到深球，双反怎么提前准备？')
    click('发送')
    expect(text('想象胸前有盏手电筒')).to_be_visible()
    click('记作下次重点')
    click('首页')
    expect(focus('落地前先转肩')).to_be_visible()
    expect(text('落地前先转肩')).to_have_count(1)
    click('教练')
    click('为什么这样练')
    click('和我的情况不符')
    expect(text('想象胸前有盏手电筒')).to_have_count(0)
    click('首页')
    expect(focus('落地前先转肩')).to_have_count(0)
    click('日历')
    dates = page.get_by_role('button', name='条记录')
    expect(dates.first).to_be_visible()
    assert dates.evaluate_all('''days => days.every(day => {
        const r = day.getBoundingClientRect()
        return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth
    })''')
    click('练习回访')
    expect(text('原建议已暂停')).to_be_visible()
    expect(text('记下这次练习')).to_have_count(0)
    expect(text('没帮助 · 更改')).to_have_count(0)
    click('教练')
    click('撤销纠正')
    expect(text('想象胸前有盏手电筒')).to_be_visible()
    click('首页')
    expect(focus('落地前先转肩')).to_be_visible()
    click('教练')
    click('练后感受')
    click('没帮助')
    expect(text('想象胸前有盏手电筒')).to_have_count(0)
    click('首页')
    expect(focus('落地前先转肩')).to_have_count(0)
    click('日历')
    click('练习回访')
    expect(text('原建议已暂停')).to_be_visible()
    expect(text('看练习示范')).to_have_count(0)
    assert saved == page.evaluate("localStorage.getItem('afterswing-home-local')")
    # Check the centre of the coach's ring against the exported ball, not a fixed coordinate.
    page.goto(url + '?welcome=1')
    click('教练')
    page.get_by_label('问教练或补充…', exact=True).fill('发球抛球不稳，可以怎么练？')
    click('发送')
    expect(text('轻轻送上去')).to_be_visible()
    expect(text('把球送上高架子')).to_have_count(0)
    click('看比喻')
    expect(text('把球送上高架子')).to_be_visible()
    click('换个说法')
    expect(text('轻轻送上去')).to_have_count(1)
    expect(text('把球送上高架子')).to_have_count(0)
    for theme in ['dark', 'light']:
        page.emulate_media(color_scheme=theme)
        ring = page.locator(f'svg:has(image[href$="sv.flat-toss-{theme}.png"]) > circle')
        rgba = ring.evaluate("""async ring => {
            const img = new Image()
            img.src = ring.ownerSVGElement.querySelector('image').href.baseVal
            await img.decode()
            const ctx = document.createElement('canvas').getContext('2d')
            ctx.drawImage(img, ring.cx.baseVal.value, ring.cy.baseVal.value, 1, 1, 0, 0, 1, 1)
            return Array.from(ctx.getImageData(0, 0, 1, 1).data)
        }""")
        r, g, b, a = rgba
        assert r > 140 and g > 195 and b < 125 and a > 200, (theme, rgba)
    assert not errors, errors
    browser.close()
    print('OK: Home rotation, practice visits, preference isolation, 2D playback, dark mode and two font roles')
