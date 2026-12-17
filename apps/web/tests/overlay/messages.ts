// Server messages for the overlay tests, valid against the shared schemas.
import type { ServerEventOf, ServerMessage } from '@palabreo/shared';

export const T0 = 1_000_000;

export const juli = { userId: 'dev:juli', username: 'juli' };
export const pepe = { userId: 'dev:pepe', username: 'pepe' };

export function roundStarted(
  overrides: Partial<ServerEventOf<'round.started'>> = {},
): ServerEventOf<'round.started'> {
  return {
    type: 'round.started',
    level: 1,
    region: 'general',
    letters: ['c', 'a', 'm', 'i', 'n', 'o'],
    slots: [
      { index: 0, length: 3 },
      { index: 1, length: 4 },
      { index: 2, length: 6 },
    ],
    goal: 2,
    endsAt: T0 + 120_000,
    serverNow: T0,
    ...overrides,
  };
}

export function snapshot(
  overrides: Partial<ServerEventOf<'state.snapshot'>> = {},
): ServerEventOf<'state.snapshot'> {
  return {
    type: 'state.snapshot',
    serverNow: T0,
    phase: 'idle',
    connection: 'connected',
    overlay: { layout: 'full', soundEnabled: true },
    round: null,
    levelEnd: null,
    gameOver: null,
    ranking: [],
    resumable: null,
    ...overrides,
  };
}

export function wordFound(slotIndex: number, word: string, player = juli): ServerMessage {
  return { type: 'word.found', slotIndex, word, player, points: 5, isFullWord: false };
}
