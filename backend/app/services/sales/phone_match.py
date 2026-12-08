"""Find the lead or client that owns a phone number, whatever format either was stored in."""
from __future__ import annotations

from typing import Optional

from sqlalchemy.orm import Session

from app.models.sales.client import Client
from app.models.sales.lead import Lead
from app.utils.helpers import phone_variants


def find_lead_by_phone(db: Session, *, company_id: int, from_phone: Optional[str]) -> Optional[Lead]:
    variants = phone_variants(from_phone)
    if not variants:
        return None
    leads = (
        db.query(Lead)
        .filter(Lead.company_id == company_id, Lead.phone.isnot(None), Lead.deleted_at.is_(None))
        .order_by(Lead.id.asc())
        .all()
    )
    for lead in leads:
        if phone_variants(lead.phone) & variants:
            return lead
    return None


def find_client_by_phone(db: Session, *, company_id: int, from_phone: Optional[str]) -> Optional[Client]:
    variants = phone_variants(from_phone)
    if not variants:
        return None
    clients = (
        db.query(Client)
        .filter(Client.company_id == company_id, Client.phone.isnot(None))
        .order_by(Client.id.asc())
        .all()
    )
    for client in clients:
        if phone_variants(client.phone) & variants:
            return client
    return None
