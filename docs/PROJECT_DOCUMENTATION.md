# SprintFlow — Complete Project Documentation

**Version:** 1.0  
**Last Updated:** April 7, 2026  
**Stack:** Django 6.0 (Python 3.12) + React 18 (TypeScript) + PostgreSQL + AWS (Lambda, S3, CloudFront)

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architecture](#2-architecture)
3. [Project Structure](#3-project-structure)
4. [Backend](#4-backend)
   - [Models & Database Schema](#41-models--database-schema)
   - [API Endpoints](#42-api-endpoints)
   - [Authentication & Authorization](#43-authentication--authorization)
   - [Permissions & Role Matrix](#44-permissions--role-matrix)
   - [Team-Scoped Access Control](#45-team-scoped-access-control)
   - [Business Logic](#46-business-logic)
   - [Notifications](#47-email-notifications)
   - [Middleware](#48-middleware)
   - [File Attachments](#49-file-attachments)
5. [Frontend](#5-frontend)
   - [Pages & Routes](#51-pages--routes)
   - [Hooks (Data Layer)](#52-hooks-data-layer)
   - [Components](#53-components)
   - [State Management](#54-state-management)
   - [Types](#55-types)
6. [Configuration](#6-configuration)
7. [Deployment](#7-deployment)
8. [Dependencies](#8-dependencies)

---

## 1. Overview

SprintFlow is a full-stack sprint management and bug tracking tool for software teams. It provides:

- **Sprint Board** — Kanban-style drag-and-drop task management per sprint
- **Bug & Change Tracking** — Dedicated board for bugs and change requests
- **QA Workflow** — Test board with QA status lifecycle (Ready to Test → Testing → Rework/Fixing → Ready to Stage)
- **Time Tracking** — Automatic calculation of actual hours, blocked hours, and QA time using business-day logic
- **Team Management** — Multi-team support with role-based access control
- **Approval Workflow** — Additional work requires manager approval with impact assessment
- **Sprint Summaries** — Retrospective reports with success metrics
- **Audit Logging** — All mutations tracked with user, IP, and timestamp
- **Email Notifications** — Automated alerts for assignments, status changes, and blockers
- **File Attachments** — Direct-to-S3 uploads via presigned URLs (up to 50 MB)

---

## 2. Architecture

```
┌──────────────────┐     ┌─────────────────────┐     ┌────────────┐
│   React SPA      │────▶│  API Gateway/Lambda  │────▶│ PostgreSQL │
│   (CloudFront)   │     │  Django REST (Zappa)  │     │   (RDS)    │
└──────────────────┘     └─────────┬───────────┘     └────────────┘
        │                          │
        │  Presigned PUT           │
        ▼                          ▼
┌──────────────────┐     ┌─────────────────────┐
│   S3 Bucket      │     │  AWS Secrets Manager │
│  (Attachments)   │     │  (DB creds, keys)    │
└──────────────────┘     └─────────────────────┘
```

| Layer | Technology | Notes |
|-------|-----------|-------|
| Frontend | React 18, TypeScript, Vite, TailwindCSS | SPA hosted on CloudFront |
| UI Components | shadcn/ui (Radix primitives) | 40+ reusable components |
| Data Fetching | TanStack React Query v5 | Smart polling, optimistic updates |
| Backend | Django 6.0, Django REST Framework | Function-based views, token auth |
| Database | PostgreSQL (via psycopg2) | Hosted on AWS RDS |
| Deployment | Zappa (AWS Lambda + API Gateway) | Serverless Python |
| Storage | AWS S3 | Presigned URL uploads, presigned GET for downloads |
| Secrets | AWS Secrets Manager | DB credentials, email config, app keys |
| Email | SMTP (TLS on port 587) | Configurable via Secrets Manager |

---

## 3. Project Structure

```
sprint_flow/
├── docs/
│   ├── SPRINTFLOW_SYSTEM_GUIDE.md
│   └── PROJECT_DOCUMENTATION.md        ← this file
├── backend/
│   ├── manage.py
│   ├── requirements.txt
│   ├── zappa_settings.json              # Lambda deployment config
│   ├── core/
│   │   ├── settings.py                  # Django settings (secrets, CORS, DB)
│   │   ├── urls.py                      # Root URL conf → /v1/api/
│   │   ├── wsgi.py
│   │   └── asgi.py
│   └── api/
│       ├── models.py                    # 8 database models
│       ├── views.py                     # All API view functions
│       ├── urls.py                      # 30 API endpoint routes
│       ├── permissions.py               # 6 permission classes
│       ├── authentication.py            # Token authentication
│       ├── team_access.py               # Team/role resolution helpers
│       ├── middleware.py                 # Cache control + audit logging
│       ├── notifications.py             # Email notification system
│       ├── admin.py
│       └── migrations/                  # 21 migration files
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.ts
    ├── tsconfig.json
    └── src/
        ├── App.tsx                      # Route definitions + guards
        ├── main.tsx                     # Entry point
        ├── types/index.ts               # All TypeScript interfaces
        ├── lib/
        │   ├── api-client.ts            # HTTP client with retry + timeout
        │   ├── api-base.ts              # Base URL config
        │   ├── store.ts                 # Legacy data store
        │   ├── csrf.ts                  # Token management
        │   ├── selected-team.ts         # Team selection persistence
        │   └── pagination.ts            # Pagination helpers
        ├── context/
        │   ├── AuthContext.tsx           # Auth state provider
        │   └── AnnouncerContext.tsx      # Screen reader announcements
        ├── hooks/                       # 15 custom hooks (data layer)
        ├── pages/                       # 20 page components
        └── components/                  # 12 shared components + 40+ UI primitives
```

---

## 4. Backend

### 4.1 Models & Database Schema

#### MemberProfile
Extends the built-in Django `User` model with sprint-specific fields.

| Field | Type | Description |
|-------|------|-------------|
| `user` | OneToOneField → User | Django auth user (PK) |
| `role` | CharField(64) | Primary role, default `"Developer"` |
| `avatar` | CharField(1024) | Avatar URL, nullable |
| `team` | CharField(64) | Primary team, default `"Developers"` |
| `team_roles` | JSONField | `{"TeamA": "Manager", "TeamB": "Developer"}` |
| `leave_dates` | JSONField | Leave entries: full-day ISO strings and half-day objects, e.g. `["2026-04-10", {"date": "2026-04-11", "type": "half", "session": "morning"}]` |

#### Sprint

| Field | Type | Description |
|-------|------|-------------|
| `id` | CharField(64) PK | e.g. `"sprint-1712000000000"` |
| `sprint_name` | CharField(255) | Display name |
| `start_date` | CharField(64) | ISO date `"2026-04-01"` |
| `end_date` | CharField(64) | ISO date `"2026-04-14"` |
| `sprint_goal` | TextField | Sprint goal text, nullable |
| `holiday_dates` | JSONField | List of holiday dates during sprint |
| `is_active` | BooleanField | Only one active per team |
| `team` | CharField(64) | Owning team, default `"Developers"` |

#### Task

| Field | Type | Description |
|-------|------|-------------|
| `id` | CharField(64) PK | `"SP-001"`, `"BUG-042"`, etc. |
| `title` | CharField(255) | Task title |
| `type` | CharField(64) | `Sprint`, `Additional`, `Backlog`, `Bug`, `Change` |
| `sprint` | FK → Sprint | Assigned sprint, nullable |
| `qa_sprint` | FK → Sprint | QA testing sprint, nullable |
| `team` | CharField(64) | Team assignment |
| `module` | CharField(255) | Feature/module name, nullable |
| `owner` | FK → User | Assigned developer, nullable |
| `priority` | CharField(32) | `Blocker`, `High`, `Medium`, `Low` |
| `status` | CharField(32) | `To Do`, `In Progress`, `Blocked`, `Done`, `Fixed`, `Closed`, `Reopen` |
| `qa_status` | CharField(32) | `Ready to Test`, `Testing`, `Rework`, `Fixing`, `Ready to Stage` |
| `estimated_hours` | FloatField | Story point estimate (in days) |
| `actual_hours` | FloatField | Auto-calculated actual work time |
| `blocked_hours` | FloatField | Auto-calculated blocked time |
| `qa_actual_hours` | FloatField | Auto-calculated QA testing time |
| `qa_fixing_hours` | FloatField | Auto-calculated QA fixing time |
| `blocker` | TextField | Blocker description, nullable |
| `steps_to_reproduce` | TextField | For bugs — reproduction steps |
| `test_reproduced` | IntegerField | `0` = not tested, `1` = reproduced, `2` = not reproduced |
| `blocker_date` | CharField(64) | When task was blocked |
| `in_progress_date` | CharField(64) | When work started |
| `created_date` | CharField(64) | Creation timestamp |
| `closed_date` | CharField(64) | When marked done/closed |
| `description` | TextField | Detailed description, nullable |

#### TaskAttachment

| Field | Type | Description |
|-------|------|-------------|
| `id` | CharField(64) PK | `"attachment-1712000000000"` |
| `task` | FK → Task | Parent task |
| `uploaded_by` | FK → User | Uploader, nullable |
| `file_name` | CharField(512) | Sanitized filename |
| `file_size` | BigIntegerField | Size in bytes |
| `content_type` | CharField(255) | MIME type |
| `s3_bucket` | CharField(255) | S3 bucket name |
| `s3_key` | CharField(1024) | S3 object key |
| `created_date` | CharField(64) | Upload timestamp |

#### Approval

| Field | Type | Description |
|-------|------|-------------|
| `task` | OneToOneField → Task (PK) | One approval per task |
| `reason` | TextField | Justification text, nullable |
| `approved_by` | FK → User | Approving manager, nullable |
| `impact` | CharField(32) | `Low`, `Medium`, `High` |
| `approved` | BooleanField | Approval status |

#### SprintSummary

| Field | Type | Description |
|-------|------|-------------|
| `sprint` | OneToOneField → Sprint (PK) | One summary per sprint |
| `planned_tasks` | IntegerField | Initial task count |
| `completed_tasks` | IntegerField | Done count |
| `carry_forward` | IntegerField | Tasks moved to next sprint |
| `additional_tasks` | IntegerField | Ad-hoc tasks added mid-sprint |
| `bugs` | IntegerField | Bug count |
| `success_percentage` | FloatField | Completion rate |
| `what_went_well` | TextField | Retrospective notes |
| `issues` | TextField | Problems encountered |
| `improvements` | TextField | Action items |
| `completed_date` | CharField(64) | Sprint completion date |

#### TaskComment

| Field | Type | Description |
|-------|------|-------------|
| `id` | CharField(64) PK | `"comment-1712000000000"` |
| `task` | FK → Task | Parent task |
| `author` | FK → User | Comment author, nullable |
| `content` | TextField | Comment body |
| `created_date` | CharField(64) | Creation timestamp |

#### AuditLog

| Field | Type | Description |
|-------|------|-------------|
| `id` | CharField(64) PK | Auto-generated |
| `user` | FK → User | Acting user, nullable |
| `action` | CharField(32) | `create`, `update`, `delete` |
| `entity_type` | CharField(64) | `task`, `sprint`, `user`, etc. |
| `entity_id` | CharField(64) | ID of affected entity |
| `path` | CharField(255) | Request URL path |
| `method` | CharField(8) | HTTP method |
| `status_code` | IntegerField | HTTP response status |
| `ip_address` | CharField(64) | Client IP |
| `user_agent` | TextField | Browser user-agent |
| `metadata` | JSONField | Additional context |
| `created_date` | CharField(64) | Timestamp |

---

### 4.2 API Endpoints

All endpoints are prefixed with `/v1/api/`.

#### Authentication

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| POST | `/auth/login` | None | AllowAny | Login with email + password, returns token |
| POST | `/auth/logout` | Token | IsAuthenticated | Invalidates auth token |
| POST | `/auth/change-password` | Token | IsAuthenticated | Change password (requires current password) |
| POST | `/auth/request-password-reset` | None | AllowAny | Sends reset email (no enumeration) |
| POST | `/auth/reset-password` | None | AllowAny | Reset password via uid + token |

#### Current User

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| GET | `/me` | Token | IsAuthenticated | Returns current user profile |

#### Team Members

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| GET | `/team-members` | Token | PublicReadManagerWrite | List all team members (team-filtered) |
| POST | `/team-members` | Token | PublicReadManagerWrite | Create new user with profile |
| PUT | `/team-members/<id>` | Token | IsManagerOrSelf | Update user profile |
| DELETE | `/team-members/<id>` | Token | IsManagerOrSelf | Delete user + cascade tasks/approvals/comments |
| POST | `/team-members/grant-access` | Token | PublicReadManagerWrite | Add existing user to a team |

#### Sprints

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| GET | `/sprints` | Token | IsManagerOrReadOnly | List sprints (team-filtered) |
| POST | `/sprints` | Token | IsManagerOrReadOnly | Create sprint (auto-deactivates previous) |
| GET | `/active-sprint` | Token | IsAuthenticated | Get active sprint for current team |
| PUT | `/sprints/<id>` | Token | IsManager | Update sprint |

#### Tasks

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| GET | `/tasks` | Token | IsAuthenticated | List tasks (supports filters, pagination) |
| POST | `/tasks` | Token | IsAuthenticated | Create task with auto-generated ID |
| GET | `/tasks/<id>` | Token | IsOwnerOrManager | Get single task with attachments |
| PUT | `/tasks/<id>` | Token | IsOwnerOrManager | Update task (triggers status logic) |
| DELETE | `/tasks/<id>` | Token | IsOwnerOrManager | Delete task |

**Task query parameters:**
- `sprint_id` — Filter by sprint
- `qa_sprint_id` — Filter by QA sprint
- `owner_id` — Filter by owner
- `include_attachments` — Include attachment data (default: true)
- `include_attachment_urls` — Include presigned S3 URLs (default: true)
- `page`, `page_size` — Pagination

#### Attachments

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| POST | `/attachments/request-upload` | Token | IsAuthenticated | Get presigned S3 PUT URLs |
| POST | `/attachments/confirm-upload` | Token | IsAuthenticated | Register completed S3 uploads |
| DELETE | `/attachments/<id>` | Token | IsAuthenticated | Delete attachment from S3 + DB |

#### Other

| Method | Path | Auth | Permission | Description |
|--------|------|------|-----------|-------------|
| GET | `/audit-logs` | Token | IsManagerViewer | List audit log entries |
| GET/POST | `/approvals` | Token | IsAuthenticated | List/create-or-update task approvals |
| GET/POST | `/sprint-summaries` | Token | IsManagerOrReadOnly | List/create-or-update sprint summaries |
| GET | `/sprint-summaries/<sprint_id>` | Token | IsAuthenticated | Get single sprint summary |
| GET/POST | `/task-comments` | Token | IsAuthenticated | List/create task comments |
| GET | `/health` | None | AllowAny | Health check |

---

### 4.3 Authentication & Authorization

**Authentication Flow:**
1. User sends `POST /auth/login` with `email` + `password`
2. Server authenticates via Django's `authenticate()`, returns user data + auth token
3. Client stores token in localStorage and sends it as `Authorization: Token <key>` on all requests
4. `TokenMemberAuthentication` (custom DRF class) validates the token on each request

**Token Lifecycle:**
- Created on login via `Token.objects.get_or_create(user=user)`
- Deleted on logout via `Token.objects.filter(user=user).delete()`
- Regenerated on password change (old token deleted, new one created)

**Password Reset Flow:**
1. `POST /auth/request-password-reset` with `email`
2. Server generates a one-time token via Django's `default_token_generator`
3. Reset link emailed: `{FRONTEND_ORIGIN}/reset-password/{uid}/{token}`
4. `POST /auth/reset-password` with `uid`, `token`, `new_password`
5. Token validated, password updated

---

### 4.4 Permissions & Role Matrix

**Roles** (ordered by privilege):

| Role | Description |
|------|-------------|
| Super Admin | Full access across all teams |
| Manager | Full access within their team(s) |
| QA | Can manage QA status, view test boards, delete attachments |
| Security | Read-only + limited views (GRC teams) |
| Developer | Standard CRUD on own tasks |
| Associate | Similar to Developer (R&D teams) |
| Spectator | Read-only access to everything in their team |

**Permission Classes:**

| Class | Read (GET) | Write (POST/PUT/DELETE) |
|-------|-----------|------------------------|
| `IsAuthenticated` | Any authenticated | Any authenticated |
| `IsManager` | Manager/Super Admin | Manager/Super Admin |
| `IsManagerOrReadOnly` | Any authenticated | Manager/Super Admin |
| `PublicReadManagerWrite` | Anyone (no auth) | Manager/Super Admin |
| `IsOwnerOrManager` | Owner/Manager/QA | Owner/Manager/QA (not Spectator) |
| `IsManagerViewer` | Manager/Super Admin/Spectator | None |

**Feature Access by Role:**

| Feature | Super Admin | Manager | QA | Developer | Spectator |
|---------|:-----------:|:-------:|:--:|:---------:|:---------:|
| View all teams | ✅ | ❌ | ❌ | ❌ | ❌ |
| Manage sprints | ✅ | ✅ | ❌ | ❌ | ❌ |
| Create/edit tasks | ✅ | ✅ | ✅ | Own only | ❌ |
| Delete tasks | ✅ | ✅ | ✅ | Own only | ❌ |
| Manage QA status | ✅ | ✅ | ✅ | ❌ | ❌ |
| Manage users | ✅ | Own team | ❌ | ❌ | ❌ |
| View audit logs | ✅ | ✅ | ❌ | ❌ | ✅ (read-only) |
| View dashboard | ✅ | ✅ | ❌ | ❌ | ❌ |
| Upload attachments | ✅ | ✅ | ✅ | ✅ | ❌ |
| Delete attachments | ✅ | ✅ | ✅ | Own uploads | ❌ |

---

### 4.5 Team-Scoped Access Control

**Team System:**
- Every user belongs to one or more teams via `team_roles` JSON field
- Default team: `"Developers"`
- Special teams: `"GRC"` (Security), `"R&D"` (Associates)
- GRC/R&D teams cannot use Bug/Change task types or QA workflows

**Team Resolution (per request):**
1. `X-Selected-Team` header (set by frontend team selector)
2. `team` query parameter
3. `team` field in request body
4. User's primary team (fallback)

**Team Filtering:**
- Non-Super-Admin users only see data for their team(s)
- Super Admins can view/manage all teams
- The `_task_team_q()` function generates Django Q objects for team-scoped queries

**Key Helper Functions:**

| Function | Returns |
|----------|---------|
| `_request_team(request)` | Resolved team name from request context |
| `_team_allows(user, team)` | Whether user can access this team's data |
| `_can_manage_team(user, team)` | Whether user can create/edit in this team |
| `_task_team(task)` | Derives team from task → sprint → owner chain |
| `_is_bug_test_restricted_team(team)` | True for GRC and R&D teams |

---

### 4.6 Business Logic

#### Task ID Generation

Task IDs follow a prefix + sequential number pattern:

| Type | Prefix | Example |
|------|--------|---------|
| Sprint | SP | `SP-001`, `SP-042` |
| Additional | ADD | `ADD-001` |
| Backlog | BLG | `BLG-001` |
| Bug | BUG | `BUG-001` |
| Change | CHG | `CHG-001` |

IDs are auto-generated with minimum 3 digits, padded with zeros. On collision (race condition), the system retries up to 3 times with `IntegrityError` handling.

#### Task Status Transitions

```
                    ┌──────────────────────────────────────┐
                    │                                      │
    ┌───────┐    ┌──▼───────┐    ┌─────────┐    ┌────────┐│
    │ To Do │───▶│In Progress│───▶│  Done   │    │ Fixed  ││
    └───┬───┘    └──┬───────┘    └─────────┘    └────────┘│
        │           │                                      │
        │           ▼                                      │
        │      ┌─────────┐     ┌────────┐                 │
        │      │ Blocked │     │ Reopen │─────────────────┘
        │      └─────────┘     └────────┘
        │           │
        └───────────┘
```

**Auto-calculated fields on status change:**

| Transition | Action |
|-----------|--------|
| → `In Progress` / `Reopen` | Set `in_progress_date` to now |
| `In Progress` → other | Calculate elapsed work days, add to `actual_hours`, clear `in_progress_date` |
| → `Blocked` | Set `blocker_date` to now |
| `Blocked` → other | Calculate elapsed blocked days, add to `blocked_hours`, clear `blocker_date` and `blocker` |
| → `Done` / `Fixed` / `Closed` | Set `closed_date`, finalize `actual_hours` |
| → `To Do` | Reset all time fields to zero |
| `Done` → non-Done | Clear `closed_date`, `in_progress_date`, QA fields |

#### QA Status Lifecycle

```
Ready to Test → Testing → Rework → Fixing → Ready to Stage
                  │                   ▲
                  └───────────────────┘
```

| Transition | Action |
|-----------|--------|
| → `Testing` | Set `qa_in_progress_date` |
| `Testing` → other | Calculate QA elapsed time, add to `qa_actual_hours` |
| → `Fixing` | Set `qa_fixing_in_progress_date` |
| `Fixing` → other | Calculate fixing elapsed time, add to `qa_fixing_hours` and `actual_hours` |
| → `Ready to Test` | Assign `qa_sprint` to current active sprint |

#### Time Calculation Engine

All time calculations use business-day logic:

- **Work hours:** Configurable via `WORKDAY_HOURS` (default: 8)
- **Work window:** `WORKDAY_START_HOUR` to `WORKDAY_END_HOUR` (default: 10:00–18:00)
- **Timezone:** Asia/Kolkata (IST, UTC+5:30)
- **Weekend days:** Configurable via `WEEKEND_DAYS` (default: Saturday=5, Sunday=6)
- **Holiday dates:** Global holidays from `HOLIDAY_DATES` env + sprint-specific `holiday_dates` + member `leave_dates`; full-day leave skips the day, half-day leave subtracts the selected morning/afternoon work window

The `compute_elapsed_days()` function iterates day-by-day, clipping work segments to the business window and skipping non-working days. Results are normalized to fractional work days (e.g., 4 hours = 0.5 days with 8-hour workday).

#### Sprint Lifecycle

1. **Create Sprint** — Manager creates sprint with name, dates, goal, team
2. **Activate Sprint** — Setting `is_active=true` deactivates any other active sprint for that team
3. **Assign Tasks** — Tasks are linked to sprints via `sprint_id`
4. **Complete Sprint** — Frontend dialog allows:
   - Carry-forward incomplete tasks to next sprint
   - Move remaining tasks to backlog (`sprint_id = null`, status reset to `To Do`)
   - Generate sprint summary with metrics

---

### 4.7 Email Notifications

Notifications are sent via SMTP (configurable in Secrets Manager). All sends are wrapped in try/except — failures are logged but never crash the request.

| Trigger | Recipients | Content |
|---------|-----------|---------|
| Task assigned | Task owner | Assignment notification with task details |
| Blocker added | Task owner | Blocker alert with description |
| Status → Fixed (bug/change) | QA team | Bug marked as fixed |
| Status → Done (sprint task) | QA team | Task ready for testing |
| Status → Blocked | Task owner | Task blocked notification |
| QA → Ready to Test | QA team | New task for testing |
| QA → Rework / Fixing | Task owner | QA needs fixes |
| Password reset requested | User | One-time reset link |
| Daily task update reminder | Task owner | Open active-sprint tasks requiring status/blocker updates |

---

### 4.8 Middleware

#### NoCacheAuthMiddleware
Controls HTTP caching headers:
- Auth endpoints → `Cache-Control: no-store`
- GET requests → `Cache-Control: private, max-age=30, stale-while-revalidate=60`
- Mutations → `Cache-Control: no-store`
- All responses get `Vary: Authorization`

#### AuditLogMiddleware
Records all mutation (POST/PUT/PATCH/DELETE) requests:
- Extracts `entity_type` and `entity_id` from URL path or response body
- Records user, IP address, user-agent, HTTP method, status code
- Skips login/logout/health endpoints
- Failures are caught and logged (never crash the request)

---

### 4.9 File Attachments

**Upload Flow (Presigned URLs — bypasses API Gateway 10 MB limit):**

```
1. Frontend → POST /attachments/request-upload
   Body: { files: [{name, size, content_type}], task_id, task_type }
   Response: [{ key, url, file_name, content_type }]

2. Frontend → PUT {presigned_url}  (direct to S3)
   Body: raw file bytes
   Headers: Content-Type from step 1

3. Frontend → POST /attachments/confirm-upload
   Body: { task_id, attachments: [{key, file_name, file_size, content_type}] }
   Response: [attachment records with presigned GET URLs]
```

**Security:**
- Blocked extensions: `.exe`, `.bat`, `.cmd`, `.dll`, `.sh`, `.js`, `.jar`, `.ps1`, `.msi`, `.vbs`, `.zip`, `.7z`, `.gz`, `.tar`, `.iso`, `.bin`, `.img`, `.dmg`, `.vmdk`, and more
- Max file size: 50 MB per file
- Max files per upload: 10
- S3 keys validated against allowed prefixes (`tasks/`, `bugs/`)
- File names sanitized via regex (`FILENAME_SANITIZER`)
- S3 object existence verified via `head_object` before creating DB record

**Download Flow:**
- Attachments served via presigned S3 GET URLs (configurable expiry, default 1 hour)
- Generated on-demand in `serialize_attachment()`

---

## 5. Frontend

### 5.1 Pages & Routes

| Route | Page Component | Access | Description |
|-------|---------------|--------|-------------|
| `/login` | Login | Public | Email/password login form |
| `/forgot-password` | ForgotPassword | Public | Request password reset email |
| `/reset-password/:uid/:token` | ResetPassword | Public | Set new password |
| `/dashboard` | Dashboard | Manager+ | Sprint metrics, charts, team overview |
| `/board` | SprintBoard | Authenticated | Kanban board with drag-and-drop |
| `/tasks` | TaskManagement | Authenticated | Full task CRUD with table view |
| `/bugs` | BugBoard | Non-GRC/R&D | Bug and change request management |
| `/test-board` | TestBoard | Non-GRC/R&D | QA testing kanban board |
| `/test-summary` | TestSummary | QA + Non-GRC | QA testing metrics and reports |
| `/bug-summary` | BugSummary | QA + Non-GRC | Bug lifecycle reports |
| `/account` | Account | Authenticated | Change password |
| `/workspace` | MyWorkspace | Authenticated | Personal task view, leave management |
| `/backlog-summary` | BacklogSummary | Manager+ | Backlog analysis |
| `/additional-work` | AdditionalWork | Manager+ | Additional work approvals |
| `/blockers` | Blockers | Authenticated | Active blockers listing |
| `/workload` | TeamWorkload | Manager+ | Team capacity heatmap |
| `/users` | Users | Manager+ | Team member management |
| `/audit-logs` | AuditLogs | Manager+ | Audit log viewer |
| `/summary` | SprintSummary | Manager+ | Sprint retrospective |

**Route Guards:**
- `ProtectedRoute` — Requires authentication, wraps in `AppLayout`
- `ManagerRoute` — Requires Manager or Super Admin role
- `QaRoute` — Requires QA role
- `GrcRestrictedRoute` — Blocks GRC/R&D teams (except Super Admin)

---

### 5.2 Hooks (Data Layer)

All hooks use **TanStack React Query** for caching, refetching, and optimistic updates.

| Hook | Purpose |
|------|---------|
| `useTasks()` | Fetch all tasks (team-filtered, smart polling) |
| `useTask(id)` | Fetch single task with attachments |
| `useTasksBySprint(sprintId)` | Fetch tasks for a specific sprint |
| `useTasksByQaSprint(sprintId)` | Fetch tasks assigned to QA sprint |
| `useCreateTask()` | Create task, upload attachments via presigned URLs |
| `useUpdateTask()` | Update task with optimistic updates + rollback |
| `useDeleteTask()` | Delete task |
| `useDeleteAttachment()` | Delete attachment from S3 + DB |
| `useSprints()` | Fetch all sprints |
| `useCreateSprint()` | Create new sprint |
| `useUpdateSprint()` | Update/activate sprint |
| `useTeamMembers()` | Fetch team members |
| `useCreateTeamMember()` | Create new user |
| `useUpdateTeamMember()` | Update user profile |
| `useDeleteTeamMember()` | Remove user |
| `useGrantExistingTeamMemberAccess()` | Add user to team |
| `useApprovals()` | Fetch task approvals |
| `useCreateOrUpdateApproval()` | Create/update approval |
| `useSprintSummaries()` | Sprint summaries |
| `useCreateOrUpdateSprintSummary()` | Create/update summary |
| `useTaskComments()` | Fetch comments for a task |
| `useCreateTaskComment()` | Create new comment |
| `useAuditLogs()` | Paginated audit log data |
| `useDebounce(value, delay)` | Debounce utility for search inputs |
| `useSmartPolling()` | Adaptive polling (15s active, 60s idle) |
| `usePrefetchCoreData()` | Prefetch sprints, tasks, members on mount |

---

### 5.3 Components

| Component | Purpose |
|-----------|---------|
| `AppLayout` | Sidebar navigation + header + team selector |
| `SprintBoardSkeleton` | Loading skeleton for sprint board |
| `CreateSprintDialog` | Sprint creation form dialog |
| `CompleteSprintDialog` | Sprint completion with task carry-forward |
| `QuickAddTaskDialog` | Lightweight task creation dialog |
| `TaskDetailsDialog` | Full task detail view with attachments |
| `TaskCommentsDialog` | Comments + attachment management |
| `FilterSheet` | Side panel for task filtering |
| `TeamSelect` | Team selector dropdown |
| `NavLink` | Navigation link with active state |
| `ErrorBoundary` | React error boundary wrapper |
| `KeyboardDraggable` | Accessible drag-and-drop wrapper |
| `LongWaitIndicator` | Loading indicator for slow operations |

**UI Library:** 40+ shadcn/ui components (Button, Dialog, Select, Table, Card, Tabs, etc.) built on Radix UI primitives.

---

### 5.4 State Management

- **Server state:** TanStack React Query (caching, refetching, optimistic updates)
- **Auth state:** React Context (`AuthContext`) with token persistence in localStorage
- **Team selection:** Persisted in localStorage via `selected-team.ts`
- **Legacy store:** `store.ts` provides `bootstrapFromApi()` for initial data load using `Promise.allSettled` (handles partial failures)

**API Client (`api-client.ts`):**
- Base URL: `/v1/api` (proxied in dev via Vite)
- Retry: 3 attempts with exponential backoff (skips 4xx)
- Timeout: 60 second `AbortController` on all requests
- Auto-attaches `Authorization: Token <key>` header
- Auto-attaches `X-Selected-Team` header
- Safe JSON parse with error fallback
- Global error toast (skippable per-request)

---

### 5.5 Types

```typescript
// Enums
type UserRole = 'Manager' | 'Super Admin' | 'Spectator' | 'Developer'
             | 'Associate' | 'Security' | 'QA'

type TaskType = 'Sprint' | 'Additional' | 'Backlog' | 'Bug' | 'Change'

type TaskPriority = 'Blocker' | 'High' | 'Medium' | 'Low'

type TaskStatus = 'To Do' | 'In Progress' | 'Blocked' | 'Done'
               | 'Fixed' | 'Closed' | 'Reopen'

type QaStatus = 'Ready to Test' | 'Testing' | 'Rework'
             | 'Fixing' | 'Ready to Stage'

type ImpactLevel = 'Low' | 'Medium' | 'High'

type SprintHealth = 'Healthy' | 'At Risk' | 'Critical'

// Core interfaces: TeamMember, Sprint, Task, TaskAttachment,
// AdditionalWorkApproval, SprintSummary, TaskComment, AuditLog
// (see Section 4.1 for full field definitions)
```

---

## 6. Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DJANGO_ENV` | `production` | `production` or `development` |
| `DJANGO_SECRET_KEY` | (insecure default) | Django secret key |
| `AWS_REGION` | `ap-south-1` | AWS region |
| `AWS_PROFILE` | `whizzc-dev` | Local AWS profile (ignored on Lambda) |
| `ATTACHMENTS_BUCKET` | `whizz-sprint-flow-attachments` | S3 bucket for uploads |
| `ATTACHMENT_URL_EXPIRES` | `3600` | Presigned URL expiry (seconds) |
| `WORKDAY_HOURS` | `8` | Hours in a work day |
| `WORKDAY_START_HOUR` | `10` | Work day start (24h) |
| `WORKDAY_END_HOUR` | `18` | Work day end (24h) |
| `WEEKEND_DAYS` | `5,6` | Weekend days (0=Mon, 6=Sun) |
| `HOLIDAY_DATES` | (empty) | Comma-separated ISO dates |
| `APP_DOMAIN` | From secrets | Primary domain |
| `FRONTEND_ORIGIN` | Auto-calculated | Frontend URL for CORS/emails |
| `EXTRA_ORIGINS` | (empty) | Additional CORS origins |
| `DEFAULT_USER_PASSWORD` | `password123` | Default password for new users |
| `EMAIL_NOTIFICATIONS_ENABLED` | `true` | Toggle email notifications |
| `DAILY_TASK_UPDATE_REMINDERS_ENABLED` | `true` | Toggle daily task update reminders |
| `DAILY_TASK_UPDATE_REMINDER_STATUSES` | `To Do,In Progress,Blocked,Reopen` | Statuses included in daily reminders |

### AWS Secrets Manager (`dev/SprintFlow`)

| Key | Purpose |
|-----|---------|
| `dbname` | PostgreSQL database name |
| `username` | Database username |
| `password` | Database password |
| `host` | Database host |
| `port` | Database port |
| `EMAIL_HOST` | SMTP server |
| `EMAIL_HOST_USER` | SMTP username |
| `EMAIL_HOST_PASSWORD` | SMTP password |
| `DEFAULT_FROM_EMAIL` | Sender email address |
| `APP_DOMAIN` | Application domain |
| `BACKEND_HOST` | Backend hostname for ALLOWED_HOSTS |
| `DEFAULT_CLOUD_FRONTEND` | CloudFront domain |

---

## 7. Deployment

### Backend (AWS Lambda via Zappa)

```bash
cd backend
source .venv/bin/activate        # or .venv\Scripts\Activate.ps1 on Windows

# Deploy/update
zappa update dev

# First-time deploy
zappa deploy dev

# View logs
zappa tail dev
```

**Zappa Configuration** (`zappa_settings.json`):
- Runtime: Python 3.12
- Region: `ap-south-1`
- S3 bucket: `zappa-z1cpgimsz` (deployment artifacts)
- Keep-warm: enabled
- Daily task update reminder: `cron(30 3 * * ? *)` (09:00 IST)
- Excludes: `boto3`, `botocore`, `s3transfer` (provided by Lambda runtime)

Daily task update reminders can also be run manually:

```bash
python manage.py send_task_update_reminders
python manage.py send_task_update_reminders --dry-run
python manage.py send_task_update_reminders --all-open
```

### Frontend (CloudFront + S3)

```bash
cd frontend

# Development build + deploy
npm run dev-build
npm run dev-deploy

# Invalidate CloudFront cache
aws cloudfront create-invalidation --distribution-id <ID> --paths "/*"
```

**Vite Configuration:**
- Dev server port: 8080
- API proxy: `/v1/api` → `http://127.0.0.1:8000`
- Build target: `esnext`
- Code splitting: vendor (React), query (TanStack), ui (Radix)
- Path alias: `@` → `src/`

### Local Development

```bash
# Terminal 1 — Backend
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver

# Terminal 2 — Frontend
cd frontend
npm install
npm run dev
```

Frontend at `http://localhost:8080`, API proxied to `http://localhost:8000`.

---

## 8. Dependencies

### Backend (Python)

| Package | Version | Purpose |
|---------|---------|---------|
| Django | 6.0 | Web framework |
| djangorestframework | 3.16.1 | REST API framework |
| django-cors-headers | 4.9.0 | CORS middleware |
| psycopg2-binary | 2.9.11 | PostgreSQL driver |
| boto3 | 1.42.19 | AWS SDK (S3, Secrets Manager) |
| zappa | 0.61.3 | Serverless deployment (Lambda) |
| python-slugify | 8.0.4 | Username slug generation |
| PyYAML | 6.0.3 | YAML parsing |
| requests | 2.32.5 | HTTP client |
| Werkzeug | 3.1.4 | WSGI utilities |

### Frontend (npm)

| Package | Version | Purpose |
|---------|---------|---------|
| react | 18.3.1 | UI framework |
| react-router-dom | 6.30.1 | Client-side routing |
| @tanstack/react-query | 5.83.0 | Server state management |
| @radix-ui/* | Various | UI primitives (30+ packages) |
| tailwindcss | 3.x | Utility-first CSS |
| vite | 6.x | Build tool + dev server |
| typescript | 5.x | Type safety |
| recharts | 2.15.4 | Charts and data visualization |
| react-hook-form | 7.61.1 | Form state management |
| zod | 3.25.76 | Schema validation |
| sonner | 1.7.4 | Toast notifications |
| date-fns | 3.6.0 | Date utilities |
| lucide-react | 0.462.0 | Icon library |
| class-variance-authority | 0.7.1 | Component variant utility |
| cmdk | 1.1.1 | Command palette |
| embla-carousel-react | 8.6.0 | Carousel component |
