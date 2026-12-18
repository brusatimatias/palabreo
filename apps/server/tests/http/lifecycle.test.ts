// Restarts end to end (§12): the graceful shutdown tells the game page and keeps what is saved,
// and a new server offers to continue the game from its last saved level.
import type { FastifyInstance } from 'fastify';
import { isNull } from 'drizzle-orm';
import { afterEach, expect, it } from 'vitest';
import { gameSessions } from '../../src/db/schema';
import { describeWithDb } from '../helpers/db';
import { ORIGIN, buildTestApp, devLogin, insertPlayableBoards, listen, send } from '../helpers/app';

describeWithDb('lifecycle', (db) => {
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  async function boot() {
    const app = await buildTestApp(db());
    apps.push(app);
    const cookie = await devLogin(app);
    const say = (text: string) =>
      app.inject({
        method: 'POST',
        url: '/api/dev/chat',
        headers: { cookie, origin: ORIGIN },
        payload: { username: 'juli', text },
      });
    const openPage = async () => {
      const socket = await app.injectWS('/ws/dashboard', { headers: { cookie, origin: ORIGIN } });
      const page = listen(socket);
      await page.next('state.snapshot');
      return { socket, page };
    };
    return { app, say, openPage };
  }

  it('shuts down gracefully: restarting, sockets closed, the open game kept', async () => {
    await insertPlayableBoards(db());
    const { app, openPage } = await boot();
    const { socket, page } = await openPage();
    send(socket, { type: 'game.start', from: 'new' });
    await page.next('round.started');

    const closed = new Promise<number>((resolve) => socket.on('close', resolve));
    await app.close();
    expect(await closed).toBe(1001);
    expect(page.messages.at(-1)).toEqual({ type: 'connection.status', status: 'restarting' });
    // The session stays open, so a later server can offer its saved level.
    const open = await db().select().from(gameSessions).where(isNull(gameSessions.endedAt));
    expect(open).toHaveLength(1);
  });

  it('offers to continue after a restart, from the saved level with its ranking', async () => {
    await insertPlayableBoards(db());
    const first = await boot();
    const before = await first.openPage();
    send(before.socket, { type: 'game.start', from: 'new' });
    await before.page.next('round.started');
    await first.say('camino');
    await before.page.next('word.found');
    send(before.socket, { type: 'game.skipLevel' });
    await before.page.next('round.started', 2);
    await first.app.close();

    const second = await boot();
    const after = await second.openPage();
    const [snapshot] = after.page.messages;
    expect(snapshot).toMatchObject({
      type: 'state.snapshot',
      phase: 'idle',
      resumable: { level: 2 },
    });

    send(after.socket, { type: 'game.start', from: 'saved' });
    const resumed = await after.page.next('state.snapshot', 2);
    expect(resumed).toMatchObject({ phase: 'playing', resumable: null, round: { level: 2 } });
    expect(resumed.ranking).toHaveLength(1);
    expect(resumed.ranking[0]).toMatchObject({ player: { username: 'juli' }, words: 1 });
  });
});
