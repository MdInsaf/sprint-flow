import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import { apiRequest, uploadAttachmentsDirect, confirmAttachments } from '@/lib/api-client';
import { appendPaginationParams, extractResults, getNextPageParam, PaginatedResponse } from '@/lib/pagination';
import { Task } from '@/types';
import { toast } from 'sonner';
import { useSmartPolling } from './use-smart-polling';
import { useAuth } from '@/context/AuthContext';

// Query keys - centralized for cache invalidation
export const taskKeys = {
  all: ['tasks'] as const,
  lists: (team?: string) => [...taskKeys.all, 'list', team || 'all'] as const,
  list: (filters?: Record<string, unknown>, team?: string) => [...taskKeys.lists(team), filters] as const,
  page: (page: number, pageSize: number, team?: string) =>
    [...taskKeys.all, 'page', team || 'all', page, pageSize] as const,
  infinite: (pageSize: number, team?: string) =>
    [...taskKeys.all, 'infinite', team || 'all', pageSize] as const,
  details: (team?: string) => [...taskKeys.all, 'detail', team || 'all'] as const,
  detail: (id: string, team?: string) => [...taskKeys.details(team), id] as const,
  bySprint: (sprintId: string, team?: string) =>
    [...taskKeys.all, 'sprint', team || 'all', sprintId] as const,
  byQaSprint: (sprintId: string, team?: string) =>
    [...taskKeys.all, 'qa_sprint', team || 'all', sprintId] as const,
};

type TaskQueryValue = string | number | boolean | null | undefined;
type CreateTaskPayload = Omit<Task, 'id'> & { id?: string; attachments?: File[] };
type UpdateTaskPayload = Task & { attachments?: File[] };
type DeleteAttachmentPayload = { taskId: string; attachmentId: string };

function buildTasksPath(params?: Record<string, TaskQueryValue>): string {
  if (!params) return '/tasks';
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    query.set(key, String(value));
  });
  const queryString = query.toString();
  return queryString ? `/tasks?${queryString}` : '/tasks';
}

export function useTasks() {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 15000, idleInterval: 60000, inactiveInterval: false });
  return useQuery({
    queryKey: taskKeys.lists(selectedTeam),
    queryFn: () =>
      apiRequest<Task[] | PaginatedResponse<Task>>(
        buildTasksPath({ include_attachments: false })
      ),
    select: (data) => extractResults(data),
    staleTime: 30000,
    refetchInterval,
  });
}

export function useTasksBySprint(sprintId: string | null) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 15000, idleInterval: 60000, inactiveInterval: false });
  return useQuery({
    queryKey: taskKeys.bySprint(sprintId || '', selectedTeam),
    queryFn: () =>
      apiRequest<Task[] | PaginatedResponse<Task>>(
        buildTasksPath({
          sprint_id: sprintId,
          include_attachments: false,
        })
      ),
    select: (data) => extractResults(data),
    enabled: !!sprintId,
    refetchInterval,
  });
}

export function useTasksByQaSprint(sprintId: string | null) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 15000, idleInterval: 60000, inactiveInterval: false });
  return useQuery({
    queryKey: taskKeys.byQaSprint(sprintId || '', selectedTeam),
    queryFn: () =>
      apiRequest<Task[] | PaginatedResponse<Task>>(
        buildTasksPath({
          qa_sprint_id: sprintId,
          include_attachments: false,
        })
      ),
    select: (data) =>
      extractResults(data).filter(
        (t) => t.qa_sprint_id === sprintId && t.sprint_id !== sprintId
      ),
    enabled: !!sprintId,
    refetchInterval,
  });
}

export function useTasksPage(page: number, pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 15000, idleInterval: 60000, inactiveInterval: false });
  return useQuery({
    queryKey: taskKeys.page(page, pageSize, selectedTeam),
    queryFn: () =>
      apiRequest<PaginatedResponse<Task>>(
        appendPaginationParams(
          buildTasksPath({ include_attachments: false }),
          page,
          pageSize
        )
      ),
    refetchInterval,
  });
}

export function useTasksInfinite(pageSize = 50) {
  const { selectedTeam } = useAuth();
  const refetchInterval = useSmartPolling({ activeInterval: 15000, idleInterval: 60000, inactiveInterval: false });
  return useInfiniteQuery({
    queryKey: taskKeys.infinite(pageSize, selectedTeam),
    queryFn: ({ pageParam = 1 }) =>
      apiRequest<PaginatedResponse<Task>>(
        appendPaginationParams(
          buildTasksPath({ include_attachments: false }),
          pageParam,
          pageSize
        )
      ),
    initialPageParam: 1,
    getNextPageParam,
    refetchInterval,
  });
}

