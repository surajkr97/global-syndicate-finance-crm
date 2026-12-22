"""A Hostinger mailbox pulls emails only onto its own company's leads, and only its owner sees it."""
from app.models.sales.email_log import EmailLog
from app.models.sales.lead import Lead
from tests.sales.conftest import api, org  # noqa: F401
from tests.sales.test_hostinger_mailbox import PASSWORD, _raw, hostinger  # noqa: F401


def test_mailbox_emails_attach_only_to_the_owners_company(api, org, db, hostinger):
    outsider = org.other_company
    ours = api.new_lead(email="shared@acme.co")
    theirs = api.call(outsider, "POST", "/api/leads", json={
        "name": "Their lead", "email": "shared@acme.co", "phone": "9111100000", "team_id": outsider.team_id})
    assert theirs.status_code == 201, theirs.text
    theirs = theirs.json()["id"]

    hostinger.passwords["out@gsfmoney.online"] = PASSWORD
    res = api.call(outsider, "POST", "/api/mailbox/hostinger", json={"email": "out@gsfmoney.online", "password": PASSWORD})
    assert res.status_code == 200, res.text
    hostinger.folders["INBOX"] = [
        _raw(sender="shared@acme.co", to="out@gsfmoney.online", subject="Loan query", body="hi",
             date="Mon, 21 Dec 2026 10:00:00 +0530", message_id="q-1@acme.co"),
    ]
    assert api.call(outsider, "POST", "/api/mailbox/sync").json()["imported"] == 1

    row = db.query(EmailLog).one()
    assert (row.company_id, row.lead_id) == (outsider.company_id, theirs)
    assert db.get(Lead, ours).company_id == org.company.id
    assert api.call("owner", "GET", "/api/emails", params={"lead_id": ours}).json()["items"] == []
    assert api.call("owner", "GET", "/api/mailbox").json()["connected"] is False
    assert api.call(outsider, "GET", "/api/mailbox").json()["email"] == "out@gsfmoney.online"
