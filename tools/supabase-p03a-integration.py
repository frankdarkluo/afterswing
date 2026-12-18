"""Repeatable real-project P0-3A Supabase integration verification.

Reads only public Supabase configuration and two dedicated test-user credentials
from .env.local. Never requires or prints a service-role key or passwords.
"""
from __future__ import annotations

import json
import os
import uuid
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_env() -> None:
    env_file = ROOT / ".env.local"
    if not env_file.exists():
        raise SystemExit("missing .env.local")
    for raw in env_file.read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


load_env()

BASE = (
    os.environ.get("EXPO_PUBLIC_SUPABASE_URL")
    or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
    or ""
).rstrip("/")
ANON = (
    os.environ.get("EXPO_PUBLIC_SUPABASE_ANON_KEY")
    or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    or ""
)
A_EMAIL = os.environ.get("TEST_SUPABASE_USER_A_EMAIL", "")
A_PASSWORD = os.environ.get("TEST_SUPABASE_USER_A_PASSWORD", "")
B_EMAIL = os.environ.get("TEST_SUPABASE_USER_B_EMAIL", "")
B_PASSWORD = os.environ.get("TEST_SUPABASE_USER_B_PASSWORD", "")

required = {
    "Supabase URL": BASE,
    "Supabase anon key": ANON,
    "test user A email": A_EMAIL,
    "test user A password": A_PASSWORD,
    "test user B email": B_EMAIL,
    "test user B password": B_PASSWORD,
}
missing = [name for name, value in required.items() if not value]
if missing:
    raise SystemExit("missing integration-test configuration: " + ", ".join(missing))


def call(path: str, token: str, method: str = "GET", payload=None):
    headers = {
        "apikey": ANON,
        "Authorization": "Bearer " + token,
        "Content-Type": "application/json",
    }
    body = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request(
        BASE + path, headers=headers, method=method, data=body
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read().decode()
        try:
            data = json.loads(raw)
        except Exception:
            data = {"raw": raw}
        return error.code, data


def password_auth(email: str, password: str) -> str:
    status, data = call(
        "/auth/v1/token?grant_type=password",
        ANON,
        "POST",
        {"email": email, "password": password},
    )
    assert status == 200, (status, data)
    token = data.get("access_token")
    assert token
    return token


def push(token: str, changes: list[dict]):
    return call("/rest/v1/rpc/push_changes", token, "POST", {"changes": changes})


def pull(token: str, cursor: int = 0):
    status, data = call(
        "/rest/v1/rpc/pull_changes", token, "POST",
        {"after_version": cursor, "page_size": 100},
    )
    assert status == 200, (status, data)
    return data


def row(token: str, record_id: str):
    status, data = call(
        "/rest/v1/records?id=eq." + record_id
        + "&select=id,data,server_version,deleted_at",
        token,
    )
    assert status == 200, (status, data)
    return data


a = password_auth(A_EMAIL, A_PASSWORD)
b = password_auth(B_EMAIL, B_PASSWORD)
print("auth_A=pass")
print("auth_B=pass")

record_id = "p03a-" + uuid.uuid4().hex
create_change = str(uuid.uuid4())

status, created = push(a, [{
    "change_id": create_change,
    "record_id": record_id,
    "base_version": 0,
    "data": {"kind": "p03a-integration", "revision": 1},
}])
assert status == 200 and len(created) == 1, (status, created)
v1 = created[0]["server_version"]
print("A_push_create=pass")

a_pull = pull(a, 0)
assert any(r["id"] == record_id and r["server_version"] == v1 for r in a_pull)
print("A_second_client_pull=pass")

assert row(b, record_id) == []
print("RLS_B_cannot_read_A=pass")

status, b_write = push(b, [{
    "change_id": str(uuid.uuid4()),
    "record_id": record_id,
    "base_version": v1,
    "data": {"kind": "must-not-cross-owner"},
}])
assert status != 200 or not any(
    r.get("record_id") == record_id for r in (b_write if isinstance(b_write, list) else [])
)
assert row(b, record_id) == []
assert row(a, record_id)[0]["data"]["revision"] == 1
print("RLS_B_cannot_modify_A=pass")

update_change = str(uuid.uuid4())
status, updated = push(a, [{
    "change_id": update_change,
    "record_id": record_id,
    "base_version": v1,
    "data": {"kind": "p03a-integration", "revision": 2},
}])
assert status == 200 and len(updated) == 1, (status, updated)
v2 = updated[0]["server_version"]
assert v2 > v1
print("A_versioned_update=pass")

status, stale = push(a, [{
    "change_id": str(uuid.uuid4()),
    "record_id": record_id,
    "base_version": v1,
    "data": {"kind": "stale-write", "revision": 999},
}])
assert status >= 400, (status, stale)
assert row(a, record_id)[0]["data"]["revision"] == 2
print("stale_version_conflict=pass")

delete_change = str(uuid.uuid4())
status, deleted = push(a, [{
    "change_id": delete_change,
    "record_id": record_id,
    "base_version": v2,
    "data": None,
}])
assert status == 200 and len(deleted) == 1, (status, deleted)
v3 = deleted[0]["server_version"]
assert v3 > v2
print("tombstone_push=pass")

after_v2 = pull(a, v2)
assert any(
    r["id"] == record_id and r["data"] is None and r["server_version"] == v3
    for r in after_v2
)
print("tombstone_pull=pass")

status, resurrection = push(a, [{
    "change_id": str(uuid.uuid4()),
    "record_id": record_id,
    "base_version": v2,
    "data": {"kind": "stale-resurrection"},
}])
assert status >= 400, (status, resurrection)
assert row(a, record_id)[0]["deleted_at"] is not None
print("stale_device_no_resurrection=pass")

status, duplicate = push(a, [{
    "change_id": delete_change,
    "record_id": record_id,
    "base_version": v2,
    "data": None,
}])
assert status == 200, (status, duplicate)
assert duplicate[0]["server_version"] == v3
print("change_id_idempotency=pass")

assert all(r["id"] != record_id for r in pull(b, 0))
print("RLS_tombstone_isolation=pass")
print("REAL_SUPABASE_P03A_SYNC_RLS=PASS")
