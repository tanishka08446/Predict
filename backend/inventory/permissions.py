from rest_framework.permissions import BasePermission

class HasAccount(BasePermission):
    message = "Sign in to access this workspace."

    def has_permission(self, request, view):
        from .models import StaffUser
        return isinstance(request.user, StaffUser) and request.user.is_active and request.user.role in ("staff", "customer")


class HasStoreSession(BasePermission):
    """Require a registered, active Freshstock staff session for store data."""
    message = "Sign in to access this workspace."

    def has_permission(self, request, view):
        from .models import StaffUser
        return isinstance(request.user, StaffUser) and request.user.is_active and request.user.role == "staff"
