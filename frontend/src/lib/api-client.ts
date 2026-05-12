import { toast } from 'sonner';
import { getAuthToken } from '@/lib/csrf';
import { getActiveTeamSelection } from '@/lib/selected-team';
import { API_BASE } from '@/lib/api-base';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public response?: unknown
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface RequestOptions extends RequestInit {
  skipErrorToast?: boolean;
  retryCount?: number;
  retryDelay?: number;
}

async function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    skipErrorToast = false,
    retryCount = 3,
    retryDelay = 1000,
    ...init
  } = options;

  const method = (init?.method || 'GET').toUpperCase();
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;

  const baseHeaders: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  const selectedTeam = getActiveTeamSelection();
  if (selectedTeam && !baseHeaders['X-Selected-Team']) {
    baseHeaders['X-Selected-Team'] = selectedTeam;
  }

  if (!isFormData && !baseHeaders['Content-Type']) {
    baseHeaders['Content-Type'] = 'application/json';
  }

  const token = getAuthToken();
  if (token && !baseHeaders['Authorization']) {
    baseHeaders['Authorization'] = `Token ${token}`;
  }

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < retryCount; attempt++) {
    try {
      // Add a 60-second timeout to all API requests to prevent hanging
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 60000);

      const response = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: baseHeaders,
        signal: init?.signal ?? controller.signal,
        ...(method === 'GET' ? { cache: 'no-store' } : {}),
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let message: string;
        try {
          message = await response.text();
        } catch {
          message = `Request failed: ${response.status}`;
        }
        throw new ApiError(
          message || `Request failed: ${response.status}`,
          response.status
        );
      }

      if (response.status === 204) {
        return undefined as T;
      }

      try {
        return (await response.json()) as T;
      } catch {
        throw new ApiError('Invalid response from server', response.status);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        lastError = new ApiError('Request timed out. Please try again.', 0);
        break;
      }

      lastError = error as Error;

      // Don't retry on client errors (4xx)
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        break;
      }

      // Retry with exponential backoff
      if (attempt < retryCount - 1) {
        await delay(retryDelay * Math.pow(2, attempt));
        continue;
      }
    }
  }

  // Show error toast unless explicitly skipped
  if (!skipErrorToast && lastError) {
    toast.error(lastError.message || 'An error occurred');
  }

  throw lastError;
}

// --- Presigned S3 upload helpers ---

interface PresignedUploadEntry {
  key: string;
  url: string;
  file_name: string;
  content_type: string;
}

interface UploadedAttachment {
  key: string;
  file_name: string;
  file_size: number;
  content_type: string;
}

/**
 * Upload files directly to S3 via presigned URLs, bypassing the API Gateway
 * payload limit. Returns metadata for each uploaded file that can be sent to
 * the confirm-upload endpoint.
 */
export async function uploadAttachmentsDirect(
  files: File[],
  taskId?: string,
  taskType?: string
): Promise<UploadedAttachment[]> {
  if (!files.length) return [];

  const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB — must match backend
  for (const f of files) {
    if (f.size > MAX_FILE_SIZE) {
      throw new Error(`File "${f.name}" exceeds the 50 MB size limit.`);
    }
    if (!f.name || f.name === '.') {
      throw new Error('Each file must have a valid name.');
    }
  }

  // 1. Request presigned PUT URLs from the backend
  const filesMeta = files.map((f) => ({
    name: f.name,
    size: f.size,
    content_type: f.type || 'application/octet-stream',
  }));

  const presigned = await apiRequest<PresignedUploadEntry[]>(
    '/attachments/request-upload',
    {
      method: 'POST',
      body: JSON.stringify({
        files: filesMeta,
        task_id: taskId || '',
        task_type: taskType || '',
      }),
    }
  );

  if (!Array.isArray(presigned) || presigned.length !== files.length) {
    throw new Error(
      'Server returned an unexpected number of upload URLs. Please try again.'
    );
  }

  // 2. Upload each file directly to S3
  const uploaded: UploadedAttachment[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const entry = presigned[i];

    if (!entry?.url || !entry?.key) {
      throw new Error(`Missing upload URL for "${file.name}". Please try again.`);
    }

    let resp: Response;
    try {
      resp = await fetch(entry.url, {
        method: 'PUT',
        headers: { 'Content-Type': entry.content_type },
        body: file,
      });
    } catch (networkErr) {
      throw new Error(
        `Network error uploading "${file.name}". Check your connection and try again.`
      );
    }

    if (!resp.ok) {
      const detail = resp.status === 403
        ? 'Upload permission expired — please try again.'
        : `Storage returned status ${resp.status}.`;
      throw new Error(`Failed to upload "${file.name}": ${detail}`);
    }

    uploaded.push({
      key: entry.key,
      file_name: entry.file_name,
      file_size: file.size,
      content_type: entry.content_type,
    });
  }

  return uploaded;
}

/**
 * Confirm that presigned uploads completed and create attachment records.
 */
export async function confirmAttachments(
  taskId: string,
  attachments: UploadedAttachment[]
) {
  return apiRequest<unknown[]>('/attachments/confirm-upload', {
    method: 'POST',
    body: JSON.stringify({ task_id: taskId, attachments }),
  });
}
