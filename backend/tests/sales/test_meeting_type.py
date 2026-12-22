"""Meetings are virtual (with a pasted link) or physical, and record when they were completed."""
import pytest

from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company

LINK = "https://meet.google.com/abc-defg-hij"


@pytest.fixture(autouse=True)
def _reset_auth_rate_limit():
    auth_limiter._buckets.clear()
    yield


def _signed_in(client, db):
    company = create_company(db, name="Meet Co", company_code="MT1")
    admin = create_active_user(db, email="admin@mt1.com", role="admin", company_id=company.id)
    login_user(client, admin.email)
    return client.post("/api/leads", json={"name": "Ravi"}).json()["id"]


def _meeting(client, lead_id, **extra):
    return client.post("/api/meetings", json={
        "subject": "Loan discussion", "starts_at": "2026-12-28T10:00:00Z", "lead_id": lead_id, **extra,
    })


def test_virtual_meeting_keeps_its_link(client, db):
    lead_id = _signed_in(client, db)
    res = _meeting(client, lead_id, meeting_type="Virtual", conference_url=f"  {LINK}  ")
    assert res.status_code == 201, res.text
    assert res.json()["meeting_type"] == "virtual"
    assert res.json()["conference_url"] == LINK
    assert res.json()["completed_at"] is None


def test_physical_meeting_and_type_filter(client, db):
    lead_id = _signed_in(client, db)
    _meeting(client, lead_id, meeting_type="virtual", conference_url=LINK)
    physical = _meeting(client, lead_id, meeting_type="physical", location="GSF office, Noida")
    assert physical.json()["meeting_type"] == "physical"
    listed = client.get("/api/meetings", params={"meeting_type": "physical"}).json()
    assert [m["id"] for m in listed["items"]] == [physical.json()["id"]]
    assert client.get("/api/meetings", params={"meeting_type": "hybrid"}).status_code == 400


@pytest.mark.parametrize("bad", ["meet.google.com/abc", "javascript:alert(1)", "https://x y", "https://" + "a" * 500])
def test_link_must_be_a_web_address(client, db, bad):
    lead_id = _signed_in(client, db)
    res = _meeting(client, lead_id, meeting_type="virtual", conference_url=bad)
    assert res.status_code == 400


def test_unknown_type_is_refused(client, db):
    lead_id = _signed_in(client, db)
    assert _meeting(client, lead_id, meeting_type="hybrid").status_code == 400


def test_completing_records_the_time_and_reopening_clears_it(client, db):
    lead_id = _signed_in(client, db)
    meeting = _meeting(client, lead_id, meeting_type="physical").json()
    done = client.patch(f"/api/meetings/{meeting['id']}", json={"status": "completed"})
    assert done.status_code == 200
    first = done.json()["completed_at"]
    assert first is not None
    again = client.patch(f"/api/meetings/{meeting['id']}", json={"status": "completed", "notes": "Docs collected"})
    assert again.json()["completed_at"] == first
    reopened = client.patch(f"/api/meetings/{meeting['id']}", json={"status": "scheduled"})
    assert reopened.json()["completed_at"] is None


def test_switching_type_and_clearing_the_link(client, db):
    lead_id = _signed_in(client, db)
    meeting = _meeting(client, lead_id, meeting_type="virtual", conference_url=LINK).json()
    res = client.patch(f"/api/meetings/{meeting['id']}", json={"meeting_type": "physical", "conference_url": ""})
    assert res.json()["meeting_type"] == "physical"
    assert res.json()["conference_url"] is None
