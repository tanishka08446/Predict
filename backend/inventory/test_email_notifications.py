from unittest.mock import Mock, patch

from django.test import SimpleTestCase, override_settings

from .email_notifications import deliver_email


@override_settings(BREVO_API_KEY="test-key", BREVO_SENDER_EMAIL="store@example.com")
class TransactionalEmailTests(SimpleTestCase):
    @patch("inventory.email_notifications.httpx.post")
    def test_sends_individually_to_unique_recipients(self, post):
        post.return_value = Mock()
        result = deliver_email("Pickup", "Ready", ["shopper@gmail.com", "shopper@gmail.com"])
        self.assertEqual(result, {"sent": True, "recipient_count": 1, "reason": "sent"})
        self.assertEqual(post.call_args.kwargs["json"]["to"], [{"email": "shopper@gmail.com"}])

    @override_settings(BREVO_SENDER_EMAIL="")
    def test_requires_sender(self):
        self.assertEqual(deliver_email("Pickup", "Ready", ["shopper@gmail.com"])["reason"], "email_not_configured")
