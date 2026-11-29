import express, { type Express } from 'express';
import type { StepsSource } from './garmin/index.js';
import { errorHandler, notFound } from './http/errors.js';
import { stepsRouter } from './routes/steps.js';

export interface AppDeps {
  steps: StepsSource;
  /** Clock used to decide what "today" is; injectable for tests. */
  now?: () => Date;
}

/** Builds the Express app without listening, so tests can drive it with supertest. */
export function createApp({ steps, now }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.use('/api', stepsRouter(steps, now));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
