"""A lead with an open deal: the deal moves with the lead, and the lead can't be dropped while the deal is open."""
from datetime import datetime, timedelta

from app.models.sales.audit import AuditLog
from app.models.sales.call_log import CallLog
from app.models.sales.deal import Deal
from app.models.sales.lead import Lead
from app.models.sales.meeting import Meeting
from app.models.sales.pipeline import PipelineStage
from app.models.sales.task import Task
from tests.sales.conftest import api, org  # noqa: F401

OPEN_DEAL = "This lead has an open deal. Close the deal first."


def _open_deal(api, org, lead_id, who="owner"):
    res = api.call(who, "POST", "/api/deals", json={
        "title": "Home loan", "amount": "500000", "lead_id": lead_id,
        "assigned_to_id": org.owner.id, "team_id": org.alpha.id,
    })
    assert res.status_code in (200, 201), res.text
    return res.json()["id"]


def _close_lost(api, db, deal_id):
    lost = db.query(PipelineStage).filter(PipelineStage.stage_type == "lost").first()
    res = api.call("owner", "PATCH", f"/api/deals/{deal_id}/stage", json={"stage_id": lost.id})
    assert res.status_code == 200, res.text


def _deal(db, deal_id):
    db.expire_all()
    return db.get(Deal, deal_id)


def test_reassigning_the_lead_moves_its_open_deal_and_leaves_a_closed_one(api, db, org):
    lead_id = api.new_lead()
    closed = _open_deal(api, org, lead_id)
    _close_lost(api, db, closed)
    deal_id = _open_deal(api, org, lead_id)

    res = api.call("mgr_same_team", "PATCH", f"/api/leads/{lead_id}", json={"assigned_to_id": org.rep_same_team.id})

    assert res.status_code == 200, res.text
    assert _deal(db, deal_id).assigned_to_id == org.rep_same_team.id
    assert _deal(db, deal_id).team_id == org.alpha.id
    assert _deal(db, closed).assigned_to_id == org.owner.id
    assert api.call("rep_same_team", "GET", f"/api/deals/{deal_id}").status_code == 200


def test_bulk_assign_moves_the_open_deal_too(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)

    res = api.call("mgr_same_team", "POST", "/api/leads/bulk-assign",
                   json={"lead_ids": [lead_id], "assigned_to_id": org.rep_same_team.id})

    assert res.status_code == 200, res.text
    assert res.json()["assigned"] == 1
    assert _deal(db, deal_id).assigned_to_id == org.rep_same_team.id


def test_a_lead_with_an_open_deal_cannot_go_to_the_pool_be_deleted_or_marked_lost(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)

    pool = api.call("mgr_same_team", "POST", f"/api/leads/{lead_id}/release")
    delete = api.call("owner", "DELETE", f"/api/leads/{lead_id}")
    lost = api.call("owner", "PATCH", f"/api/leads/{lead_id}/status", json={"status": "Lost"})
    lost_by_edit = api.call("owner", "PATCH", f"/api/leads/{lead_id}", json={"status": "Lost"})

    for res in (pool, delete, lost, lost_by_edit):
        assert res.status_code == 400, res.text
        assert res.json()["detail"] == OPEN_DEAL
    db.expire_all()
    lead = db.get(Lead, lead_id)
    assert lead.deleted_at is None and lead.assigned_to_id == org.owner.id

    _close_lost(api, db, deal_id)
    assert api.call("owner", "PATCH", f"/api/leads/{lead_id}/status", json={"status": "Lost"}).status_code == 200
    assert api.call("mgr_same_team", "POST", f"/api/leads/{lead_id}/release").status_code == 200


def test_merging_moves_the_open_deal_to_the_kept_leads_owner(api, db, org):
    keep_id = api.new_lead()
    source_id = api.new_lead()
    deal_id = _open_deal(api, org, source_id)
    assert api.call("mgr_same_team", "PATCH", f"/api/leads/{source_id}", json={"assigned_to_id": org.rep_same_team.id}).status_code == 200
    assert _deal(db, deal_id).assigned_to_id == org.rep_same_team.id

    res = api.call("mgr_same_team", "POST", f"/api/leads/{keep_id}/merge", json={"source_id": source_id})

    assert res.status_code == 200, res.text
    deal = _deal(db, deal_id)
    assert deal.lead_id == keep_id
    assert deal.assigned_to_id == org.owner.id
    assert api.call("owner", "GET", f"/api/deals/{deal_id}").status_code == 200


def test_the_leads_list_shows_each_leads_open_deal(api, db, org):
    with_deal = api.new_lead()
    without = api.new_lead()
    deal_id = _open_deal(api, org, with_deal)

    items = {row["id"]: row for row in api.call("owner", "GET", "/api/leads").json()["items"]}

    assert items[with_deal]["open_deal"] == {"id": deal_id, "stage": "Documents Received"}
    assert items[without]["open_deal"] is None
    _close_lost(api, db, deal_id)
    items = {row["id"]: row for row in api.call("owner", "GET", "/api/leads").json()["items"]}
    assert items[with_deal]["open_deal"] is None


