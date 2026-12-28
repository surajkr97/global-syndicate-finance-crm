"""Exotel talk time, the Record flag on outgoing calls, and copying Exotel recordings to our server."""
import os
from datetime import timedelta
from unittest.mock import patch

import httpx
import pytest

from app.models.sales.call_log import CallLog
from app.services.sales import call_recordings
from app.services.sales import telephony as exotel
from app.services.sales.activity_parents import naive_utc_now
from app.tenancy import bind_tenant, reset_tenant
from app.utils.rate_limit import auth_limiter
from tests.sales.test_twilio_click_to_call import _exotel, _lead, _twilio, _user

API = "https://api.exotel.com/v1/Accounts/sid1/Calls"
S3_URL = "https://s3-ap-southeast-1.amazonaws.com/exotelrecordings/sid1/rec.mp3?X-Amz-Signature=abc"


@pytest.fixture(autouse=True)
def _reset_auth():
    auth_limiter._buckets.clear()
    yield


def _sid(n: int) -> str:
    return f"{n:030x}q1"


class FakeExotel:
    """Stands in for every httpx.Client the Exotel code opens, and records each request."""

    def __init__(self, monkeypatch):
        self.requests: list[httpx.Request] = []
        self.recordings: dict[str, str] = {}
        self.files: dict[str, bytes] = {}
        self.api_status = 200
        self.redirects: dict[str, str] = {}
        real = httpx.Client

        def client(*args, **kwargs):
            kwargs["transport"] = httpx.MockTransport(self._handle)
            return real(*args, **kwargs)

        monkeypatch.setattr(exotel.httpx, "Client", client)

    def _handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        if url.startswith(API + "/") and url.endswith(".json"):
            if self.api_status != 200:
                return httpx.Response(self.api_status)
            sid = url[len(API) + 1:-len(".json")]
            return httpx.Response(200, json={"Call": {"Sid": sid, "RecordingUrl": self.recordings.get(sid, "null")}})
        if url in self.redirects:
            return httpx.Response(302, headers={"Location": self.redirects[url]})
        if url in self.files:
            return httpx.Response(200, content=self.files[url])
        return httpx.Response(404)

    def hosts(self):
        return [r.url.host for r in self.requests]

    def auth_for(self, host):
        return [r.headers.get("authorization") for r in self.requests if r.url.host == host]


@pytest.fixture
def fake(monkeypatch):
    return FakeExotel(monkeypatch)


def _answered(db, company, user, lead_id, n, *, seconds=42, age=timedelta(hours=2), provider="exotel"):
    call = CallLog(
        company_id=company.id, direction="inbound", logged_at=naive_utc_now(), lead_id=lead_id,
        created_by_id=user.id, provider=provider, provider_call_id=_sid(n), duration_seconds=seconds,
    )
    db.add(call)
    db.commit()
    call.created_at = naive_utc_now() - age
    db.commit()
    return call


def _setup(client, db, code):
    company, user = _user(client, db, code)
    _exotel(db, company)
    return company, user, _lead(client)


def _run(db, company_id):
    bind_tenant(company_id=company_id, db=db)
    try:
        return call_recordings.copy_exotel_missing(db, company_id)
    finally:
        reset_tenant()


# ---------------------------------------------------------------- outgoing call talk time

def _placed(client, db, code, sid):
    company, _ = _user(client, db, code)
    _exotel(db, company)
    with patch("app.routers.sales.telephony.place_exotel_call", return_value=sid):
        assert client.post("/api/telephony/click-to-call", json={"lead_id": _lead(client)}).status_code < 300
    return company


def _call_row(db, sid):
    db.expire_all()
    return db.query(CallLog).filter(CallLog.provider_call_id == sid).one()


def test_webhook_saves_talk_time_not_total_time(client, db):
    _placed(client, db, "EXA", "CAtalk")
    res = client.post("/api/telephony/exotel/webhook", data={
        "CallSid": "CAtalk", "Status": "completed", "Duration": "31", "ConversationDuration": "12",
    })
    assert res.status_code == 204
    row = _call_row(db, "CAtalk")
    assert row.duration_seconds == 12
    assert row.outcome == "completed"


