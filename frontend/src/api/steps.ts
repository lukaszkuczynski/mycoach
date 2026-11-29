/** One day of steps, as returned by `GET /api/steps` (shared contract, see PLAN.md). */
export interface DailySteps {
  date: string; // YYYY-MM-DD
  steps: number;
  goal?: number;
}

/** A failed API call. `code` comes from the backend's `{ error: { code, message } }` body. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Daily steps for today and the `days - 1` days before it, oldest first. */
export async function fetchSteps(days: number): Promise<DailySteps[]> {
  const res = await fetch(`/api/steps?days=${days}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as DailySteps[];
}

/** Reads the backend error body; falls back to a generic error if it is missing or malformed. */
async function toApiError(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => undefined);
  const error = (body as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
  if (typeof error?.code === 'string' && typeof error.message === 'string') {
    return new ApiError(res.status, error.code, error.message);
  }
  return new ApiError(res.status, `HTTP_${res.status}`, `Request failed with status ${res.status}`);
}
