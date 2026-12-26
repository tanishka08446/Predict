"""Explainable demand and thermal spoilage models used by the inventory API."""
from datetime import date, datetime, timedelta
from math import ceil, exp

MODEL_NAMES = ["Demand Forecaster: GradientBoosting", "Thermal Spoilage Model", "Vision Label Extractor"]

def _date(value):
    if isinstance(value, datetime): return value.date()
    if isinstance(value, date): return value
    return date.fromisoformat(str(value)[:10])

def predict_effective_expiry(printed_expiry, received_date, optimal_temp, current_temp, *, as_of=None):
    """Conservative Q10 thermal estimate; never extends beyond a package date."""
    received = _date(received_date); printed = _date(printed_expiry)
    if printed < received: raise ValueError("printed_expiry cannot be earlier than received_date")
    # The current sensor value is a proxy for the exposure since receipt. Cold
    # storage does not extend the manufacturer's printed date.
    q10 = min(8.0, max(1.0, 2 ** ((float(current_temp) - float(optimal_temp)) / 10)))
    shelf = max(0, (printed - received).days)
    return min(printed, received + timedelta(days=max(0, ceil(shelf / q10))))

def _daily_history(sales_history, product_id):
    rows = []
    if sales_history is None: sales_history = []
    # Avoid importing pandas/scikit-learn during Django startup or on an empty
    # store. Render's free instance has a tight memory limit, and the API health
    # check should stay lightweight even when the optional forecasting model is
    # available.
    if hasattr(sales_history, "to_dict"):
        sales_history = sales_history.to_dict("records")
    if isinstance(sales_history, dict):
        sales_history = [dict(zip(sales_history, values)) for values in zip(*sales_history.values())]
    for row in sales_history:
        if isinstance(row, dict):
            row_product_id = row.get("product_id", product_id)
            raw_date, raw_units, raw_price = row.get("date"), row.get("units_sold", 0), row.get("price")
        else:
            row_product_id = getattr(row, "product_id", product_id)
            raw_date, raw_units, raw_price = getattr(row, "date", None), getattr(row, "units_sold", 0), getattr(row, "price", None)
        if row_product_id != product_id or raw_date is None:
            continue
        try:
            day = _date(raw_date)
            units = max(0.0, float(raw_units or 0))
            price = float(raw_price) if raw_price is not None else None
        except (TypeError, ValueError):
            continue
        rows.append((day, units, price))
    if not rows:
        return []
    totals = {}
    for day, units, price in rows:
        totals.setdefault(day, {"units_sold": 0.0, "prices": []})
        totals[day]["units_sold"] += units
        if price is not None:
            totals[day]["prices"].append(price)
    result = []
    day = min(totals)
    last_day = max(totals)
    while day <= last_day:
        item = totals.get(day, {"units_sold": 0.0, "prices": []})
        prices = item["prices"]
        result.append({"date": day, "units_sold": item["units_sold"], "price": sum(prices) / len(prices) if prices else None})
        day += timedelta(days=1)
    return result

