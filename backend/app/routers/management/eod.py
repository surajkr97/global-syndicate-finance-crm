"""End-of-day reports for managers (their team's reps), MD and admin (every rep), and the
dashboards' live counts for today."""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core.enums import UserRole
from app.models.core.team_membership import TeamMembership
from app.models.core.user import User
from app.models.sales.email_log import EmailLog
from app.models.sales.lead import Lead
from app.services.sales.eod import READY_AT, build_day, day_bounds, is_final, summarize
from app.services.sales.lead_access import scope_activity_rows
from app.utils.business_day import business_today
from app.utils.dependencies import apply_company_scope, get_active_team_id, get_current_user

router = APIRouter()

VIEWER_ROLES = {"manager", "md", "admin"}
TODAY_ROLES = VIEWER_ROLES | {"sales"}
# The EOD counts the dashboards show, under the dashboard's own names.
TODAY_COUNTS = {
    "calls_made": "calls_made",
    "leads_contacted": "leads_contacted",
    "emails_sent": "emails_sent",
    "files_opened": "documents_received",
    "follow_ups_completed": "follow_ups_completed",
}


def _viewer(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role.value not in VIEWER_ROLES:
        raise HTTPException(status_code=403, detail="EOD reports are for managers, MD and admin")
    return current_user


def _reps(db: Session, viewer: User, active_team_id: Optional[int]) -> list[User]:
    query = apply_company_scope(db.query(User), User, viewer).filter(User.role == UserRole.SALES)
    if viewer.role.value == "manager":
        if active_team_id is None:
            raise HTTPException(status_code=400, detail="Active team required")
        members = apply_company_scope(db.query(TeamMembership.user_id), TeamMembership, viewer).filter(
            TeamMembership.team_id == active_team_id
        )
        query = query.filter(User.id.in_([user_id for (user_id,) in members.all()]))
    return query.order_by(User.full_name, User.id).all()


def _head(day: date) -> dict:
    """Any day up to today opens; today's counts are live until 7 PM."""
    today = business_today()
    return {
        "date": day.isoformat(),
        "ready": day <= today,
        "final": is_final(day),
        "ready_at": READY_AT.strftime("%H:%M"),
        "latest_ready_date": today.isoformat(),
        "is_sunday": day.weekday() == 6,
    }


@router.get("")
def day_reports(
    day: Optional[date] = Query(None, alias="date"),
    db: Session = Depends(get_db),
    viewer: User = Depends(_viewer),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    reps = _reps(db, viewer, active_team_id)
    head = _head(day or business_today())
    if not head["ready"]:
        return head | {"summary": None, "reps": []}
    rows = build_day(db, viewer.company_id, reps, date.fromisoformat(head["date"]))
    return head | {"summary": summarize(rows), "reps": rows}


@router.get("/today")
def today_counts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    """Today so far (IST): a rep's own work, a manager's team, every rep for MD and admin."""
    role = current_user.role.value
    if role not in TODAY_ROLES:
        raise HTTPException(status_code=403, detail="Today's counts are for sales, managers, MD and admin")
    reps = [current_user] if role == "sales" else _reps(db, current_user, active_team_id)
    day = business_today()
    start, end = day_bounds(day)
    totals = dict.fromkeys(TODAY_COUNTS, 0)
    for row in build_day(db, current_user.company_id, reps, day):
        for name, key in TODAY_COUNTS.items():
            totals[name] += row["counts"][key]

    leads = apply_company_scope(db.query(Lead), Lead, current_user).filter(
        Lead.deleted_at.is_(None), Lead.created_at >= start, Lead.created_at < end
    )
    if role == "sales":
        leads = leads.filter(Lead.assigned_to_id == current_user.id)
    elif role == "manager":
        leads = leads.filter(Lead.team_id == active_team_id)
    received = apply_company_scope(db.query(EmailLog), EmailLog, current_user).filter(
        EmailLog.direction == "inbound", EmailLog.created_at >= start, EmailLog.created_at < end
    )
    received = scope_activity_rows(received, EmailLog, EmailLog.sent_by_id, db, current_user, active_team_id)
    return {"date": day.isoformat(), **totals, "new_leads": leads.count(), "emails_received": received.count()}


@router.get("/{user_id}")
def rep_report(
    user_id: int,
    day: Optional[date] = Query(None, alias="date"),
    db: Session = Depends(get_db),
    viewer: User = Depends(_viewer),
    active_team_id: Optional[int] = Depends(get_active_team_id),
):
    rep = next((r for r in _reps(db, viewer, active_team_id) if r.id == user_id), None)
    if rep is None:
        raise HTTPException(status_code=404, detail="Report not found")
    head = _head(day or business_today())
    if not head["ready"]:
        return head | {"rep": None}
    rows = build_day(db, viewer.company_id, [rep], date.fromisoformat(head["date"]), with_items=True)
    return head | {"rep": rows[0] if rows else None}
