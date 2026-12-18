// GameEngine runtime with a fake store, a manual clock and manual timers: board choice, the
// timer loop, persistence moments and the command queue (§5.2, §12).
import { DEFAULT_SETTINGS, type Settings, regionBit } from '@palabreo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type EngineEvent,
  type EngineStore,
  type SavedGame,
  type StoredBoard,
  BOARD_CANDIDATES_PAGE,
  GameEngine,
  NEXT_ROUND_RETRY_MS,
} from '../../src/engine';
import { CAMINO, SECOND, T0, seededRandom } from './fixtures';

const CHANNEL = 'channel-1';
const SETTINGS: Settings = { ...DEFAULT_SETTINGS, roundSeconds: 60, lockSeconds: 0 };

/** A stored board built from a fixture: 15 answers valid everywhere. */
const stored = (id: number, seed: string, answers = CAMINO.answers): StoredBoard => ({
  id,
  seed,
  answers,
});

/** Boards by seed length, returned in order (the repository's "fresh first" order). */
type Catalog = Record<number, StoredBoard[]>;

function fakeStore(
  catalog: Catalog,
  resumable: { sessionId: number; saved: SavedGame } | null = null,
) {
  const store = {
    getSettings: vi.fn(() => Promise.resolve(SETTINGS)),
    findBoardCandidates: vi.fn((_channel: string, length: number, _now: Date, limit: number) =>
      Promise.resolve((catalog[length] ?? []).slice(0, limit)),
    ),
    markBoardPlayed: vi.fn(async () => {}),
    createGameSession: vi.fn(() => Promise.resolve(7)),
    saveLevelSnapshot: vi.fn(async () => {}),
    endGameSession: vi.fn(async () => {}),
    findResumableGame: vi.fn(() => Promise.resolve(resumable)),
  } satisfies EngineStore;
  return store;
}

const DEFAULT_CATALOG: Catalog = {
  6: [stored(1, 'camino'), stored(2, 'camion')],
  7: [stored(3, 'caminos')],
};

let now: number;
let timers: { at: number; callback: () => void; active: boolean }[];
let events: EngineEvent[];
let errors: unknown[];

beforeEach(() => {
  now = T0;
  timers = [];
  events = [];
  errors = [];
});

function createEngine(store: EngineStore) {
  return new GameEngine({
    store,
    emit: (_channel, emitted) => events.push(...emitted),
    onError: (_channel, error) => errors.push(error),
    now: () => now,
    random: seededRandom(),
    setTimer: (callback, delayMs) => {
      const timer = { at: now + delayMs, callback, active: true };
      timers.push(timer);
      return { cancel: () => (timer.active = false) };
    },
  });
}

/** Lets queued promises (commands, timer work, background writes) run. */
async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

/** Moves the clock to `to`, firing every timer due by then, in order. */
async function advanceTo(to: number) {
  for (;;) {
    const due = timers.filter((t) => t.active && t.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    now = due.at;
    due.active = false;
    due.callback();
    await settle();
  }
  now = to;
}

const activeTimers = () => timers.filter((t) => t.active);
const types = () => events.map((event) => event.type);
const message = (userId: string, text: string) => ({
  platform: 'dev' as const,
  channelId: CHANNEL,
  userId,
  username: userId,
  text,
  receivedAt: now,
});

/** Plays the first `count` answers of the current round. */
function hit(engine: GameEngine, count: number) {
  const answers = engine.getState(CHANNEL)?.round?.board.answers ?? [];
  answers.slice(0, count).forEach((answer, i) => {
    engine.handleChatMessage(message(`p${i}`, answer.normalized));
  });
}

describe('GameEngine: starting and playing', () => {
  it('starts a new game: session, settings, a board for level 1 and a timer', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await settle();

    expect(store.createGameSession).toHaveBeenCalledWith(CHANNEL, 'general', new Date(T0));
    expect(store.findBoardCandidates).toHaveBeenCalledWith(
      CHANNEL,
      6,
      new Date(T0),
      BOARD_CANDIDATES_PAGE,
    );
    expect(store.markBoardPlayed).toHaveBeenCalledWith(CHANNEL, 1, new Date(T0));
    expect(types()).toEqual(['round.started']);
    expect(engine.getState(CHANNEL)?.round?.endsAt).toBe(T0 + 60 * SECOND);
    expect(activeTimers().map((t) => t.at)).toEqual([T0 + 60 * SECOND]);
  });

  it('applies chat messages without touching the database', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await settle();
    vi.clearAllMocks();

    engine.handleChatMessage(message('ana', 'mano'));
    engine.handleChatMessage(message('ana', 'nada que ver'));
    engine.handleChatMessage({ ...message('ana', 'mina'), channelId: 'other-channel' });

    expect(types()).toEqual(['round.started', 'word.found']);
    for (const method of Object.values(store)) expect(method).not.toHaveBeenCalled();
  });

  it('passes a level: snapshot of the next level, then the next round after 8 s', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 9);

    await advanceTo(T0 + 60 * SECOND);
    expect(engine.getState(CHANNEL)?.phase).toBe('levelEnd');
    expect(store.saveLevelSnapshot).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ level: 2, region: 'general', settings: SETTINGS }),
      { maxLevel: 1, totalWords: 9, playersCount: 9 },
    );

    await advanceTo(T0 + 68 * SECOND);
    expect(engine.getState(CHANNEL)?.phase).toBe('playing');
    expect(engine.getState(CHANNEL)?.round?.level).toBe(2);
    expect(types().filter((type) => type === 'round.started')).toHaveLength(2);
  });

  it('ends the game and its session when the goal is missed', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 3);

    await advanceTo(T0 + 60 * SECOND);
    expect(types().slice(-2)).toEqual(['round.ended', 'game.over']);
    expect(store.endGameSession).toHaveBeenCalledWith(
      7,
      { maxLevel: 1, totalWords: 3, playersCount: 3 },
      new Date(T0 + 60 * SECOND),
    );
    expect(store.saveLevelSnapshot).not.toHaveBeenCalled();
    expect(activeTimers()).toEqual([]);
  });

  it('applies goal and lock changes from the next round or lock, not the region', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    engine.updateSettings(CHANNEL, { ...SETTINGS, lockSeconds: 20, dictionaryRegion: 'espana' });

    engine.handleChatMessage(message('ana', 'mano'));
    expect(events.at(-1)).toMatchObject({ type: 'lock.added', releasesAt: now + 20 * SECOND });
    expect(engine.getState(CHANNEL)?.settings.dictionaryRegion).toBe('general');
  });
});

