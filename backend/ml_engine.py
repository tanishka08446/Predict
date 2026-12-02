"""Expiry and sell-through forecasts for perishable inventory.

Temperature note: this model has no temperature history, so ``current_temp`` is
treated as the representative temperature exposure since the batch was received.
It uses a Q10 decay rule: each 10°C above the product's optimal temperature
doubles the rate at which the printed shelf life is consumed.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from math import ceil, floor
from math import isfinite
from typing import Any, Iterable

import pandas as pd
from sklearn.ensemble import RandomForestRegressor


def _as_date(value: date | datetime | str, field_name: str) -> date:
    """Convert a date, datetime, or ISO date string to ``date``."""
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value[:10])
        except ValueError as exc:
            raise ValueError(f"{field_name} must be an ISO date (YYYY-MM-DD)") from exc
    raise TypeError(f"{field_name} must be a date, datetime, or ISO date string")


def predict_effective_expiry(
    printed_expiry: date | datetime | str,
    received_date: date | datetime | str,
    optimal_temp: float,
    current_temp: float,
    *,
    as_of: date | datetime | str | None = None,
) -> date:
    """Estimate expiry after temperature-driven shelf-life decay.

    The elapsed days are consumed at a temperature-adjusted rate using
    ``Q10 = 2``. For example, 10°C above optimal consumes shelf life twice as
    quickly. The decay rate is bounded to avoid unstable outcomes from bad
    sensor values. A cold history may extend predicted life beyond the printed
    date; the result is always at least ``as_of``.
    """
    expiry = _as_date(printed_expiry, "printed_expiry")
    received = _as_date(received_date, "received_date")
    today = _as_date(as_of, "as_of") if as_of is not None else date.today()
    optimal = float(optimal_temp)
    current = float(current_temp)

    if expiry < received:
        raise ValueError("printed_expiry cannot be earlier than received_date")
    if received > today:
        raise ValueError("received_date cannot be later than as_of")
    if not isfinite(optimal) or not isfinite(current):
        raise ValueError("Temperatures must be finite numbers")

    base_shelf_days = (expiry - received).days
    elapsed_days = (today - received).days
    # Q10 model: a 10°C increase doubles the spoilage rate.
    temperature_rate = 2.0 ** ((current - optimal) / 10.0)
    temperature_rate = min(8.0, max(0.25, temperature_rate))
    remaining_shelf_units = max(0.0, base_shelf_days - elapsed_days * temperature_rate)
    # Continue applying the same representative temperature to the remaining
    # shelf life, converting baseline shelf units back into calendar days.
    effective_days = max(0, ceil(remaining_shelf_units / temperature_rate))
    return today + timedelta(days=effective_days)


def _sales_frame(sales_history: Any, product_id: int) -> pd.DataFrame:
    """Normalize sales input to one non-negative total per calendar day."""
    if sales_history is None:
        return pd.DataFrame(columns=["date", "units_sold"])
    if isinstance(sales_history, pd.DataFrame):
        frame = sales_history.copy()
    elif isinstance(sales_history, dict):
        frame = pd.DataFrame(sales_history)
    elif isinstance(sales_history, Iterable) and not isinstance(sales_history, (str, bytes)):
        records = list(sales_history)
        if records and not isinstance(records[0], dict):
            records = [
                {
                    "date": getattr(record, "date", None),
                    "units_sold": getattr(record, "units_sold", None),
                    "product_id": getattr(record, "product_id", None),
                }
                for record in records
            ]
        frame = pd.DataFrame(records)
    else:
        raise TypeError("sales_history must be a pandas DataFrame or iterable of records")

    if frame.empty:
        return pd.DataFrame(columns=["date", "units_sold"])
    missing = {"date", "units_sold"} - set(frame.columns)
    if missing:
        raise ValueError("sales_history requires date and units_sold columns")
    if "product_id" in frame.columns:
        frame = frame[frame["product_id"].astype(str) == str(product_id)]

    frame = frame[["date", "units_sold"]].copy()
    frame["date"] = pd.to_datetime(frame["date"], errors="coerce").dt.normalize()
    frame["units_sold"] = pd.to_numeric(frame["units_sold"], errors="coerce")
    frame = frame.dropna(subset=["date", "units_sold"])
    if frame.empty:
        return pd.DataFrame(columns=["date", "units_sold"])

    frame["units_sold"] = frame["units_sold"].clip(lower=0)
    daily = frame.groupby("date", as_index=False)["units_sold"].sum()
    calendar = pd.date_range(daily["date"].min(), daily["date"].max(), freq="D")
    return (
        daily.set_index("date")
        .reindex(calendar, fill_value=0)
        .rename_axis("date")
        .reset_index()
    )


def _feature_frame(dates: pd.Series, history: pd.DataFrame) -> pd.DataFrame:
    """Create calendar, trend, and recent-velocity features for the regressor."""
    all_dates = pd.to_datetime(dates).dt.normalize()
    hist_dates = pd.to_datetime(history["date"])
    first_day = hist_dates.min()
    history_units = history["units_sold"].astype(float).tolist()
    recent_mean = float(pd.Series(history_units).tail(7).mean()) if history_units else 0.0
    return pd.DataFrame(
        {
            "day_index": (all_dates - first_day).dt.days.astype(float),
            "weekday": all_dates.dt.dayofweek.astype(float),
            "month": all_dates.dt.month.astype(float),
            "recent_velocity": recent_mean,
        }
    )


def _forecast_daily_sales(history: pd.DataFrame, future_dates: list[date]) -> list[float]:
    if not future_dates:
        return []
    if history.empty:
        return [0.0] * len(future_dates)

    # Short histories cannot support a useful tree fit, so use recent observed
    # sales velocity until enough daily records are available.
    if len(history) < 7 or history["units_sold"].nunique() < 2:
        velocity = float(history["units_sold"].tail(7).mean())
        return [max(0.0, velocity)] * len(future_dates)

    train_x = _feature_frame(history["date"], history)
    future_x = _feature_frame(pd.Series(pd.to_datetime(future_dates)), history)
    model = RandomForestRegressor(
        n_estimators=120,
        max_depth=6,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(train_x, history["units_sold"].astype(float))
    predictions = model.predict(future_x)
    return [max(0.0, float(value)) for value in predictions]


def calculate_waste_risk(
    product_id: int,
    batch_qty: int,
    effective_expiry: date | datetime | str,
    sales_history: pd.DataFrame | Iterable[dict[str, Any]] | dict[str, Any],
    *,
    as_of: date | datetime | str | None = None,
) -> dict[str, Any]:
    """Forecast batch sell-through and return risk, waste, and discount advice.

    ``sales_history`` must contain ``date`` and ``units_sold`` columns/keys;
    if it also has ``product_id``, records for other products are excluded.
    Predicted sales are demand estimates. Estimated waste is an integer count
    of batch units remaining after flooring that demand to whole units.
    """
    quantity = int(batch_qty)
    if quantity < 0:
        raise ValueError("batch_qty cannot be negative")
    expiry = _as_date(effective_expiry, "effective_expiry")
    today = _as_date(as_of, "as_of") if as_of is not None else date.today()
    days_remaining = max(0, (expiry - today).days)

    history = _sales_frame(sales_history, product_id)
    forecast_dates = [today + timedelta(days=offset) for offset in range(days_remaining)]
    daily_predictions = _forecast_daily_sales(history, forecast_dates)
    predicted_sales = sum(daily_predictions)
    expected_units_sold = min(quantity, floor(predicted_sales))
    estimated_waste = max(0, quantity - expected_units_sold)
    at_risk = quantity > predicted_sales

    if not at_risk:
        discount = 0
        status = "HEALTHY"
    else:
        waste_share = estimated_waste / quantity if quantity else 0.0
        discount = 20 if waste_share <= 0.15 else 35 if waste_share <= 0.35 else 50
        status = "AT_RISK"

    return {
        "product_id": product_id,
        "status": status,
        "days_remaining": days_remaining,
        "predicted_sales": round(predicted_sales, 2),
        "estimated_waste_units": estimated_waste,
        "recommended_discount_percent": discount,
        "daily_forecast": [
            {"date": day.isoformat(), "predicted_units": round(units, 2)}
            for day, units in zip(forecast_dates, daily_predictions)
        ],
    }
