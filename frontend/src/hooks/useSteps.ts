import { useCallback, useEffect, useState } from 'react';
import { fetchSteps, type DailySteps } from '../api/steps.ts';

export interface StepsState {
  loading: boolean;
  error?: Error;
  data?: DailySteps[];
  /** Fetches again; state goes back to loading until the new response lands. */
  retry: () => void;
}

/** Settled outcome of one fetch, tagged with the request (`days`, `attempt`) it was for. */
interface Result {
  days: number;
  attempt: number;
  error?: Error;
  data?: DailySteps[];
}

/** Loads daily steps for the last `days` days; refetches when `days` changes or on `retry()`. */
export function useSteps(days = 7): StepsState {
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let current = true; // ignore responses that arrive after unmount or a newer request
    fetchSteps(days).then(
      (data) => current && setResult({ days, attempt, data }),
      (err: unknown) =>
        current &&
        setResult({ days, attempt, error: err instanceof Error ? err : new Error(String(err)) }),
    );
    return () => {
      current = false;
    };
  }, [days, attempt]);

  // A result for an earlier request is stale: report loading until the new one lands.
  if (result?.days !== days || result.attempt !== attempt) return { loading: true, retry };
  return { loading: false, error: result.error, data: result.data, retry };
}
