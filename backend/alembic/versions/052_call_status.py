"""Call status picked by the rep after a call.

Adds one optional column, call_logs.call_status (contacted / not_answering / not_reachable).
It is kept apart from call_logs.outcome, which the phone provider keeps updating after the
call. Old code ignores the column. Downgrade drops it.

Revision ID: 052_call_status
Revises: 051_loan_pipeline_meetings
Create Date: 2026-12-24
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "052_call_status"
down_revision: Union[str, None] = "051_loan_pipeline_meetings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "call_status" not in _columns(bind, "call_logs"):
        op.add_column("call_logs", sa.Column("call_status", sa.String(20), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "call_status" in _columns(bind, "call_logs"):
        op.drop_column("call_logs", "call_status")
