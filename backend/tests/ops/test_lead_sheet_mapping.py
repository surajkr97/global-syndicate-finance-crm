"""Matching a Google Sheet's columns to lead fields, as for a Facebook lead-ads sheet."""
import csv
import io

from app.models.core.team import Team
from app.models.sales.custom_field import CustomFieldValue
from app.models.sales.lead import Lead
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company

SHEET = "https://docs.google.com/spreadsheets/d/fbleads123/edit?gid=0"
OTHER_SHEET = "https://docs.google.com/spreadsheets/d/otherleads9/edit?gid=0"

HEADERS = [
    "id", "created_time", "ad_name", "campaign_name", "platform",
    "how_much_business_funding_do_you_require?", "what_is_your_annual_business_turnover?",
    "what_is_your_role_in_the_business?", "full_name", "phone_number", "email", "company_name",
    "lead_status", "Remarks", "Priority ",
]

FIELDS = [
    ("funding_required", "Funding required", "text"),
    ("annual_turnover", "Annual turnover", "text"),
    ("role_in_business", "Role in business", "text"),
    ("campaign", "Campaign", "text"),
    ("lead_date", "Lead date", "date"),
]

MATCHING = {
    "full_name": "name",
    "phone_number": "phone",
    "email": "email",
    "company_name": "company",
    "platform": "source",
    "how_much_business_funding_do_you_require?": "cf:funding_required",
    "what_is_your_annual_business_turnover?": "cf:annual_turnover",
    "what_is_your_role_in_the_business?": "cf:role_in_business",
    "campaign_name": "cf:campaign",
    "created_time": "cf:lead_date",
    "Remarks": "notes",
    "Priority ": "notes",
    "ad_name": "skip",
    "lead_status": "skip",
}


def _row(n, platform="fb", remarks="", phone=None, priority=""):
    return [
        f"l:{n}", "2026-12-01T10:15:00+05:30", "Ad A", "Business Loans Dec", platform,
        "10_-_50_lakhs", "1_-_5_crore", "owner", f"Test Person {n}", phone or f"p:+9190000{n:05d}",
        f"person{n}@example.test", f"Firm {n}", "CREATED", remarks, priority,
    ]


def _csv(rows, headers=HEADERS):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(headers)
    writer.writerows(rows)
    return out.getvalue().encode()


def _serve(monkeypatch, body):
    monkeypatch.setattr("app.services.sales.lead_sheet.fetch_sheet_csv", lambda url: body)


def _setup(client, db, code, role="admin"):
    company = create_company(db, name=f"Sheet {code}", company_code=code)
    team = Team(company_id=company.id, name="Sales")
    db.add(team)
    db.commit()
    user = create_active_user(db, email=f"{role}@{code.lower()}.test", role=role, company_id=company.id)
    login_user(client, user.email)
    return company, team, user


def _fields(client):
    for key, name, kind in FIELDS:
        made = client.post("/api/custom-fields", json={
            "entity_type": "lead", "name": name, "field_key": key, "field_type": kind,
        })
        assert made.status_code == 201, made.text


def _connect(client, monkeypatch, body, team):
    assert client.put("/api/import/sheets", json={"url": SHEET}).status_code == 200
    _serve(monkeypatch, body)
    _fields(client)
    saved = client.put("/api/import/sheets/mapping", json={"columns": MATCHING, "team_id": team.id})
    assert saved.status_code == 200, saved.text
    return saved.json()


def test_columns_screen_lists_every_column_with_examples_and_a_first_guess(client, db, monkeypatch):
    _setup(client, db, "SM1")
    client.put("/api/import/sheets", json={"url": SHEET})
    _serve(monkeypatch, _csv([_row(1), _row(2, platform="ig")]))

    res = client.get("/api/import/sheets/columns")

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["headers"] == HEADERS
    assert body["examples"]["platform"] == ["fb", "ig"]
    assert body["saved"] is False
    guess = body["columns"]
    assert guess["full_name"] == "name"
    assert guess["phone_number"] == "phone"
    assert guess["email"] == "email"
    assert guess["company_name"] == "company"
    assert guess["how_much_business_funding_do_you_require?"] == "skip"


