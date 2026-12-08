from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.models.sales.lead import Lead
from app.utils.security import crm_access_token
from tests.helpers.auth import create_active_user
from tests.helpers.factories import create_company

TOKEN_A = "a" * 43
TOKEN_B = "b" * 43


def test_ivr_token_only_touches_its_own_company(client, db):
    a = create_company(db, name="A Co", company_code="AIV")
    b = create_company(db, name="B Co", company_code="BIV")
    db.add_all([
        CompanySettings(company_id=a.id, company_name="A", exotel_ivr_token=TOKEN_A),
        CompanySettings(company_id=b.id, company_name="B", exotel_ivr_token=TOKEN_B),
    ])
    db.commit()
    admin_b = create_active_user(db, email="b-admin@x.co", role="admin", company_id=b.id)

    # B's call, in flight.
    assert client.get(f"/api/telephony/exotel/ivr/{TOKEN_B}/start", params={"CallSid": "SID", "From": "9811122233"}).status_code == 200
    db.expire_all()
    (call_b,) = db.query(CallLog).all()
    assert call_b.company_id == b.id

    # A's token reusing B's CallSid must not modify B's call; it gets its own row and lead in A.
    r = client.get(
        f"/api/telephony/exotel/ivr/{TOKEN_A}/end",
        params={"CallSid": "SID", "From": "9811122233", "DialCallStatus": "completed", "DialCallDuration": "30"},
    )
    assert r.status_code == 200
    db.expire_all()
    db.refresh(call_b)
    assert call_b.outcome == "in_menu" and call_b.duration_seconds is None
    rows = {c.company_id: c for c in db.query(CallLog).all()}
    assert set(rows) == {a.id, b.id}
    assert rows[a.id].outcome == "answered"
    assert {l.company_id for l in db.query(Lead).all()} == {a.id, b.id}
    assert rows[a.id].lead_id != rows[b.id].lead_id

    # Positive control: B's own admin sees B's call; A's data never shows up.
    headers = {"Authorization": f"Bearer {crm_access_token(admin_b)}"}
    items = client.get("/api/calls", headers=headers).json()["items"]
    assert [i["company_id"] for i in items] == [b.id]
    live = client.get("/api/calls", params={"status": "live"}, headers=headers).json()["items"]
    assert [i["id"] for i in live] == [call_b.id]
    assert client.get(f"/api/calls/{rows[a.id].id}", headers=headers).status_code == 404
