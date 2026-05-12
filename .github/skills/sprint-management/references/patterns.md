# SprintFlow Implementation Patterns

## Backend Patterns

### Adding a New Model Field

1. Add field to the model in `backend/api/models.py`
2. Create migration: `python manage.py makemigrations api`
3. Apply: `python manage.py migrate`
4. If backfill needed, create a data migration (see `0010_backfill_in_progress_date.py` for example)
5. Update serialization in views — fields are serialized manually (no DRF serializers)
6. Update frontend `types/index.ts` with the new field

### Adding a New API Endpoint

Views are **function-based** using `@api_view` decorator:

```python
@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated, YourPermission])
def your_view(request):
    team = requested_team(request)  # resolve team from X-Selected-Team header
    if request.method == "GET":
        # filter by team
        qs = YourModel.objects.filter(team=team)
        return Response([serialize(obj) for obj in qs])
    elif request.method == "POST":
        # validate, create, return
        ...
```

URL registration in `backend/api/urls.py`:
```python
path("your-endpoint", views.your_view, name="your_view"),
path("your-endpoint/<int:pk>", views.your_detail_view, name="your_detail_view"),
```

Root includes: `backend/core/urls.py` → `path("v1/api/", include("api.urls"))`

### Team-Aware Filtering Pattern

Every list endpoint must filter by the user's selected team:

```python
team = requested_team(request)  # from team_access.py
profile = MemberProfile.objects.get(user=request.user)

# Super admins see all if no team selected
if is_user_super_admin(request.user) and not team:
    qs = Model.objects.all()
else:
    qs = Model.objects.filter(team=team)
```

### Permission Pattern

Permission classes are in `backend/api/permissions.py`:
- `IsManager` — manager/super-admin write access
- `IsManagerOrReadOnly` — read: all auth; write: manager+
- `IsOwnerOrManager` — owner or manager/QA can modify
- `IsManagerViewer` — manager, spectator, super-admin can view

Role checks use `normalized_role_for_user(user, team)` from `team_access.py`.

### Serialization Pattern

No DRF serializers — manual dict construction:

```python
def serialize_task(task, include_attachments=False):
    data = {
        "id": task.id,
        "title": task.title,
        # ... all fields ...
    }
    if include_attachments:
        data["attachments"] = [serialize_attachment(a) for a in task.attachments.all()]
    return data
```

### Email Notification Pattern

Notifications are in `backend/api/notifications.py`:

```python
from api.notifications import send_assignment_email, send_blocker_email, ...

# In view logic after successful update:
if "owner_id" in data and data["owner_id"] != old_owner_id:
    send_assignment_email(task)
if task.status == "Blocked" and old_status != "Blocked":
    send_blocker_email(task)
```

### Migration Patterns

- Schema changes: auto-generated via `makemigrations`
- Data backfills: manual `RunPython` migration (see `0010_backfill_in_progress_date.py`)
- Merge conflicts: create empty merge migration (`0018_merge_*.py`)

## Frontend Patterns

### Adding a New Hook

Hooks follow TanStack Query conventions in `frontend/src/hooks/`:

```typescript
// use-your-entity.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';

export function useYourEntities(params?: { sprintId?: number }) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: ['your-entities', selectedTeam, params],
    queryFn: () => apiClient.get('/your-endpoint', { params }),
    staleTime: 2 * 60 * 1000,
  });
}

export function useCreateYourEntity() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateYourEntityInput) =>
      apiClient.post('/your-endpoint', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['your-entities'] });
    },
  });
}
```

### Adding a New Page

1. Create component in `frontend/src/pages/YourPage.tsx`
2. Add route in `frontend/src/App.tsx` with appropriate guard:
   - `<ProtectedRoute>` — any authenticated user
   - `<ManagerRoute>` — manager+ in selected team
   - `<QaRoute>` — QA role
   - `<GrcRestrictedRoute>` — blocked for GRC/R&D teams

### Team Header Pattern

The `api-client.ts` auto-attaches `X-Selected-Team` from `AuthContext.selectedTeam`:

```typescript
// Already handled by api-client.ts — no manual header needed in hooks
const response = await apiClient.get('/endpoint');
```

### Type Definitions

All types in `frontend/src/types/index.ts`. Follow existing naming:
- Interfaces for API responses: `Task`, `Sprint`, `TeamMember`
- Union types for enums: `TaskStatus`, `TaskType`, `UserRole`

### Component Patterns

- Dialogs: `TaskDetailsDialog.tsx`, `CreateSprintDialog.tsx` — shadcn Dialog
- Boards: Kanban columns with drag-and-drop
- Tables: `TaskManagement.tsx` — sortable/filterable table
- Filters: `FilterSheet.tsx` — slide-out filter panel
- Skeletons: `SprintBoardSkeleton.tsx` — loading states

### Toast Notifications

```typescript
import { useToast } from '@/hooks/use-toast';
const { toast } = useToast();
toast({ title: 'Success', description: 'Task created' });
toast({ title: 'Error', description: error.message, variant: 'destructive' });
```

## Debugging Patterns

### Backend Debugging

1. Check Django logs: `python manage.py runserver` output
2. Audit logs: `GET /v1/api/audit-logs` records all mutations
3. Common issues:
   - CSRF token expired → frontend retries once automatically
   - Team mismatch → check `X-Selected-Team` header vs user's teams
   - Permission denied → check role via `normalized_role_for_user(user, team)`

### Frontend Debugging

1. TanStack Query DevTools shows cache state
2. Check `X-Selected-Team` header in Network tab
3. Auth state in React DevTools → AuthContext
4. Common issues:
   - Stale data → check query invalidation after mutations
   - Missing team header → verify `selectedTeam` in AuthContext
   - Route guard blocking → check user's role in selected team

### Database Inspection

```bash
python manage.py shell
>>> from api.models import Task, Sprint, MemberProfile
>>> Task.objects.filter(sprint__team="Developers", status="Blocked").count()
>>> MemberProfile.objects.get(user__username="john").team_roles
```
