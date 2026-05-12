from rest_framework.permissions import BasePermission
from .team_access import normalized_role_for_profile, requested_team


def _normalized_role(profile, team=None):
    return normalized_role_for_profile(profile, team)


def _is_manager(profile, team=None):
    return _normalized_role(profile, team) in {"manager", "super admin"}


def _is_spectator(profile, team=None):
    return _normalized_role(profile, team) == "spectator"


def _can_view_manager_data(profile, team=None):
    return _is_manager(profile, team) or _is_spectator(profile, team)


def _is_qa(profile, team=None):
    return _normalized_role(profile, team) == "qa"


class IsManager(BasePermission):
    """Allow access only to users with profile.role == 'Manager'."""

    def has_permission(self, request, view):
        profile = getattr(request.user, "profile", None)
        team = requested_team(request)
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and profile
            and _is_manager(profile, team)
        )


class IsManagerOrReadOnly(BasePermission):
    """Allow reads for authenticated users; write requires Manager."""

    def has_permission(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return bool(request.user and getattr(request.user, "is_authenticated", False))

        profile = getattr(request.user, "profile", None)
        team = requested_team(request)
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and profile
            and _is_manager(profile, team)
        )


class PublicReadManagerWrite(BasePermission):
    """Allow anyone to read; only managers can create/update/delete."""

    def has_permission(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True

        profile = getattr(request.user, "profile", None)
        team = requested_team(request)
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and profile
            and _is_manager(profile, team)
        )


class IsManagerOrSelf(BasePermission):
    """Allow managers full access; allow users to update themselves."""

    def has_permission(self, request, view):
        if request.method in ("GET", "HEAD", "OPTIONS"):
            return True

        profile = getattr(request.user, "profile", None)
        team = requested_team(request)
        if (
            request.user
            and getattr(request.user, "is_authenticated", False)
            and profile
            and _is_manager(profile, team)
        ):
            return True

        if request.method in ("PUT", "PATCH"):
            member_id = getattr(view, "kwargs", {}).get("member_id")
            return bool(request.user and str(request.user.id) == str(member_id))

        return False


class IsOwnerOrManager(BasePermission):
    """
    Allow access to managers or to the user who owns the object (expects the object to have an owner attribute or owner_id).
    """

    def has_permission(self, request, view):
        return bool(request.user and getattr(request.user, "is_authenticated", False))

    def has_object_permission(self, request, view, obj):
        profile = getattr(request.user, "profile", None)
        obj_team = getattr(obj, "team", None) or getattr(getattr(obj, "sprint", None), "team", None)
        if profile and (_is_manager(profile, obj_team) or _is_qa(profile, obj_team)):
            return True
        owner_id = getattr(obj, "owner_id", None) or getattr(obj, "owner_id_id", None)
        return str(owner_id) == str(request.user.id)


class IsManagerViewer(BasePermission):
    """Allow access to manager dashboards for managers and spectators."""

    def has_permission(self, request, view):
        profile = getattr(request.user, "profile", None)
        team = requested_team(request)
        return bool(
            request.user
            and getattr(request.user, "is_authenticated", False)
            and profile
            and _can_view_manager_data(profile, team)
        )
