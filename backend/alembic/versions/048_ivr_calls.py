"""Log inbound IVR calls: department on each call, a webhook token per company.

Two new optional columns, empty on existing rows; old code ignores them. Skipped where they
already exist. A 10 s lock timeout makes it give up rather than queue behind live traffic.

Revision ID: 048_ivr_calls
Revises: 047_invoice_item_stock
Create Date: 2026-12-05
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "048_ivr_calls"
down_revision: Union[str, None] = "047_invoice_item_stock"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX_NAME = "ix_company_settings_exotel_ivr_token"


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "department" not in _columns(bind, "call_logs"):
        op.add_column("call_logs", sa.Column("department", sa.String(length=20), nullable=True))
    if "exotel_ivr_token" not in _columns(bind, "company_settings"):
        op.add_column("company_settings", sa.Column("exotel_ivr_token", sa.String(length=64), nullable=True))
    if INDEX_NAME not in {i["name"] for i in sa.inspect(bind).get_indexes("company_settings")}:
        op.create_index(INDEX_NAME, "company_settings", ["exotel_ivr_token"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if INDEX_NAME in {i["name"] for i in sa.inspect(bind).get_indexes("company_settings")}:
        op.drop_index(INDEX_NAME, table_name="company_settings")
    if "exotel_ivr_token" in _columns(bind, "company_settings"):
        op.drop_column("company_settings", "exotel_ivr_token")
    if "department" in _columns(bind, "call_logs"):
        op.drop_column("call_logs", "department")
