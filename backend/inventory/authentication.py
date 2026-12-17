from django.core import signing
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

from .models import StaffUser


TOKEN_SALT = "freshstock.staff-access.v1"


def issue_access_token(user):
    return signing.dumps({"staff_id": user.pk}, salt=TOKEN_SALT, compress=True)


class StaffBearerAuthentication(BaseAuthentication):
    """Signed, expiring bearer credentials for cross-origin clients such as Pages."""

    def authenticate(self, request):
        parts = get_authorization_header(request).split()
        if not parts or parts[0].lower() != b"bearer":
            return None
        if len(parts) != 2:
            raise AuthenticationFailed("Invalid access token.")
        try:
            payload = signing.loads(parts[1].decode("utf-8"), salt=TOKEN_SALT, max_age=30 * 24 * 60 * 60)
            user = StaffUser.objects.get(pk=payload["staff_id"], is_active=True)
        except (signing.BadSignature, UnicodeDecodeError, KeyError, TypeError, StaffUser.DoesNotExist):
            raise AuthenticationFailed("Your session expired. Sign in again.")
        return user, "bearer"

