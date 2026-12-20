from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("inventory", "0004_product_image_url_staffuser_role")]
    operations = [
        migrations.AddField(model_name="batch", name="baseline_temp", field=models.FloatField(blank=True, null=True)),
    ]
