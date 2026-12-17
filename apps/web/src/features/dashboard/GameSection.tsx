import type { Command } from '@palabreo/shared';
import { copy } from '../../copy';
import { ChatSimulator } from './ChatSimulator';
import { useDashboard } from './context';
import { GameControls } from './GameControls';
import styles from './GameSection.module.css';
import { GameStatus } from './GameStatus';
import { OverlayPreview } from './OverlayPreview';
import { Ranking } from './Ranking';
import { Section } from './Section';

/** "Partida" (§7.9): chat status, game controls, live preview and ranking. */
export function GameSection() {
  const { me, game, socketStatus, send, dismissRejection } = useDashboard();
  const synced = game.game.synced;

  function handleCommand(command: Command) {
    dismissRejection();
    send(command);
  }

  return (
    <Section title={copy.dashboard.nav.game}>
      {synced ? (
        <>
          <GameStatus game={game.game} platform={me.platform} />
          <GameControls
            phase={game.game.phase}
            resumable={game.resumable}
            disabled={socketStatus !== 'open'}
            rejection={game.rejection}
            onCommand={handleCommand}
          />
        </>
      ) : (
        <p role="status" className={styles.connecting}>
          {copy.dashboard.connecting}
        </p>
      )}
      <div className={styles.columns}>
        <div className={styles.main}>
          <OverlayPreview overlayUrl={me.overlayUrl} />
          {import.meta.env.DEV && <ChatSimulator />}
        </div>
        <Ranking ranking={game.ranking} />
      </div>
    </Section>
  );
}
