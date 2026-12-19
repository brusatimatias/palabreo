// Helpers for HTTP and WebSocket integration tests: the real app on the test database.
import type { ServerMessage } from '@palabreo/shared';
import type { FastifyInstance } from 'fastify';
import type { WebSocket } from 'ws';
import { vi } from 'vitest';
import { buildApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import type { Database } from '../../src/db/client';
import { boards } from '../../src/db/schema';
import { CAMINO } from '../engine/fixtures';

export const ORIGIN = 'http://localhost:5173';

/** The Cookie header that carries a response's session cookie. */
export function cookieOf(response: { cookies: { name: string; value: string }[] }): string {
  const cookie = response.cookies[0];
  if (!cookie) throw new Error('No cookie set');
  return `${cookie.name}=${encodeURIComponent(cookie.value)}`;
}

/** A fixed, valid TOKEN_ENCRYPTION_KEY for tests (32 bytes in base64). */
export const TEST_TOKEN_KEY = Buffer.alloc(32, 7).toString('base64');

export async function buildTestApp(db: Database): Promise<FastifyInstance> {
  const env = loadEnv({
    NODE_ENV: 'test',
    SESSION_SECRET: 's'.repeat(40),
    PUBLIC_BASE_URL: ORIGIN,
  });
  const app = await buildApp(env, { db });
  await app.ready();
  return app;
}

/** Logs in as the dev streamer and returns the Cookie header for later requests. */
export async function devLogin(app: FastifyInstance): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/auth/dev/login',
    headers: { origin: ORIGIN },
  });
  const cookie = response.cookies[0];
  if (response.statusCode !== 200 || !cookie) throw new Error(`Dev login failed: ${response.body}`);
  return `${cookie.name}=${encodeURIComponent(cookie.value)}`;
}

/** Playable 6-letter boards (CAMINO's 15 answers), so a game can start at level 1. */
export async function insertPlayableBoards(db: Database): Promise<void> {
  await db.insert(boards).values(
    ['camino', 'camion'].map((seed) => ({
      seed,
      displayLetters: [...seed].sort().join(''),
      length: 6,
      answers: [...CAMINO.answers],
    })),
  );
}

/**
 * Every message a socket receives, parsed, with a way to wait for one. `M` is what the socket
 * carries: the game page's messages by default, `RoomServerMessage` on a room socket.
 */
export function listen<M extends { type: string } = ServerMessage>(socket: WebSocket) {
  const messages: M[] = [];
  socket.on('message', (data: Buffer) => messages.push(JSON.parse(data.toString()) as M));
  return {
    messages,
    types: () => messages.map((message) => message.type),
    async next<T extends M['type']>(type: T, count = 1) {
      await vi.waitFor(() => {
        if (messages.filter((m) => m.type === type).length < count)
          throw new Error(`waiting for ${type}`);
      });
      return messages.filter((m): m is Extract<M, { type: T }> => m.type === type)[count - 1]!;
    },
  };
}

/** Resolves with the code a socket gets closed with. */
export function closeCode(socket: WebSocket): Promise<number> {
  return new Promise((resolve) => socket.on('close', (code: number) => resolve(code)));
}

export const send = (socket: WebSocket, message: unknown) => socket.send(JSON.stringify(message));

/** Opens a socket and resolves with the code the server closes it with. */
export function closeCodeOf(app: FastifyInstance, path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    app
      .injectWS(path, {}, { onInit: (ws) => ws.on('close', (code) => resolve(code)) })
      .catch(reject);
  });
}
