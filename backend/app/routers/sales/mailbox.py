"""Mailbox connect (Hostinger password, or OAuth) / disconnect / sync."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.core.user import User
from app.models.sales.mailbox import MailboxConnection
from app.services.auth.oauth import OAuthError, PROVIDERS, provider_enabled
from app.services.sales.hostinger_mail import MailboxAuthError, MailboxUnavailable
from app.services.sales.mailbox import (
    connect_hostinger,
    delete_user_mailbox,
    exchange_mailbox_code,
    get_user_mailbox,
    mailbox_authorization_url,
    parse_mailbox_state,
    serialize_mailbox,
    sync_mailbox,
    upsert_connection,
)
from app.utils.dependencies import apply_company_scope, get_current_user
from app.utils.rate_limit import auth_limiter

router = APIRouter()


def _frontend(path_query: str) -> str:
    base = (settings.FRONTEND_URL or "").rstrip("/")
    if not path_query.startswith("/"):
        path_query = "/" + path_query
    return f"{base}{path_query}"


def _error_redirect(code: str) -> RedirectResponse:
    return RedirectResponse(url=_frontend(f"/settings/email?mailbox_error={code}"), status_code=302)


@router.get("")
def mailbox_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.company_id is None:
        raise HTTPException(status_code=403, detail="User must belong to a company")
    row = apply_company_scope(
        db.query(MailboxConnection), MailboxConnection, current_user
    ).filter(MailboxConnection.user_id == current_user.id).first()
    return serialize_mailbox(row)


class HostingerConnect(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=256)


@router.post("/hostinger")
def mailbox_connect_hostinger(
    payload: HostingerConnect,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """A sales rep connects their own Hostinger mailbox. The password is checked with Hostinger first."""
    if current_user.company_id is None:
        raise HTTPException(status_code=403, detail="User must belong to a company")
    if current_user.role.value != "sales":
        raise HTTPException(status_code=403, detail="Only sales reps connect a Hostinger mailbox")
    address = payload.email.strip()
    if "@" not in address or any(c.isspace() for c in address):
        raise HTTPException(status_code=400, detail="Enter your full Hostinger email address")
    auth_limiter.check(request, f"mailbox_connect:{current_user.id}", max_attempts=5, window_seconds=900)
    try:
        row = connect_hostinger(
            db, user_id=current_user.id, company_id=current_user.company_id,
            address=address, password=payload.password,
        )
    except MailboxAuthError:
        raise HTTPException(status_code=400, detail="Hostinger did not accept this email address or password")
    except MailboxUnavailable:
        raise HTTPException(status_code=503, detail="Hostinger could not be reached. Try again in a few minutes")
    return serialize_mailbox(row)


@router.delete("", status_code=204)
def mailbox_disconnect(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.company_id is None:
        raise HTTPException(status_code=403, detail="User must belong to a company")
    delete_user_mailbox(db, current_user.id)
    return None


@router.post("/sync")
def mailbox_sync(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.company_id is None:
        raise HTTPException(status_code=403, detail="User must belong to a company")
    row = get_user_mailbox(db, current_user.id)
    if row is None or row.company_id != current_user.company_id:
        raise HTTPException(status_code=400, detail="No mailbox connected")
    try:
        imported = sync_mailbox(db, row)
    except MailboxAuthError:
        raise HTTPException(status_code=400, detail="Hostinger no longer accepts this password. Connect the mailbox again")
    except MailboxUnavailable:
        raise HTTPException(status_code=503, detail="Hostinger could not be reached. Try again in a few minutes")
    except Exception:
        raise HTTPException(status_code=502, detail="Mailbox sync failed")
    return {"imported": imported}


@router.get("/oauth/{provider}/start")
def mailbox_oauth_start(
    provider: str,
    current_user: User = Depends(get_current_user),
):
    provider = (provider or "").lower().strip()
    if current_user.company_id is None:
        raise HTTPException(status_code=403, detail="User must belong to a company")
    if provider not in PROVIDERS:
        raise HTTPException(status_code=400, detail="Unknown OAuth provider")
    if not provider_enabled(provider):
        raise HTTPException(status_code=503, detail="OAuth provider not configured")
    try:
        url = mailbox_authorization_url(provider, current_user.id)
    except OAuthError:
        raise HTTPException(status_code=503, detail="OAuth provider not configured")
    return RedirectResponse(url=url, status_code=302)


@router.get("/oauth/{provider}/callback")
def mailbox_oauth_callback(
    provider: str,
    db: Session = Depends(get_db),
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
):
    provider = (provider or "").lower().strip()
    if provider not in PROVIDERS:
        return _error_redirect("provider")
    if error or not code or not state:
        return _error_redirect("denied")
    try:
        user_id = parse_mailbox_state(state, provider)
        tokens = exchange_mailbox_code(provider, code)
    except OAuthError as exc:
        return _error_redirect(exc.code)

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or user.company_id is None:
        return _error_redirect("denied")

    upsert_connection(
        db,
        user_id=user.id,
        company_id=user.company_id,
        provider=provider,
        tokens=tokens,
    )
    return RedirectResponse(url=_frontend("/settings/email?mailbox=success"), status_code=302)
