import { describe, expect, it } from 'vitest';
import {
  chatMessageSchema,
  commandSchema,
  dashboardClientMessageSchema,
  GAME_PHASES,
  isRunningPhase,
  overlayClientMessageSchema,
  serverEventSchema,
  serverMessageSchema,
  type Command,
  type ServerEvent,
} from '../src/index';

const now = 1_760_000_000_000;
const juli = { userId: 'u-1', username: 'juli' };
const pepe = { userId: 'u-2', username: 'pepe' };
const ranking = [
  { player: pepe, points: 22, words: 1 },
  { player: juli, points: 3, words: 1 },
];
const letters = ['c', 'n', 'a', 'o', 'n', 'i', 'c'];

// One valid example of every server event (§5.4).
const events: ServerEvent[] = [
  {
    type: 'state.snapshot',
    serverNow: now,
    phase: 'playing',
    connection: 'connected',
    overlay: { layout: 'full', soundEnabled: true },
    round: {
      level: 3,
      region: 'rioplatense',
      letters,
      slots: [
        {
          index: 0,
          length: 3,
          found: { word: 'sol', player: juli, points: 3, isFullWord: false },
          revealed: null,
        },
        { index: 1, length: 7, found: null, revealed: null },
      ],
      goal: 2,
      goalReached: false,
      endsAt: now + 84_000,
      remainingMs: null,
      locks: [{ player: juli, releasesAt: now + 9_000, remainingMs: null }],
    },
    levelEnd: null,
    gameOver: null,
    ranking,
    resumable: null,
  },
  {
    type: 'round.started',
    level: 1,
    region: 'general',
    letters,
    slots: [
      { index: 0, length: 3 },
      { index: 1, length: 7 },
    ],
    goal: 2,
    endsAt: now + 120_000,
    serverNow: now,
  },
  { type: 'letters.shuffled', letters: [...letters].reverse() },
  {
    type: 'word.found',
    slotIndex: 1,
    word: 'canción',
    player: pepe,
    points: 22,
    isFullWord: true,
  },
  { type: 'lock.added', player: pepe, releasesAt: now + 15_000, serverNow: now },
  { type: 'lock.released', player: pepe },
  { type: 'goal.reached', level: 1 },
  {
    type: 'round.ended',
    level: 1,
    result: 'passed',
    stars: 2,
    found: 15,
    total: 18,
    missed: [{ slotIndex: 4, word: 'ancón' }],
    levelTop: ranking,
    nextRoundAt: now + 8_000,
    serverNow: now,
  },
  { type: 'game.over', reason: 'goalMissed', level: 4, topPlayers: ranking },
  { type: 'game.paused', remainingMs: 42_000 },
  { type: 'game.resumed', endsAt: now + 42_000, locks: [], serverNow: now },
  { type: 'connection.status', status: 'restarting' },
];

describe('isRunningPhase', () => {
  it('is true for a round in progress or the level-end screen', () => {
    expect(GAME_PHASES.filter(isRunningPhase)).toEqual(['playing', 'paused', 'levelEnd']);
  });
});

describe('serverEventSchema', () => {
  it('covers every event type of §5.4', () => {
    expect(serverEventSchema.options.map((option) => option.shape.type.value).sort()).toEqual(
      events.map((event) => event.type).sort(),
    );
  });

  it.each(events.map((event) => [event.type, event] as const))(
    'round-trips %s through JSON',
    (_type, event) => {
      expect(serverEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(event);
    },
  );

  it('rejects unknown event types', () => {
    expect(serverEventSchema.safeParse({ type: 'word.lost' }).success).toBe(false);
  });

  it('rejects accented or uppercase seed letters', () => {
    const shuffled = { type: 'letters.shuffled', letters: ['á', 'b', 'c', 'd', 'e', 'f'] };
    expect(serverEventSchema.safeParse(shuffled).success).toBe(false);
    shuffled.letters[0] = 'A';
    expect(serverEventSchema.safeParse(shuffled).success).toBe(false);
    shuffled.letters[0] = 'ñ';
    expect(serverEventSchema.safeParse(shuffled).success).toBe(true);
  });

  it('rejects more than 3 stars and a level-end top longer than 3', () => {
    const ended = events.find((event) => event.type === 'round.ended');
    expect(serverEventSchema.safeParse({ ...ended, stars: 4 }).success).toBe(false);
    expect(
      serverEventSchema.safeParse({ ...ended, levelTop: [...ranking, ...ranking] }).success,
    ).toBe(false);
  });
});

describe('serverMessageSchema', () => {
  it('accepts events and pong', () => {
    expect(serverMessageSchema.safeParse(events[0]).success).toBe(true);
    expect(serverMessageSchema.parse({ type: 'pong', serverNow: now })).toEqual({
      type: 'pong',
      serverNow: now,
    });
  });
});

describe('commands', () => {
  const commands: Command[] = [
    { type: 'game.start', from: 'new' },
    { type: 'game.start', from: 'saved' },
    { type: 'game.pause' },
    { type: 'game.resume' },
    { type: 'game.skipLevel' },
    { type: 'game.restart' },
    { type: 'game.stop' },
    { type: 'letters.shuffle' },
  ];

  it.each(commands.map((command) => [JSON.stringify(command), command] as const))(
    'round-trips %s',
    (_type, command) => {
      expect(commandSchema.parse(JSON.parse(JSON.stringify(command)))).toEqual(command);
    },
  );

  it('rejects unknown commands and extra fields', () => {
    expect(commandSchema.safeParse({ type: 'game.cheat' }).success).toBe(false);
    expect(commandSchema.safeParse({ type: 'game.start', from: 'new', level: 9 }).success).toBe(
      false,
    );
  });

  it('requires game.start to say where to start from', () => {
    expect(commandSchema.safeParse({ type: 'game.start' }).success).toBe(false);
    expect(commandSchema.safeParse({ type: 'game.start', from: 'level5' }).success).toBe(false);
  });

  it('accepts commands and ping on the dashboard socket', () => {
    expect(dashboardClientMessageSchema.safeParse({ type: 'game.pause' }).success).toBe(true);
    expect(dashboardClientMessageSchema.safeParse({ type: 'ping' }).success).toBe(true);
  });

  it('accepts only ping on the overlay socket', () => {
    expect(overlayClientMessageSchema.safeParse({ type: 'ping' }).success).toBe(true);
    expect(overlayClientMessageSchema.safeParse({ type: 'game.start' }).success).toBe(false);
  });
});

describe('chatMessageSchema', () => {
  const message = {
    platform: 'kick',
    channelId: 'streamer-1',
    userId: 'u-1',
    username: 'juli',
    text: 'canción!',
    receivedAt: now,
  };

  it('accepts a chat message', () => {
    expect(chatMessageSchema.parse(message)).toEqual(message);
  });

  it('rejects unknown platforms', () => {
    expect(chatMessageSchema.safeParse({ ...message, platform: 'youtube' }).success).toBe(false);
  });
});
