"""Call recording: a company switch, and the recording on each call.

Three new optional columns, empty on existing rows; old code ignores them. Skipped where they
already exist. A 10 s lock timeout makes it give up rather than queue behind live traffic.

Revision ID: 049_call_recording
Revises: 048_ivr_calls
Create Date: 2026-12-17
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "049_call_recording"
down_revision: Union[str, None] = "048_ivr_calls"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    call_columns = _columns(bind, "call_logs")
    if "recording_sid" not in call_columns:
        op.add_column("call_logs", sa.Column("recording_sid", sa.String(length=64), nullable=True))
    if "recording_duration_seconds" not in call_columns:
        op.add_column("call_logs", sa.Column("recording_duration_seconds", sa.Integer(), nullable=True))
    if "call_recording_enabled" not in _columns(bind, "company_settings"):
        op.add_column("company_settings", sa.Column("call_recording_enabled", sa.Integer(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "call_recording_enabled" in _columns(bind, "company_settings"):
        op.drop_column("company_settings", "call_recording_enabled")
    call_columns = _columns(bind, "call_logs")
    if "recording_duration_seconds" in call_columns:
        op.drop_column("call_logs", "recording_duration_seconds")
    if "recording_sid" in call_columns:
        op.drop_column("call_logs", "recording_sid")
