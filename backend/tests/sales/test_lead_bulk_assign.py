"""Assigning many leads to one person at once."""
from app.models import Lead
from app.models.sales.audit import AuditLog
from app.models.sales.notification import Notification
from app.models.sales.task import Task


def _pool_lead(db, org, name, team="alpha"):
    lead = Lead(company_id=org.company.id, name=name, status="Active", team_id=getattr(org, team).id)
    db.add(lead)
    db.commit()
    db.refresh(lead)
    return lead.id


def _bulk(api, who, lead_ids, assignee):
    return api.call(who, "POST", "/api/leads/bulk-assign", json={"lead_ids": lead_ids, "assigned_to_id": assignee.id})


def _owner_of(db, lead_id):
    db.expire_all()
    return db.get(Lead, lead_id).assigned_to_id


def _notes(db, user):
    db.expire_all()
    return [n.title for n in db.query(Notification).filter(Notification.user_id == user.id).all()]


def test_manager_assigns_pool_leads_and_moves_a_reps_leads_in_one_go(api, db, org):
    pool_a = _pool_lead(db, org, "PoolA")
    pool_b = _pool_lead(db, org, "PoolB")
    reps_own = api.new_lead()
    db.add(Task(company_id=org.company.id, title="Call back", lead_id=reps_own, assigned_to_id=org.owner.id, status="Pending"))
    db.commit()
    before_owner = len(_notes(db, org.owner))

    res = _bulk(api, "mgr_same_team", [pool_a, pool_b, reps_own], org.rep_same_team)

    assert res.status_code == 200, res.text
    assert res.json() == {"assigned": 3, "skipped": []}
    for lead_id in (pool_a, pool_b, reps_own):
        assert _owner_of(db, lead_id) == org.rep_same_team.id
    open_tasks = db.query(Task).filter(Task.lead_id == reps_own).all()
    assert open_tasks and all(task.assigned_to_id == org.rep_same_team.id for task in open_tasks)
    history = {
        (row.entity_id, row.before_value, row.after_value)
        for row in db.query(AuditLog).filter(AuditLog.action == "reassigned").all()
    }
    assert history == {
        (str(pool_a), "Unassigned", org.rep_same_team.full_name),
        (str(pool_b), "Unassigned", org.rep_same_team.full_name),
        (str(reps_own), org.owner.full_name, org.rep_same_team.full_name),
    }
    assert _notes(db, org.rep_same_team).count("3 leads assigned to you") == 1
    assert len(_notes(db, org.owner)) == before_owner + 1


def test_leads_that_cannot_move_are_skipped_with_the_reason(api, db, org):
    good = _pool_lead(db, org, "Good")
    other_team = _pool_lead(db, org, "BetaLead", team="beta")
    client_lead = _pool_lead(db, org, "AlreadyClient")
    db.get(Lead, client_lead).status = "Converted"
    theirs = _pool_lead(db, org, "Theirs")
    db.get(Lead, theirs).assigned_to_id = org.rep_same_team.id
    db.commit()

    res = _bulk(api, "mgr_same_team", [good, other_team, client_lead, theirs, 999999, good], org.rep_same_team)

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["assigned"] == 1
    assert {(row["id"], row["reason"]) for row in body["skipped"]} == {
        (other_team, "Not on your team"),
        (client_lead, "Already a client"),
        (theirs, "Already with this person"),
        (999999, "Lead not found"),
    }
    assert _owner_of(db, good) == org.rep_same_team.id
    assert _owner_of(db, other_team) is None
    assert _owner_of(db, client_lead) is None


def test_only_managers_and_md_can_bulk_assign_and_managers_stay_in_their_team(api, db, org):
    lead_id = _pool_lead(db, org, "Guarded")
    for who in ("owner", "purchase"):
        assert _bulk(api, who, [lead_id], org.rep_same_team).status_code == 403, who
    assert _bulk(api, "mgr_same_team", [lead_id], org.rep_other_team).status_code == 403
    assert _bulk(api, "mgr_same_team", [lead_id], org.purchase).status_code == 400
    assert _owner_of(db, lead_id) is None


def test_md_can_move_leads_to_a_rep_on_another_team(api, db, org):
    lead_id = _pool_lead(db, org, "CrossTeam")
    res = _bulk(api, "md", [lead_id], org.rep_other_team)
    assert res.status_code == 200, res.text
    db.expire_all()
    lead = db.get(Lead, lead_id)
    assert lead.assigned_to_id == org.rep_other_team.id
    assert lead.team_id == org.beta.id


def test_bulk_assign_needs_between_one_and_two_hundred_leads(api, org):
    assert _bulk(api, "md", [], org.owner).status_code == 422
    assert _bulk(api, "md", list(range(1, 202)), org.owner).status_code == 422


def test_lead_timeline_says_who_had_the_lead_and_who_has_it_now(api, db, org):
    lead_id = api.new_lead()
    assert _bulk(api, "mgr_same_team", [lead_id], org.rep_same_team).status_code == 200
    assert api.call("mgr_same_team", "POST", f"/api/leads/{lead_id}/release").status_code == 200
    assert api.call("rep_same_team", "POST", f"/api/leads/{lead_id}/claim").status_code == 200
    items = api.call("mgr_same_team", "GET", f"/api/timeline/lead/{lead_id}").json()["items"]
    titles = [item["title"] for item in items if item["kind"] == "audit"]
    assert f"Owner: {org.owner.full_name} → {org.rep_same_team.full_name}" in titles
    assert f"Back to the pool from {org.rep_same_team.full_name}" in titles
    assert f"Claimed by {org.rep_same_team.full_name}" in titles
