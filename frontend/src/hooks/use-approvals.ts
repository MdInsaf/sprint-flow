import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { appendPaginationParams, extractResults, getNextPageParam, PaginatedResponse } from '@/lib/pagination';
import { AdditionalWorkApproval } from '@/types';
import { toast } from 'sonner';
import { useSmartPolling } from './use-smart-polling';
import { useAuth } from '@/context/AuthContext';

export const approvalKeys = {
  all: ['approvals'] as const,
  lists: (team?: string) => [...approvalKeys.all, 'list', team || 'all'] as const,
  page: (page: number, pageSize: number, team?: string) =>
    [...approvalKeys.all, 'page', team || 'all', page, pageSize] as const,
  infinite: (pageSize: number, team?: string) =>
    [...approvalKeys.all, 'infinite', team || 'all', pageSize] as const,
  byTask: (taskId: string, team?: string) =>
    [...approvalKeys.all, 'task', team || 'all', taskId] as const,
};

export function useApprovals() {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 30000, idleInterval: 120000, inactiveInterval: false });
  return useQuery({
    queryKey: approvalKeys.lists(selectedTeam),
    queryFn: () => apiRequest<AdditionalWorkApproval[] | PaginatedResponse<AdditionalWorkApproval>>('/approvals'),
    select: (data) => extractResults(data),
    staleTime: 30000,
    refetchInterval,
  });
}

export function useApprovalByTask(taskId: string) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: approvalKeys.byTask(taskId, selectedTeam),
    queryFn: () => apiRequest<AdditionalWorkApproval[] | PaginatedResponse<AdditionalWorkApproval>>('/approvals'),
    select: (data) => extractResults(data).find(a => a.task_id === taskId),
    enabled: !!taskId,
  });
}

export function useApprovalsPage(page: number, pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 30000, idleInterval: 120000, inactiveInterval: false });
  return useQuery({
    queryKey: approvalKeys.page(page, pageSize, selectedTeam),
    queryFn: () =>
      apiRequest<PaginatedResponse<AdditionalWorkApproval>>(appendPaginationParams('/approvals', page, pageSize)),
    refetchInterval,
  });
}

export function useApprovalsInfinite(pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 30000, idleInterval: 120000, inactiveInterval: false });
  return useInfiniteQuery({
    queryKey: approvalKeys.infinite(pageSize, selectedTeam),
    queryFn: ({ pageParam = 1 }) =>
      apiRequest<PaginatedResponse<AdditionalWorkApproval>>(
        appendPaginationParams('/approvals', pageParam, pageSize)
      ),
    initialPageParam: 1,
    getNextPageParam,
    refetchInterval,
  });
}

export function useCreateOrUpdateApproval() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (approval: AdditionalWorkApproval) =>
      apiRequest<AdditionalWorkApproval>('/approvals', {
        method: 'POST',
        body: JSON.stringify(approval),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: approvalKeys.all });
      toast.success('Approval saved successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to save approval');
    },
  });
}
