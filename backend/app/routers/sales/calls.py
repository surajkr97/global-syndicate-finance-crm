import logging
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core.enums import CallDirection
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.lead import Lead
from app.models.sales.note import Note
from app.models.core.company_settings import CompanySettings
from app.services.sales import call_recordings, exotel_ivr, twilio_voice
from app.services.sales.activity_parents import (
    naive_utc_now,
    parse_iso_datetime,
    require_parent_in_company,
)
from app.utils.audit import log_activity
from app.utils.datetime_json import isoformat_utc
from app.services.sales.lead_access import ensure_can_work_lead_id, lead_id_for_activity, scope_activity_list, scope_activity_rows
from app.services.sales.lead_activity import mark_lead_contacted, mark_lead_responded
from app.utils.dependencies import apply_company_scope, ensure_company_access, get_active_team_id, get_current_user

router = APIRouter()

_VALID_DIRECTIONS = {d.value for d in CallDirection}
CALL_STATUSES = ("contacted", "not_answering", "not_reachable")


class CallCreate(BaseModel):
    direction: str
    duration_seconds: Optional[int] = None
    outcome: Optional[str] = None
    call_status: Optional[str] = None
    notes: Optional[str] = None
    logged_at: Optional[str] = None
    lead_id: Optional[int] = None
    client_id: Optional[int] = None
    deal_id: Optional[int] = None


class CallUpdate(BaseModel):
    direction: Optional[str] = None
    duration_seconds: Optional[int] = None
    outcome: Optional[str] = None
    call_status: Optional[str] = None
    notes: Optional[str] = None
    logged_at: Optional[str] = None
    lead_id: Optional[int] = None
    client_id: Optional[int] = None
    deal_id: Optional[int] = None


def _normalize_direction(raw: Optional[str], *, required: bool) -> Optional[str]:
    if raw is None or not str(raw).strip():
        if required:
            raise HTTPException(status_code=400, detail="direction is required")
        return None
    value = str(raw).strip().lower()
    if value not in _VALID_DIRECTIONS:
        raise HTTPException(
            status_code=400,
            detail="Invalid direction. Allowed: inbound, outbound.",
        )
    return value


def _normalize_call_status(raw: Optional[str]) -> Optional[str]:
    value = (raw or "").strip().lower() or None
    if value is not None and value not in CALL_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Invalid call status. Allowed: contacted, not_answering, not_reachable.",
        )
    return value


def _validate_duration(value: Optional[int]) -> Optional[int]:
    if value is None:
        return None
    if value < 0:
        raise HTTPException(status_code=400, detail="duration_seconds must be >= 0")
    return value


def _serialize(call: CallLog) -> dict:
    direction = call.direction
    if hasattr(direction, "value"):
        direction = direction.value
    return {
        "id": call.id,
        "company_id": call.company_id,
        "direction": direction,
        "duration_seconds": call.duration_seconds,
        "outcome": call.outcome,
        "call_status": call.call_status,
        "notes": call.notes,
        "logged_at": isoformat_utc(call.logged_at),
        "lead_id": call.lead_id,
        "client_id": call.client_id,
        "deal_id": call.deal_id,
        "created_by_id": call.created_by_id,
        "provider": call.provider,
        "provider_call_id": call.provider_call_id,
        "from_phone": call.from_phone,
        "to_phone": call.to_phone,
        "department": call.department,
        "has_recording": bool(call.recording_sid) and not call_recordings.is_gone(call),
        "recording_duration_seconds": call.recording_duration_seconds,
        "status": exotel_ivr.derive_status(call),
        "started_at": isoformat_utc(call.started_at) if call.started_at else None,
        "ended_at": isoformat_utc(call.ended_at) if call.ended_at else None,
        "created_at": isoformat_utc(call.created_at),
    }


def _get_or_404(db: Session, current_user, active_team_id: Optional[int], call_id: int) -> CallLog:
    query = apply_company_scope(db.query(CallLog), CallLog, current_user)
    query = scope_activity_rows(query, CallLog, CallLog.created_by_id, db, current_user, active_team_id)
    call = query.filter(CallLog.id == call_id).first()
    if call is None:
        raise HTTPException(status_code=404, detail="Call not found")
    ensure_company_access(call, current_user)
    return call


