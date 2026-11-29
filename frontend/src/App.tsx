import './App.css';
import { useSteps } from './hooks/useSteps.ts';

function weekday(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short' });
}

function App() {
  const { loading, error, data } = useSteps(7);

  return (
    <main>
      <h1>mycoach</h1>
      <h2>Steps, last 7 days</h2>
      {loading && <p>Loading…</p>}
      {error && <p role="alert">Could not load steps: {error.message}</p>}
      {data && (
        <table>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Date</th>
              <th scope="col" className="num">
                Steps
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map(({ date, steps }) => (
              <tr key={date}>
                <td>{weekday(date)}</td>
                <td>{date}</td>
                <td className="num">{steps.toLocaleString('en-US')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

export default App;
