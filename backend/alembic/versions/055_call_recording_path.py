"""Call recordings kept on our own server.

Adds call_logs.recording_path: where the call's MP3 is saved under uploads/recordings, once
the recordings job has copied it from the phone provider. Old code ignores the column.
Downgrade drops it; the files stay on disk.

Revision ID: 055_call_recording_path
Revises: 054_email_cc
Create Date: 2026-12-25
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "055_call_recording_path"
down_revision: Union[str, None] = "054_email_cc"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "recording_path" not in _columns(bind, "call_logs"):
        op.add_column("call_logs", sa.Column("recording_path", sa.String(255), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "recording_path" in _columns(bind, "call_logs"):
        op.drop_column("call_logs", "recording_path")
