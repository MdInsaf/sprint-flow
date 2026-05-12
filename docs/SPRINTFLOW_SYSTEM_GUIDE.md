# SprintFlow System Guide

This document explains how SprintFlow works end to end: what the product does, how data flows through the system, what each backend and frontend module is responsible for, how permissions are resolved, and what the key workflows are.

It is written against the current repository state in `backend/` and `frontend/`.

## 1. What SprintFlow Is

SprintFlow is a full-stack engineering execution system for:

- sprint planning
- task execution
- QA handoff and test tracking
- bug and change tracking
- blocker tracking
- workload visibility
- sprint summaries
- role and team administration
- comments, attachments, notifications, and audit logs

At a high level:

- the frontend is a React + Vite + TypeScript single-page app
- the backend is a Django + Django REST Framework API
- authentication is session-based using Django sessions and CSRF protection
- PostgreSQL is the primary database
- attachments are stored in S3 and served through presigned URLs
- email notifications are triggered for important workflow transitions

## 2. Core Product Concepts

### 2.1 Teams

SprintFlow is team-aware. The current implementation is centered around these common teams:

- `Developers`
- `R&D`
- `GRC`

Each sprint, task, summary, and user role is interpreted relative to a selected team.

### 2.2 Roles

The supported role labels in the frontend and backend are:

- `Manager`
- `Super Admin`
- `Spectator`
- `Developer`
- `Associate`
- `Security`
- `QA`

Important behavior:

- `Super Admin` is global and effectively bypasses normal team restrictions.
- `Manager` has write access to manager-level admin flows for the active team.
- `Spectator` can view manager pages for the active team but remains read-only.
- `QA` can access QA-specific views and workflows.
- `Developer`, `Associate`, and `Security` are execution roles with different team eligibility rules.

### 2.3 Multi-team roles

A single user can now hold different roles in different teams through `team_roles`.

Example:

```json
{
  "Developers": "Developer",
  "GRC": "Manager",
  "R&D": "Spectator"
}
```

This means:

- one account can work in multiple teams
- the active team controls the user's effective role
- the same person may be a manager in one team and a regular contributor in another

### 2.4 Selected team

The active team is sent from the frontend to the backend through `X-Selected-Team`.

The current UX rule is:

- users can switch teams only from `My Workspace`
- all other pages show the current team name as read-only context
- once the team changes in `My Workspace`, the app refreshes immediately so queries and permissions re-resolve cleanly

### 2.5 Sprints

A sprint belongs to one team and includes:

- a sprint name
- start and end dates
- optional goal
- optional holiday dates
- an `is_active` flag

SprintFlow uses business-day style calculations for some metrics and excludes:

- configured weekend days
- sprint holiday dates

### 2.6 Tasks

`Task` is the central work item model. It stores regular sprint work, additional work, backlog items, bugs, and changes.

Task types used by the app:

- `Sprint`
- `Additional`
- `Backlog`
- `Bug`
- `Change`

### 2.7 Task status and QA status

Two workflow tracks exist:

- development status: `To Do`, `In Progress`, `Blocked`, `Done`, `Reopen`, etc.
- QA status: `Ready to Test`, `Testing`, `Blocked`, `Rework`, `Fixing`, `Ready to Stage`

The QA fields are only meaningful for teams that use the QA workflow. GRC and R&D are now treated as bug/test-restricted teams and do not use the bug/test board flow.

## 3. High-Level Architecture

### 3.1 Frontend

The frontend lives in `frontend/src`.

Main responsibilities:

- login and session bootstrap
- selected-team management
- route guards by role and team
- board UIs
- manager dashboards and summaries
- team/role administration
- query caching and mutation handling

Key technologies:

- React
- React Router
- TanStack Query
- TypeScript
- Vite
- Tailwind + shadcn/ui

### 3.2 Backend

The backend lives in `backend/`.

Main responsibilities:

- session authentication and CSRF
- role and team resolution
- task/sprint CRUD
- summary and approval APIs
- comments and attachment handling
- audit logging
- email notifications

Key technologies:

- Django
- Django REST Framework
- PostgreSQL
- boto3 for AWS integration

### 3.3 Data flow

Typical request flow:

