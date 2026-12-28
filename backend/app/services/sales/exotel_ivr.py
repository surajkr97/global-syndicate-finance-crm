"""Inbound Exotel IVR: log each call as it moves through Greeting -> menu -> agents -> end.

Exotel calls a Passthru URL at each stage (GET with query params, sometimes POST). The requests
are async and may arrive out of order, so every stage upserts the CallLog row keyed by CallSid
and only moves its outcome forward. Exotel does not sign requests; the per-company token in
the URL is the credential.
"""
from __future__ import annotations

import re
import secrets
from datetime import date, datetime, timedelta
from typing import Mapping, Optional

from fastapi import HTTPException
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session

from app.config import settings as app_settings
from app.models.core.company_settings import CompanySettings
from app.models.core.enums import CallDirection, LeadStatus
from app.models.core.team import Team
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from app.models.sales.lead import Lead
from app.services.sales.activity_parents import naive_utc_now
from app.services.sales.cadence import enroll_lead_in_default_cadence
from app.services.sales.lead_activity import mark_lead_contacted
from app.services.sales.phone_match import find_client_by_phone, find_lead_by_phone
from app.services.sales.territory import assign_lead_by_territory
from app.services.sales.workflow import run_workflows
from app.tenancy import bind_tenant
from app.utils.helpers import normalize_phone, phone_variants

PROVIDER = "exotel"
STAGES = ("start", "menu", "end")
DEPARTMENTS = ("sales", "support")
STATUSES = ("live", "answered", "missed", "abandoned")
# Nobody stays in a two-option menu this long; a call still in it was abandoned.
MENU_TIMEOUT = timedelta(minutes=3)
# Exotel sends the end passthru only after the call finishes, so a ringing or talking call stays live this long.
RINGING_TIMEOUT = timedelta(hours=3)
MIN_TOKEN_LENGTH = 20
LEAD_SOURCE = "Phone call"

IN_MENU = "in_menu"
RINGING = "ringing"
ANSWERED = "answered"
MISSED = "missed"
_RANK = {IN_MENU: 0, RINGING: 1, ANSWERED: 2, MISSED: 2}
_DIGIT_DEPARTMENT = {"1": "sales", "2": "support"}
_LEG_TALK = re.compile(r"Legs\[(\d{1,3})\]\[OnCallDuration\]")


def new_token() -> str:
    return secrets.token_urlsafe(32)


def ivr_urls(token: Optional[str]) -> Optional[dict]:
    if not token:
        return None
    base = (app_settings.PUBLIC_API_URL or "").rstrip("/")
    root = f"{base}/api/telephony/exotel/ivr/{token}"
    return {
        "start": f"{root}/start",
        "menu_sales": f"{root}/menu?dept=sales",
        "menu_support": f"{root}/menu?dept=support",
        "end_sales": f"{root}/end?dept=sales",
        "end_support": f"{root}/end?dept=support",
    }


def serialize_ivr_settings(row: Optional[CompanySettings]) -> dict:
    token = row.exotel_ivr_token if row else None
    return {"configured": bool(token), "urls": ivr_urls(token)}


# ---------------------------------------------------------------- derived status

def _is_ivr_row(call: CallLog) -> bool:
    direction = getattr(call.direction, "value", call.direction)
    return call.provider == PROVIDER and direction == CallDirection.INBOUND.value


def derive_status(call: CallLog, now: Optional[datetime] = None) -> Optional[str]:
    """live / answered / missed / abandoned for inbound Exotel calls; null for every other call."""
    if not _is_ivr_row(call):
        return None
    now = now or naive_utc_now()
    started = call.started_at or call.logged_at
    age = (now - started) if started is not None else timedelta(0)
    if call.outcome == ANSWERED:
        return "answered"
    if call.outcome == MISSED:
        return "missed"
    if call.outcome == IN_MENU:
        return "abandoned" if age > MENU_TIMEOUT else "live"
    if call.outcome == RINGING:
        return "missed" if age > RINGING_TIMEOUT else "live"
    return None


