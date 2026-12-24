"""Email files open and list only inside the company that sent or received them."""
from unittest.mock import patch

import pytest

from app.models.ops.document import Document
from app.routers.ops import documents as documents_router
from tests.sales.conftest import _user, api, org  # noqa: F401

PDF = b"%PDF-1.4 cross tenant"


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(documents_router, "UPLOAD_DIR", str(tmp_path))


def test_email_files_stay_inside_the_company(api, org, db):
    lead = api.new_lead()
    with patch("app.services.sales.crm_email.send_email_with_attachments", return_value=True):
        ours = api.call("owner", "POST", "/api/emails/with-attachments",
                        data={"subject": "KYC", "body": "b", "lead_id": str(lead)},
                        files=[("files", ("kyc.pdf", PDF, "application/pdf"))])
        loose = api.call("owner", "POST", "/api/emails/with-attachments",
                         data={"subject": "Quote", "body": "b", "to_email": "someone@example.com"},
                         files=[("files", ("quote.pdf", PDF, "application/pdf"))])
    assert ours.status_code == 201 and loose.status_code == 201
    doc_ids = [ours.json()["attachments"][0]["id"], loose.json()["attachments"][0]["id"]]

    other = org.other_company
    md_other = _user(db, "othermd3", "md", db.get(type(org.company), other.company_id))
    for doc_id in doc_ids:
        assert api.call("md", "GET", f"/api/documents/download/{doc_id}").status_code == 200
        assert api.call(md_other, "GET", f"/api/documents/download/{doc_id}").status_code == 404
        assert api.call(other, "GET", f"/api/documents/download/{doc_id}").status_code == 404
    assert api.call(md_other, "GET", "/api/emails").json()["items"] == []

    # A file row of another company pointing at our email is never listed with it.
    db.add(Document(filename="planted.pdf", stored_filename="planted.pdf", file_path="/nonexistent",
                    company_id=other.company_id, email_log_id=ours.json()["id"]))
    db.commit()
    listed = api.call("md", "GET", "/api/emails", params={"lead_id": lead}).json()["items"]
    assert [a["filename"] for a in listed[0]["attachments"]] == ["kyc.pdf"]
