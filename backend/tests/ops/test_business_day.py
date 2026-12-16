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
