from .task_reminders import send_task_update_reminders


def send_daily_task_update_reminders(event=None, context=None):
    return send_task_update_reminders()
