import csv
import io
import json
import re
import zipfile
from datetime import date, datetime
from typing import Optional

from openpyxl import load_workbook

from sqlalchemy.orm import Session

from app.models.sales.lead import Lead
from app.services.sales.custom_fields import list_defs, store_imported_values
from app.services.sales.import_batch import record_batch
from app.services.sales.lead_fields import clean_lead_fields
from app.utils.audit import log_activity
from app.utils.helpers import normalize_email, normalize_phone, phone_variants

LEAD_FIELDS = (
    "name",
    "email",
    "phone",
    "company",
    "source",
    "service_type",
    "website",
    "industry",
    "linkedin_url",
    "notes",
)

_ALIASES = {
    "name": {"name", "full name", "full_name", "lead name", "contact"},
    "email": {"email", "e-mail", "email address", "e_mail"},
    "phone": {"phone", "mobile", "telephone", "cell", "phone number", "phone_number"},
    "company": {"company", "company name", "company_name", "organisation", "organization", "account"},
    "source": {"source", "platform", "campaign name", "campaign_name", "ad name", "ad_name"},
    "service_type": {"service_type", "service type", "service", "lead status", "lead_status"},
    "website": {"website", "url", "web"},
    "industry": {"industry", "sector", "vertical"},
    "linkedin_url": {"linkedin", "linkedin url", "linkedin profile", "linkedin_url"},
    "notes": {"notes", "note", "lead work", "lead_work", "comments", "description"},
}


def _norm_header(value: str) -> str:
    return " ".join(str(value).strip().lower().replace("_", " ").split())


def suggest_mapping(headers: list[str]) -> dict[str, str]:
    mapping = {}
    used = set()
    for field in LEAD_FIELDS:
        aliases = _ALIASES[field]
        for header in headers:
            if header in used:
                continue
            if _norm_header(header) in aliases:
                mapping[field] = header
                used.add(header)
                break
    return mapping


def parse_mapping(raw: Optional[str]) -> Optional[dict]:
    if raw is None or str(raw).strip() == "":
        return None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("mapping must be JSON") from exc
    if not isinstance(data, dict):
        raise ValueError("mapping must be a JSON object")
    out = {}
    for field in LEAD_FIELDS:
        col = data.get(field)
        if col is None or str(col).strip() == "" or str(col) == "__none__":
            continue
        out[field] = str(col)
    extra = data.get("notes_extra")
    if isinstance(extra, list):
        out["notes_extra"] = [str(col) for col in extra if str(col).strip()]
    return out


MAX_ROWS = 500


