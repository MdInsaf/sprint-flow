# SprintFlow Architecture Reference

## Stack

| Layer | Technology |
|-------|-----------|
| Backend | Django 6.0, Python, SQLite/PostgreSQL |
| Frontend | React + Vite + TypeScript, TanStack Query |
| Styling | Tailwind CSS + shadcn/ui |
| Auth | Django session auth + CSRF tokens |
| Storage | S3 for attachments, signed URLs |
| Email | SMTP (SES in production) |

## Project Layout

```
backend/
  api/
    models.py        — All models (Task, Sprint, MemberProfile, etc.)
    views.py         — All API views (function-based)
    urls.py          — URL routing under /v1/api
    permissions.py   — DRF-style permission classes
    team_access.py   — Team/role resolution helpers
    authentication.py — Login/logout/password flows
    middleware.py     — AuditLog middleware
    notifications.py  — Email notification functions
    admin.py         — Django admin config
  core/
    settings.py      — Django settings, env config
    urls.py          — Root URL config
frontend/
  src/
    pages/           — Route-level page components
    hooks/           — Data fetching hooks (one per entity)
    components/      — Shared UI components
    context/         — AuthContext (user, team, role)
    types/index.ts   — All TypeScript interfaces
    lib/api-client.ts — Fetch wrapper with CSRF/team headers
```

## Models

### MemberProfile (OneToOne → User)
- `role` (CharField): Developer | Manager | QA | Super Admin | Spectator | Associate | Security
- `team` (CharField, default: "Developers")
- `team_roles` (JSONField): `{"TeamName": "Role", ...}` for multi-team
- `avatar` (CharField, optional)
- `leave_dates` (JSONField): list of date strings

### Sprint
- `sprint_name`, `start_date`, `end_date`, `sprint_goal`
- `holiday_dates` (JSONField): list of date strings
- `is_active` (BooleanField) — only one active per team
- `team` (CharField)

### Task (central entity)
- Identity: `id` (auto-prefixed: SP/ADD/BLG/BUG/CHG), `title`, `type`, `module`
- Relations: `sprint` (FK), `qa_sprint` (FK), `owner` (FK → User), `team`
- Dev status: `status` (To Do | In Progress | Blocked | Done | Reopen | Fixed | Closed)
- QA status: `qa_status` (Ready to Test | Testing | Rework | Fixing | Ready to Stage)
- Time: `estimated_hours`, `actual_hours`, `blocked_hours`, `qa_actual_hours`, `qa_fixing_hours`
- Dates: `in_progress_date`, `created_date`, `closed_date`, `blocker_date`, `qa_in_progress_date`, `qa_fixing_in_progress_date`
- Details: `description`, `steps_to_reproduce`, `test_reproduced`, `blocker`, `priority`

### Approval (OneToOne → Task)
- `reason`, `approved_by` (FK → User), `impact`, `approved`

### SprintSummary (OneToOne → Sprint)
- `planned_tasks`, `completed_tasks`, `carry_forward`, `additional_tasks`, `bugs`
- `success_percentage`, `what_went_well`, `issues`, `improvements`, `completed_date`

### TaskComment
- `task` (FK), `author` (FK → User), `content`, `created_date`

### TaskAttachment
- `task` (FK), `uploaded_by` (FK → User), `file_name`, `file_size`, `content_type`
- `s3_bucket`, `s3_key`, `created_date`

### AuditLog
- `user` (FK), `action`, `entity_type`, `entity_id`, `path`, `method`, `status_code`
- `ip_address`, `user_agent`, `metadata` (JSONField), `created_date`

## API Endpoints (base: /v1/api)

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| POST | /auth/login | Login | Public |
| POST | /auth/logout | Logout | Auth |
| GET | /csrf | CSRF token | Public |
| GET | /me | Current user info | Auth |
| GET | /team-members | List team members | Auth |
| POST | /team-members | Create user | Manager |
| POST | /team-members/grant-access | Add user to team | Manager |
| PUT | /team-members/:id | Update member | Manager/Self |
| DELETE | /team-members/:id | Delete member | Manager |
| GET | /sprints | List sprints | Auth |
| POST | /sprints | Create sprint | Manager |
| GET | /active-sprint | Get active sprint | Auth |
| PUT | /sprints/:id | Update sprint | Manager |
| GET | /tasks | List tasks (paginated) | Auth |
| POST | /tasks | Create task | Auth |
| GET | /tasks/:id | Get task | Auth |
| PUT | /tasks/:id | Update task | Owner/Manager |
| DELETE | /tasks/:id | Delete task | Manager |
| DELETE | /attachments/:id | Delete attachment | Auth |
| GET | /task-comments | List comments | Auth |
| POST | /task-comments | Create comment | Auth |
| GET | /approvals | List approvals | Auth |
| POST | /approvals | Upsert approval | Manager |
| GET | /sprint-summaries | List summaries | Auth |
| POST | /sprint-summaries | Upsert summary | Manager |
| GET | /audit-logs | List audit logs | Manager |

All team-aware endpoints read `X-Selected-Team` header.

## Frontend Data Flow

1. `AuthContext` fetches `/me` → user, available teams, effective role
2. Team stored in localStorage; changed only via My Workspace page
3. Every API call includes `credentials: include` + `X-Selected-Team` header
4. TanStack Query: 2min stale, 10min cache, auto-retry
5. Mutations auto-invalidate related queries
6. Route guards: `ProtectedRoute`, `ManagerRoute`, `QaRoute`, `GrcRestrictedRoute`

## Settings (backend/core/settings.py)

Key env vars:
- `DJANGO_ENV` (production | development)
- `WORKDAY_START_HOUR`, `WORKDAY_END_HOUR` (default: 10-18)
- `EMAIL_NOTIFICATIONS_ENABLED`
- `ATTACHMENT_URL_EXPIRES` (seconds for signed URLs)
