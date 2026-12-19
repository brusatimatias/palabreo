// The game engine's database access (EngineStore) on top of the repositories. The engine only
// sees this interface, so it stays free of database imports (§5.2).
import type { EngineStore } from '../engine/game-engine';
import type { Database } from './client';
import { findBoardCandidates, markBoardPlayed } from './repositories/boards';
import {
  createGameSession,
  endGameSession,
  findResumableGame,
  saveLevelSnapshot,
} from './repositories/game-sessions';
import { touchRoom, touchRoomOfGameSession } from './repositories/rooms';
import { getSettings } from './repositories/settings';

export function createEngineStore(db: Database): EngineStore {
  return {
    getSettings: (channelId) => getSettings(db, channelId),
    findBoardCandidates: (channelId, length, now, limit) =>
      findBoardCandidates(db, { streamerId: channelId, length, now, limit }),
    markBoardPlayed: (channelId, boardId, playedAt) =>
      markBoardPlayed(db, { streamerId: channelId, boardId, playedAt }),
    // A game starting and a level ending are activity for a room (§13.7); for a streamer's
    // channel the touch updates nothing.
    createGameSession: async (channelId, region, startedAt) => {
      const sessionId = await createGameSession(db, { streamerId: channelId, region, startedAt });
      await touchRoom(db, channelId, startedAt);
      return sessionId;
    },
    saveLevelSnapshot: async (sessionId, saved, stats) => {
      await saveLevelSnapshot(db, sessionId, { ...stats, snapshot: { version: 1, ...saved } });
      await touchRoomOfGameSession(db, sessionId, new Date());
    },
    endGameSession: (sessionId, stats, endedAt) =>
      endGameSession(db, sessionId, { ...stats, endedAt }),
    findResumableGame: async (channelId) => {
      const game = await findResumableGame(db, channelId);
      if (!game) return null;
      const { level, region, settings, ranking } = game.snapshot;
      return { sessionId: game.id, saved: { level, region, settings, ranking } };
    },
  };
}
