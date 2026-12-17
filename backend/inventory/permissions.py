from rest_framework.permissions import BasePermission

class HasStoreSession(BasePermission):
    """Require a registered, active Freshstock staff session for store data."""
    message = "Sign in to access this workspace."

    def has_permission(self, request, view):
        from .models import StaffUser
        if isinstance(request.user, StaffUser) and request.user.is_active:
            return True
        user_id = request.session.get("staff_id")
        return bool(user_id and StaffUser.objects.filter(pk=user_id, is_active=True).exists())
