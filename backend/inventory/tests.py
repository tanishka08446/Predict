from datetime import date, timedelta
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase
from .models import Batch, Product, StaffUser

class PortalTests(APITestCase):
    def setUp(self):
        self.staff = StaffUser.objects.create(email="staff@example.com", full_name="Staff", role="staff")
        self.customer = StaffUser.objects.create(email="customer@example.com", full_name="Customer", role="customer")
        self.product = Product.objects.create(sku="FRU-1", name="Apple", category="Fruits", base_price=100, optimal_temp=4,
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
        data.update(role="staff", invite_code="private-code")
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
