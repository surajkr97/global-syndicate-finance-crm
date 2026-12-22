from datetime import date
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel, Field


class DealCreate(BaseModel):
    title: str
    amount: Decimal = Decimal("0")
    currency: str = "INR"
    pipeline_id: Optional[int] = None
    stage_id: Optional[int] = None
    probability: Optional[int] = None
    expected_close: Optional[date] = None
    lead_id: Optional[int] = None
    client_id: Optional[int] = None
    assigned_to_id: Optional[int] = None
    team_id: Optional[int] = None
    source: Optional[str] = None


class DealUpdate(BaseModel):
    title: Optional[str] = None
    amount: Optional[Decimal] = None
    currency: Optional[str] = None
    probability: Optional[int] = None
    expected_close: Optional[date] = None
    lead_id: Optional[int] = None
    client_id: Optional[int] = None
    assigned_to_id: Optional[int] = None
    team_id: Optional[int] = None
    source: Optional[str] = None
    custom_fields: Optional[dict] = None


class DealStageUpdate(BaseModel):
    stage_id: int
    lost_reason: Optional[str] = Field(None, max_length=255)
    note: Optional[str] = Field(None, max_length=2000)


class DealDecision(BaseModel):
    result: Literal["approved", "rejected"]


class StageCreate(BaseModel):
    pipeline_id: int
    name: str
    position: int
    stage_type: str = "open"
    default_probability: int = 0
    required_fields: Optional[list[str]] = None
    decision: Optional[str] = None


class StageUpdate(BaseModel):
    name: Optional[str] = None
    position: Optional[int] = None
    stage_type: Optional[str] = None
    default_probability: Optional[int] = None
    required_fields: Optional[list[str]] = None
    decision: Optional[str] = None
    is_active: Optional[bool] = None


class StageOrder(BaseModel):
    stage_ids: list[int] = Field(min_length=1, max_length=100)


class PipelineCreate(BaseModel):
    name: str
    is_default: bool = False


class PipelineUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None
    is_default: Optional[bool] = None
    blueprint_enabled: Optional[bool] = None
