"""A sales rep's own Hostinger mailbox: connect, send from it, and pull in emails with leads.

A fake Hostinger (IMAP and SMTP) stands in for the real servers; no network is used.
"""
import email.policy
import imaplib
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.models.core.user import User
from app.models.sales.email_log import EmailLog
from app.models.sales.mailbox import MailboxConnection
from app.routers.management import eod as eod_router
from app.services.sales import hostinger_mail
from app.services.sales.mailbox import sync_company_mailboxes
from app.utils.rate_limit import auth_limiter
from app.utils.totp_crypto import decrypt_secret
from tests.sales.conftest import api, org  # noqa: F401

PASSWORD = "Right-Pass-1"


def _raw(*, sender, to, subject, body, date, message_id):
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to
    msg["Subject"] = subject
    msg["Date"] = date
    msg["Message-ID"] = f"<{message_id}>"
    msg.set_content(body)
    return msg.as_bytes(policy=email.policy.SMTP)


@pytest.fixture
def hostinger(monkeypatch):
    server = SimpleNamespace(passwords={}, folders={"INBOX": [], "INBOX.Sent": []}, sent=[], appended=[],
                             full_fetches=[], logins=0, down=False)

    class FakeIMAP:
        def __init__(self, host, port, *, ssl_context=None, timeout=None):
            assert (host, port) == ("imap.hostinger.com", 993)
            if server.down:
                raise OSError("network unreachable")
            self.selected = None

        def login(self, user, password):
            server.logins += 1
            if server.passwords.get(user) != password:
                raise imaplib.IMAP4.error("[AUTHENTICATIONFAILED] Authentication failed.")
            return "OK", [b"Logged in"]

        def list(self):
            return "OK", [b'(\\HasNoChildren) "." "INBOX"', b'(\\HasNoChildren \\Sent) "." "INBOX.Sent"']

        def select(self, folder, readonly=False):
            name = folder.strip('"')
            if name not in server.folders:
                return "NO", [b"no such folder"]
            self.selected = name
            return "OK", [str(len(server.folders[name])).encode()]

        def uid(self, command, *args):
            messages = server.folders[self.selected]
            if command == "SEARCH":
                return "OK", [" ".join(str(i + 1) for i in range(len(messages))).encode()]
            uids, what = args
            reply = []
            for uid in uids.split(","):
                raw = messages[int(uid) - 1]
                if "HEADER.FIELDS" in what:
                    payload = raw.split(b"\r\n\r\n", 1)[0] + b"\r\n\r\n"
                else:
                    payload = raw
                    server.full_fetches.append((self.selected, int(uid)))
                reply.append((f"{uid} (UID {uid} BODY[] {{{len(payload)}}}".encode(), payload))
                reply.append(b")")
            return "OK", reply

        def append(self, folder, flags, date_time, message):
            server.appended.append((folder.strip('"'), message))
            return "OK", [b"APPEND completed"]

        def logout(self):
            return "BYE", [b"bye"]

    class FakeSMTP:
        def __init__(self, host, port, *, timeout=None, context=None):
            assert (host, port) == ("smtp.hostinger.com", 465)
            if server.down:
                raise OSError("network unreachable")

        def login(self, user, password):
            if server.passwords.get(user) != password:
                raise smtplib.SMTPAuthenticationError(535, b"5.7.8 Authentication failed")

        def send_message(self, msg):
            server.sent.append(msg)

        def quit(self):
            pass

    monkeypatch.setattr(hostinger_mail.imaplib, "IMAP4_SSL", FakeIMAP)
    monkeypatch.setattr(hostinger_mail.smtplib, "SMTP_SSL", FakeSMTP)
    auth_limiter._buckets.clear()
    yield server
    auth_limiter._buckets.clear()


def _connect(api, who, address, password=PASSWORD):
    return api.call(who, "POST", "/api/mailbox/hostinger", json={"email": address, "password": password})


