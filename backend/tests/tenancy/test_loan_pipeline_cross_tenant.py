"""The Due Diligence decision and stage reordering stay inside the caller's company."""
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company, schedule_next_activity


def _company_with_file_at_due_diligence(client, db, code):
    company = create_company(db, name=f"Co {code}", company_code=code)
    admin = create_active_user(db, email=f"admin@{code.lower()}.test", role="admin", company_id=company.id)
    login_user(client, admin.email)
    deal = client.post("/api/deals", json={"title": f"{code} file", "amount": "100"}).json()
    stages = client.get("/api/deals/stages", params={"pipeline_id": deal["pipeline_id"]}).json()["items"]
    due = next(s for s in stages if s["decision"] == "approve_reject")
    schedule_next_activity(client, deal["id"])
    assert client.patch(f"/api/deals/{deal['id']}/stage", json={"stage_id": due["id"]}).status_code == 200
    return admin, deal, [s["id"] for s in stages]


def test_decision_on_another_companys_file_is_not_found(client, db):
    admin_a, deal_a, _ = _company_with_file_at_due_diligence(client, db, "DDA")
    admin_b, deal_b, _ = _company_with_file_at_due_diligence(client, db, "DDB")

    login_user(client, admin_b.email)
    assert client.post(f"/api/deals/{deal_a['id']}/decision", json={"result": "rejected"}).status_code == 404
    own = client.post(f"/api/deals/{deal_b['id']}/decision", json={"result": "approved"})
    assert own.status_code == 200, own.text

    login_user(client, admin_a.email)
    assert client.get(f"/api/deals/{deal_a['id']}").json()["stage_type"] == "open"


def test_stage_order_of_another_companys_pipeline_is_not_found(client, db):
    _, deal_a, stages_a = _company_with_file_at_due_diligence(client, db, "SOA")
    admin_b, deal_b, stages_b = _company_with_file_at_due_diligence(client, db, "SOB")

    login_user(client, admin_b.email)
    foreign = client.put(f"/api/deals/pipelines/{deal_a['pipeline_id']}/stage-order", json={"stage_ids": stages_a})
    mixed = client.put(f"/api/deals/pipelines/{deal_b['pipeline_id']}/stage-order", json={"stage_ids": stages_a})
    own = client.put(f"/api/deals/pipelines/{deal_b['pipeline_id']}/stage-order", json={"stage_ids": stages_b[::-1]})
    assert foreign.status_code == 404
    assert mixed.status_code == 400
    assert own.status_code == 200, own.text


def test_file_summary_counts_only_the_callers_company(client, db):
    _company_with_file_at_due_diligence(client, db, "SMA")
    admin_b, _, _ = _company_with_file_at_due_diligence(client, db, "SMB")
    client.post("/api/deals", json={"title": "SMB second file", "amount": "50"})

    login_user(client, admin_b.email)
    summary = client.get("/api/deals/summary").json()
    assert summary["open_files"] == 2
    assert sum(s["count"] for s in summary["by_stage"]) == 2
