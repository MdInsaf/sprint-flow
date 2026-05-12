from django.core.management.base import BaseCommand

from api.task_reminders import send_task_update_reminders


class Command(BaseCommand):
    help = "Send daily task update reminder emails to users with open assigned tasks."

    def add_arguments(self, parser):
        parser.add_argument(
            "--team",
            help="Only send reminders for tasks in this team.",
        )
        parser.add_argument(
            "--all-open",
            action="store_true",
            help="Include all open assigned tasks instead of only active-sprint tasks.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Show how many reminders would be sent without sending email.",
        )

    def handle(self, *args, **options):
        result = send_task_update_reminders(
            team=options.get("team"),
            include_all_open=options.get("all_open", False),
            dry_run=options.get("dry_run", False),
        )
        self.stdout.write(
            self.style.SUCCESS(
                "Task update reminders: "
                f"{result['tasks']} task(s), {result['users']} user(s), "
                f"{result['sent']} sent, {result['skipped']} skipped"
                + (" (dry run)" if result["dry_run"] else "")
                + ("" if result["enabled"] else " (disabled)")
            )
        )
