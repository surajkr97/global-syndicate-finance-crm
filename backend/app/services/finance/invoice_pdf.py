"""Stdlib PDF 1.4 writer for GST tax invoices (no extra pip deps)."""
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.core.company_settings import CompanySettings
from app.models.finance.invoice import Invoice, InvoiceItem
from app.models.sales.client import Client
from app.services.sales.quote_pdf import _multi_page_pdf, _wrap


def _money(value) -> str:
    return f"INR {Decimal(str(value or 0)).quantize(Decimal('0.01'))}"


def _when(day) -> str:
    return day.strftime("%d %B %Y") if day else "-"


def build_invoice_pdf(db: Session, invoice: Invoice) -> bytes:
    settings = db.query(CompanySettings).filter(CompanySettings.company_id == invoice.company_id).first()
    seller_name = (settings.company_name if settings else None) or "Seller"
    items = db.query(InvoiceItem).filter(InvoiceItem.invoice_id == invoice.id).all()
    buyer = db.query(Client).filter(Client.id == invoice.client_id).first()
    lines = [
        "TAX INVOICE",
        seller_name,
        *(_wrap(settings.address) if settings and settings.address else []),
        f"Seller GSTIN: {invoice.seller_gstin or '-'}",
        "",
        f"Invoice {invoice.invoice_number}",
        f"Invoice date: {_when(invoice.issued_date)}",
        f"Due date: {_when(invoice.due_date)}",
        "",
        f"Bill to: {(buyer.name if buyer else None) or '-'}",
        *(_wrap(buyer.address) if buyer and buyer.address else []),
        f"Buyer GSTIN: {invoice.buyer_gstin or '-'}",
        f"Place of supply: {invoice.place_of_supply or '-'}",
        f"Tax mode: {invoice.tax_mode or '-'}",
        "",
        "Items (HSN)",
    ]
    for item in items:
        hsn = item.hsn or "-"
        lines.extend(_wrap(f"{item.description} HSN {hsn} x{item.quantity} {_money(item.total)}"))
    lines.extend([
        "",
        f"Subtotal {_money(invoice.subtotal)}",
        f"CGST {_money(invoice.cgst)}",
        f"SGST {_money(invoice.sgst)}",
        f"IGST {_money(invoice.igst)}",
        f"Tax {_money(invoice.tax)}",
        f"Total {_money(invoice.total)}",
    ])
    if invoice.irn:
        lines.extend(["", f"IRN {invoice.irn}"])
        if invoice.ack_no:
            lines.append(f"Ack No {invoice.ack_no}")
    return _multi_page_pdf(lines)
