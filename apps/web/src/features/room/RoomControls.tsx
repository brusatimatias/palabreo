import type { Command } from '@palabreo/shared';
import { copy } from '../../copy';
import { Section } from '../dashboard/Section';
import { GameControls } from '../dashboard/GameControls';
import type { DashboardState } from '../dashboard/state';

export type RoomControlsProps = {
  page: DashboardState;
  /** Disabled until the room socket is open. */
  disabled: boolean;
  onCommand: (command: Command) => void;
};

/**
 * The host's "Partida" (§13.6): the game page's controls for each phase (start, pause, resume,
 * shuffle, skip, stop, "Continuar desde el nivel X"), without the chat status a room hasn't got.
 */
export function RoomControls({ page, disabled, onCommand }: RoomControlsProps) {
  return (
    <Section title={copy.dashboard.sections.controls}>
      <GameControls
        phase={page.game.phase}
        resumable={page.resumable}
        disabled={disabled || !page.game.synced}
        rejection={page.rejection}
        onCommand={onCommand}
      />
    </Section>
  );
}