def test_sync_fills_the_new_fields_source_and_notes(client, db, monkeypatch):
    company, team, _ = _setup(client, db, "SM2")
    body = _csv([_row(1, remarks="Call after 5 pm", priority="High"), _row(2, platform="ig")])
    payload = _connect(client, monkeypatch, body, team)
    assert payload["columns"]["platform"] == "source"
    assert "ad_name" not in payload["columns"]
    assert payload["team_id"] == team.id
    assert {f["key"] for f in payload["lead_fields"]} >= {key for key, _, _ in FIELDS}

    res = client.post("/api/import/sheets/sync")

    assert res.status_code == 200, res.text
    assert res.json()["created"] == 2
    leads = {lead.name: lead for lead in db.query(Lead).filter(Lead.company_id == company.id).all()}
    first, second = leads["Test Person 1"], leads["Test Person 2"]
    assert first.phone == "919000000001"
    assert first.source == "Facebook"
    assert second.source == "Instagram"
    assert first.company == "Firm 1"
    assert first.service_type is None
    assert first.notes == "Remarks: Call after 5 pm\nPriority: High"
    assert second.notes is None
    assert first.team_id == team.id
    assert first.assigned_to_id is None
    values = {
        row.field_def_id: row.value
        for row in db.query(CustomFieldValue).filter(CustomFieldValue.entity_id == first.id).all()
    }
    lead_fields = client.get("/api/leads/{}".format(first.id)).json()["custom_fields"]
    assert lead_fields == {
        "funding_required": "10_-_50_lakhs",
        "annual_turnover": "1_-_5_crore",
        "role_in_business": "owner",
        "campaign": "Business Loans Dec",
        "lead_date": "2026-12-01",
    }
    assert len(values) == 5

    again = client.post("/api/import/sheets/sync")
    assert again.json()["created"] == 0
    assert again.json()["skipped_duplicate"] == 2


def test_sync_reads_every_row_not_just_the_first_500(client, db, monkeypatch):
    company, team, _ = _setup(client, db, "SM3")
    _connect(client, monkeypatch, _csv([_row(n) for n in range(1, 651)]), team)
    res = client.post("/api/import/sheets/sync")
    assert res.status_code == 200, res.text
    assert res.json()["created"] == 650
    assert db.query(Lead).filter(Lead.company_id == company.id).count() == 650


def test_matching_must_name_one_column_per_field(client, db, monkeypatch):
    _, team, _ = _setup(client, db, "SM4")
    client.put("/api/import/sheets", json={"url": SHEET})
    _fields(client)
    put = lambda columns, team_id=team.id: client.put(
        "/api/import/sheets/mapping", json={"columns": columns, "team_id": team_id}
    )
    assert put({"email": "email"}).status_code == 400
    assert put({"full_name": "name", "company_name": "name"}).status_code == 400
    assert put({"full_name": "name", "x": "cf:not_a_field"}).status_code == 400
    assert put({"full_name": "name", "x": "favourite_colour"}).status_code == 400
    assert put({"full_name": "name"}, team_id=999999).status_code == 400
    assert put({"full_name": "name", "Remarks": "notes", "Priority ": "notes"}).status_code == 200


def test_a_renamed_name_column_stops_the_sync_with_a_clear_message(client, db, monkeypatch):
    company, team, _ = _setup(client, db, "SM5")
    _connect(client, monkeypatch, _csv([_row(1)]), team)
    renamed = [h if h != "full_name" else "Full Name" for h in HEADERS]
    _serve(monkeypatch, _csv([_row(1)], headers=renamed))

    res = client.post("/api/import/sheets/sync")

    assert res.status_code == 400
    assert "full_name" in res.json()["detail"]
    assert db.query(Lead).filter(Lead.company_id == company.id).count() == 0
    assert "full_name" in client.get("/api/import/sheets").json()["last_result"]


def test_a_different_sheet_link_clears_the_matching_but_the_same_sheet_keeps_it(client, db, monkeypatch):
    _, team, _ = _setup(client, db, "SM6")
    _connect(client, monkeypatch, _csv([_row(1)]), team)
    same = client.put("/api/import/sheets", json={"url": SHEET.replace("gid=0", "gid=0&usp=sharing")})
    assert same.json()["columns"] is not None
    other = client.put("/api/import/sheets", json={"url": OTHER_SHEET})
    assert other.status_code == 200
    assert other.json()["columns"] is None


def test_without_a_saved_matching_the_old_automatic_matching_still_works(client, db, monkeypatch):
    company, _, _ = _setup(client, db, "SM7")
    client.put("/api/import/sheets", json={"url": SHEET})
    _serve(monkeypatch, b"name,email,phone\nAda,ada@x.test,p:+919811122233\n")
    res = client.post("/api/import/sheets/sync")
    assert res.status_code == 200, res.text
    lead = db.query(Lead).filter(Lead.company_id == company.id).one()
    assert (lead.name, lead.phone, lead.source) == ("Ada", "919811122233", "Google Sheet")


def test_only_admin_or_md_can_see_or_change_the_matching(client, db):
    _setup(client, db, "SM8", role="manager")
    assert client.get("/api/import/sheets/columns").status_code == 403
    assert client.put("/api/import/sheets/mapping", json={"columns": {"a": "name"}}).status_code == 403
