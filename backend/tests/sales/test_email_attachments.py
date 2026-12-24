"""Files sent with an email from the CRM, and files that arrive in a rep's Hostinger mailbox."""
import email
import email.policy
from email.message import EmailMessage
from unittest.mock import patch

import pytest

from app.models.ops.document import Document
from app.models.sales.email_log import EmailLog
from app.models.sales.lead import Lead
from app.routers.ops import documents as documents_router
from app.services.sales.recycle import purge_lead
from tests.sales.conftest import api, org  # noqa: F401
from tests.sales.test_hostinger_mailbox import PASSWORD, _connect, hostinger  # noqa: F401
from tests.sales.test_loan_pipeline import _open_file

PDF = b"%PDF-1.4 sanction letter"
PHOTO = b"p" * (200 * 1024)
COMPANY_SENDER = "app.services.sales.crm_email.send_email_with_attachments"


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(documents_router, "UPLOAD_DIR", str(tmp_path))
    return tmp_path


def _send(api, who, files, **fields):
    data = {"subject": "Papers", "body": "Please see attached"} | fields
    return api.call(who, "POST", "/api/emails/with-attachments", data=data, files=[("files", f) for f in files])


def test_files_go_out_from_the_company_address_and_land_on_the_lead(api, org, db, upload_dir):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = _send(api, "owner", [("sanction.pdf", PDF, "application/pdf"), ("photo.jpg", b"jpg", "image/jpeg")],
                    lead_id=str(lead))
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["status"] == "sent" and body["lead_id"] == lead
    assert [(a["filename"], a["file_size"]) for a in body["attachments"]] == [("sanction.pdf", len(PDF)), ("photo.jpg", 3)]

    args, kwargs = sender.call_args
    assert args[0] == "lead1@acme.co"
    assert kwargs["attachments"] == [("sanction.pdf", PDF, "application/pdf"), ("photo.jpg", b"jpg", "image/jpeg")]
    assert kwargs["reply_to"] == org.owner.email

    docs = db.query(Document).order_by(Document.id).all()
    assert [(d.filename, d.lead_id, d.email_log_id, d.uploaded_by_id) for d in docs] == [
        ("sanction.pdf", lead, body["id"], org.owner.id), ("photo.jpg", lead, body["id"], org.owner.id),
    ]
    assert (upload_dir / docs[0].stored_filename).read_bytes() == PDF

    listed = api.call("owner", "GET", "/api/emails", params={"lead_id": lead}).json()["items"]
    assert [a["filename"] for a in listed[0]["attachments"]] == ["sanction.pdf", "photo.jpg"]
    on_lead = api.call("owner", "GET", f"/api/documents/lead/{lead}").json()
    assert {d["filename"] for d in on_lead} == {"sanction.pdf", "photo.jpg"}
    feed = api.call("owner", "GET", f"/api/timeline/lead/{lead}").json()["items"]
    email_item = next(i for i in feed if i["kind"] == "email")
    assert [a["filename"] for a in email_item["attachments"]] == ["sanction.pdf", "photo.jpg"]
    download = api.call("owner", "GET", f"/api/documents/download/{docs[0].id}")
    assert download.status_code == 200 and download.content == PDF


def test_a_file_sent_from_a_loan_file_shows_on_the_file_and_its_lead(api, org, db):
    lead = api.new_lead()
    deal = _open_file(api, org, lead)
    with patch(COMPANY_SENDER, return_value=True):
        res = _send(api, "owner", [("kyc.pdf", PDF, "application/pdf")], deal_id=str(deal["id"]))
    assert res.status_code == 201, res.text
    assert (res.json()["deal_id"], res.json()["lead_id"]) == (deal["id"], lead)
    on_file = api.call("owner", "GET", "/api/emails", params={"deal_id": deal["id"]}).json()["items"]
    assert [a["filename"] for a in on_file[0]["attachments"]] == ["kyc.pdf"]
    assert [d["filename"] for d in api.call("owner", "GET", f"/api/documents/lead/{lead}").json()] == ["kyc.pdf"]


