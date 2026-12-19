// A room player's identity (§13.4): one cookie per room, encrypted and authenticated with
// AES-256-GCM. It carries everything needed to know who the player is, so it works without a
// players table and survives a server restart.
//
// The key is derived from SESSION_SECRET with HKDF under its own label, so a room cookie can
// never be read as the streamer's session cookie, or the other way around. The cookie's name
// (which holds the room code) is the GCM associated data: a cookie renamed to another room's
// name fails to decrypt, and its payload's room id is checked as well.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { ROOM_TTL_MS } from '@palabreo/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = 'v1';

/** Who a browser is in a room. */
export type RoomIdentity = {
  /** The room's streamer row id: its channel id. */
  roomId: string;
  playerId: string;
  name: string;
  isHost: boolean;
};

const payloadSchema = z.strictObject({
  roomId: z.uuid(),
  playerId: z.uuid(),
  name: z.string().min(1),
  isHost: z.boolean(),
  /** Epoch ms after which the cookie is no longer accepted, even if the browser still sends it. */
  expiresAt: z.number().int(),
});

export type RoomCookies = {
  /** Sets (or renews) the player's cookie for the room, valid for 24 h from `now`. */
  set(reply: FastifyReply, code: string, identity: RoomIdentity, now?: number): void;
  /** The identity in the request's cookie for the room, if it's valid and for that room. */
  read(request: FastifyRequest, code: string, roomId: string, now?: number): RoomIdentity | null;
  clear(reply: FastifyReply, code: string): void;
};

export function roomCookieName(code: string): string {
  return `palabreo_room_${code}`;
}

export function createRoomCookies({
  secret,
  secure,
}: {
  secret: string;
  secure: boolean;
}): RoomCookies {
  const key = Buffer.from(hkdfSync('sha256', secret, 'palabreo-room-cookie', 'room identity', 32));
  const cookieOptions = { path: '/', httpOnly: true, secure, sameSite: 'lax' } as const;

  function encode(name: string, payload: z.infer<typeof payloadSchema>): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    cipher.setAAD(Buffer.from(name));
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()]);
    const parts = [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url'));
    return [VERSION, ...parts].join('.');
  }

  function decode(name: string, value: string): unknown {
    const [version, iv, tag, ciphertext, ...rest] = value.split('.');
    if (version !== VERSION || !iv || !tag || !ciphertext || rest.length > 0) return null;
    const ivBytes = Buffer.from(iv, 'base64url');
    const tagBytes = Buffer.from(tag, 'base64url');
    if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES) return null;
    try {
      const decipher = createDecipheriv(ALGORITHM, key, ivBytes, { authTagLength: TAG_BYTES });
      decipher.setAAD(Buffer.from(name));
      decipher.setAuthTag(tagBytes);
      const json = Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
      return JSON.parse(json) as unknown;
    } catch {
      // Tampered, another key or another room's cookie.
      return null;
    }
  }

  return {
    set(reply, code, identity, now = Date.now()) {
      const name = roomCookieName(code);
      const value = encode(name, { ...identity, expiresAt: now + ROOM_TTL_MS });
      void reply.setCookie(name, value, { ...cookieOptions, maxAge: ROOM_TTL_MS / 1000 });
    },

    read(request, code, roomId, now = Date.now()) {
      const name = roomCookieName(code);
      const value = request.cookies[name];
      if (!value) return null;
      const parsed = payloadSchema.safeParse(decode(name, value));
      if (!parsed.success) return null;
      const { expiresAt, ...identity } = parsed.data;
      if (expiresAt <= now || identity.roomId !== roomId) return null;
      return identity;
    },

    clear(reply, code) {
      void reply.clearCookie(roomCookieName(code), cookieOptions);
    },
  };
}
