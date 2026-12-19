// Drizzle schema (docs/SPEC.md §6.1). Column names are snake_case in the database and
// camelCase here: both the client (`createDb`) and drizzle-kit use `casing: 'snake_case'`.
import {
  DEFAULT_SETTINGS,
  PLATFORMS,
  SETTINGS_LIMITS,
  type BoardAnswer,
  type RegionProfileId,
} from '@palabreo/shared';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type { GameSnapshot } from './game-snapshot';

/** `column BETWEEN min AND max`, with the limits inlined (DDL can't take parameters). */
const between = (column: AnyPgColumn, { min, max }: { min: number; max: number }): SQL =>
  sql`${column} between ${sql.raw(String(min))} and ${sql.raw(String(max))}`;

export const platform = pgEnum('platform', PLATFORMS);

export const streamers = pgTable(
  'streamers',
  {
    // Random UUID: it travels in the session cookie and as the channel id, so it mustn't be guessable.
    id: uuid().primaryKey().defaultRandom(),
    platform: platform().notNull(),
    platformUserId: text().notNull(),
    login: text().notNull(),
    displayName: text().notNull(),
    avatarUrl: text(),
    // OAuth tokens, encrypted with AES-256-GCM (§8). Null for the `dev` streamer and rooms.
    accessToken: text(),
    refreshToken: text(),
    tokenExpiresAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  // Constraint names are explicit: drizzle-kit would build them from the camelCase keys.
  (t) => [unique('streamers_platform_user_unique').on(t.platform, t.platformUserId)],
);

/**
 * Online rooms (§13): each one is a channel, with its row in `streamers` (`platform = 'room'`),
 * so settings, games and played boards hang from it as for a streamer. Deleting that row takes
 * the room and everything else of it (§13.7).
 */
export const rooms = pgTable(
  'rooms',
  {
    streamerId: uuid()
      .primaryKey()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    /** Canonical code (`parseRoomCode`), also the streamer row's `platformUserId` and `login`. */
    code: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** Creation, a player joining, a game starting and a level ending; expiry counts from it. */
    lastActiveAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('rooms_code_unique').on(t.code), index().on(t.lastActiveAt)],
);

export const settings = pgTable(
  'settings',
  {
    streamerId: uuid()
      .primaryKey()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    roundSeconds: smallint().notNull().default(DEFAULT_SETTINGS.roundSeconds),
    goalPercent: smallint().notNull().default(DEFAULT_SETTINGS.goalPercent),
    lockSeconds: smallint().notNull().default(DEFAULT_SETTINGS.lockSeconds),
    // Plain text instead of an enum: the profile list can grow without a migration. Zod validates it.
    dictionaryRegion: text()
      .$type<RegionProfileId>()
      .notNull()
      .default(DEFAULT_SETTINGS.dictionaryRegion),
    soundEnabled: boolean().notNull().default(DEFAULT_SETTINGS.soundEnabled),
  },
  (t) => [
    check('settings_round_seconds_range', between(t.roundSeconds, SETTINGS_LIMITS.roundSeconds)),
    check('settings_goal_percent_range', between(t.goalPercent, SETTINGS_LIMITS.goalPercent)),
    check('settings_lock_seconds_range', between(t.lockSeconds, SETTINGS_LIMITS.lockSeconds)),
  ],
);

export const words = pgTable('words', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  normalized: text().notNull().unique(),
  display: text().notNull(),
  /** Region bitmask (§6.2). */
  regions: integer().notNull(),
  /** Occurrences in FrequencyWords; 0 for whitelisted words that aren't there (§6.3). */
  frequency: integer().notNull().default(0),
});

export const boards = pgTable(
  'boards',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Normalized seed word. */
    seed: text().notNull().unique(),
    /** The seed's letters sorted (`letterSignature`); the engine shuffles them per round. */
    displayLetters: text().notNull(),
    length: smallint().notNull(),
    /** Every sub-anagram with its region bitmask; filtered by profile at play time (§6.4). */
    answers: jsonb().$type<BoardAnswer[]>().notNull(),
  },
  (t) => [
    index().on(t.length),
    check('boards_length_range', between(t.length, { min: 6, max: 9 })),
  ],
);

export const gameSessions = pgTable(
  'game_sessions',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    streamerId: uuid()
      .notNull()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    region: text().$type<RegionProfileId>().notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp({ withTimezone: true }),
    maxLevel: smallint().notNull().default(1),
    totalWords: integer().notNull().default(0),
    playersCount: integer().notNull().default(0),
    /** Saved at the end of each level, to continue after a restart (§12). */
    snapshot: jsonb().$type<GameSnapshot>(),
  },
  (t) => [
    index().on(t.streamerId, t.startedAt),
    // At most one open game per streamer (createGameSession closes the previous one).
    uniqueIndex('game_sessions_one_open_per_streamer')
      .on(t.streamerId)
      .where(sql`${t.endedAt} is null`),
  ],
);

/**
 * One row per (streamer, board), with the last time it was played: replaying a board
 * (allowed after 30 days, or when none is left) updates `playedAt`.
 */
export const playedBoards = pgTable(
  'played_boards',
  {
    streamerId: uuid()
      .notNull()
      .references(() => streamers.id, { onDelete: 'cascade' }),
    boardId: integer()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    playedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.streamerId, t.boardId] })],
);
