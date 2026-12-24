"""Call recordings copied to our own server: the job, playback from the copy, and edge cases (no live Twilio)."""
import os
from datetime import timedelta
from unittest.mock import patch

import httpx
import pytest

from app.models.sales.call_log import CallLog
from app.services.sales import call_recordings, twilio_voice
from app.services.sales.activity_parents import naive_utc_now
from app.tenancy import bind_tenant, reset_tenant
from app.utils.rate_limit import auth_limiter
from tests.sales.test_twilio_click_to_call import _lead, _twilio, _user

FETCH = "app.services.sales.twilio_voice.fetch_recording"


def _sid(n: int) -> str:
    return "RE" + f"{n:032x}"


@pytest.fixture(autouse=True)
def _reset_auth():
    auth_limiter._buckets.clear()
    yield


def _recorded(db, company, user, lead_id, n, *, age=timedelta(hours=2), path=None):
    call = CallLog(
        company_id=company.id, direction="outbound", logged_at=naive_utc_now(), lead_id=lead_id,
        created_by_id=user.id, provider="twilio", provider_call_id=f"CA{n}", recording_sid=_sid(n),
        recording_duration_seconds=30, recording_path=path,
    )
    db.add(call)
    db.commit()
    call.created_at = naive_utc_now() - age
    db.commit()
    return call


def _setup(client, db, code):
    company, user = _user(client, db, code)
    _twilio(db, company)
    return company, user, _lead(client)


def _run(db, company_id):
    bind_tenant(company_id=company_id, db=db)
    try:
        return call_recordings.copy_missing(db, company_id)
    finally:
        reset_tenant()


def _on_disk(call):
    return os.path.join(call_recordings.RECORDINGS_DIR, call.recording_path)


def test_job_copies_recordings_to_our_server(client, db):
    company, user, lead_id = _setup(client, db, "CRA")
    first = _recorded(db, company, user, lead_id, 1)
    second = _recorded(db, company, user, lead_id, 2)
    with patch(FETCH, side_effect=lambda row, sid: b"ID3-" + sid.encode()) as fetch:
        assert _run(db, company.id) == {"copied": 2, "failed": 0, "gone": 0}
    assert [c.args[1] for c in fetch.call_args_list] == [_sid(2), _sid(1)]
    for call in (first, second):
        db.refresh(call)
        assert call.recording_path == f"{company.id}/{call.id}-{call.recording_sid}.mp3"
        with open(_on_disk(call), "rb") as handle:
            assert handle.read() == b"ID3-" + call.recording_sid.encode()
    assert not [f for f in os.listdir(os.path.dirname(_on_disk(first))) if f.endswith(".part")]

    with patch(FETCH) as fetch:
        assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 0}
        fetch.assert_not_called()


def test_saved_copy_plays_without_asking_twilio(client, db):
    company, user, lead_id = _setup(client, db, "CRB")
    call = _recorded(db, company, user, lead_id, 3)
    with patch(FETCH, return_value=b"ID3-saved"):
        _run(db, company.id)
    with patch(FETCH, side_effect=AssertionError("must not ask Twilio")):
        res = client.get(f"/api/calls/{call.id}/recording")
    assert res.status_code == 200, res.text
    assert res.content == b"ID3-saved"
    assert res.headers["content-type"] == "audio/mpeg"
    assert "no-store" in res.headers["cache-control"]


def test_saved_copy_still_plays_after_twilio_is_disconnected(client, db):
    company, user, lead_id = _setup(client, db, "CRC")
    call = _recorded(db, company, user, lead_id, 4)
    with patch(FETCH, return_value=b"ID3-kept"):
        _run(db, company.id)
    assert client.delete("/api/telephony/twilio").status_code == 200
    res = client.get(f"/api/calls/{call.id}/recording")
    assert res.status_code == 200
    assert res.content == b"ID3-kept"


def test_playing_before_the_job_saves_a_copy(client, db):
    company, user, lead_id = _setup(client, db, "CRD")
    call = _recorded(db, company, user, lead_id, 5)
    with patch(FETCH, return_value=b"ID3-first-play"):
        assert client.get(f"/api/calls/{call.id}/recording").content == b"ID3-first-play"
    db.refresh(call)
    assert call.recording_path
    with patch(FETCH) as fetch:
        assert client.get(f"/api/calls/{call.id}/recording").content == b"ID3-first-play"
        fetch.assert_not_called()


def test_missing_file_on_disk_is_fetched_again(client, db):
    company, user, lead_id = _setup(client, db, "CRE")
    call = _recorded(db, company, user, lead_id, 6)
    with patch(FETCH, return_value=b"ID3-a"):
        _run(db, company.id)
    db.refresh(call)
    os.remove(_on_disk(call))
    with patch(FETCH, return_value=b"ID3-b") as fetch:
        assert client.get(f"/api/calls/{call.id}/recording").content == b"ID3-b"
        fetch.assert_called_once()


