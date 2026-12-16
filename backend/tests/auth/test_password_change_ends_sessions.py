"""A new password signs out every other session; the browser that changed it stays signed in."""
from datetime import datetime, timedelta, timezone

from app.models.core.otp import OTPCode
from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import create_active_user
from tests.helpers.factories import create_company

EMAIL = "pw@sessions.co"


def _setup(db):
    auth_limiter._buckets.clear()
    company = create_company(db, name="PW Co", company_code="PWC")
    create_active_user(db, email=EMAIL, role="sales", company_id=company.id, full_name="PW User")


def _login(client, password="pw"):
    resp = client.post("/api/auth/login", data={"username": EMAIL, "password": password},
                       headers={"Content-Type": "application/x-www-form-urlencoded"})
    assert resp.status_code == 200, resp.text
    return resp.json()


def _other_device_is_signed_out(client, other):
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {other['access_token']}"}).status_code == 401
    assert client.post("/api/auth/refresh", json={"refresh_token": other["refresh_token"]}).status_code == 401


def test_change_password_signs_out_other_sessions(client, db):
    _setup(db)
    other = _login(client)
    _login(client)
    changed = client.post("/api/auth/change-password", json={"current_password": "pw", "new_password": "NewPass#2027"})
    assert changed.status_code == 200, changed.text
    assert client.get("/api/auth/me").status_code == 200
    _other_device_is_signed_out(client, other)


def test_reset_password_signs_out_every_session(client, db):
    _setup(db)
    other = _login(client)
    client.cookies.clear()
    db.add(OTPCode(email=EMAIL, code="123456", expires_at=datetime.now(timezone.utc) + timedelta(minutes=5)))
    db.commit()
    reset = client.post("/api/auth/reset-password",
                        json={"email": EMAIL, "otp_code": "123456", "new_password": "NewPass#2027"})
    assert reset.status_code == 200, reset.text
    _other_device_is_signed_out(client, other)
    _login(client, "NewPass#2027")
