"""Phone-first Twilio calls: ring the agent's mobile, then the customer (no live Twilio)."""
from unittest.mock import MagicMock, patch
from xml.etree import ElementTree

import pytest

from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.models.sales.lead import Lead
from app.services.sales import twilio_voice
from app.utils.rate_limit import auth_limiter
from app.utils.totp_crypto import encrypt_secret
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company

ACCOUNT = "ACaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
SIG_OK = "app.services.sales.twilio_voice.validate_request_signature"
BRIDGE = "app.services.sales.twilio_voice.place_bridge_call"
EXOTEL = "app.routers.sales.telephony.place_exotel_call"


@pytest.fixture(autouse=True)
def _reset_auth():
    auth_limiter._buckets.clear()
    yield


def _user(client, db, code, *, role="admin", phone="919876543210"):
    company = create_company(db, name=f"Tw {code}", company_code=code)
    user = create_active_user(
        db, email=f"{role}@{code.lower()}.com", role=role, company_id=company.id, phone=phone,
    )
    login_user(client, user.email)
    return company, user


def _settings(db, company):
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company.id).first()
    if row is None:
        row = CompanySettings(company_id=company.id, company_name="Co")
        db.add(row)
        db.flush()
    return row


def _twilio(db, company, *, account=ACCOUNT, default_user_id=None):
    row = _settings(db, company)
    row.twilio_account_sid = account
    row.twilio_auth_token_encrypted = encrypt_secret("auth-token-secret")
    row.twilio_api_key_sid = "SKbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    row.twilio_api_key_secret_encrypted = encrypt_secret("api-key-secret")
    row.twilio_twiml_app_sid = "APcccccccccccccccccccccccccccccccc"
    row.twilio_phone_number = "16824284367"
    row.twilio_default_user_id = default_user_id
    row.twilio_ring_mobile_default = 1
    db.commit()
    return row


def _exotel(db, company):
    row = _settings(db, company)
    row.exotel_sid = "sid1"
    row.exotel_api_key = "sid1"
    row.exotel_api_token_encrypted = encrypt_secret("tok")
    row.exotel_caller_id = "080471XXXX"
    row.exotel_subdomain = "api.exotel.com"
    db.commit()
    return row


def _lead(client, phone="9123456789"):
    res = client.post("/api/leads", json={"name": "Ravi", "phone": phone})
    assert res.status_code in (200, 201), res.text
    return res.json()["id"]


def _call(client, lead_id, **extra):
    return client.post("/api/telephony/click-to-call", json={"lead_id": lead_id, **extra})


# ---------------------------------------------------------------- placing the call

@patch(BRIDGE, return_value="CAparent1")
def test_twilio_click_to_call_rings_agent_phone_first(mock_bridge, client, db):
    company, admin = _user(client, db, "TCA")
    _twilio(db, company)
    lead_id = _lead(client)
    res = _call(client, lead_id)
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["provider"] == "twilio"
    assert body["provider_call_id"] == "CAparent1"
    assert body["outcome"] == "initiated"
    kwargs = mock_bridge.call_args.kwargs
    assert kwargs["agent_phone"] == "+919876543210"
    assert kwargs["call_log_id"] == body["id"]
    row = db.query(CallLog).filter(CallLog.id == body["id"]).one()
    assert row.company_id == company.id
    assert row.lead_id == lead_id
    assert row.created_by_id == admin.id
    assert row.to_phone == "9123456789"
    assert row.from_phone == "919876543210"


@patch(EXOTEL, return_value="CAexo")
@patch(BRIDGE, return_value="CAtw")
def test_twilio_wins_over_exotel_while_connected(mock_bridge, mock_exotel, client, db):
    company, _ = _user(client, db, "TCB")
    _exotel(db, company)
    _twilio(db, company)
    res = _call(client, _lead(client))
    assert res.status_code == 201, res.text
    assert res.json()["provider"] == "twilio"
    mock_bridge.assert_called_once()
    mock_exotel.assert_not_called()


@patch(EXOTEL, return_value="CAexo")
@patch(BRIDGE, return_value="CAtw")
def test_disconnecting_twilio_hands_calls_back_to_exotel(mock_bridge, mock_exotel, client, db):
    company, _ = _user(client, db, "TCC")
    _exotel(db, company)
    _twilio(db, company)
    res = client.delete("/api/telephony/twilio")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["twilio"]["configured"] is False
    assert body["provider"] == "exotel"
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company.id).one()
    assert row.twilio_auth_token_encrypted is None
    assert row.twilio_api_key_secret_encrypted is None
    assert row.exotel_api_token_encrypted is not None

    call = _call(client, _lead(client))
    assert call.status_code == 201, call.text
    assert call.json()["provider"] == "exotel"
    mock_bridge.assert_not_called()
    mock_exotel.assert_called_once()


