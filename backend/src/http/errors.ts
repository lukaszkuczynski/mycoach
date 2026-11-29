import type { ErrorRequestHandler, RequestHandler } from 'express';
import { GarminAuthError, GarminRateLimitError, GarminUnavailableError } from '../garmin/index.js';

/** Sent as `Retry-After` when Garmin rate-limits us without saying how long to wait. */
export const DEFAULT_RETRY_AFTER_SECONDS = 60;

/** An error with a known HTTP status and code, safe to show to the client. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Maps any thrown value to an `ApiError`. Garmin error messages never contain secrets. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof GarminAuthError) return new ApiError(502, 'GARMIN_AUTH', err.message);
  if (err instanceof GarminRateLimitError) {
    const retryAfter = err.retryAfter ?? String(DEFAULT_RETRY_AFTER_SECONDS);
    return new ApiError(503, 'GARMIN_RATE_LIMIT', err.message, retryAfter);
  }
  if (err instanceof GarminUnavailableError) {
    return new ApiError(502, 'GARMIN_UNAVAILABLE', err.message);
  }
  return new ApiError(500, 'INTERNAL', 'Internal server error');
}

/** Renders errors as `{ error: { code, message } }`. */
export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const apiError = toApiError(err);
  if (apiError.code === 'INTERNAL') console.error(err); // unexpected: log it, hide details
  if (apiError.retryAfter) res.set('Retry-After', apiError.retryAfter);
  res.status(apiError.status).json({ error: { code: apiError.code, message: apiError.message } });
};

export const notFound: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`));
};
