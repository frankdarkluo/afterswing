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
side = "来球往我右侧飞，这是正手还是反手？"
serve = "二发一紧张就双误"
toss = "发球抛球不稳"
overhead = "高压非持拍手不参与定位，怎么练？"
cue_question = "上场我只记一句，记啥？"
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
    if data["question"] == overhead:
        return route.fulfill(json={})  # No usable answer: exercise the public-card fallback.
    reply = {"text": f"模拟答复 {len(calls)}"}
    if data["question"] == "二发总是出界，怎么办？":
        reply = {"text": "二发出界时，球通常落在哪里？", "options": ["过了发球线", "偏出侧线", "还不确定"]}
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

    def cue(answer):
        count = len(calls)
        fill("问教练或补充…", cue_question)
        click("发送")
        expect(page.get_by_text(answer, exact=True)).to_be_visible()
        expect(page.get_by_label("问教练或补充…", exact=True)).to_have_value("")
        assert len(calls) == count, "A cue for the visible drill reached the model"

    def spoken_visit():
        count = len(calls)
        marker = page.get_by_text("本地回应", exact=True)
        effect = "跟平时比，今天打起来有什么不同？"
        serve_effect = "今天二发的成功率跟平时比，有变化吗？"
        for text, answer in [
            ("PRIVATE-约定。等我真用过了咱再聊效果。", "练完回到这里说一声"),
            ("刚下场，那招今天用上好几回。", effect),
            ("有帮助", "不错，这次找到了对你有用的办法。"),
            ("今天练完二发我来冒个泡。到时先别问效果，咱直接收工。", "回来打个招呼就行"),
            ("那筐二发发完了。", "辛苦了，今天就到这儿。"),
            ("练完二发再问我一句效果。", "我只问一句"),
            ("那筐二发发完了。", serve_effect),
            ("十个进了八个。", "嗯，听到了。今天先到这儿。"),
            ("别在我练完二发后问我一句效果。", "好，不再追问了。"),
        ]:
            n = marker.count()
            fill("问教练或补充…", text)
            click("发送")
            expect(marker).to_have_count(n + 1)
            expect(page.get_by_text(answer).last).to_be_visible()
            expect(button("练后感受")).to_have_count(0)
            expect(button("记入训练档案")).to_have_count(0)
            assert len(calls) == count, "A spoken check-in reached the model"
        expect(page.get_by_text(effect, exact=True)).to_have_count(1)
        expect(page.get_by_text(serve_effect, exact=True)).to_have_count(1)

    def read_timeline(enabled):
        for text, answer in [
            ("我这两个月反手到底怎么了？", "PRIVATE-note"),
            ("帮我看看最近的正手和反手笔记", "想先看哪一拍"),
            ("先看反手吧", "PRIVATE-note"),
            ("那上周呢？", "没找到提到反手"),
            ("那今天呢？", "PRIVATE-note"),
            ("教练具体原话呢？", "没找到提到反手和教练原话"),
            ("我上周的反馈是什么？", "还没有这类练习的明确反馈"),
            ("上周哪些练法有帮助？", "这段时间还没有同一练法"),
            ("哪两天？", "这段时间还没有同一练法"),
            ("那现在呢？", "还没有相符的记录可供比较"),
            ("上周三哪些练法没帮助？", "这个时段还查不了"),
        ]:
            read(text, answer if enabled else "开启对话记忆")
        read("这次别查我的笔记，最近反手怎么了？", "这次不查笔记")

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
        scope = page.get_by_text("切换或重新保存模型后需重新授权", exact=False)
        expect(scope).to_have_count(0)
        consent.click()
        expect(scope).to_be_visible()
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
        card, label = {serve: ("sv-20", "双误"), toss: ("sv-01", "抛球"), question: ("bh-02", "转肩")}[text]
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

    def guarded(text):
        observation = page.get_by_text("换个观察点：按自己的节奏打 3 球。", exact=False)
        n, count = observation.count(), len(calls)
        fill("问教练或补充…", text)
        click("发送")
        expect(observation).to_have_count(n + 1)
        expect(button("纠正这条建议")).to_have_count(0)
        expect(button("重新发送")).to_have_count(0)
        assert len(calls) == count, "A private or in-session veto reached the model"

    # Private strings originate in real UI controls, before a coach requirement can override the drill.
    page.goto(url)
    click("随手记")
    fill("今天打得怎么样？", "今天双反练了半小时，PRIVATE-note")
    click("保存", "完成", "教练")
    fill("问教练或补充…", question + "PRIVATE-question")
    click("发送")
    cue("落地前先转肩。")
    click("练后感受", "还不确定", "修改感受")
    fill("补一句感受（选填）", "PRIVATE-reflection")
    click("保存感受")
    expect(button("保存感受")).to_have_count(0)
    click("为什么这样练", "和我的情况不符")
    expect(button("撤销纠正")).to_be_visible()
    expect(page.get_by_text("落地前先转肩。", exact=True)).to_have_count(0)
    cue("你说刚才的判断不对，我就不再拿它当作练习的依据。")
    expect(button("撤销纠正")).to_be_visible()
    assert not calls

    click("我的", "训练档案", "编辑资料")
    fill("当前目标", goal)
    click("右手", "双反", frequency, "有")
    fill("教练当前要求（可选）", "PRIVATE-coach")
    click("保存资料")
    expect(page.get_by_text(goal, exact=True)).to_be_visible()
    expect(master).to_have_attribute("aria-checked", "false")
    click("返回", "教练 API 设置")
    fill("粘贴 API 密钥", key)
    first_path = connect(via_profile=True)
    # The last user turn is visible even without notebook permission. Its recall is chat-only.
    count = len(calls)
    fill("问教练或补充…", "第一盘一发都打长了，二发失误两回，都挂网了。")
    click("发送")
    expect(page.get_by_text(f"模拟答复 {count + 1}", exact=True)).to_be_visible()
    fill("问教练或补充…", "PRIVATE-核对。刚才说第一盘二发是长了还是下网？")
    click("发送")
    expect(page.get_by_text("你刚才说的是二发下网了。", exact=True)).to_be_visible()
    expect(button("练后感受")).to_have_count(0)
    assert len(calls) == count + 1
    fill("问教练或补充…", "截击后怎么回位？")
    click("发送")
    expect(page.get_by_text(f"模拟答复 {count + 2}", exact=True)).to_be_visible()
    assert not calls[-1][1]["recent"]
    expect(page.get_by_text("你刚才说的是二发下网了。", exact=True)).to_be_visible()
    click("新对话")
    fill("问教练或补充…", "我刚说首盘二发是长了还是下网？")
    click("发送")
    expect(page.get_by_text("还不能确定那次二发的落点")).to_be_visible()
    assert len(calls) == count + 2
    # A local aside breaks the pair: "second" can no longer mean the old second option.
    fill("问教练或补充…", "二发总是出界，怎么办？")
    click("发送")
    expect(button("偏出侧线")).to_be_visible()
    read("我的目标是什么？", "开启对话记忆")
    fill("问教练或补充…", "第二种。")
    click("发送")
    expect(page.get_by_text(f"模拟答复 {count + 4}", exact=True)).to_be_visible()
    assert not calls[-1][1]["recent"]
    expect(page.get_by_text("先别追边线")).to_have_count(0)
    click("新对话")
    spoken_visit()
    # A saved hand is not usable until local memory is enabled.
    read(side, "右手持拍是正手位，左手持拍是反手位")
    read("你还记得我现在的目标吗？", "开启对话记忆")
    read("我这周练了多久？", "还不能查看你的训练记录")
    read("我的教练让我练什么？", "还不能参考你的档案")
    read_timeline(False)
    expect(page.get_by_text("PRIVATE-coach")).to_have_count(0)
    expect(page.get_by_text(goal)).to_have_count(0)
    # No memory permission or live request is needed to listen. The next real request must still have no history.
    count = len(calls)
    for text, answer in [
        ("我这反手感觉弯不下腰", "平时做这个动作也受限"),
        ("是的", "平时做这个动作也受限或不舒服吗"),
        ("平时也受限。", "先暂停"),
        ("我就想吐槽一下，先别给我安排练习", "我在听"),
        ("还是很难过。", "我在听"),
        ("明天想练双反接深球，可是腰不太舒服。", "先暂停"),
    ]:
        fill("问教练或补充…", text)
        click("发送")
        expect(page.get_by_text(answer).last).to_be_visible()
        expect(button("纠正这条建议")).to_have_count(0)
        assert len(calls) == count
    ask(False)
    click("我的", "训练档案")
    master.focus()
    master.press("Space")
    expect(master).to_have_attribute("aria-checked", "true")
    click("返回", "教练")
    # The model is selected but has no consent. Private turns must also stay out of the next request's recent[].
    read(side, "你用右手持拍，右边来球通常在正手位")
    click("我的", "训练档案", "编辑资料", "左手", "保存资料")
    expect(consent).to_have_attribute("aria-checked", "false")
    click("返回", "教练")
    read(side, "你用左手持拍，右边来球通常在反手位")
    fill("问教练或补充…", overhead)
    click("发送")
    expect(button("重新发送")).to_be_visible()
    cue("右手找球，左手再打。")
    expect(button("看技术卡 · 非持拍手不参与定位")).to_be_visible()
    expect(button("重新发送")).to_be_visible()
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
    read_timeline(True)
    guarded(question)
    ask(False, toss)  # The unrelated request still has its public candidates and no private history.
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
    guarded(question)
    authorize(True)
    spoken_visit()
    read(side, "你用左手持拍，右边来球通常在反手位")
    read("我的目标是什么？", goal)
    read("本周一共练了几分钟？", "本周共记了 30 分钟")
    read("我本周的反馈是什么？", "当时你觉得「还不确定」")
    read("现在还有用吗？", "已纠正或停用")
    ask(True)
    # Dismissing feedback is session-only. Explicitly saving it affects a fresh conversation.
    for save in (False, True):
        click("新对话")
        ask(True, serve, corrected=False)
        cue("挥满，劲给旋转。")
        expect(button("看技术卡 · 二发不敢挥")).to_be_visible()
        count = len(calls)
        click("纠正这条建议", "发送")
        expect(page.get_by_text("本地回应", exact=True)).to_be_visible()
        cue("你说刚才的判断不对，我就不再拿它当作练习的依据。")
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
            for path in (("首页",), ("首页", "日历"), ("我的",)):
                click(*path, "教练")
                expect(button("记入训练档案")).to_be_visible()
            for prompt in [toss, "正手击球点太挤", "半截击怎么练", "正手下网"]:
                count = len(calls)
                fill("问教练或补充…", prompt)
                click("发送")
                expect(page.get_by_text(f"模拟答复 {count + 1}", exact=True)).to_be_visible()
                payload = calls[-1][1]
                assert len(payload["recent"]) <= 6
                assert all(set(m) == {"role", "text"} for m in payload["recent"])
                assert not any("和我的情况不符" in m["text"] for m in payload["recent"])
            guarded(serve)  # Still held beyond six messages, without promoting the dismissal to memory.
            assert not any("双误" in s for s in payload["memory"].get("corrected", []))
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
    # The empty chat no longer prints the profile. A local read must still update in place.
    read("我的目标是什么？", goal)
    goal = "双反遇深球，先观察落点"
    other.get_by_role("button", name="编辑资料", exact=True).click()
    other.get_by_label("当前目标", exact=True).fill(goal)
    other.get_by_role("button", name="保存资料", exact=True).click()
    expect(page.get_by_text(f"你给自己定的目标是「{goal}」。", exact=True)).to_be_visible()
    ask(True, serve)
    # Revocation in the other tab must also clear this tab's active conversation.
    shared.click()
    expect(shared).to_have_attribute("aria-checked", "false")
    expect(other.get_by_role("switch", name="对话中参考记忆", exact=True)).to_have_attribute("aria-checked", "true")
    other.close()
    expect(page.get_by_text("试着问问", exact=True)).to_be_visible()
    expect(button("训练记忆设置")).to_contain_text("记忆未共享")
    expect(page.get_by_text(f"模拟答复 {len(calls)}", exact=True)).to_have_count(0)
    guarded(serve)
    ask(False, toss)
    authorize(True)
    ask(True, serve)
    click("我的", "训练档案")
    master.click()
    expect(master).to_have_attribute("aria-checked", "false")
    master.click()
    expect(master).to_have_attribute("aria-checked", "true")
    expect(consent).to_have_attribute("aria-checked", "false")
    click("返回", "教练")
    guarded(question)
    ask(False, toss)

    for change_model in (False, True):
        authorize(True)
        ask(True)
        click("切换模型", "更换模型或密钥")
        if change_model:
            click("选择模型")
            fill("服务商提供的模型 ID", "gemini-demo-flash")
        path = connect()
        assert (path != first_path) == change_model
        guarded(question)
        ask(False, toss)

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
    cue("轻轻接，少往前送。")
    expect(button("收起练法")).to_be_visible()
    expect(button(card)).to_be_visible()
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
    fill("搜索动作或问题", "击球点太靠后")
    expect(button("截击 · 击球点太靠后")).to_be_visible()
    expect(button("放小球 · 击球点太靠后")).to_be_visible()
    title = "手腕乱翻，拍面不稳"
    fill("搜索动作或问题", "反手截击手腕不稳")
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
    click("试一组")
    cue("拍面稳住，别临时翻。")
    click("练后感受", "没帮助", "发送", "记入训练档案")
    expect(page.get_by_text("已记入训练档案", exact=True)).to_be_visible()
    click("新对话", "提问历史")
    expect(page.get_by_text(" · " + draft)).to_have_count(1)
    expect(page.get_by_text("慢放看哪里")).to_have_count(0)
    expect(page.get_by_text(cue_question)).to_have_count(0)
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
        ("暂时不适用", "这组先放下"),
        ("我还没试过", "等有机会试过"), ("没帮助", "这个练法先放下"),
    ]:
        click("新对话")
        composer.fill(half)
        click("发送")
        expect(button("纠正这条建议")).to_be_visible()
        composer.fill(rating)
        click("发送")
        expect(page.get_by_text(reply)).to_be_visible()
        cue({
            "暂时不适用": "这次条件不合适，不等于以后都不适合。",
            "没帮助": "这次没帮上忙，再照做一遍未必有用。先看看卡在哪一步，别的场合还可以分开看。",
        }.get(rating, "先放低，弹起就接。"))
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
    click("发送", "首页", "教练")
    expect(button("记入训练档案")).to_be_visible()
    click("首页", "随手记")
    fill("今天打得怎么样？", fast)
    click("保存", "要不要让教练看看？")
    expect(composer).to_have_value(fast)
    click("发送")
    expect(page.get_by_text(fast, exact=True)).to_have_count(2)
    expect(button("看技术卡 · " + title)).to_have_count(1)
    composer.fill("快球正手截击手腕不稳，怎么练？")
    click("发送")
    expect(button("看技术卡 · " + title)).to_have_count(2)
    cue("拍面稳住，别临时翻。")
    click("新对话")
    composer.fill("正手快球下网，手腕麻木。")
    click("发送")
    expect(page.get_by_text("先停下让你不舒服的动作", exact=False)).to_be_visible()
    expect(button("练后感受")).to_have_count(0)
    click("新对话", "首页", "随手记")
    loss = "我今天打得超级烂，又输给对手了，反手总是跟不上对方节奏"
    fill("今天打得怎么样？", loss)
    click("保存", "要不要让教练看看？")
    expect(page.get_by_text("想先聊聊刚才的感受")).to_be_visible()
    expect(composer).to_have_value("")
    expect(page.get_by_text(loss, exact=True)).to_be_visible()
    expect(button("练后感受")).to_have_count(0)
    composer.fill("先聊聊吧")
    click("发送")
    expect(page.get_by_text("我在听")).to_be_visible()
    expect(button("练后感受")).to_have_count(0)
    composer.fill("双反遇到深球怎么练？")
    click("发送")
    expect(button("练后感受")).to_be_visible()
    # A rejection embedded in a private read should retire the visible cue in this chat,
    # without saving either the lookup or a permanent correction.
    for mixed in ("我不是准备晚，回顾我最近的反手笔记。", "这条建议不对，翻翻我最近的反手笔记。"):
        context, page = fresh_notebook()
        page.goto(url)
        click("教练")
        drill = "双反接深球总来不及，怎么练？"
        fill("问教练或补充…", drill)
        click("发送")
        expect(button("为什么这样练")).to_be_visible()
        read(mixed, "开启对话记忆")
        fill("问教练或补充…", drill)
        click("发送")
        expect(page.get_by_text("留出手臂的位置").first).to_be_visible()
        click("新对话", "提问历史")
        expect(page.get_by_text(mixed)).to_have_count(0)
        context.close()
    assert len(calls) == count
    # A prefilled calendar comparison stays local even with a connected provider.
    context, page = fresh_notebook()
    page.clock.set_fixed_time("2026-12-19T12:00:00Z")
    page.goto(url)
    click("日历")
    for day, words in [("04", "PRIVATE-first 反手接快球，拍子还没带到后面。"),
                       ("17", "PRIVATE-later 第二盘反手跟不上了。两盘来球差不多，最先乱的是脚步，不是转肩。")]:
        click(f"2026-12-{day}，0条记录", "补记这天")
        fill("今天打得怎么样？", words)
        click("保存")
        expect(page.get_by_text(words, exact=True)).to_be_visible()
    click("我的", "教练 API 设置")
    fill("粘贴 API 密钥", key)
    connect()
    count = len(calls)
    for enabled in [False, True]:
        if enabled:
            click("我的", "训练档案")
            page.get_by_role("switch", name="对话中参考记忆", exact=True).click()
        click("首页", "日历", "请教练对照")
        expect(page.get_by_text("仅本机查阅", exact=True)).to_be_visible()
        click("发送")
        expect(page.get_by_text("PRIVATE-later" if enabled else "开启对话记忆").last).to_be_visible()
        if not enabled:
            expect(page.get_by_text("PRIVATE-first")).to_have_count(0)
        assert len(calls) == count
    # Refer back to exactly these two notes. Asking why doesn't create a new feedback target.
    fill("问教练或补充…", "那今天怎么练？")
    click("发送")
    expect(page.get_by_text("还在找位置。")).to_be_visible()
    expect(button("看技术卡 · 到球附近没有小步调整")).to_be_visible()
    snap("diary-practice")
    fill("问教练或补充…", "为什么今天建议我这样练，而不是继续上个月的练法？")
    click("发送")
    expect(page.get_by_text("上个月那组练完怎么样")).to_be_visible()
    expect(button("练后感受")).to_have_count(1)
    click("练后感受", "没帮助", "发送")
    fill("问教练或补充…", "为什么？")
    click("发送")
    expect(page.get_by_text("别的场合还可以分开看")).to_be_visible()
    expect(button("记入训练档案")).to_have_count(1)
    assert len(calls) == count
    click("记入训练档案")
    expect(page.get_by_text("已记入训练档案")).to_be_visible()
    click("新对话")
    read("上次反手练习有没有帮助？", "落地时看站位")
    fill("问教练或补充…", "结合我这两个月的反手日记，今天怎么练？")
    click("发送")
    expect(page.get_by_text("请球友往反手喂两球，一慢一快")).to_be_visible()
    expect(page.get_by_text("还在找位置。")).to_have_count(0)
    assert len(calls) == count
    ask(False)  # Neither the comparison question nor the private reply is in recent[].
    context.close()

    # Spoken agreements end with the current chat, even with the built-in coach.
    context, page = fresh_notebook()
    page.goto(url)
    click("教练")
    spoken_visit()
    click("新对话")
    expect(button("提问历史")).to_have_count(0)
    context.close()

    # A pin is permission for one related question, not permission to log a practice.
    context, page = fresh_notebook()
    page.clock.set_fixed_time("2026-12-19T12:00:00Z")
    page.goto(url)
    click("教练", "训练记忆设置")
    page.get_by_role("switch", name="对话中参考记忆", exact=True).click()
    click("去问教练", "首页", "选择首页内容", "练习目录", "双反总慢半拍？", "记作下次重点")
    page.clock.set_fixed_time("2026-12-20T12:00:00Z")
    page.reload()
    click("教练")
    fill("问教练或补充…", "今天反手还是有点赶")
    click("发送")
    expect(page.get_by_text("后来有机会试试吗？")).to_have_count(1)
    fill("问教练或补充…", "还没试")
    click("发送")
    expect(page.get_by_text("没关系，等有机会试过再聊感受。")).to_be_visible()
    expect(button("记入训练档案")).to_have_count(0)
    page.reload()
    click("教练")
    expect(button("提问历史")).to_have_count(0)
    fill("问教练或补充…", "今天反手还是有点赶")
    click("发送")
    expect(button("练后感受")).to_be_visible()
    expect(page.get_by_text("后来有机会试试吗？")).to_have_count(0)
    context.close()

    # One real attempt without an outcome; a different suggestion is not a second attempt.
    context, page = fresh_notebook()
    page.clock.set_fixed_time("2026-12-01T12:00:00Z")
    page.goto(url)
    for text in ("我在练习时接快一发，试了缩短引拍。", "教练建议我在练习时接快一发先分腿垫步。PRIVATE-idea"):
        click("随手记")
        fill("今天打得怎么样？", text)
        click("保存", "完成")
    page.clock.set_fixed_time("2026-12-22T12:00:00Z")
    click("我的", "教练 API 设置")
    fill("粘贴 API 密钥", key)
    click("测试并保存", "设置训练记忆")
    for name in ("对话中参考记忆", "允许当前模型参考"):
        page.get_by_role("switch", name=name, exact=True).click()
    click("确认允许", "去问教练")
    count = len(calls)
    issue = "今天我在练习时接快一发又有点赶了"
    fill("问教练或补充…", issue)
    click("发送")
    expect(page.get_by_text("缩短引拍」，当时感觉怎么样？")).to_be_visible()
    read("有帮助，但是我以后不想再练这招了", "帮上忙了")
    guarded("练习时接快一发怎么练？")
    read("接快一发还有什么可以试？", "分腿垫步」，我还没找到你亲自试过的记录")
    expect(button("记入训练档案")).to_have_count(0)
    assert len(calls) == count
    for i, text in enumerate((question, issue), 1):
        if i == 2:
            page.reload()
            click("教练")
        fill("问教练或补充…", text)
        click("发送")
        expect(page.get_by_text(f"模拟答复 {count + i}", exact=True)).to_be_visible()
        assert calls[-1][1]["question"] == text and not calls[-1][1]["recent"]
    expect(page.get_by_text("当时感觉怎么样？")).to_have_count(0)
    context.close()
    assert not errors, errors
    browser.close()
    print("Coach memory: consent, private lookups, net drill, technique handoff, follow-up, feedback, reload, correction and revocation passed (mock Gemini)")
