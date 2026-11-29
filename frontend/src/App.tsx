import './App.css';
import type { DailySteps } from './api/steps.ts';
import { useSteps } from './hooks/useSteps.ts';

const DAYS = 7;

/** `date` (local) as YYYY-MM-DD, the format the API uses. */
function toLocalDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function weekday(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
}

/** YYYY-MM-DD → MM/DD, short enough to fit under a bar. */
function shortDate(date: string): string {
  return `${date.slice(5, 7)}/${date.slice(8, 10)}`;
}

const formatSteps = (n: number) => n.toLocaleString('en-US');

// Chart geometry, in viewBox units. The SVG scales to the container width.
const CHART = { width: 420, height: 220, top: 24, bottom: 40, barGap: 14 };

function StepsChart({ data, today }: { data: DailySteps[]; today: string }) {
  const plotHeight = CHART.height - CHART.top - CHART.bottom;
  const baseline = CHART.top + plotHeight;
  const slot = CHART.width / data.length;
  // Scale to the tallest bar or goal, with headroom so its label fits.
  const max = Math.max(1, ...data.flatMap((d) => [d.steps, d.goal ?? 0])) * 1.1;
  const y = (value: number) => baseline - (value / max) * plotHeight;

  return (
    <svg
      className="chart"
      viewBox={`0 0 ${CHART.width} ${CHART.height}`}
      role="img"
      aria-label={`Bar chart of daily steps, last ${data.length} days`}
    >
      <line className="axis" x1={0} x2={CHART.width} y1={baseline} y2={baseline} />
      {data.map(({ date, steps, goal }, i) => {
        const x = i * slot + CHART.barGap / 2;
        const barWidth = slot - CHART.barGap;
        const center = x + barWidth / 2;
        const met = goal !== undefined && steps >= goal;
        const classes = ['bar', met && 'met', steps === 0 && 'zero', date === today && 'today'];
        return (
          <g key={date} data-testid="bar">
            <title>
              {`${weekday(date)} ${date}: ${formatSteps(steps)} steps` +
                (goal !== undefined ? ` (goal ${formatSteps(goal)})` : '')}
            </title>
            <rect
              className={classes.filter(Boolean).join(' ')}
              x={x}
              y={y(steps)}
              width={barWidth}
              height={baseline - y(steps)}
            />
            {goal !== undefined && (
              <line className="goal" x1={x - 3} x2={x + barWidth + 3} y1={y(goal)} y2={y(goal)} />
            )}
            <text className="value" x={center} y={y(steps) - 6}>
              {formatSteps(steps)}
            </text>
            <text className="label" x={center} y={baseline + 16}>
              {weekday(date)}
            </text>
            <text className="label" x={center} y={baseline + 32}>
              {shortDate(date)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function StepsTable({ data, today }: { data: DailySteps[]; today: string }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Date</th>
            <th scope="col" className="num">
              Steps
            </th>
            <th scope="col" className="num">
              Goal
            </th>
          </tr>
        </thead>
        <tbody>
          {data.map(({ date, steps, goal }) => (
            <tr
              key={date}
              className={date === today ? 'today' : undefined}
              aria-current={date === today ? 'date' : undefined}
            >
              <td>{weekday(date)}</td>
              <td>{date}</td>
              <td className="num">{formatSteps(steps)}</td>
              <td className="num">{goal !== undefined ? formatSteps(goal) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function App() {
  const { loading, error, data, retry } = useSteps(DAYS);
  const today = toLocalDate(new Date());
  const empty = data !== undefined && data.every((d) => d.steps === 0); // also true for []

  return (
    <main>
      <h1>mycoach</h1>
      <h2>Steps, last {DAYS} days</h2>
      {loading && (
        <p className="status" role="status">
          Loading…
        </p>
      )}
      {error && (
        <div className="status error" role="alert">
          <p>Could not load steps: {error.message}</p>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {empty && <p className="status">No steps recorded in the last {DAYS} days.</p>}
      {data && !empty && (
        <>
          <StepsChart data={data} today={today} />
          <StepsTable data={data} today={today} />
        </>
      )}
    </main>
  );
}

export default App;
