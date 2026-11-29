import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  GarminAuthError,
  GarminRateLimitError,
  GarminUnavailableError,
  type DailySteps,
} from '../src/garmin/index.js';
import { lastDays } from '../src/routes/steps.js';

/** Today is 2026-11-29 (local time) unless a test says otherwise. */
const TODAY = new Date(2026, 10, 29, 15, 0);

function setup(result: DailySteps[] | Error = [], now = () => TODAY) {
  const getDailySteps = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { app: createApp({ steps: { getDailySteps }, now }), getDailySteps };
}

afterEach(() => vi.restoreAllMocks());

describe('GET /api/steps', () => {
  it('returns the last 7 days by default, oldest first, filling missing days with 0', async () => {
    const { app, getDailySteps } = setup([
      { date: '2026-11-24', steps: 8000, goal: 10000 },
      { date: '2026-11-29', steps: 1200 },
    ]);

    const res = await request(app).get('/api/steps').expect(200);

    expect(getDailySteps).toHaveBeenCalledWith('2026-11-23', '2026-11-29');
    expect(res.body).toEqual([
      { date: '2026-11-23', steps: 0 },
      { date: '2026-11-24', steps: 8000, goal: 10000 },
      { date: '2026-11-25', steps: 0 },
      { date: '2026-11-26', steps: 0 },
      { date: '2026-11-27', steps: 0 },
      { date: '2026-11-28', steps: 0 },
      { date: '2026-11-29', steps: 1200 },
    ]);
  });

  it.each([
    ['1', '2026-11-29'],
    ['30', '2026-10-31'],
    ['07', '2026-11-23'],
  ])('accepts days=%s', async (days, from) => {
    const { app, getDailySteps } = setup();
    const res = await request(app).get(`/api/steps?days=${days}`).expect(200);
    expect(getDailySteps).toHaveBeenCalledWith(from, '2026-11-29');
    expect(res.body).toHaveLength(Number(days));
  });

  it.each(['0', '31', '-1', '7.0', '1e1', 'abc', '', '%207', '7&days=8'])(
    'rejects days=%s with 400 INVALID_DAYS',
    async (days) => {
      const { app, getDailySteps } = setup();
      const res = await request(app).get(`/api/steps?days=${days}`).expect(400);
      expect(res.body).toEqual({
        error: { code: 'INVALID_DAYS', message: 'days must be an integer from 1 to 30' },
      });
      expect(getDailySteps).not.toHaveBeenCalled();
    },
  );

  it('ignores days Garmin returns outside the requested range', async () => {
    const { app } = setup([{ date: '2026-11-01', steps: 5 }]);
    const res = await request(app).get('/api/steps?days=1').expect(200);
    expect(res.body).toEqual([{ date: '2026-11-29', steps: 0 }]);
  });

  describe('Garmin errors', () => {
    it('maps auth errors to 502 GARMIN_AUTH', async () => {
      const { app } = setup(new GarminAuthError('GARMIN_PERSONAL_API_KEY is not set'));
      const res = await request(app).get('/api/steps').expect(502);
      expect(res.body).toEqual({
        error: { code: 'GARMIN_AUTH', message: 'GARMIN_PERSONAL_API_KEY is not set' },
      });
    });

    it("maps rate limits to 503 and passes Garmin's Retry-After through", async () => {
      const { app } = setup(new GarminRateLimitError('slow down', '120'));
      const res = await request(app).get('/api/steps').expect(503);
      expect(res.headers['retry-after']).toBe('120');
      expect(res.body.error.code).toBe('GARMIN_RATE_LIMIT');
    });

    it('defaults Retry-After to 60 seconds when Garmin sends none', async () => {
      const { app } = setup(new GarminRateLimitError('slow down'));
      const res = await request(app).get('/api/steps').expect(503);
      expect(res.headers['retry-after']).toBe('60');
    });

    it('maps unavailable to 502 GARMIN_UNAVAILABLE', async () => {
      const { app } = setup(new GarminUnavailableError('Garmin request timed out after 10 ms'));
      const res = await request(app).get('/api/steps').expect(502);
      expect(res.body.error.code).toBe('GARMIN_UNAVAILABLE');
      expect(res.headers['retry-after']).toBeUndefined();
    });

    it('hides unexpected errors behind 500 INTERNAL and logs them', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { app } = setup(new Error('secret detail'));
      const res = await request(app).get('/api/steps').expect(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Internal server error' } });
      expect(log).toHaveBeenCalledOnce();
    });
  });
});

describe('other routes', () => {
  it('GET /health is ok', async () => {
    await request(setup().app).get('/health').expect(200, { status: 'ok' });
  });

  it('unknown routes return 404 in the error shape', async () => {
    const res = await request(setup().app).get('/api/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('lastDays (server local time zone)', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it('uses the local date, not the UTC date', () => {
    process.env.TZ = 'Pacific/Auckland'; // UTC+13 in November
    // 11:30 UTC on Nov 28 is 00:30 on Nov 29 in Auckland.
    expect(lastDays(2, new Date('2026-11-28T11:30:00Z'))).toEqual(['2026-11-28', '2026-11-29']);
  });

  it('neither skips nor repeats a date across a DST change', () => {
    process.env.TZ = 'Europe/Warsaw'; // clocks go back on 2026-10-25
    expect(lastDays(3, new Date(2026, 9, 26, 0, 30))).toEqual([
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
    ]);
  });
});
