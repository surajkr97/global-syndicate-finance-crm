"""End-of-day reports list and count only the caller's own company."""
from datetime import datetime, timezone

from app.models.core.company import Company
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from app.models.sales.deal import Deal
from app.models.sales.email_log import EmailLog
from app.models.sales.lead import Lead
from tests.sales.conftest import _user, api, org  # noqa: F401
from tests.sales.test_loan_pipeline import _open_file

MONDAY = "2026-12-07"


def test_eod_reports_stay_inside_the_callers_company(api, org, db):
    other = db.get(Company, org.other_company.company_id)
    md_other = _user(db, "othermd", "md", other)
    for user in db.query(User):
        user.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for rep in (org.owner, org.other_company):
        db.add(CallLog(company_id=rep.company_id, direction="outbound", provider="twilio", created_by_id=rep.id,
                       logged_at=datetime(2026, 12, 7, 6, 0), outcome="initiated"))
    db.commit()

    theirs = api.call(md_other, "GET", "/api/eod", params={"date": MONDAY}).json()["reps"]
    assert [(r["user_id"], r["counts"]["calls_made"]) for r in theirs] == [(org.other_company.id, 1)]
    assert api.call(md_other, "GET", f"/api/eod/{org.owner.id}", params={"date": MONDAY}).status_code == 404

    ours = {r["user_id"]: r for r in api.call("md", "GET", "/api/eod", params={"date": MONDAY}).json()["reps"]}
    assert org.other_company.id not in ours
    assert ours[org.owner.id]["counts"]["calls_made"] == 1
    assert api.call("md", "GET", f"/api/eod/{org.other_company.id}", params={"date": MONDAY}).status_code == 404
    own = api.call("md", "GET", f"/api/eod/{org.owner.id}", params={"date": MONDAY})
    assert own.status_code == 200 and own.json()["rep"]["counts"]["calls_made"] == 1


def test_todays_dashboard_counts_stay_inside_the_callers_company(api, org, db):
    other = db.get(Company, org.other_company.company_id)
    md_other = _user(db, "othermd2", "md", other)
    now = datetime.utcnow()
    for rep in (org.owner, org.other_company):
        db.add(CallLog(company_id=rep.company_id, direction="outbound", provider="twilio", created_by_id=rep.id,
                       logged_at=now, outcome="initiated"))
        db.add(EmailLog(company_id=rep.company_id, to_email="x@y.co", subject="s", body="b", status="sent",
                        direction="inbound", created_at=now))
    db.commit()

    theirs = api.call(md_other, "GET", "/api/eod/today").json()
    ours = api.call("md", "GET", "/api/eod/today").json()
    assert (theirs["calls_made"], theirs["emails_received"]) == (1, 1)
    assert (ours["calls_made"], ours["emails_received"]) == (1, 1)
    assert api.call("other_company", "GET", "/api/eod/today").json()["calls_made"] == 1


def test_a_file_never_pulls_in_another_companys_lead(api, org, db):
    foreign_lead = Lead(company_id=org.other_company.company_id, name="FOREIGNLEAD", assigned_to_id=org.other_company.id)
    db.add(foreign_lead)
    db.commit()
    db.add(CallLog(company_id=org.other_company.company_id, direction="outbound", lead_id=foreign_lead.id,
                   created_by_id=org.other_company.id, logged_at=datetime.utcnow(), notes="FOREIGNCALL"))
    lead_id = api.new_lead()
    real = db.get(Deal, _open_file(api, org, lead_id)["id"])
    deal = db.get(Deal, _open_file(api, org, api.new_lead(), title="Forged")["id"])
    deal.lead_id = foreign_lead.id
    db.commit()

    forged = api.call("md", "GET", f"/api/timeline/deal/{deal.id}").json()
    assert forged["lead_id"] is None and "FOREIGN" not in str(forged)
    assert api.call("md", "GET", f"/api/timeline/deal/{real.id}").json()["lead_id"] == lead_id
