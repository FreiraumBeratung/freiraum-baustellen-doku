"""Smoke: weitere Buero-Empfaenger — Pflichtadresse bleibt, kein Leak, Ein-Empfaenger unveraendert."""

from __future__ import annotations

import os
import sys
import tempfile
import uuid
from pathlib import Path

os.environ.setdefault("OPENAI_API_KEY", "")

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

_TMP = Path(tempfile.mkdtemp(prefix="freiraum_office_recipients_"))
print(f"[smoke] tmp dir: {_TMP}")

import main  # noqa: E402
from app.services.office_recipients import fanout_office_send  # noqa: E402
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


PROFILE = {
    "companyName": "Smoke GmbH",
    "contactPerson": "Tester",
    "officeEmail": "buero@example.com",
    "phone": "0123",
    "address": "Weg 1",
    "defaultExportFormat": "PDF",
    "defaultRecipientEmail": "",
}

client = TestClient(main.app)
a_hdrs, a_id = _add_owner("alpha")
b_hdrs, _b_id = _add_owner("beta")

res = client.get("/api/company-profile", headers=a_hdrs)
_expect(res.status_code == 200, f"get profile: {res.text}")
_expect(res.json().get("extraOfficeEmails") == [], f"default extras: {res.json().get('extraOfficeEmails')}")

res = client.post(
    "/api/company-profile",
    headers=a_hdrs,
    json={**PROFILE, "extraOfficeEmails": ["zweit@example.com", "BUERO@example.com", "zweit@example.com"]},
)
_expect(res.status_code == 200, f"save extras: {res.text}")
_expect(res.json().get("officeEmail") == "buero@example.com", "primary must stay")
_expect(res.json().get("extraOfficeEmails") == ["zweit@example.com"], f"dedupe: {res.json().get('extraOfficeEmails')}")

res = client.post("/api/company-profile", headers=a_hdrs, json=PROFILE)
_expect(res.status_code == 200, f"onboarding-like post: {res.text}")
_expect(res.json().get("extraOfficeEmails") == ["zweit@example.com"], "missing extras key must keep extras")

res = client.post(
    "/api/company-profile",
    headers=a_hdrs,
    json={**PROFILE, "extraOfficeEmails": ["kein-mail"]},
)
_expect(res.status_code == 400, f"bad extra: {res.status_code} {res.text}")

res = client.post(
    "/api/company-profile",
    headers=a_hdrs,
    json={**PROFILE, "extraOfficeEmails": [f"n{i}@example.com" for i in range(6)]},
)
_expect(res.status_code == 400, f"too many extras: {res.status_code}")

res = client.get("/api/company-profile", headers=b_hdrs)
_expect(res.json().get("extraOfficeEmails") == [], "tenant B must not see A extras")

# Bericht anlegen, dann unbekannter Empfaenger vor SMTP
from app.services.tenant_storage import TenantStore  # noqa: E402

store = TenantStore(a_id)
rid = str(uuid.uuid4())
store.write_json(
    "reports.json",
    {
        "reports": [
            {
                "id": rid,
                "projectName": "Smoke-Baustelle",
                "date": "2026-11-24",
                "exportFormat": "PDF",
                "structured": {"summary": "", "activities": [], "materials": []},
                "photos": [],
                "createdAt": "2026-01-01T00:00:00+00:00",
            }
        ]
    },
)

foreign = client.post(
    f"/api/reports/{rid}/send-office",
    headers={**a_hdrs, "Content-Type": "application/json"},
    json={"toEmails": ["fremd@example.com"]},
)
_expect(foreign.status_code == 400, f"foreign recipient: {foreign.status_code} {foreign.text}")
_expect("nicht im Firmenprofil" in foreign.text, f"allowlist message: {foreign.text}")

# Leerer POST (wie die App bisher): kein 422 durch optionalen Body
empty = client.post(
    f"/api/reports/{rid}/send-office",
    headers={**a_hdrs, "Content-Type": "application/json"},
)
_expect(empty.status_code != 422, f"empty json post must not 422: {empty.status_code} {empty.text}")
_expect(empty.status_code in {400, 500}, f"empty post expected mail/config error: {empty.status_code} {empty.text}")

ok_one, sim_one, msg_one = fanout_office_send(lambda _a: (True, False, "Bericht wurde ans Büro gesendet."), ["a@x.de"])
_expect(ok_one and msg_one == "Bericht wurde ans Büro gesendet.", f"single fanout: {msg_one}")
_expect(sim_one is False, "single simulated")

calls: list[str] = []


def _two(addr: str) -> tuple[bool, bool, str]:
    calls.append(addr)
    return True, False, "Bericht wurde ans Büro gesendet."


ok_two, _sim, msg_two = fanout_office_send(_two, ["a@x.de", "b@x.de"])
_expect(ok_two, "two ok")
_expect(calls == ["a@x.de", "b@x.de"], f"separate sends: {calls}")
_expect("2 Empfänger" in msg_two, f"count in message: {msg_two}")

seq = {"n": 0}


def _partial(addr: str) -> tuple[bool, bool, str]:
    seq["n"] += 1
    if seq["n"] == 1:
        return True, False, "Bericht wurde ans Büro gesendet."
    return False, False, "Versand fehlgeschlagen."


ok_part, _s, msg_part = fanout_office_send(_partial, ["a@x.de", "b@x.de"])
_expect(ok_part is False, "partial must not be ok")
_expect("1 von 2" in msg_part, f"partial message: {msg_part}")

print("OFFICE-RECIPIENTS-SMOKE: OK")
