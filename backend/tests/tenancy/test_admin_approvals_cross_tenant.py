"""The admin Approvals list loads with a user waiting for approval and shows only the admin's own company."""

import pytest

from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company


@pytest.fixture(autouse=True)
def _reset_auth_rate_limit():
    auth_limiter._buckets.clear()
    yield


def _pending(db, email, company_id):
    user = create_active_user(db, email=email, role="sales", company_id=company_id, full_name="Waiting User")
    user.status = "pending"
    user.is_active = False
    db.commit()
    return user


def test_approvals_list_shows_pending_users_of_own_company_only(client, db):
    own = create_company(db, name="Own Co", company_code="APPOWN")
    other = create_company(db, name="Other Co", company_code="APPOTH")
    admin = create_active_user(db, email="admin@appown.test", role="admin", company_id=own.id)
    mine = _pending(db, "waiting@appown.test", own.id)
    _pending(db, "waiting@appoth.test", other.id)

    login_user(client, admin.email)
    resp = client.get("/api/admin/approvals")

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["total"] == 1
    [row] = body["approvals"]
    assert row["id"] == mine.id
    assert row["email"] == "waiting@appown.test"
    assert row["role"] == "sales"
    assert row["requested_at"]


def test_other_company_cannot_approve_my_pending_user(client, db):
    own = create_company(db, name="Own Co", company_code="APPOWN2")
    other = create_company(db, name="Other Co", company_code="APPOTH2")
    create_active_user(db, email="admin@appown2.test", role="admin", company_id=own.id)
    other_admin = create_active_user(db, email="admin@appoth2.test", role="admin", company_id=other.id)
    mine = _pending(db, "waiting@appown2.test", own.id)

    login_user(client, other_admin.email)
    assert client.post(f"/api/admin/approvals/{mine.id}/approve").status_code == 404

    db.refresh(mine)
    assert mine.status == "pending"