describe('GameEngine: board choice', () => {
  it('skips boards with malformed answers or out of range for the profile', async () => {
    const regional = CAMINO.answers.map((answer, i) =>
      i < 10 ? answer : { ...answer, regions: regionBit('es_AR') },
    );
    const store = fakeStore({
      6: [
        { id: 9, seed: 'roto', answers: 'not json' },
        stored(10, 'camino', regional),
        stored(11, 'camion'),
      ],
    });
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });

    // Board 10 has only 10 answers valid in `general`: below 15.
    expect(engine.getState(CHANNEL)?.round?.board.boardId).toBe(11);
    expect(errors).toEqual([new Error('Board 9 has malformed answers')]);
  });

  it('filters the answers by the profile, keeping their order', async () => {
    const withRegional = [
      ...CAMINO.answers,
      { normalized: 'cama', display: 'cama', regions: regionBit('es_AR') },
    ];
    const store = fakeStore({ 6: [stored(1, 'camino', withRegional)] });
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    expect(engine.getState(CHANNEL)?.round?.board.answers).toEqual(CAMINO.answers);
  });

  it('asks for every board of the length when the first page has none playable', async () => {
    const unplayable = stored(1, 'corto', CAMINO.answers.slice(0, 5));
    const page = Array.from({ length: BOARD_CANDIDATES_PAGE }, () => unplayable);
    const store = fakeStore({ 6: [...page, stored(2, 'camino')] });
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });

    expect(store.findBoardCandidates).toHaveBeenCalledTimes(2);
    expect(engine.getState(CHANNEL)?.round?.board.boardId).toBe(2);
  });

  it('falls back to shorter seeds when the level length has no playable board', async () => {
    const store = fakeStore({ 6: [stored(1, 'camino')] });
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    // Levels 2 and 3 still use 6 letters; level 4 asks for 7, finds none and falls back to 6.
    await engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    await engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    await engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    expect(engine.getState(CHANNEL)?.round?.level).toBe(4);
    expect(store.findBoardCandidates.mock.calls.map((call) => call[1])).toEqual([6, 6, 6, 7, 6]);
  });

  it('ends the game when no length has a playable board', async () => {
    const store = fakeStore({});
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await settle();

    expect(events).toEqual([{ type: 'game.over', reason: 'noBoards', level: 1, topPlayers: [] }]);
    expect(store.endGameSession).toHaveBeenCalledOnce();
    expect(store.markBoardPlayed).not.toHaveBeenCalled();
  });
});

