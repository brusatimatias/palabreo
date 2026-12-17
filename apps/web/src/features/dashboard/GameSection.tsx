import { copy } from '../../copy';
import { useDashboard } from './context';
import { Section } from './Section';

/** "Partida" (§7.9): chat status, game controls, live preview and ranking. */
export function GameSection() {
  const { game } = useDashboard();
  return (
    <Section title={copy.dashboard.nav.game}>
      {!game.game.synced && <p role="status">{copy.dashboard.connecting}</p>}
    </Section>
  );
}
