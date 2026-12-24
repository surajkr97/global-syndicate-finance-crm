"""Twilio Voice softphone: tokens, TwiML, inbound routing, status updates."""
from __future__ import annotations

import re
from typing import Optional
from xml.sax.saxutils import escape

from sqlalchemy.orm import Session

from app.config import settings as app_settings
from app.models.core.company_settings import CompanySettings
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.lead import Lead
from app.services.sales.activity_parents import naive_utc_now
from app.services.sales.phone_match import find_client_by_phone, find_lead_by_phone  # noqa: F401
from app.utils.helpers import normalize_phone, phone_variants
from app.utils.totp_crypto import decrypt_secret, encrypt_secret


def client_identity(user_id: int) -> str:
    return f"user:{int(user_id)}"


def parse_client_identity(identity: Optional[str]) -> Optional[int]:
    if not identity:
        return None
    value = str(identity).strip()
    if value.startswith("client:"):
        value = value[len("client:") :]
    if not value.startswith("user:"):
        return None
    try:
        return int(value.split(":", 1)[1])
    except (TypeError, ValueError, IndexError):
        return None


def to_e164(phone: Optional[str]) -> Optional[str]:
    digits = normalize_phone(phone)
    if not digits:
        return None
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 10:
        digits = f"91{digits}"
    elif len(digits) == 11 and digits.startswith("0"):
        digits = f"91{digits[1:]}"
    return f"+{digits}"


def twilio_configured(row: Optional[CompanySettings]) -> bool:
    if row is None:
        return False
    if not (
        (row.twilio_account_sid or "").strip()
        and (row.twilio_auth_token_encrypted or "").strip()
        and (row.twilio_api_key_sid or "").strip()
        and (row.twilio_api_key_secret_encrypted or "").strip()
        and (row.twilio_twiml_app_sid or "").strip()
        and (row.twilio_phone_number or "").strip()
    ):
        return False
    # Secrets are Fernet-encrypted with SECRET_KEY. Non-empty blobs from another
    # environment (e.g. local CRM writing to shared Neon) must not count as configured.
    try:
        return bool(auth_token(row).strip() and api_key_secret(row).strip())
    except Exception:
        return False


def save_auth_token(row: CompanySettings, token: str) -> None:
    row.twilio_auth_token_encrypted = encrypt_secret(token)


def save_api_key_secret(row: CompanySettings, secret: str) -> None:
    row.twilio_api_key_secret_encrypted = encrypt_secret(secret)


def auth_token(row: CompanySettings) -> str:
    return decrypt_secret(row.twilio_auth_token_encrypted)


def api_key_secret(row: CompanySettings) -> str:
    return decrypt_secret(row.twilio_api_key_secret_encrypted)


def serialize_twilio(row: Optional[CompanySettings]) -> dict:
    configured = twilio_configured(row)
    if row is None or row.twilio_ring_mobile_default is None:
        ring_default = True
    else:
        ring_default = bool(row.twilio_ring_mobile_default)
    return {
        "configured": configured,
        "account_sid": (row.twilio_account_sid if row and configured else None),
        "api_key_sid": (row.twilio_api_key_sid if row and configured else None),
        "twiml_app_sid": (row.twilio_twiml_app_sid if row and configured else None),
        "phone_number": (row.twilio_phone_number if row else None) or None,
        "default_user_id": (row.twilio_default_user_id if row else None),
        "ring_mobile_default": ring_default,
        "recording_enabled": recording_enabled(row),
        "urls": {"voice": voice_url(), "inbound": inbound_url(), "status": status_url()},
    }


def recording_enabled(row: Optional[CompanySettings]) -> bool:
    return bool(row is not None and row.call_recording_enabled)


def webhook_base() -> str:
    return (app_settings.PUBLIC_API_URL or "").rstrip("/")


def voice_url() -> str:
    return f"{webhook_base()}/api/telephony/twilio/voice"


def inbound_url() -> str:
    return f"{webhook_base()}/api/telephony/twilio/inbound"


def status_url() -> str:
    return f"{webhook_base()}/api/telephony/twilio/status"


def bridge_url(call_log_id: int) -> str:
    return f"{webhook_base()}/api/telephony/twilio/bridge?call_log_id={int(call_log_id)}"


def notice_url() -> str:
    return f"{webhook_base()}/api/telephony/twilio/notice"


def recording_callback_url(call_log_id: int) -> str:
    return f"{webhook_base()}/api/telephony/twilio/recording?call_log_id={int(call_log_id)}"


