"""End-of-day reports for managers (their team's reps), MD and admin (every rep)."""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.core.enums import UserRole
from app.models.core.team_membership import TeamMembership
from app.models.core.user import User
from app.services.sales.eod import READY_AT, build_day, latest_ready_day, summarize
from app.utils.dependencies import apply_company_scope, get_active_team_id, get_current_user

router = APIRouter()

VIEWER_ROLES = {"manager", "md", "admin"}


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
    latest = latest_ready_day()
    return {
        "date": day.isoformat(),
        "ready": day <= latest,
        "ready_at": READY_AT.strftime("%H:%M"),
        "latest_ready_date": latest.isoformat(),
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
    head = _head(day or latest_ready_day())
    if not head["ready"]:
        return head | {"summary": None, "reps": []}
    rows = build_day(db, viewer.company_id, reps, date.fromisoformat(head["date"]))
    return head | {"summary": summarize(rows), "reps": rows}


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
    head = _head(day or latest_ready_day())
    if not head["ready"]:
        return head | {"rep": None}
    rows = build_day(db, viewer.company_id, [rep], date.fromisoformat(head["date"]), with_items=True)
    return head | {"rep": rows[0] if rows else None}