def test_webhook_json_zero_talk_time_is_kept(client, db):
    _placed(client, db, "EXB", "CAzero")
    res = client.post("/api/telephony/exotel/webhook", json={
        "CallSid": "CAzero", "Status": "no-answer", "Duration": 20, "ConversationDuration": 0,
    })
    assert res.status_code == 204
    assert _call_row(db, "CAzero").duration_seconds == 0


def test_webhook_without_talk_time_falls_back_to_duration(client, db):
    _placed(client, db, "EXC", "CAold")
    client.post("/api/telephony/exotel/webhook", data={"CallSid": "CAold", "Status": "completed", "Duration": "40"})
    assert _call_row(db, "CAold").duration_seconds == 40


# ---------------------------------------------------------------- Record flag

def _connect_body(fake, monkeypatch, row):
    def handle(request):
        fake.requests.append(request)
        return httpx.Response(200, json={"Call": {"Sid": "CAnew"}})

    monkeypatch.setattr(fake, "_handle", handle)
    assert exotel.place_exotel_call(
        row, from_phone="09876543210", to_phone="09123456789", status_callback_url="https://x.test/hook",
    ) == "CAnew"
    return dict(httpx.QueryParams(fake.requests[-1].content.decode()))


def test_outgoing_call_asks_exotel_to_record_only_when_the_switch_is_on(client, db, fake, monkeypatch):
    company, _ = _user(client, db, "EXD")
    row = _exotel(db, company)
    row.call_recording_enabled = 0
    assert "Record" not in _connect_body(fake, monkeypatch, row)
    row.call_recording_enabled = 1
    body = _connect_body(fake, monkeypatch, row)
    assert body["Record"] == "true"
    assert body["CallerId"] == "080471XXXX"
    assert str(fake.requests[-1].url) == f"{API}/connect.json"


# ---------------------------------------------------------------- copying recordings

def test_job_copies_exotel_recording_and_it_plays(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXE")
    call = _answered(db, company, user, lead_id, 1)
    fake.recordings[_sid(1)] = S3_URL
    fake.files[S3_URL] = b"ID3-exotel"

    assert _run(db, company.id) == {"copied": 1, "failed": 0, "gone": 0}
    db.refresh(call)
    assert call.recording_sid == _sid(1)
    assert call.recording_path == f"{company.id}/{call.id}-{_sid(1)}.mp3"
    assert call.recording_duration_seconds == 42
    with open(os.path.join(call_recordings.RECORDINGS_DIR, call.recording_path), "rb") as handle:
        assert handle.read() == b"ID3-exotel"
    assert fake.auth_for("api.exotel.com")[0].startswith("Basic ")
    assert fake.auth_for("s3-ap-southeast-1.amazonaws.com") == [None]

    res = client.get(f"/api/calls/{call.id}/recording")
    assert res.status_code == 200
    assert res.content == b"ID3-exotel"
    assert client.get(f"/api/calls/{call.id}").json()["has_recording"] is True

    fake.requests.clear()
    assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 0}
    assert fake.requests == []