def recording_callback_for(row: CompanySettings, call_log_id: int) -> Optional[str]:
    return recording_callback_url(call_log_id) if recording_enabled(row) else None


AGENT_LEG = "agent"
AGENT_RING_SECONDS = 30


def place_bridge_call(row: CompanySettings, *, agent_phone: str, call_log_id: int) -> str:
    """Ring the agent's phone; once they answer, the bridge webhook dials the customer."""
    from twilio.rest import Client as TwilioClient

    client = TwilioClient(
        row.twilio_api_key_sid.strip(),
        api_key_secret(row),
        row.twilio_account_sid.strip(),
    )
    call = client.calls.create(
        to=agent_phone,
        from_=to_e164(row.twilio_phone_number),
        url=bridge_url(call_log_id),
        method="POST",
        status_callback=f"{status_url()}?call_log_id={int(call_log_id)}&leg={AGENT_LEG}",
        status_callback_method="POST",
        status_callback_event=["completed"],
        timeout=AGENT_RING_SECONDS,
    )
    return call.sid


def mint_access_token(row: CompanySettings, *, user_id: int, ttl_seconds: int = 3600) -> str:
    from twilio.jwt.access_token import AccessToken
    from twilio.jwt.access_token.grants import VoiceGrant

    token = AccessToken(
        row.twilio_account_sid.strip(),
        row.twilio_api_key_sid.strip(),
        api_key_secret(row),
        identity=client_identity(user_id),
        ttl=ttl_seconds,
    )
    grant = VoiceGrant(
        outgoing_application_sid=row.twilio_twiml_app_sid.strip(),
        incoming_allow=True,
    )
    token.add_grant(grant)
    return token.to_jwt()


def validate_request_signature(
    row: CompanySettings,
    *,
    url: str,
    params: dict,
    signature: Optional[str],
    extra_urls: Optional[list[str]] = None,
) -> bool:
    if not signature:
        return False
    from twilio.request_validator import RequestValidator

    validator = RequestValidator(auth_token(row))
    candidates: list[str] = []
    for candidate in [url, *(extra_urls or [])]:
        if not candidate:
            continue
        if candidate not in candidates:
            candidates.append(candidate)
        # Trailing-slash variants trip signature checks behind ngrok/proxies.
        trimmed = candidate.rstrip("/")
        if trimmed and trimmed not in candidates:
            candidates.append(trimmed)
    return any(validator.validate(candidate, params, signature) for candidate in candidates)


def gateway_error_twiml(message: str = "We could not complete your call.") -> str:
    return _say_twiml(message)


def resolve_caller_id(row: CompanySettings, user: Optional[User] = None) -> str:
    """Outbound Dial callerId must be a number on the Twilio account.

    User.twilio_phone_number is an optional personal Twilio DID for inbound routing,
    not a personal mobile. Prefer the company Twilio number for Dial so a mistaken
    mobile override does not trigger Client error 31005.
    """
    company = to_e164(row.twilio_phone_number)
    personal = to_e164(user.twilio_phone_number) if user is not None else None
    # Allow a personal DID only when it is the same as the company number, or when
    # no company number exists. Never dial out presenting an arbitrary mobile.
    if company and personal and personal != company:
        return company
    if personal:
        return personal
    if company:
        return company
    raise RuntimeError("Twilio phone number is not configured")


def ring_mobile_for(user: User, row: CompanySettings) -> bool:
    if user.twilio_ring_mobile is not None:
        return bool(user.twilio_ring_mobile)
    if row.twilio_ring_mobile_default is None:
        return True
    return bool(row.twilio_ring_mobile_default)


def find_settings_by_twilio_number(db: Session, to_phone: Optional[str]) -> Optional[CompanySettings]:
    variants = phone_variants(to_phone)
    if not variants:
        return None
    rows = db.query(CompanySettings).filter(CompanySettings.twilio_phone_number.isnot(None)).all()
    for row in rows:
        if phone_variants(row.twilio_phone_number) & variants:
            return row
    return None


def find_user_by_twilio_number(db: Session, *, company_id: int, to_phone: Optional[str]) -> Optional[User]:
    variants = phone_variants(to_phone)
    if not variants:
        return None
    users = (
        db.query(User)
        .filter(User.company_id == company_id, User.twilio_phone_number.isnot(None), User.is_active.is_(True))
        .all()
    )
    for user in users:
        if phone_variants(user.twilio_phone_number) & variants:
            return user
    return None