export function useTask(taskId: string, enabled = true) {
  const { selectedTeam } = useAuth();
  return useQuery({
    queryKey: taskKeys.detail(taskId, selectedTeam),
    queryFn: () => apiRequest<Task>(`/tasks/${taskId}`),
    enabled: !!taskId && enabled,
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (task: CreateTaskPayload) => {
      const { attachments, ...taskData } = task;

      // Create the task first (JSON only, no file blobs)
      const saved = await apiRequest<Task>('/tasks', {
        method: 'POST',
        body: JSON.stringify(taskData),
      });

      // Upload attachments directly to S3 via presigned URLs
      if (attachments?.length) {
        try {
          const uploaded = await uploadAttachmentsDirect(
            attachments,
            saved.id,
            saved.type
          );
          if (uploaded.length) {
            await confirmAttachments(saved.id, uploaded);
          }
        } catch (uploadErr) {
          // Task was created successfully but attachments failed — report
          // the partial success so the user can retry uploading later.
          console.error('Attachment upload failed after task creation:', uploadErr);
          toast.error(
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Attachments failed to upload. You can retry from the task details.'
          );
          return saved;
        }

        // Re-fetch to include attachment records
        try {
          return await apiRequest<Task>(`/tasks/${saved.id}`);
        } catch {
          return saved;
        }
      }
      return saved;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.all });
      toast.success('Task created successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to create task');
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  const { selectedTeam } = useAuth();

  return useMutation({
    mutationFn: async (task: UpdateTaskPayload) => {
      const { attachments, ...taskData } = task;

      // Upload attachments directly to S3 via presigned URLs
      if (attachments?.length) {
        try {
          const uploaded = await uploadAttachmentsDirect(
            attachments,
            task.id,
            task.type
          );
          if (uploaded.length) {
            await confirmAttachments(task.id, uploaded);
          }
        } catch (uploadErr) {
          // Attachment upload failed — still proceed with the task update
          // so other field changes aren't lost.
          console.error('Attachment upload failed during task update:', uploadErr);
          toast.error(
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Attachments failed to upload. You can retry from the task details.'
          );
        }
      }

      // Update the task (JSON only, no file blobs)
      return apiRequest<Task>(`/tasks/${task.id}`, {
        method: 'PUT',
        body: JSON.stringify(taskData),
      });
    },
    onMutate: async (updatedTask) => {
      // Cancel outgoing refetches
      await queryClient.cancelQueries({ queryKey: taskKeys.all });

      // Snapshot previous values
      const previousTask = queryClient.getQueryData<Task>(taskKeys.detail(updatedTask.id, selectedTeam));
      const previousList = queryClient.getQueryData<Task[]>(taskKeys.lists(selectedTeam));
      const previousSprintId = previousTask?.sprint_id ?? previousList?.find(t => t.id === updatedTask.id)?.sprint_id ?? null;
      const previousBySprint = previousSprintId
        ? queryClient.getQueryData<Task[]>(taskKeys.bySprint(previousSprintId, selectedTeam))
        : undefined;
      const nextBySprint = updatedTask.sprint_id
        ? queryClient.getQueryData<Task[]>(taskKeys.bySprint(updatedTask.sprint_id, selectedTeam))
        : undefined;

      const mergedTask: Task = {
        ...(previousTask || {}),
        ...updatedTask,
        attachments: updatedTask.attachments ?? previousTask?.attachments,
      };

      // Optimistically update detail
      queryClient.setQueryData(taskKeys.detail(updatedTask.id, selectedTeam), mergedTask);

      // Optimistically update list
      if (previousList) {
        const listUpdated = previousList.some(t => t.id === updatedTask.id)
          ? previousList.map(t =>
              t.id === updatedTask.id
                ? { ...t, ...mergedTask, attachments: mergedTask.attachments ?? t.attachments }
                : t
            )
          : [...previousList, mergedTask];
        queryClient.setQueryData(taskKeys.lists(selectedTeam), listUpdated);
      }

      // Optimistically update sprint-specific caches
      if (previousSprintId && previousSprintId !== updatedTask.sprint_id) {
        if (previousBySprint) {
          queryClient.setQueryData(
            taskKeys.bySprint(previousSprintId, selectedTeam),
            previousBySprint.filter(t => t.id !== updatedTask.id)
          );
        }
      }
      if (updatedTask.sprint_id) {
        const sprintId = updatedTask.sprint_id;
        const baseList = sprintId === previousSprintId ? previousBySprint : nextBySprint;
        if (baseList) {
          const updatedList = baseList.some(t => t.id === updatedTask.id)
            ? baseList.map(t =>
                t.id === updatedTask.id
                  ? { ...t, ...mergedTask, attachments: mergedTask.attachments ?? t.attachments }
                  : t
              )
            : [...baseList, mergedTask];
          queryClient.setQueryData(taskKeys.bySprint(sprintId, selectedTeam), updatedList);
        }
      }

      return { previousTask, previousList, previousBySprint, previousSprintId, nextBySprint };
    },
    onError: (error, updatedTask, context) => {
      // Rollback on error
      if (context?.previousTask) {
        queryClient.setQueryData(taskKeys.detail(updatedTask.id, selectedTeam), context.previousTask);
      }
      if (context?.previousList) {
        queryClient.setQueryData(taskKeys.lists(selectedTeam), context.previousList);
      }
      if (context?.previousSprintId && context?.previousBySprint) {
        queryClient.setQueryData(
          taskKeys.bySprint(context.previousSprintId, selectedTeam),
          context.previousBySprint
        );
      }
      if (updatedTask.sprint_id && context?.nextBySprint) {
        queryClient.setQueryData(taskKeys.bySprint(updatedTask.sprint_id, selectedTeam), context.nextBySprint);
      }
      toast.error(error.message || 'Failed to update task');
    },
    onSuccess: () => {
      toast.success('Task updated successfully');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (taskId: string) =>
      apiRequest<void>(`/tasks/${taskId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.all });
      toast.success('Task deleted successfully');
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete task');
    },
  });
}

export function useDeleteAttachment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ attachmentId }: DeleteAttachmentPayload) =>
      apiRequest<void>(`/attachments/${attachmentId}`, { method: 'DELETE' }),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: taskKeys.all });
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Failed to delete attachment');
    },
  });
}

// Helper function removed — uploads now go directly to S3 via presigned URLs
