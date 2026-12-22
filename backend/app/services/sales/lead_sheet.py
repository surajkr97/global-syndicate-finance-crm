"""Pull new leads from a Google Sheet shared as anyone with the link.

Google does not push cell edits to this app. Sync now, opening the leads
list, and the existing reminder run all fetch the published CSV and insert
only rows that classify as new (email, then phone).
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime
from urllib.parse import parse_qs, urlparse

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.core.company_settings import CompanySettings
from app.models.core.enums import UserRole
from app.models.core.team import Team
from app.models.core.user import User
from app.services.sales.custom_fields import list_defs
from app.services.sales.lead_import import LEAD_FIELDS, insert_new_leads, preview_import, read_rows, suggest_mapping

logger = logging.getLogger("app")

MAX_SHEET_BYTES = 2 * 1024 * 1024
_SHEET_SYNC_LOCK = 7301
_SHEET_ID = re.compile(r"/spreadsheets/d/([a-zA-Z0-9-_]+)")
_SHARE_HINT = (
    "Could not read that sheet. Share it as Anyone with the link can view, then try again."
)


def parse_sheet_url(url: str) -> tuple[str, str | None]:
    raw = (url or "").strip()
    parsed = urlparse(raw)
    host = (parsed.hostname or "").lower()
    if host not in {"docs.google.com", "drive.google.com"}:
        raise ValueError("Paste a Google Sheets link (docs.google.com).")
    match = _SHEET_ID.search(parsed.path or "")
    if not match:
        raise ValueError("That link has no spreadsheet id.")
    query = parse_qs(parsed.query)
    fragment = parse_qs(parsed.fragment)
    gid_values = query.get("gid") or fragment.get("gid") or []
    gid = gid_values[0] if gid_values else None
    if gid is not None and not str(gid).isdigit():
        gid = None
    return match.group(1), gid


def export_csv_url(sheet_url: str) -> str:
    spreadsheet_id, gid = parse_sheet_url(sheet_url)
    url = f"https://docs.google.com/spreadsheets/d/{spreadsheet_id}/export?format=csv"
    if gid:
        url = f"{url}&gid={gid}"
    return url


def fetch_sheet_csv(sheet_url: str, client: httpx.Client | None = None) -> bytes:
    target = export_csv_url(sheet_url)
    owns_client = client is None
    http = client or httpx.Client(follow_redirects=True, timeout=20.0)
    try:
        response = http.get(target)
    finally:
        if owns_client:
            http.close()
    if response.status_code != 200:
        raise ValueError(_SHARE_HINT)
    body = response.content or b""
    if len(body) > MAX_SHEET_BYTES:
        raise ValueError("Sheet export is larger than 2 MB.")
    head = body[:200].lstrip().lower()
    if head.startswith(b"<!doctype") or head.startswith(b"<html") or b"<html" in head:
        raise ValueError(_SHARE_HINT)
    return body


def _settings(db: Session, company_id: int) -> CompanySettings:
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company_id).first()
    if row is None:
        row = CompanySettings(company_id=company_id, company_name="Company Name")
        db.add(row)
        db.flush()
    return row


def saved_columns(row: CompanySettings | None) -> dict[str, str] | None:
    """The saved {sheet column: target}, or None when the headers are matched automatically."""
    if row is None or not row.lead_sheet_mapping:
        return None
    try:
        data = json.loads(row.lead_sheet_mapping)
    except (TypeError, ValueError):
        return None
    columns = data.get("columns") if isinstance(data, dict) else None
    return {str(k): str(v) for k, v in columns.items()} if isinstance(columns, dict) else None


def serialize_sheet(row: CompanySettings | None) -> dict:
    if row is None or not row.lead_sheet_url:
        return {"url": None, "last_synced_at": None, "last_result": None, "columns": None, "team_id": None}
    synced = row.lead_sheet_last_synced_at
    return {
        "url": row.lead_sheet_url,
        "last_synced_at": synced.isoformat() if synced else None,
        "last_result": row.lead_sheet_last_result,
        "columns": saved_columns(row),
        "team_id": row.lead_sheet_team_id,
    }


CUSTOM_PREFIX = "cf:"
NOTES = "notes"


def _lead_field_keys(db: Session, company_id: int) -> set[str]:
    return {f.field_key for f in list_defs(db, company_id, "lead", active_only=True)}


def import_mapping(columns: dict[str, str], headers: list[str]) -> dict:
    """Turn {sheet column: target} into the import's {field: column} form. Columns the sheet lost are left out."""
    present = set(headers)
    mapping: dict = {"notes_extra": [], "custom": {}}
    for header, target in columns.items():
        if header not in present:
            continue
        if target == NOTES:
            mapping["notes_extra"].append(header)
        elif target.startswith(CUSTOM_PREFIX):
            mapping["custom"][target[len(CUSTOM_PREFIX):]] = header
        elif target in LEAD_FIELDS:
            mapping[target] = header
    if "name" not in mapping:
        missing = next((h for h, t in columns.items() if t == "name"), None)
        raise ValueError(
            f'The sheet has no "{missing}" column any more. Fix the column matching in Settings → Lead sheet.'
            if missing else "Choose which sheet column holds the name."
        )
    return mapping


def _team_in_company(db: Session, company_id: int, team_id: int | None) -> int | None:
    if team_id is None:
        return None
    found = db.query(Team.id).filter(Team.id == team_id, Team.company_id == company_id).first()
    return found[0] if found else None


