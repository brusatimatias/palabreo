// End to end (§10 "Integración"): dev adapter → engine → hub → WebSocket clients, with the
// dashboard's commands and their authorization.
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { describeWithDb } from '../helpers/db';
import { CAMINO } from '../engine/fixtures';
import { ORIGIN, buildTestApp, devLogin, insertPlayableBoards, listen, send } from '../helpers/app';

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
  const say = (username: string, text: string) =>
    app.inject({
      method: 'POST',
      url: '/api/dev/chat',
      headers: { cookie, origin: ORIGIN },
      payload: { username, text },
    });

  it('authorizes the dashboard by origin and session', async () => {
    await expect(app.injectWS('/ws/dashboard', { headers: { cookie } })).rejects.toThrow(/403/);
    await expect(
      app.injectWS('/ws/dashboard', { headers: { cookie, origin: 'https://evil.example' } }),
    ).rejects.toThrow(/403/);
    await expect(app.injectWS('/ws/dashboard', { headers: { origin: ORIGIN } })).rejects.toThrow(
      /401/,
    );
  });

  it('has no overlay socket anymore (§7.13)', async () => {
    await expect(app.injectWS('/ws/overlay?token=x')).rejects.toThrow(/404/);
  });

  it('greets the dashboard with a snapshot and connects the chat', async () => {
    const dashboard = listen(await openDashboard());
    expect(await dashboard.next('state.snapshot')).toMatchObject({
      phase: 'idle',
      connection: 'connected',
      soundEnabled: true,
      round: null,
      resumable: null,
    });
  });

  it('plays a round: start, chat hits and locks reach every open tab', async () => {
    const dashSocket = await openDashboard();
    const dashboard = listen(dashSocket);
    const other = listen(await openDashboard());
    await dashboard.next('state.snapshot');
    await other.next('state.snapshot');

    send(dashSocket, { type: 'game.start', from: 'new' });
    const started = await other.next('round.started');
    expect(started).toMatchObject({ level: 1, goal: 9, region: 'general' });
    expect(started.slots).toHaveLength(CAMINO.answers.length);
    // After a start, a fresh snapshot follows with the new game.
    expect((await other.next('state.snapshot', 2)).phase).toBe('playing');

    expect((await say('ana', 'CAMIÓN!! jaja')).statusCode).toBe(202);
    const found = await other.next('word.found');
    expect(found).toMatchObject({
      word: 'camión',
      player: { username: 'ana' },
      points: 20,
      isFullWord: true,
    });
    await other.next('lock.added');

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
    const other = listen(await openDashboard());
    await other.next('state.snapshot');
    send(dashSocket, { type: 'game.start', from: 'new' });
    await other.next('round.started');

    send(dashSocket, { type: 'game.pause' });
    expect((await other.next('game.paused')).remainingMs).toBeGreaterThan(0);
    send(dashSocket, { type: 'game.resume' });
    await other.next('game.resumed');
    send(dashSocket, { type: 'game.stop' });
    expect((await other.next('state.snapshot', 3)).phase).toBe('idle');
    expect((await dashboard.next('state.snapshot', 3)).round).toBeNull();
  });

  it('closes a socket that sends a frame over the size limit', async () => {
    const dashSocket = await openDashboard();
    await listen(dashSocket).next('state.snapshot');
    const closed = new Promise<number>((resolve) =>
      dashSocket.on('close', (code) => resolve(code)),
    );
    dashSocket.send('x'.repeat(5000));
    expect(await closed).toBe(1009);
  });

  it('caps the tabs of a channel', async () => {
    const sockets = await Promise.all(Array.from({ length: 5 }, () => openDashboard()));
    await Promise.all(sockets.map((socket) => listen(socket).next('state.snapshot')));
    const extra = await openDashboard();
    const closed = new Promise<number>((resolve) => extra.on('close', (code) => resolve(code)));
    expect(await closed).toBe(1013);
  });

  it('rate limits WebSocket upgrades by IP, refused ones included', async () => {
    // No Origin: refused before any database query, so this is only the limit at work.
    for (let i = 0; i < 60; i++) {
      await expect(app.injectWS('/ws/dashboard', { headers: { cookie } })).rejects.toThrow(/403/);
    }
    await expect(
      app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } }),
    ).rejects.toThrow(/429/);
  });
});
