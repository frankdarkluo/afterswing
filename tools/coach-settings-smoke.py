"""Offline UI check. Only test doubles see these throwaway credentials."""

import json
import secrets
import shutil
import sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
key, other = secrets.token_hex(24), secrets.token_hex(24)
local_code = secrets.token_hex(24)
loopback = "http://127.0.0.1:18765/v1"
local_calls = []
errors, calls = [], []
google = "generativelanguage.googleapis.com"


def service(route):
    request = route.request
    host = urlparse(request.url).hostname
    if request.url == loopback + "/chat/completions":
        assert request.headers.get("authorization") == "Bearer " + local_code
        body = request.post_data_json
        local_calls.append(body)
        assert key not in request.post_data and other not in request.post_data
        text = "先看抛球。" if "发球抛球不稳" in body["messages"][-1]["content"] else "先把胸口转向侧网。"
        reply = json.dumps({"text": text, "options": [], "cardId": "bh-02"})
        if not body["stream"]:
            return route.fulfill(json={"choices": [{"message": {"content": reply}}]})
        delta = json.dumps({"choices": [{"delta": {"content": reply}}]})
        return route.fulfill(content_type="text/event-stream", body=f"data: {delta}\n\ndata: [DONE]\n\n")
    if urlparse(request.url).netloc == urlparse(url).netloc:
        return route.continue_()
    if host not in (google, "gateway.example"):
        errors.append("Unexpected outbound request")
        return route.abort()
    if key in request.url or other in request.url:
        errors.append("Secret in URL")
    auth = request.headers.get("x-goog-api-key" if host == google else "authorization")
    if auth != (key if host == google else "Bearer " + other):
        errors.append("Credential mismatch")
    if request.method == "GET":
        return route.fulfill(
            json={
                "models": [
                    {"name": "models/gemini-demo-pro", "supportedGenerationMethods": ["generateContent"]},
                    {"name": "models/gemini-demo-flash", "supportedGenerationMethods": ["generateContent"]},
                    {"name": "models/gemini-embed", "supportedGenerationMethods": ["embedContent"]},
                ]
            }
        )
    if (
        host == google
        and len(calls) == 0
        and not request.url.endswith("/models/gemini-3.8-flash:generateContent")
    ):
        errors.append("Wrong default Gemini model")
    if "denied-model" in request.url:
        return route.fulfill(status=403, body=key)
    body = request.post_data_json
    data = json.loads(
        body["contents"][0]["parts"][0]["text"] if host == google else body["messages"][-1]["content"]
    )
    calls.append(data)
    value = data["question"]
    if value in ("触发失败", "二发总是出界", "也会", "双反遇到深球怎么准备？", "引拍还是太大"):
        return route.fulfill(status=403, body=key)
    reply = (
        {"text": "平时对拉也会吗？", "options": ["也会", "只有比赛会"]}
        if value == "双反很赶"
        else {"text": "先把球送回中路。", "options": []}
    )
    if value == "遇到深球，双反总是来不及。":
        reply = {
            "text": "遇到深球，你更想怎么处理？",
            "options": ["想留在底线借力，但引拍太大被挤到", "想退一步再打"],
            "cardId": "bh-02",
        }
    if value.startswith("想留在底线"):
        assert data["cards"][0]["id"] == "bh-05"
        reply = {
            "text": "想留在底线借力，可以先缩短引拍。像转动方向盘一样，让肩膀带着两只手一起转。看看来球落地时，拍子是不是已经准备好了。",
            "options": [],
            "cardId": "bh-05",
        }
    text = json.dumps(reply)
    if host == google and "streamGenerateContent" in request.url:
        packet = lambda s: (
            "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": s}]}}]}) + "\n\n"
        )
        return route.fulfill(content_type="text/event-stream", body=packet(text[:24]) + packet(text[24:]))
    if host == google:
        route.fulfill(json={"candidates": [{"content": {"parts": [{"text": text}]}}]})
    else:
        route.fulfill(json={"choices": [{"message": {"content": text}}]})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale="zh-CN")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", service)
    page.set_default_timeout(4800)

    def click(s):
        page.get_by_role("button", name=s, exact=True).click()

    def field(s):
        return page.get_by_label(s, exact=True)

    def see(s):
        expect(page.get_by_text(s, exact=True).last).to_be_visible()

    def check_chat_size(*messages):
        for message in messages:
            expect(page.get_by_text(message, exact=True).last).to_have_css("font-size", "15px")
        expect(field("问教练或补充…")).to_have_css("font-size", "15px")

    def check_handoff_row(width):
        memory, handoff = [page.get_by_role("button", name=name, exact=True).bounding_box()
                           for name in ("训练记忆设置", "安排训练")]
        assert abs(memory["y"] - handoff["y"]) < 1 and handoff["x"] + handoff["width"] <= width

    # Hold one request in the page so cancellation and motion are deterministic.
    page.add_init_script("""
      const originalFetch = window.fetch
      function partialResponse() {
        const enc = new TextEncoder()
        const frame = text => enc.encode('data: ' + JSON.stringify({candidates:[{content:{parts:[{text}]}}]}) + '\\n\\n')
        const body = new ReadableStream({start(controller) {
          controller.enqueue(frame('{"text":"先看这一拍'))
          window.finishReply = () => {
            controller.enqueue(frame('，再看下一拍。","options":[],"cardId":"bh-05"}'))
            controller.close()
          }
        }})
        return Promise.resolve(new Response(body,{headers:{'Content-Type':'text/event-stream'}}))
      }
      window.fetch = (url, init) => init?.body?.includes('双反分段验证') && url.includes('streamGenerateContent')
        ? partialResponse()
        : init?.body?.includes('请稍等')
        ? new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
        : originalFetch(url, init)
    """)
    page.goto(url)
    click("我的")
    expect(page.get_by_role("button", name="连接", exact=True)).to_have_count(0)
    click("教练 API 设置")
    click("密钥和隐私")
    expect(page.get_by_text("连接测试不附带对话或档案。")).to_be_visible()
    expect(page.get_by_text("只有在「我的 → 训练档案」单独允许当前模型后")).to_be_visible()
    click("密钥和隐私")
    field("粘贴 API 密钥").fill(key)
    assert field("粘贴 API 密钥").get_attribute("type") == "password"
    see("Gemini 3.8 Flash")
    click("测试并保存")
    see("已连接教练")
    click("开始问教练")
    assert len(calls) == 1 and calls[0]["recent"] == []
    see("遇到深球，双反怎么提前准备？")
    see("正手对拉怎么打得又深又稳？")
    see("二发紧张时，怎么减少双误？")
    page.set_viewport_size({"width": 590, "height": 770})
    page.evaluate("""() => { window.confirm=()=>true
        window.SpeechRecognition=class {
          start(){this.onerror();this.onend()}
          abort(){}
        } }""")
    click("语音输入")
    see("未能识别，可以用键盘继续输入。")
    expect(page.get_by_role("button", name="语音输入", exact=True)).to_be_visible()
    box = field("问教练或补充…").locator("..").bounding_box()
    # The dock now shares the app's 560 px column with 18 px gutters.
    assert abs(box["width"] - (560 - 2 * 18)) <= 1 and box["height"] <= 52, box
    click("遇到深球，双反怎么提前准备？")
    expect(field("问教练或补充…")).to_have_value("遇到深球，双反怎么提前准备？")
    expect(page.get_by_text("未能识别，可以用键盘继续输入。")).to_have_count(0)
    # Switching suggestions only changes a draft. A manual edit removes the shortcuts.
    page.set_viewport_size({"width": 320, "height": 680})
    starter = page.get_by_role("button", name="二发紧张时，怎么减少双误？", exact=True)
    expect(starter.locator("img, image")).to_have_count(0)
    expect(starter.locator("svg")).to_be_visible()
    starter.click()
    expect(starter).to_have_attribute("aria-selected", "true")
    expect(starter.locator("svg")).to_be_visible()
    expect(field("问教练或补充…")).to_have_value("二发紧张时，怎么减少双误？")
    assert len(calls) == 1
    page.set_viewport_size({"width": 390, "height": 844})
    field("问教练或补充…").fill("遇到深球，双反怎么提前准备？")
    expect(starter).to_have_count(0)
    field("问教练或补充…").fill("双反很赶")
    click("发送")
    see("平时对拉也会吗？")
    check_chat_size(
        "本次对话 · 不存入笔记",
        "双反很赶",
        "在线模型",
        "平时对拉也会吗？",
        "也会",
        "只有比赛会",
        "A",
        "B",
    )
    check_handoff_row(390)
    page.set_viewport_size({"width": 320, "height": 680})
    see("本次对话")
    see("不存入笔记")
    check_handoff_row(320)
    page.set_viewport_size({"width": 390, "height": 844})
    new_chat = page.get_by_role("button", name="新对话", exact=True)
    expect(new_chat.locator("svg")).to_be_visible()
    assert new_chat.evaluate("el => el.offsetWidth >= 44 && el.offsetHeight >= 44")
    page.get_by_text("只有比赛会", exact=True).click()
    see("先把球送回中路。")
    assert calls[-1]["recent"] == [
        {"role": "user", "text": "双反很赶"},
        {"role": "assistant", "text": "平时对拉也会吗？"},
    ]

    def send(value):
        field("问教练或补充…").fill(value)
        click("发送")

    before_lookup = len(calls)
    send("我的正手上旋记忆")
    see("不存入笔记")
    check_handoff_row(390)
    assert len(calls) == before_lookup
    click("新对话")
    send("遇到深球，双反总是来不及。")
    see("遇到深球，你更想怎么处理？")
    expect(page.get_by_text("技术卡", exact=True)).to_have_count(0)
    page.get_by_text("想留在底线借力，但引拍太大被挤到", exact=True).click()
    see("转肩带拍走 · 6 次")
    check_chat_size("转肩带拍走 · 6 次", "动作拆解", "技术卡")
    click("动作拆解 · 双反引拍更紧凑")
    see("双反引拍总绕大圈？")
    click("看完整动作")
    click("半速播放")
    click("返回分解")
    click("换个练法")
    see("拍头留在窗里")
    click("换个练法")
    click("记作下次重点")
    see("已设为重点")
    click("看技术卡 · 引拍绕大圈")
    see("转身带拍，不举高")
    click("看动作示范")
    expect(page.get_by_label("动作示范")).to_be_visible()
    click("问教练")
    see("已设为重点")
    click("新对话")
    see("双反引拍怎么做得更紧凑？")
    send("双反分段验证，引拍太大")
    see("先看这一拍")
    page.wait_for_timeout(600)
    expect(page.get_by_text("技术卡", exact=True)).to_have_count(0)
    page.evaluate("window.finishReply()")
    see("先看这一拍，再看下一拍。")
    times = page.evaluate(
        """Object.fromEntries(performance.getEntriesByType("measure").filter(m=>m.name.startsWith("afterswing.coach.")).map(m=>[m.name.split(".").pop(),m.duration]))"""
    )
    assert times["total"] - times["firstText"] - times["prepare"] > 500, times
    see("转肩带拍走 · 6 次")
    click("新对话")
    send("双反分段验证，引拍太大")
    see("先看这一拍")
    click("取消")
    expect(field("问教练或补充…")).to_have_value("双反分段验证，引拍太大")
    page.evaluate("window.finishReply()")
    expect(page.get_by_text("本地建议", exact=True)).to_have_count(0)
    expect(page.get_by_text("技术卡", exact=True)).to_have_count(0)
    send("请稍等")
    orbit = page.get_by_test_id("coach-orbit")
    expect(orbit).to_be_visible()
    check_chat_size("教练正在思考…")
    expect(page.get_by_text("取消", exact=True).last).to_have_css("font-size", "14px")
    page.wait_for_timeout(220)
    matrix = orbit.evaluate("(el)=>getComputedStyle(el).transform")
    page.wait_for_timeout(240)
    assert matrix != orbit.evaluate("(el)=>getComputedStyle(el).transform")
    click("取消")
    expect(orbit).to_have_count(0)
    expect(page.get_by_text("本地建议", exact=True)).to_have_count(0)
    expect(field("问教练或补充…")).to_have_value("请稍等")
    # Simulate one slow request, then let the manual retry reach the mock API.
    page.evaluate("""() => {
      const timer = window.setTimeout
      const fetch = window.fetch
      window.setTimeout = (fn, ms, ...args) => {
        if (ms === 45000) {
          window.setTimeout = timer
          window.expireCoach = fn
        }
        return timer(fn, ms, ...args)
      }
      window.fetch = (url, init) => {
        if (!url.includes('streamGenerateContent')) return fetch(url, init)
        window.fetch = fetch
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
      }
    }""")
    send("双反怎么提前准备？")
    page.wait_for_function("typeof window.expireCoach === 'function'")
    page.evaluate("window.expireCoach()")
    see("本地建议")
    see("模型未能回复，先参考本地内容。")
    click("重新发送")
    see("先把球送回中路。")
    assert calls[-1]["recent"] == []
    expect(page.get_by_text("双反怎么提前准备？", exact=True)).to_have_count(1)
    click("新对话")
    send("双反很赶")
    see("平时对拉也会吗？")
    click("也会")
    see("本地建议")
    # This choice came from the model. It can be explicitly retried.
    expect(page.get_by_role("button", name="重新发送", exact=True)).to_be_visible()
    click("新对话")
    send("二发总是出界")
    see("二发出界时，球通常落在哪里？")
    count = len(calls)
    click("偏出侧线")
    expect(page.get_by_text("先别追边线", exact=False)).to_be_visible()
    assert len(calls) == count
    expect(page.get_by_role("button", name="重新发送", exact=True)).to_have_count(0)
    send("双反遇到深球怎么准备？")
    see("落地前转好肩 · 5 球")
    send("引拍还是太大")
    see("转肩带拍走 · 6 次")
    assert calls[-1]["recent"] == [] and not calls[-1].get("cards")
    click("新对话")
    send("触发失败")
    see("本地建议")
    assert "触发失败" in page.content()
    assert key not in page.content() and key not in page.evaluate("JSON.stringify(localStorage)")
    count = len(calls)
    send("打完手腕痛")
    see("本地提醒")
    assert len(calls) == count
    send("换个问题")
    see("先把球送回中路。")
    assert calls[-1]["recent"] == []
    page.goto(url + "?coach=1")
    see("3.8 Flash")
    send("重开对话")
    see("先把球送回中路。")
    assert calls[-1]["recent"] == []
    click("切换模型")
    click("更换模型或密钥")
    click("选择模型")
    field("服务商提供的模型 ID").fill("denied-model")
    click("测试并保存")
    see("密钥未通过验证，或没有这个模型的权限。")
    click("关闭设置")
    page.reload()
    see("3.8 Flash")
    click("切换模型")
    click("更换模型或密钥")
    click("选择模型")
    click("读取可用模型")
    click("gemini-demo-flash")
    click("测试并保存")
    click("开始问教练")
    click("切换模型")
    see("gemini-demo-flash")
    click("更换模型或密钥")
    click("选择模型")
    click("OpenAI 兼容")
    field("https://example.com/v1").fill("https://gateway.example/v1")
    field("服务商提供的模型 ID").fill("custom-model")
    expect(page.get_by_role("button", name="测试并保存")).to_be_disabled()
    field("粘贴 API 密钥").fill(other)
    click("测试并保存")
    click("开始问教练")
    see("自定义")
    send("其他服务")
    see("先把球送回中路。")
    assert calls[-1]["recent"] == []
    click("切换模型")
    page.get_by_text("本地教练", exact=True).last.click()
    see("本地")
    pinned = page.get_by_role("button", name="双反引拍怎么做得更紧凑？", exact=True)
    expect(pinned).to_be_visible()
    expect(field("问教练或补充…")).to_have_value("")
    count = len(calls)
    send("正手老下网怎么办？")
    see("慢球也下网，还是主要在快速对拉时下网？")
    check_chat_size("正手老下网怎么办？", "随挥教练", "主要在快速对拉时", "慢球喂球时也会", "还不确定", "A", "B", "C")
    click("修改问题")
    expect(field("问教练或补充…")).to_have_value("正手老下网怎么办？")
    click("发送")
    send("慢球喂球时也会")
    see("过网留一点余地")
    expect(page.get_by_text("随挥教练", exact=True)).to_have_count(1)  # The clarification keeps its author.
    see("技术卡")
    click("新对话")
    expect(pinned).to_be_visible()
    expect(field("问教练或补充…")).to_have_value("")
    field("问教练或补充…").fill("下一拍")
    click("提问历史")
    expect(page.get_by_role("dialog")).to_contain_text("正手老下网怎么办？")
    click("收起提问历史")
    expect(field("问教练或补充…")).to_have_value("下一拍")
    field("问教练或补充…").clear()
    assert len(calls) == count
    click("切换模型")
    page.get_by_text("custom-model", exact=True).click()
    see("自定义")
    # The shortcut must actually stop sending, without removing the saved connection.
    click("我的")
    click("教练 API 设置")
    click("本机模型")
    click("用内置练习，不连接模型")
    see("本地")
    click("切换模型")
    page.get_by_text("custom-model", exact=True).click()
    see("自定义")
    assert len(calls) == count and not local_calls
    click("切换模型")
    click("删除密钥")
    click("确认删除密钥")
    # Wait for the asynchronous vault deletion to finish before navigating.
    see("本地")
    page.reload()
    see("本地")
    click("切换模型")
    see("连接自己的 API")
    click("连接本机模型")
    page.set_viewport_size({"width": 335, "height": 680})
    see("npm run coach:local")
    expect(field("粘贴本机服务的访问码")).to_have_count(0)
    expect(field("http://127.0.0.1:8765/v1")).to_have_count(0)
    page.evaluate("""() => {
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
          writeText: async text => { window.copiedCommand = text }
        }})
    }""")
    click("复制启动命令")
    see("启动命令已复制。")
    assert page.evaluate("window.copiedCommand") == "npm run coach:local"
    click("手动连接已有服务")
    save = page.get_by_role("button", name="测试并保存")
    expect(save).to_be_disabled()
    see("请先启动本机模型服务，填入访问码后测试。")
    guide = page.get_by_role("button", name="本机模型怎么启动？")
    expect(guide).to_have_attribute("aria-expanded", "false")
    guide.press("Enter")
    expect(guide).to_have_attribute("aria-expanded", "true")
    expect(page.get_by_text("~/.config/afterswing/coach.key")).to_be_visible()
    click("复制模型命令")
    see("模型命令已复制。")
    origin = page.evaluate("location.origin")
    assert page.evaluate("window.copiedCommand") == (
        'python3 backend/local/coach-local.py "/path/to/Qwen2.5-3B-Instruct" --origin ' + origin
    )
    page.evaluate("() => { navigator.clipboard.writeText = async () => { throw Error('blocked') } }")
    click("复制模型命令")
    see("请选中命令，手动复制。")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    guide.click()
    expect(guide).to_have_attribute("aria-expanded", "false")
    expect(page.get_by_text("~/.config/afterswing/coach.key")).to_have_count(0)
    click("用内置练习，不连接模型")
    see("本地")
    assert not local_calls
    click("切换模型")
    click("连接本机模型")
    click("手动连接已有服务")
    field("http://127.0.0.1:8765/v1").fill("")
    see("请先填写本机地址。")
    field("http://127.0.0.1:8765/v1").fill(loopback)
    assert field("粘贴本机服务的访问码").get_attribute("type") == "password"
    field("粘贴本机服务的访问码").fill(local_code)
    expect(save).to_be_enabled()
    page.set_viewport_size({"width": 390, "height": 844})
    click("测试并保存")
    click("开始问教练")
    see("本机模型")
    send("遇到深球，双反怎么提前准备？")
    see("先把胸口转向侧网。")
    see("落地前转好肩 · 5 球")
    assert len(local_calls) == 2 and local_calls[-1]["stream"]
    assert [m["role"] for m in local_calls[-1]["messages"]] == ["system", "user"]
    expect(page.get_by_role("button", name="练后感受")).to_have_count(0)
    click("纠正这条建议")
    expect(field("问教练或补充…")).to_be_focused()
    expect(field("问教练或补充…")).to_have_value("和我的情况不符。")
    field("问教练或补充…").fill("")
    assert len(local_calls) == 2
    click("动作拆解 · 落地前先转肩")
    click("关闭学习页")
    click("练后感受")
    click("没帮助")
    expect(field("问教练或补充…")).to_be_focused()
    expect(field("问教练或补充…")).to_have_value("刚才这个练习，没帮助。")
    assert len(local_calls) == 2
    click("发送")
    see("本地回应")
    assert len(local_calls) == 2
    send("双反引拍太大，来不及。")
    see("下一球先试试：转身带拍，不举高。")
    expect(page.get_by_role("button", name="动作拆解 · 双反引拍更紧凑")).to_be_visible()
    expect(page.get_by_role("button", name="重新发送")).to_have_count(0)
    expect(page.get_by_text("先把胸口转向侧网。", exact=True)).to_have_count(1)
    assert len(local_calls) == 2
    send("发球抛球不稳")
    see("先看抛球。")
    assert len(local_calls) == 3
    assert "刚才这个练习，没帮助。" in [m["content"] for m in local_calls[-1]["messages"]]
    assert not any("双反引拍太大" in m["content"] or "转身带拍，不举高" in m["content"] for m in local_calls[-1]["messages"])
    # Even if the service repeats the rejected ID, the client must not reattach it.
    expect(page.get_by_text("落地前转好肩 · 5 球", exact=True)).to_have_count(1)
    assert local_code not in page.content() and local_code not in page.evaluate("JSON.stringify(localStorage)")
    click("切换模型")
    click("移除本机连接")
    click("确认移除连接")
    see("本地")
    page.emulate_media(color_scheme="dark", reduced_motion="reduce")
    page.set_viewport_size({"width": 320, "height": 680})
    page.goto(url + "?settings=coach")
    see("Gemini 3.8 Flash")
    target = page.get_by_role("button", name="获取密钥", exact=True).bounding_box()
    assert min(target["width"], target["height"]) >= 44, target
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.goto(url + "?welcome=1&settings=coach")
    click("教练")
    expect(page.get_by_role("button", name="切换模型")).to_have_count(0)

    # A weekly serve lookup interrupts an active model turn, but neither the
    # private question nor its result can enter the next model request.
    page.close()
    page = browser.new_page(viewport={"width": 390, "height": 844}, locale="zh-CN", service_workers="block")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", service)
    page.set_default_timeout(6000)
    page.clock.set_fixed_time("2026-12-27T08:00:00Z")
    page.goto(url)
    click("随手记")
    field("今天打得怎么样？").fill("今天二发练了30个，最后10个进了7个。")
    for action in ("识别到 1 项练习", "填入练习", "保存", "完成", "我的", "教练 API 设置"):
        click(action)
    field("粘贴 API 密钥").fill(key)
    for action in ("测试并保存", "开始问教练", "安排训练", "手动分享给 AI", "开启本机记忆", "返回初稿", "关闭训练计划"):
        click(action)
    send("双反很赶")
    see("平时对拉也会吗？")
    count = len(calls)
    question = "本周二发进界率多少？"
    field("问教练或补充…").fill(question)
    see("不发送给模型")
    click("发送")
    expect(page.get_by_text("7/10（70%）")).to_be_visible()
    see("不存入笔记")
    assert len(calls) == count
    send("换个问题")
    see("先把球送回中路。")
    assert len(calls) == count + 1 and calls[-1]["question"] == "换个问题"
    packet = json.dumps(calls[-1], ensure_ascii=False)
    assert all(s not in packet for s in (question, "7/10", "最后10个进了7个"))
    page.goto(url + "?coach=1")
    see("3.8 Flash")
    expect(page.get_by_text(question)).to_have_count(0)
    expect(page.get_by_text("7/10（70%）")).to_have_count(0)
    assert not errors, errors
    print("Coach settings, rotation, follow-up, failed replacement, switching, removal and private serve lookup passed (mock APIs)")
    browser.close()
