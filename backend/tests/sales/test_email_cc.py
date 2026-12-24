"""CC on emails sent from the CRM, and CC kept on emails synced from a rep's mailbox."""
import email
import email.policy
from datetime import datetime, timezone
from email.message import EmailMessage
from unittest.mock import MagicMock, patch

import pytest

from app.models.core.user import User
from app.models.sales.email_log import EmailLog
from app.routers.ops import documents as documents_router
from app.utils import email_service
from tests.sales.conftest import api, org  # noqa: F401
from tests.sales.test_hostinger_mailbox import PASSWORD, _connect, hostinger  # noqa: F401

COMPANY_SENDER = "app.services.sales.crm_email.send_email"
COMPANY_SENDER_FILES = "app.services.sales.crm_email.send_email_with_attachments"


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(documents_router, "UPLOAD_DIR", str(tmp_path))
    return tmp_path


def _row(db, email_id):
    db.expire_all()
    return db.get(EmailLog, email_id)


def test_cc_goes_out_from_the_company_address_once_per_person_and_not_to_the_lead_again(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = api.call("owner", "POST", "/api/emails", json={
            "lead_id": lead, "subject": "Sanction", "body": "Letter attached soon",
            "cc": ["manager@gsf.in", "Manager@gsf.in", "LEAD1@acme.co", "ca@firm.in"],
        })
    assert res.status_code == 201, res.text
    assert sender.call_args.args[0] == "lead1@acme.co"
    assert sender.call_args.kwargs["cc"] == ("manager@gsf.in", "ca@firm.in")
    body = res.json()
    assert body["cc_emails"] == ["manager@gsf.in", "ca@firm.in"]
    assert _row(db, body["id"]).cc_emails == "manager@gsf.in, ca@firm.in"

    listed = api.call("owner", "GET", "/api/emails", params={"lead_id": lead}).json()["items"]
    assert listed[0]["cc_emails"] == ["manager@gsf.in", "ca@firm.in"]
    feed = api.call("owner", "GET", f"/api/timeline/lead/{lead}").json()["items"]
    assert next(i for i in feed if i["kind"] == "email")["cc_emails"] == ["manager@gsf.in", "ca@firm.in"]


def test_an_email_without_cc_sends_as_before(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "Hi", "body": "b"})
    assert res.status_code == 201, res.text
    assert "cc" not in sender.call_args.kwargs
    assert res.json()["cc_emails"] == []
    assert _row(db, res.json()["id"]).cc_emails is None


def test_cc_with_files_is_split_on_commas_and_semicolons(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER_FILES, return_value=True) as sender:
        res = api.call("owner", "POST", "/api/emails/with-attachments",
                       data={"subject": "Papers", "body": "See attached", "lead_id": str(lead),
                             "cc": "manager@gsf.in; ca@firm.in, "},
                       files=[("files", ("itr.pdf", b"%PDF itr", "application/pdf"))])
    assert res.status_code == 201, res.text
    assert sender.call_args.kwargs["cc"] == ("manager@gsf.in", "ca@firm.in")
    assert res.json()["cc_emails"] == ["manager@gsf.in", "ca@firm.in"]


@pytest.mark.parametrize("cc, status", [
    (["not-an-address"], 422),
    ([f"person{n}@gsf.in" for n in range(11)], 400),
])
def test_bad_or_too_many_cc_addresses_send_nothing(api, org, db, cc, status):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "Hi", "body": "b", "cc": cc})
    assert res.status_code == status, res.text
    sender.assert_not_called()
    assert db.query(EmailLog).count() == 0


def test_ten_cc_addresses_are_allowed(api, org, db):
    lead = api.new_lead()
    cc = [f"person{n}@gsf.in" for n in range(10)]
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "Hi", "body": "b", "cc": cc})
    assert res.status_code == 201, res.text
    assert sender.call_args.kwargs["cc"] == tuple(cc)


def test_company_smtp_puts_cc_in_the_header_and_sends_to_everyone(monkeypatch):
    monkeypatch.setattr(email_service.settings, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(email_service.settings, "SMTP_PORT", 587)
    monkeypatch.setattr(email_service.settings, "SMTP_USER", "crm@gsf.in")
    monkeypatch.setattr(email_service.settings, "SMTP_PASSWORD", "x")
    monkeypatch.setattr(email_service.settings, "SMTP_TLS", False)
    server = MagicMock()
    with patch.object(email_service.smtplib, "SMTP", return_value=server):
        assert email_service.send_email("lead@acme.co", "Hi", "<p>b</p>", cc=("manager@gsf.in", "ca@firm.in"))
        assert email_service.send_email_with_attachments(
            "lead@acme.co", "Files", "<p>b</p>", attachments=[("a.pdf", b"%PDF", "application/pdf")], cc=("ca@firm.in",),
        )
    plain, with_files = server.sendmail.call_args_list
    assert plain.args[1] == ["lead@acme.co", "manager@gsf.in", "ca@firm.in"]
    assert "Cc: manager@gsf.in, ca@firm.in" in plain.args[2]
    assert with_files.args[1] == ["lead@acme.co", "ca@firm.in"]
    assert "Cc: ca@firm.in" in with_files.args[2]


def test_hostinger_sends_cc_from_the_reps_address_and_keeps_it_in_sent(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    lead = api.new_lead()
    with patch(COMPANY_SENDER) as company_sender:
        res = api.call("owner", "POST", "/api/emails", json={
            "lead_id": lead, "subject": "Documents", "body": "b", "cc": ["manager@gsf.in"],
        })
    assert res.status_code == 201, res.text
    company_sender.assert_not_called()
    sent = hostinger.sent[0]
    assert (sent["From"], sent["To"], sent["Cc"]) == ("priya@gsfmoney.online", "lead1@acme.co", "manager@gsf.in")
    copy = email.message_from_bytes(hostinger.appended[0][1], policy=email.policy.default)
    assert copy["Cc"] == "manager@gsf.in"
    assert res.json()["cc_emails"] == ["manager@gsf.in"]


def test_a_synced_email_keeps_its_cc(api, org, db, hostinger):
    for user in db.query(User).filter(User.company_id == org.company.id):
        user.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    db.commit()
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    api.new_lead()
    msg = EmailMessage()
    msg["From"] = "Lead One <lead1@acme.co>"
    msg["To"] = "priya@gsfmoney.online"
    msg["Cc"] = "CA Office <ca@firm.in>, partner@acme.co"
    msg["Subject"] = "Re: Documents"
    msg["Date"] = "Mon, 21 Dec 2026 10:00:00 +0530"
    msg["Message-ID"] = "<reply-cc@acme.co>"
    msg.set_content("Copying my CA")
    hostinger.folders["INBOX"] = [msg.as_bytes(policy=email.policy.SMTP)]

    res = api.call("owner", "POST", "/api/mailbox/sync")
    assert res.status_code == 200, res.text
    row = db.query(EmailLog).filter(EmailLog.subject == "Re: Documents").one()
    assert row.direction == "inbound"
    assert sorted(row.cc_list) == ["ca@firm.in", "partner@acme.co"]
