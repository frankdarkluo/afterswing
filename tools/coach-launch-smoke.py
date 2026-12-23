"""Exercise the launcher and packaged UI with synthetic data. Only --real loads local weights."""
import argparse
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
parser.add_argument("--real", action="store_true", help="Use the local Qwen model instead of mock inference")
parser.add_argument("--cuda", action="store_true", help="Run --real on the caller's visible CUDA device")
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--terminal", action="store_true")
mode.add_argument("--headless", action="store_true")
args = parser.parse_args()
if args.cuda and not args.real:
    parser.error("--cuda requires --real")
real = args.real
terminal = args.terminal or args.headless
with tempfile.TemporaryDirectory() as temp, socket.socket() as probe:
    probe.bind(("127.0.0.1", 0))
    port = probe.getsockname()[1]
    probe.close()
    origin = f"http://127.0.0.1:{port}"
    private = Path(temp)
    env = dict(os.environ, HOME=temp, TMPDIR=temp, PYTHONDONTWRITEBYTECODE="1")
    if not args.cuda:
        env["CUDA_VISIBLE_DEVICES"] = ""
    # Intercept the OS open action, not the app, pairing exchange or inference transport.
    opener = private / "browser"
    opener.write_text('#!/bin/sh\nprintf "%s" "$1" > "$HOME/opened"\n')
    opener.chmod(0o700)
    env["BROWSER"] = str(opener) + " %s"
    if terminal:
        master, tty = os.openpty()
        for key in ("DISPLAY", "WAYLAND_DISPLAY"):
            env.pop(key, None)
    if real:
        cmd = ["sh", "./tools/AfterSwing.command"]
        if args.cuda:
            cmd.append("--cuda")
    else:
        cmd = [sys.executable, "-B", "-c", """
from importlib.util import module_from_spec, spec_from_file_location
spec = spec_from_file_location("coach", "backend/local/coach-local.py")
coach = module_from_spec(spec)
spec.loader.exec_module(coach)
def generate(messages, emit):
    emit('{"text":"先观察落地时的拍子。","options":[]}')
coach.load_model = lambda args: generate
coach.main()
""", "--app", temp]
    if args.terminal:
        # Remote IDEs can advertise a display that the person at the terminal cannot see.
        env["DISPLAY"] = ":test"
        cmd.append("--terminal")
    log = private / "console"
    with log.open("w") as output, subprocess.Popen(cmd + ["--port", str(port)], env=env, cwd=root,
            stdin=tty if terminal else subprocess.DEVNULL, stdout=output) as process:
        try:
            start = time.monotonic()
            while ("/pair" not in log.read_text() if terminal else not (private / "opened").is_file()):
                assert process.poll() is None and time.monotonic() - start < (240 if real else 10)
                time.sleep(.1)
            if terminal:
                entry = origin + "/pair"
            else:
                file = next(private.glob("afterswing-*/AfterSwing.html"))
                entry = file.as_uri()
                assert file.stat().st_mode & 0o077 == 0
                assert (private / "opened").read_text() == entry
            assert not (private / ".config/afterswing/coach.key").exists()
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
                ctx = browser.new_context(viewport={"width": 375, "height": 812}, locale="zh-CN",
                                          service_workers="block", reduced_motion="reduce")
                errors, requests = [], []
                def route(r):
                    if r.request.url.startswith(origin + "/") or r.request.url == entry:
                        return r.continue_()
                    errors.append("unexpected outbound request")
                    r.abort()
                ctx.route("**/*", route)
                page = ctx.new_page()
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("request", lambda r: requests.append(r) if r.url.startswith(origin + "/v1/") else None)
                page.set_default_timeout(8000)
                def click(name):
                    page.get_by_role("button", name=name, exact=True).click()
                def see(name):
                    expect(page.get_by_text(name, exact=True).first).to_be_visible()
                assert ctx.request.get(origin + "/v1/models").status == 401
                assert ctx.request.get(origin + "/package.json").status == 404
                for path in ("frontend/assets/type/type.css", "frontend/assets/home/court.png",
                             "frontend/assets/guide/first-note.png", "frontend/assets/guide/first-note.mp4",
                             "content/motion/anim3d/index.json", "content/media/flat/fh.flat-contact-light.png",
                             "content/media/figure/flat/style.json", "docs/design/v3/viewer3d/"):
                    assert ctx.request.get(origin + "/" + path).ok, path
                for path in ("frontend/package.json", "backend/coach/server.mjs", "core/memory/recall.ts",
                             "manifest.webmanifest", "sw.js"):
                    assert ctx.request.get(origin + "/" + path).status == 404, path
                page.goto(entry, wait_until="commit")
                if terminal:
                    number = re.search(r"\d{6}", page.locator('h2').inner_text())[0]
                    for _ in range(50):
                        page.wait_for_timeout(100)
                        if number in log.read_text():
                            break
                    assert number in log.read_text() and not requests
                    os.write(master, b"\n")
                page.wait_for_url(origin + "/index.html?coach=1&launch=ready")
                see("本机模型")
                assert requests and all(r.url == origin + "/v1/models" for r in requests)
                assert all(r.headers.get("authorization", "").startswith("Bearer ") for r in requests)
                assert page.locator('meta[name="afterswing-launch"]').count() == 0
                assert page.locator('link[rel="manifest"]').count() == 0
                assert page.get_by_label("粘贴本机服务的访问码").count() == 0
                page.reload()
                see("本机模型")
                click("切换模型")
                see("Qwen2.5-3B-Instruct · 已连接")
                click("设置训练记忆")
                expect(page.get_by_role("switch", name="对话中参考记忆")).to_have_attribute("aria-checked", "false")
                expect(page.get_by_role("switch", name="允许当前模型参考")).to_have_attribute("aria-checked", "false")
                click("教练")
                click("切换模型")
                click("切换到内置练习")
                see("本地")
                click("切换模型")
                click("继续使用本机模型")
                see("本机模型")
                page.get_by_label("问教练或补充…").fill("遇到深球，双反怎么提前准备？")
                with page.expect_response(origin + "/v1/chat/completions", timeout=55000) as result:
                    click("发送")
                assert result.value.ok and result.value.headers["content-type"].startswith("text/event-stream")
                request = result.value.request
                assert request.post_data_json["stream"] and "memory" not in request.post_data
                # The streaming preview also says 本机模型. Only a completed turn enables 新对话.
                expect(page.get_by_role("button", name="新对话", exact=True)).to_be_enabled(timeout=55000)
                expect(page.get_by_text("本机模型", exact=True)).to_have_count(2)
                assert sum(r.url == origin + "/v1/chat/completions" for r in requests) == 1
                if not real:
                    see("先观察落地时的拍子。")
                assert page.get_by_text("模型未能回复", exact=False).count() == 0
                assert not errors, errors
                other = ctx.new_page()
                other.goto(page.url)
                expect(other.get_by_text("本机模型未连接", exact=False)).to_be_visible()
                for mode, target in (("notebook", "/#tech"), ("demo", "/?welcome=1#tech")):
                    other.goto(origin + "/docs/design/v3/viewer3d/?entry=" + mode)
                    back = other.locator("#viewer-back")
                    expect(back).to_have_attribute("href", origin + target)
                    back.click()
                    expect(other).to_have_url(origin + target)
                    expect(other.get_by_role("button", name="正手", exact=True)).to_be_visible()
                expect(other.get_by_text("临时体验 · 刷新后清空", exact=True)).to_be_visible()
                if terminal:
                    assert ctx.request.get(entry).status == 403
                else:
                    other.goto(entry, wait_until="commit")
                    expect(other.get_by_text("启动页已使用或过期", exact=False)).to_be_visible()
                click("切换模型")
                click("断开本机教练")
                with page.expect_response(origin + "/v1/disconnect") as removed:
                    click("确认移除连接")
                assert removed.value.status == 204
                see("本地")
                page.reload()
                see("本地")
                browser.close()
                print("Local launch, pairing, reload, pause, SSE, tab isolation, single use and disconnect passed",
                      "(real Qwen, CUDA)" if args.cuda else "(real Qwen, CPU)" if real else "(mock inference)")
        finally:
            if terminal:
                os.close(master)
                os.close(tty)
            if process.poll() is None:
                process.send_signal(signal.SIGINT)
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.terminate()
