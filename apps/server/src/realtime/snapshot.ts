// `state.snapshot` (§5.3, §5.4): everything a client needs to draw the game from scratch, built
// from the engine's state. Answers stay hidden until the round ends: only slot lengths, found
// words and, after the round, the revealed ones travel.
import type {
  ConnectionStatus,
  RoomPlayerState,
  RoomSnapshotEvent,
  RoundState,
  ServerEventOf,
} from '@palabreo/shared';
import type { GameState, Round } from '../engine';

export type StateSnapshot = ServerEventOf<'state.snapshot'>;

export type SnapshotContext = {
  connection: ConnectionStatus;
  soundEnabled: boolean;
  /** The saved level to continue from, when no game is running (§12). */
  resumable: { level: number } | null;
  serverNow: number;
};

function roundState(state: GameState, round: Round): RoundState {
  const ended = state.phase === 'levelEnd' || state.phase === 'gameOver';
  return {
    level: round.level,
    region: state.settings.dictionaryRegion,
    letters: [...round.letters],
    slots: round.board.answers.map((answer, index) => {
      const found = round.found[index] ?? null;
      return {
        index,
        length: answer.normalized.length,
        found,
        revealed: ended && !found ? answer.display : null,
      };
    }),
    goal: round.goal,
    goalReached: round.goalReached,
    endsAt: round.endsAt,
    remainingMs: round.remainingMs,
    locks: round.locks.map(({ player, releasesAt, remainingMs }) => ({
      player,
      releasesAt,
      remainingMs,
    })),
  };
}

/** What every snapshot says about the game, on the game page and in a room alike. */
type GameFields = Pick<StateSnapshot, 'phase' | 'round' | 'levelEnd' | 'gameOver' | 'ranking'> & {
  resumable: SnapshotContext['resumable'];
};

function gameFields(
  state: GameState | undefined,
  resumable: SnapshotContext['resumable'],
): GameFields {
  return {
    phase: state?.phase ?? 'idle',
    round: state?.round ? roundState(state, state.round) : null,
    levelEnd: state?.levelEnd ?? null,
    gameOver: state?.gameOver ?? null,
    ranking: state ? [...state.ranking] : [],
    resumable,
  };
}

/** The snapshot for a channel; `state` is undefined when no game was started since boot. */
export function buildSnapshot(
  state: GameState | undefined,
  context: SnapshotContext,
): StateSnapshot {
  return {
    type: 'state.snapshot',
    serverNow: context.serverNow,
    connection: context.connection,
    soundEnabled: context.soundEnabled,
    ...gameFields(state, context.resumable),
  };
}

/**
 * A room's snapshot (§5.3, §13.6): the same game state, without the sound (each device's own
 * preference) and with the player list. A room has no chat platform, so its link is always
 * `connected`; only the restart notice reaches it, as an event.
 */
export function buildRoomSnapshot(
  state: GameState | undefined,
  context: Pick<SnapshotContext, 'resumable' | 'serverNow'>,
  players: RoomPlayerState[],
): RoomSnapshotEvent {
  return {
    type: 'state.snapshot',
    serverNow: context.serverNow,
    connection: 'connected',
    ...gameFields(state, context.resumable),
    players,
  };
}