@pytest.mark.parametrize(
    "files, status, detail",
    [
        ([("f%d.pdf" % i, b"x", "application/pdf") for i in range(6)], 400, "Attach at most 5 files"),
        ([("big.pdf", b"x" * 7_000_001, "application/pdf")], 413, "Files can be 7 MB in all"),
        ([("a.pdf", b"x" * 3_500_000, "application/pdf"),
          ("b.pdf", b"x" * 3_500_001, "application/pdf")], 413, "Files can be 7 MB in all"),
        ([("run.exe", b"MZ", "application/octet-stream")], 400, "run.exe: this type of file cannot be sent"),
        ([("empty.pdf", b"", "application/pdf")], 400, "empty.pdf is empty"),
    ],
)
def test_too_many_too_big_or_wrong_files_send_nothing(api, org, db, files, status, detail):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        res = _send(api, "owner", files, lead_id=str(lead))
    assert (res.status_code, res.json()["detail"]) == (status, detail)
    sender.assert_not_called()
    assert db.query(EmailLog).count() == 0 and db.query(Document).count() == 0


def test_bad_address_no_files_and_someone_elses_lead_are_refused(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True) as sender:
        bad = _send(api, "owner", [("a.pdf", PDF, "application/pdf")], to_email="not-an-email")
        none = api.call("owner", "POST", "/api/emails/with-attachments", data={"subject": "s", "body": "b", "to_email": "x@y.co"})
        theirs = _send(api, "rep_other_team", [("a.pdf", PDF, "application/pdf")], lead_id=str(lead))
    assert bad.status_code == 422 and any("to_email" in e["loc"] for e in bad.json()["detail"])
    assert none.status_code == 422
    assert theirs.status_code in (403, 404)
    sender.assert_not_called()
    assert db.query(Document).count() == 0


def test_a_failed_send_keeps_no_files(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=False):
        res = _send(api, "owner", [("a.pdf", PDF, "application/pdf")], lead_id=str(lead))
    assert res.status_code == 201 and res.json()["status"] == "failed" and res.json()["attachments"] == []
    assert db.query(Document).count() == 0


def test_a_file_sent_to_any_address_opens_only_for_who_can_see_the_email(api, org, db):
    with patch(COMPANY_SENDER, return_value=True):
        res = _send(api, "owner", [("quote.pdf", PDF, "application/pdf")], to_email="someone@example.com")
    assert res.status_code == 201, res.text
    doc_id = res.json()["attachments"][0]["id"]
    assert db.get(Document, doc_id).lead_id is None and db.get(Document, doc_id).client_id is None
    for who, expected in (("owner", 200), ("md", 200), ("rep_same_team", 404), ("rep_other_team", 404),
                          ("mgr_same_team", 200), ("mgr_other_team", 404), ("other_company", 404)):
        assert api.call(who, "GET", f"/api/documents/download/{doc_id}").status_code == expected, who