def pick_inbound_agent(
    db: Session,
    *,
    row: CompanySettings,
    to_phone: Optional[str],
    from_phone: Optional[str],
) -> tuple[User, Optional[Lead], Optional[Client]]:
    company_id = row.company_id
    lead = find_lead_by_phone(db, company_id=company_id, from_phone=from_phone)
    client = None if lead else find_client_by_phone(db, company_id=company_id, from_phone=from_phone)

    agent: Optional[User] = None
    if lead and lead.assigned_to_id:
        agent = (
            db.query(User)
            .filter(User.id == lead.assigned_to_id, User.company_id == company_id, User.is_active.is_(True))
            .first()
        )
    if agent is None and client and client.assigned_to_id:
        agent = (
            db.query(User)
            .filter(User.id == client.assigned_to_id, User.company_id == company_id, User.is_active.is_(True))
            .first()
        )
    if agent is None:
        agent = find_user_by_twilio_number(db, company_id=company_id, to_phone=to_phone)
    if agent is None and row.twilio_default_user_id:
        agent = (
            db.query(User)
            .filter(
                User.id == row.twilio_default_user_id,
                User.company_id == company_id,
                User.is_active.is_(True),
            )
            .first()
        )
    if agent is None:
        raise LookupError("No agent available for inbound call")
    return agent, lead, client


def _say_twiml(message: str) -> str:
    return f'<?xml version="1.0" encoding="UTF-8"?><Response><Say>{escape(message)}</Say><Hangup/></Response>'


# Twilio reads statusCallback on the <Number>/<Client> nouns, never on <Dial>.
_LEG_EVENTS = "initiated ringing answered completed"


def _report_leg(status_callback: str) -> dict:
    return {
        "status_callback": status_callback,
        "status_callback_event": _LEG_EVENTS,
        "status_callback_method": "POST",
    }


RECORDING_NOTICE = "This call may be recorded for quality and training purposes."


def _record(recording_callback: Optional[str]) -> dict:
    """<Dial> attributes that record both sides, mixed to one channel, once the call is answered."""
    if not recording_callback:
        return {}
    return {
        "record": "record-from-answer",
        "recording_status_callback": recording_callback,
        "recording_status_callback_event": "completed",
        "recording_status_callback_method": "POST",
    }


def notice_twiml() -> str:
    from twilio.twiml.voice_response import VoiceResponse

    response = VoiceResponse()
    response.say(RECORDING_NOTICE)
    return str(response)


def outbound_dial_twiml(
    *, to_phone: str, caller_id: str, status_callback: str, recording_callback: Optional[str] = None,
) -> str:
    from twilio.twiml.voice_response import VoiceResponse

    response = VoiceResponse()
    dial = response.dial(
        caller_id=to_e164(caller_id) or caller_id, answer_on_bridge=True, **_record(recording_callback),
    )
    number = {**_report_leg(status_callback)}
    if recording_callback:
        # <Number url> runs on the customer's side once they answer, before the two are joined.
        number.update(url=notice_url(), method="POST")
    dial.number(to_e164(to_phone) or to_phone, **number)
    return str(response)


def inbound_dial_twiml(
    *,
    agent: User,
    row: CompanySettings,
    status_callback: str,
    recording_callback: Optional[str] = None,
) -> str:
    from twilio.twiml.voice_response import VoiceResponse

    response = VoiceResponse()
    if recording_callback:
        response.say(RECORDING_NOTICE)
    dial = response.dial(timeout=30, answer_on_bridge=True, **_record(recording_callback))
    dial.client(client_identity(agent.id), **_report_leg(status_callback))
    if ring_mobile_for(agent, row):
        mobile = to_e164(agent.phone)
        if mobile:
            dial.number(mobile, **_report_leg(status_callback))
    return str(response)


def no_agent_twiml() -> str:
    return _say_twiml("Sorry, no one is available to take your call right now.")


