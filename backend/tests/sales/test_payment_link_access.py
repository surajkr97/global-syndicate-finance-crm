"""Only someone who can open an invoice can make a payment link for it."""
from datetime import date

from app.models.finance.invoice import Invoice
from tests.helpers.factories import create_client


def test_payment_link_follows_invoice_access(api, db, org):
    customer = create_client(db, company_id=org.company.id, name="Pay Client", email="pay@cust.co",
                             assigned_to_id=org.owner.id, team_id=org.alpha.id)
    invoice = Invoice(company_id=org.company.id, invoice_number="INV-PAY", client_id=customer.id,
                      created_by_id=org.owner.id, total=1000, status="Draft", issued_date=date.today())
    db.add(invoice)
    db.commit()
    path = f"/api/invoices/{invoice.id}/payment-link"
    for who in ("rep_same_team", "rep_other_team", "mgr_other_team"):
        assert api.call(who, "POST", path).status_code == 403
    assert api.call("other_company", "POST", path).status_code == 404
    db.refresh(invoice)
    assert invoice.payment_url is None
    assert api.call("owner", "POST", path).status_code == 200
