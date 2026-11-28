import { GarminUnavailableError } from './errors.js';

/** `fetch` with a timeout; network failures and timeouts become `GarminUnavailableError`. */
export async function garminFetch(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
    const message = timedOut
      ? `Garmin request timed out after ${timeoutMs} ms`
      : 'Garmin request failed (network error)';
    throw new GarminUnavailableError(message, { cause: err });
  }
}
