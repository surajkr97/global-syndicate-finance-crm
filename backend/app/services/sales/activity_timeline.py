"""Projected activity feed for lead / client / deal (no extra table)."""
import json
from datetime import datetime, time, timezone
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.models.core.user import User
from app.models.sales.audit import AuditLog
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.deal import Deal
from app.models.sales.email_log import EmailLog
from app.models.sales.follow_up import FollowUp
from app.models.sales.lead import Lead
from app.models.sales.meeting import Meeting
from app.models.sales.note import Note
from app.models.sales.pipeline import PipelineStage
from app.models.sales.task import Task
from app.models.sales.whatsapp import WhatsAppMessage
from app.services.sales.email_attachments import attachments_by_email
from app.services.sales.lead_access import can_view_lead
from app.utils.datetime_json import isoformat_utc
from app.utils.dependencies import apply_company_scope

_PARENTS = {"lead": Lead, "client": Client, "deal": Deal}


def _naive(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.min
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def _clip(text: Optional[str], n: int = 500) -> Optional[str]:
    if text is None:
        return None
    value = str(text).strip()
    if not value:
        return None
    return value if len(value) <= n else value[: n - 1] + "…"


def _item(kind: str, source_id: int, title: str, body: Optional[str], occurred_at) -> dict:
    when = occurred_at
    if not isinstance(when, datetime):
        when = datetime.min
    return {
        "id": f"{kind}:{source_id}",
        "kind": kind,
        "title": title,
        "body": body,
        "occurred_at": isoformat_utc(when),
        "source_id": source_id,
    }


_CREATED = {"lead": "Lead created", "client": "Client created", "deal": "Deal opened"}


def _stage_id(raw) -> Optional[int]:
    try:
        value = json.loads(raw) if raw else None
    except (TypeError, ValueError):
        return None
    stage_id = value.get("stage_id") if isinstance(value, dict) else None
    return stage_id if isinstance(stage_id, int) else None


def _audit_title(row: AuditLog, entity_type: str, stage_names: dict) -> str:
    action = row.action or ""
    if action == "created":
        title = _CREATED.get(entity_type, "Created")
        stage = stage_names.get(_stage_id(row.after_value)) if entity_type == "deal" else None
        return f"{title} at {stage}" if stage else title
    if action == "stage_changed":
        before = stage_names.get(_stage_id(row.before_value))
        after = stage_names.get(_stage_id(row.after_value))
        if before and after:
            return f"Stage: {before} → {after}"
        return f"Moved to {after}" if after else "Stage changed"
    if action == "decided":
        return f"{row.before_value}: {row.after_value}" if row.before_value and row.after_value else "Decision recorded"
    if action == "status_changed":
        return f"Status: {row.before_value} → {row.after_value}"
    if action == "reassigned":
        return f"Owner: {row.before_value or 'Unassigned'} → {row.after_value}"
    if action == "claimed":
        return f"Claimed by {row.after_value or row.admin_name}"
    if action == "released":
        return f"Back to the pool from {row.before_value}" if row.before_value else "Back to the pool"
    if action == "converted":
        return "Converted to client"
    if action == "updated":
        if entity_type == "deal":
            return "Deal details updated"
        return str(row.after_value)[:200] if row.after_value else "Updated"
    return action.replace("_", " ").capitalize() or "Update"


def _enum_val(value) -> str:
    return value.value if hasattr(value, "value") else str(value or "")


def require_timeline_parent(db: Session, current_user: User, entity_type: str, entity_id: int):
    model = _PARENTS[entity_type]
    row = apply_company_scope(db.query(model), model, current_user).filter(model.id == entity_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    return row


def _source_lead(db: Session, current_user: User, active_team_id: Optional[int], entity_type: str, parent) -> Optional[Lead]:
    """The lead a file or client came from, when this user may see that lead."""
    if entity_type == "deal":
        lead_id = parent.lead_id
    elif entity_type == "client":
        lead_id = parent.converted_from_lead_id
    else:
        return None
    if lead_id is None:
        return None
    lead = apply_company_scope(db.query(Lead), Lead, current_user).filter(Lead.id == lead_id).first()
    if lead is None or not can_view_lead(lead, current_user, active_team_id, db):
        return None
    return lead


def _filter_parent(query, model, entity_type: str, entity_id: int, lead_id: Optional[int] = None):
    """Rows of the record itself, plus its lead's rows. A lead row tied to another file stays with that file."""
    own = getattr(model, f"{entity_type}_id", None)
    clauses = [own == entity_id] if own is not None else []
    if lead_id is not None:
        from_lead = model.lead_id == lead_id
        if entity_type == "deal" and hasattr(model, "deal_id"):
            from_lead = and_(from_lead, model.deal_id.is_(None))
        clauses.append(from_lead)
    return query.filter(or_(*clauses)) if clauses else None


def _from_lead(row, entity_type: str, entity_id: int) -> bool:
    return getattr(row, f"{entity_type}_id", None) != entity_id


def build_activity_feed(
    db: Session,
    current_user: User,
    entity_type: str,
    entity_id: int,
    skip: int,
    limit: int,
    active_team_id: Optional[int] = None,
) -> dict:
    parent = require_timeline_parent(db, current_user, entity_type, entity_id)
    lead = _source_lead(db, current_user, active_team_id, entity_type, parent)
    lead_id = lead.id if lead is not None else None
    items = []

    def scoped(model):
        return apply_company_scope(db.query(model), model, current_user)

    def rows(model):
        query = _filter_parent(scoped(model), model, entity_type, entity_id, lead_id)
        return query.all() if query is not None else []

    def mark(row):
        items[-1]["from_lead"] = _from_lead(row, entity_type, entity_id)

    emails = rows(EmailLog)
    files = attachments_by_email(db, [row.id for row in emails])
    for row in emails:
        direction = row.direction or "outbound"
        items.append(_item(
            "email",
            row.id,
            row.subject or "(no subject)",
            _clip(row.body),
            row.created_at,
        ))
        items[-1]["title"] = f"{direction.capitalize()} · {items[-1]['title']}"
        items[-1]["attachments"] = files.get(row.id, [])
        items[-1]["cc_emails"] = row.cc_list
        mark(row)

    calls = rows(CallLog)
    for row in calls:
        direction = _enum_val(row.direction) or "call"
        bits = [row.outcome, f"{row.duration_seconds}s" if row.duration_seconds is not None else None]
        items.append(_item(
            "call",
            row.id,
            f"{direction.capitalize()} call",
            _clip(" · ".join(b for b in bits if b) or row.notes),
            row.logged_at or row.created_at,
        ))
        items[-1]["direction"] = direction
        items[-1]["call_status"] = row.call_status
        mark(row)

    meetings = rows(Meeting)
    for row in meetings:
        status = _enum_val(row.status)
        loc = f" · {row.location}" if row.location else ""
        items.append(_item(
            "meeting",
            row.id,
            row.subject,
            _clip(f"{status}{loc}".strip() or row.notes),
            row.starts_at or row.created_at,
        ))
        mark(row)

    if entity_type in ("lead", "client", "deal"):
        tasks = rows(Task)
        for row in tasks:
            items.append(_item(
                "task",
                row.id,
                row.title,
                _clip(_enum_val(row.status)),
                row.due_date or row.created_at,
            ))
            mark(row)

    # Notes and WhatsApp messages are only linked to leads/clients; a file shows its lead's.
    if entity_type in ("lead", "client") or lead_id is not None:
        notes = rows(Note)
        for row in notes:
            items.append(_item("note", row.id, "Note", _clip(row.content), row.created_at))
            mark(row)

        wa = rows(WhatsAppMessage)
        for row in wa:
            items.append(_item(
                "whatsapp",
                row.id,
                f"WhatsApp · {getattr(row, 'direction', None) or 'outbound'} · {row.to_phone}",
                _clip(getattr(row, "body", None) or row.status + (f" — {row.error}" if row.error else "")),
                row.created_at,
            ))
            mark(row)

    follow_up_lead = entity_id if entity_type == "lead" else lead_id
    if follow_up_lead is not None:
        fus = apply_company_scope(db.query(FollowUp), FollowUp, current_user).filter(
            FollowUp.lead_id == follow_up_lead
        ).all()
        for row in fus:
            when = row.created_at
            if row.scheduled_date:
                when = datetime.combine(row.scheduled_date, row.scheduled_time or time.min)
            items.append(_item(
                "follow_up",
                row.id,
                f"Follow-up ({row.status or 'Pending'})",
                _clip(row.outcome or row.notes or row.channel),
                when,
            ))
            items[-1]["from_lead"] = entity_type != "lead"

    audit_parents = [and_(AuditLog.entity_type == entity_type, AuditLog.entity_id == str(entity_id))]
    if lead_id is not None:
        audit_parents.append(and_(AuditLog.entity_type == "lead", AuditLog.entity_id == str(lead_id)))
    audits = apply_company_scope(db.query(AuditLog), AuditLog, current_user).filter(or_(*audit_parents)).all()
    stage_ids = {
        sid for row in audits if entity_type == "deal"
        for sid in (_stage_id(row.before_value), _stage_id(row.after_value)) if sid is not None
    }
    stage_names = dict(
        scoped(PipelineStage).filter(PipelineStage.id.in_(stage_ids)).with_entities(PipelineStage.id, PipelineStage.name).all()
    ) if stage_ids else {}
    for row in audits:
        items.append(_item(
            "audit",
            row.id,
            _audit_title(row, row.entity_type, stage_names),
            _clip(f"by {row.admin_name}" if row.admin_name else None),
            row.timestamp,
        ))
        items[-1]["from_lead"] = row.entity_type != entity_type

    items.sort(
        key=lambda i: (_naive(datetime.fromisoformat(i["occurred_at"].replace("Z", "+00:00"))), i["source_id"]),
        reverse=True,
    )
    total = len(items)
    page = items[skip: skip + limit]
    return {"items": page, "events": page, "total": total, "lead_id": lead_id}
