// GameEngine runtime (§5.2): one GameState per channel in memory, a single timer per game armed
// from the state's next deadline, board choice, and persistence at the allowed moments (game
// start, level end, game end; never per chat message, §12).
//
// It stays free of I/O imports: the database, the clock, the random source and the event sink
// are injected, so the runtime is testable with fakes and the engine folder stays pure.
import {
  type ChatMessage,
  type Command,
  type CommandRejectionReason,
  type RegionProfileId,
  type RankingEntry,
  SEED_LENGTH,
  type Settings,
  boardAnswerSchema,
  playableAnswers,
  seedLengthForLevel,
} from '@palabreo/shared';
import { z } from 'zod';
import { pauseGame, resumeGame, shuffleRound, skipLevel } from './commands';
import { applyGuess } from './guess';
import { endGameWithoutBoards, startRound } from './round';
import {
  createGameState,
  isGameRunning,
  type EngineEvent,
  type GameSettings,
  type GameState,
  type Random,
  type RoundBoard,
  type Transition,
} from './state';
import { isNextRoundDue, nextDeadline, tick } from './tick';

/** A command refused by the rules, with the reason the dashboard is told (§5.5). */
export class CommandRejectedError extends Error {
  constructor(
    readonly reason: Exclude<CommandRejectionReason, 'internal'>,
    message: string,
  ) {
    super(message);
    this.name = 'CommandRejectedError';
  }
}

/** A stored board as the database returns it; `answers` is parsed before use. */
export type StoredBoard = { id: number; seed: string; answers: unknown };

export type GameStats = { maxLevel: number; totalWords: number; playersCount: number };

/** What a game saves at the end of each level to continue after a restart (§12). */
export type SavedGame = {
  level: number;
  region: RegionProfileId;
  settings: Settings;
  ranking: RankingEntry[];
};

/** Database access the runtime needs; wired to the repositories in `db/engine-store.ts`. */
export type EngineStore = {
  getSettings(channelId: string): Promise<Settings>;
  /** Fresh boards first, then recently played ones (§2), at most `limit`. */
  findBoardCandidates(
    channelId: string,
    length: number,
    now: Date,
    limit: number,
  ): Promise<StoredBoard[]>;
  markBoardPlayed(channelId: string, boardId: number, playedAt: Date): Promise<void>;
  createGameSession(channelId: string, region: RegionProfileId, startedAt: Date): Promise<number>;
  saveLevelSnapshot(sessionId: number, saved: SavedGame, stats: GameStats): Promise<void>;
  endGameSession(sessionId: number, stats: GameStats, endedAt: Date): Promise<void>;
  findResumableGame(channelId: string): Promise<{ sessionId: number; saved: SavedGame } | null>;
};

export type Timer = { cancel(): void };

export type EngineDeps = {
  store: EngineStore;
  /** Receives every event, in order, for the channel's WebSocket hub. */
  emit: (channelId: string, events: EngineEvent[]) => void;
  /** Failures of background work (database writes, board choice); the engine keeps going. */
  onError: (channelId: string, error: unknown) => void;
  now?: () => number;
  random?: Random;
  setTimer?: (callback: () => void, delayMs: number) => Timer;
};

/** Candidates fetched per board lookup; when none fits the profile, every board is asked for. */
export const BOARD_CANDIDATES_PAGE = 50;
const ALL_BOARDS = 100_000;

/** Wait before trying again to start the next round when the database failed. */
export const NEXT_ROUND_RETRY_MS = 5_000;

const storedAnswersSchema = z.array(boardAnswerSchema);

type ChannelGame = {
  state: GameState;
  /** The full settings the game started with (saved in each level snapshot). */
  settings: Settings;
  sessionId: number | null;
  timer: Timer | null;
};

const defaultSetTimer = (callback: () => void, delayMs: number): Timer => {
  const handle = setTimeout(callback, delayMs);
  return { cancel: () => clearTimeout(handle) };
};

function gameSettings(settings: Settings): GameSettings {
  const { roundSeconds, goalPercent, lockSeconds, dictionaryRegion } = settings;
  return { roundSeconds, goalPercent, lockSeconds, dictionaryRegion };
}

function statsOf(state: GameState): GameStats {
  return {
    maxLevel: state.round?.level ?? state.level,
    totalWords: state.ranking.reduce((sum, entry) => sum + entry.words, 0),
    playersCount: state.ranking.length,
  };
}