1. The frontend bootstraps the current user.
2. The frontend stores the active team locally.
3. Every API request includes `credentials: include`.
4. Every team-sensitive request includes `X-Selected-Team`.
5. The backend resolves the effective team and role from the request.
6. The backend filters or validates data based on that team-role combination.
7. Mutating requests may trigger audit logs, notifications, and recalculated fields.

### 3.4 Auth and session flow

SprintFlow uses Django session auth, not token auth.

The important implications are:

- login is a `POST` that creates a Django session
- authenticated API calls rely on the browser session cookie
- mutating requests require a valid CSRF token
- frontend code includes token refresh and retry logic for CSRF failures

## 4. Backend Module Reference

### 4.1 `backend/core/settings.py`

This is the central runtime configuration file.

Important responsibilities:

- loads environment overrides from `.env` and `.env.local`
- loads secrets from AWS Secrets Manager
- configures PostgreSQL
- configures session auth for DRF
- configures CORS and CSRF trusted origins
- configures cookie domain and secure/samesite behavior
- configures workday hours, weekends, and holidays
- configures SMTP for email notifications

Key operational notes:

- the current repo expects AWS Secrets Manager by default
- local development can be sensitive to host mismatches like `localhost` vs `127.0.0.1`
- Vite dev proxy is used locally so the frontend can talk to `/v1/api` without hardcoding a cross-origin URL

### 4.2 `backend/api/models.py`

This file defines the persistent data model.

#### `MemberProfile`

Purpose:

- stores application-specific user data on top of Django's auth user

Key fields:

- `user`: one-to-one link to Django user
- `role`: legacy/main role label
- `avatar`: optional avatar URL or path
- `team`: legacy/main team
- `team_roles`: JSON mapping of team name to role
- `leave_dates`: JSON list of full-day date strings and half-day leave objects

Why both `role`/`team` and `team_roles` exist:

- older parts of the system were built around a single role and team
- `team_roles` now carries the real multi-team access model
- helper functions merge the legacy fields into a single effective mapping

#### `Sprint`

Purpose:

- represents one sprint for one team

Key fields:

- `id`
- `sprint_name`
- `start_date`
- `end_date`
- `sprint_goal`
- `holiday_dates`
- `is_active`
- `team`

#### `Task`

Purpose:

- stores all work items, including bugs and changes

Key fields:

- `id`
- `title`
- `type`
- `sprint`
- `qa_sprint`
- `team`
- `module`
- `owner`
- `priority`
- `status`
- `qa_status`
- `qa_in_progress_date`
- `qa_actual_hours`
- `qa_fixing_in_progress_date`
- `qa_fixing_hours`
- `estimated_hours`
- `actual_hours`
- `blocked_hours`
- `blocker`
- `steps_to_reproduce`
- `test_reproduced`
- `blocker_date`
- `in_progress_date`
- `created_date`
- `closed_date`
- `description`

Important design note:

- one model powers multiple boards and workflows
- behavior depends heavily on `type`, `team`, `status`, `qa_status`, and `owner`

#### `Approval`

Purpose:

- stores approval metadata for additional work or other approval-required cases

Key fields:

- `task`
- `reason`
- `approved_by`
- `impact`
- `approved`

#### `SprintSummary`

Purpose:

- stores manager-entered or manager-reviewed sprint wrap-up data

Key fields:

- `sprint`
- `planned_tasks`
- `completed_tasks`
- `carry_forward`
- `additional_tasks`
- `bugs`
- `success_percentage`
- `what_went_well`
- `issues`
- `improvements`
- `completed_date`

#### `TaskComment`

Purpose:

- stores discussion history on a task

Key fields:

- `id`
- `task`
- `author`
- `content`
- `created_date`

#### `TaskAttachment`

Purpose:

- stores uploaded file metadata for a task

Key fields:

- `id`
- `task`
- `uploaded_by`
- `file_name`
- `file_size`
- `content_type`
- `s3_bucket`
- `s3_key`
- `created_date`

#### `AuditLog`

Purpose:

- stores a durable record of successful mutating API operations

Key fields:

- `id`
- `user`
- `action`
- `entity_type`
- `entity_id`
- `path`
- `method`
- `status_code`
- `ip_address`
- `user_agent`
- `metadata`
- `created_date`

### 4.3 `backend/api/team_access.py`

This file is the core of the multi-team role system.

Main responsibilities:

