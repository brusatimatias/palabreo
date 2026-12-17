// Chat guesses (§2 "Intentos del chat", "Candados", "Puntaje").
import { type ChatMessage, MIN_ANSWER_LENGTH, normalize, scoreWord } from '@palabreo/shared';
import { applyHitToLocks, hasLock, releaseExpiredLocks } from './locks';
import { addPoints } from './ranking';
import { endRound } from './round';
import type { GameState, Round, Transition } from './state';

export type Guess = Pick<ChatMessage, 'userId' | 'username' | 'text'>;

/**
 * The word a message proposes: its first token, normalized (§6.5). Null for messages that start
 * with `!` (bot commands) and for words shorter than 3 letters or longer than the seed.
 */
export function guessedWord(text: string, seedLength: number): string | null {
  const token = text.trim().split(/\s+/u)[0] ?? '';
  if (token.startsWith('!')) return null;
  const word = normalize(token);
  return word.length >= MIN_ANSWER_LENGTH && word.length <= seedLength ? word : null;
}

/**
 * Applies a chat message to the round. A hit fills its slot, scores, updates the locks and the
 * rankings, and may reach the goal or end the round; anything else (not playing, invalid,
 * repeated, or a locked player) changes nothing and emits nothing, silently (§2).
 */
export function applyGuess(state: GameState, guess: Guess, now: number): Transition {
  const unchanged: Transition = { state, events: [] };
  const { round } = state;
  if (state.phase !== 'playing' || !round || round.endsAt === null || now >= round.endsAt) {
    return unchanged;
  }

  const word = guessedWord(guess.text, round.board.seed.length);
  if (word === null) return unchanged;
  const slotIndex = round.board.answers.findIndex((answer) => answer.normalized === word);
  const answer = round.board.answers[slotIndex];
  if (!answer || round.found[slotIndex]) return unchanged;

  // A lock whose time is up is gone even if the timer hasn't fired yet.
  const expired = releaseExpiredLocks(round.locks, now);
  if (hasLock(expired.locks, guess.userId)) return unchanged;

  const player = { userId: guess.userId, username: guess.username };
  const { points, isFullWord } = scoreWord(word, round.board.seed.length);
  const found = round.found.with(slotIndex, { word: answer.display, player, points, isFullWord });
  const locks = applyHitToLocks(expired.locks, player, state.settings.lockSeconds, now);
  const foundCount = found.filter((entry) => entry !== null).length;
  const goalReached = round.goalReached || foundCount >= round.goal;

  const nextRound: Round = {
    ...round,
    found,
    locks: locks.locks,
    goalReached,
    scores: addPoints(round.scores, player, points),
  };
  const next: GameState = {
    ...state,
    round: nextRound,
    ranking: addPoints(state.ranking, player, points),
  };
  const events: Transition['events'] = [
    ...expired.events,
    { type: 'word.found', slotIndex, word: answer.display, player, points, isFullWord },
    ...locks.events,
  ];
  if (goalReached && !round.goalReached) events.push({ type: 'goal.reached', level: round.level });

  if (foundCount === found.length) {
    // Every answer found: the round ends now, so the new lock would never be seen.
    const ended = endRound(next, now);
    const kept = events.filter((event) => event.type !== 'lock.added');
    return { state: ended.state, events: [...kept, ...ended.events] };
  }
  return { state: next, events };
}