export class GameEngine {
  private readonly games = new Map<string, ChannelGame>();
  /** Commands and timer work run one at a time per channel, in arrival order. */
  private readonly queues = new Map<string, Promise<void>>();
  /** Database writes in flight (level snapshots, session ends), awaited on shutdown. */
  private readonly pending = new Set<Promise<void>>();
  private closed = false;
  private readonly store: EngineStore;
  private readonly emitEvents: EngineDeps['emit'];
  private readonly onError: EngineDeps['onError'];
  private readonly now: () => number;
  private readonly random: Random;
  private readonly setTimer: NonNullable<EngineDeps['setTimer']>;

  constructor(deps: EngineDeps) {
    this.store = deps.store;
    this.emitEvents = deps.emit;
    this.onError = deps.onError;
    this.now = deps.now ?? Date.now;
    this.random = deps.random ?? Math.random;
    this.setTimer = deps.setTimer ?? defaultSetTimer;
  }

  /** The channel's game state, or undefined when no game was started since the server booted. */
  getState(channelId: string): GameState | undefined {
    return this.games.get(channelId)?.state;
  }

  /**
   * A chat message: applied synchronously against the in-memory state, with no database access
   * (§12). Messages for channels without a game are ignored.
   */
  handleChatMessage(message: ChatMessage): void {
    if (this.closed) return;
    const game = this.games.get(message.channelId);
    if (!game) return;
    this.commit(message.channelId, game, applyGuess(game.state, message, this.now()));
  }

  /**
   * A dashboard command from the channel owner (§5.5). Resolves once it has been applied and
   * rejects if it failed (e.g. no saved game to continue); later commands still run.
   */
  handleCommand(channelId: string, command: Command): Promise<void> {
    return this.enqueue(channelId, async () => {
      switch (command.type) {
        case 'game.start':
          return this.startGame(channelId, command.from);
        case 'game.restart':
          return this.startGame(channelId, 'new');
        case 'game.stop':
          return this.stopGame(channelId);
        case 'game.pause':
          return this.apply(channelId, (state, now) => pauseGame(state, now));
        case 'game.resume':
          return this.apply(channelId, (state, now) => resumeGame(state, now));
        case 'letters.shuffle':
          return this.apply(channelId, (state) => shuffleRound(state, this.random));
        case 'game.skipLevel':
          return this.skip(channelId);
      }
    });
  }

  /**
   * New settings saved from the dashboard. Goal and lock seconds apply from the next round and
   * the next lock; region and round length only from the next game (§7.9).
   */
  updateSettings(channelId: string, settings: Settings): void {
    const game = this.games.get(channelId);
    if (!game) return;
    const { goalPercent, lockSeconds } = settings;
    // The snapshot saves game.settings: keep it in step, so a continued game keeps the change.
    game.settings = { ...game.settings, goalPercent, lockSeconds };
    game.state = { ...game.state, settings: { ...game.state.settings, goalPercent, lockSeconds } };
  }

  /**
   * Drops the channel's game from memory when none is running (the channel went idle, §12):
   * an idle or finished game holds only what the next snapshot from the database rebuilds.
   */
  release(channelId: string): void {
    const game = this.games.get(channelId);
    if (!game || isGameRunning(game.state)) return;
    game.timer?.cancel();
    this.games.delete(channelId);
  }

  /**
   * Graceful shutdown (§12): stops every timer and chat, then waits for the commands and the
   * database writes in flight, so the level snapshots already due are saved. A round in progress
   * isn't saved: the game continues from the level its last snapshot holds.
   */
  async shutdown(): Promise<void> {
    this.closed = true;
    for (const game of this.games.values()) {
      game.timer?.cancel();
      game.timer = null;
    }
    // A queued command may start more writes: wait until nothing is left. Past a few rounds it
    // gives up and the close goes on; index.ts bounds the whole shutdown anyway.
    for (let round = 0; round < 5; round++) {
      const work = [...this.queues.values(), ...this.pending];
      if (work.length === 0) return;
      await Promise.allSettled(work);
      this.queues.clear();
    }
  }

  // -------------------------------------------------------------------------
  // Game lifecycle
  // -------------------------------------------------------------------------