- normalize role labels
- merge legacy role/team with `team_roles`
- determine whether a profile is `Super Admin`
- compute the primary team for a profile
- resolve the role for a user in a given team
- determine whether a user has access to a team
- resolve the requested team from headers, query params, or request body

Important defaults:

- default team: `Developers`
- default role: `Developer`

This module is what lets the rest of the app answer questions like:

- "What role is this user in GRC?"
- "Can this user see R&D?"
- "Which team should be used if the request does not specify one?"

### 4.4 `backend/api/authentication.py`

This module provides `SessionMemberAuthentication`, which extends DRF session auth.

Its job is intentionally simple:

- bind DRF requests to Django session-authenticated users

The app is built primarily for browser-based internal usage, so session auth is enough for the current architecture.

### 4.5 `backend/api/permissions.py`

This file defines reusable permission classes.

Important classes:

- `IsManager`
  - write access only for managers or super admins in the requested team
- `IsManagerOrReadOnly`
  - reads allowed to authenticated users, writes restricted to managers
- `PublicReadManagerWrite`
  - public reads, manager-only writes
- `IsManagerOrSelf`
  - managers have full access, a user may update themself in limited contexts
- `IsOwnerOrManager`
  - managers and QA can access team-owned objects, task owners can access their own items
- `IsManagerViewer`
  - lets managers and spectators access manager dashboards

The file is important because permission is no longer just "what is the user's profile role?" It is "what is the user's role in the requested team?"

### 4.6 `backend/api/middleware.py`

This file contains two important middleware layers.

#### `NoCacheAuthMiddleware`

Purpose:

- controls caching behavior for API responses

Rules:

- auth-sensitive endpoints get `Cache-Control: no-store`
- general GET API responses get short private caching
- all API responses vary by `Cookie`

#### `AuditLogMiddleware`

Purpose:

- automatically record successful mutating API requests

Behavior:

- tracks `POST`, `PUT`, `PATCH`, and `DELETE`
- skips login, logout, csrf, and health endpoints
- extracts entity type and entity id from the URL or response data
- stores IP and user agent when available

This is how the audit trail is created without requiring each endpoint to manually write logs.

### 4.7 `backend/api/notifications.py`

This file encapsulates all email-notification logic.

Main responsibilities:

- normalize recipient emails
- determine whether notifications are enabled
- fetch emails by role and optional team
- build common task context for email bodies
- send workflow-specific emails

Email events currently include:

- assignment to a user
- ready to test
- needs fixing
- blocker added
- bug fixed
- generic status-changed notifications
- daily task update reminders for open active-sprint tasks

Because `get_role_emails()` is team-aware, QA notifications can target the QA users for the current team rather than every QA user in the entire system.

Daily task update reminders are sent by `backend/api/task_reminders.py`. The management command is:

```bash
python manage.py send_task_update_reminders
```

By default it sends one email per assignee for open tasks in active sprints. Use `--all-open` to include open tasks outside active sprints and `--dry-run` to inspect counts without sending email.

### 4.8 `backend/api/urls.py`

This file maps API routes.

Main endpoint families:

- health and CSRF
- auth
- current user
- team members and grant-access
- sprints and active sprint
- tasks and task detail
- attachments
- audit logs
- approvals
- sprint summaries
- task comments

Base path:

- `/v1/api`

### 4.9 `backend/api/views.py`

This is the largest and most important file in the backend. It currently acts as the main API service layer.

It contains:

- pagination helpers
- role and team helper functions
- task ID generators
- filename and attachment helpers
- S3 upload and presigned URL helpers
- time and elapsed-day calculations
- serialization helpers for users, tasks, attachments, and audit logs
- all API view functions

#### Important helper categories in `views.py`

##### Team and role helpers

Examples:

- `_is_manager`
- `_is_spectator`
- `_can_view_manager_data`
- `_request_team`
- `_user_has_team`
- `_task_team`
- `_has_full_task_edit_access`

These helpers centralize team-sensitive decisions and are used across the API.

##### Special team rules

Examples:

- `_is_grc_team`
- `_is_bug_test_restricted_team`

Current behavior:

- GRC and R&D are bug/test-restricted teams
- those teams cannot use the bug and test board workflow
- QA-only fields are suppressed or cleared for those teams

##### Task helpers

