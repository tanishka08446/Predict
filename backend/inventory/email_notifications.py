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
