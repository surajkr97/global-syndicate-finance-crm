"""End-of-day reports list and count only the caller's own company."""
from datetime import datetime, timezone

from app.models.core.company import Company
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from tests.sales.conftest import _user, api, org  # noqa: F401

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