def test_meetings_and_calls_saved_on_a_deal_are_saved_on_its_lead(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)
    starts = (datetime.utcnow() + timedelta(days=1)).isoformat()

    meeting = api.call("owner", "POST", "/api/meetings", json={"subject": "Site visit", "starts_at": starts, "deal_id": deal_id})
    call = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "deal_id": deal_id})

    assert meeting.status_code == 201, meeting.text
    assert call.status_code == 201, call.text
    db.expire_all()
    assert db.get(Meeting, meeting.json()["id"]).lead_id == lead_id
    assert db.get(CallLog, call.json()["id"]).lead_id == lead_id
    assert db.get(Lead, lead_id).last_contacted_at is not None


def test_the_deal_lists_meetings_booked_on_its_lead_but_not_another_deals(api, db, org):
    lead_id = api.new_lead()
    old_deal = _open_deal(api, org, lead_id)
    _close_lost(api, db, old_deal)
    deal_id = _open_deal(api, org, lead_id)
    starts = (datetime.utcnow() + timedelta(days=1)).isoformat()
    on_lead = api.call("owner", "POST", "/api/meetings", json={"subject": "On lead", "starts_at": starts, "lead_id": lead_id})
    on_old = api.call("owner", "POST", "/api/meetings", json={"subject": "Old deal", "starts_at": starts, "deal_id": old_deal})
    on_deal = api.call("owner", "POST", "/api/meetings", json={"subject": "On deal", "starts_at": starts, "deal_id": deal_id})

    listed = api.call("owner", "GET", "/api/meetings", params={"deal_id": deal_id}).json()["items"]

    assert {row["subject"] for row in listed} == {"On lead", "On deal"}
    assert {on_lead.status_code, on_old.status_code, on_deal.status_code} == {201}


def test_a_rep_cannot_log_work_on_a_deal_whose_lead_is_not_theirs(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)

    res = api.call("rep_same_team", "POST", "/api/calls", json={"direction": "outbound", "deal_id": deal_id})

    assert res.status_code == 403


def test_an_older_deal_whose_lead_moved_on_keeps_its_owners_work_on_the_deal(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)
    db.get(Lead, lead_id).assigned_to_id = org.rep_same_team.id
    db.commit()
    starts = (datetime.utcnow() + timedelta(days=1)).isoformat()

    call = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "deal_id": deal_id})
    meeting = api.call("owner", "POST", "/api/meetings", json={"subject": "Visit", "starts_at": starts, "deal_id": deal_id})
    by_lead_owner = api.call("rep_same_team", "POST", "/api/calls", json={"direction": "outbound", "deal_id": deal_id})

    assert call.status_code == 201, call.text
    assert meeting.status_code == 201, meeting.text
    assert by_lead_owner.status_code == 201, by_lead_owner.text
    db.expire_all()
    assert db.get(CallLog, call.json()["id"]).lead_id is None
    assert db.get(Meeting, meeting.json()["id"]).lead_id is None
    assert db.get(CallLog, by_lead_owner.json()["id"]).lead_id == lead_id


def test_a_deal_whose_lead_is_in_the_trash_still_takes_calls(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)
    db.get(Lead, lead_id).deleted_at = datetime.utcnow()
    db.commit()

    call = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "deal_id": deal_id})

    assert call.status_code == 201, call.text
    db.expire_all()
    assert db.get(CallLog, call.json()["id"]).lead_id is None


def _stuck(api, deal_id):
    res = api.call("owner", "GET", f"/api/deals/{deal_id}")
    assert res.status_code == 200, res.text
    return res.json()["is_stuck"]


def test_a_call_on_the_lead_keeps_the_deal_from_looking_stuck(api, db, org):
    lead_id = api.new_lead()
    deal_id = _open_deal(api, org, lead_id)
    long_ago = datetime.utcnow() - timedelta(days=20)
    db.query(Deal).filter(Deal.id == deal_id).update({Deal.created_at: long_ago})
    db.query(AuditLog).filter(AuditLog.entity_type == "deal").update({AuditLog.timestamp: long_ago})
    db.query(Task).filter(Task.lead_id == lead_id).update({Task.updated_at: long_ago})
    db.commit()
    assert _stuck(api, deal_id) is True

    db.add(CallLog(company_id=org.company.id, direction="outbound", lead_id=lead_id, logged_at=datetime.utcnow()))
    db.commit()

    assert _stuck(api, deal_id) is False


def test_old_lead_activity_does_not_make_a_new_deal_look_stuck(api, db, org):
    lead_id = api.new_lead()
    db.add(CallLog(company_id=org.company.id, direction="outbound", lead_id=lead_id,
                   logged_at=datetime.utcnow() - timedelta(days=30)))
    db.commit()

    deal_id = _open_deal(api, org, lead_id)

    assert _stuck(api, deal_id) is False
