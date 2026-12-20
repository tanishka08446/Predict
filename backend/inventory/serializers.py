from rest_framework import serializers
from .models import Batch, Product, SalesLog

class ProductSerializer(serializers.ModelSerializer):
    class Meta: model = Product; fields = ("id", "sku", "name", "category", "base_price", "optimal_temp", "baseline_daily_demand", "image_url")

class BatchSerializer(serializers.ModelSerializer):
    class Meta: model = Batch; fields = ("id", "product_id", "quantity", "received_date", "printed_expiry", "predicted_expiry", "current_temp", "markdown_percent", "disposed", "status")

class SalesLogSerializer(serializers.ModelSerializer):
    class Meta: model = SalesLog; fields = ("id", "product_id", "units_sold", "date")
