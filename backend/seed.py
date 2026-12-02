"""Optional demo data loader. Run explicitly with ``python seed.py --demo``."""

from datetime import date, timedelta
import random
import argparse

from sqlalchemy import delete, func, select

from database import Base, SessionLocal, engine
from models import Batch, Product, SalesLog, TemperatureSimulation

TODAY = date.today()
PRODUCTS = [
    ("DAI-001", "Whole milk 1 L", "Dairy", 2.49, 4.0, 22, 8),
    ("DAI-002", "Greek yogurt 500 g", "Dairy", 4.79, 4.0, 18, 6),
    ("PRD-001", "Baby spinach 150 g", "Produce", 3.29, 3.0, 14, 9),
    ("PRD-002", "Strawberries 250 g", "Produce", 4.99, 3.0, 12, 7),
    ("MEA-001", "Chicken breast 500 g", "Meat", 8.99, 2.0, 10, 5),
    ("MEA-002", "Fresh salmon 2 fillets", "Seafood", 12.99, 2.0, 8, 4),
    ("BAK-001", "Sourdough loaf", "Bakery", 5.49, 20.0, 16, 6),
    ("PHR-001", "Insulin glargine pen", "Pharmacy", 34.99, 5.0, 9, 3),
    ("PHR-002", "Amoxicillin oral suspension", "Pharmacy", 11.49, 20.0, 11, 4),
    ("PHR-003", "Probiotic capsules 30 ct", "Pharmacy", 18.99, 20.0, 20, 5),
]


def seed() -> None:
    random.seed(42)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        # Clear in dependency order so rerunning this script stays deterministic.
        db.execute(delete(SalesLog))
        db.execute(delete(TemperatureSimulation))
        db.execute(delete(Batch))
        db.execute(delete(Product))

        products = []
        for sku, name, category, price, optimal_temp, daily_sales, shelf_days in PRODUCTS:
            product = Product(
                sku=sku,
                name=name,
                category=category,
                base_price=price,
                optimal_temp=optimal_temp,
            )
            db.add(product)
            products.append((product, daily_sales, shelf_days))
        db.flush()

        for product, daily_sales, shelf_days in products:
            # First lot is healthy; second has an AI-style prediction 2–4 days away.
            for lot_index in range(2):
                received = TODAY - timedelta(days=random.randint(2, 12) + lot_index * 3)
                printed_expiry = TODAY + timedelta(days=shelf_days + random.randint(2, 8))
                predicted_expiry = (
                    TODAY + timedelta(days=random.randint(2, 4))
                    if lot_index == 1
                    else printed_expiry
                )
                current_temp = product.optimal_temp + (
                    random.choice([0.0, 0.2, 0.4]) if lot_index == 0 else random.choice([1.1, 1.5, 2.0])
                )
                status = "at_risk" if lot_index == 1 else "healthy"
                db.add(
                    Batch(
                        product=product,
                        quantity=random.randint(12, 60),
                        received_date=received,
                        printed_expiry=printed_expiry,
                        predicted_expiry=predicted_expiry,
                        current_temp=round(current_temp, 1),
                        baseline_temp=round(current_temp, 1),
                        status=status,
                    )
                )

            # Thirty days of daily sales, with a gentle weekly pattern and noise.
            for days_ago in range(29, -1, -1):
                day = TODAY - timedelta(days=days_ago)
                weekday_factor = 1.2 if day.weekday() >= 5 else 1.0
                units = max(0, round(random.gauss(daily_sales * weekday_factor, max(1, daily_sales * 0.16))))
                db.add(SalesLog(product=product, units_sold=units, date=day))

        db.commit()
    print("Seeded 10 products, 20 batches, and 300 daily sales records.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", required=True, help="Load demo products, batches, and sales (replaces current inventory)")
    parser.parse_args()
    seed()
