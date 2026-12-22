"""Bulk assign never touches another company's leads."""
from app.models import Lead
from tests.sales.conftest import api, org  # noqa: F401


def test_bulk_assign_skips_another_companys_lead_and_assigns_its_own(api, db, org):
    own = Lead(company_id=org.company.id, name="Ours", status="Active", team_id=org.alpha.id)
    foreign = Lead(company_id=org.other_company.company_id, name="Theirs", status="Active")
    db.add_all([own, foreign])
    db.commit()

    res = api.call("md", "POST", "/api/leads/bulk-assign", json={
        "lead_ids": [own.id, foreign.id], "assigned_to_id": org.owner.id,
    })

    assert res.status_code == 200, res.text
    assert res.json()["assigned"] == 1
    assert res.json()["skipped"] == [{"id": foreign.id, "name": None, "reason": "Lead not found"}]
    db.expire_all()
    assert db.get(Lead, own.id).assigned_to_id == org.owner.id
    assert db.get(Lead, foreign.id).assigned_to_id is None


def test_bulk_assign_refuses_an_assignee_from_another_company(api, db, org):
    own = Lead(company_id=org.company.id, name="Ours2", status="Active", team_id=org.alpha.id)
    db.add(own)
    db.commit()
    res = api.call("md", "POST", "/api/leads/bulk-assign", json={
        "lead_ids": [own.id], "assigned_to_id": org.other_company.id,
    })
    assert res.status_code == 400
    db.expire_all()
    assert db.get(Lead, own.id).assigned_to_id is None
