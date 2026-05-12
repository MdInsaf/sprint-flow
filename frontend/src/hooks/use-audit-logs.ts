import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { appendPaginationParams, getNextPageParam, PaginatedResponse } from '@/lib/pagination';
import { AuditLog } from '@/types';
import { useSmartPolling } from './use-smart-polling';
import { useAuth } from '@/context/AuthContext';

export const auditLogKeys = {
  all: ['audit-logs'] as const,
  lists: (team?: string) => [...auditLogKeys.all, 'list', team || 'all'] as const,
  page: (page: number, pageSize: number, team?: string) =>
    [...auditLogKeys.all, 'page', team || 'all', page, pageSize] as const,
  infinite: (pageSize: number, team?: string) =>
    [...auditLogKeys.all, 'infinite', team || 'all', pageSize] as const,
};

export function useAuditLogsPage(page: number, pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 30000, idleInterval: 120000, inactiveInterval: false });
  return useQuery({
    queryKey: auditLogKeys.page(page, pageSize, selectedTeam),
    queryFn: () =>
      apiRequest<PaginatedResponse<AuditLog>>(appendPaginationParams('/audit-logs', page, pageSize)),
    refetchInterval,
  });
}

export function useAuditLogsInfinite(pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 30000, idleInterval: 120000, inactiveInterval: false });
  return useInfiniteQuery({
    queryKey: auditLogKeys.infinite(pageSize, selectedTeam),
    queryFn: ({ pageParam = 1 }) =>
      apiRequest<PaginatedResponse<AuditLog>>(appendPaginationParams('/audit-logs', pageParam, pageSize)),
    initialPageParam: 1,
    getNextPageParam,
    refetchInterval,
  });
}
