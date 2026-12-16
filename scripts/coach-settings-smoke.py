"""Offline UI check. Only test doubles see these throwaway credentials."""

import json
import secrets
import shutil
import sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

url = sys.argv[1]
key, other = secrets.token_hex(24), secrets.token_hex(24)
errors, calls = [], []
google = "generativelanguage.googleapis.com"


def service(route):
    request = route.request
    host = urlparse(request.url).hostname
    if host == urlparse(url).hostname:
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
    if value == "触发失败":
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
            expect(page.get_by_text(message, exact=True).last).to_have_css("font-size", "16px")
        expect(field("问教练或补充…")).to_have_css("font-size", "16px")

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
    click("教练 API 设置")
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
    assert box["width"] <= 375 and box["height"] <= 52, box
    click("遇到深球，双反怎么提前准备？")
    expect(field("问教练或补充…")).to_have_value("遇到深球，双反怎么提前准备？")
    expect(page.get_by_text("未能识别，可以用键盘继续输入。")).to_have_count(0)
    assert len(calls) == 1
    page.set_viewport_size({"width": 390, "height": 844})
    field("问教练或补充…").fill("双反很赶")
    click("发送")
    see("平时对拉也会吗？")
    check_chat_size(
        "本次对话 · 不存入笔记",
        "新对话",
        "双反很赶",
        "随挥教练",
        "平时对拉也会吗？",
        "也会",
        "只有比赛会",
        "A",
        "B",
    )
    page.get_by_text("只有比赛会", exact=True).click()
    see("先把球送回中路。")
    assert calls[-1]["recent"] == [
        {"role": "user", "text": "双反很赶"},
        {"role": "assistant", "text": "平时对拉也会吗？"},
    ]

    def send(value):
        field("问教练或补充…").fill(value)
        click("发送")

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
    send("请稍等")
    orbit = page.get_by_test_id("coach-orbit")
    expect(orbit).to_be_visible()
    check_chat_size("教练正在思考…", "取消")
    page.wait_for_timeout(220)
    matrix = orbit.evaluate("(el)=>getComputedStyle(el).transform")
    page.wait_for_timeout(240)
    assert matrix != orbit.evaluate("(el)=>getComputedStyle(el).transform")
    click("取消")
    expect(orbit).to_have_count(0)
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
    see("等待服务回复超时，请稍后重试。")
    expect(field("问教练或补充…")).to_have_value("双反怎么提前准备？")
    click("重新发送")
    see("先把球送回中路。")
    click("新对话")
    send("触发失败")
    see("密钥未通过验证，或没有这个模型的权限。")
    assert key not in page.content() and key not in page.evaluate("JSON.stringify(localStorage)")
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
    see("今天想聊哪一拍？")
    count = len(calls)
    send("正手老下网怎么办？")
    see("慢球也下网，还是主要在快速对拉时下网？")
    check_chat_size("正手老下网怎么办？", "随挥教练", "主要在快速对拉时", "慢球喂球时也会", "还不确定", "A", "B", "C")
    click("修改问题")
    expect(field("问教练或补充…")).to_have_value("正手老下网怎么办？")
    click("发送")
    send("慢球喂球时也会")
    see("过网留一点余地")
    see("技术卡")
    click("新对话")
    see("今天想聊哪一拍？")
    click("提问历史")
    see("收起提问历史")
    assert len(calls) == count
    click("切换模型")
    page.get_by_text("custom-model", exact=True).click()
    see("自定义")
    click("切换模型")
    click("删除密钥")
    click("确认删除密钥")
    # Wait for the asynchronous vault deletion to finish before navigating.
    see("本地")
    page.reload()
    see("本地")
    click("切换模型")
    see("连接自己的 API")
    page.emulate_media(color_scheme="dark", reduced_motion="reduce")
    page.set_viewport_size({"width": 335, "height": 680})
    page.goto(url + "?settings=coach")
    see("Gemini 3.8 Flash")
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    page.goto(url + "?welcome=1&settings=coach")
    click("教练")
    expect(page.get_by_role("button", name="切换模型")).to_have_count(0)
    assert not errors, errors
    print("Coach settings, rotation, follow-up, failed replacement, switching and removal passed (mock APIs)")
    browser.close()