@router.post("", status_code=status.HTTP_201_CREATED)
def create_call(
    payload: CallCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    require_parent_in_company(
        db, current_user,
        lead_id=payload.lead_id, client_id=payload.client_id, deal_id=payload.deal_id,
    )
    lead_id = lead_id_for_activity(db, current_user, active_team_id, payload.lead_id, payload.deal_id)
    direction = _normalize_direction(payload.direction, required=True)
    duration = _validate_duration(payload.duration_seconds)
    logged_at = parse_iso_datetime(payload.logged_at, "logged_at") or naive_utc_now()
    call = CallLog(
        company_id=current_user.company_id,
        direction=direction,
        duration_seconds=duration,
        outcome=payload.outcome,
        call_status=_normalize_call_status(payload.call_status),
        notes=payload.notes,
        logged_at=logged_at,
        lead_id=lead_id,
        client_id=payload.client_id,
        deal_id=payload.deal_id,
        created_by_id=current_user.id,
    )
    db.add(call)
    db.flush()
    if direction == CallDirection.INBOUND.value:
        mark_lead_responded(db, lead_id)
    else:
        mark_lead_contacted(db, lead_id)
    log_activity(
        db, user=current_user, action="created", entity_type="call",
        entity_id=call.id, entity_name=direction,
    )
    db.commit()
    db.refresh(call)
    return _serialize(call)


NOTE_PREVIEW_CHARS = 140


def _enum_text(value):
    return getattr(value, "value", value)


def _serialize_rows(db: Session, rows: list[CallLog]) -> list[dict]:
    """Calls plus lead, client and agent names, loaded with one query per table for the page."""
    lead_ids = {c.lead_id for c in rows if c.lead_id}
    client_ids = {c.client_id for c in rows if c.client_id}
    user_ids = {c.created_by_id for c in rows if c.created_by_id}
    leads = {l.id: l for l in db.query(Lead).filter(Lead.id.in_(lead_ids)).all()} if lead_ids else {}
    clients = {c.id: c for c in db.query(Client).filter(Client.id.in_(client_ids)).all()} if client_ids else {}
    users = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()} if user_ids else {}
    notes: dict[int, str] = {}
    if lead_ids:
        latest = (
            db.query(func.max(Note.id))
            .filter(Note.lead_id.in_(lead_ids))
            .group_by(Note.lead_id)
            .subquery()
        )
        for note in db.query(Note).filter(Note.id.in_(db.query(latest))).all():
            notes[note.lead_id] = (note.content or "")[:NOTE_PREVIEW_CHARS]
    items = []
    for call in rows:
        item = _serialize(call)
        lead = leads.get(call.lead_id)
        client = clients.get(call.client_id)
        agent = users.get(call.created_by_id)
        item["lead_name"] = lead.name if lead else None
        item["client_name"] = client.name if client else None
        item["agent_name"] = (agent.full_name or agent.email) if agent else None
        item["lead_status"] = _enum_text(lead.status) if lead else None
        item["lead_source"] = lead.source if lead else None
        item["lead_note"] = notes.get(call.lead_id) if lead else None
        items.append(item)
    return items


