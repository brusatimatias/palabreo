// REST API against the test database (§5.6, §8): session, CSRF by Origin, settings, regions
// and the dev chat simulator.
import { meResponseSchema, regionsResponseSchema, SETTINGS_LOCKED_ERROR } from '@palabreo/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { describeWithDb } from '../helpers/db';
import { ORIGIN, buildTestApp, devLogin, insertPlayableBoards, listen, send } from '../helpers/app';

describeWithDb('REST API', (db) => {
  let app: FastifyInstance;
  beforeEach(async () => {
    app = await buildTestApp(db());
  });
  afterEach(async () => {
    await app.close();
  });

  const patchSettings = (cookie: string, payload: unknown) =>
    app.inject({
      method: 'PATCH',
      url: '/api/settings',
      headers: { cookie, origin: ORIGIN },
      payload: payload as object,
    });

  it('refuses state-changing requests from another origin or without one', async () => {
    for (const headers of [{}, { origin: 'https://evil.example' }]) {
      const response = await app.inject({ method: 'POST', url: '/auth/dev/login', headers });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toEqual({ error: 'FORBIDDEN_ORIGIN' });
    }
  });

  it('logs in the dev streamer with an httpOnly, lax session cookie', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/dev/login',
      headers: { origin: ORIGIN },
    });
    expect(response.statusCode).toBe(200);
    expect(response.cookies[0]).toMatchObject({
      name: 'palabreo_session',
      httpOnly: true,
      sameSite: 'Lax',
    });
  });

  it('answers /api/me only with a session, and logout ends it', async () => {
    expect((await app.inject({ url: '/api/me' })).statusCode).toBe(401);

    const cookie = await devLogin(app);
    const me = meResponseSchema.parse(
      (await app.inject({ url: '/api/me', headers: { cookie } })).json(),
    );
    expect(me).toMatchObject({ platform: 'dev', login: 'dev', avatarUrl: null });
    // The same dev streamer on every login.
    const again = await devLogin(app);
    expect((await app.inject({ url: '/api/me', headers: { cookie: again } })).json()).toEqual(me);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie, origin: ORIGIN },
    });
    expect(logout.statusCode).toBe(204);
    const cleared = logout.cookies[0];
    expect(cleared?.name).toBe('palabreo_session');
    expect(cleared?.value).toBe('');
  });

  it('renews the session on every /api/me, so it lasts 30 days from the last visit (§8)', async () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) });
    try {
      const login = await devLogin(app);

      vi.advanceTimersByTime(20 * DAY_MS);
      const visit = await app.inject({ url: '/api/me', headers: { cookie: login } });
      expect(visit.statusCode).toBe(200);
      const renewed = visit.cookies.find((cookie) => cookie.name === 'palabreo_session');
      if (!renewed) throw new Error('/api/me did not renew the session cookie');
      expect(renewed.maxAge).toBe(30 * 24 * 60 * 60);
      const cookie = `${renewed.name}=${encodeURIComponent(renewed.value)}`;

      // 40 days after the login: the login's cookie expired, the renewed one is still good.
      vi.advanceTimersByTime(20 * DAY_MS);
      expect((await app.inject({ url: '/api/me', headers: { cookie: login } })).statusCode).toBe(
        401,
      );
      expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(200);

      // And it expires 30 days after the last visit.
      vi.advanceTimersByTime(31 * DAY_MS);
      expect((await app.inject({ url: '/api/me', headers: { cookie } })).statusCode).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a tampered session cookie', async () => {
    const cookie = await devLogin(app);
    const tampered = cookie.slice(0, -4) + 'AAAA';
    expect((await app.inject({ url: '/api/me', headers: { cookie: tampered } })).statusCode).toBe(
      401,
    );
  });

  it('lists the region selector options', async () => {
    const regions = regionsResponseSchema.parse((await app.inject({ url: '/api/regions' })).json());
    expect(regions.slice(0, 5).map((r) => r.id)).toEqual([
      'general',
      'todo',
      'rioplatense',
      'espana',
      'mexico',
    ]);
    expect(regions.map((r) => r.id)).not.toContain('es_ES');
  });

  it('reads and updates the settings, validating the body', async () => {
    const cookie = await devLogin(app);
    expect((await app.inject({ url: '/api/settings', headers: { cookie } })).json()).toMatchObject({
      goalPercent: 60,
    });

    const updated = await patchSettings(cookie, {
      goalPercent: 70,
      dictionaryRegion: 'rioplatense',
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toMatchObject({ goalPercent: 70, dictionaryRegion: 'rioplatense' });

    for (const payload of [
      { goalPercent: 10 },
      { lockSeconds: 61 },
      { unknown: true },
      { dictionaryRegion: 'mars' },
    ]) {
      const response = await patchSettings(cookie, payload);
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: 'INVALID_SETTINGS' });
    }
    expect((await patchSettings('', { goalPercent: 70 })).statusCode).toBe(401);
  });

  it('locks region and round length while a game runs, but not the rest', async () => {
    await insertPlayableBoards(db());
    const cookie = await devLogin(app);
    const dashboard = await app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } });
    const socket = listen(dashboard);
    send(dashboard, { type: 'game.start', from: 'new' });
    await socket.next('round.started');

    const locked = await patchSettings(cookie, { roundSeconds: 90 });
    expect(locked.statusCode).toBe(409);
    expect(locked.json()).toMatchObject({ error: SETTINGS_LOCKED_ERROR });
    expect((await patchSettings(cookie, { dictionaryRegion: 'espana' })).statusCode).toBe(409);
    expect((await patchSettings(cookie, { lockSeconds: 20 })).statusCode).toBe(200);

    // Sound reaches every open tab at once, as a fresh snapshot.
    const snapshots = socket.messages.filter((m) => m.type === 'state.snapshot').length;
    expect((await patchSettings(cookie, { soundEnabled: false })).statusCode).toBe(200);
    const snapshot = await socket.next('state.snapshot', snapshots + 1);
    expect(snapshot.soundEnabled).toBe(false);

    send(dashboard, { type: 'game.stop' });
    await socket.next('state.snapshot', snapshots + 2);
    expect((await patchSettings(cookie, { roundSeconds: 90 })).statusCode).toBe(200);
    dashboard.terminate();
  });

  it('has no overlay token route anymore (§7.13)', async () => {
    const cookie = await devLogin(app);
    const response = await app.inject({
      method: 'POST',
      url: '/api/overlay-token/rotate',
      headers: { cookie, origin: ORIGIN },
    });
    expect(response.statusCode).toBe(404);
  });

  it('accepts simulated chat only for a connected dev channel, with a valid body', async () => {
    const cookie = await devLogin(app);
    const say = (payload: object) =>
      app.inject({
        method: 'POST',
        url: '/api/dev/chat',
        headers: { cookie, origin: ORIGIN },
        payload,
      });

    expect((await say({ username: 'ana', text: 'casa' })).statusCode).toBe(409);
    const dashboard = await app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } });
    await listen(dashboard).next('state.snapshot');

    expect((await say({ username: 'ana', text: 'casa' })).statusCode).toBe(202);
    expect((await say({ username: '', text: 'casa' })).statusCode).toBe(400);
    expect((await say({ username: 'ana', text: 'x'.repeat(501) })).statusCode).toBe(400);
    dashboard.terminate();
  });
});
