import django.db.models.deletion
from django.db import migrations, models

def create_default(apps, schema_editor):
    Store = apps.get_model("inventory", "Store")
    store, _ = Store.objects.get_or_create(slug="default", defaults={"name": "Main Store", "store_type": "general", "currency": "INR"})
    for name in ("Product", "StaffUser", "ActivityLog"):
        apps.get_model("inventory", name).objects.filter(store__isnull=True).update(store_id=store.pk)

class Migration(migrations.Migration):
    dependencies = [("inventory", "0006_unique_email_per_portal")]
    operations = [
        migrations.CreateModel(name="Store", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("name", models.CharField(max_length=120)),
            ("slug", models.SlugField(max_length=140, unique=True)),
            ("store_type", models.CharField(choices=[(x, x.title()) for x in ("grocery", "pharmacy", "bakery", "general")], default="general", max_length=16)),
            ("currency", models.CharField(choices=[(x, x) for x in ("INR", "USD", "EUR", "GBP", "JPY", "AED")], default="INR", max_length=3)),
            ("logo_url", models.URLField(blank=True, default="", max_length=500)),
            ("invite_hash", models.CharField(blank=True, default="", max_length=256)),
        ]),
        *[migrations.AddField(model_name=name, name="store", field=models.ForeignKey(null=True,
            on_delete=django.db.models.deletion.PROTECT if name == "staffuser" else django.db.models.deletion.CASCADE,
            related_name=related, to="inventory.store")) for name, related in
            (("product", "products"), ("staffuser", "users"), ("activitylog", "activity_logs"))],
        migrations.RunPython(create_default, migrations.RunPython.noop),
        *[migrations.AlterField(model_name=name, name="store", field=models.ForeignKey(
            on_delete=django.db.models.deletion.PROTECT if name == "staffuser" else django.db.models.deletion.CASCADE,
            related_name=related, to="inventory.store")) for name, related in
            (("product", "products"), ("staffuser", "users"), ("activitylog", "activity_logs"))],
        migrations.AlterField(model_name="product", name="sku", field=models.CharField(db_index=True, max_length=32)),
        migrations.AlterField(model_name="product", name="image_url", field=models.URLField(blank=True, default="", max_length=500)),
        migrations.AddField(model_name="product", name="photo_data", field=models.TextField(blank=True, default="")),
        migrations.AddConstraint(model_name="product", constraint=models.UniqueConstraint(fields=("store", "sku"), name="unique_store_sku")),
    ]
