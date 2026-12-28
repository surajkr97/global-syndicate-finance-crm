import logging
from datetime import datetime, timezone

import pytest

from app import jobs
from app.models.sales.task import Task
from app.tenancy import current_company_id
from tests.conftest import TestingSessionLocal
from tests.helpers.factories import create_company


@pytest.fixture(autouse=True)
def _jobs_use_test_db(monkeypatch):
    monkeypatch.setattr(jobs, "SessionLocal", TestingSessionLocal)


@pytest.fixture
def companies(db):
    return [
        create_company(db, name="Jobs A", company_code="JA1"),
        create_company(db, name="Jobs B", company_code="JB1"),
        create_company(db, name="Jobs Suspended", company_code="JS1", status="suspended"),
    ]


def _record(monkeypatch, attr, result):
    seen = []

    def fake(*args, **kwargs):
        seen.append(current_company_id())
        return result

    monkeypatch.setattr(jobs, attr, fake)
    return seen


@pytest.mark.parametrize(
    "job, attr, result",
    [
        ("reminders", "run_due_reminders", {"tasks": 0}),
        ("reports", "run_scheduled_reports", {"sent": 0}),
        ("webhooks", "retry_due_deliveries", 0),
        ("mailboxes", "sync_company_mailboxes", 0),
        ("recordings", "copy_call_recordings", {"copied": 0}),
        ("recordings", "copy_exotel_recordings", {"copied": 0}),
    ],
)
def test_job_runs_per_active_company_with_tenant_bound(db, companies, monkeypatch, job, attr, result):
    seen = _record(monkeypatch, attr, result)
    assert jobs.main([job]) == 0
    assert seen == [companies[0].id, companies[1].id]
    assert current_company_id() is None


def test_scoring_runs_each_entity_type_per_company(db, companies, monkeypatch):
    seen = []
    monkeypatch.setattr(
        jobs, "recompute_all", lambda db, cid, t: seen.append((current_company_id(), cid, t)) or 3
    )
    assert jobs.main(["scoring"]) == 0
    a, b = companies[0].id, companies[1].id
    assert seen == [(a, a, "lead"), (a, a, "deal"), (b, b, "lead"), (b, b, "deal")]


def test_predictions_trains_per_company(db, companies, monkeypatch):
    class Model:
        sample_count = 4
        base_rate = 0.5

    seen = []
    monkeypatch.setattr(jobs, "train_convert", lambda db, cid: seen.append((current_company_id(), cid)) or Model())
    assert jobs.main(["predictions"]) == 0
    assert seen == [(companies[0].id, companies[0].id), (companies[1].id, companies[1].id)]


def test_all_runs_every_job(db, companies, monkeypatch):
    ran = []
    for name in list(jobs.JOBS):
        monkeypatch.setitem(jobs.JOBS, name, lambda db, cid, name=name: ran.append((name, cid)))
    assert jobs.main(["all"]) == 0
    assert [n for n, c in ran if c == companies[0].id] == ["reminders", "reports", "webhooks", "mailboxes", "recordings", "scoring", "predictions"]
    assert len(ran) == 14


def test_failure_in_one_company_does_not_stop_the_next(db, companies, monkeypatch, caplog):
    seen = []

    def flaky(db, cid):
        seen.append(cid)
        if cid == companies[0].id:
            raise RuntimeError("boom")
        return {"ok": True}

    monkeypatch.setitem(jobs.JOBS, "reminders", flaky)
    with caplog.at_level(logging.INFO, logger="app.jobs"):
        assert jobs.main(["reminders"]) == 1
    assert seen == [companies[0].id, companies[1].id]
    assert any(r.exc_info and "failed" in r.getMessage() for r in caplog.records)
    assert any(f"company_id={companies[1].id}" in r.getMessage() and r.levelno == logging.INFO for r in caplog.records)
    assert current_company_id() is None


def test_unknown_job_is_a_usage_error(capsys):
    assert jobs.main(["nope"]) == 2
    assert "usage" in capsys.readouterr().err
    assert jobs.main([]) == 2


def test_reminders_job_runs_the_real_service(db, companies):
    assert jobs.main(["reminders"]) == 0
    assert db.query(Task).count() == 0


def utc(*args):
    return datetime(*args, tzinfo=timezone.utc)


def test_first_start_runs_interval_jobs_but_not_daily():
    assert jobs.due_jobs({"scoring": utc(2026, 1, 1, 12), "predictions": utc(2026, 1, 1, 12)}, utc(2026, 1, 1, 12)) == [
        "webhooks",
        "mailboxes",
        "recordings",
        "reminders",
        "reports",
    ]


def test_interval_jobs_follow_their_period():
    now = utc(2026, 1, 1, 12, 0)
    last = {
        "webhooks": utc(2026, 1, 1, 11, 56),
        "mailboxes": utc(2026, 1, 1, 11, 55),
        "recordings": utc(2026, 1, 1, 11, 55),
        "reminders": utc(2026, 1, 1, 11, 45),
        "reports": utc(2026, 1, 1, 11, 46),
        "scoring": now,
        "predictions": now,
    }
    assert jobs.due_jobs(last, now) == ["reminders"]
    assert jobs.due_jobs(last, utc(2026, 1, 1, 12, 1)) == ["webhooks", "reminders", "reports"]


def test_daily_jobs_run_once_after_21_utc():
    recent = utc(2026, 1, 1, 20, 59)
    last = {"webhooks": recent, "mailboxes": recent, "recordings": recent, "reminders": recent, "reports": recent,
            "scoring": utc(2026, 1, 1, 12), "predictions": utc(2026, 1, 1, 12)}
    assert jobs.due_jobs(last, utc(2026, 1, 1, 20, 59)) == []
    assert jobs.due_jobs(last, utc(2026, 1, 1, 21, 0)) == ["scoring", "predictions"]
    last.update(scoring=utc(2026, 1, 1, 21, 0), predictions=utc(2026, 1, 1, 21, 0))
    assert jobs.due_jobs(last, utc(2026, 1, 1, 21, 0)) == []
    assert jobs.due_jobs(last, utc(2026, 1, 2, 20, 59)) == ["webhooks", "mailboxes", "recordings", "reminders", "reports"]
    assert "scoring" in jobs.due_jobs(last, utc(2026, 1, 2, 21, 0))


def test_daily_job_missed_while_down_runs_at_next_tick():
    last = {"scoring": utc(2026, 1, 1, 21, 0), "predictions": utc(2026, 1, 1, 21, 0)}
    due = jobs.due_jobs(last, utc(2026, 1, 3, 9, 0))
    assert "scoring" in due and "predictions" in due


def test_loop_exits_after_stop_is_set(monkeypatch):
    import threading

    stop = threading.Event()
    ran = []

    def fake_run(name):
        ran.append(name)
        stop.set()
        return 0

    monkeypatch.setattr(jobs, "run_job", fake_run)
    jobs.loop(stop)
    assert ran == ["webhooks"]