def test_recording_on_an_exotel_host_gets_the_account_keys(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXF")
    _answered(db, company, user, lead_id, 2)
    url = "https://recordings.exotel.com/sid1/rec2.mp3"
    fake.recordings[_sid(2)] = url
    fake.files[url] = b"ID3-2"
    assert _run(db, company.id)["copied"] == 1
    assert fake.auth_for("recordings.exotel.com")[0].startswith("Basic ")


def test_no_recording_is_retried_while_fresh_then_marked(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXG")
    fresh = _answered(db, company, user, lead_id, 3, age=timedelta(minutes=5))
    old = _answered(db, company, user, lead_id, 4)
    assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 1}
    db.refresh(fresh)
    db.refresh(old)
    assert fresh.recording_path is None
    assert old.recording_path == ""
    assert old.recording_sid is None
    assert client.get(f"/api/calls/{old.id}").json()["has_recording"] is False
    assert client.get(f"/api/calls/{old.id}/recording").status_code == 404

    fake.requests.clear()
    _run(db, company.id)
    assert [r.url.path for r in fake.requests] == [f"/v1/Accounts/sid1/Calls/{_sid(3)}.json"]


def test_unanswered_old_and_twilio_calls_are_not_looked_up(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXH")
    _twilio(db, company)
    _answered(db, company, user, lead_id, 5, seconds=0)
    _answered(db, company, user, lead_id, 6, seconds=None)
    _answered(db, company, user, lead_id, 7, age=timedelta(days=8))
    _answered(db, company, user, lead_id, 8, provider="twilio")
    assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 0}
    assert fake.requests == []


def test_refused_keys_stop_the_run_without_marking_anything(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXI")
    first = _answered(db, company, user, lead_id, 9)
    second = _answered(db, company, user, lead_id, 10)
    fake.api_status = 401
    assert _run(db, company.id) == {"copied": 0, "failed": 1, "gone": 0}
    assert len(fake.requests) == 1
    for call in (first, second):
        db.refresh(call)
        assert call.recording_path is None


def test_exotel_down_leaves_it_for_the_next_run(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXJ")
    call = _answered(db, company, user, lead_id, 11)

    def down(request):
        fake.requests.append(request)
        if request.url.host == "api.exotel.com":
            return httpx.Response(200, json={"Call": {"RecordingUrl": S3_URL}})
        return httpx.Response(503)

    with patch.object(fake, "_handle", down):
        assert _run(db, company.id) == {"copied": 0, "failed": 1, "gone": 0}
    db.refresh(call)
    assert call.recording_path is None


@pytest.mark.parametrize("url", [
    "http://s3-ap-southeast-1.amazonaws.com/exotelrecordings/rec.mp3",
    "https://evil.example.com/rec.mp3",
    "https://exotel.com.evil.example/rec.mp3",
    "https://169.254.169.254/latest/meta-data",
    "https://exo tel.com/rec.mp3",
    "https:///rec.mp3",
])
def test_recording_link_outside_exotel_and_s3_is_never_fetched(url, client, db, fake):
    company, user, lead_id = _setup(client, db, "EXK")
    call = _answered(db, company, user, lead_id, 12)
    fake.recordings[_sid(12)] = url
    fake.files[url] = b"ID3-should-not-load"
    assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 1}
    assert fake.hosts() == ["api.exotel.com"]
    db.refresh(call)
    assert call.recording_path == ""


def test_redirect_away_from_exotel_and_s3_is_blocked(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXL")
    _answered(db, company, user, lead_id, 13)
    fake.recordings[_sid(13)] = S3_URL
    fake.redirects[S3_URL] = "https://evil.example.com/steal"
    fake.files["https://evil.example.com/steal"] = b"ID3-evil"
    assert _run(db, company.id)["copied"] == 0
    assert "evil.example.com" not in fake.hosts()


def test_redirect_from_exotel_to_s3_drops_the_account_keys(client, db, fake):
    company, user, lead_id = _setup(client, db, "EXM")
    _answered(db, company, user, lead_id, 14)
    url = "https://recordings.exotel.com/sid1/rec14.mp3"
    fake.recordings[_sid(14)] = url
    fake.redirects[url] = S3_URL
    fake.files[S3_URL] = b"ID3-14"
    assert _run(db, company.id)["copied"] == 1
    assert fake.auth_for("recordings.exotel.com")[0].startswith("Basic ")
    assert fake.auth_for("s3-ap-southeast-1.amazonaws.com") == [None]


def test_oversized_download_is_not_saved(client, db, fake, monkeypatch):
    monkeypatch.setattr(exotel, "MAX_RECORDING_BYTES", 10)
    company, user, lead_id = _setup(client, db, "EXN")
    call = _answered(db, company, user, lead_id, 15)
    fake.recordings[_sid(15)] = S3_URL
    fake.files[S3_URL] = b"x" * 11
    assert _run(db, company.id) == {"copied": 0, "failed": 0, "gone": 1}
    db.refresh(call)
    assert call.recording_path == ""
    assert not os.path.exists(os.path.join(call_recordings.RECORDINGS_DIR, str(company.id)))


def test_job_skips_a_company_without_exotel(client, db, fake):
    company, user = _user(client, db, "EXO")
    _answered(db, company, user, _lead(client), 16)
    assert _run(db, company.id) == {"copied": 0, "skipped": "exotel not connected"}
    assert fake.requests == []
