from django.db import migrations, models

def populate(apps, schema_editor):
    User=apps.get_model("inventory","StaffUser")
    for user in User.objects.filter(role="staff"):
        user.stores.add(user.store_id)

class Migration(migrations.Migration):
    dependencies=[("inventory","0007_store_onboarding")]
    operations=[
        migrations.AddField(model_name="staffuser",name="stores",field=models.ManyToManyField(blank=True,related_name="members",to="inventory.store")),
        migrations.RunPython(populate,migrations.RunPython.noop),
    ]
