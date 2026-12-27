"""Single-user, loopback-only Qwen server for AfterSwing. See docs/handoff/coach-api.md."""

import argparse
import json
import mimetypes
import os
import re
import secrets
import select
import shutil
import socket
import stat
import sys
import tempfile
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE = "/index.html"
START = PAGE + "?coach=1&launch=1"


def access_code(path):
    if ROOT in path.resolve().parents:
        raise SystemExit("Keep the access code outside this repository.")
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not path.exists():
        with open(path, "x", opener=lambda name, flags: os.open(name, flags, 0o600)) as f:
            f.write(secrets.token_urlsafe(32))
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise SystemExit("The access code must be in your own private file (chmod 600).")
    code = path.read_text().strip()
    if not re.fullmatch(r"[\w-]{24,128}", code, re.ASCII):
        raise SystemExit("Use a separate local access code file, not an API key or .env file.")
    return code


def load_model(args, *, proposals=False):
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["OMP_NUM_THREADS"] = os.environ["MKL_NUM_THREADS"] = str(args.threads)
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer, TextStreamer

    torch.set_num_threads(args.threads)
    if args.cuda and not torch.cuda.is_available():
        raise SystemExit("未找到可用的 CUDA 设备。去掉 --cuda 可用 CPU 启动。")
    dtype = torch.float32
    if args.cuda:
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    tokenizer = AutoTokenizer.from_pretrained(args.model_dir, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(
        args.model_dir, local_files_only=True, use_safetensors=True, dtype=dtype
    ).eval()
    if args.cuda:
        model.to("cuda")
    if args.pack_fp16:
        # Avoid dynamically quantizing the activations: INT8 distorted advice in follow-ups.
        torch.ao.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.float16, inplace=True)
    print(f"Inference: {model.device} · {'FP16 packed' if args.pack_fp16 else dtype}", flush=True)
    eos = model.generation_config.eos_token_id
    end_tokens = eos if isinstance(eos, list) else [eos]

    @torch.inference_mode()
    def generate(messages, emit=None):
        class Stream(TextStreamer):
            def on_finalized_text(self, text, stream_end=False):
                if text:
                    emit(text)

        # Only the chat server prefills an answer field. Offline proposals must stand on their own.
        prefix = "" if proposals else '{"text":"'
        while True:
            text = tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
            inputs = tokenizer(text + prefix, return_tensors="pt", return_token_type_ids=False)
            if inputs.input_ids.shape[1] <= 4096:
                break
            if proposals:
                return "", False
            if len(messages) <= 2:
                raise ValueError("Input too long")
            messages = [messages[0], *messages[3:-1], messages[-1]]
        if proposals:
            options = dict(max_new_tokens=128, repetition_penalty=1.0)
        else:
            emit(prefix)
            options = dict(max_new_tokens=192, streamer=Stream(tokenizer, skip_prompt=True, skip_special_tokens=True))
        output = model.generate(
            **inputs.to(model.device),
            **options, do_sample=False, temperature=None, top_k=None, top_p=None,
        )
        if proposals:
            tokens = output[0, inputs.input_ids.shape[1]:].tolist()
            ended = bool(tokens) and tokens[-1] in end_tokens
            raw = tokenizer.decode(tokens[:-1] if ended else tokens, clean_up_tokenization_spaces=False)
            return raw, ended
        if output[0, -1].item() not in end_tokens:
            raise ValueError("Generation stopped without an end token")

    return generate


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