describe('GameEngine: commands', () => {
  it('continues a saved game without creating a session', async () => {
    const ranking = [{ player: { userId: 'ana', username: 'ana' }, points: 40, words: 6 }];
    const saved: SavedGame = { level: 4, region: 'general', settings: SETTINGS, ranking };
    const store = fakeStore(DEFAULT_CATALOG, { sessionId: 3, saved });
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'saved' });

    expect(store.createGameSession).not.toHaveBeenCalled();
    expect(store.getSettings).not.toHaveBeenCalled();
    expect(engine.getState(CHANNEL)).toMatchObject({ level: 4, ranking });
    expect(engine.getState(CHANNEL)?.round?.board.seed).toBe('caminos');
  });

  it('rejects continuing when there is no saved game, and keeps taking commands', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await expect(
      engine.handleCommand(CHANNEL, { type: 'game.start', from: 'saved' }),
    ).rejects.toThrow('no saved game');
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    expect(engine.getState(CHANNEL)?.phase).toBe('playing');
  });

  it('pauses without a timer and resumes with the time left', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    now = T0 + 10 * SECOND;
    await engine.handleCommand(CHANNEL, { type: 'game.pause' });
    expect(activeTimers()).toEqual([]);

    now = T0 + 1000 * SECOND;
    await engine.handleCommand(CHANNEL, { type: 'game.resume' });
    expect(activeTimers().map((t) => t.at)).toEqual([now + 50 * SECOND]);
    expect(types()).toEqual(['round.started', 'game.paused', 'game.resumed']);
  });

  it('shuffles the letters', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await engine.handleCommand(CHANNEL, { type: 'letters.shuffle' });
    expect(types()).toEqual(['round.started', 'letters.shuffled']);
  });

  it('skips a level: next board, snapshot of the new level, no level-end screen', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    await settle();

    expect(types()).toEqual(['round.started', 'round.started']);
    expect(engine.getState(CHANNEL)?.round?.level).toBe(2);
    expect(store.saveLevelSnapshot).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ level: 2 }),
      expect.anything(),
    );
    expect(store.markBoardPlayed).toHaveBeenCalledTimes(2);
  });

  it('stops: closes the session and goes back to idle, with no timer', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await engine.handleCommand(CHANNEL, { type: 'game.stop' });

    expect(store.endGameSession).toHaveBeenCalledOnce();
    expect(engine.getState(CHANNEL)).toMatchObject({ phase: 'idle', round: null });
    expect(activeTimers()).toEqual([]);
  });

  it('restarts: closes the running session and starts a new game from level 1', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 2);
    await engine.handleCommand(CHANNEL, { type: 'game.restart' });

    expect(store.endGameSession).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ totalWords: 2 }),
      expect.any(Date),
    );
    expect(store.createGameSession).toHaveBeenCalledTimes(2);
    expect(engine.getState(CHANNEL)).toMatchObject({ phase: 'playing', level: 1, ranking: [] });
    expect(activeTimers()).toHaveLength(1);
  });

  it('runs commands one at a time, in order', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    const start = engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    const pause = engine.handleCommand(CHANNEL, { type: 'game.pause' });
    await Promise.all([start, pause]);
    expect(types()).toEqual(['round.started', 'game.paused']);
  });

  it('reports failed background writes and keeps the game going', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    store.markBoardPlayed.mockRejectedValueOnce(new Error('database down'));
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await settle();

    expect(errors).toEqual([new Error('database down')]);
    engine.handleChatMessage(message('ana', 'mano'));
    expect(types()).toContain('word.found');
  });

  it('stops every timer on shutdown and ignores chat afterwards', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await engine.shutdown();
    expect(activeTimers()).toEqual([]);

    engine.handleChatMessage(message('ana', 'mano'));
    expect(types()).not.toContain('word.found');
    expect(activeTimers()).toEqual([]);
  });

  it('waits on shutdown for the level snapshot being written (§12)', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    let finishWrite: () => void = () => {};
    store.saveLevelSnapshot.mockImplementationOnce(
      () => new Promise<void>((resolve) => (finishWrite = resolve)),
    );
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 9);
    await advanceTo(T0 + 60 * SECOND);
    expect(store.saveLevelSnapshot).toHaveBeenCalledOnce();

    let closed = false;
    const shutdown = engine.shutdown().then(() => (closed = true));
    await settle();
    expect(closed).toBe(false);
    finishWrite();
    await shutdown;
    expect(closed).toBe(true);
  });

  it('waits on shutdown for a queued command and its writes', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    const stop = engine.handleCommand(CHANNEL, { type: 'game.stop' });
    await engine.shutdown();
    expect(store.endGameSession).toHaveBeenCalledOnce();
    await stop;
  });
});

describe('GameEngine: release (§12)', () => {
  it('drops an idle or finished game from memory', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 3);
    await advanceTo(T0 + 60 * SECOND);
    expect(engine.getState(CHANNEL)?.phase).toBe('gameOver');

    engine.release(CHANNEL);
    expect(engine.getState(CHANNEL)).toBeUndefined();
    expect(activeTimers()).toEqual([]);
  });

  it('keeps a running game', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    engine.release(CHANNEL);
    expect(engine.getState(CHANNEL)?.phase).toBe('playing');
    expect(activeTimers()).toHaveLength(1);
  });
});

