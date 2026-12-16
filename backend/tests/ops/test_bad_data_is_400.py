"""Values the database refuses come back as 400, not as a server error."""
import pytest

from tests.conftest import PG_TEST_URL
from tests.helpers.auth import create_active_user
from tests.helpers.factories import create_company
from app.utils.security import crm_access_token

pytestmark = pytest.mark.skipif(not PG_TEST_URL, reason="SQLite accepts NUL bytes; only PostgreSQL refuses them")


def test_nul_byte_in_a_filter_is_a_400(client, db):
    company = create_company(db, name="Nul Co", company_code="NUL")
    admin = create_active_user(db, email="admin@nul.co", role="admin", company_id=company.id)
    response = client.get("/api/users", params={"role": "\x00"},
                          headers={"Authorization": f"Bearer {crm_access_token(admin)}"})
    assert response.status_code == 400, response.text
    assert client.get("/api/users", headers={"Authorization": f"Bearer {crm_access_token(admin)}"}).status_code == 200
