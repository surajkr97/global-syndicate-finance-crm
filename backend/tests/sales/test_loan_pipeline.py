"""GSF's loan-file pipeline: the Due Diligence decision, closing as Won or Lost, stage editing."""
import importlib.util
from pathlib import Path

import pytest
from app.models.core.enums import DealStageType
from app.models.sales.audit import AuditLog
from app.models.sales.client import Client
from app.models.sales.deal import Deal
from app.models.sales.lead import Lead
from app.models.sales.note import Note
from app.models.sales.pipeline import Pipeline, PipelineStage
from app.models.sales.task import Task
from app.utils.rate_limit import auth_limiter
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company, schedule_next_activity
from tests.sales.conftest import api, org  # noqa: F401


@pytest.fixture(autouse=True)
def _reset_auth_rate_limit():
    auth_limiter._buckets.clear()
    yield


def _admin(client, db, role="admin"):
    company = create_company(db, name="Loan Co", company_code="LN1")
    user = create_active_user(db, email=f"{role}@ln1.com", role=role, company_id=company.id)
    login_user(client, user.email)
    return company, user


def _stage(db, name):
    return db.query(PipelineStage).filter(PipelineStage.name == name).one()


def _deal_at(client, db, stage_name, title="File"):
    deal = client.post("/api/deals", json={"title": title, "amount": "500000"}).json()
    if stage_name != "Documents Received":
        schedule_next_activity(client, deal["id"])
        moved = client.patch(f"/api/deals/{deal['id']}/stage", json={"stage_id": _stage(db, stage_name).id})
        assert moved.status_code == 200, moved.text
    return deal


def test_new_file_starts_at_documents_received(client, db):
    _admin(client, db)
    deal = client.post("/api/deals", json={"title": "Sharma Traders", "amount": "2500000"}).json()
    assert deal["stage_name"] == "Documents Received"
    assert deal["effective_probability"] == 10


def test_due_diligence_approved_moves_to_the_next_stage(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "Due Diligence")
    res = client.post(f"/api/deals/{deal['id']}/decision", json={"result": "approved"})
    assert res.status_code == 200, res.text
    assert res.json()["stage_name"] == "Meeting"
    assert res.json()["closed_at"] is None
    row = db.query(AuditLog).filter(AuditLog.action == "decided", AuditLog.entity_id == str(deal["id"])).one()
    assert (row.before_value, row.after_value) == ("Due Diligence", "Approved")


def test_due_diligence_approved_skips_a_hidden_stage(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "Due Diligence")
    assert client.patch(f"/api/deals/stages/{_stage(db, 'Meeting').id}", json={"is_active": False}).status_code == 200
    res = client.post(f"/api/deals/{deal['id']}/decision", json={"result": "approved"})
    assert res.json()["stage_name"] == "MOU Signing"