def _excel_cell(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))  # a phone typed as a number comes back as 9876543210.0
    if isinstance(value, datetime):
        return value.date().isoformat() if value.time() == datetime.min.time() else value.isoformat(sep=" ")
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def excel_to_csv(contents: bytes) -> bytes:
    """The first sheet of an .xlsx file as CSV, header row plus at most MAX_ROWS rows, for the CSV import."""
    try:
        book = load_workbook(io.BytesIO(contents), read_only=True, data_only=True)
    except (zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
        raise ValueError("Could not read that Excel file. Save it as .xlsx and try again.") from exc
    try:
        sheet = book.worksheets[0]
        out = io.StringIO()
        writer = csv.writer(out)
        for index, row in enumerate(sheet.iter_rows(values_only=True)):
            if index > MAX_ROWS:
                break
            writer.writerow([_excel_cell(value) for value in row])
    finally:
        book.close()
    return out.getvalue().encode("utf-8")


def _read_csv(contents: bytes, max_rows: Optional[int] = MAX_ROWS) -> tuple[list[str], list[dict]]:
    text = contents.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    headers = [str(h) for h in (reader.fieldnames or [])]
    rows = []
    for row in reader:
        rows.append({k: (v if v is not None else "") for k, v in row.items() if k is not None})
        if max_rows is not None and len(rows) >= max_rows:
            break
    return headers, rows


def read_rows(contents: bytes, max_rows: Optional[int] = None) -> tuple[list[str], list[dict]]:
    return _read_csv(contents, max_rows)


def _cell(row: dict, header: Optional[str]) -> str:
    if not header:
        return ""
    return str(row.get(header, "") or "").strip()


_FB_PHONE_PREFIX = re.compile(r"^p:\s*", re.IGNORECASE)  # Facebook lead-ad exports write "p:+91..."
_PLATFORMS = {"fb": "Facebook", "facebook": "Facebook", "ig": "Instagram", "instagram": "Instagram"}


def _values(row: dict, mapping: dict) -> dict:
    values = {field: _cell(row, mapping.get(field)) for field in LEAD_FIELDS}
    values["source"] = _PLATFORMS.get(values["source"].lower(), values["source"])
    values["phone"] = _FB_PHONE_PREFIX.sub("", values["phone"])
    custom = {key: _cell(row, header) for key, header in (mapping.get("custom") or {}).items()}
    values["custom"] = {key: val for key, val in custom.items() if val}
    extras = []
    for col in mapping.get("notes_extra") or []:
        val = _cell(row, col)
        if val:
            extras.append(f"{col.strip()}: {val}")
    if extras:
        joined = "\n".join(extras)
        base = values.get("notes") or ""
        values["notes"] = f"{base}\n{joined}".strip() if base else joined
    return values


def _load_existing(db: Session, company_id: int) -> tuple[dict, dict]:
    leads = db.query(Lead).filter(Lead.company_id == company_id, Lead.deleted_at.is_(None)).all()
    by_email = {}
    by_phone = {}
    for lead in leads:
        email = normalize_email(lead.email)
        if email:
            by_email[email] = lead
        for phone in phone_variants(lead.phone):
            by_phone[phone] = lead
    return by_email, by_phone


def classify_rows(db: Session, company_id: int, headers: list[str], raw_rows: list[dict], mapping: dict) -> list[dict]:
    by_email, by_phone = _load_existing(db, company_id)
    seen_emails = set()
    seen_phones = set()
    classified = []
    for index, raw in enumerate(raw_rows, start=1):
        values = _values(raw, mapping)
        name = values["name"]
        email = normalize_email(values["email"] or None)
        phone = normalize_phone(values["phone"] or None)
        if not name:
            classified.append({
                "index": index,
                "status": "invalid",
                "values": values,
                "matched_lead_id": None,
                "reason": "missing name",
            })
            continue
        try:
            clean_lead_fields(values)
        except ValueError as exc:
            classified.append({
                "index": index,
                "status": "invalid",
                "values": values,
                "matched_lead_id": None,
                "reason": str(exc),
            })
            continue
        matched = None
        reason = None
        if email and email in by_email:
            matched = by_email[email]
            reason = "email matches existing lead"
        elif phone and phone in by_phone:
            matched = by_phone[phone]
            reason = "phone matches existing lead"
        elif email and email in seen_emails:
            reason = "duplicate email in this file"
        elif phone and phone in seen_phones:
            reason = "duplicate phone in this file"
        if matched or reason:
            classified.append({
                "index": index,
                "status": "duplicate",
                "values": values,
                "matched_lead_id": matched.id if matched else None,
                "reason": reason,
            })
            continue
        if email:
            seen_emails.add(email)
        seen_phones.update(phone_variants(phone))
        classified.append({
            "index": index,
            "status": "new",
            "values": values,
            "matched_lead_id": None,
            "reason": None,
        })
    return classified


def preview_import(
    db: Session,
    company_id: int,
    contents: bytes,
    mapping_raw: Optional[str],
    *,
    mapping: Optional[dict] = None,
    max_rows: Optional[int] = MAX_ROWS,
) -> dict:
    headers, raw_rows = _read_csv(contents, max_rows)
    suggested = suggest_mapping(headers)
    mapping = mapping or parse_mapping(mapping_raw) or suggested
    if "name" not in mapping:
        raise ValueError("CSV mapping must include a name column")
    rows = classify_rows(db, company_id, headers, raw_rows, mapping)
    counts = {"new": 0, "duplicate": 0, "invalid": 0, "total": len(rows)}
    for row in rows:
        counts[row["status"]] += 1
    return {
        "headers": headers,
        "suggested_mapping": suggested,
        "mapping": mapping,
        "rows": rows,
        "counts": counts,
    }


def new_leads_from_preview(preview: dict) -> list[dict]:
    return [row["values"] for row in preview["rows"] if row["status"] == "new"]


def insert_new_leads(
    db: Session,
    *,
    user,
    team_id: int,
    preview: dict,
    default_source: str,
    owner_id: int | None = None,
) -> list[Lead]:
    """Insert rows classified as new. Existing email or phone matches stay untouched."""
    created: list[Lead] = []
    for values in new_leads_from_preview(preview):
        created.append(
            Lead(
                company_id=user.company_id,
                name=values["name"],
                email=normalize_email(values["email"] or None),
                phone=normalize_phone(values["phone"] or None),
                company=values["company"] or None,
                source=values["source"] or default_source,
                service_type=values["service_type"] or None,
                website=values.get("website") or None,
                industry=values.get("industry") or None,
                linkedin_url=values.get("linkedin_url") or None,
                notes=values.get("notes") or None,
                status="New",
                assigned_to_id=owner_id,
                created_by_id=user.id,
                team_id=team_id,
            )
        )
    if not created:
        return []
    db.add_all(created)
    db.flush()
    rows = new_leads_from_preview(preview)
    if any(values.get("custom") for values in rows):
        defs = {f.field_key: f for f in list_defs(db, user.company_id, "lead", active_only=True)}
        for lead, values in zip(created, rows):
            store_imported_values(db, user.company_id, defs, lead.id, values.get("custom") or {})
    record_batch(
        db,
        company_id=user.company_id,
        entity_type="lead",
        entity_ids=[lead.id for lead in created],
        created_by_id=user.id,
    )
    for lead in created:
        log_activity(
            db,
            user=user,
            action="created",
            entity_type="lead",
            entity_id=lead.id,
            entity_name=lead.name,
        )
    return created
