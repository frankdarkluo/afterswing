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
    text = json.dumps(reply)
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

    # Hold one request in the page so cancellation and motion are deterministic.
    page.add_init_script("""
      const originalFetch = window.fetch
      window.fetch = (url, init) => init?.body?.includes('请稍等')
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
    field("问教练或补充…").fill("双反很赶")
    click("发送")
    see("平时对拉也会吗？")
    page.get_by_text("只有比赛会", exact=True).click()
    see("先把球送回中路。")
    assert calls[-1]["recent"] == [
        {"role": "user", "text": "双反很赶"},
        {"role": "assistant", "text": "平时对拉也会吗？"},
    ]

    def send(value):
        field("问教练或补充…").fill(value)
        click("发送")

    send("请稍等")
    orbit = page.get_by_test_id("coach-orbit")
    expect(orbit).to_be_visible()
    page.wait_for_timeout(220)
    matrix = orbit.evaluate("(el)=>getComputedStyle(el).transform")
    page.wait_for_timeout(240)
    assert matrix != orbit.evaluate("(el)=>getComputedStyle(el).transform")
    click("取消")
    expect(orbit).to_have_count(0)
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
    click("切换模型")
    page.get_by_text("custom-model", exact=True).click()
    see("自定义")
    click("切换模型")
    click("删除密钥")
    click("确认删除密钥")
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
