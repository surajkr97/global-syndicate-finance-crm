"""Files sent or received with an email.

Adds documents.email_log_id, the email a document came with or went out with, and its index.
Old code ignores the column. If an email row is ever deleted the link is cleared, not the file.
Downgrade drops the column.

Revision ID: 053_email_attachments
Revises: 052_call_status
Create Date: 2026-12-24
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "053_email_attachments"
down_revision: Union[str, None] = "052_call_status"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDEX = "ix_documents_email_log_id"


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _indexes(bind, table: str) -> set[str]:
    return {i["name"] for i in sa.inspect(bind).get_indexes(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if "email_log_id" not in _columns(bind, "documents"):
        op.add_column(
            "documents",
            sa.Column("email_log_id", sa.Integer(), sa.ForeignKey("email_logs.id", ondelete="SET NULL"), nullable=True),
        )
    if INDEX not in _indexes(bind, "documents"):
        op.create_index(INDEX, "documents", ["email_log_id"])


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    if INDEX in _indexes(bind, "documents"):
        op.drop_index(INDEX, table_name="documents")
    if "email_log_id" in _columns(bind, "documents"):
        op.drop_column("documents", "email_log_id")
