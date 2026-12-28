"""Inbound Exotel IVR: Passthru stages, caller matching, derived status, settings, call list filters."""
from datetime import timedelta

import pytest

from app.models.core.company_settings import CompanySettings
from app.models.core.team import Team
from app.models.core.user import User
from app.models.sales.call_log import CallLog
from app.models.sales.client import Client
from app.models.sales.lead import Lead
from app.models.sales.note import Note
from app.services.sales.activity_parents import naive_utc_now
from app.utils.security import crm_access_token
from tests.helpers.factories import create_company

TOKEN = "t" * 43
OTHER_TOKEN = "o" * 43


def _user(db, company, name, role, phone=None, active=True):
    user = User(
        email=f"{name}@{company.company_code.lower()}.test", full_name=name, hashed_password="x",
        role=role, company_id=company.id, status="active", is_active=active, phone=phone,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth(user):
    return {"Authorization": f"Bearer {crm_access_token(user)}"}


@pytest.fixture
def ivr(client, db):
    company = create_company(db, name="Ivr Co", company_code="IVR")
    db.add(CompanySettings(company_id=company.id, company_name="Ivr Co", exotel_ivr_token=TOKEN))
    db.commit()
    return type("Ivr", (), {
        "company": company,
        "admin": _user(db, company, "admin", "admin"),
        "sales": _user(db, company, "rep", "sales"),
        "agent": _user(db, company, "agent", "sales", phone="9876500001"),
        "client": client,
        "db": db,
    })


def hit(ivr, stage, sid="CA1", token=TOKEN, **params):
    params = {"CallSid": sid, **params}
    return ivr.client.get(f"/api/telephony/exotel/ivr/{token}/{stage}", params=params)


def start(ivr, sid="CA1", caller="09811122233", **extra):
    return hit(ivr, "start", sid, From=caller, To="0804000000", **extra)


def menu(ivr, sid="CA1", dept="sales", **extra):
    return hit(ivr, "menu", sid, dept=dept, digits='"1"' if dept == "sales" else '"2"', **extra)


def end(ivr, sid="CA1", dept="sales", status="completed", **extra):
    return hit(ivr, "end", sid, dept=dept, DialCallStatus=status, **extra)


def calls(ivr, sid="CA1"):
    ivr.db.expire_all()
    return ivr.db.query(CallLog).filter(CallLog.provider_call_id == sid).all()


def test_full_answered_flow(ivr):
    for r in (
        start(ivr),
        menu(ivr),
        end(ivr, DialWhomNumber="09876500001", DialCallDuration="95"),
    ):
        assert r.status_code == 200
    (call,) = calls(ivr)
    assert call.outcome == "answered"
    assert call.department == "sales"
    assert call.created_by_id == ivr.agent.id
    assert call.duration_seconds == 95
    assert call.ended_at is not None
    assert call.from_phone == "09811122233"
    assert call.lead_id is not None
    assert ivr.db.query(Lead).get(call.lead_id).last_contacted_at is not None


def test_agent_and_duration_fall_back_to_legs(ivr):
    start(ivr)
    menu(ivr, dept="support")
    end(ivr, dept="support", **{"Legs[0][Number]": "+919876500001", "Legs[0][OnCallDuration]": "40"})
    (call,) = calls(ivr)
    assert (call.created_by_id, call.duration_seconds, call.department) == (ivr.agent.id, 40, "support")


def test_duration_is_talk_time_not_time_since_the_call_started(ivr):
    """The 26 Dec live test: DialCallDuration 25 counted the ringing; the agent talked 9 s."""
    start(ivr)
    menu(ivr)
    end(ivr, DialWhomNumber="09876500001", DialCallDuration="25", **{
        "Legs[0][Number]": "09876500001", "Legs[0][Type]": "single", "Legs[0][OnCallDuration]": "9",
    })
    (call,) = calls(ivr)
    assert (call.outcome, call.duration_seconds, call.created_by_id) == ("answered", 9, ivr.agent.id)


def test_agent_who_talked_is_credited_when_several_were_rung(ivr):
    other = _user(ivr.db, ivr.company, "other", "sales", phone="9876500002")
    start(ivr)
    menu(ivr)
    end(ivr, DialWhomNumber="09876500001", DialCallDuration="70", **{
        "Legs[0][Number]": "09876500001", "Legs[0][OnCallDuration]": "0",
        "Legs[1][Number]": "09876500002", "Legs[1][OnCallDuration]": "38",
    })
    (call,) = calls(ivr)
    assert (call.duration_seconds, call.created_by_id) == (38, other.id)


def test_talk_leg_with_unknown_number_falls_back_to_dial_whom(ivr):
    start(ivr)
    menu(ivr)
    end(ivr, DialWhomNumber="09876500001", **{
        "Legs[0][Number]": "09000000123", "Legs[0][OnCallDuration]": "15",
    })
    (call,) = calls(ivr)
    assert (call.duration_seconds, call.created_by_id) == (15, ivr.agent.id)


def test_inactive_agent_not_matched(ivr):
    _user(ivr.db, ivr.company, "gone", "sales", phone="9000000009", active=False)
    start(ivr)
    end(ivr, DialWhomNumber="9000000009", DialCallDuration="5")
    (call,) = calls(ivr)
    assert call.outcome == "answered" and call.created_by_id is None


def test_missed_flow(ivr):
    start(ivr)
    menu(ivr)
    end(ivr, status="no-answer")
    (call,) = calls(ivr)
    assert call.outcome == "missed" and call.ended_at is not None and call.created_by_id is None


@pytest.mark.parametrize("order", [("end", "menu", "start"), ("menu", "start", "end"), ("end", "start", "menu")])
def test_out_of_order_stages_converge(ivr, order):
    fns = {
        "start": lambda: start(ivr),
        "menu": lambda: menu(ivr),
        "end": lambda: end(ivr, DialWhomNumber="9876500001", DialCallDuration="12"),
    }
    for name in order:
        assert fns[name]().status_code == 200
    (call,) = calls(ivr)
    assert call.outcome == "answered"
    assert call.department == "sales"
    assert call.duration_seconds == 12
    assert call.from_phone == "09811122233"
    assert ivr.db.query(Lead).count() == 1


def test_repeated_stage_is_idempotent(ivr):
    for _ in range(2):
        start(ivr)
        menu(ivr)
    assert len(calls(ivr)) == 1
    assert ivr.db.query(Lead).count() == 1


def test_known_lead_caller_is_linked_not_duplicated(ivr):
    lead = Lead(company_id=ivr.company.id, name="Asha", phone="+91 98111 22233", source="Web")
    ivr.db.add(lead)
    ivr.db.commit()
    start(ivr, caller="09811122233")
    (call,) = calls(ivr)
    assert call.lead_id == lead.id
    assert ivr.db.query(Lead).count() == 1


def test_known_client_caller_is_linked(ivr):
    c = Client(company_id=ivr.company.id, name="Big Client", phone="9811122233")
    ivr.db.add(c)
    ivr.db.commit()
    start(ivr, caller="919811122233")
    (call,) = calls(ivr)
    assert call.client_id == c.id and call.lead_id is None
    assert ivr.db.query(Lead).count() == 0


def test_unknown_caller_creates_one_unassigned_lead_and_reuses_it(ivr):
    ivr.db.add(Team(company_id=ivr.company.id, name="Only"))
    ivr.db.commit()
    start(ivr, "CA1", caller="09811122233")
    start(ivr, "CA2", caller="+919811122233")
    start(ivr, "CA3", caller="919811122233")
    ivr.db.expire_all()
    leads = ivr.db.query(Lead).all()
    assert len(leads) == 1
    lead = leads[0]
    assert lead.name == "Caller 09811122233"
    assert lead.source == "Phone call" and lead.assigned_to_id is None
    assert lead.team_id is not None
    assert {c.lead_id for c in ivr.db.query(CallLog).all()} == {lead.id}

    r = ivr.client.get("/api/leads", params={"unassigned": True}, headers=_auth(ivr.admin))
    assert [i["id"] for i in r.json()["items"]] == [lead.id]


def test_zero_prefix_and_plus91_match_same_stored_lead(ivr):
    lead = Lead(company_id=ivr.company.id, name="Zed", phone="09811122233")
    ivr.db.add(lead)
    ivr.db.commit()
    start(ivr, "CA1", caller="+919811122233")
    start(ivr, "CA2", caller="9811122233")
    assert {c.lead_id for c in ivr.db.query(CallLog).all()} == {lead.id}


def test_bad_token_and_stage_are_404(ivr):
    assert hit(ivr, "start", token="x" * 43, From="1").status_code == 404
    assert hit(ivr, "start", token="short", From="1").status_code == 404
    assert hit(ivr, "bogus", From="1").status_code == 404
    assert ivr.db.query(CallLog).count() == 0


def test_post_is_accepted(ivr):
    r = ivr.client.post(f"/api/telephony/exotel/ivr/{TOKEN}/start", data={"CallSid": "CA9", "From": "9811122233"})
    assert r.status_code == 200
    assert len(calls(ivr, "CA9")) == 1


def test_missing_call_sid_is_ignored(ivr):
    assert ivr.client.get(f"/api/telephony/exotel/ivr/{TOKEN}/start", params={"From": "1"}).status_code == 200
    assert ivr.db.query(CallLog).count() == 0


def _backdate(ivr, sid, minutes):
    (call,) = calls(ivr, sid)
    call.started_at = naive_utc_now() - timedelta(minutes=minutes)
    call.logged_at = call.started_at
    ivr.db.commit()


def test_status_derivation_and_filters(ivr):
    start(ivr, "LIVE1", caller="9000000001")                        # in menu, fresh -> live
    start(ivr, "LIVE2", caller="9000000002"); menu(ivr, "LIVE2")    # ringing, fresh -> live
    start(ivr, "ABAN", caller="9000000003"); _backdate(ivr, "ABAN", 4)
    start(ivr, "STALE", caller="9000000004"); menu(ivr, "STALE", dept="support"); _backdate(ivr, "STALE", 5 * 24 * 60)
    start(ivr, "TALK", caller="9000000007"); menu(ivr, "TALK"); _backdate(ivr, "TALK", 120)   # long conversation -> still live
    start(ivr, "NOEND", caller="9000000008"); menu(ivr, "NOEND"); _backdate(ivr, "NOEND", 181)  # no end passthru -> missed
    start(ivr, "ANS", caller="9000000005"); menu(ivr, "ANS"); end(ivr, "ANS", DialCallDuration="5")
    start(ivr, "MISS", caller="9000000006"); menu(ivr, "MISS"); end(ivr, "MISS", status="busy")

    def listing(user=None, **params):
        r = ivr.client.get("/api/calls", params=params, headers=_auth(user or ivr.admin))
        assert r.status_code == 200, r.text
        return r.json()

    by_sid = {c["provider_call_id"]: c for c in listing()["items"]}
    assert {k: v["status"] for k, v in by_sid.items()} == {
        "LIVE1": "live", "LIVE2": "live", "TALK": "live", "NOEND": "missed", "ABAN": "abandoned", "STALE": "missed", "ANS": "answered", "MISS": "missed",
    }
    for status, expected in {
        "live": {"LIVE1", "LIVE2", "TALK"}, "abandoned": {"ABAN"}, "answered": {"ANS"}, "missed": {"STALE", "MISS", "NOEND"},
    }.items():
        body = listing(status=status, limit=500)
        assert {c["provider_call_id"] for c in body["items"]} == expected
        assert body["total"] == len(expected)
    assert {c["provider_call_id"] for c in listing(department="support")["items"]} == {"STALE"}
    assert listing(status="missed", limit=1)["total"] == 3
    assert len(listing(status="missed", limit=1)["items"]) == 1

    today = naive_utc_now().date().isoformat()
    yesterday = (naive_utc_now() - timedelta(days=1)).date().isoformat()
    assert listing(date_from=today, date_to=today)["total"] == 7   # STALE is five days old
    assert listing(date_to=yesterday)["total"] == 1
    assert listing(date_from=yesterday)["total"] == 7

    # a sales rep holds none of these leads yet sees every live call
    assert {c["provider_call_id"] for c in listing(ivr.sales, status="live")["items"]} == {"LIVE1", "LIVE2", "TALK"}
    assert listing(ivr.sales)["total"] == 0
    assert listing(ivr.sales, status="answered")["total"] == 0

    assert ivr.client.get("/api/calls", params={"status": "bogus"}, headers=_auth(ivr.admin)).status_code == 400
    assert ivr.client.get("/api/calls", params={"department": "x"}, headers=_auth(ivr.admin)).status_code == 400


def test_serialized_row_has_lead_and_agent_details(ivr):
    lead = Lead(company_id=ivr.company.id, name="Asha", phone="9811122233", source="Referral")
    ivr.db.add(lead)
    ivr.db.commit()
    ivr.db.add_all([
        Note(company_id=ivr.company.id, lead_id=lead.id, content="old"),
        Note(company_id=ivr.company.id, lead_id=lead.id, content="n" * 300),
    ])
    ivr.db.commit()
    start(ivr)
    menu(ivr)
    end(ivr, DialWhomNumber="9876500001", DialCallDuration="9")
    item = ivr.client.get("/api/calls", headers=_auth(ivr.admin)).json()["items"][0]
    assert item["lead_name"] == "Asha"
    assert item["agent_name"] == ivr.agent.full_name
    assert item["lead_source"] == "Referral"
    assert item["lead_status"] == "Active"
    assert item["lead_note"] == "n" * 140
    assert item["department"] == "sales" and item["status"] == "answered"
    assert item["client_name"] is None


def test_non_ivr_calls_have_null_status_and_notes_patch_works(ivr):
    lead = Lead(company_id=ivr.company.id, name="Manual", phone="9000000077")
    ivr.db.add(lead)
    ivr.db.commit()
    r = ivr.client.post("/api/calls", json={"direction": "outbound", "outcome": "connected", "lead_id": lead.id}, headers=_auth(ivr.admin))
    assert r.status_code == 201, r.text
    assert r.json()["status"] is None and r.json()["department"] is None
    start(ivr)
    call_id = ivr.client.get("/api/calls", params={"status": "live"}, headers=_auth(ivr.admin)).json()["items"][0]["id"]
    r = ivr.client.patch(f"/api/calls/{call_id}", json={"notes": "wants a loan"}, headers=_auth(ivr.admin))
    assert r.status_code == 200 and r.json()["notes"] == "wants a loan"


def test_settings_endpoints_roles_and_rotation(ivr):
    assert ivr.client.get("/api/telephony/ivr/settings", headers=_auth(ivr.sales)).status_code == 403
    assert ivr.client.post("/api/telephony/ivr/settings/token", headers=_auth(ivr.sales)).status_code == 403

    r = ivr.client.get("/api/telephony/ivr/settings", headers=_auth(ivr.admin))
    assert r.status_code == 200
    body = r.json()
    assert body["configured"] is True
    assert body["urls"]["start"].endswith(f"/api/telephony/exotel/ivr/{TOKEN}/start")
    assert body["urls"]["menu_support"].endswith(f"/menu?dept=support")
    assert set(body["urls"]) == {"start", "menu_sales", "menu_support", "end_sales", "end_support"}

    r = ivr.client.post("/api/telephony/ivr/settings/token", headers=_auth(ivr.admin))
    assert r.status_code == 200
    new = r.json()["urls"]["start"].split("/ivr/")[1].split("/")[0]
    assert new != TOKEN and len(new) >= 40
    assert hit(ivr, "start", token=TOKEN, From="1").status_code == 404
    assert hit(ivr, "start", token=new, From="9811122233").status_code == 200


def test_settings_unconfigured_and_created_on_first_rotation(client, db):
    company = create_company(db, name="Bare", company_code="BAR")
    admin = _user(db, company, "boss", "md")
    r = client.get("/api/telephony/ivr/settings", headers=_auth(admin))
    assert r.json() == {"configured": False, "urls": None}
    r = client.post("/api/telephony/ivr/settings/token", headers=_auth(admin))
    assert r.json()["configured"] is True