Examples:

- task ID normalization and generation
- comparison helpers for safe updates
- logic that determines whether a bug owner is allowed a limited status-only update

This is especially important because developers assigned to a bug can update only the bug status in the supported limited case, while managers and QA retain broader control.

##### Time calculation helpers

Examples:

- `compute_elapsed_days`
- `compute_actual_days`
- `compute_blocked_days`
- `compute_qa_days`
- `compute_qa_fixing_days`

These functions power the worked/blocker/fixing calculations that show up throughout the UI.

#### API view responsibilities in `views.py`

##### `health`

- lightweight health check endpoint

##### `team_members`

- list team members
- create new users
- serialize users with effective team-aware role data

##### `team_member_grant_access`

- grant access to an existing user by email
- add or update the role for the selected team
- return a "No user available" style error when the email does not exist

##### `team_member_detail`

- update or delete a team member
- modify role/team mappings and leave dates

##### `auth_login`

- validate credentials
- create a session
- return sanitized user data

##### `auth_logout`

- destroy the current session

##### `me`

- return the current authenticated user with effective role and team info

##### `csrf_token`

- issue a current CSRF token for the frontend

##### `change_password`

- allow authenticated users to change password

##### `request_password_reset`

- initiate password reset flow

##### `reset_password`

- complete reset using the tokenized reset link

##### `sprints_view`

- list or create sprints
- enforce manager-level write access
- scope data to the requested team

##### `active_sprint`

- return the current active sprint for the selected team

##### `sprint_detail`

- update sprint details
- set active sprint state

##### `tasks_view`

- list tasks with team-aware filtering
- create tasks
- validate task type restrictions
- process attachments
- apply QA workflow rules

##### `task_detail`

- retrieve, update, or delete a single task
- enforce owner/manager/QA logic
- support limited bug-owner status updates
- update time-related fields as statuses change
- trigger emails for important workflow changes

##### `attachment_detail`

- fetch or delete a task attachment
- returns presigned access information where appropriate

##### `audit_logs_view`

- return paginated audit history

##### `approvals_view`

- list, create, or update approval records

##### `sprint_summaries_view`

- list or save sprint summary data

##### `sprint_summary_detail`

- fetch a specific sprint summary

##### `task_comments_view`

- list and create task comments

### 4.10 `backend/api/migrations/`

The migration history shows the system's evolution.

Examples of major capability additions:

- task reproduce fields
- attachments
- in-progress tracking
- blocked hours
- sprint holidays
- QA time fields
- team fields
- audit logs
- task QA sprint support
- member multi-team role support and task team support

The current multi-team role migration sits at:

- `backend/api/migrations/0021_memberprofile_team_roles_task_team.py`

## 5. API Surface Summary

The main API families are:

- `GET /health`
- `GET /csrf`
- `POST /auth/login`
- `POST /auth/logout`
- `GET /me`
- `POST /auth/change-password`
- `POST /auth/request-password-reset`
- `POST /auth/reset-password`
- `GET/POST /team-members`
- `POST /team-members/grant-access`
- `PUT/DELETE /team-members/:member_id`
- `GET/POST /sprints`
- `GET /active-sprint`
- `PUT /sprints/:sprint_id`
- `GET/POST /tasks`
- `GET/PUT/DELETE /tasks/:task_id`
- `GET/DELETE /attachments/:attachment_id`
- `GET/POST /audit-logs`
- `GET/POST /approvals`
- `GET/POST /sprint-summaries`
- `GET /sprint-summaries/:sprint_id`
- `GET/POST /task-comments`

All authenticated, team-sensitive requests should be thought of as:

- session-bound
- CSRF-protected
- selected-team aware

## 6. Frontend Module Reference

### 6.1 App shell and bootstrapping

#### `frontend/src/main.tsx`

Bootstraps the React app.

#### `frontend/src/App.tsx`

This is the route registry and the main route-guard layer.

Important route guards:

- `ProtectedRoute`
- `ManagerRoute`
- `QaRoute`
- `GrcRestrictedRoute`
- `GrcQaRoute`

Despite the historical names, the "GRC restricted" logic now also covers R&D for bug/test pages.

Registered routes include:

