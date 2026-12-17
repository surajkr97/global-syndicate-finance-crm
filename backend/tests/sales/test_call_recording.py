"""Call recording on Twilio: the switch, the TwiML, the recording callback and playback (no live Twilio)."""
from unittest.mock import MagicMock, patch
from xml.etree import ElementTree

import httpx
import pytest

from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.services.sales.activity_parents import naive_utc_now
from app.utils.totp_crypto import encrypt_secret
from app.services.sales import twilio_voice
from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import login_user
from tests.sales.test_twilio_click_to_call import ACCOUNT, BRIDGE, SIG_OK, _call, _inbound, _lead, _twilio, _user

REC_SID = "RE" + "1" * 32
FETCH = "app.services.sales.twilio_voice.fetch_recording"


@pytest.fixture(autouse=True)
def _reset_auth():
    auth_limiter._buckets.clear()
    yield


def _recording_on(client):
    res = client.put("/api/telephony/connection", json={"call_recording_enabled": True})
    assert res.status_code == 200, res.text
    assert res.json()["twilio"]["recording_enabled"] is True


def _bridge(client, call_id):
    return client.post(
        f"/api/telephony/twilio/bridge?call_log_id={call_id}",
        data={"AccountSid": ACCOUNT, "CallSid": "CAparent1", "CallStatus": "in-progress"},
        headers={"X-Twilio-Signature": "sig"},
    )


def _recording_cb(client, call_id, *, sid=REC_SID, status="completed", duration="42", account=ACCOUNT):
    res = client.post(
        f"/api/telephony/twilio/recording?call_log_id={call_id}",
        data={
            "AccountSid": account, "CallSid": "CAparent1", "RecordingSid": sid,
            "RecordingStatus": status, "RecordingDuration": duration, "RecordingSource": "DialVerb",
            "RecordingUrl": f"https://api.twilio.com/2010-04-01/Accounts/{account}/Recordings/{sid}",
        },
        headers={"X-Twilio-Signature": "sig"},
    )
    assert res.status_code == 204
    return res


# ---------------------------------------------------------------- the switch and the TwiML

@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_recording_is_off_until_switched_on(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "RCA")
    _twilio(db, company)
    assert client.get("/api/telephony/connection").json()["twilio"]["recording_enabled"] is False
    call_id = _call(client, _lead(client)).json()["id"]
    res = _bridge(client, call_id)
    dial = ElementTree.fromstring(res.text).find("Dial")
    assert dial.get("record") is None
    assert dial.get("recordingStatusCallback") is None
    assert dial.find("Number").get("url") is None
    assert "<Say>" not in res.text


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_recorded_outgoing_call_tells_the_customer_and_records(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "RCB")
    _twilio(db, company)
    _recording_on(client)
    call_id = _call(client, _lead(client)).json()["id"]
    res = _bridge(client, call_id)
    root = ElementTree.fromstring(res.text)
    assert root.find("Say") is None  # the agent leg hears nothing extra
    dial = root.find("Dial")
    assert dial.get("record") == "record-from-answer"
    assert dial.get("recordingStatusCallback").endswith(f"/api/telephony/twilio/recording?call_log_id={call_id}")
    assert dial.get("recordingStatusCallbackEvent") == "completed"
    assert dial.get("recordingStatusCallbackMethod") == "POST"
    number = dial.find("Number")
    assert number.get("url").endswith("/api/telephony/twilio/notice")
    assert number.get("method") == "POST"
    assert number.get("statusCallback").endswith(f"/api/telephony/twilio/status?call_log_id={call_id}")


@patch(SIG_OK, return_value=True)
def test_recorded_incoming_call_tells_the_caller_first(mock_sig, client, db):
    company, admin = _user(client, db, "RCC")
    _twilio(db, company, default_user_id=admin.id)
    _recording_on(client)
    res = _inbound(client, "+919000044444", "CArec1")
    assert res.status_code == 200, res.text
    root = ElementTree.fromstring(res.text)
    children = [child.tag for child in root]
    assert children == ["Say", "Dial"]
    assert root.find("Say").text == twilio_voice.RECORDING_NOTICE
    dial = root.find("Dial")
    call_id = db.query(CallLog).filter(CallLog.provider_call_id == "CArec1").one().id
    assert dial.get("record") == "record-from-answer"
    assert dial.get("recordingStatusCallback").endswith(f"/api/telephony/twilio/recording?call_log_id={call_id}")


