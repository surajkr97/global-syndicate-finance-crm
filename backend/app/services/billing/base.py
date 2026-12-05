from abc import ABC, abstractmethod
from dataclasses import dataclass


@dataclass
class WebhookResult:
    event_id: str
    kind: str  # "invoice_paid" | "ignored"
    crm_invoice_id: str | None = None


class BillingProvider(ABC):
    @abstractmethod
    def verify_and_parse(self, headers: dict, raw_body: bytes) -> WebhookResult: ...


_EVENT_KIND = {
    "payment_link.paid": "invoice_paid",
    "payment.captured": "invoice_paid",
}


def classify(event_name: str) -> str:
    return _EVENT_KIND.get(event_name, "ignored")


def crm_invoice_id_from_payload(body: dict) -> str | None:
    payload = body.get("payload") or {}
    for key in ("payment_link", "payment", "order"):
        notes = ((payload.get(key) or {}).get("entity") or {}).get("notes") or {}
        if isinstance(notes, dict) and notes.get("crm_invoice_id"):
            return str(notes["crm_invoice_id"])
    return None
