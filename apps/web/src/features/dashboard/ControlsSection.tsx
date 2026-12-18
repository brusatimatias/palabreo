import type { Command } from '@palabreo/shared';
import { copy } from '../../copy';
import { useDashboard } from './context';
import { GameControls } from './GameControls';
import { GameStatus } from './GameStatus';
import styles from './ControlsSection.module.css';
import { Section } from './Section';

/** "Partida" (§7.13): chat status, where the game is and its controls. */
export function ControlsSection() {
  const { me, game, socketStatus, send, dismissRejection } = useDashboard();

  function handleCommand(command: Command) {
    dismissRejection();
    send(command);
  }

  return (
    <Section title={copy.dashboard.sections.controls}>
      {game.game.synced ? (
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
    </Section>
  );
}
