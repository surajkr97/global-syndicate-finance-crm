"""Calendar dates as the business sees them. GSF works in India (UTC+5:30, no daylight saving);
the server runs on UTC, so between 00:00 and 05:30 IST a UTC date is still yesterday."""
from datetime import date, datetime, timedelta, timezone

INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


def business_today() -> date:
    return datetime.now(INDIA).date()