describe('GameEngine: timing and races', () => {
  it('re-arms a timer that fires before its deadline', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    const [timer] = activeTimers();
    if (!timer) throw new Error('expected a timer');

    // Fire 1 ms early: nothing is due yet, so the timer must be armed again.
    now = timer.at - 1;
    timer.active = false;
    timer.callback();
    await settle();
    expect(engine.getState(CHANNEL)?.phase).toBe('playing');
    expect(activeTimers().map((t) => t.at)).toEqual([timer.at]);

    await advanceTo(timer.at);
    expect(engine.getState(CHANNEL)?.phase).toBe('gameOver');
  });

  it('retries starting the next round when the database fails', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 9);
    await advanceTo(T0 + 60 * SECOND);

    store.findBoardCandidates.mockRejectedValueOnce(new Error('database waking up'));
    await advanceTo(T0 + 68 * SECOND);
    expect(engine.getState(CHANNEL)?.phase).toBe('levelEnd');
    expect(errors).toEqual([new Error('database waking up')]);

    await advanceTo(T0 + 68 * SECOND + NEXT_ROUND_RETRY_MS);
    expect(engine.getState(CHANNEL)).toMatchObject({ phase: 'playing', round: { level: 2 } });
  });

  it('saves the stats the game reached when it is stopped', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    hit(engine, 4);
    await engine.handleCommand(CHANNEL, { type: 'game.stop' });

    expect(store.endGameSession).toHaveBeenCalledWith(
      7,
      { maxLevel: 1, totalWords: 4, playersCount: 4 },
      expect.any(Date),
    );
  });

  it('detaches the old game on restart: chat no longer reaches it, its session closes once', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    let releaseSettings: () => void = () => {};
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    store.getSettings.mockImplementationOnce(
      () => new Promise((resolve) => (releaseSettings = () => resolve(SETTINGS))),
    );

    const restart = engine.handleCommand(CHANNEL, { type: 'game.restart' });
    await settle();
    // Mid-restart: the old game is gone, so a message (even the last answer) scores nothing.
    hit(engine, 15);
    expect(types()).toEqual(['round.started']);

    releaseSettings();
    await restart;
    expect(store.endGameSession).toHaveBeenCalledOnce();
    expect(engine.getState(CHANNEL)).toMatchObject({ phase: 'playing', ranking: [] });
  });

  it('refuses to continue a saved game while one is running', async () => {
    const engine = createEngine(fakeStore(DEFAULT_CATALOG));
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await expect(
      engine.handleCommand(CHANNEL, { type: 'game.start', from: 'saved' }),
    ).rejects.toThrow('A game is running');
    expect(engine.getState(CHANNEL)?.phase).toBe('playing');
  });

  it('drops a skip when the round ended during the board lookup', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    await settle();
    vi.clearAllMocks();
    let releaseBoards: () => void = () => {};
    store.findBoardCandidates.mockImplementationOnce(
      () => new Promise((resolve) => (releaseBoards = () => resolve(DEFAULT_CATALOG[6] ?? []))),
    );

    const skip = engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    await settle();
    hit(engine, 15); // every answer found while the skip waits for its board
    releaseBoards();
    await skip;
    await settle();

    expect(engine.getState(CHANNEL)?.phase).toBe('levelEnd');
    expect(types().filter((type) => type === 'round.started')).toHaveLength(1);
    expect(store.markBoardPlayed).not.toHaveBeenCalled();
    // Only the passed level's snapshot, not one for the skip.
    expect(store.saveLevelSnapshot).toHaveBeenCalledOnce();
  });

  it('keeps the game going when the event sink throws', async () => {
    const engine = new GameEngine({
      store: fakeStore(DEFAULT_CATALOG),
      emit: () => {
        throw new Error('socket closed');
      },
      onError: (_channel, error) => errors.push(error),
      now: () => now,
      random: seededRandom(),
      setTimer: (callback, delayMs) => {
        const timer = { at: now + delayMs, callback, active: true };
        timers.push(timer);
        return { cancel: () => (timer.active = false) };
      },
    });
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    expect(errors).toEqual([new Error('socket closed')]);
    expect(activeTimers()).toHaveLength(1);
  });

  it('keeps goal and lock changes in the saved settings', async () => {
    const store = fakeStore(DEFAULT_CATALOG);
    const engine = createEngine(store);
    await engine.handleCommand(CHANNEL, { type: 'game.start', from: 'new' });
    engine.updateSettings(CHANNEL, { ...SETTINGS, goalPercent: 30 });
    await engine.handleCommand(CHANNEL, { type: 'game.skipLevel' });
    await settle();

    expect(store.saveLevelSnapshot).toHaveBeenCalledWith(
      7,
      expect.objectContaining({ settings: { ...SETTINGS, goalPercent: 30 } }),
      expect.anything(),
    );
  });
});
