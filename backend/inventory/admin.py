from django.contrib import admin
from .models import ActivityLog, Batch, ExpiryAlertDelivery, PickupOrder, Product, SalesLog, StaffUser, Store

admin.site.site_header = "Freshstock AI · Django Admin"
admin.site.site_title = "Freshstock Administration"
admin.site.index_title = "Store operations and database"

@admin.register(Store)
class StoreAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "store_type", "currency")
    search_fields = ("name", "slug")
    list_filter = ("store_type", "currency")
    exclude = ("invite_hash",)

@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("sku", "name", "category", "dispensing_class", "base_price", "optimal_temp", "baseline_daily_demand")
    search_fields = ("sku", "name", "category")
    list_filter = ("category", "dispensing_class")
    ordering = ("name",)

@admin.register(Batch)
class BatchAdmin(admin.ModelAdmin):
    list_display = ("id", "product", "quantity", "status", "printed_expiry", "predicted_expiry", "current_temp", "markdown_percent", "disposed")
    search_fields = ("product__sku", "product__name")
    list_filter = ("status", "disposed", "printed_expiry", "predicted_expiry")
    date_hierarchy = "predicted_expiry"
    list_select_related = ("product",)

@admin.register(SalesLog)
class SalesLogAdmin(admin.ModelAdmin):
    list_display = ("date", "product", "units_sold")
    search_fields = ("product__sku", "product__name")
    list_filter = ("date",)
    date_hierarchy = "date"

@admin.register(ActivityLog)
class ActivityLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "staff_name", "action_type", "product_name", "sku", "quantity_delta", "financial_impact")
    search_fields = ("staff_name", "product_name", "sku", "details")
    list_filter = ("action_type", "created_at")
    date_hierarchy = "created_at"
    readonly_fields = tuple(field.name for field in ActivityLog._meta.fields)
    def has_add_permission(self, request): return False

@admin.register(StaffUser)
class StaffUserAdmin(admin.ModelAdmin):
    list_display = ("email", "full_name", "role", "is_active", "created_at")
    search_fields = ("email", "full_name")
    list_filter = ("role", "is_active")
    readonly_fields = ("password_hash", "created_at")
    def has_add_permission(self, request): return False

@admin.register(PickupOrder)
class PickupOrderAdmin(admin.ModelAdmin):
    list_display = ("code", "store", "customer", "status", "total", "savings", "created_at", "expires_at")
    search_fields = ("code", "customer__email", "customer__full_name", "store__name")
    list_filter = ("status", "store", "created_at")
    readonly_fields = tuple(field.name for field in PickupOrder._meta.fields)
    def has_add_permission(self, request): return False

@admin.register(ExpiryAlertDelivery)
class ExpiryAlertDeliveryAdmin(admin.ModelAdmin):
    list_display = ("store", "batch", "expiry_date", "sent_at")
    list_filter = ("store", "expiry_date")
    search_fields = ("store__name", "batch__product__name", "batch__product__sku")
    readonly_fields = tuple(field.name for field in ExpiryAlertDelivery._meta.fields)
    def has_add_permission(self, request): return False