@router.get("")
def list_calls(
    lead_id: Optional[int] = Query(None),
    client_id: Optional[int] = Query(None),
    deal_id: Optional[int] = Query(None),
    direction: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    status: Optional[str] = Query(None, description="live | answered | missed | abandoned (inbound IVR calls)"),
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    status_value = (status or "").strip().lower() or None
    if status_value is not None and status_value not in exotel_ivr.STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status. Allowed: live, answered, missed, abandoned.")
    department_value = (department or "").strip().lower() or None
    if department_value is not None and department_value not in exotel_ivr.DEPARTMENTS:
        raise HTTPException(status_code=400, detail="Invalid department. Allowed: sales, support.")

    query = apply_company_scope(db.query(CallLog), CallLog, current_user)
    if status_value == "live":
        # Agents need to see who is calling while phones ring, whoever the lead belongs to.
        if current_user.company_id is None:
            raise HTTPException(status_code=403, detail="User must belong to a company")
        if lead_id is not None:
            query = query.filter(CallLog.lead_id == lead_id)
    else:
        query = scope_activity_list(query, CallLog, CallLog.created_by_id, lead_id, db, current_user, active_team_id)
    if client_id is not None:
        query = query.filter(CallLog.client_id == client_id)
    if deal_id is not None:
        query = query.filter(CallLog.deal_id == deal_id)
    if direction:
        query = query.filter(CallLog.direction == _normalize_direction(direction, required=True))
    if department_value:
        query = query.filter(CallLog.department == department_value)
    if status_value:
        query = query.filter(exotel_ivr.status_clause(status_value))
    for clause in exotel_ivr.date_clauses(date_from, date_to):
        query = query.filter(clause)
    total = query.count()
    rows = query.order_by(CallLog.logged_at.desc(), CallLog.id.desc()).offset(skip).limit(limit).all()
    return {"items": _serialize_rows(db, rows), "total": total}


@router.get("/{call_id:int}")
def get_call(
    call_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    return _serialize(_get_or_404(db, current_user, active_team_id, call_id))


@router.get("/{call_id:int}/recording")
def get_call_recording(
    call_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    """The call's audio, for anyone who can see the call: our saved copy, else fetched from Twilio and saved."""
    call = _get_or_404(db, current_user, active_team_id, call_id)
    headers = {"Content-Disposition": f'inline; filename="call-{call.id}.mp3"'}
    saved = call_recordings.stored_file(call)
    if saved:
        return FileResponse(saved, media_type="audio/mpeg", headers=headers)
    if not call.recording_sid or call.provider != "twilio":
        raise HTTPException(status_code=404, detail="This call has no recording")
    if call_recordings.is_gone(call):
        raise HTTPException(status_code=404, detail="Twilio no longer has this recording")
    row = db.query(CompanySettings).filter(CompanySettings.company_id == call.company_id).first()
    if not twilio_voice.twilio_configured(row):
        raise HTTPException(status_code=409, detail="Connect Twilio again to play this recording")
    try:
        audio = twilio_voice.fetch_recording(row, call.recording_sid)
    except twilio_voice.RecordingUnavailable:
        raise HTTPException(status_code=404, detail="Twilio no longer has this recording")
    except Exception:
        logging.getLogger("app").exception("twilio recording fetch failed call_id=%s", call.id)
        raise HTTPException(status_code=502, detail="Could not load the recording from Twilio. Try again.")
    try:
        if call_recordings.save(call, audio):
            db.commit()
    except Exception:
        db.rollback()
        logging.getLogger("app").exception("could not save the recording of call_id=%s", call.id)
    return Response(content=audio, media_type="audio/mpeg", headers=headers)


@router.patch("/{call_id:int}")
def update_call(
    call_id: int,
    payload: CallUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    call = _get_or_404(db, current_user, active_team_id, call_id)
    data = payload.model_dump(exclude_unset=True)
    parent_keys = {"lead_id", "client_id", "deal_id"}
    if parent_keys & data.keys():
        require_parent_in_company(
            db, current_user,
            lead_id=data.get("lead_id", call.lead_id),
            client_id=data.get("client_id", call.client_id),
            deal_id=data.get("deal_id", call.deal_id),
        )
        if data.get("lead_id") != call.lead_id:
            ensure_can_work_lead_id(db, current_user, active_team_id, data.get("lead_id"))
    if "direction" in data:
        call.direction = _normalize_direction(data["direction"], required=True)
        data.pop("direction")
    if "duration_seconds" in data:
        call.duration_seconds = _validate_duration(data["duration_seconds"])
        data.pop("duration_seconds")
    if "call_status" in data:
        call.call_status = _normalize_call_status(data.pop("call_status"))
    if "logged_at" in data:
        parsed = parse_iso_datetime(data["logged_at"], "logged_at")
        if parsed is None:
            raise HTTPException(status_code=400, detail="logged_at is required")
        call.logged_at = parsed
        data.pop("logged_at")
    for field, value in data.items():
        setattr(call, field, value)
    log_activity(
        db, user=current_user, action="updated", entity_type="call",
        entity_id=call.id, entity_name=getattr(call.direction, "value", call.direction),
    )
    db.commit()
    db.refresh(call)
    return _serialize(call)


@router.delete("/{call_id:int}", status_code=status.HTTP_204_NO_CONTENT)
def delete_call(
    call_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    call = _get_or_404(db, current_user, active_team_id, call_id)
    log_activity(
        db, user=current_user, action="deleted", entity_type="call",
        entity_id=call.id, entity_name=getattr(call.direction, "value", call.direction),
    )
    db.delete(call)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