  private async startGame(channelId: string, from: 'new' | 'saved'): Promise<void> {
    const previous = this.games.get(channelId);
    if (from === 'saved' && previous && isGameRunning(previous.state)) {
      throw new CommandRejectedError('gameRunning', "A game is running: it can't be continued");
    }
    // A saved game is looked up before createGameSession, which would close it.
    const resumable = from === 'saved' ? await this.store.findResumableGame(channelId) : null;
    if (from === 'saved' && !resumable) {
      throw new CommandRejectedError('noSavedGame', 'There is no saved game to continue');
    }

    // Detach the previous game before any other await: chat stops reaching it, its timer
    // stops, and its session is closed exactly once. If a write below fails, the channel is
    // left without a game (idle) instead of with a half-stopped one.
    if (previous) {
      this.games.delete(channelId);
      await this.closeGame(previous);
    }

    const now = this.now();
    const settings = resumable?.saved.settings ?? (await this.store.getSettings(channelId));
    const sessionId =
      resumable?.sessionId ??
      (await this.store.createGameSession(channelId, settings.dictionaryRegion, new Date(now)));
    const state = createGameState(
      gameSettings(settings),
      resumable ? { level: resumable.saved.level, ranking: resumable.saved.ranking } : {},
    );
    const game: ChannelGame = { state, settings, sessionId, timer: null };
    this.games.set(channelId, game);
    await this.startNextRound(channelId, game);
  }

  /**
   * "Terminar" (§2): closes the game with its stats and leaves the channel idle. No event
   * carries it: the realtime layer pushes a fresh `state.snapshot` after the command.
   */
  private async stopGame(channelId: string): Promise<void> {
    const game = this.games.get(channelId);
    if (!game) return;
    const closing = { ...game };
    game.timer = null;
    game.sessionId = null;
    game.state = createGameState(game.state.settings);
    await this.closeGame(closing);
  }

  /** Cancels a game's timer and closes its session with the stats it reached. */
  private async closeGame(game: ChannelGame): Promise<void> {
    game.timer?.cancel();
    game.timer = null;
    const { sessionId } = game;
    game.sessionId = null;
    if (sessionId !== null) {
      await this.store.endGameSession(sessionId, statsOf(game.state), new Date(this.now()));
    }
  }

  /** Starts `state.level` on a board for its length, or ends the game when there is none. */
  private async startNextRound(channelId: string, game: ChannelGame): Promise<void> {
    const board = await this.pickBoard(
      channelId,
      game.state.level,
      game.state.settings.dictionaryRegion,
    );
    // The game may have been replaced or stopped while the board was being fetched.
    if (this.games.get(channelId) !== game) return;
    if (game.state.phase !== 'idle' && game.state.phase !== 'levelEnd') return;
    const now = this.now();
    const transition = board
      ? startRound(game.state, board, now, this.random)
      : endGameWithoutBoards(game.state);
    this.commit(channelId, game, transition);
    if (board) {
      this.background(
        channelId,
        this.store.markBoardPlayed(channelId, board.boardId, new Date(now)),
      );
    }
  }

  private async skip(channelId: string): Promise<void> {
    const game = this.games.get(channelId);
    const round = game?.state.round;
    if (!game || !round || (game.state.phase !== 'playing' && game.state.phase !== 'paused'))
      return;

    const level = round.level + 1;
    const board = await this.pickBoard(channelId, level, game.state.settings.dictionaryRegion);
    // Chat isn't queued: the round may have ended (every answer found) during the lookup.
    const current = game.state;
    if (
      this.games.get(channelId) !== game ||
      !isGameRunning(current) ||
      current.phase === 'levelEnd' ||
      current.round?.level !== round.level
    ) {
      return;
    }
    const now = this.now();
    if (!board) {
      this.commit(channelId, game, endGameWithoutBoards(game.state));
      return;
    }
    this.commit(channelId, game, skipLevel(game.state, board, now, this.random));
    this.background(channelId, this.store.markBoardPlayed(channelId, board.boardId, new Date(now)));
    this.background(channelId, this.saveLevel(game));
  }

