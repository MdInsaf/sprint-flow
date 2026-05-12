from collections import defaultdict

from django.conf import settings

from .models import Task
from .notifications import send_daily_task_update_reminder_email


DEFAULT_REMINDER_STATUSES = ["To Do", "In Progress", "Blocked", "Reopen"]


def _reminder_statuses():
    configured = getattr(settings, "DAILY_TASK_UPDATE_REMINDER_STATUSES", None)
    return list(configured or DEFAULT_REMINDER_STATUSES)


def task_update_reminder_queryset(team=None, include_all_open=False):
    queryset = (
        Task.objects.select_related("owner", "owner__profile", "sprint")
        .filter(owner__isnull=False)
        .exclude(owner__email="")
        .filter(status__in=_reminder_statuses())
    )

    if team:
        queryset = queryset.filter(team=team)

    if not include_all_open:
        queryset = queryset.filter(sprint__is_active=True)

    return queryset.order_by("owner_id", "sprint_id", "priority", "created_date", "id")


def collect_task_update_reminders(team=None, include_all_open=False):
    grouped = defaultdict(list)
    for task in task_update_reminder_queryset(team=team, include_all_open=include_all_open):
        grouped[task.owner_id].append(task)
    return grouped


def send_task_update_reminders(team=None, include_all_open=False, dry_run=False):
    enabled = bool(getattr(settings, "DAILY_TASK_UPDATE_REMINDERS_ENABLED", True))
    grouped = collect_task_update_reminders(team=team, include_all_open=include_all_open)
    task_count = sum(len(tasks) for tasks in grouped.values())
    result = {
        "enabled": enabled,
        "users": len(grouped),
        "tasks": task_count,
        "sent": 0,
        "skipped": 0,
        "dry_run": dry_run,
    }

    if dry_run or not enabled:
        return result

    for tasks in grouped.values():
        user = tasks[0].owner
        if user and user.email and send_daily_task_update_reminder_email(user, tasks):
            result["sent"] += 1
        else:
            result["skipped"] += 1

    return result
