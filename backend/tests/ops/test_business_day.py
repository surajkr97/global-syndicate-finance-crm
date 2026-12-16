"""Dates on invoices and follow-ups follow India's calendar, not the server's UTC clock."""
from datetime import date, datetime, timezone

from app.utils import business_day


class _Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime(2027, 3, 31, 19, 0, tzinfo=timezone.utc).astimezone(tz)


def test_after_midnight_in_india_is_the_next_day(monkeypatch):
    monkeypatch.setattr(business_day, "datetime", _Clock)
    assert business_day.business_today() == date(2027, 4, 1)


def test_stored_utc_times_read_on_the_indian_clock():
    naive_utc = datetime(2026, 12, 16, 11, 46)
    assert business_day.in_india(naive_utc).strftime("%Y-%m-%d %H:%M") == "2026-12-16 17:16"
    assert business_day.business_date(datetime(2026, 12, 16, 20, 0)) == date(2026, 12, 17)
    assert business_day.in_india(None) is None and business_day.business_date(None) is None


def test_admin_user_list_shows_last_active_in_india_time(client, db):
    from tests.helpers.auth import create_active_user, login_user
    from tests.helpers.factories import create_company

    company = create_company(db, name="Clock Co", company_code="CLK")
    admin = create_active_user(db, email="admin@clk.co", role="admin", company_id=company.id)
    rep = create_active_user(db, email="rep@clk.co", role="sales", company_id=company.id)
    rep.last_active_at = datetime(2026, 12, 16, 11, 46)
    db.commit()
    login_user(client, admin.email)
    users = {u["email"]: u for u in client.get("/api/admin/users").json()["users"]}
    assert users["rep@clk.co"]["last_active"] == "2026-12-16 17:16"