def test_due_diligence_rejected_closes_the_file_as_lost(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "Due Diligence")
    res = client.post(f"/api/deals/{deal['id']}/decision", json={"result": "rejected"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["stage_type"] == "lost"
    assert body["lost_reason"] == "Due Diligence rejected"
    assert body["closed_at"] is not None


def test_decision_only_on_a_decision_stage(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "File Submitted")
    res = client.post(f"/api/deals/{deal['id']}/decision", json={"result": "approved"})
    assert res.status_code == 400
    assert client.post(f"/api/deals/{deal['id']}/decision", json={"result": "maybe"}).status_code == 422


def test_closing_needs_no_next_step_and_keeps_the_lost_reason(client, db):
    _admin(client, db)
    deal = client.post("/api/deals", json={"title": "No next step", "amount": "100"}).json()
    lost = client.patch(
        f"/api/deals/{deal['id']}/stage",
        json={"stage_id": _stage(db, "Lost").id, "lost_reason": "  Customer took a bank loan  "},
    )
    assert lost.status_code == 200, lost.text
    assert lost.json()["lost_reason"] == "Customer took a bank loan"
    reopened = client.patch(f"/api/deals/{deal['id']}/stage", json={"stage_id": _stage(db, "File Submitted").id})
    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["lost_reason"] is None
    assert reopened.json()["closed_at"] is None
    won = client.patch(f"/api/deals/{deal['id']}/stage", json={"stage_id": _stage(db, "Won").id, "lost_reason": "x"})
    assert won.json()["lost_reason"] is None


def test_board_hides_a_hidden_stage_unless_it_holds_files(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "MOU Signing")
    mou = _stage(db, "MOU Signing")
    legal = _stage(db, "Legal Visit")
    client.patch(f"/api/deals/stages/{mou.id}", json={"is_active": False})
    client.patch(f"/api/deals/stages/{legal.id}", json={"is_active": False})
    stages = client.get("/api/deals/board").json()["stages"]
    names = [s["name"] for s in stages]
    assert "Legal Visit" not in names
    assert "MOU Signing" in names
    assert next(s for s in stages if s["name"] == "MOU Signing")["is_active"] is False
    assert next(s for s in stages if s["name"] == "Due Diligence")["decision"] == "approve_reject"
    assert deal["id"] in [d["id"] for s in stages for d in s["deals"]]


def test_admin_renames_adds_and_reorders_stages(client, db):
    _admin(client, db, role="md")
    client.get("/api/deals/pipelines")
    pipeline = db.query(Pipeline).one()
    meeting = _stage(db, "Meeting")
    assert client.patch(f"/api/deals/stages/{meeting.id}", json={"name": "  "}).status_code == 400
    renamed = client.patch(f"/api/deals/stages/{meeting.id}", json={"name": "Client Meeting"})
    assert renamed.json()["name"] == "Client Meeting"
    assert client.patch(f"/api/deals/stages/{meeting.id}", json={"decision": "sometimes"}).status_code == 400
    added = client.post("/api/deals/stages", json={
        "pipeline_id": pipeline.id, "name": "Valuation", "position": 99, "default_probability": 85,
    })
    assert added.status_code == 201, added.text

    ids = [s["id"] for s in client.get("/api/deals/stages", params={"pipeline_id": pipeline.id}).json()["items"]]
    valuation = added.json()["id"]
    ids.remove(valuation)
    ids.insert(ids.index(_stage(db, "Legal Formalities").id) + 1, valuation)
    res = client.put(f"/api/deals/pipelines/{pipeline.id}/stage-order", json={"stage_ids": ids})
    assert res.status_code == 200, res.text
    assert [s["id"] for s in res.json()["items"]] == ids
    assert client.put(f"/api/deals/pipelines/{pipeline.id}/stage-order", json={"stage_ids": ids[:-1]}).status_code == 400
    assert client.put(f"/api/deals/pipelines/{pipeline.id}/stage-order", json={"stage_ids": ids + [ids[0]]}).status_code == 400


def test_sales_cannot_edit_stages(client, db):
    company, _ = _admin(client, db)
    client.get("/api/deals/pipelines")
    pipeline = db.query(Pipeline).one()
    rep = create_active_user(db, email="rep@ln1.com", role="sales", company_id=company.id)
    login_user(client, rep.email)
    ids = [s.id for s in db.query(PipelineStage).order_by(PipelineStage.position)]
    assert client.patch(f"/api/deals/stages/{ids[0]}", json={"name": "X"}).status_code == 403
    assert client.put(f"/api/deals/pipelines/{pipeline.id}/stage-order", json={"stage_ids": ids}).status_code == 403


def test_rep_opens_a_file_from_their_lead(api, org, db):
    lead_id = api.new_lead()
    res = api.call("owner", "POST", "/api/deals", json={
        "title": "SECRETLEAD1 loan", "amount": "1500000", "lead_id": lead_id,
        "assigned_to_id": org.owner.id, "team_id": org.alpha.id,
    })
    assert res.status_code == 201, res.text
    assert res.json()["stage_name"] == "Documents Received"
    mine = api.call("owner", "GET", "/api/deals", params={"lead_id": lead_id}).json()["items"]
    assert [d["id"] for d in mine] == [res.json()["id"]]
    assert api.call("mgr_same_team", "GET", "/api/deals", params={"lead_id": lead_id}).json()["total"] == 1
    assert api.call("rep_other_team", "GET", "/api/deals", params={"lead_id": lead_id}).json()["total"] == 0


def _open_file(api, org, lead_id, title="SECRETFILE loan"):
    res = api.call("owner", "POST", "/api/deals", json={
        "title": title, "amount": "1500000", "lead_id": lead_id,
        "assigned_to_id": org.owner.id, "team_id": org.alpha.id,
    })
    assert res.status_code == 201, res.text
    return res.json()


def _move(api, deal, db, stage_name, **extra):
    stage = db.query(PipelineStage).filter(
        PipelineStage.pipeline_id == deal["pipeline_id"], PipelineStage.name == stage_name,
    ).one()
    return api.call("owner", "PATCH", f"/api/deals/{deal['id']}/stage", json={"stage_id": stage.id, **extra})


def test_next_stage_note_is_saved_on_the_lead(api, org, db):
    lead_id = api.new_lead()
    deal = _open_file(api, org, lead_id)
    res = _move(api, deal, db, "File Submitted", note="  Bank got the papers ")
    assert res.status_code == 200, res.text
    note = db.query(Note).filter(Note.lead_id == lead_id).one()
    assert note.content == "File Submitted: Bank got the papers"
    assert note.created_by_id == org.owner.id
    assert _move(api, deal, db, "Due Diligence").status_code == 200
    assert db.query(Note).filter(Note.lead_id == lead_id).count() == 1


def test_won_file_makes_the_lead_a_client(api, org, db):
    lead_id = api.new_lead()
    deal = _open_file(api, org, lead_id)
    res = _move(api, deal, db, "Won")
    assert res.status_code == 200, res.text
    db.expire_all()
    lead = db.get(Lead, lead_id)
    assert getattr(lead.status, "value", lead.status) == "Converted"
    client_row = db.query(Client).filter(Client.converted_from_lead_id == lead_id).one()
    assert client_row.assigned_to_id == org.owner.id
    assert db.get(Deal, deal["id"]).client_id == client_row.id
    assert _move(api, deal, db, "Legal Formalities").status_code == 200
    assert _move(api, deal, db, "Won").status_code == 200
    assert db.query(Client).filter(Client.converted_from_lead_id == lead_id).count() == 1


def test_won_file_links_an_existing_client_with_the_same_email(api, org, db):
    lead_id = api.new_lead(email="same@acme.co")
    existing = Client(company_id=org.company.id, name="Same Person", email="same@acme.co",
                      assigned_to_id=org.owner.id, team_id=org.alpha.id)
    db.add(existing)
    db.commit()
    deal = _open_file(api, org, lead_id)
    assert _move(api, deal, db, "Won").status_code == 200
    db.expire_all()
    assert db.query(Client).filter(Client.email == "same@acme.co").count() == 1
    assert db.get(Client, existing.id).converted_from_lead_id == lead_id


def test_won_file_gives_an_unowned_lead_to_the_file_owner(api, org, db):
    lead_id = api.new_lead()
    deal = _open_file(api, org, lead_id)
    lead = db.get(Lead, lead_id)
    lead.assigned_to_id = None
    db.commit()
    assert api.call("md", "PATCH", f"/api/deals/{deal['id']}/stage",
                    json={"stage_id": db.query(PipelineStage).filter(PipelineStage.name == "Won").one().id}).status_code == 200
    db.expire_all()
    lead = db.get(Lead, lead_id)
    assert lead.assigned_to_id == org.owner.id
    assert getattr(lead.status, "value", lead.status) == "Converted"


def test_lost_file_leaves_the_lead_active(api, org, db):
    lead_id = api.new_lead()
    deal = _open_file(api, org, lead_id)
    assert _move(api, deal, db, "Lost", lost_reason="Low CIBIL").status_code == 200
    db.expire_all()
    assert getattr(db.get(Lead, lead_id).status, "value", db.get(Lead, lead_id).status) != "Converted"
    assert db.query(Client).filter(Client.converted_from_lead_id == lead_id).count() == 0


def test_a_file_cannot_start_closed(api, org, db):
    lead_id = api.new_lead()
    _open_file(api, org, lead_id)
    won = db.query(PipelineStage).filter(PipelineStage.name == "Won").one()
    res = api.call("owner", "POST", "/api/deals", json={
        "title": "Straight to won", "amount": "1", "lead_id": lead_id,
        "pipeline_id": won.pipeline_id, "stage_id": won.id,
    })
    assert res.status_code == 400
    assert db.get(Lead, lead_id).converted_at is None


def test_file_summary_counts_by_role(api, org, db):
    mine = _open_file(api, org, api.new_lead(), "Mine open")
    won = _open_file(api, org, api.new_lead(), "Mine won")
    lost = _open_file(api, org, api.new_lead(), "Mine lost")
    assert _move(api, won, db, "Won").status_code == 200
    assert _move(api, lost, db, "Lost").status_code == 200
    db.add(Deal(company_id=org.company.id, title="Beta file", amount=1, pipeline_id=mine["pipeline_id"],
                stage_id=mine["stage_id"], team_id=org.beta.id, assigned_to_id=org.rep_other_team.id))
    db.commit()

    owner = api.call("owner", "GET", "/api/deals/summary").json()
    assert (owner["open_files"], owner["files_won"], owner["files_lost"]) == (1, 1, 1)
    first = owner["by_stage"][0]
    assert (first["name"], first["count"]) == ("Documents Received", 1)
    assert api.call("rep_same_team", "GET", "/api/deals/summary").json()["open_files"] == 0
    assert api.call("mgr_same_team", "GET", "/api/deals/summary").json()["open_files"] == 1
    assert api.call("mgr_other_team", "GET", "/api/deals/summary").json()["open_files"] == 1
    md = api.call("md", "GET", "/api/deals/summary").json()
    assert (md["open_files"], md["files_won"], md["files_lost"]) == (2, 1, 1)
    assert api.call("purchase", "GET", "/api/deals/summary").status_code == 403


def test_team_pages_count_open_files(api, org, db):
    _open_file(api, org, api.new_lead(), "Open one")
    won = _open_file(api, org, api.new_lead(), "Won one")
    assert _move(api, won, db, "Won").status_code == 200

    people = api.call("mgr_same_team", "GET", "/api/manager/team").json()["team"]
    assert {p["id"]: p["open_file_count"] for p in people}[org.owner.id] == 1
    files = api.call("mgr_same_team", "GET", f"/api/manager/team/{org.owner.id}/performance").json()["metrics"]["files"]
    assert files == {"open": 1, "won": 1, "lost": 0}
    teams = {row["id"]: row for row in api.call("md", "GET", "/api/md/teams").json()["teams"]}
    alpha, beta = teams[org.alpha.id], teams[org.beta.id]
    assert (alpha["open_files"], alpha["files_won"], alpha["files_lost"]) == (1, 1, 0)
    assert (beta["open_files"], beta["files_won"]) == (0, 0)


def test_stuck_means_no_activity_for_seven_days(api, org, db):
    from datetime import datetime, timedelta
    fresh = _open_file(api, org, api.new_lead(), "Fresh")
    stale = _open_file(api, org, api.new_lead(), "Stale")
    for deal, days in ((stale, 8), (fresh, 6)):
        when = datetime.utcnow() - timedelta(days=days)
        db.get(Deal, deal["id"]).created_at = when
        for row in db.query(AuditLog).filter(AuditLog.entity_type == "deal", AuditLog.entity_id == str(deal["id"])):
            row.timestamp = when
        for task in db.query(Task).filter(Task.lead_id == deal["lead_id"]):
            task.updated_at = when
    db.commit()
    assert api.call("owner", "GET", "/api/deals/summary").json()["stuck_files"] == 1
    assert api.call("owner", "GET", f"/api/deals/{stale['id']}").json()["is_stuck"] is True
    assert api.call("owner", "GET", f"/api/deals/{fresh['id']}").json()["is_stuck"] is False
    attention = api.call("md", "GET", "/api/md/dashboard").json()["aiBrief"]
    assert [a["title"] for a in attention] == ["Stuck deals"]
    assert attention[0]["summary"] == "1 deal has had no activity for 7 days"


def _migration():
    path = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "051_loan_pipeline_meetings.py"
    spec = importlib.util.spec_from_file_location("migration_051", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _stock_pipeline(db, company_id, *, default=True):
    pipeline = Pipeline(company_id=company_id, name="Sales Pipeline", is_default=default, is_active=True)
    db.add(pipeline)
    db.flush()
    stock = [("Qualification", "open", 10), ("Proposal", "open", 40), ("Negotiation", "open", 70),
             ("Won", "won", 100), ("Lost", "lost", 0)]
    for position, (name, stage_type, probability) in enumerate(stock, start=1):
        db.add(PipelineStage(company_id=company_id, pipeline_id=pipeline.id, name=name, position=position,
                             stage_type=stage_type, default_probability=probability))
    db.commit()
    return pipeline


def test_migration_swaps_only_an_unused_stock_default_pipeline(db):
    empty = create_company(db, name="Empty", company_code="EM1")
    busy = create_company(db, name="Busy", company_code="BU1")
    side = create_company(db, name="Side", company_code="SI1")
    swap = _stock_pipeline(db, empty.id)
    keep = _stock_pipeline(db, busy.id)
    first = db.query(PipelineStage).filter(PipelineStage.pipeline_id == keep.id).order_by(PipelineStage.position).first()
    db.add(Deal(company_id=busy.id, title="Live deal", pipeline_id=keep.id, stage_id=first.id))
    other = _stock_pipeline(db, side.id, default=False)
    db.commit()

    _migration()._swap_stock_stages(db.connection())
    db.commit()

    def names(pipeline):
        return [s.name for s in db.query(PipelineStage).filter(PipelineStage.pipeline_id == pipeline.id)
                .order_by(PipelineStage.position)]

    swapped = db.query(PipelineStage).filter(PipelineStage.pipeline_id == swap.id).order_by(PipelineStage.position).all()
    assert [s.name for s in swapped][:3] == ["Documents Received", "File Submitted", "Due Diligence"]
    assert len(swapped) == 12
    assert all(s.company_id == empty.id and s.is_active for s in swapped)
    assert [s.name for s in swapped if s.decision == "approve_reject"] == ["Due Diligence"]
    assert swapped[-2].stage_type == DealStageType.WON and swapped[-1].stage_type == DealStageType.LOST
    assert names(keep) == ["Qualification", "Proposal", "Negotiation", "Won", "Lost"]
    assert names(other) == ["Qualification", "Proposal", "Negotiation", "Won", "Lost"]

    _migration()._swap_stock_stages(db.connection())
    assert len(names(swap)) == 12


def test_the_activity_list_words_file_and_lead_events_in_plain_language(client, db):
    _admin(client, db)
    deal = _deal_at(client, db, "Due Diligence")
    assert client.post(f"/api/deals/{deal['id']}/decision", json={"result": "approved"}).status_code == 200
    assert client.patch(f"/api/deals/{deal['id']}", json={"title": "File renamed"}).status_code == 200

    titles = [i["title"] for i in client.get(f"/api/timeline/deal/{deal['id']}").json()["items"] if i["kind"] == "audit"]
    assert titles == [
        "Deal details updated",
        "Stage: Due Diligence → Meeting",
        "Due Diligence: Approved",
        "Stage: Documents Received → Due Diligence",
        "Deal opened at Documents Received",
    ]

    lead = client.post("/api/leads", json={"name": "Ravi", "email": "ravi@ln1.com"}).json()
    lead_titles = [i["title"] for i in client.get(f"/api/timeline/lead/{lead['id']}").json()["items"] if i["kind"] == "audit"]
    assert lead_titles == ["Lead created"]
