"""Optional Gmail SMTP delivery for customer and staff email notifications."""
import logging

import httpx

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

logger = logging.getLogger(__name__)


def deliver_email(subject, body, recipients):
    recipients = sorted({str(address).strip() for address in recipients if address and "@" in str(address)})
    if not recipients:
        return {"sent": False, "recipient_count": 0, "reason": "no_recipient"}
    if settings.BREVO_API_KEY:
        if not settings.BREVO_SENDER_EMAIL:
            return {"sent": False, "recipient_count": 0, "reason": "email_not_configured"}
        sent = 0
        try:
            for address in recipients:
                response = httpx.post(
                    "https://api.brevo.com/v3/smtp/email",
                    headers={"api-key": settings.BREVO_API_KEY},
                    json={"sender": {"name": "Freshstock AI", "email": settings.BREVO_SENDER_EMAIL},
                          "to": [{"email": address}], "subject": subject, "textContent": body},
                    timeout=settings.EMAIL_TIMEOUT,
                )
                response.raise_for_status()
                sent += 1
        except httpx.HTTPError:
            logger.exception("Freshstock transactional email request failed")
            return {"sent": False, "recipient_count": sent, "reason": "email_api_error"}
        return {"sent": True, "recipient_count": sent, "reason": "sent"}
    if not settings.EMAIL_HOST_USER or not settings.EMAIL_HOST_PASSWORD:
        return {"sent": False, "recipient_count": 0, "reason": "gmail_not_configured"}
    try:
        sent = send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, recipients, fail_silently=False)
        return {"sent": sent > 0, "recipient_count": sent, "reason": "sent" if sent else "not_sent"}
    except Exception:
        logger.exception("Freshstock email delivery failed")
        return {"sent": False, "recipient_count": 0, "reason": "smtp_error"}


def send_pickup_confirmation(order):
    customer = order.customer.full_name.strip() or "shopper"
    lines = [f"• {item['name']} × {item['quantity']}" for item in order.items]
    expires = timezone.localtime(order.expires_at).strftime("%A, %b %d at %I:%M %p").replace(" 0", " ")
    body = "\n".join([
        f"Hi {customer}! 🌿",
        "",
        f"Your Freshstock pickup is reserved at {order.store.name}. We’ll keep your items ready for two hours.",
        "",
        "Your basket:",
        *lines,
        "",
        f"Pickup code: {order.code} 🧾",
        f"Please collect by {expires}.",
        f"Total: {order.store.currency} {order.total:.2f}",
        f"You saved: {order.store.currency} {order.savings:.2f} ✨",
        "",
        "Show your pickup code to the store team when you arrive. See you soon! 💚",
    ])
    return deliver_email("Your Freshstock pickup is ready 🛍️", body, [order.customer.email])


def send_staff_inventory_alert(store, staff_recipients, near_expiry, reorder_alerts):
    lines = [f"STORE: {store.name}", f"Generated: {timezone.localtime().strftime('%Y-%m-%d %H:%M %Z')}", ""]
    lines.append("NEAR-EXPIRY STOCK")
    if near_expiry:
        lines.extend(
            f"{item['status']} — {item['product_name']} (SKU {item['sku']}), batch #{item['batch_id']}: "
            f"{item['quantity']} units; predicted expiry {item['predicted_expiry']}; "
            f"recommended markdown {item['discount_percent']}%."
            for item in near_expiry
        )
    else:
        lines.append("No at-risk or critical batches found.")
    lines.extend(["", "LOW-STOCK REORDER REVIEW"])
    if reorder_alerts:
        lines.extend(
            f"{item['product_name']} (SKU {item['sku']}): {item['on_hand_units']} on hand; "
            f"reorder threshold {item['reorder_threshold']}; suggested order {item['recommended_reorder_units']} units."
            for item in reorder_alerts
        )
    else:
        lines.append("No products are below their reorder point.")
    lines.extend(["", "Action required: review the batches and reorder queue in Freshstock AI."])
    return deliver_email(
        f"Freshstock inventory action required — {store.name}",
        "\n".join(lines), staff_recipients,
    )


def send_expiry_due_alerts():
    """Email each store's staff when positive stock reaches its AI expiry date.

    The scheduler may call this repeatedly. ExpiryAlertDelivery makes each
    batch/date notification idempotent, and only successful deliveries are
    recorded so temporary provider errors can retry on the next run.
    """
    from .models import Batch, ExpiryAlertDelivery, Store

    today = timezone.localdate()
    due = list(
        Batch.objects.filter(
            disposed=False,
            quantity__gt=0,
            predicted_expiry=today,
            product__store__isnull=False,
        ).select_related("product", "product__store").order_by("product__store_id", "product__name", "id")
    )
    by_store = {}
    for batch in due:
        by_store.setdefault(batch.product.store, []).append(batch)

    result = {"checked_date": today.isoformat(), "stores_checked": len(by_store), "batches_due": len(due),
              "emails_sent": 0, "batches_notified": 0, "failures": []}
    for store, batches in by_store.items():
        already_sent = set(ExpiryAlertDelivery.objects.filter(
            store=store, batch__in=batches, expiry_date=today
        ).values_list("batch_id", flat=True))
        pending = [batch for batch in batches if batch.id not in already_sent]
        if not pending:
            continue
        recipients = list(store.users.filter(is_active=True, role="staff").values_list("email", flat=True).distinct())
        lines = [
            f"{batch.product.name} (SKU {batch.product.sku}), batch #{batch.id}: "
            f"{batch.quantity} units reached AI effective expiry today ({today.isoformat()}). "
            "Please remove from sale and review disposal."
            for batch in pending
        ]
        delivery = deliver_email(
            f"Freshstock: stock expired today — {store.name}",
            "\n".join([
                f"STORE: {store.name}",
                f"CHECKED: {today.isoformat()}",
                "", "EXPIRED STOCK REQUIRES ACTION", *lines,
                "", "Remove expired products from sale and record disposal in Freshstock AI.",
            ]),
            recipients,
        )
        if delivery["sent"]:
            ExpiryAlertDelivery.objects.bulk_create([
                ExpiryAlertDelivery(store=store, batch=batch, expiry_date=today, recipient_emails=recipients)
                for batch in pending
            ], ignore_conflicts=True)
            result["emails_sent"] += 1
            result["batches_notified"] += len(pending)
        else:
            result["failures"].append({"store_id": store.id, "store": store.name, "reason": delivery["reason"]})
    return result
