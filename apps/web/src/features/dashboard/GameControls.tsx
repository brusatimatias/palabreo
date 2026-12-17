import type { Command, GamePhase } from '@palabreo/shared';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { controlsFor } from './controls';
import styles from './GameControls.module.css';
import type { CommandRejection } from './state';

export type GameControlsProps = {
  phase: GamePhase;
  resumable: { level: number } | null;
  /** Disabled until the game socket is open and synced. */
  disabled: boolean;
  rejection: CommandRejection | null;
  onCommand: (command: Command) => void;
};

/** The big game buttons for the current phase (§7.9), and why the last command failed. */
export function GameControls({
  phase,
  resumable,
  disabled,
  rejection,
  onCommand,
}: GameControlsProps) {
  return (
    <div className={styles.controls}>
      <div role="group" aria-label={copy.dashboard.game.controlsLabel} className={styles.buttons}>
        {controlsFor(phase, resumable).map((control) => (
          <Button
            key={control.label}
            size="lg"
            variant={control.variant}
            disabled={disabled}
            onClick={() => onCommand(control.command)}
          >
            {control.label}
          </Button>
        ))}
      </div>
      {rejection && (
        <p key={rejection.id} role="alert" className={styles.rejected}>
          {copy.dashboard.game.rejected[rejection.reason]}
        </p>
      )}
    </div>
  );
}
