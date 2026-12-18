// Pure engine rules (§2, §10) with explicit `now` values and fixture boards.
import { describe, expect, it } from 'vitest';
import {
  type GameState,
  type PlayerLock,
  applyGuess,
  applyHitToLocks,
  createGameState,
  endGameWithoutBoards,
  guessedWord,
  isNextRoundDue,
  nextDeadline,
  pauseGame,
  restartGame,
  resumeGame,
  shuffleRound,
  skipLevel,
  startRound,
  tick,
} from '../../src/engine';
import { CAMINO, SECOND, SENORA, SETTINGS, T0, guess, playing, seededRandom } from './fixtures';

const ROUND_END = T0 + 120 * SECOND;
const types = (events: { type: string }[]) => events.map((event) => event.type);

/** Applies guesses in order, one second apart from `start`, and returns the final state. */
function hits(
  state: GameState,
  words: string[],
  { start = T0 + SECOND, user }: { start?: number; user?: string } = {},
) {
  return words.reduce(
    (current, word, i) =>
      applyGuess(current, guess(user ?? `p${i}`, word), start + i * SECOND).state,
    state,
  );
}

const firstWords = (count: number) => CAMINO.answers.slice(0, count).map((a) => a.normalized);

describe('startRound', () => {
  it('starts playing with shuffled letters, empty slots in order, the goal and the deadline', () => {
    const { state, events } = startRound(createGameState(SETTINGS), CAMINO, T0, seededRandom());

    expect(state.phase).toBe('playing');
    expect(state.round?.found.every((entry) => entry === null)).toBe(true);
    expect(events).toHaveLength(1);
    const [started] = events;
    expect(started).toMatchObject({
      type: 'round.started',
      level: 1,
      region: 'general',
      goal: 9,
      endsAt: ROUND_END,
      serverNow: T0,
    });
    if (started?.type !== 'round.started') throw new Error('expected round.started');
    expect([...started.letters].sort()).toEqual([...'camino'].sort());
    expect(started.letters.join('')).not.toBe('camino');
    expect(started.slots).toEqual(
      CAMINO.answers.map((a, index) => ({ index, length: a.normalized.length })),
    );
  });

  it('shuffles reproducibly with the injected random source', () => {
    const letters = () =>
      startRound(createGameState(SETTINGS), CAMINO, T0, seededRandom(7)).state.round?.letters;
    expect(letters()).toEqual(letters());
  });

  it('never shows the seed in order, even if the shuffle lands on it', () => {
    // A random source that always returns 0.99 leaves Fisher–Yates' result in the same order.
    const { round } = startRound(createGameState(SETTINGS), CAMINO, T0, () => 0.99).state;
    expect(round?.letters.join('')).not.toBe('camino');
  });

  it('takes the goal percentage and round length from the settings, rounded up', () => {
    const state = createGameState({ ...SETTINGS, goalPercent: 30, roundSeconds: 60 });
    const { round } = startRound(state, CAMINO, T0, seededRandom()).state;
    expect(round?.goal).toBe(5); // 4.5
    expect(round?.endsAt).toBe(T0 + 60 * SECOND);
  });

  it('refuses to start over a round in progress', () => {
    expect(() => startRound(playing(), CAMINO, T0, seededRandom())).toThrow();
  });
});

describe('guessedWord', () => {
  it('takes the first token and normalizes it', () => {
    expect(guessedWord('MÍA', 6)).toBe('mia');
    expect(guessedWord('  camión!! jaja', 6)).toBe('camion');
    expect(guessedWord('hola mano', 6)).toBe('hola');
  });

  it('ignores commands and words outside 3..seed length', () => {
    expect(guessedWord('!mano', 6)).toBeNull();
    expect(guessedWord('no', 6)).toBeNull();
    expect(guessedWord('caminos', 6)).toBeNull();
    expect(guessedWord('', 6)).toBeNull();
  });
});

