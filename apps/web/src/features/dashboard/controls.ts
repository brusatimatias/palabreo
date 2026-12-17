// Which game controls the "Partida" section offers in each phase (§2, §7.9, §12).
import type { Command, GamePhase } from '@palabreo/shared';
import type { ButtonVariant } from '../../design/Button';
import { copy } from '../../copy';

export type GameControl = { command: Command; label: string; variant: ButtonVariant };

const labels = copy.dashboard.game.controls;

const pause: GameControl = {
  command: { type: 'game.pause' },
  label: labels.pause,
  variant: 'secondary',
};
const resume: GameControl = {
  command: { type: 'game.resume' },
  label: labels.resume,
  variant: 'primary',
};
const shuffle: GameControl = {
  command: { type: 'letters.shuffle' },
  label: labels.shuffle,
  variant: 'secondary',
};
const skip: GameControl = {
  command: { type: 'game.skipLevel' },
  label: labels.skip,
  variant: 'secondary',
};
const stop: GameControl = { command: { type: 'game.stop' }, label: labels.stop, variant: 'danger' };

/**
 * - No game: "Iniciar", or, with a game saved before a restart, "Continuar desde el nivel X" and
 *   "Empezar de nuevo".
 * - Playing / paused: pause or resume, shuffle, skip level, stop.
 * - Level end: the next level starts by itself; only stop.
 * - Game over: play again from level 1, or stop (back to the waiting screen).
 */
export function controlsFor(phase: GamePhase, resumable: { level: number } | null): GameControl[] {
  switch (phase) {
    case 'idle':
      return resumable
        ? [
            {
              command: { type: 'game.start', from: 'saved' },
              label: labels.continue(resumable.level),
              variant: 'primary',
            },
            {
              command: { type: 'game.start', from: 'new' },
              label: labels.startOver,
              variant: 'secondary',
            },
          ]
        : [
            {
              command: { type: 'game.start', from: 'new' },
              label: labels.start,
              variant: 'primary',
            },
          ];
    case 'playing':
      return [pause, shuffle, skip, stop];
    case 'paused':
      return [resume, shuffle, skip, stop];
    case 'levelEnd':
      return [stop];
    case 'gameOver':
      return [
        { command: { type: 'game.restart' }, label: labels.playAgain, variant: 'primary' },
        stop,
      ];
  }
}