- `/dashboard`
- `/board`
- `/tasks`
- `/bugs`
- `/test-board`
- `/test-summary`
- `/bug-summary`
- `/account`
- `/workspace`
- `/backlog-summary`
- `/additional-work`
- `/blockers`
- `/workload`
- `/users`
- `/audit-logs`
- `/summary`

### 6.2 Auth and identity

#### `frontend/src/context/AuthContext.tsx`

This is the frontend identity brain.

Main responsibilities:

- fetch the current user
- compute effective role from selected team
- expose booleans like `isManager`, `isSpectator`, and `isQA`
- expose `canViewManagerPages` and `canViewQaPages`
- keep selected team in sync with local storage
- ensure accessible teams reflect `team_roles`

This context is the frontend equivalent of the backend `team_access.py` logic.

#### `frontend/src/lib/selected-team.ts`

Stores the active team in localStorage under a stable key.

This is what preserves the team selection across reloads.

### 6.3 API client and CSRF

#### `frontend/src/lib/api-base.ts`

Computes the API base URL.

Behavior:

- local dev uses relative `/v1/api` when Vite proxy is active
- production on `sprint-flow.*` can derive the matching `sprint-flow-api.*` origin
- explicit `VITE_API_URL` can override this

#### `frontend/src/lib/api-client.ts`

This is the shared fetch wrapper used by the hooks/data layer.

Responsibilities:

- include cookies on every request
- add `X-Selected-Team`
- attach CSRF headers for mutating requests
- parse API errors
- retry once on CSRF-specific failures after refreshing the token

#### `frontend/src/lib/csrf.ts`

Centralizes CSRF token fetching, caching, and refresh/retry behavior so different request paths do not drift out of sync.

#### `frontend/src/lib/store.ts`

This file still contains important bootstrap and account helpers, including:

- current-user fetch
- login/logout support
- leave-date update
- some legacy normalization logic

It is still relevant even though TanStack Query handles most application data fetching.

#### `frontend/src/lib/query-client.ts`

Defines the global QueryClient:

- 2-minute default stale time
- 10-minute cache retention
- retries for queries and mutations
- default mutation error toast

### 6.4 Team selection

#### `frontend/src/hooks/use-team-selection.ts`

Builds the list of available teams for the current user.

Behavior:

- regular users only see teams they actually belong to
- super admins can see a union of default teams, teams found in members, and teams found in sprints

#### `frontend/src/components/TeamSelect.tsx`

This component implements the current UX rule:

- interactive only on `/workspace`
- read-only team display everywhere else

That means the same component is used both as a switcher and as a team badge.

### 6.5 Hooks layer

The hooks in `frontend/src/hooks` are the typed frontend data access layer.

#### `use-sprints.ts`

- fetch sprint lists
- fetch active sprint
- create and update sprints

#### `use-tasks.ts`

- fetch task lists and pages
- fetch by sprint
- fetch by QA sprint
- create, update, and delete tasks
- invalidate task caches correctly per team

#### `use-team-members.ts`

- fetch and project team member data for the active team
- create users
- update users
- delete users
- grant existing-user access by email

#### `use-approvals.ts`

- manage approval data for tasks

#### `use-sprint-summaries.ts`

- fetch and update sprint summary data

#### `use-audit-logs.ts`

- fetch paginated audit data

#### `use-task-comments.ts`

- fetch and create task comments

#### Utility hooks

Other hooks support UX and performance:

- `use-debounce`
- `use-mobile`
- `use-persisted-page-state`
- `use-prefetch`
- `use-smart-polling`
- `use-toast`

### 6.6 Layout and reusable components

#### `frontend/src/components/layout/AppLayout.tsx`

This is the main shell around the app.

Responsibilities:

- render sidebar navigation
- filter nav items by role and team
- display the active team name in the header
- hide bug/test pages for restricted teams like GRC and R&D

#### Task-related reusable components

- `TaskDetailsDialog.tsx`
  - detailed task view and edit surface
- `TaskCommentsDialog.tsx`
  - comment thread UI
- `QuickAddTaskDialog.tsx`
  - fast creation flow from board contexts
- `KeyboardDraggable.tsx`
  - accessibility helper for board interactions
- `CreateSprintDialog.tsx`
  - sprint creation dialog
- `CompleteSprintDialog.tsx`
  - sprint completion flow
- `FilterSheet.tsx`
  - shared filter UI

