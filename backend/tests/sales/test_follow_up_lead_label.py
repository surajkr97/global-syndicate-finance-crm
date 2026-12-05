from app.models import Lead
from app.routers.sales.follow_ups import _lead_label


def test_lead_label_skips_missing_company():
    assert _lead_label(Lead(name="Ramesh Kumar", company=None)) == "Ramesh Kumar"
    assert _lead_label(Lead(name="Ramesh Kumar", company="")) == "Ramesh Kumar"


def test_lead_label_includes_company():
    assert _lead_label(Lead(name="Ramesh Kumar", company="Kumar Traders")) == "Ramesh Kumar - Kumar Traders"
