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
        button("今天").click()
        see("下次重点 · 落地前先转肩")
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
        expect(page.get_by_role("link", name="打开 3D 动作")).to_have_attribute(
            "href", re.compile(r"stroke=bh\.two_handed")
        )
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
        see("今天想聊哪一拍？")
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
    see("已记录")
    see("正手老下网怎么办？ · 这次只记录，别分析。")
    assert not page.evaluate("Object.keys(localStorage).some(k => k.startsWith('afterswing'))")
    assert not page.evaluate("indexedDB.databases().then(list => list.length)")

    page.set_viewport_size({"width": 1120, "height": 970})
    page.goto(urljoin(url, "coach-concept.html"))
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
