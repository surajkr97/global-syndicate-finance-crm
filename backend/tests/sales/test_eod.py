"""End-of-day reports: what each rep did on one Indian day, who may read them, and when."""
from datetime import date, datetime, timedelta, timezone

import pytest

from app.models.core.user import User
from app.models.sales.audit import AuditLog
from app.models.sales.call_log import CallLog
from app.models.sales.email_log import EmailLog
from app.models.sales.task import Task
from app.services.sales.eod import is_final
from app.utils.business_day import business_date
from tests.sales.conftest import _user, api, org  # noqa: F401
from tests.sales.test_loan_pipeline import _move, _open_file

SUNDAY = date(2026, 12, 6)
MONDAY = date(2026, 12, 7)


@pytest.fixture(autouse=True)
def _reps_joined_long_ago(org, db):
    for user in db.query(User).filter(User.company_id.in_([org.company.id, org.other_company.company_id])):
        user.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    db.commit()


def _call(db, user, when, *, lead_id=None, direction="outbound", provider="twilio"):
    db.add(CallLog(company_id=user.company_id, direction=direction, provider=provider, lead_id=lead_id,
                   created_by_id=user.id, logged_at=when, outcome="initiated"))
    db.commit()


def _rows(api, who, day=MONDAY):
    res = api.call(who, "GET", "/api/eod", params={"date": day.isoformat()})
    assert res.status_code == 200, res.text
    return {row["user_id"]: row for row in res.json()["reps"]}


def test_a_reps_day_is_counted_from_their_work(api, org, db):
    today = business_date(datetime.utcnow())
    owner = org.owner
    lead1, lead2, lead3 = api.new_lead(), api.new_lead(), api.new_lead()

    _call(db, owner, datetime.utcnow() - timedelta(minutes=10), lead_id=lead1)
    same = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "lead_id": lead1, "outcome": "Interested"})
    assert same.status_code == 201, same.text
    assert api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "lead_id": lead2}).status_code == 201
    _call(db, owner, datetime.utcnow(), lead_id=lead3, direction="inbound")

    for status, direction in (("sent", "outbound"), ("failed", "outbound"), ("sent", "inbound")):
        db.add(EmailLog(company_id=owner.company_id, lead_id=lead2, to_email="a@acme.co", subject="Docs", body="b",
                        status=status, direction=direction, sent_by_id=owner.id if direction == "outbound" else None))
    db.commit()

    starts = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    meeting = api.call("owner", "POST", "/api/meetings", json={
        "subject": "Collect papers", "starts_at": starts, "lead_id": lead3, "meeting_type": "physical"})
    assert meeting.status_code == 201, meeting.text
    done = api.call("owner", "PATCH", f"/api/meetings/{meeting.json()['id']}", json={"status": "completed"})
    assert done.status_code == 200, done.text

    fu = api.call("owner", "POST", "/api/follow-ups", json={"lead_id": lead1, "scheduled_date": today.isoformat()})
    assert fu.status_code == 201, fu.text
    assert api.call("owner", "POST", f"/api/follow-ups/{fu.json()['id']}/complete", json={"outcome": "Spoke"}).status_code == 200
    logged = db.query(AuditLog).filter(AuditLog.entity_type == "follow_up", AuditLog.action == "completed").one()
    assert (logged.admin_id, logged.entity_id) == (owner.id, str(fu.json()["id"]))

    deal = _open_file(api, org, lead1)
    assert _move(api, deal, db, "File Submitted").status_code == 200

    task = api.call("owner", "POST", "/api/tasks", json={"title": "Collect ITR", "due_date": starts})
    assert task.status_code == 201, task.text
    assert api.call("owner", "POST", f"/api/tasks/{task.json()['id']}/complete").status_code == 200

    row = _rows(api, "md", today)[owner.id]
    assert row["status"] == "worked"
    assert row["counts"] == {
        "calls_made": 2,
        "emails_sent": 1,
        "meetings_scheduled": 1,
        "meetings_completed": 1,
        "follow_ups_completed": 1,
        "leads_contacted": 3,
        "documents_received": 1,
        "files_progressed": 1,
        "tasks_completed": 1,
    }

    detail = api.call("md", "GET", f"/api/eod/{owner.id}", params={"date": today.isoformat()}).json()["rep"]
    calls = detail["items"]["calls"]
    assert len(calls) == 4
    assert [c["same_call"] for c in calls if not c["dialled"] and c["lead_id"] == lead1] == [True]
    assert {c["lead_name"] for c in calls} == {"SECRETLEAD1", "SECRETLEAD2", "SECRETLEAD3"}
    moved = detail["items"]["files_moved"][0]
    assert (moved["from"], moved["to"]) == ("Documents Received", "File Submitted")
    assert detail["items"]["tasks"][0]["title"] == "Collect ITR"