#### UI primitives

`frontend/src/components/ui/` contains the shadcn/Radix-style primitives used across the app, such as:

- dialogs
- selects
- buttons
- badges
- cards
- tables
- scroll areas
- sidebars
- calendars
- pagination

## 7. Frontend Page-by-Page Guide

### 7.1 `Dashboard.tsx`

Audience:

- managers and other manager-view roles

Purpose:

- active sprint overview
- delivery health
- completion trends
- additional-work impact
- high-level sprint control actions

### 7.2 `SprintBoard.tsx`

Purpose:

- primary execution board for core work

Main work types:

- `Sprint`
- `Additional`
- `Backlog`

Typical usage:

- move cards between workflow columns
- open details and comments
- create work quickly
- filter/search

### 7.3 `TaskManagement.tsx`

Purpose:

- table-based management view of tasks

It is useful for:

- bulk visibility
- create/edit in form form
- sorting/filtering
- managing non-board work

Current special behavior:

- for GRC and R&D, bug/change items are hidden from this view
- creation options are restricted to the core task types

### 7.4 `TestBoard.tsx`

Purpose:

- QA workflow board for testable work

Common columns:

- `Ready to Test`
- `Testing`
- `Blocked`
- `Rework`
- `Fixing`
- `Ready to Stage`

Current restriction:

- hidden and route-blocked for GRC and R&D

### 7.5 `TestSummary.tsx`

Purpose:

- summarize QA/test activity for a sprint or selection

Current restriction:

- hidden and route-blocked for GRC and R&D

### 7.6 `BugBoard.tsx`

Purpose:

- manage bugs and changes

Typical permissions:

- managers and QA retain full control
- developers assigned to a bug can perform limited status-only updates where allowed by the backend

Current restriction:

- hidden and route-blocked for GRC and R&D

### 7.7 `BugSummary.tsx`

Purpose:

- reporting view for bugs and changes

Current behavior:

- shows the full filtered set
- sorts newest first
- includes pagination and scrollable results

Current restriction:

- hidden and route-blocked for GRC and R&D

### 7.8 `AdditionalWork.tsx`

Purpose:

- manager view of additional work
- approval impact and capacity analysis

### 7.9 `Blockers.tsx`

Purpose:

- show blocked work
- show blocker reasons and time at risk

### 7.10 `BacklogSummary.tsx`

Purpose:

- manager-friendly backlog overview and drilldown

### 7.11 `TeamWorkload.tsx`

Purpose:

- compare workload across the team
- surface overload and distribution problems

### 7.12 `MyWorkspace.tsx`

Purpose:

- personal workspace view for the logged-in user

Important recent behavior:

- this is now the only page where team switching is interactive
- changing team triggers an immediate page reload
- users without workload data, including spectators, still see the team switcher and leave-date editor

This page also computes:

- personal workload
- assigned task mix
- QA effort
- previous sprint comparison
- leave-date management with full-day and half-day session options

### 7.13 `Users.tsx`

Purpose:

- team and role administration

Key features:

- create a new user
- choose the role for a team
- update role/team
- edit leave dates, including full-day and half-day morning/afternoon leave
- remove access
- grant an existing user access to the selected team by entering email and a role

Special rules enforced in the UI:

- only super admins can grant `Super Admin`
- `Associate` is limited to `R&D` and `GRC`
- `Security` is limited to `GRC`
- spectators can view but not edit

### 7.14 `SprintSummary.tsx`

Purpose:

- create or review sprint-level retrospective and performance data
- compare planned vs completed vs carry-forward
- export and reporting support

### 7.15 `AuditLogs.tsx`

Purpose:

- searchable paginated audit history

### 7.16 `Account.tsx`

Purpose:

- password change for the current user

### 7.17 Auth recovery pages

- `Login.tsx`
- `ForgotPassword.tsx`
- `ResetPassword.tsx`

These pages support sign-in and reset flows.

## 8. Permission Model in Practice

SprintFlow permission is the combination of:

- current authenticated user
- selected team
- effective role in that team
- object ownership in some cases
- special team rules for GRC and R&D

### 8.1 Manager-capable roles

For manager pages:

- `Manager`
- `Super Admin`
- `Spectator` for read-only viewing

### 8.2 QA-capable role

- `QA`

### 8.3 Spectator

