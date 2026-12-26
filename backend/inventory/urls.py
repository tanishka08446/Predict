from django.urls import path
from . import views
from . import pickup

urlpatterns = [
    path("health", views.health),
    path("auth/register", views.auth_register), path("auth/login", views.auth_login), path("auth/me", views.auth_me), path("auth/logout", views.auth_logout),
    path("catalog", views.catalog),
    path("pickup-orders", pickup.pickup_orders), path("pickup-orders/<str:code>", pickup.update_pickup_order), path("pickup-orders/<str:code>/collect", pickup.collect_pickup),
    path("stores", views.stores), path("store/settings", views.store_settings), path("store/invite", views.store_invite),
    path("store/select", views.select_store), path("products/<int:product_id>/photo", views.product_photo),
    path("store/join", views.join_store),
    path("store/create", views.create_store),
    path("simulate-temp", views.simulate_temp), path("reset-simulation", views.reset_simulation),
    path("dashboard", views.dashboard), path("batches", views.batches), path("batches/<int:batch_id>/markdown", views.batch_markdown),
    path("batches/<int:batch_id>", views.delete_batch),
    path("batches/<int:batch_id>/adjust", views.adjust_batch),
    path("batches/<int:batch_id>/dispose", views.dispose_batch), path("products", views.products), path("products/<int:product_id>", views.product_detail),
    path("sales", views.sales), path("scan-label", views.scan_label), path("import-inventory-csv", views.import_inventory_csv),
    path("apply-markdown", views.apply_markdown),
    path("trigger-alerts", views.trigger_alerts), path("history", views.history), path("history/export", views.history_export),
    path("internal/expiry-alerts", views.scheduled_expiry_alerts),
    path("store/clear", views.clear_store), path("store/demo", views.demo_store),
]
urlpatterns += [path(route + "/", view, name=f"slash-{index}") for index, (route, view) in enumerate(
    [(entry.pattern._route, entry.callback) for entry in urlpatterns]
)]
