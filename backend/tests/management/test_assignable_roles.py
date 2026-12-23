"""The Purchase role is hidden: admins can no longer invite or move anyone into it."""

import pytest

from app.models.core.invite import Invite
from app.models.core.user import User
from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company


@pytest.fixture(autouse=True)
def _reset_auth_rate_limit():
    auth_limiter._buckets.clear()
    yield


@pytest.fixture
def org(db):
    company = create_company(db, name="Roles Co", company_code="ROLES")
    admin = create_active_user(db, email="roles-admin@rolesco.com", role="admin", company_id=company.id)
    sales = create_active_user(db, email="roles-sales@rolesco.com", role="sales", company_id=company.id)
    buyer = create_active_user(db, email="roles-buyer@rolesco.com", role="purchase", company_id=company.id)
    return company, admin, sales, buyer


def _invite(client, email, role):
    return client.post("/api/admin/invites", json={
        "email": email, "full_name": "New Person", "phone": "9990001111", "role": role,
    })


def test_admin_cannot_invite_a_purchase_user_but_can_invite_an_md(client, db, org):
    login_user(client, "roles-admin@rolesco.com")

    refused = _invite(client, "buyer-new@rolesco.com", "purchase")
    assert refused.status_code == 400
    assert refused.json()["detail"] == "Role must be Sales, Manager, MD or Admin"
    assert db.query(Invite).filter(Invite.email == "buyer-new@rolesco.com").count() == 0

    assert _invite(client, "made-up@rolesco.com", "owner").status_code == 400

    md = _invite(client, "md-new@rolesco.com", "md")
    assert md.status_code == 200, md.text
    assert db.query(Invite).filter(Invite.email == "md-new@rolesco.com").one().role == "md"


def test_admin_cannot_move_anyone_into_purchase(client, db, org):
    _, _, sales, buyer = org
    login_user(client, "roles-admin@rolesco.com")

    refused = client.put(f"/api/admin/users/{sales.id}", json={"role": "purchase"})
    assert refused.status_code == 400
    db.expire_all()
    assert db.get(User, sales.id).role == "sales"

    unchanged = client.put(f"/api/admin/users/{buyer.id}", json={"role": "purchase", "phone": "+91 98111 22333"})
    assert unchanged.status_code == 200, unchanged.text

    moved = client.put(f"/api/admin/users/{buyer.id}", json={"role": "sales"})
    assert moved.status_code == 200, moved.text
    db.expire_all()
    assert db.get(User, buyer.id).role == "sales"
    assert db.get(User, buyer.id).phone
