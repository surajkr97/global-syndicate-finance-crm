"""A sheet's matching can only send leads to a team in the same company."""
from app.models.core.team import Team
from tests.helpers.auth import create_active_user, login_user
from tests.helpers.factories import create_company

SHEET = "https://docs.google.com/spreadsheets/d/tenantsheet1/edit?gid=0"


def test_sheet_team_must_belong_to_the_same_company(client, db):
    mine = create_company(db, name="Mine", company_code="TSM")
    theirs = create_company(db, name="Theirs", company_code="TST")
    my_team = Team(company_id=mine.id, name="Mine Sales")
    their_team = Team(company_id=theirs.id, name="Their Sales")
    db.add_all([my_team, their_team])
    db.commit()
    admin = create_active_user(db, email="admin@tsm.test", role="admin", company_id=mine.id)
    login_user(client, admin.email)
    client.put("/api/import/sheets", json={"url": SHEET})

    foreign = client.put("/api/import/sheets/mapping", json={"columns": {"name": "name"}, "team_id": their_team.id})
    own = client.put("/api/import/sheets/mapping", json={"columns": {"name": "name"}, "team_id": my_team.id})

    assert foreign.status_code == 400
    assert own.status_code == 200, own.text
    payload = own.json()
    assert payload["team_id"] == my_team.id
    assert [t["id"] for t in payload["teams"]] == [my_team.id]
