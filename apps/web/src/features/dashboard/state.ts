// Dashboard client state (§5.3–5.5, §7.9): the overlay's reducer for the game itself, plus what
// only the dashboard shows: the game ranking, the saved game it can continue and the last
// rejected command.
import {
  addPoints,
  type CommandRejectedMessage,
  type RankingEntry,
  type ServerMessage,
} from '@palabreo/shared';
import { initialOverlayState, overlayReducer, type OverlayState } from '../overlay/state';

export type CommandRejection = Pick<CommandRejectedMessage, 'command' | 'reason'> & {
  /** Changes with every rejection, so the same one twice shows again. */
  id: number;
};

export type DashboardState = {
  game: OverlayState;
  /** Game ranking: from the snapshot, then updated by every `word.found`. */
  ranking: RankingEntry[];
  /** A game interrupted by a restart that "Continuar" can resume (§12). */
  resumable: { level: number } | null;
  rejection: CommandRejection | null;
};

export type DashboardAction =
  { type: 'message'; message: ServerMessage; receivedAt: number } | { type: 'rejection.dismissed' };

export const initialDashboardState: DashboardState = {
  game: initialOverlayState,
  ranking: [],
  resumable: null,
  rejection: null,
};

export function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  if (action.type === 'rejection.dismissed') return { ...state, rejection: null };

  const { message } = action;
  const next = { ...state, game: overlayReducer(state.game, action) };
  switch (message.type) {
    case 'state.snapshot':
      return { ...next, ranking: message.ranking, resumable: message.resumable };
    case 'word.found':
      return { ...next, ranking: addPoints(state.ranking, message.player, message.points) };
    case 'command.rejected':
      return {
        ...next,
        rejection: {
          id: (state.rejection?.id ?? 0) + 1,
          command: message.command,
          reason: message.reason,
        },
      };
    default:
      return next;
  }
}