def status_clause(status: str, now: Optional[datetime] = None):
    """SQL twin of derive_status."""
    now = now or naive_utc_now()
    menu_cutoff = now - MENU_TIMEOUT
    ringing_cutoff = now - RINGING_TIMEOUT
    started = func.coalesce(CallLog.started_at, CallLog.logged_at)
    ivr = and_(CallLog.provider == PROVIDER, CallLog.direction == CallDirection.INBOUND.value)
    if status == "answered":
        return and_(ivr, CallLog.outcome == ANSWERED)
    if status == "missed":
        return and_(ivr, or_(CallLog.outcome == MISSED, and_(CallLog.outcome == RINGING, started < ringing_cutoff)))
    if status == "abandoned":
        return and_(ivr, CallLog.outcome == IN_MENU, started < menu_cutoff)
    if status == "live":
        return and_(
            ivr,
            or_(
                and_(CallLog.outcome == IN_MENU, started >= menu_cutoff),
                and_(CallLog.outcome == RINGING, started >= ringing_cutoff),
            ),
        )
    raise HTTPException(status_code=400, detail="Invalid status. Allowed: live, answered, missed, abandoned.")


def date_clauses(date_from: Optional[date], date_to: Optional[date]) -> list:
    """Inclusive day range on started_at, falling back to logged_at (naive UTC days)."""
    started = func.coalesce(CallLog.started_at, CallLog.logged_at)
    clauses = []
    if date_from is not None:
        clauses.append(started >= datetime.combine(date_from, datetime.min.time()))
    if date_to is not None:
        clauses.append(started < datetime.combine(date_to + timedelta(days=1), datetime.min.time()))
    return clauses


# ---------------------------------------------------------------- request handling

def _company_for_token(db: Session, token: str) -> CompanySettings:
    bind_tenant(bypass=True, db=db)
    token = (token or "").strip()
    row = None
    if len(token) >= MIN_TOKEN_LENGTH:
        row = db.query(CompanySettings).filter(CompanySettings.exotel_ivr_token == token).first()
    if row is None or not secrets.compare_digest(row.exotel_ivr_token.encode(), token.encode()):
        raise HTTPException(status_code=404, detail="Not found")
    bind_tenant(company_id=row.company_id, db=db)
    return row


def _clean_digits(value: Optional[str]) -> Optional[str]:
    cleaned = (value or "").replace('"', "").replace("'", "").strip()
    return cleaned or None


def _department(params: Mapping[str, str]) -> Optional[str]:
    dept = (params.get("dept") or "").strip().lower()
    if dept in DEPARTMENTS:
        return dept
    return _DIGIT_DEPARTMENT.get(_clean_digits(params.get("digits")) or "")


def _int_or_none(value: Optional[str]) -> Optional[int]:
    try:
        seconds = int(float(str(value).strip()))
    except (TypeError, ValueError):
        return None
    return seconds if seconds >= 0 else None


def _talk_leg(params: Mapping[str, str]) -> tuple[Optional[int], Optional[str]]:
    """Talk seconds and number of the agent leg that talked longest (Legs[i][OnCallDuration])."""
    best_seconds: Optional[int] = None
    best_number: Optional[str] = None
    for key, value in params.items():
        match = _LEG_TALK.fullmatch(key)
        if match is None:
            continue
        seconds = _int_or_none(value)
        if seconds is None or best_seconds is not None and seconds <= best_seconds:
            continue
        best_seconds = seconds
        best_number = params.get(f"Legs[{match.group(1)}][Number]")
    return best_seconds, best_number


def _phone(value: Optional[str]) -> Optional[str]:
    digits = normalize_phone(value)
    return digits[:20] if digits else None


def create_caller_lead(db: Session, company_id: int, number: str) -> Lead:
    lead = Lead(
        company_id=company_id,
        name=f"Caller {number}",
        phone=number,
        source=LEAD_SOURCE,
        status=LeadStatus.NEW,
        assigned_to_id=None,
        created_by_id=None,
    )
    db.add(lead)
    db.flush()
    assign_lead_by_territory(db, lead)
    if lead.team_id is None:
        team_ids = [t for (t,) in db.query(Team.id).filter(Team.company_id == company_id).limit(2).all()]
        if len(team_ids) == 1:
            lead.team_id = team_ids[0]
    db.flush()
    enroll_lead_in_default_cadence(db, lead)
    run_workflows(db, "lead_created", lead=lead, auto_assign=False)
    return lead