def test_only_admin_or_md_can_disconnect_twilio(client, db):
    company, _ = _user(client, db, "TCD", role="sales")
    _twilio(db, company)
    res = client.delete("/api/telephony/twilio")
    assert res.status_code == 403
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company.id).one()
    assert row.twilio_account_sid == ACCOUNT


@patch(BRIDGE, return_value="CAtw")
def test_twilio_click_to_call_needs_the_callers_own_phone(mock_bridge, client, db):
    company, _ = _user(client, db, "TCE", phone=None)
    _twilio(db, company)
    lead_id = _lead(client)
    res = _call(client, lead_id, from_phone="919999999999")
    assert res.status_code == 400
    assert "mobile number" in res.json()["detail"]
    mock_bridge.assert_not_called()
    assert db.query(CallLog).filter(CallLog.company_id == company.id).count() == 0


@patch(BRIDGE, return_value="CAtw")
def test_twilio_click_to_call_ignores_a_supplied_from_phone(mock_bridge, client, db):
    company, _ = _user(client, db, "TCF")
    _twilio(db, company)
    res = _call(client, _lead(client), from_phone="919999999999")
    assert res.status_code == 201, res.text
    assert mock_bridge.call_args.kwargs["agent_phone"] == "+919876543210"


@patch(BRIDGE, side_effect=RuntimeError("twilio down"))
def test_twilio_failure_returns_502_and_leaves_no_call_row(mock_bridge, client, db):
    company, _ = _user(client, db, "TCG")
    _twilio(db, company)
    res = _call(client, _lead(client))
    assert res.status_code == 502
    assert "Twilio could not place the call" in res.json()["detail"]
    assert db.query(CallLog).filter(CallLog.company_id == company.id).count() == 0


@patch(BRIDGE, return_value="CAtw")
def test_twilio_click_to_call_rejects_another_companys_lead(mock_bridge, client, db):
    company, _ = _user(client, db, "TCH")
    _twilio(db, company)
    _user(client, db, "TCI")
    foreign = _lead(client)
    login_user(client, "admin@tch.com")
    res = _call(client, foreign)
    assert res.status_code in (400, 404)
    mock_bridge.assert_not_called()
    own = _call(client, _lead(client))
    assert own.status_code == 201, own.text


