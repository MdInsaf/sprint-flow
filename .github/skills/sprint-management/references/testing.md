# SprintFlow Testing Reference

## Backend Testing

### Framework
Django `TestCase` — standard Django test infrastructure with `self.client` for HTTP requests.

### Running Tests
```bash
cd backend
python manage.py test api                    # Run all tests
python manage.py test api.tests.TestName     # Run specific test class
python manage.py test api -v 2               # Verbose output
```

### Test File
All backend tests are in `backend/api/tests.py`.

### Fixture Pattern

Tests use `setUp()` to create users with different roles and teams:

```python
class YourTest(TestCase):
    def setUp(self):
        # Create user with profile
        self.user = User.objects.create_user(
            username="testuser", email="test@example.com", password="pass123"
        )
        MemberProfile.objects.create(
            user=self.user, role="Developer", team="Developers"
        )

        # Create manager
        self.manager = User.objects.create_user(
            username="mgr", email="mgr@example.com", password="pass123"
        )
        MemberProfile.objects.create(
            user=self.manager, role="Manager", team="Developers"
        )

        # Create test sprint
        self.sprint = Sprint.objects.create(
            sprint_name="Sprint 1",
            start_date="2025-01-01",
            end_date="2025-01-14",
            is_active=True,
            team="Developers"
        )

        # Create test task
        self.task = Task.objects.create(
            id="BUG-001", title="Fix login error", type="Bug",
            sprint=self.sprint, owner=self.user, status="To Do",
            priority="High", team="Developers"
        )
```

### Login Helper

```python
def login(self, user, password="pass123"):
    self.client.post("/v1/api/auth/login", {
        "email": user.email, "password": password
    }, content_type="application/json")
```

### Common Test Roles

| User | Role | Team | Purpose |
|------|------|------|---------|
| `reviewer` | Developer | Developers | Regular user tests |
| `manager` | Manager | Developers | Manager permission tests |
| `spectator` | Spectator | Developers | Read-only tests |
| `rd_manager` | Manager | R&D | Cross-team/restricted feature tests |
| `rd_member` | Developer | R&D | R&D restriction tests |
| `cross_team_user` | Developer | GRC | GRC restriction tests |

### Assertion Patterns

```python
# HTTP status
self.assertEqual(response.status_code, 200)
self.assertEqual(response.status_code, 403)  # Permission denied

# Response body
payload = response.json()
self.assertEqual(payload["status"], "Done")
self.assertIsNone(payload["qa_status"])       # GRC/R&D: no QA

# Database state
self.assertEqual(AuditLog.objects.count(), 1)
task.refresh_from_db()
self.assertEqual(task.status, "Done")

# Session/cookie checks
self.assertIn("sessionid", response.cookies)
```

### Test Categories

Tests cover:
- **Auth**: Session cookies, CSRF, password change preserves session
- **Audit**: Mutations create AuditLog entries
- **Permissions**: Spectator read-only, bug owner limited edit, manager-only endpoints
- **Team rules**: R&D cannot create bugs, cross-team access denied
- **QA workflow**: QA status auto-set on Done, QA fields null for GRC/R&D
- **Comments**: Author bound to authenticated user
- **Team access**: Grant-access endpoint, team filtering

### Writing New Tests

1. Add test class to `backend/api/tests.py`
2. Set up fixtures in `setUp()`
3. Login as appropriate user
4. Make API call with `self.client.get/post/put/delete`
5. Include `X-Selected-Team` header for team-aware endpoints:
   ```python
   response = self.client.get(
       "/v1/api/tasks",
       HTTP_X_SELECTED_TEAM="Developers"
   )
   ```
6. Assert both HTTP status and data correctness

## Frontend Testing

No frontend test framework is currently configured. If adding tests:
- Use Vitest (already Vite-based project)
- React Testing Library for component tests
- MSW (Mock Service Worker) for API mocking
