export const DEFAULT_BASE_URL = 'https://personal.connectapi.garmin.com';
export const DEFAULT_TIMEOUT_MS = 10_000;

export interface GarminConfig {
  /** Missing key is reported as `GarminAuthError` on first use, so the server can still start. */
  apiKey?: string;
  baseUrl: string;
  timeoutMs: number;
  /** When set, the bearer token is also cached in this file (keep it git-ignored). */
  tokenCacheFile?: string;
}

export function loadGarminConfig(env: NodeJS.ProcessEnv = process.env): GarminConfig {
  const timeoutMs = Number(env.GARMIN_TIMEOUT_MS);
  return {
    apiKey: env.GARMIN_PERSONAL_API_KEY?.trim() || undefined,
    baseUrl: (env.GARMIN_PERSONAL_API_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, ''),
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
    tokenCacheFile: env.GARMIN_TOKEN_CACHE_FILE?.trim() || undefined,
  };
}
