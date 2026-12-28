"""Scheduled jobs: `python -m app.jobs <job>|all|loop`.

Each job runs once per active company with that company bound as the tenant. `loop` is the
long-running mode used by the `jobs` compose service.
"""
from __future__ import annotations

import logging
import signal
import sys
import threading
from datetime import datetime, time, timedelta, timezone

from app.config import settings
from app.database import SessionLocal
from app.models.core.company import Company
from app.models.core.enums import CompanyStatus
from app.services.predictions.convert import train_convert
from app.services.sales.call_recordings import copy_exotel_missing as copy_exotel_recordings
from app.services.sales.call_recordings import copy_missing as copy_call_recordings
from app.services.sales.outbound_webhooks import retry_due_deliveries
from app.services.sales.mailbox import sync_company_mailboxes
from app.services.sales.report_schedule import run_scheduled_reports
from app.services.sales.reminders import run_due_reminders
from app.services.scoring.recompute import recompute_all
from app.tenancy import bind_tenant, reset_tenant

logger = logging.getLogger("app.jobs")

SCORING_ENTITY_TYPES = ("lead", "deal")
ACTIVE_STATUSES = (CompanyStatus.ACTIVE, CompanyStatus.TRIAL)

INTERVAL_JOBS = {
    "webhooks": timedelta(minutes=5),
    "mailboxes": timedelta(minutes=10),
    "recordings": timedelta(minutes=10),
    "reminders": timedelta(minutes=15),
    "reports": timedelta(minutes=15),
}
DAILY_JOBS = ("scoring", "predictions")
DAILY_AT = time(21, 0, tzinfo=timezone.utc)
TICK_SECONDS = 60


def _mailboxes(db, company_id):
    return sync_company_mailboxes(db, company_id)


def _recordings(db, company_id):
    return {"twilio": copy_call_recordings(db, company_id), "exotel": copy_exotel_recordings(db, company_id)}


def _reminders(db, company_id):
    return run_due_reminders(db)


def _reports(db, company_id):
    return run_scheduled_reports(db)


def _webhooks(db, company_id):
    return {"retried": retry_due_deliveries(db, company_id=company_id)}


def _scoring(db, company_id):
    return {t: recompute_all(db, company_id, t) for t in SCORING_ENTITY_TYPES}


def _predictions(db, company_id):
    model = train_convert(db, company_id)
    return {"sample_count": model.sample_count, "base_rate": model.base_rate}


JOBS = {
    "reminders": _reminders,
    "reports": _reports,
    "webhooks": _webhooks,
    "mailboxes": _mailboxes,
    "recordings": _recordings,
    "scoring": _scoring,
    "predictions": _predictions,
}


def active_company_ids() -> list[int]:
    db = SessionLocal()
    try:
        rows = db.query(Company.id).filter(Company.status.in_(ACTIVE_STATUSES)).order_by(Company.id).all()
        return [r[0] for r in rows]
    finally:
        db.close()


def run_job(name: str) -> int:
    """Run one job for every active company. Returns the number of companies that failed."""
    failures = 0
    for company_id in active_company_ids():
        db = SessionLocal()
        try:
            bind_tenant(company_id=company_id, db=db)
            result = JOBS[name](db, company_id)
            logger.info("job=%s company_id=%s result=%s", name, company_id, result)
        except Exception:
            failures += 1
            db.rollback()
            logger.exception("job=%s company_id=%s failed", name, company_id)
        finally:
            db.close()
            reset_tenant()
    return failures


def _last_daily_slot(now: datetime) -> datetime:
    slot = datetime.combine(now.date(), DAILY_AT)
    return slot if slot <= now else slot - timedelta(days=1)


def due_jobs(last_run: dict[str, datetime], now: datetime) -> list[str]:
    """Jobs to run at `now`. A job missing from `last_run` has never run."""
    due = []
    for name, every in INTERVAL_JOBS.items():
        last = last_run.get(name)
        if last is None or now - last >= every:
            due.append(name)
    slot = _last_daily_slot(now)
    for name in DAILY_JOBS:
        last = last_run.get(name)
        if last is None or last < slot:
            due.append(name)
    return due


def loop(stop: threading.Event) -> None:
    now = datetime.now(timezone.utc)
    # Daily jobs wait for their next 21:00 UTC slot instead of running at startup.
    last_run = {name: now for name in DAILY_JOBS}
    logger.info("job loop started")
    while not stop.is_set():
        now = datetime.now(timezone.utc)
        for name in due_jobs(last_run, now):
            last_run[name] = now
            run_job(name)
            if stop.is_set():
                break
        stop.wait(TICK_SECONDS)
    logger.info("job loop stopped")


def main(argv: list[str]) -> int:
    choices = [*JOBS, "all", "loop"]
    if len(argv) != 1 or argv[0] not in choices:
        print(f"usage: python -m app.jobs {'|'.join(choices)}", file=sys.stderr)
        return 2
    logging.basicConfig(
        level=settings.LOG_LEVEL.upper(),
        stream=sys.stdout,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    target = argv[0]
    if target == "loop":
        stop = threading.Event()
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, lambda *_: stop.set())
        loop(stop)
        return 0
    names = list(JOBS) if target == "all" else [target]
    failures = sum(run_job(name) for name in names)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
