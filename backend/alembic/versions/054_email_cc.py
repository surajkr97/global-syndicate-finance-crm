"""CC addresses on an email.

Adds email_logs.cc_emails: the CC addresses of a sent or synced email, comma-separated.
Old code ignores the column. Downgrade drops it.

Revision ID: 054_email_cc
Revises: 053_email_attachments
Create Date: 2026-12-24
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "054_email_cc"
down_revision: Union[str, None] = "053_email_attachments"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "cc_emails" not in _columns(bind, "email_logs"):
        op.add_column("email_logs", sa.Column("cc_emails", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "cc_emails" in _columns(bind, "email_logs"):
        op.drop_column("email_logs", "cc_emails")
