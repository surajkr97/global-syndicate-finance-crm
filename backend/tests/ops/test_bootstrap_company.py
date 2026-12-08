import importlib.util
from pathlib import Path

import pytest

from app.models.core.company import Company
from app.models.core.company_settings import CompanySettings
from app.models.core.user import User
from app.models.sales.pipeline import Pipeline
from app.utils.security import verify_password

_SPEC = importlib.util.spec_from_file_location(
    "bootstrap_company", Path(__file__).resolve().parents[2] / "scripts" / "bootstrap_company.py"
)
bootstrap = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(bootstrap)


def test_bootstrap_creates_active_company_and_admin(db):
    company, admin, password = bootstrap.bootstrap_company(
        db, name="Acme Finance", code="acm", admin_email="boss@acme.test", admin_name="Boss"
    )
    assert len(password) >= 16
    stored = db.query(Company).one()
    assert stored.status.value == "active" and stored.company_code == "ACM"
    assert db.query(CompanySettings).filter_by(company_id=stored.id).one().company_name == "Acme Finance"
    user = db.query(User).filter_by(email="boss@acme.test").one()
    assert user.company_id == stored.id and user.role.value == "admin"
    assert user.status.value == "active" and user.is_active
    assert verify_password(password, user.hashed_password)
    assert db.query(Pipeline).filter_by(company_id=stored.id, is_default=True).count() == 1


def test_bootstrap_uses_given_password_and_refuses_second_run(db):
    _, _, password = bootstrap.bootstrap_company(
        db, name="Acme", code="ACM", admin_email="a@acme.test", admin_name="A", admin_password="Chosen#Pass1"
    )
    assert password == "Chosen#Pass1"
    with pytest.raises(bootstrap.BootstrapError):
        bootstrap.bootstrap_company(db, name="Other", code="OTH", admin_email="b@other.test", admin_name="B")
    assert db.query(Company).count() == 1


def test_bootstrap_rejects_code_longer_than_three(db):
    with pytest.raises(bootstrap.BootstrapError):
        bootstrap.bootstrap_company(db, name="Acme", code="ACME", admin_email="a@acme.test", admin_name="A")
    assert db.query(Company).count() == 0


def test_bootstrap_takes_over_the_empty_default_company(db):
    db.add(Company(id=1, name="Default Company", status="active"))
    db.commit()
    company, _, _ = bootstrap.bootstrap_company(
        db, name="Global Syndicate Finance", code="GSF", admin_email="a@gsf.test", admin_name="A"
    )
    assert company.id == 1
    stored = db.query(Company).one()
    assert stored.name == "Global Syndicate Finance" and stored.company_code == "GSF"
    assert db.query(CompanySettings).filter_by(company_id=1).one().company_name == "Global Syndicate Finance"
    assert db.query(User).filter_by(email="a@gsf.test").one().company_id == 1
