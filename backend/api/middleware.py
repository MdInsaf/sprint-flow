import logging
import uuid
from datetime import datetime, timezone

from django.utils.cache import patch_vary_headers
from django.utils.deprecation import MiddlewareMixin

from .models import AuditLog


logger = logging.getLogger(__name__)

AUDIT_LOG_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
AUDIT_LOG_SKIP_PREFIXES = (
    "/v1/api/auth/login",
    "/v1/api/auth/logout",
    "/v1/api/health",
)
AUDIT_LOG_ENTITY_KEYS = ("id", "task_id", "sprint_id", "member_id", "attachment_id", "deleted")
API_ROOT_PREFIXES = (
    "/health",
    "/auth/",
    "/me",
    "/users",
    "/team-members",
    "/sprints",
    "/active-sprint",
    "/tasks",
    "/attachments",
    "/audit-logs",
    "/approvals",
    "/sprint-summaries",
    "/task-comments",
)


def _audit_now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _path_matches_prefix(path, prefix):
    if prefix.endswith("/"):
        return path.startswith(prefix)
    return path == prefix or path.startswith(f"{prefix}/")


def _matches_any_prefix(path, prefixes):
    return any(_path_matches_prefix(path, prefix) for prefix in prefixes)


def _canonical_api_path(path):
    if not path:
        return None
    if path.startswith("/v1/api/"):
        return path
    if _matches_any_prefix(path, API_ROOT_PREFIXES):
        return f"/v1/api{path if path.startswith('/') else f'/{path}'}"
    return None


def _audit_parse_entity(path):
    parts = path.split("?")[0].strip("/").split("/")
    if len(parts) < 3:
        return None, None
    if parts[0] != "v1" or parts[1] != "api":
        return None, None
    entity_type = parts[2]
    entity_id = parts[3] if len(parts) > 3 else None
    return entity_type, entity_id


def _audit_extract_entity_id(data):
    if not isinstance(data, dict):
        return None
    for key in AUDIT_LOG_ENTITY_KEYS:
        value = data.get(key)
        if value:
            return str(value)
    return None


_NO_CACHE_PREFIXES = (
    "/v1/api/auth/",
    "/v1/api/me",
)


class NoCacheAuthMiddleware(MiddlewareMixin):
    """
    Set cache headers for API responses.
    Auth-sensitive endpoints get no-store.
    Read-only GET endpoints get a short private cache to speed up navigation.
    """

    def process_response(self, request, response):
        canonical_path = _canonical_api_path(getattr(request, "path", "") or "")
        if not canonical_path:
            return response

        patch_vary_headers(response, ("Authorization",))

        if _matches_any_prefix(canonical_path, _NO_CACHE_PREFIXES):
            response["Cache-Control"] = "no-store"
        elif request.method == "GET":
            response["Cache-Control"] = "private, max-age=30, stale-while-revalidate=60"
        else:
            response["Cache-Control"] = "no-store"

        return response


class AuditLogMiddleware(MiddlewareMixin):
    """
    Record audit logs for mutating API requests.
    """

    def process_response(self, request, response):
        try:
            path = getattr(request, "path", "") or ""
            canonical_path = _canonical_api_path(path)
            method = getattr(request, "method", "").upper()
            if not canonical_path:
                return response
            if method not in AUDIT_LOG_METHODS:
                return response
            if _matches_any_prefix(canonical_path, AUDIT_LOG_SKIP_PREFIXES):
                return response
            if getattr(response, "status_code", 500) >= 400:
                return response

            user = getattr(request, "user", None)
            user_value = user if getattr(user, "is_authenticated", False) else None

            entity_type, entity_id = _audit_parse_entity(canonical_path)
            response_data = getattr(response, "data", None)
            response_entity_id = _audit_extract_entity_id(response_data)
            if response_entity_id:
                entity_id = entity_id or response_entity_id

            action = {
                "POST": "create",
                "PUT": "update",
                "PATCH": "update",
                "DELETE": "delete",
            }.get(method, method.lower())

            forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR", "")
            ip_address = forwarded_for.split(",")[0].strip() if forwarded_for else request.META.get("REMOTE_ADDR")

            AuditLog.objects.create(
                id=f"audit-{uuid.uuid4().hex[:12]}",
                user=user_value,
                action=action,
                entity_type=entity_type,
                entity_id=entity_id,
                path=path,
                method=method,
                status_code=getattr(response, "status_code", 200),
                ip_address=ip_address,
                user_agent=request.META.get("HTTP_USER_AGENT"),
                metadata={},
                created_date=_audit_now_iso(),
            )
        except Exception:
            logger.exception("Failed to write audit log")
        return response
