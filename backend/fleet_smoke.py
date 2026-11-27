"""Smoke: Fuhrpark-Stammliste — Mandantentrennung, Worker nur lesen, Bericht unangetastet."""

from __future__ import annotations

import os
import sys
import tempfile
import uuid
from pathlib import Path

os.environ.setdefault("OPENAI_API_KEY", "")

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

_TMP = Path(tempfile.mkdtemp(prefix="freiraum_fleet_"))
print(f"[smoke] tmp dir: {_TMP}")

import main  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from smoke_isolation import isolate_smoke_data  # noqa: E402

isolate_smoke_data(_TMP)


def _expect(cond: bool, msg: str) -> None:
    if not cond:
        raise SystemExit(f"FAIL: {msg}")


def _add_owner(tag: str) -> tuple[dict[str, str], str]:
    user_id = str(uuid.uuid4())
    users = main.get_users()
    users.append(
        {
            "id": user_id,
            "tenantId": user_id,
            "accountRole": "owner",
            "companyName": f"Firma {tag}",
            "entrepreneurName": f"Chef {tag}",
            "email": f"{tag}-{uuid.uuid4().hex[:8]}@example.com",
            "password": "pw",
            "licenseActive": True,
            "createdAt": "2026-01-01T00:00:00+00:00",
        }
    )
    main.save_users(users)
    return {"Authorization": f"Bearer {user_id}"}, user_id


def _add_worker(owner_id: str) -> dict[str, str]:
    worker_id = str(uuid.uuid4())
    users = main.get_users()
    users.append(
        {
            "id": worker_id,
            "tenantId": owner_id,
            "accountRole": "worker",
            "employeeId": str(uuid.uuid4()),
            "username": f"w-{uuid.uuid4().hex[:8]}",
            "password": "pw",
            "loginActive": True,
            "licenseActive": True,
            "createdAt": "2026-01-01T00:00:00+00:00",
        }
    )
    main.save_users(users)
    return {"Authorization": f"Bearer {worker_id}"}


client = TestClient(main.app)
a_hdrs, a_id = _add_owner("alpha")
b_hdrs, _b_id = _add_owner("beta")
w_hdrs = _add_worker(a_id)

empty = client.get("/api/fleet", headers=a_hdrs)
_expect(empty.status_code == 200, f"list empty: {empty.text}")
_expect(empty.json().get("items") == [], f"items: {empty.json()}")

created = client.post(
    "/api/fleet",
    headers=a_hdrs,
    json={"name": "Bagger 5t", "kind": "maschine", "plate": "K-AB 1", "details": "Takeuchi"},
)
_expect(created.status_code == 200, f"create: {created.status_code} {created.text}")
item = created.json()
_expect(item.get("name") == "Bagger 5t", "name")
_expect(item.get("kind") == "maschine", "kind")
_expect(item.get("label") == "Bagger 5t (K-AB 1)", f"label: {item.get('label')}")
item_id = item.get("id")
_expect(item_id, "id missing")

car = client.post(
    "/api/fleet",
    headers=a_hdrs,
    json={"name": "Sprinter", "kind": "auto", "plate": "", "details": ""},
)
_expect(car.status_code == 200, f"create auto: {car.text}")
_expect(car.json().get("label") == "Sprinter", "auto label")

bad_kind = client.post("/api/fleet", headers=a_hdrs, json={"name": "X", "kind": "boot"})
_expect(bad_kind.status_code == 422, f"bad kind: {bad_kind.status_code}")

listed = client.get("/api/fleet", headers=a_hdrs)
names = [x.get("name") for x in listed.json().get("items") or []]
_expect(names == ["Sprinter", "Bagger 5t"], f"sort: {names}")

worker_get = client.get("/api/fleet", headers=w_hdrs)
_expect(worker_get.status_code == 200, f"worker get: {worker_get.status_code}")
_expect(len(worker_get.json().get("items") or []) == 2, "worker sees fleet")

worker_post = client.post("/api/fleet", headers=w_hdrs, json={"name": "Fremd", "kind": "auto"})
_expect(worker_post.status_code == 403, f"worker post: {worker_post.status_code}")

cross = client.get("/api/fleet", headers=b_hdrs)
_expect(cross.json().get("items") == [], "B must not see A fleet")

patched = client.patch(f"/api/fleet/{item_id}", headers=a_hdrs, json={"active": False})
_expect(patched.status_code == 200 and patched.json().get("active") is False, f"patch: {patched.text}")

gone = client.delete(f"/api/fleet/{item_id}", headers=a_hdrs)
_expect(gone.status_code == 200 and gone.json().get("ok") is True, f"delete: {gone.text}")
again = client.delete(f"/api/fleet/{item_id}", headers=a_hdrs)
_expect(again.status_code == 404, f"second delete: {again.status_code}")

remain = client.get("/api/fleet", headers=a_hdrs)
_expect(len(remain.json().get("items") or []) == 1, "one leftover")

print("FLEET-SMOKE: OK")