def test_a_rep_connects_their_mailbox_and_the_password_is_kept_encrypted(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    res = _connect(api, "owner", "  Priya@GSFmoney.online ")
    assert res.status_code == 200, res.text
    body = res.json()
    assert (body["connected"], body["provider"], body["email"], body["status"]) == (True, "hostinger", "priya@gsfmoney.online", "active")
    assert PASSWORD not in res.text
    row = db.query(MailboxConnection).filter(MailboxConnection.user_id == org.owner.id).one()
    assert row.refresh_token_encrypted != PASSWORD and decrypt_secret(row.refresh_token_encrypted) == PASSWORD
    assert PASSWORD not in api.call("owner", "GET", "/api/mailbox").text


def test_a_wrong_password_or_unreachable_hostinger_saves_nothing(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    wrong = _connect(api, "owner", "priya@gsfmoney.online", "nope")
    assert wrong.status_code == 400
    assert wrong.json()["detail"] == "Hostinger did not accept this email address or password"
    hostinger.down = True
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 503
    assert db.query(MailboxConnection).count() == 0


def test_only_sales_reps_connect_and_repeated_tries_are_slowed(api, org, hostinger):
    for who in ("mgr_same_team", "md", "purchase"):
        assert _connect(api, who, "x@gsfmoney.online").status_code == 403
    codes = [_connect(api, "owner", "priya@gsfmoney.online", "nope").status_code for _ in range(6)]
    assert codes == [400] * 5 + [429]


def test_emails_go_from_the_reps_address_with_a_copy_in_sent(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    lead = api.new_lead()
    with patch("app.services.sales.crm_email.send_email") as company_sender:
        res = api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "Documents", "body": "Please send your ITR."})
    assert res.status_code == 201, res.text
    company_sender.assert_not_called()
    sent = hostinger.sent[0]
    assert (sent["From"], sent["To"], sent["Subject"]) == ("priya@gsfmoney.online", "lead1@acme.co", "Documents")
    row = db.query(EmailLog).one()
    assert (row.provider, row.from_email, row.status) == ("hostinger", "priya@gsfmoney.online", "sent")
    assert row.provider_message_id == sent["Message-ID"].strip("<>")
    assert [folder for folder, _ in hostinger.appended] == ["INBOX.Sent"]


def test_a_changed_password_still_sends_from_the_company_address_and_asks_to_reconnect(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    hostinger.passwords["priya@gsfmoney.online"] = "changed-on-hostinger"
    lead = api.new_lead()
    with patch("app.services.sales.crm_email.send_email", return_value=True) as company_sender:
        res = api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "Hi", "body": "Hello"})
    assert res.status_code == 201, res.text
    assert company_sender.call_args.kwargs["reply_to"] == org.owner.email
    row = db.query(EmailLog).one()
    assert (row.provider, row.status) == ("smtp", "sent")
    status = api.call("owner", "GET", "/api/mailbox").json()
    assert status["status"] == "error" and "Connect the mailbox again" in status["error"]


