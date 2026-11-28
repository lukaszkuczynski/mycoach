import type { GarminConfig } from './config.js';
import { GarminUnavailableError, errorForResponse } from './errors.js';
import { garminFetch } from './http.js';
import type { GarminTokenProvider } from './auth.js';
import { parseSteps, type DailySteps } from './steps.js';

/** Garmin accepts at most this many days per steps request. */
export const MAX_DAYS_PER_REQUEST = 28;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What route handlers depend on, so tests can pass a fake. */
export interface StepsSource {
  getDailySteps(from: string, to: string): Promise<DailySteps[]>;
}

export class GarminClient implements StepsSource {
  constructor(
    private readonly tokens: Pick<GarminTokenProvider, 'getToken'>,
    private readonly config: Pick<GarminConfig, 'baseUrl' | 'timeoutMs'>,
  ) {}

  /**
   * Daily steps for `from`..`to` (YYYY-MM-DD, inclusive), oldest first. Long ranges are
   * fetched sequentially in chunks of at most 28 days.
   */
  async getDailySteps(from: string, to: string): Promise<DailySteps[]> {
    const raw: unknown[] = [];
    for (const [start, end] of splitRange(from, to, MAX_DAYS_PER_REQUEST)) {
      const chunk = await this.getJson(`/usersummary-service/stats/steps/daily/${start}/${end}`);
      if (!Array.isArray(chunk)) {
        throw new GarminUnavailableError('Unexpected Garmin steps response: expected an array');
      }
      raw.push(...chunk);
    }
    return parseSteps(raw);
  }

  /** GET with the bearer token; on a 401 it refreshes the token and retries once. */
  private async getJson(path: string): Promise<unknown> {
    let res = await this.get(path, await this.tokens.getToken());
    if (res.status === 401) {
      await res.body?.cancel(); // release the connection before retrying
      res = await this.get(path, await this.tokens.getToken({ forceRefresh: true }));
    }
    if (!res.ok) throw errorForResponse(res, `Garmin GET ${path}`);
    try {
      return await res.json();
    } catch (err) {
      throw new GarminUnavailableError('Garmin returned invalid JSON', { cause: err });
    }
  }

  private get(path: string, token: string): Promise<Response> {
    return garminFetch(
      `${this.config.baseUrl}${path}`,
      { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } },
      this.config.timeoutMs,
    );
  }
}

/** Splits an inclusive YYYY-MM-DD range into consecutive chunks of at most `maxDays`. */
export function splitRange(from: string, to: string, maxDays: number): [string, string][] {
  const start = parseDate(from);
  const end = parseDate(to);
  if (start > end) throw new RangeError(`Range start ${from} is after end ${to}`);

  const chunks: [string, string][] = [];
  for (let t = start; t <= end; t += maxDays * DAY_MS) {
    chunks.push([formatDate(t), formatDate(Math.min(t + (maxDays - 1) * DAY_MS, end))]);
  }
  return chunks;
}

function parseDate(value: string): number {
  const t = Date.parse(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(t) || formatDate(t) !== value) {
    throw new RangeError(`Invalid date "${value}", expected YYYY-MM-DD`);
  }
  return t;
}

function formatDate(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}
