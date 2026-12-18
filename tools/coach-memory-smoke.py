"""Exercise real profile/consent controls in a fresh notebook. No requests leave loopback."""

import json
from pathlib import Path
import secrets
import shutil
import sys
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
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

    def fresh_notebook():
        context = browser.new_context(viewport={"width": 375, "height": 812}, locale="zh-CN", service_workers="block")
        context.route("**/*", service)
        context.route_web_socket("**/*", lambda ws: ws.close())
        context.set_default_timeout(5000)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        return context, page

    context, page = fresh_notebook()
    master = page.get_by_role("switch", name="对话中参考记忆", exact=True)
    consent = page.get_by_role("switch", name="允许当前模型参考", exact=True)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def click(*names):
        for name in names:
            button(name).click()

    def fill(name, value):
        page.get_by_label(name, exact=True).fill(value)

    def snap(name):
        if screens:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=screens / f"{name}.png", animations="disabled")

    def read(text, answer):
        marker = page.get_by_text("本机查阅", exact=True)
        n, count = marker.count(), len(calls)
        fill("问教练或补充…", text)
        click("发送")
        expect(marker).to_have_count(n + 1)
        expect(page.get_by_text(answer).last).to_be_visible()
        expect(page.get_by_label("问教练或补充…", exact=True)).to_have_value("")
        assert len(calls) == count, "A private lookup reached the model"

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
    read("你还记得我现在的目标吗？", "开启对话记忆")
    read("我这周练了多久？", "还不能查看你的训练记录")
    read("我的教练让我练什么？", "还不能参考你的档案")
    expect(page.get_by_text("PRIVATE-coach")).to_have_count(0)
    expect(page.get_by_text(goal)).to_have_count(0)
    ask(False)
    click("我的", "训练档案")
    master.focus()
    master.press("Space")
    expect(master).to_have_attribute("aria-checked", "true")
    click("返回", "教练")
    # The model is selected but has no consent. Private turns must also stay out of the next request's recent[].
    read("你还记得我现在的目标吗？", goal)
    read("我平时一周打几次？", frequency)
    expect(page.get_by_text(frequency)).not_to_contain_text("左手")
    expect(page.get_by_text(frequency)).not_to_contain_text("双反")
    read("我这周练了多久？", "本周共记了 30 分钟")
    read("那上周呢？", "上周还没有训练记录")
    snap("01-local-lookups")
    read("那本月呢？", "本月共记了 30 分钟")
    read("那上个月呢？", "上月还没有训练记录")
    read("上周三一共打了多少球？", "我一次能查一个时段")
    read("我的教练让我练什么？", "PRIVATE-coach")
    read("我之前哪些练法有用？", "同一练法有两天")
    read("我否定过什么？", "你纠正或停用过")
    ask(False)
    # A journal instruction is a local draft, even with a live connection.
    note = "今天练了 45 分钟，只记录，别分析。PRIVATE-draft"
    count = len(calls)
    fill("问教练或补充…", note)
    click("发送")
    expect(page.get_by_label("今天打得怎么样？", exact=True)).to_have_value(note)
    click("取消编辑", "教练")
    assert len(calls) == count
    authorize(False)
    # Merely reviewing or declining consent is not a new conversation.
    expect(page.get_by_text(f"模拟答复 {len(calls)}", exact=True)).to_be_visible()
    click("新对话")
    ask(False)
    authorize(True)
    read("我的目标是什么？", goal)
    read("本周一共练了几分钟？", "本周共记了 30 分钟")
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
        if not save:
            for tab in ("今天", "日历", "我的"):
                click(tab, "教练")
                expect(button("记入训练档案")).to_be_visible()
            for prompt in ["发球抛球不稳", "正手击球点太挤", "半截击怎么练", "正手下网", serve]:
                count = len(calls)
                fill("问教练或补充…", prompt)
                click("发送")
                expect(page.get_by_text(f"模拟答复 {count + 1}", exact=True)).to_be_visible()
                payload = calls[-1][1]
                assert len(payload["recent"]) <= 6
                assert all(set(m) == {"role", "text"} for m in payload["recent"])
                assert not any("和我的情况不符" in m["text"] for m in payload["recent"])
            assert "sv-20" not in [row["id"] for row in payload.get("cards", [])]
            assert not any("双误" in s for s in payload["memory"].get("corrected", []))
            expect(button("纠正这条建议")).to_have_count(0)
            snap("session-only")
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

    # Remove the human coach's instruction so the built-in coach can suggest a net drill.
    count = len(calls)
    click("我的", "训练档案", "编辑资料", "没有", "保存资料")
    expect(button("编辑资料")).to_be_visible()
    master.click()
    expect(master).to_have_attribute("aria-checked", "true")
    click("返回", "教练", "新对话")
    drop = "网前截击放小球太深，怎么办？"
    card = "看技术卡 · 截击放小球总是太深"
    fill("问教练或补充…", drop)
    click("发送", card)
    expect(button("看动作示范")).to_be_visible()
    click("问教练")
    expect(button("练后感受")).to_have_count(0)
    click("试一组")
    expect(page.get_by_text("先截深一球")).to_be_visible()
    expect(page.get_by_text("第一跳比深截击更靠近网")).to_be_visible()
    snap("02-net-drill")
    click("练后感受", "没帮助")
    expect(page.get_by_label("问教练或补充…", exact=True)).to_have_value("刚才这个练习，没帮助。")
    expect(button("记入训练档案")).to_have_count(0)
    click("发送", "记入训练档案")
    expect(page.get_by_text("已记入训练档案", exact=True)).to_be_visible()
    page.reload()
    click("教练")
    expect(page.get_by_text("记忆已开启", exact=True)).to_be_visible()
    expect(button("试一组")).to_have_count(0)
    expect(button(card)).to_have_count(0)
    if button("新对话").count():
        click("新对话")
    read("之前哪些截击练习没帮助？", "轻轻接，少往前送")
    read("之前哪些截击建议被我纠正过？", "还没有相符的纠正记录")
    fill("问教练或补充…", drop)
    click("发送")
    expect(page.get_by_text("上次那组先放下")).to_be_visible()
    expect(page.get_by_text("哪一次最容易控制第一跳")).to_be_visible()
    expect(button(card)).to_have_count(0)
    snap("03-net-recall")
    click("新对话", "提问历史")
    expect(page.get_by_text(drop).first).to_be_visible()
    expect(page.get_by_text("之前哪些截击")).to_have_count(0)
    click("收起提问历史")

    # A private lookup interrupts clarification. A new stroke must not be saved as the missing detail.
    fill("问教练或补充…", "正手总下网，怎么练？")
    click("发送")
    expect(button("修改问题")).to_be_visible()
    read("我这周练了多久？", "本周共记了 30 分钟")
    expect(button("修改问题")).to_have_count(0)
    half = "半截击总打到拍框，怎么练？"
    fill("问教练或补充…", half)
    click("发送")
    expect(button("看技术卡 · 半截击总打到拍框")).to_be_visible()
    click("纠正这条建议", "发送", "记入训练档案")
    expect(page.get_by_text("已记入训练档案", exact=True)).to_be_visible()
    click("新对话", "提问历史")
    expect(page.get_by_text(" · " + half)).to_have_count(1)
    expect(page.get_by_text("正手总下网，怎么练？")).to_have_count(0)
    click("收起提问历史")
    read("之前哪些截击建议被我纠正过？", "半截击 · 先放低，弹起就接")
    read("之前哪些截击练习没帮助？", "截击放小球 · 轻轻接，少往前送")
    snap("04-feedback-history")
    assert len(calls) == count
    context.close()

    # No account, shared memory or earlier drills: search and the coach must open the same take.
    context, page = fresh_notebook()
    page.goto(url)
    click("我的", "训练档案")
    page.get_by_role("switch", name="对话中参考记忆", checked=False).click()
    click("返回", "教练", "技术")
    fill("搜索动作或问题，比如下网", "击球点太靠后")
    expect(button("截击 · 击球点太靠后")).to_be_visible()
    expect(button("放小球 · 击球点太靠后")).to_be_visible()
    title = "手腕乱翻，拍面不稳"
    fill("搜索动作或问题，比如下网", "反手截击手腕不稳")
    click(title)

    def check_backhand():
        click("看动作示范")
        page.wait_for_function("""() => {
          const film = document.querySelector('video')
          return film?.currentSrc.endsWith('vo.backhand-light.mp4') && film.readyState >= 1
        }""")
        href = page.get_by_role("link", name="打开 3D 动作").get_attribute("href")
        shot = dict(parse_qsl(urlsplit(href).query))
        assert shot["from"] == "vo-03" and shot["stroke"] == "vo.backhand", shot
        assert (shot["phase"], shot["until"], shot["view"]) == ("step", "follow", "front"), shot

    check_backhand()
    click("就这条问教练")
    composer = page.get_by_label("问教练或补充…", exact=True)
    prompt = f"反手截击，{title}，怎么练？"
    expect(composer).to_have_value(prompt)
    expect(button("新对话")).to_have_count(0)
    draft = prompt + "慢球时也这样。"
    composer.fill(draft)
    click("技术", "截击", "半截击总打到拍框", "回到提问草稿")
    expect(composer).to_have_value(draft)
    click("发送", "看技术卡 · " + title)
    check_backhand()
    click("问教练")
    read("慢放看哪里？", "拍头仍高过手腕")
    snap("05-continued")
    click("试一组", "练后感受", "没帮助", "发送", "记入训练档案")
    expect(page.get_by_text("已记入训练档案", exact=True)).to_be_visible()
    click("新对话", "提问历史")
    expect(page.get_by_text(" · " + draft)).to_have_count(1)
    expect(page.get_by_text("慢放看哪里")).to_have_count(0)
    click("收起提问历史")

    # A follow-up retains the original drill's context; a personal lookup breaks that association.
    composer.fill(half)
    click("发送")
    expect(button("纠正这条建议")).to_be_visible()
    read("之前哪些慢球截击练习没帮助？", "稳住截击拍面")
    expect(button("纠正这条建议")).to_have_count(0)
    for n, text in enumerate(("这个练法没帮助，还是会打框。", "和我的情况不符。"), 1):
        composer.fill(text)
        click("发送")
        expect(page.get_by_text("本地回应", exact=True)).to_have_count(n)
        expect(button("记入训练档案")).to_have_count(0)
    read("之前哪些半截击练习没帮助？", "还没有相符的「没帮助」记录")
    read("之前哪些截击建议被我纠正过？", "还没有相符的纠正记录")
    for rating, reply in [
        ("有帮助", "相近的球速"), ("还不确定", "不用急着下结论"),
        ("我还没试过", "等有机会试过"), ("没帮助", "这个练法先放下"),
    ]:
        click("新对话")
        composer.fill(half)
        click("发送")
        expect(button("纠正这条建议")).to_be_visible()
        composer.fill(rating)
        click("发送")
        expect(page.get_by_text(reply)).to_be_visible()
        expect(button("记入训练档案")).to_be_visible()
    composer.fill("换个练法")
    click("发送")
    expect(page.get_by_text("先不挥拍")).to_be_visible()
    expect(button("记入训练档案")).to_have_count(0)
    snap("06-another-look")
    # Same card, independent sides; a tab switch is not an implicit reset.
    click("新对话")
    # This notebook already has an ineffective *slow* trial from a previous chat.
    fast = "快球反手截击手腕不稳"
    composer.fill(fast)
    click("发送")
    expect(button("看技术卡 · " + title)).to_have_count(1)
    composer.fill("这条建议不对。")
    click("发送", "今天", "教练")
    expect(button("记入训练档案")).to_be_visible()
    click("今天", "记今天")
    fill("今天打得怎么样？", fast)
    click("保存", "要不要让教练看看？")
    expect(composer).to_have_value(fast)
    click("发送")
    expect(page.get_by_text(fast, exact=True)).to_have_count(2)
    expect(button("看技术卡 · " + title)).to_have_count(1)
    composer.fill("快球正手截击手腕不稳，怎么练？")
    click("发送")
    expect(button("看技术卡 · " + title)).to_have_count(2)
    click("新对话")
    composer.fill("正手快球下网，手腕麻木。")
    click("发送")
    expect(page.get_by_text("先停下让你不舒服的动作", exact=False)).to_be_visible()
    expect(button("练后感受")).to_have_count(0)
    assert len(calls) == count
    assert not errors, errors
    browser.close()
    print("Coach memory: consent, private lookups, net drill, technique handoff, follow-up, feedback, reload, correction and revocation passed (mock Gemini)")
