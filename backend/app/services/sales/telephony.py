"""Exotel click-to-call, status webhook and call recordings."""
from __future__ import annotations

from typing import Optional
from urllib.parse import quote

import httpx
from sqlalchemy.orm import Session

from app.config import settings as app_settings
from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.deal import Deal
from app.models.sales.lead import Lead
from app.utils.helpers import normalize_phone
from app.utils.totp_crypto import decrypt_secret, encrypt_secret

EXOTEL_HOSTS = ("exotel.com", "exotel.in")
# Exotel keeps recordings in S3 (Singapore accounts: s3-ap-southeast-1.amazonaws.com).
RECORDING_HOSTS = EXOTEL_HOSTS + ("amazonaws.com",)
MAX_RECORDING_BYTES = 50 * 1024 * 1024


def telephony_configured(row: Optional[CompanySettings]) -> bool:
    if row is None:
        return False
    token = (row.exotel_api_token_encrypted or "").strip()
    sid = (row.exotel_sid or "").strip()
    caller = (row.exotel_caller_id or "").strip()
    return bool(sid and token and caller)


def serialize_connection(row: Optional[CompanySettings], *, has_agent_phone: bool) -> dict:
    from app.services.sales.twilio_voice import serialize_twilio, twilio_configured

    exotel_ok = telephony_configured(row)
    twilio_ok = twilio_configured(row)
    if exotel_ok and twilio_ok:
        provider = "both"
    elif twilio_ok:
        provider = "twilio"
    elif exotel_ok:
        provider = "exotel"
    else:
        provider = None
    return {
        "configured": exotel_ok,
        "caller_id": (row.exotel_caller_id if row else None) or None,
        "sid": (row.exotel_sid if row and exotel_ok else None),
        "subdomain": (row.exotel_subdomain if row else None) or "api.exotel.com",
        "has_agent_phone": has_agent_phone,
        "provider": provider,
        "twilio": serialize_twilio(row),
    }


def save_token(row: CompanySettings, api_token: str) -> None:
    row.exotel_api_token_encrypted = encrypt_secret(api_token)


def resolve_to_phone(
    db: Session,
    *,
    company_id: int,
    lead: Optional[Lead],
    client: Optional[Client],
    deal: Optional[Deal],
    to_phone: Optional[str],
) -> Optional[str]:
    if to_phone:
        return normalize_phone(to_phone)
    if lead and lead.phone:
        return normalize_phone(lead.phone)
    if client and client.phone:
        return normalize_phone(client.phone)
    if deal:
        if deal.client_id:
            linked = (
                db.query(Client)
                .filter(Client.id == deal.client_id, Client.company_id == company_id)
                .first()
            )
            if linked and linked.phone:
                return normalize_phone(linked.phone)
        if deal.lead_id:
            linked_lead = (
                db.query(Lead)
                .filter(Lead.id == deal.lead_id, Lead.company_id == company_id)
                .first()
            )
            if linked_lead and linked_lead.phone:
                return normalize_phone(linked_lead.phone)
    return None


def webhook_url() -> str:
    base = (app_settings.PUBLIC_API_URL or "").rstrip("/")
    return f"{base}/api/telephony/exotel/webhook"


def _exotel_api(row: CompanySettings) -> tuple[str, tuple[str, str]]:
    """Base URL of the company's Exotel account API and its basic-auth pair."""
    sid = (row.exotel_sid or "").strip()
    api_key = (row.exotel_api_key or sid).strip()
    token = decrypt_secret(row.exotel_api_token_encrypted)
    subdomain = (row.exotel_subdomain or "api.exotel.com").strip()
    host = subdomain.replace("https://", "").replace("http://", "").rstrip("/")
    return f"https://{host}/v1/Accounts/{quote(sid)}", (api_key, token)


def place_exotel_call(
    row: CompanySettings, *, from_phone: str, to_phone: str, status_callback_url: str
) -> str:
    base, auth = _exotel_api(row)
    caller_id = (row.exotel_caller_id or "").strip()
    url = f"{base}/Calls/connect.json"
    data = {
        "From": from_phone,
        "To": to_phone,
        "CallerId": caller_id,
        "CallType": "trans",
        "StatusCallback": status_callback_url,
    }
    if row.call_recording_enabled:
        data["Record"] = "true"
    with httpx.Client(timeout=20.0) as client:
        res = client.post(url, data=data, auth=auth)
    if res.status_code >= 400:
        raise RuntimeError("exotel connect failed")
    payload = res.json() if res.content else {}
    call = payload.get("Call") if isinstance(payload, dict) else None
    sid_out = None
    if isinstance(call, dict):
        sid_out = call.get("Sid") or call.get("sid")
    if not sid_out and isinstance(payload, dict):
        sid_out = payload.get("Sid")
    if not sid_out:
        raise RuntimeError("exotel connect returned no Sid")
    return str(sid_out)


class ExotelRecordingError(Exception):
    def __init__(self, status_code: int):
        super().__init__(f"exotel recording request failed ({status_code})")
        self.status_code = status_code


def _host_in(host: Optional[str], domains: tuple[str, ...]) -> bool:
    host = (host or "").lower().rstrip(".")
    return any(host == domain or host.endswith("." + domain) for domain in domains)


def _only_recording_hosts(request: httpx.Request) -> None:
    """Runs before every hop, redirects included."""
    if request.url.scheme != "https" or not _host_in(request.url.host, RECORDING_HOSTS):
        raise ExotelRecordingError(400)


def exotel_recording_url(row: CompanySettings, call_sid: str) -> Optional[str]:
    """RecordingUrl from Exotel's Call Details API; None while the call has no recording."""
    base, auth = _exotel_api(row)
    with httpx.Client(timeout=20.0) as client:
        res = client.get(f"{base}/Calls/{quote(call_sid, safe='')}.json", auth=auth)
    if res.status_code == 404:
        return None
    if res.status_code >= 400:
        raise ExotelRecordingError(res.status_code)
    payload = res.json() if res.content else {}
    call = payload.get("Call") if isinstance(payload, dict) else None
    url = str(call.get("RecordingUrl") or "").strip() if isinstance(call, dict) else ""
    if not url or url.lower() == "null":
        return None
    return url


def fetch_exotel_recording(row: CompanySettings, url: str) -> bytes:
    """Download the MP3. The account keys go only to Exotel's own hosts, never to file storage."""
    _, auth = _exotel_api(row)
    send_auth = _host_in(httpx.URL(url).host, EXOTEL_HOSTS)
    chunks: list[bytes] = []
    size = 0
    with httpx.Client(
        timeout=60.0, follow_redirects=True, max_redirects=3,
        event_hooks={"request": [_only_recording_hosts]},
    ) as client:
        with client.stream("GET", url, auth=auth if send_auth else None) as res:
            if res.status_code >= 400:
                raise ExotelRecordingError(res.status_code)
            for chunk in res.iter_bytes():
                size += len(chunk)
                if size > MAX_RECORDING_BYTES:
                    raise ExotelRecordingError(413)
                chunks.append(chunk)
    return b"".join(chunks)


def apply_webhook(db: Session, *, call_sid: str, status: Optional[str], duration: Optional[str]) -> None:
    if not call_sid:
        return
    row = db.query(CallLog).filter(CallLog.provider_call_id == str(call_sid)).first()
    if row is None:
        return
    if duration is not None and str(duration).strip() != "":
        try:
            seconds = int(float(str(duration).strip()))
            if seconds >= 0:
                row.duration_seconds = seconds
        except (TypeError, ValueError):
            pass
    if status:
        row.outcome = str(status).strip().lower()[:255]
    db.commit()
