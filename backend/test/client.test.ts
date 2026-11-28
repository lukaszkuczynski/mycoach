import { afterEach, describe, expect, it, vi } from 'vitest';
import fixture from './fixtures/steps-daily.json' with { type: 'json' };
import { GarminClient, splitRange } from '../src/garmin/client.js';
import {
  GarminAuthError,
  GarminRateLimitError,
  GarminUnavailableError,
} from '../src/garmin/errors.js';
import { authHeader, calledUrls, jsonResponse, mockFetch, textResponse } from './helpers.js';

const BASE = 'https://garmin.test';
const stepsUrl = (from: string, to: string) =>
  `${BASE}/usersummary-service/stats/steps/daily/${from}/${to}`;

/** A token provider that hands out token-1, token-2, ... and records forceRefresh calls. */
function fakeTokens() {
  let n = 0;
  return {
    getToken: vi.fn(async (opts?: { forceRefresh?: boolean }) => {
      if (opts?.forceRefresh || n === 0) n++;
      return `token-${n}`;
    }),
  };
}

const makeClient = (tokens = fakeTokens()) =>
  new GarminClient(tokens, { baseUrl: BASE, timeoutMs: 1000 });

afterEach(() => vi.unstubAllGlobals());

describe('GarminClient.getDailySteps', () => {
  it('fetches a single range and returns the parsed contract', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockResolvedValueOnce(jsonResponse(fixture));

    const result = await makeClient().getDailySteps('2026-11-21', '2026-11-27');

    expect(calledUrls(fetchMock)).toEqual([stepsUrl('2026-11-21', '2026-11-27')]);
    expect(authHeader(fetchMock, 0)).toBe('Bearer token-1');
    expect(result.map((d) => d.date)).toEqual([
      '2026-11-21',
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
    ]);
  });

  it('splits long ranges into sequential 28-day chunks and merges them', async () => {
    const fetchMock = mockFetch();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse([{ calendarDate: '2026-10-01', totalSteps: 1, stepGoal: null }]),
      )
      .mockResolvedValueOnce(
        jsonResponse([{ calendarDate: '2026-11-15', totalSteps: 3, stepGoal: null }]),
      )
      .mockResolvedValueOnce(
        jsonResponse([{ calendarDate: '2026-10-29', totalSteps: 2, stepGoal: null }]),
      );

    const result = await makeClient().getDailySteps('2026-10-01', '2026-11-27');

    expect(calledUrls(fetchMock)).toEqual([
      stepsUrl('2026-10-01', '2026-10-28'),
      stepsUrl('2026-10-29', '2026-11-25'),
      stepsUrl('2026-11-26', '2026-11-27'),
    ]);
    expect(result).toEqual([
      { date: '2026-10-01', steps: 1 },
      { date: '2026-10-29', steps: 2 },
      { date: '2026-11-15', steps: 3 },
    ]);
  });

  it('refreshes the token and retries once on 401', async () => {
    const fetchMock = mockFetch();
    fetchMock
      .mockResolvedValueOnce(textResponse('expired', 401))
      .mockResolvedValueOnce(jsonResponse(fixture));
    const tokens = fakeTokens();

    await expect(
      makeClient(tokens).getDailySteps('2026-11-21', '2026-11-27'),
    ).resolves.toHaveLength(4);
    expect(tokens.getToken).toHaveBeenLastCalledWith({ forceRefresh: true });
    expect(authHeader(fetchMock, 1)).toBe('Bearer token-2');
  });

  it('gives up with GarminAuthError after a second 401', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockImplementation(async () => textResponse('nope', 401));

    await expect(makeClient().getDailySteps('2026-11-21', '2026-11-27')).rejects.toThrow(
      GarminAuthError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry on 403', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockResolvedValueOnce(textResponse('forbidden', 403));

    await expect(makeClient().getDailySteps('2026-11-21', '2026-11-27')).rejects.toThrow(
      GarminAuthError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps 429 to GarminRateLimitError with Retry-After', async () => {
    mockFetch().mockResolvedValueOnce(
      new Response('slow down', { status: 429, headers: { 'Retry-After': '120' } }),
    );

    const err = await makeClient()
      .getDailySteps('2026-11-21', '2026-11-27')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GarminRateLimitError);
    expect((err as GarminRateLimitError).retryAfter).toBe('120');
  });

  it.each([
    ['5xx', () => textResponse('oops', 502)],
    ['invalid JSON', () => textResponse('<html>')],
    ['a non-array body', () => jsonResponse({ error: 'x' })],
  ])('maps %s to GarminUnavailableError', async (_label, response) => {
    mockFetch().mockResolvedValueOnce(response());
    await expect(makeClient().getDailySteps('2026-11-21', '2026-11-27')).rejects.toThrow(
      GarminUnavailableError,
    );
  });

  it('maps a timeout to GarminUnavailableError', async () => {
    mockFetch().mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    await expect(makeClient().getDailySteps('2026-11-21', '2026-11-27')).rejects.toThrow(
      /timed out after 1000 ms/,
    );
  });

  it('rejects invalid ranges before calling Garmin', async () => {
    const fetchMock = mockFetch();
    await expect(makeClient().getDailySteps('2026-11-27', '2026-11-21')).rejects.toThrow(
      RangeError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('splitRange', () => {
  it('returns one chunk for a single day', () => {
    expect(splitRange('2026-11-28', '2026-11-28', 28)).toEqual([['2026-11-28', '2026-11-28']]);
  });

  it('keeps exactly 28 days in one chunk and splits at 29', () => {
    expect(splitRange('2026-02-01', '2026-02-28', 28)).toHaveLength(1);
    expect(splitRange('2026-02-01', '2026-03-01', 28)).toEqual([
      ['2026-02-01', '2026-02-28'],
      ['2026-03-01', '2026-03-01'],
    ]);
  });

  it('is not affected by DST changes', () => {
    expect(splitRange('2026-03-20', '2026-04-20', 28)).toEqual([
      ['2026-03-20', '2026-04-16'],
      ['2026-04-17', '2026-04-20'],
    ]);
  });

  it.each([
    ['2026-02-30', '2026-03-01'],
    ['2026-1-01', '2026-01-02'],
    ['yesterday', '2026-01-02'],
  ])('rejects invalid date %s', (from, to) => {
    expect(() => splitRange(from, to, 28)).toThrow(RangeError);
  });
});