describe('applyGuess', () => {
  it('fills the slot with the visible form, scores it and locks the player', () => {
    const { state, events } = applyGuess(playing(), guess('ana', 'MIA'), T0 + 5 * SECOND);

    expect(events).toEqual([
      {
        type: 'word.found',
        slotIndex: 3,
        word: 'mía',
        player: { userId: 'ana', username: 'ANA' },
        points: 5,
        isFullWord: false,
      },
      {
        type: 'lock.added',
        player: { userId: 'ana', username: 'ANA' },
        releasesAt: T0 + 20 * SECOND,
        serverNow: T0 + 5 * SECOND,
      },
    ]);
    expect(state.round?.found[3]).toMatchObject({ word: 'mía', points: 5 });
    expect(state.ranking).toEqual([
      { player: { userId: 'ana', username: 'ANA' }, points: 5, words: 1 },
    ]);
  });

  it('doubles the points of a word that uses every letter', () => {
    const { events } = applyGuess(playing(), guess('ana', 'camión'), T0 + SECOND);
    // c3 a1 m3 i1 o1 n1 = 10, ×2.
    expect(events[0]).toMatchObject({
      type: 'word.found',
      word: 'camión',
      points: 20,
      isFullWord: true,
    });
  });

  it('accepts the word with or without accents and in any case', () => {
    for (const text of ['camion', 'CAMIÓN', 'Camión']) {
      expect(types(applyGuess(playing(), guess('ana', text), T0 + SECOND).events)).toContain(
        'word.found',
      );
    }
  });

  it('keeps ñ apart from n', () => {
    const state = playing(SENORA);
    expect(applyGuess(state, guess('ana', 'ano'), T0 + SECOND).events).toEqual([]);
    expect(applyGuess(state, guess('ana', 'sena'), T0 + SECOND).events).toEqual([]);
    expect(applyGuess(state, guess('ana', 'Año'), T0 + SECOND).events[0]).toMatchObject({
      word: 'año',
    });
  });

  it('ignores, silently, commands, invalid words, other tokens and repeats', () => {
    const state = playing();
    for (const text of ['!mano', 'hola mano', 'xyz', 'mn', 'caminos']) {
      expect(applyGuess(state, guess('ana', text), T0 + SECOND)).toEqual({ state, events: [] });
    }
    const afterHit = applyGuess(state, guess('ana', 'mano'), T0 + SECOND).state;
    expect(applyGuess(afterHit, guess('beto', 'mano'), T0 + 2 * SECOND).events).toEqual([]);
  });

  it('ignores guesses outside a running round', () => {
    const state = playing();
    expect(applyGuess(state, guess('ana', 'mano'), ROUND_END).events).toEqual([]);
    expect(applyGuess(createGameState(SETTINGS), guess('ana', 'mano'), T0).events).toEqual([]);
    const paused = pauseGame(state, T0 + SECOND).state;
    expect(applyGuess(paused, guess('ana', 'mano'), T0 + 2 * SECOND).events).toEqual([]);
  });

  it('ignores a locked player until the lock time is over', () => {
    const locked = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    expect(applyGuess(locked, guess('ana', 'mina'), T0 + 15 * SECOND).events).toEqual([]);

    // At 16 s the lock is due: released in the same message, before the hit.
    const { events } = applyGuess(locked, guess('ana', 'mina'), T0 + 16 * SECOND);
    expect(types(events)).toEqual(['lock.released', 'word.found', 'lock.added']);
  });

  it('releases a lock when 2 other distinct players hit', () => {
    let state = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    state = applyGuess(state, guess('beto', 'mina'), T0 + 2 * SECOND).state;
    expect(state.round?.locks.map((lock) => lock.player.userId)).toEqual(['ana', 'beto']);

    const { state: next, events } = applyGuess(state, guess('caro', 'coma'), T0 + 3 * SECOND);
    expect(events).toContainEqual({
      type: 'lock.released',
      player: { userId: 'ana', username: 'ANA' },
    });
    expect(next.round?.locks.map((lock) => lock.player.userId)).toEqual(['beto', 'caro']);
    // Ana can play again right away.
    expect(types(applyGuess(next, guess('ana', 'cima'), T0 + 4 * SECOND).events)).toContain(
      'word.found',
    );
  });

  it('counts each other player once towards a release', () => {
    const lock: PlayerLock = {
      player: { userId: 'ana', username: 'ANA' },
      releasesAt: T0 + 15 * SECOND,
      remainingMs: null,
      hitsBy: ['beto'],
    };
    const { locks, events } = applyHitToLocks([lock], { userId: 'beto', username: 'BETO' }, 0, T0);
    expect(events).toEqual([]);
    expect(locks).toEqual([lock]);
  });

  it('has no locks when lock seconds is 0', () => {
    let state = playing(CAMINO, { lockSeconds: 0 });
    const first = applyGuess(state, guess('ana', 'mano'), T0 + SECOND);
    expect(types(first.events)).toEqual(['word.found']);
    state = first.state;
    expect(types(applyGuess(state, guess('ana', 'mina'), T0 + 2 * SECOND).events)).toEqual([
      'word.found',
    ]);
  });

  it('announces the goal once, when it is reached', () => {
    const before = hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(8));
    const ninth = applyGuess(before, guess('ana', CAMINO.answers[8]!.normalized), T0 + 20 * SECOND);
    expect(ninth.events).toContainEqual({ type: 'goal.reached', level: 1 });
    expect(ninth.state.round?.goalReached).toBe(true);

    const tenth = applyGuess(
      ninth.state,
      guess('ana', CAMINO.answers[9]!.normalized),
      T0 + 21 * SECOND,
    );
    expect(types(tenth.events)).toEqual(['word.found']);
  });

  it('ends the round when every answer is found, without adding a lock nobody would see', () => {
    const before = hits(playing(), firstWords(14));
    const last = CAMINO.answers[14]!.normalized;
    const { state, events } = applyGuess(before, guess('zoe', last), T0 + 30 * SECOND);

    expect(types(events)).not.toContain('lock.added');
    expect(events.at(-1)).toMatchObject({
      type: 'round.ended',
      level: 1,
      result: 'passed',
      stars: 3,
      found: 15,
      total: 15,
      missed: [],
      nextRoundAt: T0 + 38 * SECOND,
    });
    expect(state.phase).toBe('levelEnd');
    expect(state.level).toBe(2);
    expect(state.round?.locks).toEqual([]);
  });

  it('keeps the rankings sorted by points, earlier players first on a tie', () => {
    let state = playing(CAMINO, { lockSeconds: 0 });
    state = applyGuess(state, guess('ana', 'ano'), T0 + SECOND).state; // 3
    state = applyGuess(state, guess('beto', 'con'), T0 + 2 * SECOND).state; // 5
    state = applyGuess(state, guess('caro', 'can'), T0 + 3 * SECOND).state; // 5
    state = applyGuess(state, guess('ana', 'mia'), T0 + 4 * SECOND).state; // +5 = 8

    expect(state.ranking.map((e) => [e.player.userId, e.points, e.words])).toEqual([
      ['ana', 8, 2],
      ['beto', 5, 1],
      ['caro', 5, 1],
    ]);
    expect(state.round?.scores).toEqual(state.ranking);
  });
});

