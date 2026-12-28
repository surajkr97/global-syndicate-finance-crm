"""Saved call recordings stay inside their company: playback and the copy job."""
from datetime import timedelta
from unittest.mock import patch

import pytest

from app.models.sales.call_log import CallLog
from app.services.sales import call_recordings
from app.services.sales.activity_parents import naive_utc_now
from app.tenancy import bind_tenant, reset_tenant
from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import login_user
from tests.sales.test_twilio_click_to_call import _lead, _twilio, _user

FETCH = "app.services.sales.twilio_voice.fetch_recording"


@pytest.fixture(autouse=True)
def _reset_auth():
    auth_limiter._buckets.clear()
    yield


def _recorded(db, company, user, lead_id, n):
    call = CallLog(
        company_id=company.id, direction="outbound", logged_at=naive_utc_now(), lead_id=lead_id,
        created_by_id=user.id, provider="twilio", provider_call_id=f"CA{n}", recording_sid="RE" + f"{n:032x}",
    )
    db.add(call)
    db.commit()
    call.created_at = naive_utc_now() - timedelta(hours=2)
    db.commit()
    return call


def _run(db, company_id):
    bind_tenant(company_id=company_id, db=db)
    try:
        return call_recordings.copy_missing(db, company_id)
    finally:
        reset_tenant()


def test_saved_recording_plays_only_inside_its_company(client, db):
    a_company, a_user = _user(client, db, "XRA")
    _twilio(db, a_company)
    a_call = _recorded(db, a_company, a_user, _lead(client), 1)
    with patch(FETCH, return_value=b"ID3-a"):
        _run(db, a_company.id)

    assert client.get(f"/api/calls/{a_call.id}/recording").content == b"ID3-a"

    _user(client, db, "XRB")
    with patch(FETCH) as fetch:
        assert client.get(f"/api/calls/{a_call.id}/recording").status_code == 404
        fetch.assert_not_called()

    login_user(client, a_user.email)
    assert client.get(f"/api/calls/{a_call.id}/recording").status_code == 200


def test_copy_job_touches_only_the_bound_company(client, db):
    a_company, a_user = _user(client, db, "XRC")
    _twilio(db, a_company)
    a_call = _recorded(db, a_company, a_user, _lead(client), 2)
    b_company, b_user = _user(client, db, "XRD")
    _twilio(db, b_company, account="AC" + "d" * 32)
    b_call = _recorded(db, b_company, b_user, _lead(client), 3)

    with patch(FETCH, return_value=b"ID3") as fetch:
        assert _run(db, a_company.id)["copied"] == 1
    assert [c.args[1] for c in fetch.call_args_list] == [a_call.recording_sid]
    db.refresh(a_call)
    db.refresh(b_call)
    assert a_call.recording_path.startswith(f"{a_company.id}/")
    assert b_call.recording_path is None


def test_exotel_copy_job_touches_only_the_bound_company(client, db, monkeypatch):
    from app.services.sales import telephony as exotel
    from tests.sales.test_twilio_click_to_call import _exotel

    a_company, a_user = _user(client, db, "XRE")
    _exotel(db, a_company)
    a_call = _exotel_answered(db, a_company, a_user, _lead(client), "a" * 32)
    b_company, b_user = _user(client, db, "XRF")
    _exotel(db, b_company)
    b_call = _exotel_answered(db, b_company, b_user, _lead(client), "b" * 32)

    asked = []
    monkeypatch.setattr(exotel, "exotel_recording_url", lambda row, sid: asked.append((row.company_id, sid)) or "https://x")
    monkeypatch.setattr(exotel, "fetch_exotel_recording", lambda row, url: b"ID3")
    bind_tenant(company_id=a_company.id, db=db)
    try:
        assert call_recordings.copy_exotel_missing(db, a_company.id)["copied"] == 1
    finally:
        reset_tenant()
    assert asked == [(a_company.id, "a" * 32)]
    db.refresh(a_call)
    db.refresh(b_call)
    assert a_call.recording_path.startswith(f"{a_company.id}/")
    assert b_call.recording_path is None

    _user(client, db, "XRG")
    assert client.get(f"/api/calls/{a_call.id}/recording").status_code == 404
    login_user(client, a_user.email)
    assert client.get(f"/api/calls/{a_call.id}/recording").content == b"ID3"


def _exotel_answered(db, company, user, lead_id, sid):
    call = CallLog(
        company_id=company.id, direction="inbound", logged_at=naive_utc_now(), lead_id=lead_id,
        created_by_id=user.id, provider="exotel", provider_call_id=sid, duration_seconds=20,
    )
    db.add(call)
    db.commit()
    return call
