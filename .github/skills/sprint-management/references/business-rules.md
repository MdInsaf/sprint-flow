# SprintFlow Business Rules & Constraints

## Sprint Rules

1. **One active sprint per team** — Setting `is_active=true` auto-deactivates other sprints in the same team
2. **Sprint team is immutable** — Cannot change a sprint's team after creation
3. **Only managers create/edit sprints** — `IsManager` permission required
4. **Sprint deletion nulls task references** — Tasks keep their data but lose `sprint` FK

## Task Rules

### Type Restrictions
- **GRC and R&D teams** cannot create Bug or Change type tasks
- Task type determines ID prefix: Sprint→SP, Additional→ADD, Backlog→BLG, Bug→BUG, Change→CHG

### Status Transitions & Auto-Fields
| Transition | Auto-set fields |
|-----------|----------------|
| → In Progress | `in_progress_date = now` |
| → Blocked | `blocker_date = now` |
| → Done | `closed_date = now`, `actual_hours` calculated, `qa_status = Ready to Test` (non-GRC/R&D) |
| → Fixed | `closed_date = now` |
| → Closed | `closed_date = now` |
| Blocked → any | `blocked_hours` calculated from `blocker_date` |

### QA Workflow (Developers team only)
| Transition | Auto-set fields |
|-----------|----------------|
| → Testing | `qa_in_progress_date = now` |
| → Fixing | `qa_fixing_in_progress_date = now` |
| Testing → other | `qa_actual_hours` calculated from `qa_in_progress_date` |
| Fixing → other | `qa_fixing_hours` calculated from `qa_fixing_in_progress_date` |

### Time Calculation
- Uses workday hours (default 10:00–18:00, 8h/day)
- Excludes weekends (Saturday, Sunday)
- Excludes sprint holiday_dates
- Stored as hours (float)

### Bug Owner Restrictions
- Non-manager bug owners can **only** update `status` and `closed_date`
- Cannot change title, description, priority, or other fields

## Team & Role Rules

### Team Membership
- Users belong to teams via `MemberProfile.team` (primary) and `team_roles` (multi-team)
- Non-super-admins can only access data from teams they belong to
- Super Admins bypass all team restrictions

### Role Constraints
| Role | Allowed Teams |
|------|--------------|
| Developer | Any |
| Manager | Any |
| QA | Any |
| Super Admin | Any (bypasses team check) |
| Spectator | Any |
| Associate | R&D, GRC only |
| Security | GRC only |

### Role Resolution
- `normalized_role_for_user(user, team)` checks `team_roles` dict first, falls back to `role` field
- Roles normalized to lowercase for comparison
- `_is_manager()` returns True for Manager and Super Admin

### Manager Capabilities
- Create/edit/delete sprints
- Create/edit users in their team
- Full task edit access in their team
- Access dashboard, audit logs, approval management

### Spectator Capabilities
- Read-only access to manager pages (Dashboard, Blockers, Workload, etc.)
- Cannot create, edit, or delete any entity
- Cannot access QA boards

## Email Notification Triggers

| Event | Recipients |
|-------|-----------|
| Task assigned to user | Assigned user |
| Blocker added | Task owner |
| Task done (Ready to Test) | QA users in team |
| QA sends to Rework | Task owner |
| Bug marked Fixed | QA users in team |
| Status changed | Context-dependent |

Emails are team-scoped: `get_role_emails(role, team)` fetches only users with that role in that specific team.

## Special Team Behaviors

### GRC Team
- QA workflow disabled (`qa_status` always null)
- Cannot create Bug or Change tasks
- Test Board, Bug Board, Test Summary pages hidden
- Supports Associate and Security roles

### R&D Team
- QA workflow disabled
- Cannot create Bug or Change tasks
- Bug/Test boards hidden
- Supports Associate role

### Developers Team (default)
- Full feature set: all task types, QA workflow, all boards
- All roles available

## Access Control Quick Reference

### Task Access
- `_can_access_task(user, task)` — View if: same team (manager/QA/spectator/super) OR task owner
- `_can_modify_task(user, task)` — Edit if: same team (manager/QA/super) OR task owner
- `_has_full_task_edit_access(user, team)` — Full edit if: manager/super/QA, NOT spectator

### API Team Filtering
- Every authenticated request includes `X-Selected-Team` header
- Backend resolves via `requested_team(request)` → checks header, query param, body
- List endpoints filter by resolved team
- Super Admins with no team selected see all data

## Audit & Security

- All POST/PUT/PATCH/DELETE requests auto-logged by `AuditLogMiddleware`
- Audit logs are immutable — no update/delete endpoint
- Login, logout, csrf, and health endpoints are excluded from logging
- Audit log access restricted to Manager+ roles
- Non-super-admin audit logs filtered to user's team
