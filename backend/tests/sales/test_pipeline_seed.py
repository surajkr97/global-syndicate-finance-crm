from app.models.core.enums import DealStageType
from app.models.sales.pipeline import Pipeline, PipelineStage
from app.services.sales.pipeline_seed import ensure_default_pipeline
from tests.helpers.factories import create_company


def test_seed_creates_one_pipeline_with_the_loan_file_stages(db):
    company = create_company(db, name="Schema Co 1", company_code="S01")
    pipe = ensure_default_pipeline(db, company_id=company.id)
    assert pipe.is_default is True
    stages = db.query(PipelineStage).filter(PipelineStage.pipeline_id == pipe.id).order_by(PipelineStage.position).all()
    assert [s.name for s in stages] == [
        "Documents Received", "File Submitted", "Due Diligence", "Meeting", "MOU Signing",
        "E-Verification", "Loan Authorisation Letter (LAL)", "Legal Visit", "Sanction Letter",
        "Legal Formalities", "Won", "Lost",
    ]
    assert [s.default_probability for s in stages] == [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100, 0]
    assert [s.name for s in stages if s.decision] == ["Due Diligence"]
    assert stages[10].stage_type == DealStageType.WON
    assert stages[11].stage_type == DealStageType.LOST
    assert all(s.company_id == company.id for s in stages)


def test_seed_is_idempotent(db):
    company = create_company(db, name="Schema Co 1", company_code="S01")
    ensure_default_pipeline(db, company_id=company.id)
    ensure_default_pipeline(db, company_id=company.id)
    assert db.query(Pipeline).filter(Pipeline.company_id == company.id).count() == 1
    assert db.query(PipelineStage).filter(PipelineStage.company_id == company.id).count() == 12


def test_seed_is_per_company(db):
    company = create_company(db, name="Schema Co 1", company_code="S01")
    company_2 = create_company(db, name="Schema Co 2", company_code="S02")
    a = ensure_default_pipeline(db, company_id=company.id)
    b = ensure_default_pipeline(db, company_id=company_2.id)
    assert a.id != b.id
    assert db.query(Pipeline).count() == 2
