"""Weitere Büro-Empfänger — additiv, Pflichtadresse bleibt officeEmail."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from typing import Any

from fastapi import HTTPException, Request
from pydantic import BaseModel, Field

MAX_EXTRA_OFFICE_EMAILS = 5
MAX_EMAIL_LEN = 200
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class SendOfficeBody(BaseModel):
    toEmails: list[str] | None = Field(default=None, max_length=MAX_EXTRA_OFFICE_EMAILS + 1)


def normalize_email(raw: Any) -> str:
    return str(raw or "").strip()


def is_valid_office_email(raw: Any) -> bool:
    value = normalize_email(raw)
    if not value or len(value) > MAX_EMAIL_LEN:
        return False
    return _EMAIL_RE.match(value) is not None


def extra_office_emails_from_profile(prof: dict[str, Any] | None) -> list[str]:
    raw = (prof or {}).get("extraOfficeEmails")
    if not isinstance(raw, list):
        return []
    primary_key = normalize_email((prof or {}).get("officeEmail")).casefold()
    out: list[str] = []
    seen = {primary_key} if primary_key else set()
    for item in raw:
        value = normalize_email(item)
        if not is_valid_office_email(value):
            continue
        key = value.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(value)
        if len(out) >= MAX_EXTRA_OFFICE_EMAILS:
            break
    return out


def normalize_extra_office_emails(raw: Any, *, primary: str) -> list[str]:
    if raw is None:
        return extra_office_emails_from_profile({"officeEmail": primary, "extraOfficeEmails": []})
    if not isinstance(raw, list):
        raise HTTPException(status_code=400, detail="Weitere Empfänger sind ungültig.")
    if len(raw) > MAX_EXTRA_OFFICE_EMAILS:
        raise HTTPException(
            status_code=400,
            detail=f"Maximal {MAX_EXTRA_OFFICE_EMAILS} weitere Empfänger.",
        )
    primary_key = normalize_email(primary).casefold()
    out: list[str] = []
    seen = {primary_key} if primary_key else set()
    for item in raw:
        value = normalize_email(item)
        if not value:
            continue
        if not is_valid_office_email(value):
            raise HTTPException(status_code=400, detail="Gültige weitere Büro-E-Mail erforderlich.")
        key = value.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(value)
    if len(out) > MAX_EXTRA_OFFICE_EMAILS:
        raise HTTPException(
            status_code=400,
            detail=f"Maximal {MAX_EXTRA_OFFICE_EMAILS} weitere Empfänger.",
        )
    return out


def resolve_office_send_recipients(
    prof: dict[str, Any] | None,
    requested: list[str] | None,
) -> list[str]:
    primary = normalize_email((prof or {}).get("officeEmail"))
    if not is_valid_office_email(primary):
        raise HTTPException(status_code=400, detail="Keine Büro-E-Mail im Firmenprofil hinterlegt.")
    extras = extra_office_emails_from_profile({**(prof or {}), "officeEmail": primary})
    allowed = {primary.casefold(): primary}
    for extra in extras:
        allowed.setdefault(extra.casefold(), extra)
    if not requested:
        return [primary]
    out: list[str] = []
    seen: set[str] = set()
    for item in requested:
        key = normalize_email(item).casefold()
        chosen = allowed.get(key)
        if chosen is None:
            raise HTTPException(
                status_code=400,
                detail="Empfänger ist nicht im Firmenprofil hinterlegt.",
            )
        if key in seen:
            continue
        seen.add(key)
        out.append(chosen)
    if not out:
        raise HTTPException(status_code=400, detail="Bitte mindestens einen Empfänger wählen.")
    return out


def fanout_office_send(
    send_one: Callable[[str], tuple[bool, bool, str]],
    recipients: list[str],
) -> tuple[bool, bool, str]:
    if len(recipients) == 1:
        return send_one(recipients[0])

    ok_count = 0
    fail_count = 0
    simulated_any = False
    last_ok_message = ""
    last_fail_message = ""
    for addr in recipients:
        ok, simulated, message = send_one(addr)
        simulated_any = simulated_any or bool(simulated)
        if ok:
            ok_count += 1
            last_ok_message = str(message or "").strip()
        else:
            fail_count += 1
            last_fail_message = str(message or "").strip()
    if fail_count == 0:
        base = last_ok_message or "Gesendet."
        return True, simulated_any, f"{base} ({ok_count} Empfänger)"
    if ok_count == 0:
        return False, simulated_any, last_fail_message or "Versand fehlgeschlagen."
    return (
        False,
        simulated_any,
        f"Gesendet an {ok_count} von {len(recipients)} Empfängern. "
        f"{last_fail_message or 'Mindestens ein Empfänger ist fehlgeschlagen.'}",
    )


async def parse_send_office_body(request: Request) -> SendOfficeBody:
    raw = await request.body()
    if not raw or not raw.strip():
        return SendOfficeBody()
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Ungültiger Versandauftrag.") from exc
    if data in (None, ""):
        return SendOfficeBody()
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="Ungültiger Versandauftrag.")
    try:
        return SendOfficeBody.model_validate(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Ungültiger Versandauftrag.") from exc
