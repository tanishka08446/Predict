from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="Product",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("sku", models.CharField(db_index=True, max_length=32, unique=True)), ("name", models.CharField(db_index=True, max_length=120)),
                ("category", models.CharField(db_index=True, max_length=80)), ("base_price", models.FloatField()), ("optimal_temp", models.FloatField())],
            options={"db_table": "products"},
        ),
        migrations.CreateModel(
            name="Batch",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("quantity", models.IntegerField()), ("received_date", models.DateField()), ("printed_expiry", models.DateField()),
                ("predicted_expiry", models.DateField(db_index=True)), ("current_temp", models.FloatField()),
                ("baseline_temp", models.FloatField(blank=True, null=True)), ("markdown_percent", models.IntegerField(blank=True, null=True)),
                ("disposed", models.BooleanField(default=False)), ("status", models.CharField(db_index=True, max_length=24)),
                ("product", models.ForeignKey(db_index=True, on_delete=django.db.models.deletion.CASCADE, related_name="batches", to="inventory.product"))],
            options={"db_table": "batches"},
        ),
        migrations.CreateModel(
            name="SalesLog",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("units_sold", models.IntegerField()), ("date", models.DateField(db_index=True)),
                ("product", models.ForeignKey(db_index=True, on_delete=django.db.models.deletion.CASCADE, related_name="sales_logs", to="inventory.product"))],
            options={"db_table": "sales_logs"},
        ),
        migrations.CreateModel(
            name="ActivityLog",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)), ("user_id", models.IntegerField(blank=True, db_index=True, null=True)),
                ("staff_name", models.CharField(max_length=120)), ("action_type", models.CharField(db_index=True, max_length=40)),
                ("product_id", models.IntegerField(blank=True, db_index=True, null=True)), ("product_name", models.CharField(max_length=120)),
                ("sku", models.CharField(max_length=32)), ("batch_id", models.IntegerField(blank=True, db_index=True, null=True)),
                ("quantity_delta", models.IntegerField(default=0)), ("units_affected", models.IntegerField(default=0)),
                ("financial_impact", models.FloatField(default=0)), ("details", models.TextField(blank=True, default=""))],
            options={"db_table": "inventory_history", "ordering": ["-created_at", "-id"]},
        ),
        migrations.CreateModel(
            name="TemperatureSimulation",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("zone", models.CharField(default="ALL", max_length=32)), ("temp_offset", models.FloatField(default=0)),
                ("target_temp", models.FloatField(blank=True, null=True)), ("active", models.BooleanField(default=False)),
                ("updated_at", models.DateTimeField(blank=True, null=True))],
            options={"db_table": "temperature_simulation"},
        ),
        migrations.CreateModel(
            name="StaffUser",
            fields=[("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("email", models.CharField(db_index=True, max_length=254, unique=True)), ("full_name", models.CharField(max_length=120)),
                ("password_hash", models.CharField(max_length=256)), ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True))],
            options={"db_table": "users"},
        ),
    ]
