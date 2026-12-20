from datetime import date, timedelta
from django.test import SimpleTestCase
from .ai_engine import calculate_waste_risk


class ForecastTests(SimpleTestCase):
    def test_expired_batch_has_no_selling_window_or_markdown(self):
        today = date(2026, 12, 20)
        risk = calculate_waste_risk(1, 4, today - timedelta(days=1), [], as_of=today, baseline_daily_demand=2)
        self.assertEqual(risk["status"], "EXPIRED")
        self.assertEqual(risk["daily_forecast"], [])
        self.assertEqual(risk["recommended_discount_percent"], 0)

    def test_expiry_day_is_a_selling_day(self):
        today = date(2026, 12, 20)
        risk = calculate_waste_risk(1, 3, today, [], as_of=today, baseline_daily_demand=2)
        self.assertEqual(len(risk["daily_forecast"]), 1)
        self.assertEqual(risk["predicted_sales"], 2)
        self.assertEqual(risk["estimated_waste_units"], 1)

    def test_no_history_is_unassessed(self):
        today = date(2026, 12, 20)
        risk = calculate_waste_risk(1, 20, today + timedelta(days=3), [], as_of=today)
        self.assertEqual(risk["status"], "UNASSESSED")
        self.assertFalse(risk["has_demand_data"])
        self.assertEqual(risk["recommended_discount_percent"], 0)

    def test_demand_goes_to_earlier_batch_first(self):
        today = date(2026, 12, 20)
        risk = calculate_waste_risk(1, 5, today + timedelta(days=2), [], as_of=today,
                                    baseline_daily_demand=3, prior_stock=4)
        self.assertEqual([day["predicted_units"] for day in risk["daily_forecast"]], [0, 2, 3])
        self.assertEqual(risk["estimated_waste_units"], 0)
