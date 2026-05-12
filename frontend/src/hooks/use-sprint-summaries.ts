import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { SprintSummary } from '@/types';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';

export const sprintSummaryKeys = {
  all: ['sprint-summaries'] as const,
  lists: (team?: string) => [...sprintSummaryKeys.all, 'list', team || 'all'] as const,
  details: (team?: string) => [...sprintSummaryKeys.all, 'detail', team || 'all'] as const,
  detail: (sprintId: string, team?: string) => [...sprintSummaryKeys.details(team), sprintId] as const,
};

export function useSprintSummaries() {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: sprintSummaryKeys.lists(selectedTeam),
    queryFn: () => apiRequest<SprintSummary[]>('/sprint-summaries'),
    staleTime: 60000, // 1 minute
  });
}

export function useSprintSummary(sprintId: string) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: sprintSummaryKeys.detail(sprintId, selectedTeam),
    queryFn: () => apiRequest<SprintSummary>(`/sprint-summaries/${sprintId}`),
    enabled: !!sprintId,
  });
}

export function useCreateOrUpdateSprintSummary() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (summary: SprintSummary) =>
      apiRequest<SprintSummary>('/sprint-summaries', {
        method: 'POST',
        body: JSON.stringify(summary),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: sprintSummaryKeys.all });
      toast.success('Sprint summary saved successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save sprint summary');
    },
  });
}