def test_the_day_runs_midnight_to_midnight_in_india(api, org, db):
    _call(db, org.owner, datetime(2026, 12, 6, 18, 29))
    _call(db, org.owner, datetime(2026, 12, 6, 18, 30))
    _call(db, org.owner, datetime(2026, 12, 7, 18, 29, 59))
    _call(db, org.owner, datetime(2026, 12, 7, 18, 30))
    assert _rows(api, "md", SUNDAY)[org.owner.id]["counts"]["calls_made"] == 1
    assert _rows(api, "md", MONDAY)[org.owner.id]["counts"]["calls_made"] == 2


def test_status_is_worked_on_leave_sunday_or_no_activity(api, org, db):
    _call(db, org.owner, datetime(2026, 12, 7, 6, 0))
    for rep, days in ((org.rep_same_team, ("2026-12-07", "2026-12-08")), (org.rep_other_team, ("2026-12-07", "2026-12-07"))):
        res = api.call(rep, "POST", "/api/leaves", json={
            "from_date": f"{days[0]}T00:00:00.000Z", "to_date": f"{days[1]}T00:00:00.000Z", "reason": "Family"})
        assert res.status_code in (200, 201), res.text
        if rep is org.rep_same_team:
            ok = api.call("mgr_same_team", "POST", f"/api/leaves/{res.json()['id']}/approve", json={"status": "Approved"})
            assert ok.status_code == 200, ok.text

    res = api.call("md", "GET", "/api/eod", params={"date": MONDAY.isoformat()}).json()
    rows = {row["user_id"]: row for row in res["reps"]}
    assert rows[org.owner.id]["status"] == "worked"
    assert rows[org.rep_same_team.id]["status"] == "on_leave"
    assert rows[org.rep_other_team.id]["status"] == "no_activity"
    assert res["summary"] == {"worked": 1, "on_leave": 1, "no_activity": 1, "sunday": 0}
    assert _rows(api, "md", MONDAY + timedelta(days=1))[org.rep_same_team.id]["status"] == "on_leave"

    sunday = api.call("md", "GET", "/api/eod", params={"date": SUNDAY.isoformat()}).json()
    assert sunday["is_sunday"] is True
    assert {row["status"] for row in sunday["reps"]} == {"sunday"}


def test_only_managers_md_and_admin_read_reports_and_managers_see_their_team(api, org, db):
    admin = _user(db, "boss", "admin", org.company)
    for who in ("owner", "purchase"):
        assert api.call(who, "GET", "/api/eod", params={"date": MONDAY.isoformat()}).status_code == 403
        assert api.call(who, "GET", f"/api/eod/{org.owner.id}").status_code == 403
    assert set(_rows(api, "mgr_same_team")) == {org.owner.id, org.rep_same_team.id}
    assert set(_rows(api, "mgr_other_team")) == {org.rep_other_team.id}
    everyone = {org.owner.id, org.rep_same_team.id, org.rep_other_team.id}
    assert set(_rows(api, "md")) == everyone
    assert set(_rows(api, admin)) == everyone
    assert api.call("mgr_same_team", "GET", f"/api/eod/{org.rep_other_team.id}").status_code == 404
    assert api.call("md", "GET", f"/api/eod/{org.mgr_same_team.id}").status_code == 404
    assert api.call("md", "GET", f"/api/eod/{org.rep_other_team.id}", params={"date": MONDAY.isoformat()}).status_code == 200


def test_todays_report_is_live_until_7pm_india_time():
    before, at_seven = datetime(2026, 12, 23, 13, 29, tzinfo=timezone.utc), datetime(2026, 12, 23, 13, 30, tzinfo=timezone.utc)
    assert is_final(date(2026, 12, 23), before) is False
    assert is_final(date(2026, 12, 23), at_seven) is True
    assert is_final(date(2026, 12, 22), before) is True
    assert is_final(date(2026, 12, 24), at_seven) is False


