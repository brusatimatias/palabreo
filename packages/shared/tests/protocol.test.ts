import { describe, expect, it } from 'vitest';
import {
  GUESS_MAX_LENGTH,
  chatMessageSchema,
  commandSchema,
  dashboardClientMessageSchema,
  GAME_PHASES,
  roomClientMessageSchema,
  roomServerMessageSchema,
  isRunningPhase,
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
    soundEnabled: true,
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

describe('room socket messages (§5.4, §5.5, §13)', () => {
  const players = [
    { id: '3f0c8b5e-2a4d-4c7e-9a1b-5d6e7f8a9b0c', name: 'Juli', isHost: true, online: true },
    { id: '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Tomi', isHost: false, online: false },
  ];
  const snapshot = events[0] as Extract<ServerEvent, { type: 'state.snapshot' }>;
  const withoutSound: Partial<typeof snapshot> = { ...snapshot };
  delete withoutSound.soundEnabled;
  const roomSnapshot = { ...withoutSound, players };

  it('takes the room snapshot: no sound, with the players', () => {
    expect(roomServerMessageSchema.parse(roomSnapshot)).toEqual(roomSnapshot);
    // The game page's snapshot has no player list: it isn't a room's.
    expect(roomServerMessageSchema.safeParse(snapshot).success).toBe(false);
    expect(roomServerMessageSchema.parse({ ...roomSnapshot, soundEnabled: true })).toEqual(
      roomSnapshot,
    );
    expect(roomServerMessageSchema.safeParse(withoutSound).success).toBe(false);
  });

  it('takes every incremental event, the player list, the kick notice and pong', () => {
    for (const event of events.slice(1)) {
      expect(roomServerMessageSchema.safeParse(event).success).toBe(true);
    }
    const messages = [
      { type: 'room.players', players },
      { type: 'room.closed', reason: 'kicked' },
      { type: 'pong', serverNow: now },
      { type: 'command.rejected', command: 'game.start', reason: 'noSavedGame' },
    ];
    for (const message of messages) {
      expect(roomServerMessageSchema.parse(message)).toEqual(message);
    }
    expect(
      roomServerMessageSchema.safeParse({ type: 'room.closed', reason: 'bored' }).success,
    ).toBe(false);
  });

  it('accepts guesses up to 30 characters, kicks by player id, commands and ping', () => {
    const accepted = [
      { type: 'guess', text: 'canción' },
      { type: 'guess', text: 'x'.repeat(GUESS_MAX_LENGTH) },
      { type: 'room.kick', playerId: players[1]!.id },
      { type: 'game.start', from: 'new' },
      { type: 'ping' },
    ];
    for (const message of accepted) {
      expect(roomClientMessageSchema.parse(message)).toEqual(message);
    }
    const refused = [
      { type: 'guess', text: '' },
      { type: 'guess', text: 'x'.repeat(GUESS_MAX_LENGTH + 1) },
      { type: 'guess', text: 'sol', player: 'Juli' },
      { type: 'room.kick', playerId: 'Tomi' },
      { type: 'room.players', players },
    ];
    for (const message of refused) {
      expect(roomClientMessageSchema.safeParse(message).success).toBe(false);
    }
  });

  it('keeps guesses and kicks off the dashboard socket', () => {
    expect(dashboardClientMessageSchema.safeParse({ type: 'guess', text: 'sol' }).success).toBe(
      false,
    );
  });
});
