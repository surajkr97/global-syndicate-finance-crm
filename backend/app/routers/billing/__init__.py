from fastapi import APIRouter, Request, Depends, HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from app.database import get_db
from app.models.billing import WebhookEvent
from app.services.billing.provider import get_billing_provider
from app.services.finance.invoice_pay import mark_invoice_paid_by_id

router = APIRouter(prefix="/api/billing", tags=["Billing"])


@router.post("/webhook")
async def razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    raw = await request.body()
    return await run_in_threadpool(_apply_webhook, db, dict(request.headers), raw)


def _apply_webhook(db: Session, headers: dict, raw: bytes) -> dict:
    provider = get_billing_provider()
    try:
        event = provider.verify_and_parse(headers, raw)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid signature")

    if db.query(WebhookEvent).filter(WebhookEvent.event_id == event.event_id).first():
        return {"status": "duplicate"}  # idempotent no-op

    db.add(WebhookEvent(event_id=event.event_id, provider="razorpay"))
    if event.kind == "invoice_paid" and event.crm_invoice_id:
        mark_invoice_paid_by_id(db, event.crm_invoice_id)
    try:
        db.commit()
    except IntegrityError:
        # Lost the race: another delivery of the same event_id committed first
        # between our pre-check and our insert. Treat it as the same idempotent
        # no-op the pre-check duplicate path returns.
        db.rollback()
        return {"status": "duplicate"}
    return {"status": "ok"}
