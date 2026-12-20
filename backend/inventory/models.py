from django.db import models

class Product(models.Model):
    sku = models.CharField(max_length=32, unique=True, db_index=True)
    name = models.CharField(max_length=120, db_index=True)
    category = models.CharField(max_length=80, db_index=True)
    base_price = models.FloatField()
    optimal_temp = models.FloatField()
    # Optional forecast prior supplied by an inventory import. Real SalesLog
    # observations take precedence once they are available.
    baseline_daily_demand = models.FloatField(default=0)
    image_url = models.URLField(max_length=1000, blank=True, default="")
    class Meta: db_table = "products"
    def __str__(self): return f"{self.sku} — {self.name}"

class Batch(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="batches", db_index=True)
    quantity = models.IntegerField()
    received_date = models.DateField()
    printed_expiry = models.DateField()
    predicted_expiry = models.DateField(db_index=True)
    current_temp = models.FloatField()
    baseline_temp = models.FloatField(null=True, blank=True)
    markdown_percent = models.IntegerField(null=True, blank=True)
    disposed = models.BooleanField(default=False)
    status = models.CharField(max_length=24, db_index=True)
    class Meta: db_table = "batches"
    def __str__(self): return f"{self.product.sku} batch #{self.pk}"

class SalesLog(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="sales_logs", db_index=True)
    units_sold = models.IntegerField()
    date = models.DateField(db_index=True)
    class Meta: db_table = "sales_logs"

class ActivityLog(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    user_id = models.IntegerField(null=True, blank=True, db_index=True)
    staff_name = models.CharField(max_length=120)
    action_type = models.CharField(max_length=40, db_index=True)
    product_id = models.IntegerField(null=True, blank=True, db_index=True)
    product_name = models.CharField(max_length=120)
    sku = models.CharField(max_length=32)
    batch_id = models.IntegerField(null=True, blank=True, db_index=True)
    quantity_delta = models.IntegerField(default=0)
    units_affected = models.IntegerField(default=0)
    financial_impact = models.FloatField(default=0)
    details = models.TextField(blank=True, default="")
    class Meta:
        db_table = "inventory_history"
        ordering = ["-created_at", "-id"]

class StaffUser(models.Model):
    role = models.CharField(max_length=12, choices=[("staff", "Staff"), ("customer", "Customer")], default="staff")
    email = models.CharField(max_length=254, db_index=True)
    full_name = models.CharField(max_length=120)
    password_hash = models.CharField(max_length=256)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    @property
    def is_authenticated(self): return True
    class Meta:
        db_table = "users"
        constraints = [models.UniqueConstraint(fields=["email", "role"], name="unique_email_portal")]
