import { Router } from 'express';
import type { DailySteps, StepsSource } from '../garmin/index.js';
import { ApiError } from '../http/errors.js';

export const DEFAULT_DAYS = 7;
export const MAX_DAYS = 30;

/**
 * `GET /steps?days=N`: daily steps for today and the `N - 1` days before it (server local
 * time), oldest first, with missing days filled as `{ steps: 0 }`.
 */
export function stepsRouter(source: StepsSource, now: () => Date = () => new Date()): Router {
  const router = Router();
  router.get('/steps', async (req, res) => {
    const dates = lastDays(parseDays(req.query.days), now());
    const data = await source.getDailySteps(dates[0], dates[dates.length - 1]);
    res.json(fillDays(dates, data));
  });
  return router;
}

/** `days` query value: absent → 7; otherwise digits only, 1..30. */
export function parseDays(value: unknown): number {
  if (value === undefined) return DEFAULT_DAYS;
  const days = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!(days >= 1 && days <= MAX_DAYS)) {
    throw new ApiError(400, 'INVALID_DAYS', `days must be an integer from 1 to ${MAX_DAYS}`);
  }
  return days;
}

/** The `days` local calendar dates ending at `today`, oldest first, as YYYY-MM-DD. */
export function lastDays(days: number, today: Date): string[] {
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()];
  // Date(y, m, d - i) steps by calendar day, so DST changes cannot skip or repeat a date.
  return Array.from({ length: days }, (_, i) =>
    formatLocalDate(new Date(y, m, d - (days - 1 - i))),
  );
}

/** One entry per date, in `dates` order; dates Garmin did not return get `{ steps: 0 }`. */
export function fillDays(dates: string[], data: DailySteps[]): DailySteps[] {
  const byDate = new Map(data.map((day) => [day.date, day]));
  return dates.map((date) => byDate.get(date) ?? { date, steps: 0 });
}

function formatLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