def test_notice_says_the_recording_notice(client):
    res = client.post("/api/telephony/twilio/notice")
    assert res.status_code == 200
    root = ElementTree.fromstring(res.text)
    assert [child.tag for child in root] == ["Say"]
    assert root.find("Say").text == twilio_voice.RECORDING_NOTICE


def test_switching_recording_off_again(client, db):
    company, _ = _user(client, db, "RCD")
    _twilio(db, company)
    _recording_on(client)
    res = client.put("/api/telephony/connection", json={"call_recording_enabled": False})
    assert res.json()["twilio"]["recording_enabled"] is False


def test_sales_cannot_switch_recording(client, db):
    _user(client, db, "RCE", role="sales")
    res = client.put("/api/telephony/connection", json={"call_recording_enabled": True})
    assert res.status_code == 403


# ---------------------------------------------------------------- the recording callback

@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_finished_recording_is_saved_on_the_call(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "RCF")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _recording_cb(client, call_id)
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    db.refresh(row)
    assert row.recording_sid == REC_SID
    assert row.recording_duration_seconds == 42
    body = client.get(f"/api/calls/{call_id}").json()
    assert body["has_recording"] is True
    assert body["recording_duration_seconds"] == 42


@patch(SIG_OK, return_value=False)
@patch(BRIDGE, return_value="CAparent1")
def test_recording_callback_with_bad_signature_is_ignored(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "RCG")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _recording_cb(client, call_id)
    assert db.query(CallLog).filter(CallLog.id == call_id).one().recording_sid is None


@pytest.mark.parametrize("sid,status", [("RE123", "completed"), ("../../evil", "completed"), (REC_SID, "absent")])
@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_recording_callback_ignores_junk_and_unfinished(mock_bridge, mock_sig, sid, status, client, db):
    company, _ = _user(client, db, f"RH{len(sid)}{status[0].upper()}")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _recording_cb(client, call_id, sid=sid, status=status)
    assert db.query(CallLog).filter(CallLog.id == call_id).one().recording_sid is None


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_recording_callback_never_touches_another_companys_call(mock_bridge, mock_sig, client, db):
    company_a, _ = _user(client, db, "RCI")
    _twilio(db, company_a)
    company_b, _ = _user(client, db, "RCJ")
    _twilio(db, company_b, account="ACdddddddddddddddddddddddddddddddd")
    b_call = _call(client, _lead(client)).json()["id"]
    login_user(client, "admin@rci.com")
    a_call = _call(client, _lead(client)).json()["id"]

    _recording_cb(client, b_call, account=ACCOUNT)
    assert db.query(CallLog).filter(CallLog.id == b_call).one().recording_sid is None
    _recording_cb(client, a_call, account=ACCOUNT)
    assert db.query(CallLog).filter(CallLog.id == a_call).one().recording_sid == REC_SID


# ---------------------------------------------------------------- playback

def _recorded_call(client, db, code, **user_kw):
    company, user = _user(client, db, code, **user_kw)
    _twilio(db, company)
    with patch(BRIDGE, return_value="CAparent1"):
        call_id = _call(client, _lead(client)).json()["id"]
    with patch(SIG_OK, return_value=True):
        _recording_cb(client, call_id)
    return company, user, call_id


def _org_recorded_call(db, api, org):
    row = db.query(CompanySettings).filter(CompanySettings.company_id == org.company.id).one()
    row.twilio_account_sid = ACCOUNT
    row.twilio_auth_token_encrypted = encrypt_secret("auth-token-secret")
    row.twilio_api_key_sid = "SKbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    row.twilio_api_key_secret_encrypted = encrypt_secret("api-key-secret")
    row.twilio_twiml_app_sid = "APcccccccccccccccccccccccccccccccc"
    row.twilio_phone_number = "16824284367"
    lead_id = api.new_lead()
    call = CallLog(
        company_id=org.company.id, direction="outbound", logged_at=naive_utc_now(), lead_id=lead_id,
        created_by_id=org.owner.id, provider="twilio", provider_call_id="CAx", recording_sid=REC_SID,
        recording_duration_seconds=42,
    )
    db.add(call)
    db.commit()
    return call.id