class Coach(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass  # No request, key or conversation logs.

    def headers_for(self, status, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        if self.headers.get("Origin") == self.server.origin:
            self.send_header("Access-Control-Allow-Origin", self.server.origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.end_headers()

    def trusted_host(self):
        return self.headers.get_all("Host") == [f"127.0.0.1:{self.server.server_port}"]

    def allowed(self):
        if not self.trusted_host() or (
            self.headers.get("Origin") not in (None, self.server.origin)
        ):
            self.headers_for(403)
            return False
        if self.command != "OPTIONS" and not secrets.compare_digest(
            self.headers.get("Authorization", "").encode(), self.server.authorization
        ):
            self.headers_for(401)
            return False
        return True

    def do_OPTIONS(self):
        if self.allowed():
            self.headers_for(204)

    def do_GET(self):
        if not self.allowed():
            return
        if self.path != "/v1/models":
            return self.headers_for(404)
        self.headers_for(200)
        self.wfile.write(encode({"data": [{"id": self.server.model_id}]}))

    def do_POST(self):
        if not self.allowed():
            return
        if self.path != "/v1/chat/completions":
            return self.headers_for(404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 131072 or self.headers.get_content_type() != "application/json":
                return self.headers_for(400)
            body = json.loads(self.rfile.read(size))
            messages = body["messages"]
            if body["model"] != self.server.model_id or not isinstance(messages, list) or not 2 <= len(messages) <= 8:
                return self.headers_for(400)
            if messages[0]["role"] != "system" or messages[-1]["role"] != "user":
                return self.headers_for(400)
            messages = [{"role": m["role"], "content": m["content"]} for m in messages]
            if any(m["role"] not in ("user", "assistant") for m in messages[1:]) or any(
                not isinstance(m["content"], str) for m in messages
            ):
                return self.headers_for(400)
        except (KeyError, TypeError, ValueError, RecursionError):
            return self.headers_for(400)
        if not self.server.busy.acquire(blocking=False):
            return self.headers_for(429)
        streaming = body.get("stream") is True
        parts = []

        def emit(text):
            # Stop generation on disconnect, including a cancelled non-streaming connection test.
            if self.server.stopping or (
                select.select([self.connection], [], [], 0)[0] and not self.connection.recv(1, socket.MSG_PEEK)
            ):
                raise ConnectionAbortedError()
            parts.append(text)
            if streaming:
                frame = {"choices": [{"delta": {"content": text}}]}
                self.wfile.write(b"data: " + encode(frame) + b"\n\n")

        try:
            if self.server.stopping:
                return self.headers_for(503)
            if streaming:
                self.headers_for(200, "text/event-stream; charset=utf-8")
            self.server.generate(messages, emit)
            result = "".join(parts)
            json.loads(result)  # Never mark truncated JSON complete. The app enforces the schema and IDs.
            if streaming:
                self.wfile.write(b"data: [DONE]\n\n")
            else:
                self.headers_for(200)
                self.wfile.write(encode({"choices": [{"message": {"content": result}}]}))
        except (ConnectionError, TimeoutError):
            pass
        except Exception:
            if not streaming:
                self.headers_for(502)
            # EOF without [DONE] tells the client to discard the stream.
        finally:
            self.server.busy.release()


class App(Coach):
    """One process, one loopback origin, one paired browser. Never serve the repo root."""

    def end_headers(self):
        self.send_header("Referrer-Policy", "same-origin" if self.path == "/pair" else "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; connect-src 'self' blob: data:")
        super().end_headers()

    def do_GET(self):
        if not self.trusted_host():
            return self.headers_for(403)
        if self.path.startswith("/v1/"):
            return super().do_GET()
        if self.path == "/pair" and self.server.terminal:
            # A forwarded port is not proof of ownership. Wait for local terminal
            # approval, and only show the comparison number to one browser.
            if self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin"):
                return self.headers_for(403)
            with self.server.pair_lock:
                if self.server.claimed or time.monotonic() >= self.server.deadline:
                    return self.headers_for(403)
                self.server.claimed = True
            self.headers_for(200, "text/html; charset=utf-8")
            self.wfile.write(self.server.form)
            return
        name = self.path.partition("?")[0]
        # The viewer returns to /#tech or /?welcome=1#tech. Serve only the prepared page.
        if name in ("/", PAGE):
            self.headers_for(200, "text/html; charset=utf-8")
            self.wfile.write(self.server.page)
            return
        if name == "/docs/design/v3/viewer3d/":
            name += "index.html"
        if not re.fullmatch(
            r"/(?:docs/design/v3/(?:notebook\.js|flat-player\.js|viewer3d/(?:vendor/)?[\w.-]+\.(?:html|js))"
            r"|frontend/assets/(?:type|icons|home)/[\w.-]+\.(?:css|woff2|svg|png)"
            r"|frontend/assets/guide/first-note\.(?:mp4|png)"
            r"|frontend/assets/pose/(?:poseWorker\.js|vision_bundle\.js|pose_landmarker_full\.task|wasm/vision_wasm_internal\.(?:js|wasm)|LICENSE|NOTICE)"
            r"|content/motion/anim3d/[\w.-]+\.json|content/media/flat/[\w.-]+\.(?:mp4|png)"
            r"|content/media/figure/flat/(?:style\.json|phases/[\w.-]+\.svg))", name
        ):
            return self.headers_for(404)
        path = ROOT / name[1:]
        if path.resolve() != path or not path.is_file():
            return self.headers_for(404)
        with path.open("rb") as source:
            self.headers_for(200, mimetypes.guess_type(name)[0] or "application/octet-stream")
            try:
                shutil.copyfileobj(source, self.wfile)
            except ConnectionError:
                pass  # A browser can close a video while it is still downloading.

    def do_POST(self):
        if self.path == "/v1/disconnect":
            if not self.allowed():
                return
            # A duplicate tab must not be able to keep using a revoked pairing.
            self.server.authorization = b"Bearer " + secrets.token_urlsafe(32).encode()
            return self.headers_for(204)
        if self.path != START:
            return super().do_POST()
        origins = (self.server.origin,) if self.server.terminal else (None, "null")
        if (not self.trusted_host() or self.headers.get("Origin") not in origins
                or self.headers.get_content_type() != "application/x-www-form-urlencoded"
                or self.headers.get("Content-Length") != str(self.server.ticket_size)):
            return self.headers_for(403)
        body = self.rfile.read(self.server.ticket_size)
        with self.server.pair_lock:
            if (not self.server.ticket or time.monotonic() >= self.server.deadline
                    or not secrets.compare_digest(body, self.server.ticket)):
                self.headers_for(403, "text/plain; charset=utf-8")
                self.wfile.write("启动页已使用或过期，请重新启动本机教练。".encode())
                return
            self.server.ticket = None
        if self.server.terminal:
            import termios
            termios.tcflush(sys.stdin, termios.TCIFLUSH)
            print(f"请核对浏览器数字：{self.server.number}。一致才按回车连接，其他输入拒绝。", flush=True)
            remaining = max(0, self.server.deadline - time.monotonic())
            if not select.select([sys.stdin], [], [], remaining)[0] or sys.stdin.readline() != "\n":
                self.headers_for(403, "text/plain; charset=utf-8")
                self.wfile.write("没有获得终端确认，请重新启动。".encode())
                return
        # This random bearer exists only for this server run. The manual coach.key is never read.
        token = self.server.authorization.removeprefix(b"Bearer ")
        self.headers_for(200, "text/html; charset=utf-8")
        self.wfile.write(self.server.page.replace(
            b"</head>", b'<meta name="afterswing-launch" content="' + token + b'"></head>', 1
        ))


def launch(server, args):
    ticket = secrets.token_urlsafe(32)
    server.ticket = b"ticket=" + ticket.encode()
    server.ticket_size = len(server.ticket)
    server.deadline = time.monotonic() + 180
    server.pair_lock = threading.Lock()
    server.terminal = args.terminal
    server.claimed = False
    server.number = f"{secrets.randbelow(1000000):06d}"
    prompt = (f"<h2>核对数字：{server.number}</h2><p>与启动终端一致时，在终端按回车。无需输入访问码。</p>"
              if server.terminal else "<p>正在连接本机教练…</p>")
    server.form = f"""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>随挥笔记 · 本机教练</title>
<style>body{{font:16px/1.6 system-ui;background:#f3f2ea;color:#2e5c45;margin:14vh auto;padding:20px;max-width:380px}}
@media(prefers-color-scheme:dark){{body{{background:#0d1210;color:#c8f03c}}}}</style>
<main>随挥笔记 · 本机教练{prompt}</main>
<form method="post" action="{server.origin}{START}">
<input type="hidden" name="ticket" value="{ticket}"><noscript>请启用 JavaScript。</noscript></form>
<script>setTimeout(() => document.forms[0].submit(), 150)</script></html>""".encode()
    print(f"Ready: {server.model_id} · Ctrl+C 停止", flush=True)
    if server.terminal:
        print(f"请在 3 分钟内打开 {server.origin}/pair 并在此核对数字。", flush=True)
        return server.serve_forever()
    # The browser gets a file path, never a secret in its arguments, URL or console output.
    with tempfile.TemporaryDirectory(prefix="afterswing-") as folder:
        page = Path(folder) / "AfterSwing.html"
        with open(page, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as f:
            f.write(server.form)
        print(f"若浏览器未打开，请在 3 分钟内打开私有启动页（不要分享）：{page}", flush=True)
        if not args.no_browser:
            threading.Thread(target=webbrowser.open, args=(page.as_uri(),), daemon=True).start()
        server.serve_forever()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path, nargs="?", help="Existing local Qwen Instruct safetensors directory")
    parser.add_argument("--app", action="store_true", help="Serve and open the paired local web app")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--no-browser", action="store_true", help="Open the private launch file manually")
    mode.add_argument("--terminal", action="store_true", help="Pair in an interactive Linux terminal, even with a display")
    parser.add_argument("--model-id", default="Qwen2.5-3B-Instruct")
    parser.add_argument("--key-file", type=Path)
    parser.add_argument("--origin", help="Exact local browser origin (manual mode default: http://127.0.0.1:8081)")
    parser.add_argument("--port", type=int)
    parser.add_argument("--threads", type=int, default=8)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--pack-fp16", action="store_true", help="Pack CPU weights for x86 FBGEMM")
    mode.add_argument("--cuda", action="store_true", help="Use one local CUDA device instead of CPU")
    args = parser.parse_args()
    if args.app and (args.key_file or args.origin is not None):
        parser.error("--app uses its own temporary credential and same-origin web page.")
    if (args.no_browser or args.terminal) and not args.app:
        parser.error("--no-browser and --terminal require --app.")
    if args.port is None:
        args.port = 3200 if args.app else 8765
    if args.app:
        tty = sys.platform.startswith("linux") and sys.stdin.isatty()
        if args.terminal and not tty:
            parser.error("--terminal 需要可交互的 Linux 终端。")
        if tty and not args.no_browser and not (os.getenv("DISPLAY") or os.getenv("WAYLAND_DISPLAY")):
            args.terminal = True
        args.origin = f"http://127.0.0.1:{args.port}"
        if not args.model_dir:
            args.model_dir = Path(os.getenv("AFTERSWING_MODEL_DIR") or "/data/models/qwen/qwen2.5-3b-instruct")
        if not (ROOT / PAGE[1:]).is_file() or not (ROOT / "docs/design/v3/notebook.js").is_file():
            parser.error("未找到随挥笔记网页，请先运行 npm run pages:prepare。")
        if not args.model_dir.is_dir():
            parser.error("未找到本机模型，请设置 AFTERSWING_MODEL_DIR 指向已有的 Qwen 权重目录。")
    elif not args.model_dir:
        parser.error("Specify a model directory or use --app.")
    elif args.origin is None:
        args.origin = "http://127.0.0.1:8081"
    if not args.model_dir.is_dir() or args.threads < 1 or not 1024 <= args.port <= 65535:
        parser.error("Check local model directory, threads and port.")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:/@-]{0,149}", args.model_id):
        parser.error("Use the model identifier, not a file path.")
    if not re.fullmatch(r"https?://(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}", args.origin):
        parser.error("Use the exact loopback origin of your local AfterSwing page, including port.")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), App if args.app else Coach)
    except OSError as e:
        parser.error(f"无法启动本机服务（端口 {args.port}）：{e}。请关闭旧服务或用 --port 指定其他端口。")
    with server:
        server.origin = args.origin
        if args.app:
            runtime = secrets.token_hex(16).encode()
            # Never advertise a desktop installation of a temporary, paired session.
            page = re.sub(rb'<link rel="manifest"[^>]*>', b'', (ROOT / PAGE[1:]).read_bytes())
            server.page = page.replace(
                b"</head>", b'<meta name="afterswing-runtime" content="' + runtime + b'"></head>', 1
            )
            code = secrets.token_urlsafe(32)
        else:
            args.key_file = args.key_file or Path.home() / ".config/afterswing/coach.key"
            code = access_code(args.key_file)
        server.authorization = ("Bearer " + code).encode()
        server.model_id = args.model_id
        server.busy = threading.Lock()
        server.stopping = False
        try:
            print("正在加载本机模型，请稍候…", flush=True)
            server.generate = load_model(args)
            if args.app:
                return launch(server, args)
            print(f"Ready: http://127.0.0.1:{args.port}/v1 | {args.model_id} | {args.origin}", flush=True)
            print(f"Private access code file: {args.key_file}", flush=True)
            server.serve_forever()
        except KeyboardInterrupt:
            # The HTTP workers are daemons. Let an interrupted PyTorch call unwind before Python exits.
            server.stopping = True
            with server.busy:
                pass


if __name__ == "__main__":
    main()
