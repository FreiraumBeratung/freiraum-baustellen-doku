"""Smoke: Protokoll DELETE — Mandantentrennung, Rest bleibt, ohne Live-Daten."""

from __future__ import annotations

import os
import sys
import tempfile
import uuid
from pathlib import Path

os.environ.setdefault("OPENAI_API_KEY", "")

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

_TMP = Path(tempfile.mkdtemp(prefix="freiraum_protocol_delete_"))
print(f"[smoke] tmp dir: {_TMP}")

import main  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from smoke_isolation import isolate_smoke_data  # noqa: E402

isolate_smoke_data(_TMP)


def _expect(cond: bool, msg: str) -> None:
    if not cond:
        raise SystemExit(f"FAIL: {msg}")


def _add_owner(tag: str) -> dict[str, str]:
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
    return {"Authorization": f"Bearer {user_id}"}


def _create(client: TestClient, hdrs: dict[str, str], *, mode: str, text: str) -> str:
    body = {
        "projectId": "p-smoke",
        "projectName": "Smoke-Baustelle",
        "customerName": "Kunde",
        "date": "2026-11-24",
        "mode": mode,
        "rawText": text,
        "polishedText": text,
        "participants": "Tester",
        "exportFormat": "PDF",
    }
    if mode == "thoughts":
        body["projectId"] = ""
        body["projectName"] = ""
        body["customerName"] = ""
        body["participants"] = ""
    res = client.post("/api/protocols", headers=hdrs, json=body)
    _expect(res.status_code == 200, f"create {mode}: {res.status_code} {res.text}")
    pid = str(res.json().get("id") or "")
    _expect(pid, f"create {mode} missing id")
    return pid


client = TestClient(main.app)
a_hdrs = _add_owner("alpha")
b_hdrs = _add_owner("beta")

quick_id = _create(client, a_hdrs, mode="quick", text="Schnellnotiz bleibt loeschbar")
signed_id = _create(client, a_hdrs, mode="signed", text="Begehung bleibt stehen")
thoughts_id = _create(client, a_hdrs, mode="thoughts", text="Gedanke zum Loeschen")
b_id = _create(client, b_hdrs, mode="quick", text="Fremdes Protokoll darf nicht weg")

listed = client.get("/api/protocols", headers=a_hdrs)
_expect(listed.status_code == 200, f"list A: {listed.text}")
_expect(len(listed.json().get("protocols") or []) == 3, "A must start with 3 protocols")

no_auth = client.delete(f"/api/protocols/{quick_id}")
_expect(no_auth.status_code == 401, f"unauth delete: {no_auth.status_code}")

cross = client.delete(f"/api/protocols/{signed_id}", headers=b_hdrs)
_expect(cross.status_code == 404, f"cross-tenant delete: {cross.status_code} {cross.text}")
still_signed = client.get(f"/api/protocols/{signed_id}", headers=a_hdrs)
_expect(still_signed.status_code == 200, "A signed must survive foreign delete")

gone_quick = client.delete(f"/api/protocols/{quick_id}", headers=a_hdrs)
_expect(gone_quick.status_code == 200 and gone_quick.json().get("ok") is True, f"delete quick: {gone_quick.text}")
again = client.delete(f"/api/protocols/{quick_id}", headers=a_hdrs)
_expect(again.status_code == 404, f"second delete: {again.status_code}")

gone_thoughts = client.delete(f"/api/protocols/{thoughts_id}", headers=a_hdrs)
_expect(gone_thoughts.status_code == 200, f"delete thoughts: {gone_thoughts.text}")

remain_a = client.get("/api/protocols", headers=a_hdrs)
ids_a = [p.get("id") for p in remain_a.json().get("protocols") or []]
_expect(ids_a == [signed_id], f"A leftover: {ids_a}")

remain_b = client.get("/api/protocols", headers=b_hdrs)
ids_b = [p.get("id") for p in remain_b.json().get("protocols") or []]
_expect(ids_b == [b_id], f"B leftover: {ids_b}")

print("PROTOCOL-DELETE-SMOKE: OK")