describe('tick and round end', () => {
  it('does nothing before the deadline and is safe to call twice', () => {
    const state = playing();
    expect(tick(state, ROUND_END - 1)).toEqual({ state, events: [] });
    const ended = tick(state, ROUND_END).state;
    expect(tick(ended, ROUND_END + SECOND)).toEqual({ state: ended, events: [] });
  });

  it('releases locks whose time is up', () => {
    const locked = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    expect(tick(locked, T0 + 15 * SECOND).events).toEqual([]);
    const { state, events } = tick(locked, T0 + 16 * SECOND);
    expect(events).toEqual([{ type: 'lock.released', player: { userId: 'ana', username: 'ANA' } }]);
    expect(state.round?.locks).toEqual([]);
  });

  it('passes the level at the goal with 1 star, revealing the missed words', () => {
    const state = hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(9));
    const { state: next, events } = tick(state, ROUND_END);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'round.ended',
      result: 'passed',
      stars: 1,
      found: 9,
      total: 15,
      nextRoundAt: ROUND_END + 8 * SECOND,
      serverNow: ROUND_END,
    });
    if (events[0]?.type !== 'round.ended') throw new Error('expected round.ended');
    expect(events[0].missed).toEqual(
      CAMINO.answers.slice(9).map((a, i) => ({ slotIndex: 9 + i, word: a.display })),
    );
    expect(events[0].levelTop).toHaveLength(3);
    expect(next.phase).toBe('levelEnd');
    expect(next.level).toBe(2);
  });

  it('gives 2 stars at 80 % of the answers', () => {
    const state = hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(12));
    expect(tick(state, ROUND_END).events[0]).toMatchObject({ stars: 2, result: 'passed' });
  });

  it('ends the game below the goal', () => {
    const state = hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(8), { user: 'ana' });
    const { state: next, events } = tick(state, ROUND_END);

    expect(events).toEqual([
      expect.objectContaining({
        type: 'round.ended',
        result: 'failed',
        stars: 0,
        nextRoundAt: null,
      }),
      {
        type: 'game.over',
        reason: 'goalMissed',
        level: 1,
        topPlayers: [
          // ano 3 + can 5 + con 5 + mia 5 + mio 5 + cian 6 + cima 8 + coma 8.
          { player: { userId: 'ana', username: 'ANA' }, points: 45, words: 8 },
        ],
      },
    ]);
    expect(next.phase).toBe('gameOver');
    expect(next.level).toBe(1);
  });

  it('tells the runtime the next deadline and when the next round is due', () => {
    const state = playing();
    expect(nextDeadline(state)).toBe(ROUND_END);
    const locked = applyGuess(state, guess('ana', 'mano'), T0 + SECOND).state;
    expect(nextDeadline(locked)).toBe(T0 + 16 * SECOND);

    const levelEnd = tick(
      hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(9)),
      ROUND_END,
    ).state;
    expect(nextDeadline(levelEnd)).toBe(ROUND_END + 8 * SECOND);
    expect(isNextRoundDue(levelEnd, ROUND_END + 8 * SECOND - 1)).toBe(false);
    expect(isNextRoundDue(levelEnd, ROUND_END + 8 * SECOND)).toBe(true);

    expect(nextDeadline(createGameState(SETTINGS))).toBeNull();
    expect(nextDeadline(pauseGame(state, T0 + SECOND).state)).toBeNull();
  });

  it('plays the next level after the level-end screen', () => {
    const levelEnd = tick(
      hits(playing(CAMINO, { lockSeconds: 0 }), firstWords(9)),
      ROUND_END,
    ).state;
    const { state, events } = startRound(levelEnd, SENORA, ROUND_END + 8 * SECOND, seededRandom());
    expect(events[0]).toMatchObject({ type: 'round.started', level: 2 });
    expect(state.levelEnd).toBeNull();
    // The game ranking carries over between levels; the level scores start again.
    expect(state.ranking).toHaveLength(9);
    expect(state.round?.scores).toEqual([]);
  });
});