def apply_twilio_status(
    db: Session,
    *,
    call_sid: Optional[str],
    parent_call_sid: Optional[str],
    call_status: Optional[str],
    call_duration: Optional[str],
    call_log_id: Optional[int] = None,
    company_id: Optional[int] = None,
    leg: Optional[str] = None,
) -> None:
    def calls():
        query = db.query(CallLog)
        if company_id is not None:
            query = query.filter(CallLog.company_id == company_id)
        return query

    row: Optional[CallLog] = None
    if call_log_id is not None:
        row = calls().filter(CallLog.id == int(call_log_id)).first()
    if row is None and call_sid:
        row = calls().filter(CallLog.provider_call_id == str(call_sid)).first()
    if row is None and parent_call_sid:
        row = calls().filter(CallLog.provider_call_id == str(parent_call_sid)).first()
    if row is None:
        return

    if leg == AGENT_LEG:
        _apply_agent_leg_status(row, (call_status or "").strip().lower())
        db.commit()
        return

    if call_sid and not row.provider_call_id:
        row.provider_call_id = str(call_sid)[:64]
    elif call_sid and row.provider_call_id != str(call_sid) and parent_call_sid == row.provider_call_id:
        # Keep the parent SID as the stable id; duration still applies.
        pass

    status = (call_status or "").strip().lower()
    if status and _STATUS_RANK.get(status, 0) < _STATUS_RANK.get((row.outcome or "").lower(), 0):
        # Legs report out of order, and a ringing-together leg that lost reports "canceled"
        # after the answered leg: never let a later, lesser status undo a better one.
        db.commit()
        return
    if status:
        row.outcome = status[:255]
        now = naive_utc_now()
        if status in {"in-progress", "answered", "ringing"} and row.started_at is None:
            row.started_at = now
        if status in {"completed", "busy", "failed", "no-answer", "canceled", "cancelled"}:
            row.ended_at = now
            if row.started_at is None:
                row.started_at = now

    if call_duration is not None and str(call_duration).strip() != "":
        try:
            seconds = int(float(str(call_duration).strip()))
            if seconds >= 0:
                row.duration_seconds = seconds
        except (TypeError, ValueError):
            pass
    db.commit()


_AGENT_MISSED = {"busy", "failed", "no-answer", "canceled", "cancelled"}
_STATUS_RANK = {
    "initiated": 1, "queued": 1, "ringing": 2, "in-progress": 3, "answered": 3,
    "busy": 4, "failed": 4, "no-answer": 4, "canceled": 4, "cancelled": 4,
    "completed": 5,
}


def _apply_agent_leg_status(row: CallLog, status: str) -> None:
    """The agent's own phone leg of a phone-first call. The customer leg reports itself."""
    now = naive_utc_now()
    if status in _AGENT_MISSED:
        row.outcome = f"agent-{status}"[:255]
        row.ended_at = now
        if row.started_at is None:
            row.started_at = now
    elif status == "completed" and row.ended_at is None:
        row.ended_at = now
        if row.outcome == "initiated":
            row.outcome = "failed"
        if row.started_at is None:
            row.started_at = now


RECORDING_SID = re.compile(r"^RE[0-9a-fA-F]{32}$")


def apply_recording(
    db: Session,
    *,
    company_id: int,
    call_log_id: Optional[int],
    recording_sid: Optional[str],
    recording_status: Optional[str],
    recording_duration: Optional[str],
) -> bool:
    if call_log_id is None or (recording_status or "").strip().lower() != "completed":
        return False
    sid = (recording_sid or "").strip()
    if not RECORDING_SID.match(sid):
        return False
    row = (
        db.query(CallLog)
        .filter(CallLog.id == int(call_log_id), CallLog.company_id == company_id, CallLog.provider == "twilio")
        .first()
    )
    if row is None:
        return False
    if row.recording_sid != sid:
        row.recording_path = None
    row.recording_sid = sid
    try:
        seconds = int(float(str(recording_duration).strip()))
        row.recording_duration_seconds = seconds if seconds >= 0 else None
    except (TypeError, ValueError):
        row.recording_duration_seconds = None
    db.commit()
    return True


class RecordingUnavailable(Exception):
    """Twilio no longer has the recording (404), or will not hand it over with these keys (401/403)."""

    def __init__(self, message: str, status_code: Optional[int] = None):
        super().__init__(message)
        self.status_code = status_code


def recording_media_url(row: CompanySettings, recording_sid: str) -> str:
    if not RECORDING_SID.match(recording_sid or ""):
        raise RecordingUnavailable("bad recording id")
    account = row.twilio_account_sid.strip()
    return f"https://api.twilio.com/2010-04-01/Accounts/{account}/Recordings/{recording_sid}.mp3"


def fetch_recording(row: CompanySettings, recording_sid: str) -> bytes:
    """The MP3, fetched with the API key: Twilio requires basic auth on every media URL."""
    import httpx

    url = recording_media_url(row, recording_sid)
    with httpx.Client(timeout=30.0, follow_redirects=True) as client:
        res = client.get(url, auth=(row.twilio_api_key_sid.strip(), api_key_secret(row)))
    if res.status_code in (401, 403, 404):
        raise RecordingUnavailable(f"twilio returned {res.status_code}", status_code=res.status_code)
    res.raise_for_status()
    return res.content
