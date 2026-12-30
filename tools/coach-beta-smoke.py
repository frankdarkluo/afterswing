"""python -B tools/coach-beta-smoke.py EXPO_EXPORT [SCREENSHOTS]

Use an isolated export with EXPO_PUBLIC_COACH_BETA_URL=http://127.0.0.1:8787.
The browser talks to the real beta service; only its upstream model is a fixture.
"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import select
import shutil
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
dist = Path(sys.argv[1]).resolve()
if dist == root or not (dist / "index.html").is_file():
    raise SystemExit("Pass a separate Expo Web export directory")
screens = Path(sys.argv[2]) if len(sys.argv) > 2 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)
api = "http://127.0.0.1:8787/v1/"
question = "遇到深球，双反怎么提前准备？"
goal = "双反遇深球提前准备"
answer = "拍子在落地前准备好，看看击球点有没有向前。"


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def exercise(context, origin, fixture, codes):
    errors, calls = [], []

    def loopback(route):
        req = route.request
        if req.method == "GET" and req.url.startswith(origin + "/"):
            return route.continue_()
        if (fixture.poll() is None and req.method in ("OPTIONS", "POST")
                and req.url in (api + "redeem", api + "coach", api + "logout")):
            if req.method == "POST":
                if "PRIVATE-" in req.post_data or (req.url != api + "redeem" and
                        any(codes[k] in req.post_data for k in ("code", "code2", "code3"))):
                    errors.append("Private data in request")
                    return route.abort()
                calls.append(req.url)
            return route.continue_()
        errors.append("Unexpected request or fixture stopped")
        route.abort()

    context.route("**/*", loopback)
    context.route_web_socket("**/*", lambda ws: ws.close())
    context.set_default_timeout(8000)
    context.on("page", lambda p: p.on("pageerror", lambda _: errors.append("Page error")))
    page = context.new_page()
    composer = page.get_by_label("问教练或补充…", exact=True)
    invite = page.get_by_label("邀请码", exact=True)
    cloud = page.get_by_text("云端 Qwen", exact=True)
    fallback = page.get_by_text("本地建议", exact=True)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def click(*names):
        for name in names:
            button(name).click()

    def see(text):
        expect(page.get_by_text(text, exact=True).last).to_be_visible()

    def check(scene, capture=False):
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), scene
        assert not errors, errors
        assert not re.search(r"AS(?:-[A-Z2-9]{4}){5}|[A-Za-z0-9_-]{43}", page.locator("body").inner_text())
        if capture and screens:
            assert not page.locator('input[type="password"]').evaluate_all("els => els.some(e => e.value)")
            page.screenshot(path=screens / (scene + ".png"), animations="disabled")

    def submit(action, endpoint, status):
        with page.expect_response(lambda r: r.url == api + endpoint and r.request.method == "POST") as result:
            click(action)
        assert result.value.status == status, (endpoint, result.value.status)
        return result.value

    def fill_invite(field, code):
        try:
            field.fill(code)
        except Exception:
            # Playwright's fill call log can contain the argument even for a masked field.
            raise RuntimeError("Could not fill invitation") from None

    def redeem(code, valid=True, retry=False, record=False):
        count = len(calls)
        fill_invite(invite, code)
        submit("加入内测", "redeem", 200 if valid else 401)
        if valid:
            if retry:
                click("重试保存")
            if record:
                click("记下今天的训练")
                assert "invite=" not in page.url
                page.get_by_label("今天打得怎么样？", exact=True).fill("PRIVATE-下场前练了五个高压。")
                click("保存")
                see("已保存")
                page.goto(origin + "/?invite=1")
                see("PRIVATE-下场前练了五个高压。")
                expect(button("输入邀请码")).to_have_count(0)
                expect(invite).to_have_count(0)
                click("教练")
            else:
                click("开始问教练")
            expect(cloud).to_have_count(1)
        else:
            see("邀请码无效、已使用或已过期。")
        assert calls[count:] == [api + "redeem"]

    def authorize():
        click("我的", "训练档案")
        consent = page.get_by_role("switch", name="允许当前模型参考", exact=True)
        expect(consent).to_have_attribute("aria-checked", "false")
        consent.click()
        click("确认允许")
        expect(consent).to_have_attribute("aria-checked", "true")
        click("返回", "教练")

    def ask(shared):
        composer.fill(question)
        response = submit("发送", "coach", 200)
        assert response.headers["content-type"].startswith("text/event-stream")
        body = response.request.post_data_json
        assert body["question"] == question and body["stream"] and body["recent"] == []
        assert body["cardIds"][0] == "bh-02"
        if shared:
            assert body["memory"]["goal"] == goal
        else:
            assert "memory" not in body and goal not in response.request.post_data
        see("继续练：" + goal if shared else answer)
        expect(button("新对话")).to_be_enabled()
        expect(cloud).to_have_count(2)
        expect(fallback).to_have_count(0)
        expect(button("动作拆解 · 落地前先转肩")).to_be_visible()

    page.goto(origin + "/?coach=1")
    see("本地")
    composer.fill("正手老下网怎么办？")
    click("发送")
    see("慢球也下网，还是主要在快速对拉时下网？")
    see("随挥教练")
    click("新对话", "我的", "训练档案", "编辑资料")
    page.get_by_label("当前目标", exact=True).fill(goal)
    click("左手", "双反", "打球频率", "每周 2–3 次", "有")
    page.get_by_label("教练当前要求（可选）", exact=True).fill("PRIVATE-coach")
    click("保存资料")
    master = page.get_by_role("switch", name="对话中参考记忆", exact=True)
    expect(master).to_have_attribute("aria-checked", "false")
    master.click()
    expect(master).to_have_attribute("aria-checked", "true")
    click("返回", "教练", "切换模型", "输入邀请码")
    expect(invite).to_have_attribute("type", "password")
    assert not invite.input_value()
    check("invite-light", capture=True)
    assert not calls
    redeem("AS-2222-2222-2222-2222-2222", valid=False)
    # A one-use invitation is already spent by the time the encrypted local write starts.
    page.evaluate("""() => {
      const proto = IDBObjectStore.prototype, put = proto.put
      proto.put = function (...args) {
        if (this.transaction.db.name === 'afterswing-coach-settings' && this.name === 'connections') {
          proto.put = put
          throw new DOMException('Simulated storage failure', 'QuotaExceededError')
        }
        return put.apply(this, args)
      }
    }""")
    redeem(codes["code"], retry=True)
    page.reload()
    expect(cloud).to_have_count(1)
    ask(False)
    check("coach-light", capture=True)
    count = len(calls)
    click("纠正这条建议", "发送")
    see("本地回应")
    assert len(calls) == count
    composer.fill("换个练法")
    click("发送")
    expect(page.get_by_text("换个观察点：按自己的节奏打 3 球。", exact=False)).to_be_visible()
    expect(button("重新发送")).to_have_count(0)
    expect(page.get_by_text(answer, exact=True)).to_have_count(1)
    assert len(calls) == count
    composer.fill("发球抛球不稳")
    follow = submit("发送", "coach", 200).request.post_data_json
    assert follow["question"] == "发球抛球不稳" and follow["cardIds"][0] == "sv-01"
    assert "bh-02" not in follow["cardIds"] and "memory" not in follow
    wire = json.dumps(follow, ensure_ascii=False)
    assert not any(s in wire for s in (answer, "和我的情况不符", "先放下刚才的建议", "换个练法", "换个观察点", goal))
    assert len(calls) == count + 1
    expect(button("新对话")).to_be_enabled()
    expect(cloud).to_have_count(3)

    click("新对话")
    authorize()
    page.emulate_media(color_scheme="dark")
    ask(True)
    check("coach-dark", capture=True)
    click("新对话")
    composer.fill("断线：双反遇到深球怎么提前准备？")
    submit("发送", "coach", 502)
    expect(fallback).to_be_visible()
    see("云端 Qwen 暂时不可用。")
    expect(cloud).to_have_count(1)
    expect(button("重新发送")).to_be_visible()
    check("fallback")

    click("新对话")
    waiting = "等待：双反怎么提前准备？"
    composer.fill(waiting)
    with page.expect_request(lambda r: r.url == api + "coach" and r.method == "POST"):
        click("发送")
    click("取消")
    expect(composer).to_have_value(waiting)
    expect(fallback).to_have_count(0)
    expect(cloud).to_have_count(1)
    expect(button("重新发送")).to_have_count(0)
    composer.fill("")
    other = context.new_page()
    other.goto(origin + "/?coach=1")
    other.get_by_role("button", name="切换模型", exact=True).click()
    pause = other.get_by_role("button", name="暂停云端 Qwen", exact=True)
    expect(pause).to_be_visible()
    click("切换模型", "退出内测")
    submit("确认退出内测", "logout", 204)
    expect(button("切换模型")).to_contain_text("本地")
    pause.click()
    expect(other.get_by_text("另一页面已更改连接，请确认后重试。")).to_be_visible()
    expect(other.get_by_role("button", name="输入邀请码", exact=True)).to_be_visible()
    other.close()
    page.reload()
    expect(button("切换模型")).to_be_enabled()
    see("本地")
    expect(cloud).to_have_count(0)
    page.goto(origin + "/?invite=1")
    see("球友内测")
    expect(button("随手记")).to_be_visible()
    check("invitation", capture=True)
    click("输入邀请码")
    expect(invite).to_be_visible()
    assert not invite.input_value()
    check("invite-dark", capture=True)
    redeem(codes["code"], valid=False)
    redeem(codes["code2"], record=True)
    assert "invite=" not in page.url
    ask(False)  # Rejoining must not inherit the previous connection's memory grant.
    count = len(calls)
    click("切换模型", "暂停云端 Qwen")
    expect(button("切换模型")).to_contain_text("本地")
    page.goto(origin + "/?invite=1")
    see("PRIVATE-下场前练了五个高压。")
    expect(button("输入邀请码")).to_have_count(0)
    click("教练")
    expect(button("切换模型")).to_contain_text("本地")
    click("切换模型", "恢复云端 Qwen")
    expect(button("切换模型")).to_contain_text("云端 Qwen")
    ask(False)
    assert calls[count:] == [api + "coach"]
    check("resumed")
    # This grant has now spent two of the fixture's five daily requests.
    for _ in range(3):
        click("新对话")
        ask(False)
    click("新对话")
    composer.fill(question)
    submit("发送", "coach", 429)
    expect(page.get_by_text("今天的内测额度已用完", exact=False)).to_be_visible()
    expect(fallback).to_be_visible()
    expect(button("重新发送")).to_have_count(0)
    check("quota")
    count = len(calls)
    page.evaluate("() => { const future = Date.now() + 31 * 86400000; Date.now = () => future }")
    click("新对话")
    composer.fill(question)
    click("发送")
    expect(fallback).to_be_visible()
    expect(button("重新发送")).to_have_count(0)
    click("更换邀请码")
    expect(invite).to_be_visible()
    assert len(calls) == count
    check("expired")

    # Reset the simulated clock. Hold B's real redemption response while A changes the connection.
    page.goto(origin + "/?coach=1")
    expect(cloud).to_have_count(1)
    other = context.new_page()
    other.goto(origin + "/?coach=1&invite=1")
    field = other.get_by_label("邀请码", exact=True)
    expect(field).to_be_visible()
    assert not field.input_value()
    other.evaluate("""url => {
      const fetch = window.fetch
      window.fetch = async (...args) => {
        const response = await fetch.call(window, ...args)
        if (response.url === url && response.ok) {
          window.fetch = fetch
          await new Promise(resolve => { window.releaseJoin = resolve })
        }
        return response
      }
    }""", api + "redeem")
    count = len(calls)
    fill_invite(field, codes["code3"])
    other.get_by_role("button", name="加入内测", exact=True).click()
    other.wait_for_function("typeof window.releaseJoin === 'function'")
    retry = other.get_by_role("button", name="重试保存", exact=True)
    for action, source in (("暂停云端 Qwen", "本地"), ("恢复云端 Qwen", "云端 Qwen")):
        click("切换模型", action)
        expect(button("切换模型")).to_contain_text(source)
        if source == "本地":
            other.evaluate("window.releaseJoin()")
        else:
            retry.click()
        expect(other.get_by_text(source, exact=True)).to_have_count(1)
        expect(other.get_by_text("另一页面已更改连接", exact=False)).to_be_visible()
        expect(retry).to_be_enabled()
    authorize()  # A still owns the old connection. B must not inherit this grant.
    assert calls[count:] == [api + "redeem"]
    retry.click()
    other.get_by_role("button", name="开始问教练", exact=True).click()
    other.close()
    page.reload()
    expect(cloud).to_have_count(1)
    ask(False)
    assert calls[count:] == [api + "redeem", api + "logout", api + "coach"]
    check("replaced")


with ThreadingHTTPServer(("127.0.0.1", 0), partial(Static, directory=str(dist))) as server, \
        tempfile.TemporaryDirectory() as temp:
    origin = f"http://127.0.0.1:{server.server_port}"
    threading.Thread(target=server.serve_forever, daemon=True).start()
    env = {"PATH": os.environ["PATH"], "HOME": temp, "TMPDIR": temp, "LANG": "C.UTF-8"}
    with subprocess.Popen(["node", "backend/coach/fixture.mjs", origin], cwd=root, env=env, text=True,
                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as fixture:
        try:
            if not select.select([fixture.stdout], [], [], 15)[0] or not (line := fixture.stdout.readline()):
                raise RuntimeError("Beta fixture did not start; check Node version and port 8787")
            codes = json.loads(line)
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which("chromium"), env=env,
                    args=["--no-proxy-server", "--disable-background-networking",
                          "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
                with browser.new_context(viewport={"width": 375, "height": 812}, locale="zh-CN",
                                         service_workers="block", reduced_motion="reduce", color_scheme="light") as ctx:
                    exercise(ctx, origin, fixture, codes)
                browser.close()
        finally:
            fixture.terminate()
            try:
                fixture.wait(timeout=5)
            except subprocess.TimeoutExpired:
                fixture.kill()
                fixture.wait()
            server.shutdown()
print("Coach beta: save retry, reload, SSE, correction, consent, fallback, cancel, logout, stale tab, deep link, resume, quota, expiry and concurrent rejoin passed (mock upstream)")
