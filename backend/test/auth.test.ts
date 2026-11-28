import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GarminTokenProvider, decodeJwtExp } from '../src/garmin/auth.js';
import type { GarminConfig } from '../src/garmin/config.js';
import {
  GarminAuthError,
  GarminRateLimitError,
  GarminUnavailableError,
} from '../src/garmin/errors.js';
import { calledUrls, makeJwt, mockFetch, nowSec, textResponse } from './helpers.js';

const HOUR = 3600;
const config: GarminConfig = {
  apiKey: 'test-key',
  baseUrl: 'https://garmin.test',
  timeoutMs: 1000,
};

describe('GarminTokenProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-28T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('exchanges the API key for a token', async () => {
    const fetchMock = mockFetch();
    const jwt = makeJwt(nowSec() + 24 * HOUR);
    fetchMock.mockResolvedValueOnce(textResponse(`${jwt}\n`));

    await expect(new GarminTokenProvider(config).getToken()).resolves.toBe(jwt);
    expect(calledUrls(fetchMock)).toEqual([
      'https://garmin.test/personalapitoken-service/personal-api/personal-api-key/token',
    ]);
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'ApiKey test-key' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('caches the token until 1 hour before exp', async () => {
    const fetchMock = mockFetch();
    const first = makeJwt(nowSec() + 24 * HOUR);
    const second = makeJwt(nowSec() + 48 * HOUR);
    fetchMock
      .mockResolvedValueOnce(textResponse(first))
      .mockResolvedValueOnce(textResponse(second));
    const provider = new GarminTokenProvider(config);

    await provider.getToken();
    vi.setSystemTime(Date.now() + (23 * HOUR - 1) * 1000);
    await expect(provider.getToken()).resolves.toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2000);
    await expect(provider.getToken()).resolves.toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refreshes short-lived tokens at half their lifetime', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockImplementation(async () => textResponse(makeJwt(nowSec() + HOUR)));
    const provider = new GarminTokenProvider(config);

    await provider.getToken();
    vi.setSystemTime(Date.now() + 29 * 60 * 1000);
    await provider.getToken();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    await provider.getToken();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forceRefresh bypasses the cache', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockImplementation(async () => textResponse(makeJwt(nowSec() + 24 * HOUR)));
    const provider = new GarminTokenProvider(config);

    await provider.getToken();
    await provider.getToken({ forceRefresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shares one request between concurrent callers', async () => {
    const fetchMock = mockFetch();
    fetchMock.mockImplementation(async () => textResponse(makeJwt(nowSec() + 24 * HOUR)));
    const provider = new GarminTokenProvider(config);

    const [a, b] = await Promise.all([provider.getToken(), provider.getToken()]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws GarminAuthError without calling Garmin when the key is missing', async () => {
    const fetchMock = mockFetch();
    const provider = new GarminTokenProvider({ ...config, apiKey: undefined });
    await expect(provider.getToken()).rejects.toThrow(GarminAuthError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, GarminAuthError],
    [403, GarminAuthError],
    [429, GarminRateLimitError],
    [500, GarminUnavailableError],
    [503, GarminUnavailableError],
  ])('maps HTTP %i to %o', async (status, ErrorClass) => {
    mockFetch().mockResolvedValueOnce(textResponse('nope', status));
    await expect(new GarminTokenProvider(config).getToken()).rejects.toThrow(ErrorClass);
  });

  it('rejects a body that is not a JWT', async () => {
    mockFetch().mockResolvedValueOnce(textResponse('<html>maintenance</html>'));
    await expect(new GarminTokenProvider(config).getToken()).rejects.toThrow(
      GarminUnavailableError,
    );
  });

  it('rejects an already-expired token', async () => {
    mockFetch().mockResolvedValueOnce(textResponse(makeJwt(nowSec() - 10)));
    await expect(new GarminTokenProvider(config).getToken()).rejects.toThrow(
      GarminUnavailableError,
    );
  });

  it('maps network failures to GarminUnavailableError', async () => {
    mockFetch().mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(new GarminTokenProvider(config).getToken()).rejects.toThrow(
      GarminUnavailableError,
    );
  });

  it('never puts the API key in error messages', async () => {
    mockFetch().mockResolvedValueOnce(textResponse('nope', 401));
    const err = await new GarminTokenProvider(config).getToken().catch((e: Error) => e);
    expect(String(err)).not.toContain('test-key');
  });

  describe('file cache', () => {
    let dir: string;
    beforeEach(async () => {
      dir = await mkdtemp(join(tmpdir(), 'garmin-token-'));
    });
    afterEach(() => rm(dir, { recursive: true, force: true }));

    it('writes the token and reuses it from a new provider', async () => {
      const file = join(dir, 'nested', 'token.json');
      const fetchMock = mockFetch();
      const jwt = makeJwt(nowSec() + 24 * HOUR);
      fetchMock.mockResolvedValueOnce(textResponse(jwt));

      await new GarminTokenProvider({ ...config, tokenCacheFile: file }).getToken();
      expect(JSON.parse(await readFile(file, 'utf8')).token).toBe(jwt);
      expect((await stat(file)).mode & 0o777).toBe(0o600);

      await expect(
        new GarminTokenProvider({ ...config, tokenCacheFile: file }).getToken(),
      ).resolves.toBe(jwt);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('ignores a stale or corrupt cache file', async () => {
      const file = join(dir, 'token.json');
      const fetchMock = mockFetch();
      fetchMock.mockImplementation(async () => textResponse(makeJwt(nowSec() + 24 * HOUR)));

      await writeFile(file, JSON.stringify({ token: 'old', refreshAt: Date.now() - 1 }));
      await expect(
        new GarminTokenProvider({ ...config, tokenCacheFile: file }).getToken(),
      ).resolves.not.toBe('old');

      await writeFile(file, '{not json');
      await new GarminTokenProvider({ ...config, tokenCacheFile: file }).getToken();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('ignores a token cached for a different API key, and never stores the key', async () => {
      const file = join(dir, 'token.json');
      const fetchMock = mockFetch();
      fetchMock.mockImplementation(async () => textResponse(makeJwt(nowSec() + 24 * HOUR)));

      await new GarminTokenProvider({ ...config, tokenCacheFile: file }).getToken();
      expect(await readFile(file, 'utf8')).not.toContain('test-key');

      await new GarminTokenProvider({
        ...config,
        apiKey: 'rotated',
        tokenCacheFile: file,
      }).getToken();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});

describe('decodeJwtExp', () => {
  it('reads exp from the payload', () => {
    expect(decodeJwtExp(makeJwt(1234567890))).toBe(1234567890);
  });

  it.each(['', 'a.b', 'a.!!!.c', `x.${Buffer.from('{"sub":1}').toString('base64url')}.y`])(
    'returns undefined for %j',
    (token) => expect(decodeJwtExp(token)).toBeUndefined(),
  );
});
