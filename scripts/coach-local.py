"""Single-user, loopback-only Qwen server for AfterSwing. See docs/handoff/coach-api.md."""

import argparse
import json
import os
import re
import secrets
import select
import socket
import stat
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def access_code(path):
    if Path(__file__).resolve().parents[1] in path.resolve().parents:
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


def load_model(args):
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    os.environ["OMP_NUM_THREADS"] = os.environ["MKL_NUM_THREADS"] = str(args.threads)
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer, TextStreamer

    torch.set_num_threads(args.threads)
    tokenizer = AutoTokenizer.from_pretrained(args.model_dir, local_files_only=True)
    model = AutoModelForCausalLM.from_pretrained(
        args.model_dir, local_files_only=True, use_safetensors=True, dtype=torch.float32
    ).eval()
    if args.pack_fp16:
        # Avoid dynamically quantizing the activations: INT8 distorted advice in follow-ups.
        torch.ao.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.float16, inplace=True)

    @torch.inference_mode()
    def generate(messages, emit):
        class Stream(TextStreamer):
            def on_finalized_text(self, text, stream_end=False):
                if text:
                    emit(text)

        # Prefill the opening field, never a canned answer or card. Discard old pairs first.
        prefix = '{"text":"'
        while True:
            text = tokenizer.apply_chat_template(
                messages, tokenize=False, add_generation_prompt=True, enable_thinking=False
            )
            inputs = tokenizer(text + prefix, return_tensors="pt", return_token_type_ids=False)
            if inputs.input_ids.shape[1] <= 4096:
                break
            if len(messages) <= 2:
                raise ValueError("Input too long")
            messages = [messages[0], *messages[3:-1], messages[-1]]
        emit(prefix)
        model.generate(
            **inputs,
            streamer=Stream(tokenizer, skip_prompt=True, skip_special_tokens=True),
            max_new_tokens=192, do_sample=False, temperature=None, top_k=None, top_p=None,
        )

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

    def allowed(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}" or (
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
            if select.select([self.connection], [], [], 0)[0] and not self.connection.recv(1, socket.MSG_PEEK):
                raise ConnectionAbortedError()
            parts.append(text)
            if streaming:
                frame = {"choices": [{"delta": {"content": text}}]}
                self.wfile.write(b"data: " + encode(frame) + b"\n\n")

        try:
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path, help="Existing local Qwen Instruct safetensors directory")
    parser.add_argument("--model-id", default="Qwen2.5-3B-Instruct")
    parser.add_argument("--key-file", type=Path, default=Path.home() / ".config/afterswing/coach.key")
    parser.add_argument("--origin", default="http://127.0.0.1:8081", help="Exact local browser origin")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--threads", type=int, default=8)
    parser.add_argument("--pack-fp16", action="store_true", help="Pack CPU weights for x86 FBGEMM")
    args = parser.parse_args()
    if not args.model_dir.is_dir() or args.threads < 1 or not 1024 <= args.port <= 65535:
        parser.error("Check local model directory, threads and port.")
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.:/@-]{0,149}", args.model_id):
        parser.error("Use the model identifier, not a file path.")
    if not re.fullmatch(r"https?://(?:127\.0\.0\.1|localhost):[1-9]\d{0,4}", args.origin):
        parser.error("Use the exact loopback origin of your local AfterSwing page, including port.")
    with ThreadingHTTPServer(("127.0.0.1", args.port), Coach) as server:
        server.origin = args.origin
        server.authorization = ("Bearer " + access_code(args.key_file)).encode()
        server.model_id = args.model_id
        server.busy = threading.Lock()
        server.generate = load_model(args)
        print(f"Ready: http://127.0.0.1:{args.port}/v1 | {args.model_id} | {args.origin}", flush=True)
        print(f"Private access code file: {args.key_file}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