  /**
   * A board for `level` that stays playable (15–40 answers) under the profile, its answers
   * filtered and in slot order. Walks the candidates of the level's seed length, asking for
   * every board of that length when the first page has none, then shorter lengths (§2).
   */
  private async pickBoard(
    channelId: string,
    level: number,
    region: RegionProfileId,
  ): Promise<RoundBoard | null> {
    const now = new Date(this.now());
    for (let length = seedLengthForLevel(level); length >= SEED_LENGTH.min; length--) {
      for (const limit of [BOARD_CANDIDATES_PAGE, ALL_BOARDS]) {
        const candidates = await this.store.findBoardCandidates(channelId, length, now, limit);
        for (const candidate of candidates) {
          const parsed = storedAnswersSchema.safeParse(candidate.answers);
          if (!parsed.success) {
            this.onError(channelId, new Error(`Board ${candidate.id} has malformed answers`));
            continue;
          }
          const answers = playableAnswers(parsed.data, region);
          if (answers) return { boardId: candidate.id, seed: candidate.seed, answers };
        }
        if (candidates.length < limit) break;
      }
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Transitions, timers and persistence
  // -------------------------------------------------------------------------

  private apply(channelId: string, rule: (state: GameState, now: number) => Transition): void {
    const game = this.games.get(channelId);
    if (game) this.commit(channelId, game, rule(game.state, this.now()));
  }

  /** Stores the new state, forwards its events, re-arms the timer and persists what is due. */
  private commit(channelId: string, game: ChannelGame, { state, events }: Transition): void {
    if (state === game.state && events.length === 0) return;
    game.state = state;
    this.armTimer(channelId, game);
    if (events.length > 0) {
      try {
        this.emitEvents(channelId, events);
      } catch (error) {
        // A broken sink must not stop the game: timers are armed and persistence still runs.
        this.onError(channelId, error);
      }
    }

    for (const event of events) {
      if (event.type === 'round.ended' && event.result === 'passed') {
        this.background(channelId, this.saveLevel(game));
      } else if (event.type === 'game.over' && game.sessionId !== null) {
        const sessionId = game.sessionId;
        game.sessionId = null;
        this.background(
          channelId,
          this.store.endGameSession(sessionId, statsOf(state), new Date(this.now())),
        );
      }
    }
  }

  private armTimer(channelId: string, game: ChannelGame): void {
    game.timer?.cancel();
    game.timer = null;
    if (this.closed) return;
    const deadline = nextDeadline(game.state);
    if (deadline === null) return;
    game.timer = this.setTimer(
      () => {
        this.enqueue(channelId, () => this.onTimer(channelId)).catch((error: unknown) =>
          this.onError(channelId, error),
        );
      },
      Math.max(0, deadline - this.now()),
    );
  }

  private async onTimer(channelId: string): Promise<void> {
    const game = this.games.get(channelId);
    if (!game) return;
    if (isNextRoundDue(game.state, this.now())) {
      try {
        await this.startNextRound(channelId, game);
      } catch (error) {
        // The database may be waking up (§12): try again shortly instead of hanging on the
        // level-end screen.
        this.onError(channelId, error);
        if (this.games.get(channelId) === game && !this.closed) {
          game.timer?.cancel();
          game.timer = this.setTimer(() => {
            this.enqueue(channelId, () => this.onTimer(channelId)).catch((retryError: unknown) =>
              this.onError(channelId, retryError),
            );
          }, NEXT_ROUND_RETRY_MS);
        }
        return;
      }
    } else {
      this.commit(channelId, game, tick(game.state, this.now()));
    }
    // A timer may fire a little before its deadline, leaving nothing to apply: arm it again so
    // the round, the lock or the level-end screen still ends.
    if (this.games.get(channelId) === game) this.armTimer(channelId, game);
  }

  /** Saves the snapshot to continue from the level the game is now on (§12). */
  private async saveLevel(game: ChannelGame): Promise<void> {
    if (game.sessionId === null) return;
    const { state } = game;
    await this.store.saveLevelSnapshot(
      game.sessionId,
      {
        level: state.level,
        region: state.settings.dictionaryRegion,
        settings: game.settings,
        ranking: [...state.ranking],
      },
      statsOf(state),
    );
  }

  /** Runs `work` after everything already queued for the channel. */
  private enqueue(channelId: string, work: () => Promise<void> | void): Promise<void> {
    const result = (this.queues.get(channelId) ?? Promise.resolve()).then(work);
    // A failure rejects this call only; the queue goes on with the next one.
    this.queues.set(
      channelId,
      result.catch(() => {}),
    );
    return result;
  }

  private background(channelId: string, work: Promise<void>): void {
    const tracked: Promise<void> = work
      .catch((error: unknown) => this.onError(channelId, error))
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }
}
