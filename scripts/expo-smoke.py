"""Run against the local Expo export. Use an isolated browser context."""
import shutil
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

    page.goto('http://127.0.0.1:3100/')
    click('＋ 记一笔')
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
    expect(page.get_by_text('21 / 30', exact=False)).to_be_visible()
    click('教练')
    field('我刚学两个月，正手老下网怎么办？').fill('正手老下网怎么办？')
    click('发送')
    expect(page.get_by_text('过网留一点余地', exact=True)).to_be_visible()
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
    assert not errors, errors
    print('Expo Web: offline edits, validation, copy, reload, stats, coach and deletion passed')
    browser.close()
