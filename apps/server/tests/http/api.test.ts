// REST API against the test database (§5.6, §8): session, CSRF by Origin, settings, regions,
// overlay token rotation and the dev chat simulator.
import {
  meResponseSchema,
  OVERLAY_CLOSE_CODES,
  regionsResponseSchema,
  SETTINGS_LOCKED_ERROR,
} from '@palabreo/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { describeWithDb } from '../helpers/db';
import {
  ORIGIN,
  buildTestApp,
  closeCodeOf,
  devLogin,
  insertPlayableBoards,
  listen,
  send,
} from '../helpers/app';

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
    expect(me.overlayUrl).toMatch(new RegExp(`^${ORIGIN}/overlay/[\\w-]{43}$`));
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

    // Layout and sound reach the overlay at once, as a fresh snapshot.
    const snapshots = socket.messages.filter((m) => m.type === 'state.snapshot').length;
    expect((await patchSettings(cookie, { overlayLayout: 'compact' })).statusCode).toBe(200);
    const snapshot = await socket.next('state.snapshot', snapshots + 1);
    expect(snapshot.overlay.layout).toBe('compact');

    send(dashboard, { type: 'game.stop' });
    await socket.next('state.snapshot', snapshots + 2);
    expect((await patchSettings(cookie, { roundSeconds: 90 })).statusCode).toBe(200);
    dashboard.terminate();
  });

  it('rotates the overlay token: new URL, old overlays closed, old token refused', async () => {
    const cookie = await devLogin(app);
    const before = meResponseSchema.parse(
      (await app.inject({ url: '/api/me', headers: { cookie } })).json(),
    );
    const oldToken = before.overlayUrl.split('/').pop() ?? '';
    const overlay = await app.injectWS(`/ws/overlay?token=${oldToken}`);
    await listen(overlay).next('state.snapshot');
    const closed = new Promise<number>((resolve) => overlay.on('close', (code) => resolve(code)));

    const response = await app.inject({
      method: 'POST',
      url: '/api/overlay-token/rotate',
      headers: { cookie, origin: ORIGIN },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ overlayUrl: string }>().overlayUrl).not.toBe(before.overlayUrl);
    expect(await closed).toBe(OVERLAY_CLOSE_CODES.tokenRotated);
    expect(await closeCodeOf(app, `/ws/overlay?token=${oldToken}`)).toBe(
      OVERLAY_CLOSE_CODES.invalidToken,
    );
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
