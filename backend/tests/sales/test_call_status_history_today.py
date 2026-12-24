"""Call status picked after a call, a file's and client's history from their lead, and the
dashboards' counts for today."""
from datetime import datetime, timedelta

from app.models.ops.document import Document
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.deal import Deal
from app.models.sales.email_log import EmailLog
from app.models.sales.lead import Lead
from tests.sales.conftest import _user, api, org  # noqa: F401
from tests.sales.test_loan_pipeline import _open_file


def _log_call(api, who, lead_id, **extra):
    res = api.call(who, "POST", "/api/calls", json={"direction": "outbound", "lead_id": lead_id, **extra})
    assert res.status_code == 201, res.text
    return res.json()


def _today(api, who):
    res = api.call(who, "GET", "/api/eod/today")
    assert res.status_code == 200, res.text
    return res.json()


def test_call_status_is_checked_changed_and_kept_apart_from_the_provider_outcome(api, org, db):
    lead_id = api.new_lead()
    call = _log_call(api, "owner", lead_id, outcome="no-answer", call_status="Not_Answering ")
    assert (call["call_status"], call["outcome"]) == ("not_answering", "no-answer")

    bad = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "lead_id": lead_id, "call_status": "busy"})
    assert bad.status_code == 400
    assert db.query(CallLog).count() == 1

    changed = api.call("owner", "PATCH", f"/api/calls/{call['id']}", json={"call_status": "contacted"})
    assert changed.status_code == 200, changed.text
    assert (changed.json()["call_status"], changed.json()["outcome"]) == ("contacted", "no-answer")
    assert api.call("owner", "PATCH", f"/api/calls/{call['id']}", json={"call_status": "maybe"}).status_code == 400
    assert api.call("owner", "GET", f"/api/calls/{call['id']}").json()["call_status"] == "contacted"

    assert api.call("rep_other_team", "PATCH", f"/api/calls/{call['id']}", json={"call_status": "not_reachable"}).status_code == 404
    assert api.call("mgr_same_team", "PATCH", f"/api/calls/{call['id']}", json={"call_status": "not_reachable"}).status_code == 200
    cleared = api.call("owner", "PATCH", f"/api/calls/{call['id']}", json={"call_status": None})
    assert cleared.status_code == 200 and cleared.json()["call_status"] is None

    listed = api.call("owner", "GET", "/api/calls", params={"lead_id": lead_id}).json()["items"]
    assert [c["call_status"] for c in listed] == [None]


def test_calls_that_did_not_reach_the_lead_are_not_counted_as_contacted(api, org):
    reached, unanswered, unreachable, unmarked = (api.new_lead() for _ in range(4))
    _log_call(api, "owner", reached, call_status="contacted")
    _log_call(api, "owner", unanswered, call_status="not_answering")
    _log_call(api, "owner", unreachable, call_status="not_reachable")
    _log_call(api, "owner", unmarked)
    counts = _today(api, "owner")
    assert (counts["calls_made"], counts["leads_contacted"]) == (4, 2)


def test_today_counts_cover_a_reps_own_work_a_managers_team_and_everyone_for_md(api, org, db):
    lead_id = api.new_lead()
    assert db.get(Lead, lead_id).assigned_to_id == org.owner.id
    old_lead = api.new_lead()
    db.get(Lead, old_lead).created_at = datetime.utcnow() - timedelta(days=3)
    _log_call(api, "owner", lead_id, call_status="contacted")
    _open_file(api, org, lead_id)

    other_lead = api.new_lead()
    db.get(Lead, other_lead).assigned_to_id = org.rep_other_team.id
    db.get(Lead, other_lead).team_id = org.beta.id
    db.add(CallLog(company_id=org.company.id, direction="outbound", provider="twilio", lead_id=other_lead,
                   created_by_id=org.rep_other_team.id, logged_at=datetime.utcnow(), outcome="completed"))
    for when, direction in ((datetime.utcnow(), "inbound"), (datetime.utcnow() - timedelta(days=2), "inbound"),
                            (datetime.utcnow(), "outbound")):
        db.add(EmailLog(company_id=org.company.id, lead_id=lead_id, to_email="me@acc.test", subject="Re: docs",
                        body="b", status="sent", direction=direction, created_at=when,
                        sent_by_id=org.owner.id if direction == "outbound" else None))
    db.commit()

    owner = _today(api, "owner")
    assert {k: owner[k] for k in ("calls_made", "leads_contacted", "emails_sent", "emails_received",
                                  "new_leads", "files_opened", "follow_ups_completed")} == {
        "calls_made": 1, "leads_contacted": 1, "emails_sent": 1, "emails_received": 1,
        "new_leads": 1, "files_opened": 1, "follow_ups_completed": 0,
    }
    assert {k: _today(api, "rep_same_team")[k] for k in ("calls_made", "emails_received", "new_leads")} == {
        "calls_made": 0, "emails_received": 0, "new_leads": 0}

    team = _today(api, "mgr_same_team")
    assert (team["calls_made"], team["emails_received"], team["new_leads"], team["files_opened"]) == (1, 1, 1, 1)
    beta = _today(api, "mgr_other_team")
    assert (beta["calls_made"], beta["emails_received"], beta["new_leads"], beta["files_opened"]) == (1, 0, 1, 0)
    everyone = _today(api, "md")
    assert (everyone["calls_made"], everyone["emails_received"], everyone["new_leads"]) == (2, 1, 2)

    assert api.call("purchase", "GET", "/api/eod/today").status_code == 403
    no_team = _user(db, "mgrnoteam", "manager", org.company)
    assert api.call(no_team, "GET", "/api/eod/today").status_code == 400


