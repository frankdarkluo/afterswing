"""Exercise both isolated coach studies in the packaged app. No API or existing notebook."""
from pathlib import Path
import re
import shutil
import sys
from urllib.parse import urljoin, urlsplit
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)

with sync_playwright() as engine:
    browser = engine.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 375, "height": 812}, locale="zh-CN", reduced_motion="reduce")
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)

    def local_only(route):
        request = route.request
        if urlsplit(request.url).netloc == urlsplit(url).netloc and request.method == "GET":
            return route.continue_()
        errors.append("Unexpected request")
        route.abort()

    page.route("**/*", local_only)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def see(text):
        expect(page.get_by_text(text, exact=True).last).to_be_visible()

    def capture(name):
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
        assert not errors, errors
        if screens:
            page.wait_for_timeout(350)
            page.screenshot(path=screens / (name + ".png"))

    field = page.get_by_label("问教练或补充…", exact=True)
    # The ordinary, persisted coach is a separate path from the two welcome studies.
    with browser.new_context(viewport={"width": 375, "height": 812}, locale="zh-CN") as context:
        chat = context.new_page()
        chat.route("**/*", local_only)
        chat.on("pageerror", lambda error: errors.append(str(error)))
        chat.goto(url + "?coach=1")
        def action(name):
            return chat.get_by_role("button", name=name, exact=True)
        composer = chat.get_by_label("问教练或补充…", exact=True)
        def check_composer():
            # Check before focusing: Playwright may scroll a covered input back into view.
            expect(composer).to_be_in_viewport(ratio=1)
            chat.wait_for_function("""() => {
              const bar = document.querySelector('[aria-label="问教练或补充…"]').parentElement
              const tab = document.querySelector('[aria-label="教练"][aria-current="page"]')
              return tab && bar.getBoundingClientRect().bottom + 8 <= tab.getBoundingClientRect().top
            }""", timeout=5000)
        composer.focus()
        chat.set_viewport_size({"width": 375, "height": 336})  # simulate losing space to the keyboard
        expect(composer).to_be_focused()
        check_composer()
        composer.fill("我接快球时总是晚一点。" * 12)
        check_composer()
        assert composer.locator("..").bounding_box()["height"] <= 74
        chat.set_viewport_size({"width": 375, "height": 812})
        composer.fill("正手对拉怎么打得又深又稳？")
        action("发送").click()
        expect(chat.get_by_text("过网留一点余地", exact=True)).to_be_visible()
        # Check the rendered trajectory against the ball in the actual contact PNG.
        # A mirrored whole court is fine; reversing only the shot is not.
        for theme in ("dark", "light"):
            chat.emulate_media(color_scheme=theme)
            pose = chat.locator(f'svg image[href$="fh.flat-contact-side-{theme}.png"]')
            assert pose.evaluate("""async pose => {
              const svg = pose.ownerSVGElement
              const arc = svg.querySelector('path[stroke-linecap="round"][stroke-dasharray]')
              const windowBall = svg.querySelector('circle')
              const start = arc.getPointAtLength(0), end = arc.getPointAtLength(arc.getTotalLength())
              const image = new Image()
              image.src = pose.href.baseVal
              await image.decode()
              const canvas = document.createElement('canvas')
              canvas.width = svg.viewBox.baseVal.width
              canvas.height = svg.viewBox.baseVal.height
              const ctx = canvas.getContext('2d')
              ctx.drawImage(image, pose.x.baseVal.value, pose.y.baseVal.value, pose.width.baseVal.value, pose.height.baseVal.value)
              const [r,g,b,a] = ctx.getImageData(start.x, start.y, 1, 1).data
              const target = new DOMPoint(windowBall.cx.baseVal.value, windowBall.cy.baseVal.value)
              ctx.lineWidth = 4
              return a > 200 && g > r && r > b && start.x < target.x && target.x < end.x &&
                target.y < start.y && end.y > start.y && ctx.isPointInStroke(new Path2D(arc.getAttribute('d')), target.x, target.y)
            }"""), theme
        choices = ["没做", "还不确定", "有帮助", "没帮助"]
        for name in [*choices, "这个猜想不对", "和我的情况不符"]:
            expect(action(name)).to_have_count(0)
        expect(chat.get_by_text("待验证", exact=False)).to_have_count(0)
        action("练后感受").press("Enter")
        note = chat.get_by_label("补一句感受（选填）")
        note.fill("取消不保存")
        chat.keyboard.press("Escape")
        expect(note).to_have_count(0)
        for i, name in enumerate(choices):
            action("修改感受" if i else "练后感受").click()
            expect(note).to_have_value("")
            if name == "没帮助":
                note.fill("落点还是浅")
            assert action(name).bounding_box()["height"] >= 44
            action(name).click()
            expect(action("修改感受")).to_contain_text(name)
            expect(chat.get_by_role("dialog")).to_have_count(0)
            if name == "有帮助":  # The full exercise is still visible at this point.
                chat.set_viewport_size({"width": 320, "height": 680})
                check_composer()
                chat.set_viewport_size({"width": 375, "height": 812})
        check_composer()
        composer.click()
        expect(composer).to_be_focused()
        composer.fill("还能怎么练？")
        expect(chat.get_by_text("自动保留提问", exact=True)).to_be_visible()
        expect(action("发送")).to_be_enabled()
        composer.fill("这次别保存。")
        expect(chat.get_by_text("自动保留提问", exact=True)).to_have_count(0)
        composer.clear()
        action("为什么这样练").click()
        action("和我的情况不符").click()
        expect(chat.get_by_text("上次感受：没帮助 · 落点还是浅", exact=True)).to_be_visible()
        action("撤销纠正").click()
        expect(action("修改感受")).to_contain_text("没帮助")
        assert not errors, errors

    for mode, theme in [("court", "light"), ("note", "dark")]:
        page.emulate_media(color_scheme=theme)
        page.goto(url + "?welcome=1&coach=" + mode)
        expect(field).to_have_value("遇到深球，双反怎么提前准备？")
        capture(mode + "-start")
        field.press("Enter")
        see("落地前先转肩")
        expect(button("没帮助")).to_have_count(0)
        expect(button("和我的情况不符")).to_have_count(0)
        capture(mode + "-before")
        pin = button("记作下次重点")
        pin.focus()
        expect(pin).to_be_focused()
        pin.press("Enter")
        expect(button("取消下次重点")).to_be_visible()
        button("首页").click()
        expect(button("下次重点 · 落地前先转肩")).to_be_visible()
        see("落地前先转肩")
        button("教练").click()
        button("试一组" if mode == "court" else "看示范").click()
        see("想象胸前有盏手电筒")
        capture(mode + "-during")
        button("看慢动作").click()
        page.wait_for_function("document.querySelector('video')?.currentTime > 0")
        button("返回分解").click()
        button("换个说法").click()
        see("肩和球拍一起转")
        button("记录感受" if mode == "court" else "练后感受").click()
        for i, result in enumerate(["没做", "还不确定", "有帮助", "没帮助"]):
            if i:
                button("修改感受").click()
            see("这组练下来，感觉怎么样？")
            if i == 0:
                capture(mode + "-after")
            if i == 3:
                page.get_by_label("补一句感受（选填）").fill("还是挤到身体。")
            assert button(result).bounding_box()["height"] >= 44
            button(result).click()
            see(result if i < 3 else "没帮助 · 还是挤到身体。")
        capture(mode + "-ineffective")
        button("为什么这样练").click()
        button("看技术卡 · 开拍太晚").click()
        button("看动作示范").click()
        viewer = page.get_by_role("link", name="打开 3D 动作")
        expect(viewer).to_have_attribute("href", re.compile(r"entry=demo&.*stroke=bh\.two_handed"))
        if mode == "court":
            with page.expect_popup() as opened:
                viewer.click()
            expect(opened.value.locator("#viewer-back")).to_have_attribute("href", urljoin(url, "?welcome=1#tech"))
            opened.value.close()
        button("问教练").click()
        button("为什么这样练").click()
        button("和我的情况不符").click()
        see("上次感受：没帮助 · 还是挤到身体。")
        capture(mode + "-corrected")
        button("撤销纠正").click()
        see("没帮助 · 还是挤到身体。")
        field.fill("还想问的另一件事")
        button("换个练法").click()
        see("留出手臂的位置")
        expect(field).to_have_value("还想问的另一件事")
        expect(page.get_by_text("遇到深球，双反怎么提前准备？", exact=True)).to_have_count(1)
        capture(mode + "-next")
        page.reload()
        expect(field).to_have_value("遇到深球，双反怎么提前准备？")
        expect(button("新对话")).to_have_count(0)
        expect(button("提问历史")).to_have_count(0)
        # Rejecting a hypothesis before a trial must not record a failed trial.
        button("发送").click()
        if mode == "note":
            button("看示范").click()
        button("为什么这样练").click()
        button("和我的情况不符").click()
        expect(button("撤销纠正")).to_be_visible()
        expect(button("看慢动作")).to_have_count(0)
        expect(page.get_by_text("上次感受", exact=False)).to_have_count(0)
        button("换个练法").click()
        see("留出手臂的位置")

    page.emulate_media(color_scheme="light")
    page.goto(url + "?welcome=1&coach=offline")
    button("发送").click()
    see("本地建议")
    see("模拟断线，未调用模型。")
    capture("offline")
    field.fill("引拍还是太大")
    button("发送").click()
    see("转肩带拍走 · 6 次")
    button("新对话").click()
    field.fill("二发总是出界。")
    button("发送").click()
    button("偏出侧线").click()
    expect(page.get_by_text("先别追边线", exact=False)).to_be_visible()
    page.set_viewport_size({"width": 320, "height": 680})
    page.goto(url + "?welcome=1&coach=court&sample=serve")
    button("发送").click()
    see("放松，挥到底")
    # The home drill involves a court and ten balls, not the five shadow swings in chat.
    expect(button("记作下次重点")).to_have_count(0)
    button("选下次练习").click()
    see("瞄准发球区中间")
    button("关闭学习页").click()
    button("新对话").click()
    field.fill("二发紧张，" + "我想把注意力放在动作上。" * 32)
    button("发送").click()
    see("放松，挥到底")
    button("试一组").click()
    button("记录感受").click()
    capture("narrow")
    button("收起练习").click()
    button("新对话").click()
    field.fill("在家练二发，怎么少一点双误？")
    button("发送").click()
    see("放松，挥到底")
    expect(button("选下次练习")).to_have_count(0)
    page.goto(url + "?welcome=1&coach=note&sample=blank")
    field.fill("反手挑高，单手怎样把球送深？")
    button("发送").click()
    see("左手放开，右手送高")
    button("看技术卡 · 反手挑高，单手送不起来").click()
    button("看动作示范").click()
    expect(page.get_by_role("link", name="打开 3D 动作")).to_have_attribute(
        "href", re.compile(r"stroke=lb\.backhand")
    )
    button("问教练").click()
    button("新对话").click()
    field.fill("反手放小球时，怎样稳住拍面？")
    button("发送").click()
    button("看技术卡 · 放小球时拍面忽上忽下").click()
    button("看动作示范").click()
    expect(page.get_by_role("link", name="打开 3D 动作")).to_have_attribute(
        "href", re.compile(r"stroke=dr\.backhand")
    )
    button("看正手放小球").click()
    expect(page.get_by_role("link", name="打开 3D 动作")).to_have_attribute(
        "href", re.compile(r"stroke=dr\.forehand")
    )
    button("问教练").click()
    button("新对话").click()
    field.fill("正手老下网怎么办？")
    button("发送").click()
    see("慢球也下网，还是主要在快速对拉时下网？")
    field.fill("这次只记录，别分析。")
    button("发送").click()
    see("体验记录，刷新后清空")
    see("正手老下网怎么办？ · 这次只记录，别分析。")
    assert not page.evaluate("Object.keys(localStorage).some(k => k.startsWith('afterswing'))")
    assert not page.evaluate("indexedDB.databases().then(list => list.length)")

    page.set_viewport_size({"width": 1120, "height": 970})
    page.goto(urljoin(url, "docs/design/v3/coach-concept.html"))
    for name in ["场上练", "随手记"]:
        frame = page.frame_locator(f'iframe[title="{name}"]')
        frame.get_by_role("button", name="发送").click()
        expect(frame.get_by_text("落地前先转肩", exact=True)).to_be_visible()
    for theme in ["light", "dark"]:
        page.emulate_media(color_scheme=theme)
        capture("compare-" + theme)
    page.set_viewport_size({"width": 375, "height": 812})
    button("随手记").click()
    expect(page.locator("iframe:visible")).to_have_count(1)
    page.get_by_label("切换示例，重新开始").select_option("serve")
    expect(frame.get_by_label("问教练或补充…", exact=True)).to_have_value("二发紧张时，怎么减少双误？")
    capture("mobile")
    assert not errors, errors
    browser.close()
    print("Two isolated coach flows: practice, four results, correction, next cue, films and offline mode passed")
