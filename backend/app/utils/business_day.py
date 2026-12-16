"""Calendar dates as the business sees them. GSF works in India (UTC+5:30, no daylight saving);
the server runs on UTC, so between 00:00 and 05:30 IST a UTC date is still yesterday."""
from datetime import date, datetime, timedelta, timezone

INDIA = timezone(timedelta(hours=5, minutes=30), "IST")


def business_today() -> date:
    return datetime.now(INDIA).date()


def in_india(moment: datetime | None) -> datetime | None:
    """A stored time on the Indian clock; naive values are UTC, as the database keeps them."""
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(INDIA)


def business_date(moment: datetime | None) -> date | None:
    """The Indian calendar date of a stored time."""
    local = in_india(moment)
    return local.date() if local else None
