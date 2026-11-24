"""Smoke: Protokoll-Fotos fuer Schnellnotiz, Begehung und Gedankensammlung.

Mandantentrennung, Dateityp und signed-Regression. Keine Live-Daten.
"""

from __future__ import annotations

import io
import os
import sys
import tempfile
import uuid
from pathlib import Path

os.environ.setdefault("OPENAI_API_KEY", "")

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

_TMP = Path(tempfile.mkdtemp(prefix="freiraum_protocol_photos_"))
print(f"[smoke] tmp dir: {_TMP}")

import main  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from smoke_isolation import isolate_smoke_data  # noqa: E402

isolate_smoke_data(_TMP)

MINI_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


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
        "projectId": "p-photo",
        "projectName": "Foto-Baustelle",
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


def _upload(client: TestClient, hdrs: dict[str, str], protocol_id: str, name: str = "shot.png"):
    return client.post(
        f"/api/protocols/{protocol_id}/photos",
        headers=hdrs,
        files={"file": (name, io.BytesIO(MINI_PNG), "image/png")},
    )


client = TestClient(main.app)
a_hdrs = _add_owner("alpha")
b_hdrs = _add_owner("beta")

quick_id = _create(client, a_hdrs, mode="quick", text="Schnellnotiz mit Foto")
signed_id = _create(client, a_hdrs, mode="signed", text="Begehung mit Foto")
thoughts_id = _create(client, a_hdrs, mode="thoughts", text="Gedanke mit Foto")
b_id = _create(client, b_hdrs, mode="quick", text="Fremdes Protokoll")

no_auth = _upload(client, {}, quick_id)
_expect(no_auth.status_code == 401, f"unauth upload: {no_auth.status_code}")

cross = _upload(client, b_hdrs, signed_id)
_expect(cross.status_code == 404, f"cross-tenant upload: {cross.status_code} {cross.text}")

for mode, pid in (("quick", quick_id), ("signed", signed_id), ("thoughts", thoughts_id)):
    res = _upload(client, a_hdrs, pid, name=f"{mode}.png")
    _expect(res.status_code == 200, f"upload {mode}: {res.status_code} {res.text}")
    _expect(res.json().get("count") == 1, f"{mode} count after upload")
    listed = client.get(f"/api/protocols/{pid}/photos", headers=a_hdrs)
    _expect(listed.status_code == 200 and listed.json().get("count") == 1, f"list {mode}")

bad = client.post(
    f"/api/protocols/{quick_id}/photos",
    headers=a_hdrs,
    files={"file": ("bad.txt", io.BytesIO(b"hello"), "text/plain")},
)
_expect(bad.status_code == 400, f"txt upload: {bad.status_code}")

remain_b = client.get(f"/api/protocols/{b_id}/photos", headers=b_hdrs)
_expect(remain_b.status_code == 200 and remain_b.json().get("count") == 0, "B must stay empty")

print("PROTOCOL-PHOTOS-SMOKE: OK")
