"""Google Sheet lead import: the saved column matching and the team new rows go to.

Two new optional columns, empty on existing rows; old code ignores them and keeps the
automatic header matching. Skipped where they already exist. A 10 s lock timeout makes it
give up rather than queue behind live traffic.

Revision ID: 050_lead_sheet_mapping
Revises: 049_call_recording
Create Date: 2026-12-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "050_lead_sheet_mapping"
down_revision: Union[str, None] = "049_call_recording"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    existing = _columns(bind, "company_settings")
    if "lead_sheet_mapping" not in existing:
        op.add_column("company_settings", sa.Column("lead_sheet_mapping", sa.Text(), nullable=True))
    if "lead_sheet_team_id" not in existing:
        op.add_column("company_settings", sa.Column("lead_sheet_team_id", sa.Integer(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    existing = _columns(bind, "company_settings")
    if "lead_sheet_team_id" in existing:
        op.drop_column("company_settings", "lead_sheet_team_id")
    if "lead_sheet_mapping" in existing:
        op.drop_column("company_settings", "lead_sheet_mapping")