Spectator is intentionally near-manager visibility with contributor-level edit restrictions removed.

Spectators can:

- access manager views that are marked as viewer-safe
- switch teams from `My Workspace`
- inspect team data

Spectators cannot:

- create or update team members
- create or modify tasks in write-protected flows
- use destructive manager actions

### 8.4 Ownership exceptions

Ownership matters in task editing.

Example:

- a task owner may be allowed some updates even if they are not a manager
- for bugs, a developer assignee can be granted a limited status-only update path

### 8.5 Super Admin

Super admin behavior is special:

- effective role resolves to `Super Admin`
- team access is not constrained by normal membership checks
- team selection can span the broader available team list

## 9. Special Team Rules

### 9.1 GRC and R&D bug/test restriction

Current rule:

- GRC and R&D do not use the bug board and test board functionality

Practical effect:

- bug/test routes are blocked in the frontend
- nav links are hidden
- task creation is blocked for `Bug` and `Change` in those teams
- QA workflow fields are cleared or hidden for those teams
- task detail views suppress QA-only rows there

### 9.2 Team switching rule

Current rule:

- team switching happens only in `My Workspace`

Practical effect:

- other pages always display the active team name
- users cannot silently change team context from a manager or board screen
- the app refreshes immediately on team switch to avoid mixed-cache or mixed-context behavior

## 10. Core Workflow Walkthroughs

### 10.1 Login and session bootstrap

1. User opens the frontend.
2. The frontend checks the current session via `me`.
3. If not authenticated, the user submits login credentials.
4. The backend creates a Django session.
5. The frontend stores the returned user and resolves accessible teams.
6. The selected team is loaded from local storage or defaulted from the user profile.

### 10.2 Switching teams

1. User opens `My Workspace`.
2. The team selector is interactive only there.
3. The new team is persisted in local storage.
4. The page forces a reload.
5. Queries refetch with the new `X-Selected-Team`.
6. The backend resolves a new effective role and dataset for that team.

### 10.3 Creating a sprint

1. A manager opens the dashboard or sprint management flow.
2. The sprint is created for the currently active team.
3. Active sprint calculations and sprint-based task views start using it.

### 10.4 Creating a task

1. User creates a task through the board or task management page.
2. Frontend sends the payload with `X-Selected-Team`.
3. Backend validates type and permission rules.
4. Backend generates or normalizes the task ID.
5. Task is stored under the selected team.
6. Related lists refetch through query invalidation.

### 10.5 Moving work through execution

1. A card or task moves between statuses.
2. Backend updates time-related fields like in-progress or blocked tracking.
3. If the transition implies notification or QA follow-up, backend sends the matching emails.
4. Audit middleware records the successful mutation.

### 10.6 QA flow

For teams that support QA board behavior:

1. A task reaches `Ready to Test`.
2. QA users are notified.
3. QA updates `qa_status` through the test workflow.
4. If the task needs fixes, the owner is notified.
5. Fixing time and QA testing time are tracked separately.

### 10.7 Bug flow

For teams that support bug behavior:

1. Managers or QA create bug/change items.
2. Assignee receives notification.
3. The bug progresses through status and possibly QA states.
4. Limited assignee status updates are allowed in the supported path.
5. QA gets notified when a bug is fixed.

### 10.8 Additional work approval flow

1. Additional work is created or flagged.
2. Approval metadata is stored in `Approval`.
3. Managers can review reason, impact, and approval status.
4. Additional work appears in reporting and workload views.

### 10.9 Existing-user access grant flow

1. A manager opens `Team & Roles`.
2. Enters an existing email and chooses a role.
3. Frontend calls `/team-members/grant-access`.
4. Backend finds the existing user.
5. Backend updates that user's `team_roles` for the selected team.
6. If no account matches, backend returns a no-user-available style error.

### 10.10 Comments and attachments

1. A user opens a task.
2. Comments are fetched and created through `/task-comments`.
3. Attachments are uploaded and stored in S3.
4. The backend returns metadata and presigned access information.

### 10.11 Sprint summary flow

1. Manager opens the summary page.
2. Sprint-level metrics and narrative fields are reviewed or edited.
3. Summary data is stored in `SprintSummary`.
4. Summary pages can also influence active sprint selection where supported.

### 10.12 Audit log flow

