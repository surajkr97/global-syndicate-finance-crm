"""Purchase can read clients and deals for approvals but cannot change them, and deal scores follow deal access."""
from app.models.sales.client import Client
from app.models.sales.deal import Deal
from app.models.sales.note import Note
from app.models.sales.pipeline import PipelineStage
from app.services.sales.pipeline_seed import ensure_default_pipeline
from tests.helpers.factories import create_client


def _deal(db, org):
    pipeline = ensure_default_pipeline(db, org.company.id)
    stages = [s for (s,) in db.query(PipelineStage.id).filter(PipelineStage.pipeline_id == pipeline.id)
              .order_by(PipelineStage.position)]
    row = Deal(company_id=org.company.id, title="Owner Deal", pipeline_id=pipeline.id, stage_id=stages[0],
               assigned_to_id=org.owner.id, team_id=org.alpha.id)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, stages


def test_purchase_reads_but_cannot_change_clients(api, db, org):
    customer = create_client(db, company_id=org.company.id, name="Owner Client", email="own@cust.co",
                             assigned_to_id=org.owner.id, team_id=org.alpha.id)
    assert api.call("purchase", "GET", f"/api/clients/{customer.id}").status_code == 200
    assert api.call("purchase", "PUT", f"/api/clients/{customer.id}", json={"name": "Renamed"}).status_code == 403
    assert api.call("purchase", "POST", f"/api/clients/{customer.id}/notes", json={"content": "hi"}).status_code == 403
    assert api.call("purchase", "DELETE", f"/api/clients/{customer.id}").status_code == 403
    assert api.call("purchase", "POST", "/api/clients", json={"name": "New One", "email": "n@cust.co"}).status_code == 403
    db.expire_all()
    assert db.get(Client, customer.id).name == "Owner Client"
    assert db.query(Note).filter(Note.client_id == customer.id).count() == 0

    assert api.call("owner", "PUT", f"/api/clients/{customer.id}", json={"name": "By Owner"}).status_code == 200


def test_purchase_reads_but_cannot_change_deals(api, db, org):
    deal, stages = _deal(db, org)
    assert api.call("purchase", "GET", f"/api/deals/{deal.id}").status_code == 200
    assert api.call("purchase", "PATCH", f"/api/deals/{deal.id}", json={"amount": "1"}).status_code == 403
    assert api.call("purchase", "PATCH", f"/api/deals/{deal.id}/stage", json={"stage_id": stages[1]}).status_code == 403
    assert api.call("purchase", "DELETE", f"/api/deals/{deal.id}").status_code == 403
    assert api.call("purchase", "POST", "/api/deals", json={"title": "Buyer Deal"}).status_code == 403
    db.expire_all()
    row = db.get(Deal, deal.id)
    assert (row.amount, row.stage_id) == (deal.amount, stages[0])

    assert api.call("owner", "PATCH", f"/api/deals/{deal.id}", json={"amount": "5000"}).status_code == 200


def test_deal_score_and_prediction_follow_deal_access(api, db, org):
    deal, _ = _deal(db, org)
    for path in (f"/api/deals/{deal.id}/score", f"/api/deals/{deal.id}/prediction"):
        assert api.call("owner", "GET", path).status_code == 200
        assert api.call("md", "GET", path).status_code == 200
        assert api.call("mgr_same_team", "GET", path).status_code == 200
        assert api.call("rep_same_team", "GET", path).status_code == 403
        assert api.call("rep_other_team", "GET", path).status_code == 403
        assert api.call("mgr_other_team", "GET", path).status_code == 403
        assert api.call("other_company", "GET", path).status_code == 404
