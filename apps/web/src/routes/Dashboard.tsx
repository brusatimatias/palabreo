import { copy } from '../copy';

export function Dashboard() {
  return (
    <main>
      <h1>{copy.dashboard.title}</h1>
      <p>{copy.dashboard.connecting}</p>
    </main>
  );
}
