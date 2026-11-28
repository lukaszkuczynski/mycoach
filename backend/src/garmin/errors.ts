/** Base class for every error raised by the Garmin module. Messages never contain secrets. */
export class GarminError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** Missing API key, or Garmin rejected our credentials (401/403). */
export class GarminAuthError extends GarminError {}

/** Garmin returned 429. `retryAfter` is the raw `Retry-After` header, if any. */
export class GarminRateLimitError extends GarminError {
  constructor(
    message: string,
    readonly retryAfter?: string,
  ) {
    super(message);
  }
}

/** Network error, timeout, 5xx or a response body we cannot understand. */
export class GarminUnavailableError extends GarminError {}

/** Maps a non-OK Garmin response to the matching error. */
export function errorForResponse(res: Response, what: string): GarminError {
  const message = `${what} failed with HTTP ${res.status}`;
  if (res.status === 401 || res.status === 403) return new GarminAuthError(message);
  if (res.status === 429) {
    return new GarminRateLimitError(message, res.headers.get('retry-after') ?? undefined);
  }
  return new GarminUnavailableError(message);
}
