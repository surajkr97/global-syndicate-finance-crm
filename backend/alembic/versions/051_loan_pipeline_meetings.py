"""GSF loan-file pipeline and meeting type.

Adds four optional columns: pipeline_stages.decision (a stage that ends in approve/reject),
deals.lost_reason, meetings.meeting_type (virtual/physical) and meetings.completed_at. Old
code ignores them.

Then swaps the stock stages of each default pipeline (Qualification, Proposal, Negotiation,
Won, Lost) for GSF's loan-file stages, only where that pipeline holds no deals; any other
pipeline is left as it is. Downgrade drops the columns and leaves the stages.

Revision ID: 051_loan_pipeline_meetings
Revises: 050_lead_sheet_mapping
Create Date: 2026-12-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "051_loan_pipeline_meetings"
down_revision: Union[str, None] = "050_lead_sheet_mapping"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUMNS = [
    ("pipeline_stages", "decision", sa.String(20)),
    ("deals", "lost_reason", sa.String(255)),
    ("meetings", "meeting_type", sa.String(20)),
    ("meetings", "completed_at", sa.DateTime()),
]

_STOCK = ["Qualification", "Proposal", "Negotiation", "Won", "Lost"]

_GSF_STAGES = [
    ("Documents Received", "open", 10, None),
    ("File Submitted", "open", 20, None),
    ("Due Diligence", "open", 30, "approve_reject"),
    ("Meeting", "open", 40, None),
    ("MOU Signing", "open", 50, None),
    ("E-Verification", "open", 60, None),
    ("Loan Authorisation Letter (LAL)", "open", 70, None),
    ("Legal Visit", "open", 80, None),
    ("Sanction Letter", "open", 90, None),
    ("Legal Formalities", "open", 95, None),
    ("Won", "won", 100, None),
    ("Lost", "lost", 0, None),
]


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _swap_stock_stages(bind) -> None:
    pipelines = bind.execute(sa.text(
        "SELECT id, company_id FROM pipelines WHERE is_default = :yes"
    ), {"yes": True}).fetchall()
    for pipeline_id, company_id in pipelines:
        names = [row[0] for row in bind.execute(sa.text(
            "SELECT name FROM pipeline_stages WHERE pipeline_id = :p ORDER BY position, id"
        ), {"p": pipeline_id})]
        if names != _STOCK:
            continue
        has_deals = bind.execute(sa.text(
            "SELECT 1 FROM deals WHERE pipeline_id = :p LIMIT 1"
        ), {"p": pipeline_id}).first()
        if has_deals:
            continue
        bind.execute(sa.text("DELETE FROM pipeline_stages WHERE pipeline_id = :p"), {"p": pipeline_id})
        for position, (name, stage_type, probability, decision) in enumerate(_GSF_STAGES, start=1):
            bind.execute(sa.text(
                "INSERT INTO pipeline_stages (company_id, pipeline_id, name, position, stage_type, "
                "default_probability, is_active, decision) "
                "VALUES (:c, :p, :name, :position, :stage_type, :probability, :yes, :decision)"
            ), {
                "c": company_id, "p": pipeline_id, "name": name, "position": position,
                "stage_type": stage_type, "probability": probability, "yes": True, "decision": decision,
            })


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
        bind.execute(sa.text("SET LOCAL app.bypass_rls = 'on'"))
    for table, column, column_type in _COLUMNS:
        if column not in _columns(bind, table):
            op.add_column(table, sa.Column(column, column_type, nullable=True))
    _swap_stock_stages(bind)


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("SET LOCAL lock_timeout = '10s'"))
    for table, column, _ in reversed(_COLUMNS):
        if column in _columns(bind, table):
            op.drop_column(table, column)
