from datetime import date, timedelta
from uuid import uuid4
from django.utils import timezone
from rest_framework.test import APITestCase
from .models import Batch, PickupOrder, Product, StaffUser, Store


class PickupTests(APITestCase):
    def setUp(self):
        self.store = Store.objects.get(slug="default")
        self.customer = StaffUser.objects.create(store=self.store, email="shop@example.com", full_name="Shopper", role="customer")
        self.staff = StaffUser.objects.create(store=self.store, email="staff@example.com", full_name="Staff", role="staff")
        self.product = Product.objects.create(store=self.store, sku="F1", name="Apple", category="Fruit", base_price=100, optimal_temp=4)
        today = date.today()
        self.early = Batch.objects.create(product=self.product, quantity=2, received_date=today,
            printed_expiry=today+timedelta(days=2), predicted_expiry=today+timedelta(days=2), current_temp=4, status="healthy", markdown_percent=50)
        self.late = Batch.objects.create(product=self.product, quantity=4, received_date=today,
            printed_expiry=today+timedelta(days=5), predicted_expiry=today+timedelta(days=5), current_temp=4, status="healthy")
        self.client.force_authenticate(user=self.customer)

    def order(self, qty=3, key=None, **extra):
        return self.client.post("/api/pickup-orders", {"request_key": str(key or uuid4()),
            "items": [{"product_id": self.product.id, "quantity": qty}], **extra}, format="json")

    def test_hold_fefo_price_idempotency_and_collection(self):
        key = uuid4()
        response = self.order(key=key)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data["total"], response.data["savings"]), (200, 100))
        self.assertEqual(self.order(key=key).data["code"], response.data["code"])
        self.early.refresh_from_db(); self.late.refresh_from_db()
        self.assertEqual((self.early.quantity, self.late.quantity), (0, 3))
        self.assertEqual(len(self.client.get("/api/pickup-orders").data["orders"]), 1)
        self.assertEqual(self.client.post(f"/api/pickup-orders/{response.data['code']}/collect").status_code, 403)
        self.client.force_authenticate(user=self.staff)
        self.assertEqual(self.client.post(f"/api/pickup-orders/{response.data['code']}/collect").status_code, 200)
        self.assertEqual(self.client.post(f"/api/pickup-orders/{response.data['code']}/collect").status_code, 409)

    def test_expiration_releases_stock_once(self):
        response = self.order()
        PickupOrder.objects.update(expires_at=timezone.now()-timedelta(seconds=1))
        orders = self.client.get("/api/pickup-orders").data["orders"]
        self.assertEqual(orders[0]["status"], "EXPIRED")
        self.client.get("/api/catalog")
        self.early.refresh_from_db(); self.late.refresh_from_db()
        self.assertEqual((self.early.quantity, self.late.quantity), (2, 4))

    def test_insufficient_stock_and_pharmacy_review(self):
        self.assertEqual(self.order(7).status_code, 409)
        self.product.sku = "MED-1"; self.product.name = "Medicine"; self.product.category = "Pharmacy"
        self.product.dispensing_class = "Rx"; self.product.save()
        self.assertEqual(self.order().status_code, 422)
        response = self.order(pharmacy_ack=True)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["savings"], 0)
