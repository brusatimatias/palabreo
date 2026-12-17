// End to end (§10 "Integración"): dev adapter → engine → hub → WebSocket clients, with the
// dashboard's commands and their authorization.
import { OVERLAY_CLOSE_CODES } from '@palabreo/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { describeWithDb } from '../helpers/db';
import { CAMINO } from '../engine/fixtures';
import {
  ORIGIN,
  buildTestApp,
  closeCodeOf,
  devLogin,
  insertPlayableBoards,
  listen,
  send,
} from '../helpers/app';

describeWithDb('realtime', (db) => {
  let app: FastifyInstance;
  let cookie: string;
  beforeEach(async () => {
    app = await buildTestApp(db());
    await insertPlayableBoards(db());
    cookie = await devLogin(app);
  });
  afterEach(async () => {
    await app.close();
  });

  const openDashboard = () =>
    app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } });
  const openOverlay = async () => {
    const me = (await app.inject({ url: '/api/me', headers: { cookie } })).json<{
      overlayUrl: string;
    }>();
    return app.injectWS(`/ws/overlay?token=${me.overlayUrl.split('/').pop() ?? ''}`);
  };
  const say = (username: string, text: string) =>
    app.inject({
      method: 'POST',
      url: '/api/dev/chat',
      headers: { cookie, origin: ORIGIN },
      payload: { username, text },
    });

  it('authorizes the dashboard by origin and session, the overlay by token', async () => {
    await expect(app.injectWS('/ws/dashboard', { headers: { cookie } })).rejects.toThrow(/403/);
    await expect(
      app.injectWS('/ws/dashboard', { headers: { cookie, origin: 'https://evil.example' } }),
    ).rejects.toThrow(/403/);
    await expect(app.injectWS('/ws/dashboard', { headers: { origin: ORIGIN } })).rejects.toThrow(
      /401/,
    );
    // An invalid overlay token is closed with a code the browser can read (§7.6).
    expect(await closeCodeOf(app, '/ws/overlay')).toBe(OVERLAY_CLOSE_CODES.invalidToken);
    expect(await closeCodeOf(app, '/ws/overlay?token=nope')).toBe(OVERLAY_CLOSE_CODES.invalidToken);
    expect(await closeCodeOf(app, `/ws/overlay?token=${'a'.repeat(43)}`)).toBe(
      OVERLAY_CLOSE_CODES.invalidToken,
    );
  });

  it('greets both clients with a snapshot; the dashboard connects the chat', async () => {
    const dashboard = listen(await openDashboard());
    const overlay = listen(await openOverlay());
    const [dashSnapshot, overlaySnapshot] = [
      await dashboard.next('state.snapshot'),
      await overlay.next('state.snapshot'),
    ];

    expect(dashSnapshot).toMatchObject({
      phase: 'idle',
      connection: 'connected',
      round: null,
      resumable: null,
    });
    expect(overlaySnapshot).toMatchObject({
      phase: 'idle',
      overlay: { layout: 'full', soundEnabled: true },
    });
  });

  it('plays a round: start, chat hits and locks reach both clients', async () => {
    const dashSocket = await openDashboard();
    const dashboard = listen(dashSocket);
    const overlay = listen(await openOverlay());
    await dashboard.next('state.snapshot');
    await overlay.next('state.snapshot');

    send(dashSocket, { type: 'game.start', from: 'new' });
    const started = await overlay.next('round.started');
    expect(started).toMatchObject({ level: 1, goal: 9, region: 'general' });
    expect(started.slots).toHaveLength(CAMINO.answers.length);
    // After a start, a fresh snapshot follows with the new game.
    expect((await overlay.next('state.snapshot', 2)).phase).toBe('playing');

    expect((await say('ana', 'CAMIÓN!! jaja')).statusCode).toBe(202);
    const found = await overlay.next('word.found');
    expect(found).toMatchObject({
      word: 'camión',
      player: { username: 'ana' },
      points: 20,
      isFullWord: true,
    });
    await overlay.next('lock.added');

    // Locked: ana's next hit is ignored; beto's counts.
    await say('ana', 'mano');
    await say('beto', 'mano');
    const second = await dashboard.next('word.found', 2);
    expect(second.player.username).toBe('beto');
    expect(dashboard.types().filter((type) => type === 'word.found')).toHaveLength(2);
  });

  it('answers ping with the server clock and ignores invalid messages', async () => {
    const dashSocket = await openDashboard();
    const dashboard = listen(dashSocket);
    await dashboard.next('state.snapshot');
    send(dashSocket, { type: 'nonsense' });
    dashSocket.send('not json');
    send(dashSocket, { type: 'ping' });
    const pong = await dashboard.next('pong');
    expect(pong.serverNow).toBeGreaterThan(0);
    expect(dashboard.types()).toEqual(['state.snapshot', 'pong']);
  });

  it("ignores commands sent on the overlay: it's read-only", async () => {
    const overlaySocket = await openOverlay();
    const overlay = listen(overlaySocket);
    await overlay.next('state.snapshot');
    send(overlaySocket, { type: 'game.start', from: 'new' });
    send(overlaySocket, { type: 'ping' });
    await overlay.next('pong');
    expect(overlay.types()).toEqual(['state.snapshot', 'pong']);
  });

  it('tells the dashboard when a command is rejected', async () => {
    const dashSocket = await openDashboard();
    const dashboard = listen(dashSocket);
    await dashboard.next('state.snapshot');
    send(dashSocket, { type: 'game.start', from: 'saved' });
    expect(await dashboard.next('command.rejected')).toMatchObject({
      command: 'game.start',
      reason: 'noSavedGame',
    });
  });

  it('pauses, resumes and stops the game for every client', async () => {
    const dashSocket = await openDashboard();
    const dashboard = listen(dashSocket);
    const overlay = listen(await openOverlay());
    await overlay.next('state.snapshot');
    send(dashSocket, { type: 'game.start', from: 'new' });
    await overlay.next('round.started');

    send(dashSocket, { type: 'game.pause' });
    expect((await overlay.next('game.paused')).remainingMs).toBeGreaterThan(0);
    send(dashSocket, { type: 'game.resume' });
    await overlay.next('game.resumed');
    send(dashSocket, { type: 'game.stop' });
    expect((await overlay.next('state.snapshot', 3)).phase).toBe('idle');
    expect((await dashboard.next('state.snapshot', 3)).round).toBeNull();
  });

  it('closes a socket that sends a frame over the size limit', async () => {
    const overlaySocket = await openOverlay();
    await listen(overlaySocket).next('state.snapshot');
    const closed = new Promise<number>((resolve) =>
      overlaySocket.on('close', (code) => resolve(code)),
    );
    overlaySocket.send('x'.repeat(5000));
    expect(await closed).toBe(1009);
  });

  it('caps the overlays of a channel', async () => {
    const sockets = await Promise.all(Array.from({ length: 10 }, () => openOverlay()));
    await Promise.all(sockets.map((socket) => listen(socket).next('state.snapshot')));
    const extra = await openOverlay();
    const closed = new Promise<number>((resolve) => extra.on('close', (code) => resolve(code)));
    expect(await closed).toBe(1013);
  });

  it('rate limits WebSocket upgrades by IP, across both endpoints', async () => {
    // Malformed tokens: refused without a database query, so this is only the limit at work.
    for (let i = 0; i < 60; i++) expect(await closeCodeOf(app, '/ws/overlay?token=bad')).toBe(4004);
    await expect(
      app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } }),
    ).rejects.toThrow(/429/);
  });
});
