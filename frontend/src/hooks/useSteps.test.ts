import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchSteps, type DailySteps } from '../api/steps.ts';
import { useSteps } from './useSteps.ts';

vi.mock('../api/steps.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/steps.ts')>()),
  fetchSteps: vi.fn(),
}));

const mockedFetchSteps = vi.mocked(fetchSteps);
const week: DailySteps[] = [{ date: '2026-11-29', steps: 5000 }];

afterEach(() => {
  vi.resetAllMocks();
});

describe('useSteps', () => {
  it('starts loading, then returns data', async () => {
    mockedFetchSteps.mockResolvedValue(week);

    const { result } = renderHook(() => useSteps());
    expect(result.current).toEqual({ loading: true, retry: expect.any(Function) });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({
      loading: false,
      data: week,
      error: undefined,
      retry: expect.any(Function),
    });
    expect(mockedFetchSteps).toHaveBeenCalledWith(7);
  });

  it('returns the error when the fetch fails', async () => {
    const error = new ApiError(502, 'GARMIN_UNAVAILABLE', 'Garmin is down');
    mockedFetchSteps.mockRejectedValue(error);

    const { result } = renderHook(() => useSteps(3));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toEqual({
      loading: false,
      error,
      data: undefined,
      retry: expect.any(Function),
    });
  });

  it('goes back to loading and ignores the stale response when days changes', async () => {
    let resolveFirst!: (data: DailySteps[]) => void;
    mockedFetchSteps
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(week);

    const { result, rerender } = renderHook(({ days }) => useSteps(days), {
      initialProps: { days: 7 },
    });
    rerender({ days: 1 });
    await waitFor(() => expect(result.current.data).toBe(week));

    await act(async () => resolveFirst([{ date: '2026-11-23', steps: 1 }])); // late, for days=7
    expect(result.current.data).toBe(week);
  });

  it('retry refetches, reporting loading until the new response lands', async () => {
    let resolveRetry!: (data: DailySteps[]) => void;
    mockedFetchSteps
      .mockRejectedValueOnce(new Error('offline'))
      .mockReturnValueOnce(new Promise((resolve) => (resolveRetry = resolve)));

    const { result } = renderHook(() => useSteps());
    await waitFor(() => expect(result.current.error?.message).toBe('offline'));

    act(() => result.current.retry());
    expect(result.current.loading).toBe(true);
    expect(mockedFetchSteps).toHaveBeenCalledTimes(2);

    await act(async () => resolveRetry(week));
    expect(result.current).toMatchObject({ loading: false, data: week, error: undefined });
  });
});
