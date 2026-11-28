import { describe, expect, it } from 'vitest';
import fixture from './fixtures/steps-daily.json' with { type: 'json' };
import { GarminUnavailableError } from '../src/garmin/errors.js';
import { parseSteps } from '../src/garmin/steps.js';

describe('parseSteps', () => {
  it('maps, skips null steps, drops null goals, de-duplicates and sorts', () => {
    expect(parseSteps(fixture)).toEqual([
      { date: '2026-11-21', steps: 10432, goal: 8000 },
      { date: '2026-11-23', steps: 9180, goal: 8000 },
      { date: '2026-11-24', steps: 4310 },
      { date: '2026-11-25', steps: 0, goal: 8000 },
    ]);
  });

  it('returns an empty array for an empty response', () => {
    expect(parseSteps([])).toEqual([]);
  });

  it.each([
    ['a non-array', { data: [] }],
    ['a non-object item', [42]],
    ['a missing date', [{ calendarDate: null, totalSteps: 5 }]],
    ['a malformed date', [{ calendarDate: '21/11/2026', totalSteps: 5 }]],
    ['non-numeric steps', [{ calendarDate: '2026-11-21', totalSteps: '5' }]],
  ])('rejects %s as GarminUnavailableError', (_label, raw) => {
    expect(() => parseSteps(raw)).toThrow(GarminUnavailableError);
  });
});
