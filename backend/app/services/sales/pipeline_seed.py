from sqlalchemy.orm import Session

from app.models.core.enums import DealStageType
from app.models.sales.pipeline import Pipeline, PipelineStage

DECISION_APPROVE_REJECT = "approve_reject"

# A loan file's path at GSF. Won and Lost show as one "Closed" column on the board.
_DEFAULT_STAGES = [
    ("Documents Received", DealStageType.OPEN, 10, None),
    ("File Submitted", DealStageType.OPEN, 20, None),
    ("Due Diligence", DealStageType.OPEN, 30, DECISION_APPROVE_REJECT),
    ("Meeting", DealStageType.OPEN, 40, None),
    ("MOU Signing", DealStageType.OPEN, 50, None),
    ("E-Verification", DealStageType.OPEN, 60, None),
    ("Loan Authorisation Letter (LAL)", DealStageType.OPEN, 70, None),
    ("Legal Visit", DealStageType.OPEN, 80, None),
    ("Sanction Letter", DealStageType.OPEN, 90, None),
    ("Legal Formalities", DealStageType.OPEN, 95, None),
    ("Won", DealStageType.WON, 100, None),
    ("Lost", DealStageType.LOST, 0, None),
]


def attach_default_stages(db: Session, company_id: int, pipeline_id: int) -> None:
    for position, (name, stage_type, prob, decision) in enumerate(_DEFAULT_STAGES, start=1):
        db.add(PipelineStage(
            company_id=company_id, pipeline_id=pipeline_id, name=name,
            position=position, stage_type=stage_type, default_probability=prob,
            decision=decision,
        ))


def ensure_default_pipeline(db: Session, company_id: int) -> Pipeline:
    """Idempotently create a company's default pipeline + stages. Returns the default pipeline."""
    existing = (
        db.query(Pipeline)
        .filter(Pipeline.company_id == company_id, Pipeline.is_default == True)  # noqa: E712
        .first()
    )
    if existing:
        return existing

    pipeline = Pipeline(company_id=company_id, name="Sales Pipeline", is_default=True, is_active=True)
    db.add(pipeline)
    db.flush()
    attach_default_stages(db, company_id, pipeline.id)
    db.commit()
    db.refresh(pipeline)
    return pipeline
