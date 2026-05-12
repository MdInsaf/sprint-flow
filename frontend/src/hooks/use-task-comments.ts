import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { TaskComment } from '@/types';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';

export const taskCommentKeys = {
  all: ['task-comments'] as const,
  lists: (team?: string) => [...taskCommentKeys.all, 'list', team || 'all'] as const,
  byTask: (taskId: string, team?: string) =>
    [...taskCommentKeys.all, 'task', team || 'all', taskId] as const,
};

export function useTaskComments(taskId: string) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: taskCommentKeys.byTask(taskId, selectedTeam),
    queryFn: () =>
      apiRequest<TaskComment[]>(`/task-comments?taskId=${encodeURIComponent(taskId)}`),
    select: (comments) =>
      comments.sort((a, b) => new Date(a.created_date).getTime() - new Date(b.created_date).getTime()),
    enabled: !!taskId,
  });
}

export function useCreateTaskComment() {
  const queryClient = useQueryClient();
  const { selectedTeam } = useAuth();

  return useMutation({
    mutationFn: (comment: TaskComment) =>
      apiRequest<TaskComment>('/task-comments', {
        method: 'POST',
        body: JSON.stringify(comment),
      }),
    onSuccess: (comment) => {
      queryClient.invalidateQueries({ queryKey: taskCommentKeys.byTask(comment.task_id, selectedTeam) });
      toast.success('Comment added successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to add comment');
    },
  });
}
