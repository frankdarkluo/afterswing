"""Run one bounded batch of synthetic proposal tasks offline (JSON stdin → JSONL stdout)."""

import argparse
import hashlib
import json
import os
import runpy
import sys
import time
from contextlib import redirect_stdout
from pathlib import Path


def unique_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError
    return obj


def tasks_from(stream):
    limit = 8 * 1024 * 1024
    data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError
    tasks = json.loads(data.decode("utf-8"), object_pairs_hook=unique_object)
    if not isinstance(tasks, list) or not 1 <= len(tasks) <= 256:
        raise ValueError
    seen = set()
    for task in tasks:
        if not isinstance(task, dict) or task.keys() != {"id", "messages"}:
            raise ValueError
        key, messages = task["id"], task["messages"]
        if not isinstance(messages, list) or len(messages) != 2:
            raise ValueError
        for msg, role in zip(messages, ("system", "user")):
            if not isinstance(msg, dict) or msg.keys() != {"role", "content"} or msg["role"] != role:
                raise ValueError
            text = msg["content"]
            if not isinstance(text, str) or not text.strip() or len(text.encode()) > 16384:
                raise ValueError
        # Match JSON.stringify(messages), preserving wire key order and Unicode.
        wire = json.dumps(messages, ensure_ascii=False, separators=(",", ":")).encode()
        if key != hashlib.sha256(wire).hexdigest() or key in seen:
            raise ValueError
        seen.add(key)
    return tasks


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument("--threads", type=int, default=12)
    parser.add_argument("--pack-fp16", action="store_true")
    parser.set_defaults(cuda=False)
    args = parser.parse_args()
    if not args.model_dir.is_dir() or not 1 <= args.threads <= 64:
        parser.error("Specify a local weights directory and 1–64 CPU threads.")
    try:
        tasks = tasks_from(sys.stdin.buffer)
    except (ValueError, RecursionError):
        parser.error("Invalid proposal batch.")

    os.environ["CUDA_VISIBLE_DEVICES"] = ""
    output = sys.stdout
    with redirect_stdout(sys.stderr):
        load_model = runpy.run_path(str(Path(__file__).with_name("coach-local.py")))["load_model"]
        generate = load_model(args, proposals=True)
        for task in tasks:
            start = time.perf_counter()
            raw, ended = generate(task["messages"])
            ms = round((time.perf_counter() - start) * 1000, 3)
            row = {"id": task["id"], "raw": raw, "ended": ended, "ms": ms}
            print(json.dumps(row, separators=(",", ":")), file=output, flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        raise SystemExit(f"Offline inference failed: {type(error).__name__}") from None