def test_recording_twilio_no_longer_has_is_marked_and_not_retried(client, db):
    company, user, lead_id = _setup(client, db, "CRF")
    call = _recorded(db, company, user, lead_id, 7)
    gone = twilio_voice.RecordingUnavailable("twilio returned 404", status_code=404)
    with patch(FETCH, side_effect=gone):
        assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 1}
    db.refresh(call)
    assert call.recording_path == ""
    with patch(FETCH) as fetch:
        _run(db, company.id)
        res = client.get(f"/api/calls/{call.id}/recording")
        fetch.assert_not_called()
    assert res.status_code == 404
    assert res.json()["detail"] == "Twilio no longer has this recording"
    listed = client.get(f"/api/calls?lead_id={lead_id}").json()
    rows = listed if isinstance(listed, list) else listed.get("items") or listed.get("calls") or []
    assert [r["has_recording"] for r in rows if r["id"] == call.id] == [False]


def test_fresh_recording_missing_at_twilio_is_tried_again_later(client, db):
    company, user, lead_id = _setup(client, db, "CRG")
    call = _recorded(db, company, user, lead_id, 8, age=timedelta(minutes=5))
    with patch(FETCH, side_effect=twilio_voice.RecordingUnavailable("404", status_code=404)):
        assert _run(db, company.id)["failed"] == 1
    db.refresh(call)
    assert call.recording_path is None


def test_refused_keys_stop_the_run_without_marking_anything(client, db):
    company, user, lead_id = _setup(client, db, "CRH")
    calls = [_recorded(db, company, user, lead_id, n) for n in (9, 10)]
    with patch(FETCH, side_effect=twilio_voice.RecordingUnavailable("401", status_code=401)) as fetch:
        assert _run(db, company.id) == {"copied": 0, "failed": 1, "gone": 0}
        assert fetch.call_count == 1
    for call in calls:
        db.refresh(call)
        assert call.recording_path is None


def test_twilio_down_leaves_it_for_the_next_run(client, db):
    company, user, lead_id = _setup(client, db, "CRI")
    call = _recorded(db, company, user, lead_id, 11)
    with patch(FETCH, side_effect=httpx.ConnectError("down")):
        assert _run(db, company.id) == {"copied": 0, "failed": 1, "gone": 0}
    db.refresh(call)
    assert call.recording_path is None


def test_job_skips_a_company_without_twilio(client, db):
    company, user = _user(client, db, "CRJ")
    with patch(FETCH) as fetch:
        assert _run(db, company.id) == {"copied": 0, "skipped": "twilio not connected"}
        fetch.assert_not_called()


def test_short_of_disk_space_saves_nothing(client, db, monkeypatch):
    company, user, lead_id = _setup(client, db, "CRK")
    call = _recorded(db, company, user, lead_id, 12)
    monkeypatch.setattr(call_recordings, "MIN_FREE_BYTES", 10 ** 18)
    with patch(FETCH, return_value=b"ID3"):
        assert _run(db, company.id) == {"copied": 0, "failed": 1, "gone": 0}
    db.refresh(call)
    assert call.recording_path is None


@pytest.mark.parametrize("path", ["../../etc/passwd", "/etc/passwd", "1/../../outside.mp3"])
def test_a_path_outside_the_recordings_folder_is_never_served(path, client, db):
    company, user, lead_id = _setup(client, db, "CRL")
    call = _recorded(db, company, user, lead_id, 13, path=path)
    assert call_recordings.stored_file(call) is None
    with patch(FETCH, return_value=b"ID3-from-twilio"):
        assert client.get(f"/api/calls/{call.id}/recording").content == b"ID3-from-twilio"


def test_a_new_recording_for_the_call_replaces_the_saved_copy(client, db):
    company, user, lead_id = _setup(client, db, "CRM")
    call = _recorded(db, company, user, lead_id, 14)
    with patch(FETCH, return_value=b"ID3-old"):
        _run(db, company.id)
    db.refresh(call)
    assert call.recording_path

    assert twilio_voice.apply_recording(
        db, company_id=company.id, call_log_id=call.id, recording_sid=_sid(15),
        recording_status="completed", recording_duration="9",
    )
    db.refresh(call)
    assert call.recording_path is None
    with patch(FETCH, return_value=b"ID3-new") as fetch:
        assert client.get(f"/api/calls/{call.id}/recording").content == b"ID3-new"
        assert fetch.call_args.args[1] == _sid(15)

    assert twilio_voice.apply_recording(
        db, company_id=company.id, call_log_id=call.id, recording_sid=_sid(15),
        recording_status="completed", recording_duration="9",
    )
    db.refresh(call)
    assert call.recording_path.endswith(f"-{_sid(15)}.mp3")