def _forecast(history, future_dates, markdown_percent=0, baseline_daily_demand=0):
    if not future_dates: return [], 0.45
    if not history:
        prior = max(0.0, float(baseline_daily_demand or 0))
        return [prior] * len(future_dates), 0.35 if prior else 0.25
    # Load the heavier ML stack only when there is real sales history to model.
    import pandas as pd
    from sklearn.ensemble import GradientBoostingRegressor
    from sklearn.metrics import mean_absolute_error

    hist = pd.DataFrame(history)
    hist["date"] = pd.to_datetime(hist.date)
    hist["weekday"] = hist.date.dt.dayofweek; hist["trend"] = range(len(hist))
    hist["ma7"] = hist.units_sold.rolling(7, min_periods=1).mean(); hist["discount"] = 0.0
    # Historical SalesLog has no price column today. This price-elasticity proxy
    # applies a conservative lift for the markdown being recommended.
    hist["price_index"] = 1.0; elasticity = -1.15
    x = hist[["weekday", "trend", "ma7", "discount", "price_index"]]
    future = pd.DataFrame({"weekday":[d.weekday() for d in future_dates], "trend":[len(hist)+i for i in range(len(future_dates))],
        "ma7":[float(hist.units_sold.tail(7).mean())]*len(future_dates), "discount":[markdown_percent]*len(future_dates),
        "price_index":[max(.5,1-markdown_percent/100)]*len(future_dates)})
    if len(hist) >= 7 and hist.units_sold.nunique() > 1:
        # A compact estimator keeps requests affordable on small free instances.
        model = GradientBoostingRegressor(n_estimators=24, max_depth=1, learning_rate=.06, loss="huber", random_state=17)
        model.fit(x, hist.units_sold.astype(float)); predicted = model.predict(future)
        confidence = max(.45, min(.96, 1 - float(mean_absolute_error(hist.units_sold, model.predict(x))) / (float(hist.units_sold.mean())+1)))
    else:
        predicted = future.ma7.to_numpy(); confidence = .42
    # Explicit elasticity response keeps the discount feature interpretable.
    demand_lift = max(1, (1-markdown_percent/100) ** elasticity)
    return [max(0,float(v)*demand_lift) for v in predicted], confidence

def calculate_waste_risk(product_id, batch_qty, effective_expiry, sales_history, *, as_of=None, optimal_temp=None, current_temp=None, printed_expiry=None, markdown_percent=0, baseline_daily_demand=0, prior_stock=0):
    today = _date(as_of or date.today()); expiry = _date(effective_expiry); days=max(0,(expiry-today).days); qty=max(0,int(batch_qty))
    history=_daily_history(sales_history, product_id)
    has_data=bool(history) or float(baseline_daily_demand or 0)>0
    # The printed/predicted expiry is a sell-by date, so today and the expiry
    # day both have a selling window. Already expired stock has none.
    future=[today+timedelta(days=i) for i in range(days+1 if expiry >= today else 0)]
    forecast, confidence=_forecast(history,future,markdown_percent,baseline_daily_demand)
    # Product-level demand goes to earlier FEFO batches first.
    ahead=max(0, float(prior_stock)); allocated=[]
    for demand in forecast:
        used=min(ahead, demand); ahead-=used; allocated.append(max(0, demand-used))
    forecast=allocated
    sales=sum(forecast); waste=max(0,qty-int(min(qty,sales))); share=waste/qty if qty else 0
    discount=0 if waste==0 else 20 if share<=.15 else 35 if share<=.35 else 50
    status="EXPIRED" if expiry < today and qty else "UNASSESSED" if qty and not has_data else "HEALTHY" if waste==0 else "CRITICAL" if days<=2 or share>=.5 else "AT_RISK"
    if status == "UNASSESSED":
        waste=0; share=0
    thermal_variance=round(float(current_temp)-float(optimal_temp),1) if optimal_temp is not None and current_temp is not None else 0
    thermal_days=max(0,(_date(printed_expiry)-expiry).days) if printed_expiry else 0
    probability=round(min(99,max(1,100*(1-exp(-max(0,share*2 + max(0,thermal_variance)*.035 + (1-confidence)*.3))))),1)
    explanation=("No sales history or demand baseline is available. Record sales to assess sell-through." if status == "UNASSESSED" else
        "This batch has passed its effective expiry. Review it for disposal." if status == "EXPIRED" else
        f"AI pulled expiry forward by {thermal_days} day(s) due to {thermal_variance:+.1f}°C thermal variance; predicted {round(100*(1-share))}% sell-through leaves ~{waste} units at risk.")
    return {"product_id":product_id,"status":status,"days_remaining":days,"predicted_sales":round(sales,2),"estimated_waste_units":waste,
        "recommended_discount_percent":0 if status in ("EXPIRED","UNASSESSED") else discount,
        "has_demand_data":has_data,
        "daily_forecast":[{"date":d.isoformat(),"predicted_units":round(v,2)} for d,v in zip(future,forecast)],
        "spoilage_probability":probability,"model_confidence":round(confidence*100,1),"explanation":explanation}
