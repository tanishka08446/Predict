from datetime import date
from datetime import date as Date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    sku: str
    name: str
    category: str
    base_price: float
    optimal_temp: float


class BatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    received_date: date
    printed_expiry: date
    predicted_expiry: date
    current_temp: float
    status: str


class SalesLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    units_sold: int
    date: date


class BatchCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    received_date: date
    printed_expiry: date
    current_temp: float


class ProductCreate(BaseModel):
    sku: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=80)
    base_price: float = Field(ge=0)
    optimal_temp: float = Field(ge=-40, le=60)


class TemperatureSimulationRequest(BaseModel):
    zone: Literal["ALL", "DAIRY", "PRODUCE", "DAIRY_PRODUCE", "MEAT", "PHARMA"] = "ALL"
    temp_offset: float = Field(default=0.0, ge=-2.0, le=10.0)
    target_temp: float | None = Field(default=None, ge=-10.0, le=50.0)


class ScannedLabel(BaseModel):
    product_name: str | None = None
    batch_number: str | None = None
    quantity: int | None = None
    expiry_date: date | None = None
    extraction_method: str


class AuthRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=10, max_length=128)
    invite_code: str = Field(min_length=4, max_length=128)


class AuthLogin(BaseModel):
    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class SaleCreate(BaseModel):
    product_id: int
    units_sold: int = Field(gt=0)
    date: Date | None = None