describe('commands', () => {
  it('pauses the round timer and every lock, ignoring guesses', () => {
    const locked = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const { state, events } = pauseGame(locked, T0 + 10 * SECOND);

    expect(events).toEqual([{ type: 'game.paused', remainingMs: 110 * SECOND }]);
    expect(state.phase).toBe('paused');
    expect(state.round).toMatchObject({ endsAt: null, remainingMs: 110 * SECOND });
    expect(state.round?.locks[0]).toMatchObject({ releasesAt: null, remainingMs: 6 * SECOND });
    // Time passing while paused changes nothing.
    expect(tick(state, ROUND_END + 60 * SECOND)).toEqual({ state, events: [] });
  });

  it('resumes from the time left', () => {
    const locked = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const paused = pauseGame(locked, T0 + 10 * SECOND).state;
    const resumeAt = T0 + 500 * SECOND;
    const { state, events } = resumeGame(paused, resumeAt);

    expect(events).toEqual([
      {
        type: 'game.resumed',
        endsAt: resumeAt + 110 * SECOND,
        locks: [{ player: { userId: 'ana', username: 'ANA' }, releasesAt: resumeAt + 6 * SECOND }],
        serverNow: resumeAt,
      },
    ]);
    expect(state.phase).toBe('playing');
    expect(nextDeadline(state)).toBe(resumeAt + 6 * SECOND);
  });

  it('ends the round instead of pausing when time is already up', () => {
    const { state, events } = pauseGame(playing(), ROUND_END);
    expect(types(events)).toEqual(['round.ended', 'game.over']);
    expect(state.phase).toBe('gameOver');
  });

  it('ignores pause and resume in the wrong phase', () => {
    const state = playing();
    expect(resumeGame(state, T0).events).toEqual([]);
    const idle = createGameState(SETTINGS);
    expect(pauseGame(idle, T0).events).toEqual([]);
  });

  it('shuffles the letters into a new order, also while paused', () => {
    const state = playing();
    const { state: shuffled, events } = shuffleRound(state, seededRandom(3));
    const letters = shuffled.round?.letters ?? [];

    expect(events).toEqual([{ type: 'letters.shuffled', letters }]);
    expect(letters.join('')).not.toBe(state.round?.letters.join(''));
    expect([...letters].sort()).toEqual([...'camino'].sort());
    expect(types(shuffleRound(pauseGame(state, T0).state, seededRandom()).events)).toEqual([
      'letters.shuffled',
    ]);
    expect(shuffleRound(createGameState(SETTINGS), seededRandom()).events).toEqual([]);
  });

  it('skips to the next level at once, keeping the points and giving no stars', () => {
    const state = applyGuess(playing(), guess('ana', 'mano'), T0 + SECOND).state;
    const { state: next, events } = skipLevel(state, SENORA, T0 + 5 * SECOND, seededRandom());

    expect(types(events)).toEqual(['round.started']);
    expect(events[0]).toMatchObject({ level: 2 });
    expect(next.phase).toBe('playing');
    expect(next.round?.board).toBe(SENORA);
    expect(next.levelEnd).toBeNull();
    expect(next.ranking).toEqual(state.ranking);
  });

  it('skips from a paused round too, but not outside one', () => {
    const paused = pauseGame(playing(), T0 + SECOND).state;
    expect(types(skipLevel(paused, SENORA, T0 + 2 * SECOND, seededRandom()).events)).toEqual([
      'round.started',
    ]);
    expect(skipLevel(createGameState(SETTINGS), SENORA, T0, seededRandom()).events).toEqual([]);
  });

  it('restarts from level 1 with an empty ranking and the new settings', () => {
    const { state, events } = restartGame(
      { ...SETTINGS, roundSeconds: 60 },
      CAMINO,
      T0,
      seededRandom(),
    );
    expect(events[0]).toMatchObject({ type: 'round.started', level: 1, endsAt: T0 + 60 * SECOND });
    expect(state.ranking).toEqual([]);
  });

  it('ends the game when no board is playable', () => {
    const state = applyGuess(playing(CAMINO, {}, 10), guess('ana', 'mano'), T0 + SECOND).state;
    const { state: next, events } = endGameWithoutBoards(state);
    expect(events).toEqual([
      { type: 'game.over', reason: 'noBoards', level: 10, topPlayers: state.ranking },
    ]);
    expect(next.phase).toBe('gameOver');
    expect(next.round?.locks).toEqual([]);
  });
});