1. A mutating API request succeeds.
2. `AuditLogMiddleware` extracts the action and entity identity.
3. A new `AuditLog` row is stored.
4. Managers can later search or review this in the Audit Logs page.

## 11. Time Tracking and Calculation Rules

SprintFlow tracks work effort in day-like numeric units in the backend model, and the frontend converts or displays them in hours where needed.

Important tracked values:

- `estimated_hours`
- `actual_hours`
- `blocked_hours`
- `qa_actual_hours`
- `qa_fixing_hours`

Calculation helpers in `views.py` account for:

- working-day windows
- weekend exclusion
- sprint holiday exclusion
- status transition timestamps

Frontend workload views convert and present those values for:

- total work
- blocked time
- QA testing time
- QA fixing time
- weekly average and overload

## 12. Task ID Rules

Task IDs are generated with type-specific prefixes:

- `Sprint` -> `SP-###`
- `Additional` -> `ADD-###`
- `Bug` -> `BUG-###`
- `Change` -> `CHG-###`

The numeric segment grows as needed beyond 3 digits.

This keeps IDs readable and immediately identifies the work-item class.

## 13. Notification Rules

Notification triggers include:

- assignment
- ready to test
- needs fixing
- blocker added
- bug fixed
- general status change

Notification targeting is role-aware and can also be team-aware, especially for QA recipient lookup.

## 14. Local Development and Deployment Notes

### 14.1 Local frontend/backend pairing

Recommended local pattern:

- backend on `127.0.0.1:8000`
- frontend dev server on `localhost:8080`
- frontend requests `/v1/api` through the Vite proxy

Why this matters:

- session cookies and CSRF are sensitive to host mismatches
- mixing `localhost` and `127.0.0.1` can cause "authentication credentials were not provided" or CSRF issues

### 14.2 Vite proxy

`frontend/vite.config.ts` proxies:

- `/v1/api` -> `http://127.0.0.1:8000`

This keeps local development simpler and avoids unnecessary browser cross-origin issues.

### 14.3 AWS dependency

The current backend settings are wired to load secrets from AWS Secrets Manager.

Practical consequence:

- local `manage.py` operations may fail if the expected AWS profile or secret is unavailable

### 14.4 Storage and email

Production-style capabilities depend on:

- PostgreSQL
- S3 for attachments
- SMTP for email notifications

### 14.5 Deployment

The repo also includes:

- `backend/zappa_settings.json`

which indicates an AWS Lambda/Zappa deployment path exists or has existed for the backend.

## 15. Repository Map

### 15.1 Backend

Important backend files:

- `backend/core/settings.py`
- `backend/core/urls.py`
- `backend/api/models.py`
- `backend/api/team_access.py`
- `backend/api/authentication.py`
- `backend/api/permissions.py`
- `backend/api/middleware.py`
- `backend/api/notifications.py`
- `backend/api/task_reminders.py`
- `backend/api/management/commands/send_task_update_reminders.py`
- `backend/api/views.py`
- `backend/api/urls.py`
- `backend/api/tests.py`
- `backend/api/migrations/*`

### 15.2 Frontend

Important frontend areas:

- `frontend/src/App.tsx`
- `frontend/src/context/*`
- `frontend/src/lib/*`
- `frontend/src/hooks/*`
- `frontend/src/pages/*`
- `frontend/src/components/*`
- `frontend/src/components/ui/*`
- `frontend/vite.config.ts`

## 16. Practical Mental Model

The simplest accurate way to think about SprintFlow is:

- one app
- one core task model
- many views over the same work system
- every important decision is filtered through team + role + ownership

If you want to understand most behavior, ask these questions in order:

1. Which team is active?
2. What is the user's effective role in that team?
3. Is this a core task, additional task, backlog item, bug, or change?
4. Does this team support the bug/test workflow?
5. Is the user a manager, QA, spectator, or the owner?
6. Does the action mutate data, require CSRF, or trigger notifications?

That sequence explains the majority of SprintFlow behavior.

## 17. Recommended Next Documentation Additions

If the team wants even deeper documentation later, the next most useful additions would be:

- sequence diagrams for login, task update, and team switch
- a field-by-field API request/response reference
- database migration commentary by release
- screenshots for each page
- deployment runbooks for local, staging, and production
