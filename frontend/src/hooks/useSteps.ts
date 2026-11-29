import { useEffect, useState } from 'react';
import { fetchSteps, type DailySteps } from '../api/steps.ts';

export interface StepsState {
  loading: boolean;
  error?: Error;
  data?: DailySteps[];
}

/** Settled outcome of one fetch, tagged with the `days` it was for. */
interface Result {
  days: number;
  error?: Error;
  data?: DailySteps[];
}

/** Loads daily steps for the last `days` days; refetches when `days` changes. */
export function useSteps(days = 7): StepsState {
  const [result, setResult] = useState<Result>();

  useEffect(() => {
    let current = true; // ignore responses that arrive after unmount or a `days` change
    fetchSteps(days).then(
      (data) => current && setResult({ days, data }),
      (err: unknown) =>
        current && setResult({ days, error: err instanceof Error ? err : new Error(String(err)) }),
    );
    return () => {
      current = false;
    };
  }, [days]);

  // A result for a previous `days` value is stale: report loading until the new one lands.
  if (result?.days !== days) return { loading: true };
  return { loading: false, error: result.error, data: result.data };
}