def _find_call(db: Session, company_id: int, call_sid: str) -> Optional[CallLog]:
    return (
        db.query(CallLog)
        .filter(
            CallLog.company_id == company_id,
            CallLog.provider == PROVIDER,
            CallLog.provider_call_id == call_sid,
        )
        .order_by(CallLog.id.asc())
        .first()
    )


def _upsert_call(db: Session, company_id: int, call_sid: str, params: Mapping[str, str]) -> tuple[CallLog, bool]:
    """The call's row, created on first sight, with caller details filled in where still missing."""
    now = naive_utc_now()
    from_phone = _phone(params.get("From") or params.get("CallFrom"))
    to_phone = _phone(params.get("To") or params.get("CallTo"))
    call = _find_call(db, company_id, call_sid)
    created = call is None
    if created:
        call = CallLog(
            company_id=company_id,
            direction=CallDirection.INBOUND.value,
            outcome=IN_MENU,
            logged_at=now,
            started_at=now,
            provider=PROVIDER,
            provider_call_id=call_sid,
        )
        db.add(call)
    if call.from_phone is None:
        call.from_phone = from_phone
    if call.to_phone is None:
        call.to_phone = to_phone

    if call.lead_id is None and call.client_id is None and call.from_phone:
        lead = find_lead_by_phone(db, company_id=company_id, from_phone=call.from_phone)
        client = None if lead else find_client_by_phone(db, company_id=company_id, from_phone=call.from_phone)
        if lead is None and client is None:
            lead = create_caller_lead(db, company_id, call.from_phone)
        call.lead_id = lead.id if lead else None
        call.client_id = client.id if client else None
    db.flush()
    return call, created


def _advance(call: CallLog, outcome: str) -> None:
    """Move the outcome forward only; unrelated outcomes (edited by hand) are left alone."""
    current = call.outcome
    if current is None or current in _RANK and _RANK[outcome] >= _RANK[current]:
        call.outcome = outcome


def _find_agent(db: Session, company_id: int, numbers: list[Optional[str]]) -> Optional[User]:
    wanted: set[str] = set()
    for number in numbers:
        wanted |= phone_variants(number)
    if not wanted:
        return None
    users = (
        db.query(User)
        .filter(User.company_id == company_id, User.is_active.is_(True), User.phone.isnot(None))
        .order_by(User.id.asc())
        .all()
    )
    for user in users:
        if phone_variants(user.phone) & wanted:
            return user
    return None


def handle_stage(db: Session, token: str, stage: str, params: Mapping[str, str]) -> None:
    """Apply one Passthru request. Raises 404 for a bad token or stage; never for bad data."""
    if stage not in STAGES:
        raise HTTPException(status_code=404, detail="Not found")
    row = _company_for_token(db, token)
    company_id = row.company_id
    call_sid = (params.get("CallSid") or "").strip()[:64]
    if not call_sid:
        return

    call, _ = _upsert_call(db, company_id, call_sid, params)
    dept = _department(params)
    if dept and (stage != "start" or call.department is None):
        call.department = dept

    if stage == "menu":
        _advance(call, RINGING)
    elif stage == "end":
        _finish(db, company_id, call, params)
    db.commit()


def _finish(db: Session, company_id: int, call: CallLog, params: Mapping[str, str]) -> None:
    now = naive_utc_now()
    dial_status = (params.get("DialCallStatus") or "").strip().lower()
    if dial_status == "completed":
        _advance(call, ANSWERED)
        talk_seconds, talk_number = _talk_leg(params)
        agent = _find_agent(db, company_id, [talk_number]) if talk_seconds else None
        if agent is None:
            agent = _find_agent(
                db, company_id, [params.get("DialWhomNumber"), params.get("Legs[0][Number]")]
            )
        if agent is not None:
            call.created_by_id = agent.id
        # DialCallDuration runs from the start of the call, so it includes the ringing.
        seconds = talk_seconds
        if seconds is None:
            seconds = _int_or_none(params.get("DialCallDuration"))
        if seconds is not None:
            call.duration_seconds = seconds
        if call.lead_id is not None:
            mark_lead_contacted(db, call.lead_id)
    else:
        _advance(call, MISSED)
    if call.ended_at is None:
        call.ended_at = now
