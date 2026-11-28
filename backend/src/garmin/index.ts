import { GarminTokenProvider } from './auth.js';
import { GarminClient } from './client.js';
import { loadGarminConfig } from './config.js';

export { GarminTokenProvider } from './auth.js';
export { GarminClient, type StepsSource } from './client.js';
export { loadGarminConfig, type GarminConfig } from './config.js';
export * from './errors.js';
export { parseSteps, type DailySteps } from './steps.js';

/** Builds a ready-to-use client from environment variables. */
export function createGarminClient(env: NodeJS.ProcessEnv = process.env): GarminClient {
  const config = loadGarminConfig(env);
  return new GarminClient(new GarminTokenProvider(config), config);
}