def save_sheet_mapping(db: Session, company_id: int, columns: dict, team_id: int | None) -> CompanySettings:
    row = _settings(db, company_id)
    if not row.lead_sheet_url:
        raise ValueError("Save the sheet link first.")
    keys = _lead_field_keys(db, company_id)
    cleaned: dict[str, str] = {}
    used: set[str] = set()
    for header, target in (columns or {}).items():
        target = str(target or "").strip()
        if not target or target == "skip":
            continue
        if target.startswith(CUSTOM_PREFIX):
            if target[len(CUSTOM_PREFIX):] not in keys:
                raise ValueError(f'Unknown lead field for "{header}".')
        elif target != NOTES and target not in LEAD_FIELDS:
            raise ValueError(f'Unknown target for "{header}".')
        if target != NOTES:
            if target in used:
                raise ValueError("Each CRM field can take only one sheet column. Use Notes for the rest.")
            used.add(target)
        cleaned[str(header)[:200]] = target
    if "name" not in used:
        raise ValueError("Choose which sheet column holds the name.")
    if team_id is not None and _team_in_company(db, company_id, team_id) is None:
        raise ValueError("Team not found.")
    row.lead_sheet_mapping = json.dumps({"columns": cleaned})
    row.lead_sheet_team_id = team_id
    return row


def sheet_columns(db: Session, company_id: int) -> dict:
    """The sheet's columns with two example values each, and the current matching for the matching screen."""
    row = _settings(db, company_id)
    if not row.lead_sheet_url:
        raise ValueError("Save the sheet link first.")
    headers, rows = read_rows(fetch_sheet_csv(row.lead_sheet_url), max_rows=50)
    examples = {}
    for header in headers:
        seen = [str(r.get(header) or "").strip() for r in rows]
        examples[header] = [value[:60] for value in seen if value][:2]
    current = saved_columns(row)
    if current is None:
        current = {header: field for field, header in suggest_mapping(headers).items()}
    return {
        "headers": headers,
        "examples": examples,
        "columns": {h: current.get(h, "skip") for h in headers},
        "saved": saved_columns(row) is not None,
    }


def save_sheet_url(db: Session, company_id: int, url: str | None) -> CompanySettings:
    row = _settings(db, company_id)
    cleaned = (url or "").strip()
    if not cleaned:
        row.lead_sheet_url = None
        row.lead_sheet_last_result = None
        row.lead_sheet_mapping = None
        return row
    new_id, _ = parse_sheet_url(cleaned)
    old_id = parse_sheet_url(row.lead_sheet_url)[0] if row.lead_sheet_url else None
    if new_id != old_id:
        row.lead_sheet_mapping = None
    row.lead_sheet_url = cleaned[:500]
    return row


def _stamp(row: CompanySettings, message: str) -> None:
    row.lead_sheet_last_synced_at = datetime.utcnow()
    row.lead_sheet_last_result = message[:255]


def _claim_sheet_sync(db: Session, company_id: int) -> bool:
    """Only one sync per company at a time, or both would add the same rows. Released on commit."""
    if db.get_bind().dialect.name != "postgresql":
        return True
    return bool(db.execute(
        text("SELECT pg_try_advisory_xact_lock(:scope, :company_id)"),
        {"scope": _SHEET_SYNC_LOCK, "company_id": company_id},
    ).scalar())


def sync_sheet(db: Session, *, user, team_id: int) -> dict:
    row = _settings(db, user.company_id)
    if not row.lead_sheet_url:
        raise ValueError("No Google Sheet is connected.")
    if not _claim_sheet_sync(db, user.company_id):
        return {
            "created": 0,
            "skipped_duplicate": 0,
            "skipped_invalid": 0,
            "last_result": row.lead_sheet_last_result,
        }
    try:
        contents = fetch_sheet_csv(row.lead_sheet_url)
        columns = saved_columns(row)
        mapping = import_mapping(columns, read_rows(contents, max_rows=1)[0]) if columns else None
        preview = preview_import(db, user.company_id, contents, None, mapping=mapping, max_rows=None)
        created = insert_new_leads(
            db,
            user=user,
            team_id=_team_in_company(db, user.company_id, row.lead_sheet_team_id) or team_id,
            preview=preview,
            default_source="Google Sheet",
        )
    except ValueError as exc:
        _stamp(row, str(exc))
        raise
    counts = preview["counts"]
    message = f"{len(created)} new, {counts['duplicate']} already in the CRM"
    if counts["invalid"]:
        message = f"{message}, {counts['invalid']} invalid"
    _stamp(row, message)
    return {
        "created": len(created),
        "skipped_duplicate": counts["duplicate"],
        "skipped_invalid": counts["invalid"],
        "last_result": row.lead_sheet_last_result,
    }


def _actor_for_company(db: Session, company_id: int) -> User | None:
    return (
        db.query(User)
        .filter(
            User.company_id == company_id,
            User.is_active.is_(True),
            User.role.in_([UserRole.ADMIN, UserRole.MD]),
        )
        .order_by(User.id.asc())
        .first()
    )


def sync_due_sheets(db: Session) -> int:
    """Pull every connected sheet. Failures stay on that company and do not stop the rest."""
    from app.routers.ops.imports import _team_for_import

    rows = (
        db.query(CompanySettings)
        .filter(CompanySettings.lead_sheet_url.isnot(None), CompanySettings.lead_sheet_url != "")
        .all()
    )
    created_total = 0
    for row in rows:
        actor = _actor_for_company(db, row.company_id)
        if actor is None:
            _stamp(row, "No admin or director to import the sheet as.")
            continue
        try:
            team_id = _team_for_import(db, actor, None)
            result = sync_sheet(db, user=actor, team_id=team_id)
            created_total += result["created"]
        except ValueError as exc:
            logger.info("Lead sheet sync skipped company_id=%s: %s", row.company_id, exc)
        except Exception:
            logger.exception("Lead sheet sync failed company_id=%s", row.company_id)
            _stamp(row, "Sync failed")
    return created_total
