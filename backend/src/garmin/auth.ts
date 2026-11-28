import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { GarminConfig } from './config.js';
import { GarminAuthError, GarminUnavailableError, errorForResponse } from './errors.js';
import { garminFetch } from './http.js';

const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const REFRESH_MARGIN_MS = 60 * 60 * 1000;

interface CachedToken {
  token: string;
  /** Epoch ms after which the token should be replaced. */
  refreshAt: number;
  /** Hash of the API key and base URL, so a rotated key ignores the old file. Never the key itself. */
  owner?: string;
}

export interface GetTokenOptions {
  /** Ignore cached tokens and request a new one (e.g. after a 401). */
  forceRefresh?: boolean;
}

/**
 * Exchanges the Garmin Personal API key for a bearer token and caches it in memory and,
 * when `tokenCacheFile` is configured, on disk. A token is reused until 1 hour before its
 * `exp` claim (or half its lifetime, if it lives for less than 2 hours).
 */
export class GarminTokenProvider {
  private cached?: CachedToken;
  private inflight?: Promise<string>;

  constructor(private readonly config: GarminConfig) {}

  async getToken({ forceRefresh = false }: GetTokenOptions = {}): Promise<string> {
    if (!forceRefresh) {
      if (this.cached && isFresh(this.cached)) return this.cached.token;
      const fromFile = await this.readFileCache();
      if (fromFile && isFresh(fromFile)) {
        this.cached = fromFile;
        return fromFile.token;
      }
    }
    // Concurrent callers share one token request.
    this.inflight ??= this.requestToken().finally(() => (this.inflight = undefined));
    return this.inflight;
  }

  private async requestToken(): Promise<string> {
    const { apiKey, baseUrl, timeoutMs } = this.config;
    if (!apiKey) throw new GarminAuthError('GARMIN_PERSONAL_API_KEY is not set');

    const res = await garminFetch(
      `${baseUrl}${TOKEN_PATH}`,
      { method: 'POST', headers: { Authorization: `ApiKey ${apiKey}` } },
      timeoutMs,
    );
    if (!res.ok) throw errorForResponse(res, 'Garmin token request');

    // The body is the raw JWT; tolerate surrounding whitespace or JSON quotes.
    let body: string;
    try {
      body = await res.text();
    } catch (err) {
      throw new GarminUnavailableError('Garmin token response could not be read', { cause: err });
    }
    const token = body.trim().replace(/^"(.*)"$/, '$1');
    const exp = decodeJwtExp(token);
    if (exp === undefined) {
      throw new GarminUnavailableError('Unexpected Garmin token response: not a JWT with exp');
    }

    const now = Date.now();
    const lifetime = exp * 1000 - now;
    if (lifetime <= 0) throw new GarminUnavailableError('Garmin returned an expired token');
    const cached = { token, refreshAt: now + lifetime - Math.min(REFRESH_MARGIN_MS, lifetime / 2) };
    this.cached = cached;
    await this.writeFileCache(cached);
    return token;
  }

  private owner(): string {
    const { apiKey = '', baseUrl } = this.config;
    return createHash('sha256').update(`${baseUrl}\n${apiKey}`).digest('hex').slice(0, 16);
  }

  private async readFileCache(): Promise<CachedToken | undefined> {
    const file = this.config.tokenCacheFile;
    if (!file) return undefined;
    try {
      const data: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (isCachedToken(data) && data.owner === this.owner()) return data;
    } catch {
      // Missing or corrupt cache file: fall through and request a new token.
    }
    return undefined;
  }

  private async writeFileCache(cached: CachedToken): Promise<void> {
    const file = this.config.tokenCacheFile;
    if (!file) return;
    try {
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify({ ...cached, owner: this.owner() }), { mode: 0o600 });
    } catch {
      // The file cache is best effort; the in-memory token is still valid.
    }
  }
}

/** Reads the `exp` claim (seconds) from a JWT payload without verifying the signature. */
export function decodeJwtExp(token: string): number | undefined {
  const parts = token.split('.');
  if (parts.length !== 3) return undefined;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const exp = (payload as { exp?: unknown } | null)?.exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : undefined;
  } catch {
    return undefined;
  }
}

function isFresh(cached: CachedToken): boolean {
  return Date.now() < cached.refreshAt;
}

function isCachedToken(data: unknown): data is CachedToken {
  const d = data as Partial<CachedToken> | null;
  return typeof d?.token === 'string' && typeof d.refreshAt === 'number';
}
