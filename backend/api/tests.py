import json

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.authtoken.models import Token

from .models import AuditLog, MemberProfile, Sprint, Task, TaskComment
from .task_reminders import send_task_update_reminders
from .views import _holiday_dates, compute_elapsed_days, normalize_leave_dates


class ApiBehaviorTests(TestCase):
    def setUp(self):
        self.user_model = get_user_model()
        self.password = "OldPassword123!"
        self.user = self.user_model.objects.create_user(
            username="reviewer",
            email="reviewer@example.com",
            password=self.password,
            first_name="Reviewer",
        )
        MemberProfile.objects.create(user=self.user, role="Developer", team="Developers")

        self.teammate = self.user_model.objects.create_user(
            username="teammate",
            email="teammate@example.com",
            password="Teammate123!",
            first_name="Teammate",
        )
        MemberProfile.objects.create(user=self.teammate, role="Developer", team="Developers")

        self.spectator_password = "Spectator123!"
        self.spectator = self.user_model.objects.create_user(
            username="spectator",
            email="spectator@example.com",
            password=self.spectator_password,
            first_name="Spectator",
        )
        MemberProfile.objects.create(user=self.spectator, role="Spectator", team="Developers")

        self.manager_password = "Manager123!"
        self.manager = self.user_model.objects.create_user(
            username="manager",
            email="manager@example.com",
            password=self.manager_password,
            first_name="Manager",
        )
        MemberProfile.objects.create(user=self.manager, role="Manager", team="Developers")

        self.rd_manager_password = "RdManager123!"
        self.rd_manager = self.user_model.objects.create_user(
            username="rd-manager",
            email="rd-manager@example.com",
            password=self.rd_manager_password,
            first_name="RD Manager",
        )
        MemberProfile.objects.create(
            user=self.rd_manager,
            role="Manager",
            team="R&D",
            team_roles={"R&D": "Manager"},
        )

        self.rd_member = self.user_model.objects.create_user(
            username="rd-member",
            email="rd-member@example.com",
            password="RdMember123!",
            first_name="RD Member",
        )
        MemberProfile.objects.create(
            user=self.rd_member,
            role="Developer",
            team="R&D",
            team_roles={"R&D": "Developer"},
        )

        self.cross_team_user = self.user_model.objects.create_user(
            username="cross-team",
            email="cross-team@example.com",
            password="CrossTeam123!",
            first_name="Cross Team",
        )
        MemberProfile.objects.create(
            user=self.cross_team_user,
            role="Developer",
            team="GRC",
            team_roles={"GRC": "Developer"},
        )

        self.task = Task.objects.create(
            id="BUG-001",
            title="Fix login error",
            type="Bug",
            module="QA",
            owner=self.teammate,
            priority="High",
            status="To Do",
            estimated_hours=0,
            actual_hours=0,
            created_date="2026-03-17",
        )

    def login(self, user=None, password=None):
        account = user or self.user
        token, _ = Token.objects.get_or_create(user=account)
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Token {token.key}"

    def logout(self):
        self.client.defaults.pop("HTTP_AUTHORIZATION", None)

    def test_root_me_response_sets_auth_vary_and_no_store(self):
        self.login()

        response = self.client.get("/me")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertIn("Authorization", response["Vary"])

    def test_root_comment_post_writes_audit_log(self):
        self.login()

        response = self.client.post(
            "/task-comments",
            data=json.dumps(
                {
                    "task_id": self.task.id,
                    "author_id": self.teammate.id,
                    "content": "Please recheck the issue after the latest fix.",
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(AuditLog.objects.count(), 1)
        audit_entry = AuditLog.objects.get()
        self.assertEqual(audit_entry.path, "/task-comments")
        self.assertEqual(audit_entry.entity_type, "task-comments")
        self.assertEqual(audit_entry.status_code, 201)

    def test_comment_author_is_bound_to_authenticated_user(self):
        self.login()

        response = self.client.post(
            "/task-comments",
            data=json.dumps(
                {
                    "task_id": self.task.id,
                    "author_id": self.teammate.id,
                    "content": "This should still be attributed to the signed-in user.",
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(TaskComment.objects.count(), 1)
        comment = TaskComment.objects.get()
        self.assertEqual(str(comment.author_id), str(self.user.id))
        self.assertEqual(str(response.json()["author_id"]), str(self.user.id))

    def test_change_password_returns_new_token(self):
        self.login()
        new_password = "NewPassword123!"

        response = self.client.post(
            "/v1/api/auth/change-password",
            data=json.dumps(
                {
                    "current_password": self.password,
                    "new_password": new_password,
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("token", response.json())

        # Old token should be invalidated; use new token
        new_token = response.json()["token"]
        self.client.defaults["HTTP_AUTHORIZATION"] = f"Token {new_token}"

        me_response = self.client.get("/v1/api/me")
        self.assertEqual(me_response.status_code, 200)
        self.assertEqual(me_response.json()["id"], str(self.user.id))

    def test_spectator_can_view_task_details_but_cannot_update(self):
        self.login(self.spectator, self.spectator_password)

        get_response = self.client.get(f"/v1/api/tasks/{self.task.id}")
        self.assertEqual(get_response.status_code, 200)

        put_response = self.client.put(
            f"/v1/api/tasks/{self.task.id}",
            data=json.dumps({"status": "Done"}),
            content_type="application/json",
        )
        self.assertEqual(put_response.status_code, 403)

        self.task.refresh_from_db()
        self.assertEqual(self.task.status, "To Do")

    def test_spectator_cannot_post_task_comment(self):
        self.login(self.spectator, self.spectator_password)

        response = self.client.post(
            "/v1/api/task-comments",
            data=json.dumps(
                {
                    "task_id": self.task.id,
                    "content": "Read-only users should not be able to comment.",
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(TaskComment.objects.count(), 0)

    def test_spectator_can_view_audit_logs(self):
        self.login()
        self.client.post(
            "/v1/api/task-comments",
            data=json.dumps(
                {
                    "task_id": self.task.id,
                    "content": "Create one audit entry for the log view.",
                }
            ),
            content_type="application/json",
        )
        self.logout()

        self.login(self.spectator, self.spectator_password)
        response = self.client.get("/v1/api/audit-logs")

        self.assertEqual(response.status_code, 200)

    def test_bug_owner_developer_can_update_only_bug_status(self):
        self.login(self.teammate, "Teammate123!")

        response = self.client.put(
            f"/v1/api/tasks/{self.task.id}",
            data=json.dumps({"status": "Fixed"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, "Fixed")

    def test_non_owner_developer_cannot_update_bug_status(self):
        self.login()

        response = self.client.put(
            f"/v1/api/tasks/{self.task.id}",
            data=json.dumps({"status": "Fixed"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 403)
        self.task.refresh_from_db()
        self.assertEqual(self.task.status, "To Do")

    def test_bug_owner_developer_cannot_edit_other_bug_fields(self):
        self.login(self.teammate, "Teammate123!")

        response = self.client.put(
            f"/v1/api/tasks/{self.task.id}",
            data=json.dumps({"title": "Updated bug title"}),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 403)
        self.task.refresh_from_db()
        self.assertEqual(self.task.title, "Fix login error")

    def test_manager_can_grant_selected_team_access_to_existing_user(self):
        self.login(self.manager, self.manager_password)

        response = self.client.post(
            "/v1/api/team-members/grant-access",
            data=json.dumps(
                {
                    "email": self.cross_team_user.email,
                    "team": "Developers",
                    "role": "QA",
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.cross_team_user.refresh_from_db()
        profile = self.cross_team_user.profile
        self.assertEqual(profile.team_roles["GRC"], "Developer")
        self.assertEqual(profile.team_roles["Developers"], "QA")

    def test_grant_access_returns_not_found_for_unknown_email(self):
        self.login(self.manager, self.manager_password)

        response = self.client.post(
            "/v1/api/team-members/grant-access",
            data=json.dumps(
                {
                    "email": "missing@example.com",
                    "team": "Developers",
                    "role": "Developer",
                }
            ),
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["message"], "No user available")

    def test_rd_team_cannot_create_bug_tasks(self):
        self.login(self.rd_manager, self.rd_manager_password)

        response = self.client.post(
            "/v1/api/tasks",
            data=json.dumps(
                {
                    "title": "R&D bug should be blocked",
                    "type": "Bug",
                    "team": "R&D",
                    "module": "Platform",
                    "owner_id": self.rd_member.id,
                    "priority": "High",
                    "status": "To Do",
                    "estimated_hours": 1,
                    "created_date": "2026-03-30",
                }
            ),
            content_type="application/json",
            HTTP_X_SELECTED_TEAM="R&D",
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            response.json()["message"],
            "Bug/Change tasks are not allowed for GRC or R&D teams",
        )

    def test_rd_done_task_has_no_qa_workflow_fields(self):
        self.login(self.rd_manager, self.rd_manager_password)

        response = self.client.post(
            "/v1/api/tasks",
            data=json.dumps(
                {
                    "title": "R&D completed task",
                    "type": "Sprint",
                    "team": "R&D",
                    "module": "Platform",
                    "owner_id": self.rd_member.id,
                    "priority": "Medium",
                    "status": "Done",
                    "estimated_hours": 1,
                    "created_date": "2026-03-30",
                }
            ),
            content_type="application/json",
            HTTP_X_SELECTED_TEAM="R&D",
        )

        self.assertEqual(response.status_code, 201)
        payload = response.json()
        self.assertIsNone(payload["qa_status"])
        self.assertEqual(payload["qa_actual_hours"], 0)
        self.assertEqual(payload["qa_fixing_hours"], 0)


class LeaveDateBehaviorTests(TestCase):
    def test_normalize_leave_dates_keeps_half_day_metadata(self):
        normalized = normalize_leave_dates(
            [
                "2026-03-17",
                {
                    "date": "2026-03-18T00:00:00Z",
                    "type": "half",
                    "session": "afternoon",
                },
                {
                    "date": "2026-03-19",
                    "type": "half",
                    "session": "invalid",
                },
            ]
        )

        self.assertEqual(
            normalized,
            [
                "2026-03-17",
                {
                    "date": "2026-03-18",
                    "type": "half",
                    "session": "afternoon",
                },
                {
                    "date": "2026-03-19",
                    "type": "half",
                    "session": "morning",
                },
            ],
        )

    @override_settings(
        TIME_ZONE="UTC",
        WEEKEND_DAYS=[],
        HOLIDAY_DATES=[],
        WORKDAY_HOURS=8,
        WORKDAY_START_HOUR=10,
        WORKDAY_END_HOUR=18,
    )
    def test_compute_elapsed_days_subtracts_half_day_leave(self):
        _holiday_dates.cache_clear()
        self.addCleanup(_holiday_dates.cache_clear)

        leave_dates = [
            {
                "date": "2026-03-17",
                "type": "half",
                "session": "morning",
            }
        ]

        self.assertEqual(
            compute_elapsed_days(
                "2026-03-17T10:00:00+00:00",
                "2026-03-17T18:00:00+00:00",
                holiday_dates=leave_dates,
            ),
            0.5,
        )
        self.assertEqual(
            compute_elapsed_days(
                "2026-03-17T10:00:00+00:00",
                "2026-03-17T14:00:00+00:00",
                holiday_dates=leave_dates,
            ),
            0,
        )


class TaskUpdateReminderTests(TestCase):
    def setUp(self):
        self.user_model = get_user_model()
        self.owner = self.user_model.objects.create_user(
            username="owner",
            email="owner@example.com",
            password="Owner123!",
            first_name="Owner",
        )
        MemberProfile.objects.create(user=self.owner, role="Developer", team="Developers")
        self.active_sprint = Sprint.objects.create(
            id="sprint-active",
            sprint_name="Active Sprint",
            start_date="2026-05-01",
            end_date="2026-05-14",
            sprint_goal="Ship useful reminders",
            is_active=True,
            team="Developers",
        )
        self.old_sprint = Sprint.objects.create(
            id="sprint-old",
            sprint_name="Old Sprint",
            start_date="2026-04-01",
            end_date="2026-04-14",
            sprint_goal="Past work",
            is_active=False,
            team="Developers",
        )

    @override_settings(
        EMAIL_NOTIFICATIONS_ENABLED=True,
        DAILY_TASK_UPDATE_REMINDERS_ENABLED=True,
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        DEFAULT_FROM_EMAIL="noreply@example.com",
    )
    def test_daily_task_update_reminder_sends_active_open_tasks(self):
        Task.objects.create(
            id="SP-101",
            title="Update active task",
            type="Sprint",
            sprint=self.active_sprint,
            team="Developers",
            module="Core",
            owner=self.owner,
            priority="High",
            status="In Progress",
            estimated_hours=1,
            created_date="2026-05-02",
        )
        Task.objects.create(
            id="SP-102",
            title="Completed active task",
            type="Sprint",
            sprint=self.active_sprint,
            team="Developers",
            module="Core",
            owner=self.owner,
            priority="Low",
            status="Done",
            estimated_hours=1,
            created_date="2026-05-02",
        )
        Task.objects.create(
            id="SP-103",
            title="Old open task",
            type="Sprint",
            sprint=self.old_sprint,
            team="Developers",
            module="Core",
            owner=self.owner,
            priority="Medium",
            status="In Progress",
            estimated_hours=1,
            created_date="2026-04-02",
        )

        result = send_task_update_reminders()

        self.assertEqual(result["tasks"], 1)
        self.assertEqual(result["users"], 1)
        self.assertEqual(result["sent"], 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("SP-101", mail.outbox[0].body)
        self.assertNotIn("SP-102", mail.outbox[0].body)
        self.assertNotIn("SP-103", mail.outbox[0].body)
