"""Create the one company this install runs, plus its admin user.

A fresh database already holds the empty "Default Company" (id 1) that migration 002 inserts;
the script takes that row over. It refuses to run once any company has users. Run from backend/:
  ./venv/bin/python scripts/bootstrap_company.py --name "Global Syndicate Finance" --code GSF

The admin password is generated and printed once unless --admin-password is given.
"""
import argparse
import os
import secrets
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.core.company import Company
from app.models.core.company_settings import CompanySettings
from app.models.core.user import User
from app.services.sales.lead_form_seed import ensure_default_lead_form
from app.services.sales.pipeline_seed import ensure_default_pipeline
from app.services.sales.workflow import ensure_default_workflow_rules
from app.utils.security import get_password_hash


class BootstrapError(Exception):
    pass


def bootstrap_company(
    db: Session,
    *,
    name: str,
    code: str,
    admin_email: str,
    admin_name: str,
    admin_password: str | None = None,
) -> tuple[Company, User, str]:
    name = name.strip()
    code = code.strip().upper()
    if not name:
        raise BootstrapError("--name must not be empty")
    if not code or len(code) > 3:
        raise BootstrapError("--code must be 1 to 3 characters (companies.company_code is 3 characters wide)")
    if db.query(User).filter(User.company_id.isnot(None)).first() is not None:
        raise BootstrapError("A company with users already exists; refusing to create another one.")
    companies = db.query(Company).order_by(Company.id.asc()).all()
    if len(companies) > 1:
        raise BootstrapError("More than one company exists; refusing to choose one.")

    password = admin_password or secrets.token_urlsafe(16)

    if companies:
        company = companies[0]
        company.name = name
        company.company_code = code
        company.status = "active"
    else:
        company = Company(name=name, company_code=code, status="active")
        db.add(company)
    db.flush()

    settings_row = db.query(CompanySettings).filter(CompanySettings.company_id == company.id).first()
    if settings_row is None:
        db.add(CompanySettings(company_id=company.id, company_name=name))
    else:
        settings_row.company_name = name

    admin = User(
        email=admin_email,
        full_name=admin_name,
        hashed_password=get_password_hash(password),
        role="admin",
        company_id=company.id,
        status="active",
        is_active=True,
        employee_num=1,
    )
    db.add(admin)
    db.commit()
    db.refresh(company)
    db.refresh(admin)

    ensure_default_pipeline(db, company.id)
    ensure_default_lead_form(db, company.id)
    ensure_default_workflow_rules(db, company.id)
    db.commit()
    return company, admin, password


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Create the company and its admin user")
    p.add_argument("--name", required=True, help="Company name")
    p.add_argument("--code", required=True, help="Company code (up to 3 characters)")
    p.add_argument("--admin-email", default="suraj@perioxia.com")
    p.add_argument("--admin-name", default="Suraj Gupta")
    p.add_argument("--admin-password", default=None, help="Generated and printed once if omitted")
    args = p.parse_args(argv)

    with SessionLocal() as db:
        try:
            company, admin, password = bootstrap_company(
                db,
                name=args.name,
                code=args.code,
                admin_email=args.admin_email,
                admin_name=args.admin_name,
                admin_password=args.admin_password,
            )
        except BootstrapError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 1
        print(f"Created company {company.name} (id={company.id}, code={company.company_code}).")
        print(f"Admin: {admin.email}")
    if not args.admin_password:
        print(f"Password (shown once): {password}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
