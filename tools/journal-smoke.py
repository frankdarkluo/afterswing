"""Run from the repo root with the local server running and Python Playwright installed."""
import json
import shutil
import sys
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from playwright.sync_api import sync_playwright, expect

url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000/journal/"
if urlsplit(url).scheme != "http" or urlsplit(url).hostname != "127.0.0.1":
    raise ValueError("Run against a disposable local server")

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which("chromium"))
    context = browser.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Shanghai")
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    page.clock.set_fixed_time("2026-12-18T16:30:00Z")
    page.goto(url)
    page.wait_for_url("**/journal/")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    context.set_offline(True)
    page.click('nav a[href="#new"]')
    page.set_viewport_size({"width": 320, "height": 680})
    save_note = page.locator("#note .primary")
    expect(save_note).to_be_visible()
    assert save_note.evaluate("""button => {
      const r = button.getBoundingClientRect()
      return r.bottom <= document.querySelector('nav a[href="#new"]').getBoundingClientRect().top
    }""")
    page.set_viewport_size({"width": 390, "height": 844})
    dialog = page.get_by_role("dialog")
    done = dialog.get_by_role("button", name="完成")
    kind = page.get_by_role("button", name="训练类型", exact=True)
    duration = page.locator('[data-time="minutes"]')
    minutes = page.locator('[name="minutes"]')

    def wheel(unit):
        return dialog.get_by_role("spinbutton", name=unit, exact=True)

    expect(page.locator('[data-time="kind"] + [data-time="date"]')).to_be_visible()
    kind.click()
    types = wheel("训练类型")
    expect(types).to_have_attribute("aria-valuetext", "训练")
    types.press("End")
    expect(types).to_have_attribute("aria-valuetext", "视频观察")
    dialog.get_by_role("button", name="取消").click()
    expect(kind.locator("span")).to_have_text("训练")
    page.fill("#note textarea", "今天打了比赛。")
    expect(kind).to_contain_text("比赛")
    kind.click()
    expect(types).to_have_attribute("aria-valuetext", "比赛")
    types.evaluate("el => el.scrollTop = 2 * 44")
    expect(types).to_have_attribute("aria-valuetext", "随笔")
    done.click()

    # A scroll followed by cancellation must not lock out duration recognition.
    duration.click()
    expect(done).to_be_disabled()
    wheel("分钟").hover()
    page.mouse.wheel(0, 88)
    expect(done).to_be_enabled()
    page.keyboard.press("Escape")
    expect(duration).to_be_focused()
    expect(minutes).to_have_value("")
    original = "今天打了一个半小时，正手比上周稳定，但二发还是不敢发力。"
    page.fill("#note textarea", original)
    expect(kind).to_contain_text("随笔")
    expect(minutes).to_have_value("90")
    expect(duration).to_contain_text("1 小时 30 分钟")
    duration.click()
    wheel("小时").press("End")
    expect(wheel("分钟")).to_have_attribute("aria-valuemax", "0")
    expect(wheel("分钟")).to_have_attribute("aria-valuenow", "0")
    dialog.get_by_role("button", name="取消").click()
    page.fill("#note textarea", "打了半小时")
    expect(minutes).to_have_value("30")
    duration.click()
    wheel("小时").locator('[data-value="1"]').click()
    done.click()
    page.fill("#note textarea", "打了 40 分钟")
    expect(minutes).to_have_value("90")
    page.fill("#note textarea", original)

    page.click('[data-time="date"]')
    expect(wheel("日")).to_have_attribute("aria-valuemax", "19")
    wheel("年").press("ArrowDown")
    wheel("年").press("ArrowDown")
    wheel("月").press("Home")
    wheel("日").press("End")
    wheel("月").press("ArrowUp")
    expect(wheel("日")).to_have_attribute("aria-valuenow", "29")
    done.click()
    expect(page.locator('[name="date"]')).to_have_value("2024-02-29")
    page.click("#note .primary")
    expect(page.locator(".snippet")).to_have_text(original)
    page.reload()
    expect(page.locator(".snippet")).to_have_text(original)
    page.click('nav a[href="#calendar"]')
    page.fill('[type="search"]', "二发")
    page.click("#results a")
    kind.click()
    expect(types).to_have_attribute("aria-valuetext", "随笔")
    types.get_by_text("训练", exact=True).click()
    done.click()
    expect(page.locator('[data-time="date"]')).to_contain_text("2024 年 2 月 29 日")
    duration.click()
    dialog.get_by_role("button", name="清除时长").click()
    expect(minutes).to_have_value("")
    duration.click()
    wheel("小时").press("ArrowUp")
    # Confirm before the scroll event is delivered, not one frame later.
    wheel("分钟").evaluate("(el, button) => { el.scrollTop = 25 * 44; button.click() }", done.element_handle())
    expect(minutes).to_have_value("85")
    page.click("#note .primary")
    expect(page.locator("main")).to_contain_text("85 分钟")
    print("Offline training type, date and duration wheels, save, reload, search and correction passed")
    # Stay in the offline journal after the old /journal/ bookmark redirects.
    page.goto(urljoin(page.url, "#card/fw-04"))
    page.get_by_text("参考资料", exact=True).click()
    expect(page.locator("main")).not_to_contain_text("待审")
    footwork = json.loads(Path("content/wiki/wiki.json").read_text())["categories"]["fw"]
    sources = next(c["refs"] for c in footwork if c["id"] == "fw-04")
    refs = page.locator(".refs")
    expect(refs).not_to_contain_text("://")
    expect(refs.locator("small")).to_have_text([r["author"] for r in sources])
    expect(refs.get_by_role("link")).to_have_text([r["title"] for r in sources])
    # Exercise a real click without sending a request to a third party.
    context.route("https://**/*", lambda route: route.fulfill(content_type="text/html", body="ok"))
    with page.expect_popup() as popup:
        refs.get_by_role("link", name=sources[0]["title"], exact=True).click()
    assert popup.value.url == sources[0]["links"][-1]
    assert popup.value.evaluate("!window.opener && !document.referrer")
    popup.value.close()
    context.unroute("https://**/*")
    page.goto(urljoin(page.url, "#card/dr-04"))
    expect(page.locator("main")).to_contain_text("存疑")
    print("Offline references, external link isolation and review warnings passed")
    page.click('nav a[href="#coach"]')
    page.click("#ask summary")
    # A restricted rewrite uses only the current sentence, even with a classifier key.
    page.evaluate("""() => {
        window.rewriteAccess = []
        for (const [obj, name] of [[window, 'fetch'], [IDBDatabase.prototype, 'transaction']]) {
            const original = obj[name]
            obj[name] = function (...args) {
                window.rewriteAccess.push(name)
                return original.apply(this, args)
            }
        }
    }""")
    for prompt, line in [
        ("别查我的训练日志，今天十个球有七个过网，帮我改成一句球记。", "今天十个球有七个过网。"),
        ("今天我的正手总出底线，帮我改成一句球记，这次别保存。", "今天我的正手总出底线。"),
        ("今天十球有六个过网，帮我改成一句，这次别发给模型，也不要保存。", "今天十球有六个过网。"),
    ]:
        page.fill("#ask textarea", prompt)
        expect(page.locator("#status")).to_be_empty()
        page.fill('#ask [name="key"]', "offline-rewrite-test-only")
        page.click("#ask button")
        expect(page.locator("#status")).to_have_text(line)
        expect(page.locator("#ask textarea")).to_have_value("")
        expect(page.locator('#ask [name="key"]')).to_have_value("")
    assert page.evaluate("window.rewriteAccess") == []
    context.set_offline(False)
    page.reload()  # Restore fetch and IndexedDB before testing normal submissions.
    expect(page.locator("#ask textarea")).to_have_value("")
    expect(page.locator("article")).to_have_count(0)
    print("Private rewrites cleared both fields without accessing storage or the network")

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
    save = page.locator("#profile button").bounding_box()
    assert 44 <= save["width"] <= 256 and save["height"] >= 44
    page.click("#profile button")
    expect(page.locator("#status")).to_have_text("已保存在本机")
    with page.expect_download() as export:
        page.click("#export")
    events = json.loads(export.value.path().read_text())["events"]
    assert len(events) == 7
    assert events[0]["text"] == original and events[0]["minutes"] == 85
    assert events[0]["kind"] == "训练"
    assert events[0]["date"] == "2024-02-29"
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
