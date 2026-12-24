"""End-of-day reports: what each sales rep did on one Indian calendar day.

Everything is counted from records the CRM already keeps, so any past day can be read. Today's
report opens at 7 PM IST; work done after 7 PM still counts for that day.
"""
import json
from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.core.enums import LeaveStatus, MeetingStatus, TaskStatus, UserStatus
from app.models.core.team import Team
from app.models.core.team_membership import TeamMembership
from app.models.core.user import User
from app.models.hr.leave_request import LeaveRequest
from app.models.sales.audit import AuditLog
from app.models.sales.call_log import CallLog
from app.models.sales.email_log import EmailLog
from app.models.sales.follow_up import FollowUp
from app.models.sales.lead import Lead
from app.models.sales.meeting import Meeting
from app.models.sales.pipeline import PipelineStage
from app.models.sales.task import Task
from app.utils.business_day import INDIA, business_date, in_india

READY_AT = time(19, 0)
# A call typed into "Log a call" this close to a call dialled from the CRM, to the same lead, is that call.
SAME_CALL_WINDOW = timedelta(minutes=60)
# A call the rep marked like this did not reach the lead.
NOT_REACHED = ("not_answering", "not_reachable")
COUNT_KEYS = (
    "calls_made",
    "emails_sent",
    "meetings_scheduled",
    "meetings_completed",
    "follow_ups_completed",
    "leads_contacted",
    "documents_received",
    "files_progressed",
    "tasks_completed",
)
ITEM_KEYS = (
    "calls",
    "emails",
    "meetings_scheduled",
    "meetings_completed",
    "follow_ups",
    "files_opened",
    "files_moved",
    "tasks",
)


def is_final(day: date, now: datetime | None = None) -> bool:
    """Today's report is live until 7 PM India time; from then on, and for earlier days, it is final."""
    local = (now or datetime.now(timezone.utc)).astimezone(INDIA)
    return day < local.date() or (day == local.date() and local.time() >= READY_AT)


def day_bounds(day: date) -> tuple[datetime, datetime]:
    """Start and end of an Indian day as naive UTC, the way the database keeps times."""
    start = datetime.combine(day, time.min, tzinfo=INDIA).astimezone(timezone.utc).replace(tzinfo=None)
    return start, start + timedelta(days=1)


def _aware(moment: datetime) -> datetime:
    return moment.replace(tzinfo=timezone.utc)


def _value(raw):
    return getattr(raw, "value", raw)


def _at(moment: datetime | None) -> str | None:
    local = in_india(moment)
    return local.isoformat() if local else None


def _naive_utc(moment: datetime | None) -> datetime | None:
    if moment is None or moment.tzinfo is None:
        return moment
    return moment.astimezone(timezone.utc).replace(tzinfo=None)


def _calls(db: Session, company_id: int, rep_ids: list[int], start: datetime, end: datetime, acts) -> None:
    rows = (
        db.query(CallLog)
        .filter(
            CallLog.company_id == company_id,
            CallLog.created_by_id.in_(rep_ids),
            CallLog.logged_at >= start - SAME_CALL_WINDOW,
            CallLog.logged_at < end + SAME_CALL_WINDOW,
        )
        .order_by(CallLog.logged_at, CallLog.id)
        .all()
    )
    dialled = defaultdict(list)
    for row in rows:
        if _value(row.direction) == "outbound" and row.provider and row.lead_id is not None:
            dialled[(row.created_by_id, row.lead_id)].append(row.logged_at)
    for row in rows:
        if not (start <= row.logged_at < end):
            continue
        outbound = _value(row.direction) == "outbound"
        same_call = (
            outbound
            and not row.provider
            and row.lead_id is not None
            and any(abs(row.logged_at - when) <= SAME_CALL_WINDOW for when in dialled[(row.created_by_id, row.lead_id)])
        )
        acts[row.created_by_id]["calls"].append({
            "at": _at(row.logged_at),
            "direction": _value(row.direction),
            "lead_id": row.lead_id,
            "duration_seconds": row.duration_seconds,
            "outcome": row.outcome,
            "call_status": row.call_status,
            "dialled": bool(row.provider),
            "same_call": same_call,
        })


