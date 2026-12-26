from rest_framework import serializers
from .models import Batch, Product, SalesLog, Store

class StoreSerializer(serializers.ModelSerializer):
    class Meta:
        model = Store
        fields = ("id", "name", "slug", "store_type", "currency", "logo_url", "address", "opening_hours", "pickup_instructions", "contact_phone")
        read_only_fields = ("id", "slug")

class ProductSerializer(serializers.ModelSerializer):
    class Meta: model = Product; fields = ("id", "sku", "name", "category", "base_price", "optimal_temp", "baseline_daily_demand", "image_url", "dispensing_class", "pack_size", "key_details")
    def to_representation(self, instance):
        from .image_catalog import resolve_image
        data = super().to_representation(instance)
        data["image_url"] = instance.photo_data or instance.image_url or resolve_image(instance.name, instance.category)
        return data

class BatchSerializer(serializers.ModelSerializer):
    class Meta: model = Batch; fields = ("id", "product_id", "quantity", "received_date", "printed_expiry", "predicted_expiry", "current_temp", "markdown_percent", "disposed", "status")

class SalesLogSerializer(serializers.ModelSerializer):
    class Meta: model = SalesLog; fields = ("id", "product_id", "units_sold", "date")