@pytest.mark.parametrize("who,expected", [
    ("owner", 200),
    ("mgr_same_team", 200),
    ("md", 200),
    ("rep_same_team", 404),
    ("rep_other_team", 404),
    ("mgr_other_team", 404),
    ("purchase", 404),
    ("other_company", 404),
])
@patch(FETCH, return_value=b"ID3-mp3-bytes")
def test_only_people_who_can_see_the_call_can_play_it(mock_fetch, who, expected, db, api, org):
    call_id = _org_recorded_call(db, api, org)
    res = api.call(who, "GET", f"/api/calls/{call_id}/recording")
    assert res.status_code == expected, res.text
    if expected == 200:
        assert res.headers["content-type"] == "audio/mpeg"
        assert "no-store" in res.headers["cache-control"]
        assert res.content == b"ID3-mp3-bytes"
        assert mock_fetch.call_args.args[1] == REC_SID
    else:
        mock_fetch.assert_not_called()


@patch(FETCH, return_value=b"ID3")
def test_another_company_cannot_play_it(mock_fetch, client, db):
    _, _, call_id = _recorded_call(client, db, "RCM")
    _user(client, db, "RCN")
    assert client.get(f"/api/calls/{call_id}/recording").status_code == 404
    mock_fetch.assert_not_called()


@patch(FETCH, return_value=b"ID3")
def test_a_call_without_recording_has_nothing_to_play(mock_fetch, client, db):
    company, _ = _user(client, db, "RCO")
    _twilio(db, company)
    with patch(BRIDGE, return_value="CAparent1"):
        call_id = _call(client, _lead(client)).json()["id"]
    res = client.get(f"/api/calls/{call_id}/recording")
    assert res.status_code == 404
    assert res.json()["detail"] == "This call has no recording"
    mock_fetch.assert_not_called()


@patch(FETCH, side_effect=twilio_voice.RecordingUnavailable("gone"))
def test_recording_deleted_at_twilio(mock_fetch, client, db):
    _, _, call_id = _recorded_call(client, db, "RCP")
    res = client.get(f"/api/calls/{call_id}/recording")
    assert res.status_code == 404
    assert res.json()["detail"] == "Twilio no longer has this recording"


@patch(FETCH, side_effect=httpx.ConnectError("down"))
def test_twilio_unreachable_is_a_502(mock_fetch, client, db):
    _, _, call_id = _recorded_call(client, db, "RCQ")
    assert client.get(f"/api/calls/{call_id}/recording").status_code == 502


@patch(FETCH, return_value=b"ID3")
def test_after_disconnecting_twilio_the_recording_cannot_be_fetched(mock_fetch, client, db):
    _, _, call_id = _recorded_call(client, db, "RCR")
    assert client.delete("/api/telephony/twilio").status_code == 200
    res = client.get(f"/api/calls/{call_id}/recording")
    assert res.status_code == 409
    mock_fetch.assert_not_called()


def test_fetch_recording_asks_twilio_for_the_mp3_with_the_api_key(db):
    from tests.helpers.factories import create_company

    row = _twilio(db, create_company(db, name="Rec RCS", company_code="RCS"))
    fake = MagicMock()
    fake.__enter__.return_value = fake
    fake.get.return_value = MagicMock(status_code=200, content=b"ID3")
    with patch("httpx.Client", return_value=fake) as ctor:
        assert twilio_voice.fetch_recording(row, REC_SID) == b"ID3"
    assert ctor.call_args.kwargs["follow_redirects"] is True
    url = fake.get.call_args.args[0]
    assert url == f"https://api.twilio.com/2010-04-01/Accounts/{ACCOUNT}/Recordings/{REC_SID}.mp3"
    assert fake.get.call_args.kwargs["auth"] == ("SKbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "api-key-secret")

    fake.get.return_value = MagicMock(status_code=404, content=b"")
    with patch("httpx.Client", return_value=fake), pytest.raises(twilio_voice.RecordingUnavailable):
        twilio_voice.fetch_recording(row, REC_SID)
    with pytest.raises(twilio_voice.RecordingUnavailable):
        twilio_voice.recording_media_url(row, "../x")