def test_sync_brings_in_only_lead_emails_on_the_day_they_were_sent(api, org, db, hostinger, monkeypatch):
    for user in db.query(User).filter(User.company_id == org.company.id):
        user.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
    db.commit()
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    lead = api.new_lead()
    with patch("app.services.sales.crm_email.send_email"):
        api.call("owner", "POST", "/api/emails", json={"lead_id": lead, "subject": "From CRM", "body": "b"})
    crm_copy = hostinger.appended[0][1]
    hostinger.folders["INBOX"] = [
        _raw(sender="Lead One <LEAD1@acme.co>", to="priya@gsfmoney.online", subject="Re: Documents",
             body="Attached tomorrow", date="Mon, 21 Dec 2026 10:00:00 +0530", message_id="reply-1@acme.co"),
        _raw(sender="friend@example.com", to="priya@gsfmoney.online", subject="Dinner",
             body="private", date="Mon, 21 Dec 2026 11:00:00 +0530", message_id="private-1@example.com"),
    ]
    hostinger.folders["INBOX.Sent"] = [
        _raw(sender="priya@gsfmoney.online", to="lead1@acme.co", subject="From my phone",
             body="Call me", date="Tue, 22 Dec 2026 15:00:00 +0530", message_id="phone-1@gsfmoney.online"),
        crm_copy,
    ]

    res = api.call("owner", "POST", "/api/mailbox/sync")
    assert res.status_code == 200, res.text
    assert res.json()["imported"] == 2
    assert ("INBOX", 2) not in hostinger.full_fetches
    rows = {r.subject: r for r in db.query(EmailLog)}
    assert set(rows) == {"From CRM", "Re: Documents", "From my phone"}
    reply, phone = rows["Re: Documents"], rows["From my phone"]
    assert (reply.direction, reply.lead_id, reply.sent_by_id) == ("inbound", lead, None)
    assert reply.created_at == datetime(2026, 12, 21, 4, 30)
    assert (phone.direction, phone.sent_by_id) == ("outbound", org.owner.id)
    assert phone.created_at == datetime(2026, 12, 22, 9, 30)

    received = api.call("owner", "GET", "/api/emails", params={"direction": "inbound"}).json()["items"]
    assert [r["subject"] for r in received] == ["Re: Documents"]
    sent = api.call("owner", "GET", "/api/emails", params={"direction": "outbound"}).json()["items"]
    newest_first = sorted((rows["From CRM"], phone), key=lambda r: r.created_at, reverse=True)
    assert [r["subject"] for r in sent] == [r.subject for r in newest_first]
    assert api.call("owner", "GET", "/api/emails", params={"direction": "sideways"}).status_code == 400

    assert api.call("owner", "POST", "/api/mailbox/sync").json()["imported"] == 0
    monkeypatch.setattr(eod_router, "latest_ready_day", lambda: datetime(2026, 12, 23).date())
    eod = api.call("md", "GET", "/api/eod", params={"date": "2026-12-22"}).json()
    assert {r["user_id"]: r for r in eod["reps"]}[org.owner.id]["counts"]["emails_sent"] == 1


def test_a_network_blip_keeps_the_mailbox_but_a_refused_password_asks_to_reconnect(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    hostinger.down = True
    assert api.call("owner", "POST", "/api/mailbox/sync").status_code == 503
    assert api.call("owner", "GET", "/api/mailbox").json()["status"] == "active"
    hostinger.down = False
    hostinger.passwords["priya@gsfmoney.online"] = "changed"
    assert api.call("owner", "POST", "/api/mailbox/sync").status_code == 400
    assert api.call("owner", "GET", "/api/mailbox").json()["status"] == "error"


def test_the_first_pull_never_runs_while_a_page_loads(api, org, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    before = hostinger.logins
    assert api.call("owner", "GET", "/api/emails").status_code == 200
    assert hostinger.logins == before


def test_the_background_job_pulls_every_working_mailbox_and_skips_a_broken_one(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    hostinger.passwords["repsame@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    assert _connect(api, "rep_same_team", "repsame@gsfmoney.online").status_code == 200
    hostinger.passwords["priya@gsfmoney.online"] = "changed"
    lead = api.new_lead()
    hostinger.folders["INBOX"] = [
        _raw(sender="lead1@acme.co", to="repsame@gsfmoney.online", subject="Hello", body="hi",
             date="Mon, 21 Dec 2026 10:00:00 +0530", message_id="m-1@acme.co"),
    ]
    assert sync_company_mailboxes(db, org.company.id) == 1
    statuses = {row.user_id: row.status for row in db.query(MailboxConnection)}
    assert statuses == {org.owner.id: "error", org.rep_same_team.id: "active"}
    assert db.query(EmailLog).filter(EmailLog.lead_id == lead).count() == 1
