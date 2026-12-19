// Room page client state (§13.3, §13.6): the game page's state (game view, ranking, saved game,
// rejected command) fed with the room's messages, plus the player list.
import type {
  RoomPlayerState,
  RoomServerMessage,
  RoomSnapshotEvent,
  ServerEventOf,
} from '@palabreo/shared';
import { type DashboardState, dashboardReducer, initialDashboardState } from '../dashboard/state';

export type RoomState = {
  page: DashboardState;
  players: RoomPlayerState[];
};

export type RoomAction =
  | {
      type: 'message';
      message: RoomServerMessage;
      receivedAt: number;
      /** This device's sound preference: a room's snapshot doesn't carry one (§13.6). */
      soundEnabled: boolean;
    }
  | { type: 'toast.dismissed'; id: number }
  | { type: 'rejection.dismissed' };

export const initialRoomState: RoomState = { page: initialDashboardState, players: [] };

/** The room's snapshot as the game page's reducers expect it: the device's sound, no players. */
export function pageSnapshot(
  snapshot: RoomSnapshotEvent,
  soundEnabled: boolean,
): ServerEventOf<'state.snapshot'> {
  return {
    type: 'state.snapshot',
    serverNow: snapshot.serverNow,
    phase: snapshot.phase,
    connection: snapshot.connection,
    soundEnabled,
    round: snapshot.round,
    levelEnd: snapshot.levelEnd,
    gameOver: snapshot.gameOver,
    ranking: snapshot.ranking,
    resumable: snapshot.resumable,
  };
}

export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  if (action.type !== 'message') return { ...state, page: dashboardReducer(state.page, action) };
  const { message, receivedAt } = action;
  switch (message.type) {
    case 'state.snapshot':
      return {
        players: message.players,
        page: dashboardReducer(state.page, {
          type: 'message',
          message: pageSnapshot(message, action.soundEnabled),
          receivedAt,
        }),
      };
    case 'room.players':
      return { ...state, players: message.players };
    case 'room.closed':
      // The page leaves the room view; the socket closes right after.
      return state;
    default:
      return {
        ...state,
        page: dashboardReducer(state.page, { type: 'message', message, receivedAt }),
      };
  }
}
