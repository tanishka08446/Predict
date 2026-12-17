from django.db import migrations


def restore_recorded_temperatures(apps, schema_editor):
    from inventory.ai_engine import calculate_waste_risk, predict_effective_expiry

    Batch = apps.get_model("inventory", "Batch")
    SalesLog = apps.get_model("inventory", "SalesLog")
    alias = schema_editor.connection.alias
    batches = Batch.objects.using(alias).select_related("product").exclude(baseline_temp__isnull=True)
    for batch in batches.iterator():
        product = batch.product
        batch.current_temp = batch.baseline_temp
        batch.predicted_expiry = predict_effective_expiry(
            batch.printed_expiry, batch.received_date, product.optimal_temp, batch.current_temp
        )
        sales = list(SalesLog.objects.using(alias).filter(product_id=product.id).order_by("date").values("product_id", "units_sold", "date"))
        risk = calculate_waste_risk(
            product.id, batch.quantity, batch.predicted_expiry, sales,
            optimal_temp=product.optimal_temp, current_temp=batch.current_temp,
            printed_expiry=batch.printed_expiry, markdown_percent=batch.markdown_percent or 0,
        )
        batch.status = risk["status"].lower()
        batch.save(using=alias, update_fields=["current_temp", "predicted_expiry", "status"])


class Migration(migrations.Migration):
    dependencies = [("inventory", "0001_initial")]

    operations = [
        migrations.RunPython(restore_recorded_temperatures, migrations.RunPython.noop),
        migrations.RemoveField(model_name="batch", name="baseline_temp"),
        migrations.DeleteModel(name="TemperatureSimulation"),
    ]