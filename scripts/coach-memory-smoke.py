"""Exercise real profile/consent controls in a fresh notebook. No requests leave loopback."""

import json
import secrets
import shutil
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
app = urlsplit(url)
if app.scheme != "http" or app.hostname not in ("127.0.0.1", "localhost"):
    raise ValueError("Run against a local Expo export")
key = secrets.token_hex(24)
goal, frequency = "双反遇深球提前准备", "每周 2–3 次"
question = "遇到深球，双反怎么提前准备？"
serve = "二发一紧张就双误"
calls, errors = [], []


def service(route):
    request = route.request
    target = urlsplit(request.url)
    if (target.scheme, target.netloc) == (app.scheme, app.netloc) and request.method == "GET":
        return route.continue_()
    if target.netloc != "generativelanguage.googleapis.com" or request.method != "POST":
        errors.append("Unexpected outbound request")
        return route.abort()
    assert request.headers.get("x-goog-api-key") == key
    assert key not in request.url and key not in request.post_data
    assert "PRIVATE-" not in request.post_data, "A note, coach requirement, original question or reflection leaked"
    data = json.loads(request.post_data_json["contents"][0]["parts"][0]["text"])
    calls.append((target.path, data))
    reply = {"text": f"模拟答复 {len(calls)}"}
    if data["question"] == serve:
        reply["cardId"] = "sv-20"  # Deliberately repeated even after the card has been retired.
    packet = {"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
    if "streamGenerateContent" in target.path:
        return route.fulfill(content_type="text/event-stream", body=f"data: {json.dumps(packet)}\n\n")
    return route.fulfill(json=packet)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    context = browser.new_context(viewport={"width": 375, "height": 812}, locale="zh-CN", service_workers="block")
    context.route("**/*", service)
    context.set_default_timeout(5000)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    master = page.get_by_role("switch", name="对话中参考记忆", exact=True)
    consent = page.get_by_role("switch", name="允许当前模型参考", exact=True)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def click(*names):
        for name in names:
            button(name).click()

    def fill(name, value):
        page.get_by_label(name, exact=True).fill(value)

    def connect(via_profile=False):
        count = len(calls)
        click("测试并保存", "设置训练记忆" if via_profile else "开始问教练")
        if via_profile:
            expect(master).to_have_attribute("aria-checked", "false")
            expect(consent).to_be_disabled()
            click("去问教练")
        path, data = calls[-1]
        assert len(calls) == count + 1 and data["question"].startswith("连接测试")
        assert data["recent"] == [] and "memory" not in data
        return path

    def authorize(allow):
        click("我的", "训练档案")
        expect(consent).to_have_attribute("aria-checked", "false")
        consent.click()
        click("确认允许" if allow else "取消")
        expect(consent).to_have_attribute("aria-checked", "true" if allow else "false")
        click("返回", "教练")

    def ask(allowed, text=question, corrected=True):
        count = len(calls)
        fill("问教练或补充…", text)
        click("发送")
        expect(page.get_by_text(f"模拟答复 {count + 1}", exact=True)).to_be_visible()
        expect(button("新对话")).to_be_enabled()
        assert len(calls) == count + 1
        _, data = calls[-1]
        assert data["question"] == text and data["recent"] == []
        ids = [card["id"] for card in data.get("cards", [])]
        card, label = ("sv-20", "双误") if text == serve else ("bh-02", "转肩")
        assert (card not in ids) == (allowed and corrected)
        if not allowed:
            assert "memory" not in data and goal not in json.dumps(data, ensure_ascii=False)
            return
        memory = data["memory"]
        assert memory["goal"] == goal and memory["frequency"] == frequency
        assert memory["hand"] == "左手" and memory["backhand"] == "双反"
        assert any(label in hint for hint in memory.get("corrected", [])) == corrected
        assert not memory.get("ineffective") and text not in json.dumps(memory, ensure_ascii=False)
        if text == serve and corrected:
            expect(button("纠正这条建议")).to_have_count(0)

    # Private strings originate in real UI controls, before a coach requirement can override the drill.
    page.goto(url)
    click("记今天")
    fill("今天打得怎么样？", "今天双反练了半小时，PRIVATE-note")
    click("保存", "完成", "教练")
    fill("问教练或补充…", question + "PRIVATE-question")
    click("发送", "练后感受", "还不确定", "修改感受")
    fill("补一句感受（选填）", "PRIVATE-reflection")
    click("保存感受")
    expect(button("保存感受")).to_have_count(0)
    click("为什么这样练", "和我的情况不符")
    expect(button("撤销纠正")).to_be_visible()
    assert not calls

    click("我的", "训练档案", "编辑资料")
    fill("当前目标", goal)
    click("左手", "双反", frequency, "有")
    fill("教练当前要求（可选）", "PRIVATE-coach")
    click("保存资料")
    expect(page.get_by_text(goal, exact=True)).to_be_visible()
    expect(master).to_have_attribute("aria-checked", "false")
    click("返回", "教练 API 设置")
    fill("粘贴 API 密钥", key)
    first_path = connect(via_profile=True)
    ask(False)
    click("我的", "训练档案")
    master.focus()
    master.press("Space")
    expect(master).to_have_attribute("aria-checked", "true")
    click("返回", "教练")
    ask(False)
    authorize(False)
    ask(False)
    authorize(True)
    ask(True)
    # Dismissing feedback is session-only. Explicitly saving it affects a fresh conversation.
    for save in (False, True):
        click("新对话")
        ask(True, serve, corrected=False)
        count = len(calls)
        click("纠正这条建议", "发送")
        expect(page.get_by_text("本地回应", exact=True)).to_be_visible()
        expect(button("记入训练档案")).to_be_visible()
        if save:
            click("记入训练档案")
            saved = page.get_by_text("已记入训练档案", exact=True)
            expect(saved).to_be_visible()
            click("技术", "问教练")
            expect(saved).to_be_visible()
            expect(button("记入训练档案")).to_have_count(0)
        assert len(calls) == count
    click("新对话")
    ask(True, serve)
    page.reload()
    click("教练")
    ask(True, serve)

    count = len(calls)
    page.goto(url + "?welcome=1")
    click("我的", "训练档案")
    expect(button("编辑资料")).to_be_visible()
    expect(page.get_by_text(goal, exact=True)).to_have_count(0)
    for name in ("对话中参考记忆", "允许当前模型参考"):
        expect(page.get_by_role("switch", name=name, exact=True, checked=True)).to_have_count(0)
    click("返回", "教练")
    expect(button("切换模型")).to_have_count(0)
    fill("问教练或补充…", question)
    click("发送")
    expect(button("为什么这样练")).to_be_visible()
    assert len(calls) == count

    page.goto(url + "?coach=1")
    ask(True, serve)
    # Edits in a second tab update recall without a reload or a second copy of the profile.
    other = context.new_page()
    other.on("pageerror", lambda error: errors.append(str(error)))
    other.goto(url)
    for name in ("我的", "训练档案"):
        other.get_by_role("button", name=name, exact=True).click()
    shared = other.get_by_role("switch", name="允许当前模型参考", exact=True)
    expect(shared).to_have_attribute("aria-checked", "true")
    click("新对话")
    goal = "双反遇深球，先观察落点"
    other.get_by_role("button", name="编辑资料", exact=True).click()
    other.get_by_label("当前目标", exact=True).fill(goal)
    other.get_by_role("button", name="保存资料", exact=True).click()
    expect(page.get_by_text("当前目标 · " + goal, exact=True)).to_be_visible()
    ask(True, serve)
    # Revocation in the other tab must also clear this tab's active conversation.
    shared.click()
    expect(shared).to_have_attribute("aria-checked", "false")
    expect(other.get_by_role("switch", name="对话中参考记忆", exact=True)).to_have_attribute("aria-checked", "true")
    other.close()
    expect(page.get_by_text("今天想聊哪一拍？", exact=True)).to_be_visible()
    expect(page.get_by_text(f"模拟答复 {len(calls)}", exact=True)).to_have_count(0)
    ask(False, serve)
    authorize(True)
    ask(True, serve)
    click("我的", "训练档案")
    master.click()
    expect(master).to_have_attribute("aria-checked", "false")
    master.click()
    expect(master).to_have_attribute("aria-checked", "true")
    expect(consent).to_have_attribute("aria-checked", "false")
    click("返回", "教练")
    ask(False)

    for change_model in (False, True):
        authorize(True)
        ask(True)
        click("切换模型", "更换模型或密钥")
        if change_model:
            click("选择模型")
            fill("服务商提供的模型 ID", "gemini-demo-flash")
        path = connect()
        assert (path != first_path) == change_model
        ask(False)

    # Revoking the master switch also ends an in-flight local memory context.
    click("切换模型")
    page.get_by_text("本地教练", exact=True).last.click()
    click("新对话")
    fill("问教练或补充…", "我的目标是什么？")
    click("发送")
    expect(page.get_by_text(f"你给自己定的目标是「{goal}」。", exact=True)).to_be_visible()
    other = context.new_page()
    other.on("pageerror", lambda error: errors.append(str(error)))
    other.goto(url)
    for name in ("我的", "训练档案"):
        other.get_by_role("button", name=name, exact=True).click()
    other.get_by_role("switch", name="对话中参考记忆", checked=True).click()
    expect(page.get_by_text("记忆未开启", exact=True)).to_be_visible()
    expect(page.get_by_text(goal, exact=False)).to_have_count(0)
    fill("问教练或补充…", "我的目标是什么？")
    click("发送")
    expect(page.get_by_text("我还不能参考你的档案。", exact=False)).to_be_visible()
    other.close()
    assert not errors, errors
    browser.close()
    print("Coach memory: explicit consent, correction, privacy, reload, preview and revocation passed (mock Gemini)")
