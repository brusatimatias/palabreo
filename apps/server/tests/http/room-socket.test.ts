// The room socket end to end (§5.3, §13.3–§13.5, §10): room socket → RoomAdapter → engine →
// every player's socket, host-only commands and kicks, one socket per player, restarts, the idle
// teardown and expiry while in use.
import {
  type RoomServerMessage,
  SETTINGS_LOCKED_ERROR,
  createRoomResponseSchema,
  roomResponseSchema,
} from '@palabreo/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterEach, expect, it, vi } from 'vitest';
import { rooms } from '../../src/db/schema';
import { IDLE_TEARDOWN_MS } from '../../src/realtime/channel-lifecycle';
import { KICKED_CLOSE, REPLACED_CLOSE } from '../../src/routes/ws-room';
import {
  ORIGIN,
  buildTestApp,
  closeCode,
  cookieOf,
  insertPlayableBoards,
  listen,
  send,
} from '../helpers/app';
import { describeWithDb } from '../helpers/db';

describeWithDb('room socket', (db) => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  async function boot() {
    const app = await buildTestApp(db());
    apps.push(app);
    return app;
  }

  async function createRoom(app: FastifyInstance, name = 'Juli') {
    const response = await app.inject({
      method: 'POST',
      url: '/api/rooms',
      headers: { origin: ORIGIN },
      payload: { name },
    });
    expect(response.statusCode).toBe(201);
    return { code: createRoomResponseSchema.parse(response.json()).code, host: cookieOf(response) };
  }

  async function join(app: FastifyInstance, code: string, name: string) {
    const response = await app.inject({
      method: 'POST',
      url: `/api/rooms/${code}/players`,
      headers: { origin: ORIGIN },
      payload: { name },
    });
    expect(response.statusCode).toBe(201);
    const cookie = cookieOf(response);
    return { cookie, id: roomResponseSchema.parse(response.json()).me!.id };
  }

  const upgrade = (app: FastifyInstance, code: string, headers: Record<string, string>) =>
    app.injectWS(`/ws/room/${code}`, { headers });

  /** Opens a player's room socket and waits for its snapshot. */
  async function open(app: FastifyInstance, code: string, cookie: string) {
    const socket = await upgrade(app, code, { cookie, origin: ORIGIN });
    const page = listen<RoomServerMessage>(socket);
    await page.next('state.snapshot');
    return { socket, page };
  }

  /** A room with its host and a guest, both connected. */
  async function roomWithGuest(app: FastifyInstance) {
    const { code, host } = await createRoom(app);
    const guest = await join(app, code, 'Tomi');
    const hostPage = await open(app, code, host);
    const guestPage = await open(app, code, guest.cookie);
    return { code, host, guest, hostPage, guestPage };
  }

  const names = (message: Extract<RoomServerMessage, { type: 'room.players' }>) =>
    message.players.map(({ name, online }) => `${name}:${online ? 'on' : 'off'}`);

  it('authorizes the upgrade by origin, live room and room cookie (§13.4)', async () => {
    const app = await boot();
    const { code, host } = await createRoom(app);
    const other = await createRoom(app, 'Ana');

    await expect(upgrade(app, code, { cookie: host })).rejects.toThrow(/403/);
    await expect(
      upgrade(app, code, { cookie: host, origin: 'https://evil.example' }),
    ).rejects.toThrow(/403/);
    await expect(upgrade(app, 'ZZZZZZZZ', { cookie: host, origin: ORIGIN })).rejects.toThrow(/404/);
    await expect(upgrade(app, code, { origin: ORIGIN })).rejects.toThrow(/401/);
    // Another room's cookie is no key to this one.
    await expect(upgrade(app, code, { cookie: other.host, origin: ORIGIN })).rejects.toThrow(/401/);
  });

  it('greets a player with the room snapshot and tells the others who connects (§13.3)', async () => {
    const app = await boot();
    const { code, host } = await createRoom(app);
    const guest = await join(app, code, 'Tomi');

    const hostSocket = await upgrade(app, code, { cookie: host, origin: ORIGIN });
    const hostPage = listen<RoomServerMessage>(hostSocket);
    const snapshot = await hostPage.next('state.snapshot');
    expect(snapshot).toMatchObject({ phase: 'idle', connection: 'connected', resumable: null });
    expect(snapshot).not.toHaveProperty('soundEnabled');
    expect(snapshot.players).toEqual([
      expect.objectContaining({ name: 'Juli', isHost: true, online: true }),
      expect.objectContaining({ name: 'Tomi', isHost: false, online: false }),
    ]);

    // The host's own connect came in its snapshot; the guest's arrives as `room.players`.
    const guestPage = await open(app, code, guest.cookie);
    expect(names(await hostPage.next('room.players'))).toEqual(['Juli:on', 'Tomi:on']);

    // terminate(), not close(): injectWS's in-memory socket never finishes a client-initiated
    // close handshake on the server side, which a real TCP connection does.
    const closed = closeCode(guestPage.socket);
    guestPage.socket.terminate();
    await closed;
    expect(names(await hostPage.next('room.players', 2))).toEqual(['Juli:on', 'Tomi:off']);
  });

  it("plays: a guest's guess reaches the engine and every player, with their name", async () => {
    await insertPlayableBoards(db());
    const app = await boot();
    const { hostPage, guestPage, guest } = await roomWithGuest(app);

    send(hostPage.socket, { type: 'game.start', from: 'new' });
    await guestPage.page.next('round.started');
    send(guestPage.socket, { type: 'guess', text: 'CAMIÓN!! jaja' });

    for (const { page } of [hostPage, guestPage]) {
      expect(await page.next('word.found')).toMatchObject({
        word: 'camión',
        player: { userId: guest.id, username: 'Tomi' },
        isFullWord: true,
      });
    }
    // No answer of its own: the board is the feedback (§13.5).
    expect(guestPage.page.types()).not.toContain('command.rejected');
  });

  it('applies game commands and kicks only from the host (§5.5)', async () => {
    await insertPlayableBoards(db());
    const app = await boot();
    const { hostPage, guestPage } = await roomWithGuest(app);
    const hostId = (await hostPage.page.next('state.snapshot')).players[0]!.id;

    send(guestPage.socket, { type: 'game.start', from: 'new' });
    send(guestPage.socket, { type: 'room.kick', playerId: hostId });
    send(guestPage.socket, { type: 'ping' });
    await guestPage.page.next('pong');
    expect(hostPage.page.types()).not.toContain('round.started');
    expect(guestPage.page.types()).not.toContain('round.started');

    send(hostPage.socket, { type: 'game.start', from: 'new' });
    await guestPage.page.next('round.started');
    send(guestPage.socket, { type: 'game.pause' });
    send(hostPage.socket, { type: 'game.start', from: 'saved' });
    // The host's rejected command comes back to the host only.
    expect(await hostPage.page.next('command.rejected')).toMatchObject({
      command: 'game.start',
      reason: 'gameRunning',
    });
    expect(guestPage.page.types()).not.toContain('game.paused');
    expect(guestPage.page.types()).not.toContain('command.rejected');
  });

  it('kicks a guest: told why, closed, out of the list, cookie refused (§13.3)', async () => {
    const app = await boot();
    const { code, hostPage, guestPage, guest } = await roomWithGuest(app);

    const closed = closeCode(guestPage.socket);
    send(hostPage.socket, { type: 'room.kick', playerId: guest.id });
    expect(await closed).toBe(KICKED_CLOSE);
    expect(guestPage.page.messages.at(-1)).toEqual({ type: 'room.closed', reason: 'kicked' });
    const list = await hostPage.page.next('room.players', 2);
    expect(names(list)).toEqual(['Juli:on']);

    await expect(upgrade(app, code, { cookie: guest.cookie, origin: ORIGIN })).rejects.toThrow(
      /401/,
    );
    const read = await app.inject({ url: `/api/rooms/${code}`, headers: { cookie: guest.cookie } });
    expect(read.json()).toMatchObject({ me: null });
    // The kicked cookie is cleared, so the page shows the entry screen (another name is fine).
    expect(read.cookies[0]).toMatchObject({ name: `palabreo_room_${code}`, value: '' });
    expect((await join(app, code, 'Tomás')).cookie).toBeTruthy();
  });

  it('keeps one socket per player: the newest wins (§5.3)', async () => {
    await insertPlayableBoards(db());
    const app = await boot();
    const { code, hostPage, guestPage, guest } = await roomWithGuest(app);

    const replacedCode = closeCode(guestPage.socket);
    const second = await open(app, code, guest.cookie);
    expect(await replacedCode).toBe(REPLACED_CLOSE);
    // The old socket's close didn't take the player offline.
    await new Promise((resolve) => setImmediate(resolve));
    expect(names(hostPage.page.messages.findLast((m) => m.type === 'room.players')!)).toEqual([
      'Juli:on',
      'Tomi:on',
    ]);

    send(hostPage.socket, { type: 'game.start', from: 'new' });
    await second.page.next('round.started');
    send(second.socket, { type: 'guess', text: 'mano' });
    expect((await hostPage.page.next('word.found')).player.username).toBe('Tomi');
  });

  it('locks region and round length while the room plays (§13.2, §7.9)', async () => {
    await insertPlayableBoards(db());
    const app = await boot();
    const { code, host, hostPage } = await roomWithGuest(app);
    send(hostPage.socket, { type: 'game.start', from: 'new' });
    await hostPage.page.next('round.started');

    const patch = (payload: object) =>
      app.inject({
        method: 'PATCH',
        url: `/api/rooms/${code}/settings`,
        headers: { cookie: host, origin: ORIGIN },
        payload,
      });
    const locked = await patch({ roundSeconds: 200 });
    expect(locked.statusCode).toBe(409);
    expect(locked.json()).toMatchObject({ error: SETTINGS_LOCKED_ERROR });
    expect((await patch({ goalPercent: 80 })).statusCode).toBe(200);
  });

  it('shuts down gracefully and continues after a restart, same names and ranking (§12, §13.4)', async () => {
    await insertPlayableBoards(db());
    const first = await boot();
    const { code, host, guest, hostPage, guestPage } = await roomWithGuest(first);
    send(hostPage.socket, { type: 'game.start', from: 'new' });
    await guestPage.page.next('round.started');
    send(guestPage.socket, { type: 'guess', text: 'camino' });
    await hostPage.page.next('word.found');
    send(hostPage.socket, { type: 'game.skipLevel' });
    await hostPage.page.next('round.started', 2);

    const closed = closeCode(guestPage.socket);
    await first.close();
    expect(await closed).toBe(1001);
    // The only link status a room ever hears (§5.4): never the adapter's connecting/connected.
    expect(guestPage.page.messages.filter((m) => m.type === 'connection.status')).toEqual([
      { type: 'connection.status', status: 'restarting' },
    ]);
    expect(guestPage.page.messages.at(-1)).toEqual({
      type: 'connection.status',
      status: 'restarting',
    });

    // A new server with empty memory: the cookies alone bring everyone back.
    const second = await boot();
    const hostAgain = await open(second, code, host);
    const guestAgain = await open(second, code, guest.cookie);
    expect(hostAgain.page.messages[0]).toMatchObject({
      phase: 'idle',
      resumable: { level: 2 },
    });
    expect(names(await hostAgain.page.next('room.players'))).toEqual(['Juli:on', 'Tomi:on']);

    send(hostAgain.socket, { type: 'game.start', from: 'saved' });
    const resumed = await guestAgain.page.next('state.snapshot', 2);
    expect(resumed).toMatchObject({ phase: 'playing', round: { level: 2 } });
    expect(resumed.ranking).toEqual([
      expect.objectContaining({ player: { userId: guest.id, username: 'Tomi' }, words: 1 }),
    ]);
  });

  it("forgets an idle room's players after 5 minutes, keeping the room (§12)", async () => {
    const app = await boot();
    const { code, hostPage, guestPage, guest } = await roomWithGuest(app);
    // Fake but still running clocks: the server side of the kicked socket closes on ws' own
    // close timeout (injectWS never completes the handshake, see above), and the idle teardown
    // counts from the last page leaving.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const kicked = closeCode(guestPage.socket);
    send(hostPage.socket, { type: 'room.kick', playerId: guest.id });
    await kicked;
    await vi.advanceTimersByTimeAsync(60_000);

    const closed = closeCode(hostPage.socket);
    hostPage.socket.terminate();
    await closed;
    await new Promise((resolve) => setTimeout(resolve, 50));
    await vi.advanceTimersByTimeAsync(IDLE_TEARDOWN_MS);
    vi.useRealTimers();

    // The kicked list went with the players (§13.4): the old cookie works again.
    expect((await open(app, code, guest.cookie)).page.messages[0]).toMatchObject({
      type: 'state.snapshot',
    });
    expect(await db().select().from(rooms).where(eq(rooms.code, code))).toHaveLength(1);
  });

  it('never expires a room in use, opened or swept (§13.7)', async () => {
    const app = await boot();
    const { code, host } = await createRoom(app);
    await open(app, code, host);
    await db().execute(
      sql`update ${rooms} set last_active_at = now() - interval '30 hours' where code = ${code}`,
    );

    // The sweep on room creation leaves it alone.
    await createRoom(app, 'Ana');
    expect(await db().select().from(rooms).where(eq(rooms.code, code))).toHaveLength(1);
    // Opening it counts as activity.
    const read = await app.inject({ url: `/api/rooms/${code}`, headers: { cookie: host } });
    expect(read.statusCode).toBe(200);
    const [row] = await db().select().from(rooms).where(eq(rooms.code, code));
    expect(Date.now() - row!.lastActiveAt.getTime()).toBeLessThan(60_000);
  });
});
