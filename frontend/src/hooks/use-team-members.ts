import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { appendPaginationParams, extractResults, getNextPageParam, PaginatedResponse } from '@/lib/pagination';
import { TeamMember } from '@/types';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { getRoleForTeam, hasTeamAccess } from '@/lib/team-roles';

export const teamMemberKeys = {
  all: ['team-members'] as const,
  lists: () => [...teamMemberKeys.all, 'list'] as const,
  page: (page: number, pageSize: number) => [...teamMemberKeys.all, 'page', page, pageSize] as const,
  infinite: (pageSize: number) => [...teamMemberKeys.all, 'infinite', pageSize] as const,
  details: () => [...teamMemberKeys.all, 'detail'] as const,
  detail: (id: string) => [...teamMemberKeys.details(), id] as const,
};

function projectMember(member: TeamMember, selectedTeam?: string) {
  if (!selectedTeam || !hasTeamAccess(member, selectedTeam)) {
    return member;
  }
  return {
    ...member,
    team: selectedTeam,
    role: getRoleForTeam(member, selectedTeam),
  };
}

function getErrorMessage(error: Error, fallback: string) {
  const raw = (error?.message || '').trim();
  if (!raw) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(raw) as { message?: string; detail?: string };
    return parsed.message || parsed.detail || raw;
  } catch {
    return raw;
  }
}

export function useTeamMembers() {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: [...teamMemberKeys.lists(), selectedTeam],
    queryFn: () => apiRequest<TeamMember[] | PaginatedResponse<TeamMember>>('/team-members'),
    select: (data) => extractResults(data).map((member) => projectMember(member, selectedTeam)),
    staleTime: 60000, // 1 minute - team members change less frequently
  });
}

export function useTeamMembersPage(page: number, pageSize = 50) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: [...teamMemberKeys.page(page, pageSize), selectedTeam],
    queryFn: () =>
      apiRequest<PaginatedResponse<TeamMember>>(appendPaginationParams('/team-members', page, pageSize)),
    select: (data) => ({
      ...data,
      results: (data.results || []).map((member) => projectMember(member, selectedTeam)),
    }),
  });
}

export function useTeamMembersInfinite(pageSize = 50) {
  const { selectedTeam } = useAuth();
  return useInfiniteQuery({
    queryKey: [...teamMemberKeys.infinite(pageSize), selectedTeam],
    queryFn: ({ pageParam = 1 }) =>
      apiRequest<PaginatedResponse<TeamMember>>(appendPaginationParams('/team-members', pageParam, pageSize)),
    initialPageParam: 1,
    getNextPageParam,
    select: (data) => ({
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        results: (page.results || []).map((member) => projectMember(member, selectedTeam)),
      })),
    }),
  });
}

export function useTeamMember(memberId: string) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: [...teamMemberKeys.detail(memberId), selectedTeam],
    queryFn: () => apiRequest<TeamMember>(`/team-members/${memberId}`),
    select: (member) => projectMember(member, selectedTeam),
    enabled: !!memberId,
  });
}

export function useCreateTeamMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (member: TeamMember & { password?: string }) =>
      apiRequest<TeamMember>('/team-members', {
        method: 'POST',
        skipErrorToast: true,
        body: JSON.stringify(member),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: teamMemberKeys.lists() });
      toast.success('Team member added successfully');
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error, 'Failed to add team member'));
    },
  });
}

export function useGrantExistingTeamMemberAccess() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: Pick<TeamMember, 'email' | 'role' | 'team'>) =>
      apiRequest<TeamMember>('/team-members/grant-access', {
        method: 'POST',
        skipErrorToast: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: teamMemberKeys.all });
      toast.success('User access granted successfully');
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error, 'Failed to grant access'));
    },
  });
}

export function useUpdateTeamMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (member: TeamMember & { password?: string }) =>
      apiRequest<TeamMember>(`/team-members/${member.id}`, {
        method: 'PUT',
        skipErrorToast: true,
        body: JSON.stringify(member),
      }),
    onSuccess: (updatedMember) => {
      queryClient.invalidateQueries({ queryKey: teamMemberKeys.lists() });
      queryClient.invalidateQueries({ queryKey: teamMemberKeys.detail(updatedMember.id) });
      toast.success('Team member updated successfully');
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error, 'Failed to update team member'));
    },
  });
}

export function useDeleteTeamMember() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (memberId: string) =>
      apiRequest<void>(`/team-members/${memberId}`, { method: 'DELETE', skipErrorToast: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: teamMemberKeys.lists() });
      toast.success('Team member removed successfully');
    },
    onError: (error: Error) => {
      toast.error(getErrorMessage(error, 'Failed to remove team member'));
    },
  });
}