def test_a_files_history_shows_its_lead_but_not_its_sister_files(api, org, db):
    lead_id = api.new_lead()
    lead_call = _log_call(api, "owner", lead_id, call_status="not_answering")
    assert api.call("owner", "POST", f"/api/leads/{lead_id}/notes", params={"content": "Wants 15 lakh"}).status_code == 201
    first, second = _open_file(api, org, lead_id), _open_file(api, org, lead_id, title="Second loan")
    file_call = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "deal_id": first["id"]}).json()
    sister_call = api.call("owner", "POST", "/api/calls", json={"direction": "outbound", "deal_id": second["id"],
                                                                  "lead_id": lead_id}).json()

    res = api.call("owner", "GET", f"/api/timeline/deal/{first['id']}")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["lead_id"] == lead_id
    calls = {i["source_id"]: i for i in body["items"] if i["kind"] == "call"}
    assert set(calls) == {lead_call["id"], file_call["id"]}
    assert sister_call["id"] not in calls
    assert (calls[lead_call["id"]]["from_lead"], calls[lead_call["id"]]["call_status"]) == (True, "not_answering")
    assert (calls[file_call["id"]]["from_lead"], calls[file_call["id"]]["direction"]) == (False, "outbound")
    titles = {(i["title"], i["from_lead"]) for i in body["items"] if i["kind"] in ("note", "audit")}
    assert ("Note", True) in titles
    assert ("Lead created", True) in titles
    assert ("Deal opened at Documents Received", False) in titles

    lead_only = api.call("owner", "GET", f"/api/timeline/lead/{lead_id}").json()
    assert lead_only["lead_id"] is None
    assert all(i["from_lead"] is False for i in lead_only["items"] if "from_lead" in i)


def test_a_file_hides_its_lead_from_someone_who_may_not_see_the_lead(api, org, db):
    lead_id = api.new_lead()
    _log_call(api, "owner", lead_id)
    deal = _open_file(api, org, lead_id)
    row = db.get(Deal, deal["id"])
    row.assigned_to_id = org.rep_same_team.id
    db.commit()

    res = api.call("rep_same_team", "GET", f"/api/timeline/deal/{deal['id']}")
    assert res.status_code == 200, res.text
    assert res.json()["lead_id"] is None
    assert [i for i in res.json()["items"] if i["kind"] == "call" or i.get("from_lead")] == []
    md = api.call("md", "GET", f"/api/timeline/deal/{deal['id']}").json()
    assert md["lead_id"] == lead_id and any(i["kind"] == "call" for i in md["items"])

    db.get(Lead, lead_id).deleted_at = datetime.utcnow()
    db.commit()
    assert api.call("md", "GET", f"/api/timeline/deal/{deal['id']}").json()["lead_id"] is None


def test_a_converted_client_shows_its_leads_history_and_documents(api, org, db, tmp_path, monkeypatch):
    lead_id = api.new_lead()
    lead_call = _log_call(api, "owner", lead_id, call_status="contacted")
    client = Client(company_id=org.company.id, name="SECRETCLIENT", assigned_to_id=org.owner.id,
                    team_id=org.alpha.id, converted_from_lead_id=lead_id)
    plain = Client(company_id=org.company.id, name="Walk-in", assigned_to_id=org.owner.id, team_id=org.alpha.id)
    db.add_all([client, plain])
    db.commit()
    for name, lead, owner_client in (("pan.pdf", lead_id, None), ("deed.pdf", None, client.id), ("other.pdf", None, plain.id)):
        path = tmp_path / name
        path.write_bytes(b"%PDF-1.4")
        db.add(Document(filename=name, stored_filename=f"s-{name}", file_path=str(path), file_size=8,
                        lead_id=lead, client_id=owner_client, company_id=org.company.id, uploaded_by_id=org.owner.id))
    db.commit()

    feed = api.call("owner", "GET", f"/api/timeline/client/{client.id}").json()
    assert feed["lead_id"] == lead_id
    call = next(i for i in feed["items"] if i["kind"] == "call")
    assert (call["source_id"], call["from_lead"]) == (lead_call["id"], True)
    assert api.call("owner", "GET", f"/api/timeline/client/{plain.id}").json()["lead_id"] is None

    names = lambda who, cid: sorted(d["filename"] for d in api.call(who, "GET", f"/api/documents/client/{cid}").json())
    assert names("owner", client.id) == ["deed.pdf", "pan.pdf"]
    assert names("md", client.id) == ["deed.pdf", "pan.pdf"]
    assert names("mgr_same_team", client.id) == ["deed.pdf", "pan.pdf"]
    assert names("owner", plain.id) == ["other.pdf"]
    assert api.call("rep_same_team", "GET", f"/api/documents/client/{client.id}").status_code == 403
    assert api.call("mgr_other_team", "GET", f"/api/documents/client/{client.id}").status_code == 403

    db.get(Lead, lead_id).assigned_to_id = org.rep_same_team.id
    db.commit()
    assert names("owner", client.id) == ["deed.pdf"]
