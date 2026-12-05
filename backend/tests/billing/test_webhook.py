import hmac, hashlib, json
import pytest
from sqlalchemy.orm import Session
from app.config import settings
from app.services.billing.null_provider import NullProvider
from app.models.billing import WebhookEvent
from app.models.core.company import Company
from tests.helpers.factories import create_company


def _post_event(client, body: dict, secret: str):
    raw = json.dumps(body).encode()
    sig = hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
    return client.post("/api/billing/webhook", content=raw,
                       headers={"X-Razorpay-Signature": sig, "Content-Type": "application/json"})


def test_webhook_rejects_bad_signature(db, client, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_test", raising=False)
    r = client.post("/api/billing/webhook", content=b'{"id":"evt_x"}',
                    headers={"X-Razorpay-Signature": "bad"})
    assert r.status_code == 400


def test_webhook_rejects_when_secret_empty(db, client, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "", raising=False)
    body = {"id": "evt_2", "event": "payment_link.paid", "payload": {}}
    raw = json.dumps(body).encode()
    # Forge a "valid" empty-key HMAC to prove the guard blocks it regardless of signature correctness.
    forged_sig = hmac.new(b"", raw, hashlib.sha256).hexdigest()
    r = client.post("/api/billing/webhook", content=raw,
                    headers={"X-Razorpay-Signature": forged_sig, "Content-Type": "application/json"})
    assert r.status_code == 400


def test_webhook_duplicate_commit_race_returns_200_not_500(db, client, monkeypatch):
    """Simulates the TOCTOU race: another delivery of the same event_id commits
    its WebhookEvent row between our pre-check SELECT and our own INSERT. We
    force this deterministically by (1) pre-inserting the WebhookEvent row
    directly, bypassing the handler, then (2) monkeypatching Session.query so
    the handler's own pre-check SELECT for WebhookEvent still returns None
    (as it would have, mid-race, before the other delivery's commit lands) —
    forcing the handler into the insert path, where the real unique
    constraint then raises IntegrityError on commit. This proves the except
    branch is hit and returns the same 200 duplicate no-op, without double-
    applying the event.
    """
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_test", raising=False)
    # The "other delivery" already recorded this event_id before ours runs.
    db.add(WebhookEvent(event_id="evt_race", provider="razorpay"))
    db.commit()

    original_query = Session.query

    def fake_query(self, *entities, **kwargs):
        if entities and entities[0] is WebhookEvent:
            class _NoneFirst:
                def filter(self_inner, *a, **kw):
                    class _Result:
                        def first(self_inner2):
                            return None  # pretend the row isn't visible yet (mid-race)
                    return _Result()
            return _NoneFirst()
        return original_query(self, *entities, **kwargs)

    monkeypatch.setattr(Session, "query", fake_query)

    body = {"id": "evt_race", "event": "payment_link.paid", "payload": {}}
    r = _post_event(client, body, "whsec_test")

    assert r.status_code == 200
    assert r.json()["status"] == "duplicate"

    monkeypatch.undo()  # restore real Session.query before asserting via db fixture
    assert db.query(WebhookEvent).filter(WebhookEvent.event_id == "evt_race").count() == 1


def test_webhook_marks_crm_invoice_paid(db, client, monkeypatch):
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_test", raising=False)
    from app.models.core.enums import InvoiceStatus
    from app.models.finance.invoice import Invoice
    from app.models.sales.client import Client

    company = create_company(db, name="InvPay", company_code="IPY", status="active")
    buyer = Client(company_id=company.id, name="Buyer")
    db.add(buyer)
    db.flush()
    inv = Invoice(
        company_id=company.id,
        invoice_number="INV-WH-1",
        client_id=buyer.id,
        status=InvoiceStatus.PENDING,
        total=100,
    )
    db.add(inv)
    db.commit()
    iid = inv.id
    body = {
        "id": "evt_invpay",
        "event": "payment_link.paid",
        "payload": {"payment_link": {"entity": {"notes": {"crm_invoice_id": str(iid)}}}},
    }
    r = _post_event(client, body, "whsec_test")
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.query(Invoice).filter(Invoice.id == iid).one().status == InvoiceStatus.PAID
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "", raising=False)
    raw = b'{"id":"evt_3","event":"subscription.charged"}'
    forged_sig = hmac.new(b"", raw, hashlib.sha256).hexdigest()
    with pytest.raises(ValueError):
        NullProvider().verify_and_parse({"X-Razorpay-Signature": forged_sig}, raw)