def _emails(db, company_id, rep_ids, start, end, acts) -> None:
    rows = (
        db.query(EmailLog)
        .filter(
            EmailLog.company_id == company_id,
            EmailLog.sent_by_id.in_(rep_ids),
            EmailLog.direction == "outbound",
            EmailLog.status == "sent",
            EmailLog.created_at >= start,
            EmailLog.created_at < end,
        )
        .order_by(EmailLog.created_at, EmailLog.id)
        .all()
    )
    for row in rows:
        acts[row.sent_by_id]["emails"].append({
            "at": _at(row.created_at), "to_email": row.to_email, "subject": row.subject, "lead_id": row.lead_id,
        })


def _meetings(db, company_id, rep_ids, start, end, acts) -> None:
    base = db.query(Meeting).filter(Meeting.company_id == company_id, Meeting.created_by_id.in_(rep_ids))
    for row in base.filter(Meeting.created_at >= start, Meeting.created_at < end).order_by(Meeting.created_at, Meeting.id):
        acts[row.created_by_id]["meetings_scheduled"].append({
            "at": _at(row.created_at), "subject": row.subject, "starts_at": _at(row.starts_at),
            "meeting_type": row.meeting_type, "lead_id": row.lead_id,
        })
    done = base.filter(
        Meeting.status == MeetingStatus.COMPLETED.value,
        Meeting.completed_at >= start,
        Meeting.completed_at < end,
    ).order_by(Meeting.completed_at, Meeting.id)
    for row in done:
        acts[row.created_by_id]["meetings_completed"].append({
            "at": _at(row.completed_at), "subject": row.subject, "meeting_type": row.meeting_type, "lead_id": row.lead_id,
        })


def _audit_rows(db, company_id, rep_ids, start, end, entity_type, actions):
    return (
        db.query(AuditLog)
        .filter(
            AuditLog.company_id == company_id,
            AuditLog.admin_id.in_(rep_ids),
            AuditLog.entity_type == entity_type,
            AuditLog.action.in_(actions),
            AuditLog.timestamp >= _aware(start),
            AuditLog.timestamp < _aware(end),
        )
        .order_by(AuditLog.timestamp, AuditLog.id)
        .all()
    )


def _follow_ups(db, company_id, rep_ids, start, end, acts) -> None:
    """Follow-ups still done, on the day they were done, credited to whoever last ticked them."""
    rows = _audit_rows(db, company_id, rep_ids, start, end, "follow_up", ["completed"])
    by = {int(row.entity_id): row.admin_id for row in rows if (row.entity_id or "").isdigit()}
    if not by:
        return
    done = (
        db.query(FollowUp)
        .filter(FollowUp.company_id == company_id, FollowUp.id.in_(list(by)), FollowUp.status == "Completed")
        .all()
    )
    for fu in sorted(done, key=lambda f: (_naive_utc(f.completed_at) or start, f.id)):
        finished = _naive_utc(fu.completed_at)
        if finished is None or not (start <= finished < end):
            continue
        acts[by[fu.id]]["follow_ups"].append({
            "at": _at(finished), "lead_id": fu.lead_id, "channel": fu.channel, "outcome": fu.outcome,
        })


def _stage_id(raw: str | None):
    try:
        return json.loads(raw or "{}").get("stage_id")
    except (ValueError, AttributeError):
        return None


def _files(db, company_id, rep_ids, start, end, acts) -> None:
    rows = _audit_rows(db, company_id, rep_ids, start, end, "deal", ["created", "stage_changed"])
    stage_ids = {sid for row in rows for sid in (_stage_id(row.before_value), _stage_id(row.after_value)) if sid}
    names = dict(
        db.query(PipelineStage.id, PipelineStage.name)
        .filter(PipelineStage.company_id == company_id, PipelineStage.id.in_(stage_ids))
        .all()
    ) if stage_ids else {}
    for row in rows:
        item = {"at": _at(_naive_utc(row.timestamp)), "deal_id": int(row.entity_id) if (row.entity_id or "").isdigit() else None,
                "title": row.entity_name}
        if row.action == "created":
            acts[row.admin_id]["files_opened"].append(item)
        else:
            acts[row.admin_id]["files_moved"].append(
                item | {"from": names.get(_stage_id(row.before_value)), "to": names.get(_stage_id(row.after_value))}
            )


def _tasks(db, company_id, rep_ids, start, end, acts) -> None:
    rows = (
        db.query(Task)
        .filter(
            Task.company_id == company_id,
            Task.assigned_to_id.in_(rep_ids),
            Task.status == TaskStatus.COMPLETED,
            Task.completed_at >= start,
            Task.completed_at < end,
        )
        .order_by(Task.completed_at, Task.id)
        .all()
    )
    for row in rows:
        acts[row.assigned_to_id]["tasks"].append({"at": _at(row.completed_at), "title": row.title, "lead_id": row.lead_id})


