"""Fuhrpark (Autos/Maschinen) — Stammliste, rein additiv."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException

from app.services.tenant_storage import TenantStore

FLEET_KINDS = frozenset({"auto", "maschine"})
MAX_FLEET_ITEMS = 50
MAX_NAME_LEN = 120
MAX_PLATE_LEN = 20
MAX_DETAILS_LEN = 500


def fleet_label(item: dict[str, Any]) -> str:
    name = str(item.get("name") or "").strip()
    plate = str(item.get("plate") or "").strip()
    if name and plate:
        return f"{name} ({plate})"
    return name or plate


def _normalize_kind(raw: Any) -> str:
    kind = str(raw or "").strip().lower()
    if kind in FLEET_KINDS:
        return kind
    return "maschine"


def normalize_fleet_item(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    item_id = str(raw.get("id") or "").strip()
    name = str(raw.get("name") or "").strip()
    if not item_id or not name:
        return None
    plate = str(raw.get("plate") or "").strip()[:MAX_PLATE_LEN]
    details = str(raw.get("details") or "").strip()[:MAX_DETAILS_LEN]
    active = raw.get("active")
    return {
        "id": item_id,
        "name": name[:MAX_NAME_LEN],
        "kind": _normalize_kind(raw.get("kind")),
        "plate": plate,
        "details": details,
        "active": True if active is None else bool(active),
        "createdAt": str(raw.get("createdAt") or ""),
    }


def read_fleet(store: TenantStore) -> list[dict[str, Any]]:
    data = store.read_json("fleet.json", {"items": []})
    raw = data.get("items") if isinstance(data, dict) else []
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    if not isinstance(raw, list):
        return out
    for entry in raw:
        item = normalize_fleet_item(entry)
        if item is None or item["id"] in seen:
            continue
        seen.add(item["id"])
        out.append(item)
    out.sort(key=lambda x: (0 if x["kind"] == "auto" else 1, x["name"].casefold()))
    return out


def write_fleet(store: TenantStore, items: list[dict[str, Any]]) -> None:
    store.write_json("fleet.json", {"items": items})


def public_fleet_item(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": item["id"],
        "name": item["name"],
        "kind": item["kind"],
        "plate": item.get("plate") or "",
        "details": item.get("details") or "",
        "active": bool(item.get("active", True)),
        "label": fleet_label(item),
    }


def create_fleet_item(
    store: TenantStore,
    *,
    name: str,
    kind: str,
    plate: str,
    details: str,
) -> dict[str, Any]:
    clean_name = str(name or "").strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Bezeichnung fehlt.")
    if len(clean_name) > MAX_NAME_LEN:
        raise HTTPException(status_code=400, detail="Bezeichnung ist zu lang.")
    kind_norm = str(kind or "").strip().lower()
    if kind_norm not in FLEET_KINDS:
        raise HTTPException(status_code=400, detail="Art muss Auto oder Maschine sein.")
    clean_plate = str(plate or "").strip()
    if len(clean_plate) > MAX_PLATE_LEN:
        raise HTTPException(status_code=400, detail="Kennzeichen ist zu lang.")
    clean_details = str(details or "").strip()
    if len(clean_details) > MAX_DETAILS_LEN:
        raise HTTPException(status_code=400, detail="Notiz ist zu lang.")
    items = read_fleet(store)
    if len(items) >= MAX_FLEET_ITEMS:
        raise HTTPException(status_code=400, detail=f"Maximal {MAX_FLEET_ITEMS} Einträge im Fuhrpark.")
    item = {
        "id": str(uuid.uuid4()),
        "name": clean_name,
        "kind": kind_norm,
        "plate": clean_plate,
        "details": clean_details,
        "active": True,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }
    items.append(item)
    write_fleet(store, items)
    return item


def patch_fleet_item(store: TenantStore, item_id: str, patch: dict[str, Any]) -> dict[str, Any]:
    items = read_fleet(store)
    target = next((x for x in items if x["id"] == item_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Eintrag nicht gefunden")
    if "name" in patch and patch["name"] is not None:
        clean_name = str(patch["name"] or "").strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Bezeichnung fehlt.")
        if len(clean_name) > MAX_NAME_LEN:
            raise HTTPException(status_code=400, detail="Bezeichnung ist zu lang.")
        target["name"] = clean_name
    if "kind" in patch and patch["kind"] is not None:
        kind_norm = str(patch["kind"] or "").strip().lower()
        if kind_norm not in FLEET_KINDS:
            raise HTTPException(status_code=400, detail="Art muss Auto oder Maschine sein.")
        target["kind"] = kind_norm
    if "plate" in patch and patch["plate"] is not None:
        clean_plate = str(patch["plate"] or "").strip()
        if len(clean_plate) > MAX_PLATE_LEN:
            raise HTTPException(status_code=400, detail="Kennzeichen ist zu lang.")
        target["plate"] = clean_plate
    if "details" in patch and patch["details"] is not None:
        clean_details = str(patch["details"] or "").strip()
        if len(clean_details) > MAX_DETAILS_LEN:
            raise HTTPException(status_code=400, detail="Notiz ist zu lang.")
        target["details"] = clean_details
    if "active" in patch and patch["active"] is not None:
        target["active"] = bool(patch["active"])
    write_fleet(store, items)
    return target


def remove_fleet_item(store: TenantStore, item_id: str) -> None:
    items = read_fleet(store)
    kept = [x for x in items if x["id"] != item_id]
    if len(kept) == len(items):
        raise HTTPException(status_code=404, detail="Eintrag nicht gefunden")
    write_fleet(store, kept)