def test_todays_report_opens_before_7pm_and_a_future_day_does_not(api, org, db):
    today = business_date(datetime.utcnow())
    _call(db, org.owner, datetime.utcnow())
    default = api.call("md", "GET", "/api/eod").json()
    assert (default["date"], default["ready"], default["latest_ready_date"]) == (today.isoformat(), True, today.isoformat())
    assert default["final"] is is_final(today)
    assert {r["user_id"]: r for r in default["reps"]}[org.owner.id]["counts"]["calls_made"] == 1
    detail = api.call("md", "GET", f"/api/eod/{org.owner.id}").json()
    assert detail["rep"]["counts"]["calls_made"] == 1 and len(detail["rep"]["items"]["calls"]) == 1
    assert api.call("md", "GET", "/api/eod", params={"date": MONDAY.isoformat()}).json()["final"] is True

    res = api.call("md", "GET", "/api/eod", params={"date": "2099-01-01"}).json()
    assert (res["ready"], res["final"], res["reps"], res["summary"]) == (False, False, [], None)
    assert api.call("md", "GET", f"/api/eod/{org.owner.id}", params={"date": "2099-01-01"}).json()["rep"] is None


def test_disabled_reps_show_only_on_days_they_worked_and_new_reps_only_after_joining(api, org, db):
    org.rep_other_team.is_active = False
    org.rep_other_team.status = "disabled"
    org.rep_same_team.created_at = datetime(2026, 12, 10, tzinfo=timezone.utc)
    db.commit()
    rows = _rows(api, "md")
    assert org.rep_other_team.id not in rows and org.rep_same_team.id not in rows
    _call(db, org.rep_other_team, datetime(2026, 12, 7, 6, 0))
    assert _rows(api, "md")[org.rep_other_team.id]["is_active"] is False


def test_saving_a_done_task_again_keeps_its_done_time(api, org, db):
    task_id = api.call("owner", "POST", "/api/tasks", json={"title": "Call bank", "due_date": "2026-12-30T10:00:00"}).json()["id"]
    assert api.call("owner", "POST", f"/api/tasks/{task_id}/complete").status_code == 200
    first = datetime(2026, 12, 7, 6, 0)
    db.get(Task, task_id).completed_at = first
    db.commit()

    assert api.call("owner", "POST", f"/api/tasks/{task_id}/complete").status_code == 200
    assert api.call("owner", "PUT", f"/api/tasks/{task_id}", json={"title": "Call the bank", "status": "Completed"}).status_code == 200
    db.expire_all()
    assert db.get(Task, task_id).completed_at == first
    assert _rows(api, "md")[org.owner.id]["counts"]["tasks_completed"] == 1

    assert api.call("owner", "PUT", f"/api/tasks/{task_id}", json={"status": "Pending"}).status_code == 200
    assert api.call("owner", "PUT", f"/api/tasks/{task_id}", json={"status": "Completed"}).status_code == 200
    db.expire_all()
    assert db.get(Task, task_id).completed_at > first


def test_ticking_a_follow_up_on_the_follow_ups_page_saves_it_and_counts_it(api, org, db):
    from app.models.sales.follow_up import FollowUp

    today = business_date(datetime.utcnow())
    lead = api.new_lead()
    fu_id = api.call("owner", "POST", "/api/follow-ups", json={"lead_id": lead, "scheduled_date": today.isoformat()}).json()["id"]

    assert api.call("owner", "PUT", f"/api/follow-ups/{fu_id}", json={"status": "Completed"}).status_code == 200
    db.expire_all()
    first = db.get(FollowUp, fu_id).completed_at
    assert db.get(FollowUp, fu_id).status == "Completed" and first is not None
    assert api.call("owner", "PUT", f"/api/follow-ups/{fu_id}", json={"status": "Completed"}).status_code == 200
    db.expire_all()
    assert db.get(FollowUp, fu_id).completed_at == first
    assert db.query(AuditLog).filter(AuditLog.entity_type == "follow_up").count() == 1
    assert _rows(api, "md", today)[org.owner.id]["counts"]["follow_ups_completed"] == 1

    assert api.call("owner", "PUT", f"/api/follow-ups/{fu_id}", json={"status": "Pending"}).status_code == 200
    db.expire_all()
    assert (db.get(FollowUp, fu_id).status, db.get(FollowUp, fu_id).completed_at) == ("Pending", None)
    assert _rows(api, "md", today)[org.owner.id]["counts"]["follow_ups_completed"] == 0
    assert api.call("owner", "PUT", f"/api/follow-ups/{fu_id}", json={"status": "Cancelled"}).status_code == 400