def _on_leave(db, company_id, rep_ids, day: date, start: datetime, end: datetime) -> set[int]:
    rows = (
        db.query(LeaveRequest)
        .filter(
            LeaveRequest.company_id == company_id,
            LeaveRequest.user_id.in_(rep_ids),
            LeaveRequest.status == LeaveStatus.APPROVED,
            LeaveRequest.from_date < _aware(end + timedelta(days=1)),
            LeaveRequest.to_date >= _aware(start - timedelta(days=1)),
        )
        .all()
    )
    return {row.user_id for row in rows if business_date(row.from_date) <= day <= business_date(row.to_date)}


def _counts(items: dict) -> dict:
    counted_calls = [c for c in items["calls"] if c["direction"] == "outbound" and not c["same_call"]]
    contacted = {c["lead_id"] for c in counted_calls if c["call_status"] not in NOT_REACHED}
    contacted |= {e["lead_id"] for e in items["emails"]}
    contacted |= {m["lead_id"] for m in items["meetings_completed"]}
    contacted |= {f["lead_id"] for f in items["follow_ups"]}
    contacted.discard(None)
    return {
        "calls_made": len(counted_calls),
        "emails_sent": len(items["emails"]),
        "meetings_scheduled": len(items["meetings_scheduled"]),
        "meetings_completed": len(items["meetings_completed"]),
        "follow_ups_completed": len(items["follow_ups"]),
        "leads_contacted": len(contacted),
        "documents_received": len(items["files_opened"]),
        "files_progressed": len(items["files_moved"]),
        "tasks_completed": len(items["tasks"]),
    }


def _status(activity: int, on_leave: bool, day: date) -> str:
    if activity:
        return "worked"
    if on_leave:
        return "on_leave"
    if day.weekday() == 6:
        return "sunday"
    return "no_activity"


def _team_names(db, company_id, rep_ids) -> dict[int, list[str]]:
    rows = (
        db.query(TeamMembership.user_id, Team.name)
        .join(Team, Team.id == TeamMembership.team_id)
        .filter(TeamMembership.company_id == company_id, TeamMembership.user_id.in_(rep_ids))
        .order_by(Team.name)
        .all()
    )
    names = defaultdict(list)
    for user_id, name in rows:
        if name not in names[user_id]:
            names[user_id].append(name)
    return names


def _attach_lead_names(db, company_id, items: dict) -> None:
    lead_ids = {i["lead_id"] for rows in items.values() for i in rows if i.get("lead_id")}
    if not lead_ids:
        return
    names = dict(db.query(Lead.id, Lead.name).filter(Lead.company_id == company_id, Lead.id.in_(lead_ids)).all())
    for rows in items.values():
        for item in rows:
            if "lead_id" in item:
                item["lead_name"] = names.get(item["lead_id"])


def build_day(db: Session, company_id: int, reps: list[User], day: date, *, with_items: bool = False) -> list[dict]:
    """One row per rep for `day`. Reps who joined later, or who are disabled and did nothing, are left out."""
    candidates = [r for r in reps if not r.created_at or business_date(r.created_at) <= day]
    rep_ids = [r.id for r in candidates]
    if not rep_ids:
        return []
    start, end = day_bounds(day)
    acts = {rid: {key: [] for key in ITEM_KEYS} for rid in rep_ids}
    for collect in (_calls, _emails, _meetings, _follow_ups, _files, _tasks):
        collect(db, company_id, rep_ids, start, end, acts)
    leave = _on_leave(db, company_id, rep_ids, day, start, end)
    teams = _team_names(db, company_id, rep_ids)

    rows = []
    for rep in candidates:
        items = acts[rep.id]
        activity = sum(len(v) for v in items.values())
        working = rep.is_active and _value(rep.status) == UserStatus.ACTIVE.value
        if not working and not activity:
            continue
        row = {
            "user_id": rep.id,
            "name": rep.full_name or rep.email,
            "teams": teams.get(rep.id, []),
            "is_active": bool(working),
            "on_leave": rep.id in leave,
            "status": _status(activity, rep.id in leave, day),
            "counts": _counts(items),
        }
        if with_items:
            _attach_lead_names(db, company_id, items)
            row["items"] = items
        rows.append(row)
    return rows


def summarize(rows: list[dict]) -> dict:
    summary = {"worked": 0, "on_leave": 0, "no_activity": 0, "sunday": 0}
    for row in rows:
        summary[row["status"]] += 1
    return summary
