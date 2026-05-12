import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { appendPaginationParams, extractResults, getNextPageParam, PaginatedResponse } from '@/lib/pagination';
import { Sprint } from '@/types';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';

export const sprintKeys = {
  all: ['sprints'] as const,
  lists: (team?: string) => [...sprintKeys.all, 'list', team || 'all'] as const,
  page: (page: number, pageSize: number, team?: string) =>
    [...sprintKeys.all, 'page', team || 'all', page, pageSize] as const,
  infinite: (pageSize: number, team?: string) =>
    [...sprintKeys.all, 'infinite', team || 'all', pageSize] as const,
  details: (team?: string) => [...sprintKeys.all, 'detail', team || 'all'] as const,
  detail: (id: string, team?: string) => [...sprintKeys.details(team), id] as const,
  active: (team?: string) => [...sprintKeys.all, 'active', team] as const,
};

export function useSprints() {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: sprintKeys.lists(selectedTeam),
    queryFn: () => apiRequest<Sprint[] | PaginatedResponse<Sprint>>('/sprints'),
    select: (data) => extractResults(data),
    staleTime: 60000, // 1 minute - sprints change less frequently
  });
}

export function useSprintsPage(page: number, pageSize = 50) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: sprintKeys.page(page, pageSize, selectedTeam),
    queryFn: () =>
      apiRequest<PaginatedResponse<Sprint>>(appendPaginationParams('/sprints', page, pageSize)),
  });
}

export function useSprintsInfinite(pageSize = 50) {
  const { selectedTeam } = useAuth();
  return useInfiniteQuery({
    queryKey: sprintKeys.infinite(pageSize, selectedTeam),
    queryFn: ({ pageParam = 1 }) =>
      apiRequest<PaginatedResponse<Sprint>>(appendPaginationParams('/sprints', pageParam, pageSize)),
    initialPageParam: 1,
    getNextPageParam,
  });
}

export function useSprint(sprintId: string) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: sprintKeys.detail(sprintId, selectedTeam),
    queryFn: () => apiRequest<Sprint>(`/sprints/${sprintId}`),
    enabled: !!sprintId,
  });
}

export function useActiveSprint(team?: string) {
  const { selectedTeam } = useAuth();
  const queryTeam = team || selectedTeam;
  return useQuery({
    queryKey: sprintKeys.active(queryTeam),
    queryFn: () =>
      apiRequest<Sprint>('/active-sprint', {
        headers: queryTeam ? { 'X-Selected-Team': queryTeam } : undefined,
      }),
    select: (sprint) => {
      if (!queryTeam) return sprint;
      return sprint && (sprint.team || 'Developers') === queryTeam ? sprint : null;
    },
  });
}

export function useCreateSprint() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sprint: Sprint) =>
      apiRequest<Sprint>('/sprints', {
        method: 'POST',
        body: JSON.stringify(sprint),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: sprintKeys.all });
      toast.success('Sprint created successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to create sprint');
    },
  });
}

export function useUpdateSprint() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (sprint: Sprint) =>
      apiRequest<Sprint>(`/sprints/${sprint.id}`, {
        method: 'PUT',
        body: JSON.stringify(sprint),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: sprintKeys.all });
      toast.success('Sprint updated successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to update sprint');
    },
  });
}
