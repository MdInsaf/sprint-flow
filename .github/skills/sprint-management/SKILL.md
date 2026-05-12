---
name: sprint-management
description: "SprintFlow sprint management tool development. Use when: implementing features, fixing bugs, adding endpoints, creating migrations, extending teams/roles/permissions, debugging issues, or modifying task/sprint/QA workflows in the SprintFlow Django+React codebase."
argument-hint: "Describe what you want to build, fix, or change in SprintFlow"
---

# SprintFlow Development Skill

Full-stack development workflow for the SprintFlow sprint management tool — a Django 6.0 + React/TypeScript application with team-based access control, task lifecycle management, and QA workflows.

## When to Use

- Implement new features (endpoints, models, pages, hooks)
- Fix bugs across Django backend or React frontend
- Create or modify database migrations
- Extend the team/role/permission system
- Debug task status transitions, time calculations, or QA flow
- Add email notifications or audit logging

## Procedure

### 1. Understand the Request

Before writing code, determine which layers are affected:

- **Model change?** → Read [architecture.md](./references/architecture.md) for model definitions
- **API change?** → Read [patterns.md](./references/patterns.md) for endpoint conventions
- **Business rule?** → Read [business-rules.md](./references/business-rules.md) for constraints
- **Frontend change?** → Read [patterns.md](./references/patterns.md) for hook/page/component patterns

### 2. Check Business Rules

Before implementing, verify against [business-rules.md](./references/business-rules.md):

- Does the change respect team-scoped access control?
- Does it handle GRC/R&D restrictions (no Bug/Change types, no QA)?
- Does it enforce role-based permissions (Manager, QA, Spectator, etc.)?
- Are auto-calculated fields (actual_hours, blocked_hours) preserved?
- Will audit logging capture the mutation?

### 3. Implement Backend Changes

Follow the patterns in [patterns.md](./references/patterns.md):

1. **Model changes** → Add field to `backend/api/models.py`, create migration
2. **New endpoint** → Function-based view with `@api_view`, add permission class, register in `urls.py`
3. **Team filtering** → Use `requested_team(request)` from `team_access.py`
4. **Permissions** → Use existing classes from `permissions.py` or create new ones
5. **Serialization** → Manual dict construction (no DRF serializers)
6. **Notifications** → Add to `notifications.py`, call from views on relevant events

### 4. Implement Frontend Changes

1. **Types** → Update `frontend/src/types/index.ts`
2. **Hook** → Create/modify in `frontend/src/hooks/` following TanStack Query pattern
3. **Page** → Add component in `frontend/src/pages/`, register route in `App.tsx` with guard
4. **Components** → Use shadcn/ui, follow existing dialog/board/table patterns
5. **Team awareness** → `api-client.ts` auto-attaches `X-Selected-Team` header

### 5. Test & Validate

Follow the patterns in [testing.md](./references/testing.md):

- Run backend tests: `python manage.py test api`
- Check for migration conflicts: `python manage.py makemigrations --check`
- Write new tests for any added endpoint or business rule
- Verify team-scoped filtering for regular users and Super Admins
- Confirm permission checks match the role matrix
- Test GRC/R&D restrictions if the feature involves task types or QA

### 6. Deploy (if needed)

Follow the steps in [deployment.md](./references/deployment.md):

- **Backend**: `cd backend && zappa update dev`
- **Frontend**: `cd frontend && npm run dev-build && npm run dev-deploy`
- Invalidate CloudFront cache after frontend deploy

## Key Files

| Purpose | File |
|---------|------|
| Models | `backend/api/models.py` |
| Views/API | `backend/api/views.py` |
| URL routing | `backend/api/urls.py` |
| Permissions | `backend/api/permissions.py` |
| Team access | `backend/api/team_access.py` |
| Notifications | `backend/api/notifications.py` |
| Audit middleware | `backend/api/middleware.py` |
| Django settings | `backend/core/settings.py` |
| TS types | `frontend/src/types/index.ts` |
| API client | `frontend/src/lib/api-client.ts` |
| Auth context | `frontend/src/context/AuthContext.tsx` |
| Routes | `frontend/src/App.tsx` |
| Hooks | `frontend/src/hooks/` |
| Pages | `frontend/src/pages/` |

## References

- [Architecture & data model](./references/architecture.md)
- [Implementation patterns](./references/patterns.md)
- [Business rules & constraints](./references/business-rules.md)
- [Testing patterns & fixtures](./references/testing.md)
- [Deployment & infrastructure](./references/deployment.md)
