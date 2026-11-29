import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchSteps, type DailySteps } from './api/steps.ts';
import App from './App.tsx';

vi.mock('./api/steps.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api/steps.ts')>()),
  fetchSteps: vi.fn(),
}));

const mockedFetchSteps = vi.mocked(fetchSteps);

const week: DailySteps[] = [
  { date: '2026-11-23', steps: 4200, goal: 8000 },
  { date: '2026-11-24', steps: 9100, goal: 8000 },
  { date: '2026-11-25', steps: 0, goal: 8000 },
  { date: '2026-11-26', steps: 12345 },
  { date: '2026-11-27', steps: 7000, goal: 8000 },
  { date: '2026-11-28', steps: 8000, goal: 8000 },
  { date: '2026-11-29', steps: 3100, goal: 8000 },
];

beforeEach(() => {
  // Fake only Date, so promises and testing-library's waitFor keep real timers.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 29, 10, 0)); // local 2026-11-29
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('App', () => {
  it('shows loading, then a chart and a table of the 7 days', async () => {
    mockedFetchSteps.mockResolvedValue(week);
    render(<App />);

    expect(screen.getByRole('status')).toHaveProperty('textContent', 'Loading…');
    const chart = await screen.findByRole('img', { name: /bar chart of daily steps/i });
    expect(mockedFetchSteps).toHaveBeenCalledWith(7);
    expect(screen.queryByRole('status')).toBeNull();

    const bars = within(chart).getAllByTestId('bar');
    expect(bars).toHaveLength(7);
    expect(bars[0].textContent).toBe('Mon 2026-11-23: 4,200 steps (goal 8,000)4,200Mon11/23');
    expect(bars[3].textContent).toContain('12,345 steps'); // no goal

    const rows = screen.getAllByRole('row').slice(1); // skip the header row
    expect(
      rows.map((r) => [...(r as HTMLTableRowElement).cells].map((c) => c.textContent)),
    ).toEqual([
      ['Mon', '2026-11-23', '4,200', '8,000'],
      ['Tue', '2026-11-24', '9,100', '8,000'],
      ['Wed', '2026-11-25', '0', '8,000'],
      ['Thu', '2026-11-26', '12,345', '—'],
      ['Fri', '2026-11-27', '7,000', '8,000'],
      ['Sat', '2026-11-28', '8,000', '8,000'],
      ['Sun', '2026-11-29', '3,100', '8,000'],
    ]);
  });

  it("highlights today's row and bar", async () => {
    mockedFetchSteps.mockResolvedValue(week);
    render(<App />);
    const chart = await screen.findByRole('img');

    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.filter((r) => r.getAttribute('aria-current') === 'date')).toEqual([rows[6]]);
    expect(rows[6].className).toBe('today');

    const todayBars = chart.querySelectorAll('rect.today');
    expect(todayBars).toHaveLength(1);
    expect(within(chart).getAllByTestId('bar')[6].contains(todayBars[0])).toBe(true);
  });

  it('highlights nothing when the browser date is outside the range', async () => {
    vi.setSystemTime(new Date(2026, 10, 30, 0, 30)); // browser already on the next day
    mockedFetchSteps.mockResolvedValue(week);
    render(<App />);
    const chart = await screen.findByRole('img');

    expect(screen.getAllByRole('row').some((r) => r.hasAttribute('aria-current'))).toBe(false);
    expect(chart.querySelector('rect.today')).toBeNull();
  });

  it('styles bars by goal: met, zero, and goal ticks only where a goal exists', async () => {
    mockedFetchSteps.mockResolvedValue(week);
    render(<App />);
    const chart = await screen.findByRole('img');

    const rects = [...chart.querySelectorAll('rect')];
    expect(rects.map((r) => r.classList.contains('met'))).toEqual([
      false,
      true,
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(rects[2].classList.contains('zero')).toBe(true);
    expect(chart.querySelectorAll('line.goal')).toHaveLength(6);
  });

  it('shows the error with a retry that refetches', async () => {
    mockedFetchSteps
      .mockRejectedValueOnce(new ApiError(502, 'GARMIN_UNAVAILABLE', 'Garmin is down'))
      .mockResolvedValueOnce(week);
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Could not load steps: Garmin is down');

    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading…');

    await screen.findByRole('img');
    expect(mockedFetchSteps).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an empty list', []],
    ['all zero days', week.map((d) => ({ ...d, steps: 0 }))],
  ])('shows the empty state for %s', async (_, data: DailySteps[]) => {
    mockedFetchSteps.mockResolvedValue(data);
    render(<App />);

    expect(await screen.findByText('No steps recorded in the last 7 days.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
