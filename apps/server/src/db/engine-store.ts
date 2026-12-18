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
import { getSettings } from './repositories/settings';

export function createEngineStore(db: Database): EngineStore {
  return {
    getSettings: (channelId) => getSettings(db, channelId),
    findBoardCandidates: (channelId, length, now, limit) =>
      findBoardCandidates(db, { streamerId: channelId, length, now, limit }),
    markBoardPlayed: (channelId, boardId, playedAt) =>
      markBoardPlayed(db, { streamerId: channelId, boardId, playedAt }),
    createGameSession: (channelId, region, startedAt) =>
      createGameSession(db, { streamerId: channelId, region, startedAt }),
    saveLevelSnapshot: (sessionId, saved, stats) =>
      saveLevelSnapshot(db, sessionId, { ...stats, snapshot: { version: 1, ...saved } }),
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
