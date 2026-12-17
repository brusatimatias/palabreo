// The engine's store on the real repositories: what a level saves is what "Continuar" reads back
// (§12), and board candidates come with their raw answers for the engine to parse.
import { DEFAULT_SETTINGS, type RankingEntry } from '@palabreo/shared';
import { expect, it } from 'vitest';
import { createEngineStore } from '../../src/db/engine-store';
import { boards } from '../../src/db/schema';
import { describeWithDb, insertStreamer } from '../helpers/db';

const startedAt = new Date('2026-12-17T12:00:00Z');
const ranking: RankingEntry[] = [
  { player: { userId: 'u1', username: 'Ana' }, points: 42, words: 7 },
];

describeWithDb('engine store', (db) => {
  it('reads back the game a level saved, to continue it', async () => {
    const store = createEngineStore(db());
    const streamerId = await insertStreamer(db());
    const sessionId = await store.createGameSession(streamerId, 'rioplatense', startedAt);
    expect(await store.findResumableGame(streamerId)).toBeNull();

    const saved = { level: 3, region: 'rioplatense' as const, settings: DEFAULT_SETTINGS, ranking };
    await store.saveLevelSnapshot(sessionId, saved, {
      maxLevel: 2,
      totalWords: 7,
      playersCount: 1,
    });
    expect(await store.findResumableGame(streamerId)).toEqual({ sessionId, saved });

    await store.endGameSession(
      sessionId,
      { maxLevel: 3, totalWords: 9, playersCount: 1 },
      startedAt,
    );
    expect(await store.findResumableGame(streamerId)).toBeNull();
  });

  it('gives board candidates with their stored answers and records plays', async () => {
    const store = createEngineStore(db());
    const streamerId = await insertStreamer(db());
    const answers = [{ normalized: 'mano', display: 'mano', regions: 1 }];
    const [board] = await db()
      .insert(boards)
      .values({ seed: 'camino', displayLetters: 'acimno', length: 6, answers })
      .returning({ id: boards.id });
    if (!board) throw new Error('No board inserted');

    expect(await store.findBoardCandidates(streamerId, 6, startedAt, 10)).toEqual([
      expect.objectContaining({ id: board.id, seed: 'camino', answers }),
    ]);
    await store.markBoardPlayed(streamerId, board.id, startedAt);
    expect(await store.findBoardCandidates(streamerId, 7, startedAt, 10)).toEqual([]);
  });
});
