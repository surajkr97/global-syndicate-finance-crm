import hmac, hashlib, json
from app.config import settings
from app.services.billing.base import BillingProvider, WebhookResult, classify, crm_invoice_id_from_payload


class RazorpayProvider(BillingProvider):
    """Live Razorpay adapter. Network calls only fire when keys are configured."""

    def _client(self):
        import razorpay  # imported lazily so the SDK is optional in dev/test
        return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))

    def verify_and_parse(self, headers: dict, raw_body: bytes) -> WebhookResult:
        secret = settings.RAZORPAY_WEBHOOK_SECRET
        if not secret or not secret.strip():
            raise ValueError("Webhook secret not configured")
        sig = headers.get("X-Razorpay-Signature") or headers.get("x-razorpay-signature")
        expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
        if not sig or not hmac.compare_digest(sig, expected):
            raise ValueError("Invalid webhook signature")
        body = json.loads(raw_body)
        return WebhookResult(
            event_id=body["id"],
            kind=classify(body.get("event", "")),
            crm_invoice_id=crm_invoice_id_from_payload(body),
        )
