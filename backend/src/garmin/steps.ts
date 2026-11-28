import { GarminUnavailableError } from './errors.js';

/** Shared contract for one day of steps (see PLAN.md). */
export interface DailySteps {
  date: string; // YYYY-MM-DD
  steps: number;
  goal?: number;
}

/** One element of Garmin's `StepsDailyStatDTO[]`; any field may be null. */
export interface StepsDailyStatDTO {
  calendarDate: string | null;
  totalSteps: number | null;
  totalDistance: number | null;
  stepGoal: number | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Maps Garmin's daily steps response to the contract: skips days without `totalSteps`,
 * drops `goal` when `stepGoal` is null, de-duplicates by date (last wins), sorts ascending.
 */
export function parseSteps(raw: unknown): DailySteps[] {
  if (!Array.isArray(raw)) throw unexpected('expected an array');

  const byDate = new Map<string, DailySteps>();
  for (const item of raw as Partial<StepsDailyStatDTO>[]) {
    if (typeof item !== 'object' || item === null) throw unexpected('expected objects');
    const { calendarDate, totalSteps, stepGoal } = item;
    if (totalSteps == null) continue;
    if (typeof calendarDate !== 'string' || !DATE_RE.test(calendarDate)) {
      throw unexpected('invalid calendarDate');
    }
    if (typeof totalSteps !== 'number') throw unexpected('invalid totalSteps');

    const day: DailySteps = { date: calendarDate, steps: totalSteps };
    if (typeof stepGoal === 'number') day.goal = stepGoal;
    byDate.set(calendarDate, day);
  }

  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function unexpected(detail: string): GarminUnavailableError {
  return new GarminUnavailableError(`Unexpected Garmin steps response: ${detail}`);
}
