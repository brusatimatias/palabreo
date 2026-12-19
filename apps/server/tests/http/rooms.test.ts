// Rooms REST routes against the test database (§5.6, §13.2–§13.4, §13.7, §8).
import {
  DEFAULT_SETTINGS,
  ROOM_MAX_PLAYERS,
  createRoomResponseSchema,
  roomResponseSchema,
} from '@palabreo/shared';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { findRoomByCode } from '../../src/db/repositories/rooms';
import { rooms, streamers } from '../../src/db/schema';
import { ROOM_CREATE_RATE_LIMIT, ROOM_JOIN_RATE_LIMIT } from '../../src/http/rate-limit';
import { ORIGIN, buildTestApp, cookieOf } from '../helpers/app';
import { describeWithDb } from '../helpers/db';

describeWithDb('rooms REST API', (db) => {
  let app: FastifyInstance;
  beforeEach(async () => {
    app = await buildTestApp(db());
  });
  afterEach(async () => {
    await app.close();
  });

  const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({
      method: 'POST',
      url,
      headers: { origin: ORIGIN, ...headers },
      payload: payload as object,
    });

  async function createRoom(name = 'Juli') {
    const response = await post('/api/rooms', { name });
    expect(response.statusCode).toBe(201);
    return { code: createRoomResponseSchema.parse(response.json()).code, host: cookieOf(response) };
  }

  const getRoom = async (code: string, cookie?: string) => {
    const response = await app.inject({
      url: `/api/rooms/${code}`,
      headers: cookie ? { cookie } : {},
    });
    return {
      response,
      body: response.statusCode === 200 ? roomResponseSchema.parse(response.json()) : null,
    };
  };

  async function joinRoom(code: string, name: string) {
    const response = await post(`/api/rooms/${code}/players`, { name });
    return { response, cookie: response.statusCode === 201 ? cookieOf(response) : '' };
  }

  const patchSettings = (code: string, payload: unknown, cookie?: string) =>
    app.inject({
      method: 'PATCH',
      url: `/api/rooms/${code}/settings`,
      headers: { origin: ORIGIN, ...(cookie ? { cookie } : {}) },
      payload: payload as object,
    });

  /** Moves the room's last activity back by `hours`. */
  const age = (code: string, hours: number) =>
    db().execute(
      sql`update ${rooms} set last_active_at = now() - make_interval(hours => ${hours}) where code = ${code}`,
    );

  it('creates a room with a host cookie for it, httpOnly and lax', async () => {
    const response = await post('/api/rooms', { name: '  Juli  ' });
    expect(response.statusCode).toBe(201);
    const { code } = createRoomResponseSchema.parse(response.json());
    expect(response.cookies).toHaveLength(1);
    expect(response.cookies[0]).toMatchObject({
      name: `palabreo_room_${code}`,
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
    });

    const { body } = await getRoom(code, cookieOf(response));
    expect(body).toMatchObject({
      code,
      me: { name: 'Juli', isHost: true },
      settings: DEFAULT_SETTINGS,
    });
  });

  it('refuses an invalid name and a request from another origin', async () => {
    const invalid = await post('/api/rooms', { name: '🙂' });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: 'INVALID_NAME' });
    expect(
      (await post('/api/rooms', { name: 'Juli' }, { origin: 'https://evil.example' })).statusCode,
    ).toBe(403);
    expect(await db().select().from(streamers)).toEqual([]);
  });

  it('finds a room by its code however it was typed, and 404s otherwise', async () => {
    const { code } = await createRoom();
    const typed = [code.toLowerCase(), `${code.slice(0, 4)}-${code.slice(4)}`];
    for (const variant of typed) {
      const { body } = await getRoom(variant);
      expect(body).toEqual({ code, me: null, settings: null });
    }
    for (const missing of ['ZZZZZZZZ', 'not-a-code', 'U'.repeat(8)]) {
      const { response } = await getRoom(missing);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: 'ROOM_NOT_FOUND' });
    }
  });

  it('lets guests in with a name, unique without case or accents', async () => {
    const { code } = await createRoom('Juli');
    const taken = await joinRoom(code, 'JULÍ');
    expect(taken.response.statusCode).toBe(409);
    expect(taken.response.json()).toEqual({ error: 'NAME_TAKEN' });

    const tomi = await joinRoom(code, 'Tomi');
    expect(tomi.response.statusCode).toBe(201);
    expect(roomResponseSchema.parse(tomi.response.json())).toMatchObject({
      code,
      me: { name: 'Tomi', isHost: false },
      settings: null,
    });
    expect((await getRoom(code, tomi.cookie)).body?.me?.name).toBe('Tomi');
    expect((await joinRoom(code, '')).response.statusCode).toBe(400);
    expect((await joinRoom('ZZZZZZZZ', 'Ana')).response.statusCode).toBe(404);
  });

  it('answers a player already in without joining again', async () => {
    const { code, host } = await createRoom('Juli');
    const again = await post(`/api/rooms/${code}/players`, { name: 'Otro' }, { cookie: host });
    expect(again.statusCode).toBe(200);
    expect(roomResponseSchema.parse(again.json()).me).toMatchObject({ name: 'Juli', isHost: true });
  });

  it('fills up at 20 players, host included', async () => {
    const { code } = await createRoom('Host');
    for (let i = 1; i < ROOM_MAX_PLAYERS; i++) {
      expect((await joinRoom(code, `p${i}`)).response.statusCode).toBe(201);
    }
    const full = await joinRoom(code, 'one more');
    expect(full.response.statusCode).toBe(409);
    expect(full.response.json()).toEqual({ error: 'ROOM_FULL' });
  });

  it('records a join as activity', async () => {
    const { code } = await createRoom();
    await age(code, 5);
    await joinRoom(code, 'Tomi');
    const room = await findRoomByCode(db(), code);
    expect(Date.now() - room!.lastActiveAt.getTime()).toBeLessThan(60_000);
  });

  it('knows nobody from another room cookie or a tampered one', async () => {
    const first = await createRoom('Juli');
    const second = await createRoom('Ana');
    // Sent under the other room's name: the cookie name is bound into the encryption.
    const moved = first.host.replace(first.code, second.code);
    expect((await getRoom(second.code, moved)).body?.me).toBeNull();
    expect((await getRoom(first.code, `${first.host.slice(0, -2)}xx`)).body?.me).toBeNull();
  });

  it('brings players back after a restart, from their cookie alone', async () => {
    const { code, host } = await createRoom('Juli');
    const tomi = await joinRoom(code, 'Tomi');
    await app.close();
    app = await buildTestApp(db());

    expect((await getRoom(code, host)).body).toMatchObject({
      me: { name: 'Juli', isHost: true },
      settings: DEFAULT_SETTINGS,
    });
    expect((await getRoom(code, tomi.cookie)).body?.me).toMatchObject({
      name: 'Tomi',
      isHost: false,
    });
    // Their names are taken again.
    expect((await joinRoom(code, 'tomi')).response.statusCode).toBe(409);
  });

  it('renews the cookie each time the room is opened', async () => {
    const { code, host } = await createRoom();
    const { response } = await getRoom(code, host);
    expect(response.cookies[0]).toMatchObject({ name: `palabreo_room_${code}`, httpOnly: true });
    expect((await getRoom(code)).response.cookies).toEqual([]);
  });

  it('lets only the host change the settings, without the sound', async () => {
    const { code, host } = await createRoom();
    const guest = await joinRoom(code, 'Tomi');

    expect((await patchSettings(code, { goalPercent: 80 })).statusCode).toBe(401);
    const forbidden = await patchSettings(code, { goalPercent: 80 }, guest.cookie);
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.json()).toEqual({ error: 'NOT_ROOM_HOST' });
    expect((await patchSettings(code, { soundEnabled: false }, host)).statusCode).toBe(400);
    expect((await patchSettings(code, { goalPercent: 10 }, host)).statusCode).toBe(400);

    const saved = await patchSettings(
      code,
      { goalPercent: 80, dictionaryRegion: 'rioplatense' },
      host,
    );
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({
      ...DEFAULT_SETTINGS,
      goalPercent: 80,
      dictionaryRegion: 'rioplatense',
    });
    expect((await getRoom(code, host)).body?.settings?.goalPercent).toBe(80);
    expect((await patchSettings('ZZZZZZZZ', { goalPercent: 80 }, host)).statusCode).toBe(404);
  });

  it('deletes an expired room when it is opened', async () => {
    const { code, host } = await createRoom();
    await age(code, 23);
    expect((await getRoom(code, host)).response.statusCode).toBe(200);
    await age(code, 25);
    expect((await getRoom(code, host)).response.statusCode).toBe(404);
    expect(await db().select().from(streamers)).toEqual([]);
    expect((await joinRoom(code, 'Tomi')).response.statusCode).toBe(404);
  });

  it('answers 404 to every route of an expired room, and deletes it', async () => {
    const settingsRoom = await createRoom('Ana');
    await age(settingsRoom.code, 25);
    const patch = await patchSettings(settingsRoom.code, { goalPercent: 80 }, settingsRoom.host);
    expect(patch.statusCode).toBe(404);
    expect(patch.json()).toEqual({ error: 'ROOM_NOT_FOUND' });

    const joinRoomCode = (await createRoom('Beto')).code;
    await age(joinRoomCode, 25);
    expect((await joinRoom(joinRoomCode, 'Tomi')).response.statusCode).toBe(404);
    expect(await db().select().from(rooms)).toEqual([]);
  });

  it('sweeps expired rooms when a room is created', async () => {
    const expired = await createRoom('Ana');
    const live = await createRoom('Beto');
    await age(expired.code, 30);
    await age(live.code, 10);

    const created = await createRoom('Caro');
    const codes = (await db().select().from(rooms)).map((row) => row.code).sort();
    expect(codes).toEqual([live.code, created.code].sort());
  });

  it('limits room creation per IP', async () => {
    for (let i = 0; i < ROOM_CREATE_RATE_LIMIT.max; i++) {
      expect((await post('/api/rooms', { name: `p${i}` })).statusCode).toBe(201);
    }
    const limited = await post('/api/rooms', { name: 'one more' });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: 'RATE_LIMITED' });
    // Joining has its own budget.
    const [room] = await db().select().from(rooms);
    expect((await joinRoom(room!.code, 'Tomi')).response.statusCode).toBe(201);
  });

  it('limits joining per IP, apart from creating', async () => {
    const { code } = await createRoom();
    for (let i = 0; i < ROOM_JOIN_RATE_LIMIT.max; i++) {
      // Taken or not, every attempt counts: retrying names is what the budget is for.
      expect((await joinRoom(code, i === 0 ? 'Tomi' : 'Juli')).response.statusCode).not.toBe(429);
    }
    expect((await joinRoom(code, 'Ana')).response.statusCode).toBe(429);
    expect((await post('/api/rooms', { name: 'Caro' })).statusCode).toBe(201);
  });
});