def test_place_bridge_call_sends_the_right_request(db):
    company = create_company(db, name="Tw TCJ", company_code="TCJ")
    row = _twilio(db, company)
    fake = MagicMock()
    fake.calls.create.return_value = MagicMock(sid="CAparent9")
    with patch("twilio.rest.Client", return_value=fake) as ctor:
        sid = twilio_voice.place_bridge_call(row, agent_phone="+919876543210", call_log_id=77)
    assert sid == "CAparent9"
    ctor.assert_called_once_with("SKbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "api-key-secret", ACCOUNT)
    kwargs = fake.calls.create.call_args.kwargs
    assert kwargs["to"] == "+919876543210"
    assert kwargs["from_"] == "+16824284367"
    assert kwargs["url"].endswith("/api/telephony/twilio/bridge?call_log_id=77")
    assert kwargs["status_callback"].endswith("/api/telephony/twilio/status?call_log_id=77&leg=agent")
    assert kwargs["timeout"] == twilio_voice.AGENT_RING_SECONDS


# ---------------------------------------------------------------- bridge webhook

def _bridge(client, call_log_id, account=ACCOUNT):
    return client.post(
        f"/api/telephony/twilio/bridge?call_log_id={call_log_id}",
        data={"AccountSid": account, "CallSid": "CAparent1", "CallStatus": "in-progress"},
        headers={"X-Twilio-Signature": "sig"},
    )


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_bridge_dials_the_customer_from_the_company_number(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCK")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    res = _bridge(client, call_id)
    assert res.status_code == 200
    assert "application/xml" in res.headers["content-type"]
    dial = ElementTree.fromstring(res.text).find("Dial")
    assert dial.get("callerId") == "+16824284367"
    assert dial.get("statusCallback") is None
    number = dial.find("Number")
    assert number.text == "+919123456789"
    assert number.get("statusCallback").endswith(f"/api/telephony/twilio/status?call_log_id={call_id}")
    assert number.get("statusCallbackEvent") == "initiated ringing answered completed"
    assert number.get("statusCallbackMethod") == "POST"


@patch(SIG_OK, return_value=False)
@patch(BRIDGE, return_value="CAparent1")
def test_bridge_with_bad_signature_does_not_dial(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCL")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    res = _bridge(client, call_id)
    assert res.status_code == 200
    assert "<Dial" not in res.text
    assert "<Hangup/>" in res.text


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_bridge_never_dials_another_companys_call(mock_bridge, mock_sig, client, db):
    company_a, _ = _user(client, db, "TCM")
    _twilio(db, company_a)
    company_b, _ = _user(client, db, "TCN")
    _twilio(db, company_b, account="ACdddddddddddddddddddddddddddddddd")
    b_call = _call(client, _lead(client)).json()["id"]
    login_user(client, "admin@tcm.com")
    a_call = _call(client, _lead(client)).json()["id"]

    assert "<Dial" not in _bridge(client, b_call, account=ACCOUNT).text
    assert "<Dial" in _bridge(client, a_call, account=ACCOUNT).text


@patch(SIG_OK, return_value=True)
def test_bridge_with_a_junk_call_id_hangs_up(mock_sig, client, db):
    company, _ = _user(client, db, "TCO")
    _twilio(db, company)
    res = _bridge(client, "abc")
    assert res.status_code == 200
    assert "<Dial" not in res.text


# ---------------------------------------------------------------- status callbacks

def _status(client, call_id, status, *, leg=None, call_sid="CAparent1", parent=None, duration=None, account=ACCOUNT):
    url = f"/api/telephony/twilio/status?call_log_id={call_id}"
    if leg:
        url += f"&leg={leg}"
    data = {"AccountSid": account, "CallSid": call_sid, "CallStatus": status}
    if parent:
        data["ParentCallSid"] = parent
    if duration is not None:
        data["CallDuration"] = str(duration)
    res = client.post(url, data=data, headers={"X-Twilio-Signature": "sig"})
    assert res.status_code == 204
    return res


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_agent_not_answering_is_logged(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCP")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _status(client, call_id, "no-answer", leg="agent")
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "agent-no-answer"
    assert row.ended_at is not None
    assert row.duration_seconds is None


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_customer_leg_sets_outcome_and_agent_completion_keeps_it(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCQ")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _status(client, call_id, "ringing", call_sid="CAchild1", parent="CAparent1")
    _status(client, call_id, "completed", call_sid="CAchild1", parent="CAparent1", duration=65)
    _status(client, call_id, "completed", leg="agent", duration=80)
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "completed"
    assert row.duration_seconds == 65
    assert row.provider_call_id == "CAparent1"
    assert row.ended_at is not None


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_customer_not_answering_is_kept_after_agent_hangs_up(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCR")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _status(client, call_id, "no-answer", call_sid="CAchild1", parent="CAparent1")
    _status(client, call_id, "completed", leg="agent", duration=40)
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "no-answer"


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_agent_completion_without_a_customer_leg_is_failed(mock_bridge, mock_sig, client, db):
    company, _ = _user(client, db, "TCS")
    _twilio(db, company)
    call_id = _call(client, _lead(client)).json()["id"]
    _status(client, call_id, "completed", leg="agent", duration=5)
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "failed"
    assert row.ended_at is not None


@patch(SIG_OK, return_value=True)
@patch(BRIDGE, return_value="CAparent1")
def test_status_never_updates_another_companys_call(mock_bridge, mock_sig, client, db):
    company_a, _ = _user(client, db, "TCT")
    _twilio(db, company_a)
    company_b, _ = _user(client, db, "TCU")
    _twilio(db, company_b, account="ACdddddddddddddddddddddddddddddddd")
    b_call = _call(client, _lead(client)).json()["id"]
    _status(client, b_call, "busy", leg="agent", account=ACCOUNT)
    row = db.query(CallLog).filter(CallLog.id == b_call).one()
    assert row.outcome == "initiated"
    _status(client, b_call, "busy", leg="agent", account="ACdddddddddddddddddddddddddddddddd")
    db.refresh(row)
    assert row.outcome == "agent-busy"


# ---------------------------------------------------------------- inbound

def _inbound(client, from_phone, call_sid):
    return client.post(
        "/api/telephony/twilio/inbound",
        data={"AccountSid": ACCOUNT, "To": "+16824284367", "From": from_phone, "CallSid": call_sid},
        headers={"X-Twilio-Signature": "sig"},
    )


@patch(SIG_OK, return_value=True)
def test_inbound_from_an_unknown_number_creates_a_lead_and_rings_the_default_person(mock_sig, client, db):
    company, admin = _user(client, db, "TCV")
    _twilio(db, company, default_user_id=admin.id)
    res = _inbound(client, "+919000011111", "CAin1")
    assert res.status_code == 200, res.text
    dial = ElementTree.fromstring(res.text).find("Dial")
    client_leg, mobile_leg = dial.find("Client"), dial.find("Number")
    assert client_leg.text == f"user:{admin.id}"
    assert mobile_leg.text == "+919876543210"
    for leg in (client_leg, mobile_leg):
        assert "/api/telephony/twilio/status?call_log_id=" in leg.get("statusCallback")
    lead = db.query(Lead).filter(Lead.company_id == company.id, Lead.phone == "919000011111").one()
    assert lead.name == "Caller 919000011111"
    row = db.query(CallLog).filter(CallLog.provider_call_id == "CAin1").one()
    assert row.lead_id == lead.id


@patch(SIG_OK, return_value=True)
def test_inbound_from_a_known_lead_creates_no_new_lead(mock_sig, client, db):
    company, admin = _user(client, db, "TCW")
    _twilio(db, company, default_user_id=admin.id)
    lead_id = _lead(client, phone="9000022222")
    before = db.query(Lead).filter(Lead.company_id == company.id).count()
    res = _inbound(client, "+919000022222", "CAin2")
    assert res.status_code == 200, res.text
    assert db.query(Lead).filter(Lead.company_id == company.id).count() == before
    row = db.query(CallLog).filter(CallLog.provider_call_id == "CAin2").one()
    assert row.lead_id == lead_id


# ---------------------------------------------------------------- admin sets the mobile number

def test_admin_sets_a_users_mobile_number(client, db):
    company, admin = _user(client, db, "TCX")
    sales = create_active_user(db, email="sales@tcx.com", role="sales", company_id=company.id)
    login_user(client, admin.email)
    res = client.put(f"/api/admin/users/{sales.id}", json={"phone": "+91 98111 22333"})
    assert res.status_code == 200, res.text
    db.refresh(sales)
    assert sales.phone == "919811122333"
    assert twilio_voice.to_e164(sales.phone) == "+919811122333"

    bad = client.put(f"/api/admin/users/{sales.id}", json={"phone": "12345"})
    assert bad.status_code == 400
    db.refresh(sales)
    assert sales.phone == "919811122333"

    cleared = client.put(f"/api/admin/users/{sales.id}", json={"phone": ""})
    assert cleared.status_code == 200, cleared.text
    db.refresh(sales)
    assert sales.phone is None


def test_admin_cannot_set_another_companys_user_phone(client, db):
    _user(client, db, "TCY")
    other = create_company(db, name="Tw TCZ", company_code="TCZ")
    outsider = create_active_user(db, email="sales@tcz.com", role="sales", company_id=other.id, phone="919000000000")
    res = client.put(f"/api/admin/users/{outsider.id}", json={"phone": "919811122333"})
    assert res.status_code == 404
    db.refresh(outsider)
    assert outsider.phone == "919000000000"


def test_admin_user_page_reports_active_and_last_seen(client, db):
    from datetime import datetime, timezone
    company, admin = _user(client, db, "TDA")
    admin.last_active_at = datetime(2026, 12, 17, 6, 30, tzinfo=timezone.utc)
    db.commit()
    body = client.get(f"/api/admin/users/{admin.id}").json()
    assert body["is_active"] is True
    assert body["last_login"].startswith("2026-12-17T12:00:00+05:30")
    assert body["created_at"].endswith("+05:30")


@patch(SIG_OK, return_value=True)
def test_inbound_answered_on_mobile_is_not_undone_by_the_browser_leg(mock_sig, client, db):
    company, admin = _user(client, db, "TDB")
    _twilio(db, company, default_user_id=admin.id)
    assert _inbound(client, "+919000033333", "CAin3").status_code == 200
    call_id = db.query(CallLog).filter(CallLog.provider_call_id == "CAin3").one().id
    _status(client, call_id, "ringing", call_sid="CAmob", parent="CAin3")
    _status(client, call_id, "in-progress", call_sid="CAmob", parent="CAin3")
    _status(client, call_id, "completed", call_sid="CAmob", parent="CAin3", duration=48)
    _status(client, call_id, "canceled", call_sid="CAweb", parent="CAin3", duration=0)
    _status(client, call_id, "ringing", call_sid="CAweb", parent="CAin3")
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "completed"
    assert row.duration_seconds == 48
    assert row.provider_call_id == "CAin3"


@patch(SIG_OK, return_value=True)
def test_inbound_nobody_answering_ends_as_no_answer(mock_sig, client, db):
    company, admin = _user(client, db, "TDC")
    _twilio(db, company, default_user_id=admin.id)
    assert _inbound(client, "+919000044444", "CAin4").status_code == 200
    call_id = db.query(CallLog).filter(CallLog.provider_call_id == "CAin4").one().id
    _status(client, call_id, "no-answer", call_sid="CAmob", parent="CAin4")
    row = db.query(CallLog).filter(CallLog.id == call_id).one()
    assert row.outcome == "no-answer"
    assert row.ended_at is not None
