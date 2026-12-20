from datetime import date, timedelta
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase
from .models import Batch, Product, StaffUser, Store

class PortalTests(APITestCase):
    def setUp(self):
        self.store = Store.objects.get(slug="default")
        self.staff = StaffUser.objects.create(store=self.store, email="staff@example.com", full_name="Staff", role="staff")
        self.staff.stores.add(self.store)
        self.customer = StaffUser.objects.create(store=self.store, email="customer@example.com", full_name="Customer", role="customer")
        self.product = Product.objects.create(store=self.store, sku="FRU-1", name="Apple", category="Fruits", base_price=100, optimal_temp=4,
            image_url="https://example.com/apple.jpg")
        today = date.today()
        self.early = Batch.objects.create(product=self.product, quantity=2, received_date=today,
            printed_expiry=today+timedelta(days=3), predicted_expiry=today+timedelta(days=3), current_temp=4, status="healthy", markdown_percent=20)
        self.late = Batch.objects.create(product=self.product, quantity=5, received_date=today,
            printed_expiry=today+timedelta(days=8), predicted_expiry=today+timedelta(days=8), current_temp=4, status="healthy")

    def test_customer_access_and_fefo_sale(self):
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(self.client.get("/api/dashboard").status_code, 403)
        self.assertEqual(self.client.post("/api/batches", {}).status_code, 403)
        self.assertEqual(self.client.get("/api/catalog").data["products"][0]["image_url"], self.product.image_url)
        self.assertEqual(self.client.post("/api/sales", {"product_id": self.product.id, "units_sold": 3}).status_code, 403)
        self.client.force_authenticate(user=self.staff)
        self.assertEqual(self.client.post("/api/sales", {"product_id": self.product.id, "units_sold": 8}).status_code, 409)
        self.early.refresh_from_db()
        self.assertEqual(self.early.quantity, 2)
        response = self.client.post("/api/sales", {"product_id": self.product.id, "units_sold": 3})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["total"], 260)
        self.early.refresh_from_db(); self.late.refresh_from_db()
        self.assertEqual((self.early.quantity, self.late.quantity), (0, 4))

    @patch.dict("os.environ", {"AUTH_INVITE_CODE": "private-code"})
    def test_registration_roles(self):
        data = {"full_name": "New User", "email": "new@example.com", "password": "long-password-123", "role": "staff"}
        self.assertEqual(self.client.post("/api/auth/register", data).status_code, 403)
        data["role"] = "customer"
        response = self.client.post("/api/auth/register", data)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["user"]["role"], "customer")

    @patch.dict("os.environ", {"AUTH_INVITE_CODE": "private-code"})
    def test_same_email_can_use_both_portals(self):
        data = {"full_name": "New User", "email": "both@example.com", "password": "long-password-123", "role": "customer"}
        self.assertEqual(self.client.post("/api/auth/register", data).status_code, 201)
        login = {"email": data["email"], "password": data["password"], "role": "staff"}
        response = self.client.post("/api/auth/login", login)
        self.assertEqual(response.data["suggested_role"], "customer")
        data.update(role="staff", invite_code="private-code", store_name="New Store")
        self.assertEqual(self.client.post("/api/auth/register", data).status_code, 201)
        self.assertEqual(self.client.post("/api/auth/login", login).data["user"]["role"], "staff")
        self.assertEqual(self.client.post("/api/auth/register", data).status_code, 409)

    def test_staff_import_image(self):
        self.client.force_authenticate(user=self.staff)
        content = b"Product,SKU,Category,Quantity,Unit price,Printed expiry,Product Image URL\nPear,FRU-2,Fruits,4,50,2099-01-01,https://example.com/pear.jpg\n"
        upload = SimpleUploadedFile("catalog.csv", content, content_type="text/csv")
        response = self.client.post("/api/import-inventory-csv", {"file": upload}, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Product.objects.get(sku="FRU-2").image_url, "https://example.com/pear.jpg")

    def test_store_isolation_and_photo(self):
        other = Store.objects.create(name="Other", slug="other")
        product = Product.objects.create(store=other, sku="FRU-1", name="Pear", category="Fruit", base_price=10, optimal_temp=4)
        self.client.force_authenticate(user=self.staff)
        self.assertEqual(self.client.get("/api/dashboard").data["kpis"]["product_count"], 1)
        self.assertEqual(self.client.post(f"/api/products/{product.id}/photo", {"image_url":"https://example.com/p.jpg"}).status_code, 404)
        self.assertEqual(self.client.post("/api/store/select", {"slug": "other"}).status_code, 403)
        response=self.client.post(f"/api/products/{self.product.id}/photo", {"image_url":"https://example.com/new.jpg"})
        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.image_url, "https://example.com/new.jpg")

    def test_customer_can_switch_store_and_staff_can_create_product(self):
        other = Store.objects.create(name="Other", slug="other")
        self.client.force_authenticate(user=self.customer)
        response=self.client.post("/api/store/select", {"slug":"other"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/catalog").data["products"], [])
        self.client.force_authenticate(user=self.staff)
        response=self.client.post("/api/products", {"sku":"FRU-3","name":"Strawberries","category":"Fruit","base_price":12,"optimal_temp":4})
        self.assertEqual(response.status_code, 201, response.data)
        self.assertIn("images.unsplash.com", Product.objects.get(store=self.store,sku="FRU-3").image_url)

    def test_photo_upload(self):
        from io import BytesIO
        from PIL import Image
        buf=BytesIO()
        Image.new("RGB", (12,12), "green").save(buf, format="PNG")
        upload=SimpleUploadedFile("photo.png", buf.getvalue(), content_type="image/png")
        self.client.force_authenticate(user=self.staff)
        response=self.client.post(f"/api/products/{self.product.id}/photo", {"image":upload}, format="multipart")
        self.assertEqual(response.status_code, 200, response.data)
        self.product.refresh_from_db()
        self.assertTrue(self.product.photo_data.startswith("data:image/jpeg;base64,"))
        self.assertTrue(response.data["image_url"].startswith("data:image/jpeg;base64,"))

    def test_delete_batch_is_staff_and_store_scoped(self):
        from .models import ActivityLog
        self.client.force_authenticate(user=self.customer)
        self.assertEqual(self.client.delete(f"/api/batches/{self.early.id}").status_code, 403)
        self.client.force_authenticate(user=self.staff)
        other=Store.objects.create(name="Other", slug="other")
        other_product=Product.objects.create(store=other, sku="OTHER", name="Other", category="Other", base_price=1, optimal_temp=4)
        other_batch=Batch.objects.create(product=other_product, quantity=1, received_date=date.today(),
            printed_expiry=date.today(), predicted_expiry=date.today(), current_temp=4, status="healthy")
        self.assertEqual(self.client.delete(f"/api/batches/{other_batch.id}").status_code, 404)
        batch_id=self.early.id
        response=self.client.delete(f"/api/batches/{batch_id}")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(Batch.objects.filter(pk=batch_id).exists())
        self.assertTrue(Batch.objects.filter(pk=self.late.id).exists())
        self.assertTrue(Product.objects.filter(pk=self.product.id).exists())
        self.assertTrue(ActivityLog.objects.filter(store=self.store, batch_id=batch_id, action_type="BATCH_DELETED").exists())
