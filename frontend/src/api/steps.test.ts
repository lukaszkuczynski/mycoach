import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchSteps } from './steps.ts';

function mockFetch(response: Response | Error) {
  const fn = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchSteps', () => {
  it('requests /api/steps with days and returns the contract', async () => {
    const days = [
      { date: '2026-11-28', steps: 4200 },
      { date: '2026-11-29', steps: 9100, goal: 8000 },
    ];
    const fetch = mockFetch(json(days));

    await expect(fetchSteps(2)).resolves.toEqual(days);
    expect(fetch).toHaveBeenCalledWith('/api/steps?days=2', expect.anything());
  });

  it('throws ApiError with the backend error code and message', async () => {
    mockFetch(json({ error: { code: 'GARMIN_RATE_LIMIT', message: 'Slow down' } }, 503));

    const err = await fetchSteps(7).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: 'GARMIN_RATE_LIMIT', message: 'Slow down' });
  });

  it('falls back to a generic ApiError when the error body is not the API shape', async () => {
    mockFetch(new Response('<html>Bad Gateway</html>', { status: 502 }));

    await expect(fetchSteps(7)).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      code: 'HTTP_502',
    });
  });

  it('passes network errors through', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    await expect(fetchSteps(7)).rejects.toThrow('Failed to fetch');
  });
});
