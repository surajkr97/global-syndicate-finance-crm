"""Uploaded files keep only their own name, and the back office cannot attach files to clients."""
import pytest

from app.models.ops.document import Document
from app.routers.ops import documents as documents_router
from tests.helpers.factories import create_client


@pytest.fixture(autouse=True)
def _upload_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(documents_router, "UPLOAD_DIR", str(tmp_path))


def test_upload_drops_folders_from_the_name(api, db, org):
    customer = create_client(db, company_id=org.company.id, name="Doc Client", email="doc@cust.co",
                             assigned_to_id=org.owner.id, team_id=org.alpha.id)
    sent = {"file": ("..\\..\\../etc/evil.pdf", b"%PDF-1.4", "application/pdf")}
    assert api.call("purchase", "POST", "/api/documents/upload", data={"client_id": customer.id}, files=sent).status_code == 403
    response = api.call("owner", "POST", "/api/documents/upload", data={"client_id": customer.id}, files=sent)
    assert response.status_code == 200, response.text
    assert response.json()["filename"] == "evil.pdf"
    assert db.query(Document).count() == 1
