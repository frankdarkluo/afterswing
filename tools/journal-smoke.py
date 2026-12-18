"""Run from the repo root with the local server running and Python Playwright installed."""
import json
import shutil
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000/journal/"
if urlsplit(url).scheme != "http" or urlsplit(url).hostname != "127.0.0.1":
    raise ValueError("Run against a disposable local server")

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which("chromium"))
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    page.goto(url)
    page.wait_for_url("**/journal/")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    context.set_offline(True)
    page.click('nav a[href="#new"]')
    original = "今天打了一个半小时，正手比上周稳定，但二发还是不敢发力。"
    page.fill("#note textarea", original)
    expect(page.locator('[name="minutes"]')).to_have_value("90")
    page.click("#note .primary")
    expect(page.locator(".snippet")).to_have_text(original)
    page.reload()
    expect(page.locator(".snippet")).to_have_text(original)
    page.click('nav a[href="#calendar"]')
    page.fill('[type="search"]', "二发")
    page.click("#results a")
    page.fill('[name="minutes"]', "85")
    page.click("#note .primary")
    expect(page.locator("main")).to_contain_text("85 分钟")
    print("Offline save, reload, search and correction passed")
    context.set_offline(False)
    page.click('nav a[href="#coach"]')

    def ask(text):
        page.fill("#ask textarea", text)
        page.click("#ask button")
        expect(page.locator("article .original").first).to_have_text(text)

    ask("我刚学网球两个月，为什么正手老下网？")
    page.click('article a[href="#card/fh-18"]')
    expect(page.locator(".demo img")).to_be_visible()
    with page.expect_popup() as popup:
        page.click(".demo a")
    viewer = popup.value
    viewer.wait_for_load_state()
    expect(viewer.locator("body")).to_contain_text("正手平击")
    expect(viewer.locator("body")).to_contain_text("击球")
    print("Motion viewer opened on forehand phases")
    viewer.close()
    page.click('nav a[href="#coach"]')
    page.click('[data-result="没帮助"]')
    expect(page.locator('[data-result="没帮助"]')).to_have_attribute("aria-pressed", "true")
    page.reload()
    ask("今天正手又不行了")
    expect(page.locator("article h2").first).to_have_text("身前碰球")
    page.locator("[data-reject]").first.click()
    expect(page.locator("article").first).to_contain_text("已否定")
    ask("主要是快速对拉")
    expect(page.locator("article h2").first).to_have_text("落地前架好拍")
    page.locator("article summary").first.click()
    page.locator('[name="hits"]').first.fill("3")
    page.locator(".measure button").first.click()
    expect(page.locator("article").first).to_contain_text("还没有同一练习")
    page.fill("#ask textarea", "只想记录一场比赛，6:4")
    page.click("#ask button")
    expect(page.locator("main")).to_contain_text("只想记录一场比赛")
    print("Coach continuity, correction and quiet capture passed")
    page.click('a[href="#video"]')
    page.set_input_files('input[type="file"]', "content/media/flat/fh.flat-light.mp4")
    page.wait_for_function("document.querySelector('video').readyState >= 1")
    page.fill("#review textarea", "球在身前")
    page.click("#review button")
    expect(page.locator("main")).to_contain_text("所见：球在身前")
    page.click('nav a[href="#me"]')
    page.fill('[name="goal"]', "减少正手下网")
    page.click("#profile button")
    expect(page.locator("#status")).to_have_text("已保存在本机")
    with page.expect_download() as export:
        page.click("#export")
    events = json.loads(export.value.path().read_text())["events"]
    assert len(events) == 7
    assert events[0]["text"] == original and events[0]["minutes"] == 85
    assert events[-1]["goal"] == "减少正手下网"
    assert all("key" not in event for event in events)
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#clear")
    expect(page.locator('[name="goal"]')).to_have_value("")
    page.reload()
    expect(page.locator("main")).not_to_contain_text("落地前架好拍")
    assert not errors, errors
    print("Video notes, profile, export and deletion passed")
    browser.close()
