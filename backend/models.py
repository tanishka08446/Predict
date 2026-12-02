from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


class Product(Base):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    sku: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    category: Mapped[str] = mapped_column(String(80), index=True)
    base_price: Mapped[float] = mapped_column(Float)
    optimal_temp: Mapped[float] = mapped_column(Float)

    batches: Mapped[list["Batch"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    sales_logs: Mapped[list["SalesLog"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )


class Batch(Base):
    __tablename__ = "batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    quantity: Mapped[int] = mapped_column(Integer)
    received_date: Mapped[date] = mapped_column(Date)
    printed_expiry: Mapped[date] = mapped_column(Date)
    predicted_expiry: Mapped[date] = mapped_column(Date, index=True)
    current_temp: Mapped[float] = mapped_column(Float)
    baseline_temp: Mapped[float | None] = mapped_column(Float, nullable=True)
    markdown_percent: Mapped[int | None] = mapped_column(Integer, nullable=True)
    disposed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    status: Mapped[str] = mapped_column(String(24), index=True)

    product: Mapped[Product] = relationship(back_populates="batches")


class SalesLog(Base):
    __tablename__ = "sales_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    units_sold: Mapped[int] = mapped_column(Integer)
    date: Mapped[date] = mapped_column(Date, index=True)

    product: Mapped[Product] = relationship(back_populates="sales_logs")


class TemperatureSimulation(Base):
    """Persist the active simulator setting so the UI can restore its controls."""

    __tablename__ = "temperature_simulation"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    zone: Mapped[str] = mapped_column(String(32), default="ALL")
    temp_offset: Mapped[float] = mapped_column(Float, default=0.0)
    target_temp: Mapped[float | None] = mapped_column(Float, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class User(Base):
    """Signed-in teammate for this single-store Freshstock workspace."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(256))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class InventoryHistory(Base):
    """Append-only record of stock operations, with names saved for audit clarity."""

    __tablename__ = "inventory_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    staff_name: Mapped[str] = mapped_column(String(120))
    action_type: Mapped[str] = mapped_column(String(40), index=True)
    product_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    product_name: Mapped[str] = mapped_column(String(120))
    sku: Mapped[str] = mapped_column(String(32))
    batch_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    quantity_delta: Mapped[int] = mapped_column(Integer, default=0)
    units_affected: Mapped[int] = mapped_column(Integer, default=0)
    financial_impact: Mapped[float] = mapped_column(Float, default=0.0)
    details: Mapped[str] = mapped_column(Text, default="")
