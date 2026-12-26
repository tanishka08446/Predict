from django.db import models

class Store(models.Model):
    TYPES = [(x, x.title()) for x in ("grocery", "pharmacy", "bakery", "general")]
    CURRENCIES = [(x, x) for x in ("INR", "USD", "EUR", "GBP", "JPY", "AED")]
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=140, unique=True)
    store_type = models.CharField(max_length=16, choices=TYPES, default="general")
    currency = models.CharField(max_length=3, choices=CURRENCIES, default="INR")
    logo_url = models.URLField(max_length=500, blank=True, default="")
    address = models.CharField(max_length=255, blank=True, default="")
    opening_hours = models.CharField(max_length=255, blank=True, default="")
    pickup_instructions = models.TextField(blank=True, default="")
    contact_phone = models.CharField(max_length=32, blank=True, default="")
    invite_hash = models.CharField(max_length=256, blank=True, default="")
    def __str__(self): return self.name

class Product(models.Model):
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="products")
    sku = models.CharField(max_length=32, db_index=True)
    name = models.CharField(max_length=120, db_index=True)
    category = models.CharField(max_length=80, db_index=True)
    base_price = models.FloatField()
    optimal_temp = models.FloatField()
    # Optional forecast prior supplied by an inventory import. Real SalesLog
    # observations take precedence once they are available.
    baseline_daily_demand = models.FloatField(default=0)
    dispensing_class = models.CharField(max_length=3, choices=[("OTC", "OTC"), ("Rx", "Rx")], blank=True, default="")
    pack_size = models.CharField(max_length=80, blank=True, default="")
    key_details = models.TextField(blank=True, default="")
    image_url = models.URLField(max_length=500, blank=True, default="")
    photo_data = models.TextField(blank=True, default="")
    class Meta:
        db_table = "products"
        constraints = [models.UniqueConstraint(fields=["store", "sku"], name="unique_store_sku")]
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
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="activity_logs")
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
    store = models.ForeignKey(Store, on_delete=models.PROTECT, related_name="users")
    stores = models.ManyToManyField(Store, related_name="members", blank=True)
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

class PickupOrder(models.Model):
    store = models.ForeignKey(Store, on_delete=models.PROTECT, related_name="pickup_orders")
    customer = models.ForeignKey(StaffUser, on_delete=models.PROTECT, related_name="pickup_orders")
    code = models.CharField(max_length=12, unique=True)
    request_key = models.UUIDField(unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(db_index=True)
    status = models.CharField(max_length=16, default="RECEIVED", db_index=True)
    # Snapshot prices and exact batch allocations for release and collection.
    items = models.JSONField(default=list)
    total = models.FloatField(default=0)
    savings = models.FloatField(default=0)

class ExpiryAlertDelivery(models.Model):
    """Idempotency record for an automatic expiry email sent to a store team."""
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="expiry_alert_deliveries")
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="expiry_alert_deliveries")
    expiry_date = models.DateField(db_index=True)
    sent_at = models.DateTimeField(auto_now_add=True)
    recipient_emails = models.JSONField(default=list)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["batch", "expiry_date"], name="unique_expiry_alert_per_batch_date")]
        ordering = ["-sent_at"]