def test_hostinger_sends_the_files_and_keeps_them_in_sent(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    lead = api.new_lead()
    with patch(COMPANY_SENDER) as company_sender:
        res = _send(api, "owner", [("sanction.pdf", PDF, "application/pdf"), ("नक्शा.pdf", b"map", "application/pdf")],
                    lead_id=str(lead))
    assert res.status_code == 201, res.text
    company_sender.assert_not_called()
    assert res.json()["provider"] == "hostinger"
    sent = hostinger.sent[0]
    parts = [(p.get_filename(), p.get_content()) for p in sent.iter_attachments()]
    assert parts == [("sanction.pdf", PDF), ("नक्शा.pdf", b"map")]
    copy = email.message_from_bytes(hostinger.appended[0][1], policy=email.policy.default)
    assert [p.get_filename() for p in copy.iter_attachments()] == ["sanction.pdf", "नक्शा.pdf"]
    assert db.query(Document).filter(Document.email_log_id == res.json()["id"]).count() == 2


def _with_files(*, sender, to, subject, message_id, files, inline=()):
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to
    msg["Subject"] = subject
    msg["Date"] = "Wed, 23 Dec 2026 10:00:00 +0530"
    msg["Message-ID"] = f"<{message_id}>"
    msg.set_content("Documents attached")
    if inline:
        msg.add_alternative("<p>Documents attached</p>", subtype="html")
        for number, (name, data) in enumerate(inline):
            msg.get_payload()[1].add_related(data, maintype="image", subtype="jpeg", cid=f"<img{number}>",
                                             filename=name, disposition="inline")
    for name, data, kind in files:
        maintype, subtype = kind.split("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype, filename=name)
    return msg.as_bytes(policy=email.policy.SMTP)


def test_files_from_a_lead_are_kept_once_and_signature_logos_and_unsafe_files_are_left_out(api, org, db, hostinger):
    hostinger.passwords["priya@gsfmoney.online"] = PASSWORD
    assert _connect(api, "owner", "priya@gsfmoney.online").status_code == 200
    lead = api.new_lead()
    hostinger.folders["INBOX"] = [
        _with_files(sender="Lead One <lead1@acme.co>", to="priya@gsfmoney.online", subject="KYC",
                    message_id="kyc-1@acme.co", inline=[("logo.jpg", b"l" * 4000), ("aadhaar.jpg", PHOTO)],
                    files=[("pan.pdf", PDF, "application/pdf"), ("tool.exe", b"MZ", "application/octet-stream")]),
    ]
    res = api.call("owner", "POST", "/api/mailbox/sync")
    assert res.status_code == 200 and res.json()["imported"] == 1, res.text

    row = db.query(EmailLog).one()
    docs = db.query(Document).order_by(Document.id).all()
    assert [(d.filename, d.lead_id, d.email_log_id, d.uploaded_by_id) for d in docs] == [
        ("aadhaar.jpg", lead, row.id, None), ("pan.pdf", lead, row.id, None),
    ]
    on_lead = api.call("owner", "GET", f"/api/documents/lead/{lead}").json()
    assert {(d["filename"], d["uploaded_by_name"], d["email_log_id"]) for d in on_lead} == {
        ("aadhaar.jpg", "lead1@acme.co", row.id), ("pan.pdf", "lead1@acme.co", row.id),
    }
    received = api.call("owner", "GET", "/api/emails", params={"direction": "inbound"}).json()["items"]
    assert [a["filename"] for a in received[0]["attachments"]] == ["aadhaar.jpg", "pan.pdf"]
    assert api.call("owner", "GET", f"/api/documents/download/{docs[1].id}").content == PDF

    downloads = len(hostinger.full_fetches)
    assert api.call("owner", "POST", "/api/mailbox/sync").json()["imported"] == 0
    assert len(hostinger.full_fetches) == downloads
    assert db.query(Document).count() == 2


def test_purging_a_lead_keeps_the_files_of_an_email_that_stays_on_its_loan_file(api, org, db):
    lead = api.new_lead()
    deal = _open_file(api, org, lead)
    with patch(COMPANY_SENDER, return_value=True):
        on_file = _send(api, "owner", [("kyc.pdf", PDF, "application/pdf")], deal_id=str(deal["id"])).json()
        on_lead = _send(api, "owner", [("old.pdf", PDF, "application/pdf")], lead_id=str(lead)).json()
    purge_lead(db, db.get(Lead, lead))
    db.commit()
    kept = db.query(Document).one()
    assert (kept.filename, kept.lead_id, kept.email_log_id) == ("kyc.pdf", None, on_file["id"])
    assert db.get(EmailLog, on_lead["id"]) is None
    assert api.call("owner", "GET", f"/api/documents/download/{kept.id}").status_code == 200


def test_exactly_7_mb_of_files_is_accepted(api, org, db):
    lead = api.new_lead()
    with patch(COMPANY_SENDER, return_value=True):
        res = _send(api, "owner", [("a.pdf", b"x" * 3_500_000, "application/pdf"), ("b.pdf", b"x" * 3_500_000, "application/pdf")],
                    lead_id=str(lead))
    assert res.status_code == 201, res.text
    assert [a["file_size"] for a in res.json()["attachments"]] == [3_500_000, 3_500_000]
