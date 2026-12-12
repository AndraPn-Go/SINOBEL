import type { ApiErrorEnvelope } from '@shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly correlationId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    correlationId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.correlationId = correlationId;
  }
}

export interface ApiFetchOptions extends RequestInit {
  onQueryTimeMs?: (ms: number | null) => void;
}

export interface ApiFetchResult<T> {
  data: T;
  queryTimeMs: number | null;
}

export function parseQueryTimeMs(headers: Headers): number | null {
  const raw = headers.get('X-Query-Time-Ms');
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    typeof (value as ApiErrorEnvelope).error === 'object' &&
    (value as ApiErrorEnvelope).error !== null &&
    typeof (value as ApiErrorEnvelope).error.message === 'string'
  );
}

export async function apiFetchWithMeta<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<ApiFetchResult<T>> {
  const { onQueryTimeMs, headers: customHeaders, body, ...rest } = options;
  const headers = new Headers(customHeaders);

  // Omit Content-Type for FormData so the browser sets the multipart boundary.
  if (body !== undefined && !(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...rest,
    body,
    headers,
    credentials: 'include',
  });

  const queryTimeMs = parseQueryTimeMs(response.headers);
  if (onQueryTimeMs) {
    onQueryTimeMs(queryTimeMs);
  }

  const contentType = response.headers.get('content-type') ?? '';
  let parsedBody: unknown = null;

  if (response.status !== 204) {
    if (contentType.includes('application/json')) {
      try {
        parsedBody = await response.json();
      } catch {
        parsedBody = null;
      }
    } else {
      const text = await response.text();
      if (text) {
        try {
          parsedBody = JSON.parse(text);
        } catch {
          parsedBody = text;
        }
      }
    }
  }

  if (!response.ok) {
    if (isErrorEnvelope(parsedBody)) {
      throw new ApiError(
        response.status,
        parsedBody.error.code || 'API_ERROR',
        parsedBody.error.message,
        parsedBody.error.details,
        parsedBody.error.correlationId,
      );
    }

    const fallbackMessage =
      typeof parsedBody === 'string' && parsedBody.trim().length > 0
        ? parsedBody
        : `Permintaan gagal dengan kode status ${response.status}.`;
    throw new ApiError(response.status, 'HTTP_ERROR', fallbackMessage);
  }

  return {
    data: parsedBody as T,
    queryTimeMs,
  };
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const result = await apiFetchWithMeta<T>(path, options);
  return result.data;
}
