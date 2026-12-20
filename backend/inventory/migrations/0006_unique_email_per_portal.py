from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("inventory", "0005_batch_baseline_temp")]
    operations = [
        migrations.AlterField(
            model_name="staffuser",
            name="email",
            field=models.CharField(db_index=True, max_length=254),
        ),
        migrations.AddConstraint(
            model_name="staffuser",
            constraint=models.UniqueConstraint(fields=("email", "role"), name="unique_email_portal"),
        ),
    ]
