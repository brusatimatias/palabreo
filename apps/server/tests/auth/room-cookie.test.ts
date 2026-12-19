// Room player cookie (§13.4): encrypted and bound to its room, with its own expiry.
import { ROOM_TTL_MS } from '@palabreo/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';
import { type RoomIdentity, createRoomCookies, roomCookieName } from '../../src/auth/room-cookie';

const SECRET = 's'.repeat(40);
const NOW = Date.parse('2026-12-19T12:00:00Z');
const identity: RoomIdentity = {
  roomId: '3f0c2a9e-8d1b-4c6f-9a2e-1b7d5c4e3a21',
  playerId: '8a1d4e7c-2b9f-4c3a-8e6d-5f1a2b3c4d5e',
  name: 'Juli',
  isHost: true,
};

type SetCookieCall = { name: string; value: string; options: Record<string, unknown> };

/** A reply that records the cookies set and cleared. */
function fakeReply() {
  const set: SetCookieCall[] = [];
  const cleared: string[] = [];
  const reply = {
    setCookie: (name: string, value: string, options: Record<string, unknown>) => {
      set.push({ name, value, options });
      return reply;
    },
    clearCookie: (name: string) => {
      cleared.push(name);
      return reply;
    },
  };
  return { reply: reply as unknown as FastifyReply, set, cleared };
}

const requestWith = (cookies: Record<string, string>) => ({ cookies }) as unknown as FastifyRequest;

/** The value a cookie set for `code` gets, as the browser would send it back. */
function issue(code: string, who: RoomIdentity = identity, secret = SECRET, secure = true) {
  const { reply, set } = fakeReply();
  createRoomCookies({ secret, secure }).set(reply, code, who, NOW);
  return set[0]!;
}

describe('room cookies', () => {
  const cookies = createRoomCookies({ secret: SECRET, secure: true });

  it('reads back the identity it set, under a name per room', () => {
    const cookie = issue('K7Q2M9XD');
    expect(cookie.name).toBe(roomCookieName('K7Q2M9XD'));
    expect(cookie.name).toBe('palabreo_room_K7Q2M9XD');
    const request = requestWith({ [cookie.name]: cookie.value });
    expect(cookies.read(request, 'K7Q2M9XD', identity.roomId, NOW)).toEqual(identity);
  });

  it('is httpOnly, lax, secure as asked, for the whole site, for 24 h', () => {
    expect(issue('K7Q2M9XD').options).toEqual({
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: ROOM_TTL_MS / 1000,
    });
    expect(issue('K7Q2M9XD', identity, SECRET, false).options.secure).toBe(false);
  });

  it('encrypts the identity: the name is not readable in the value', () => {
    expect(issue('K7Q2M9XD').value).not.toContain('Juli');
  });

  it('stops being accepted after 24 h, even if the browser still sends it', () => {
    const cookie = issue('K7Q2M9XD');
    const request = requestWith({ [cookie.name]: cookie.value });
    expect(cookies.read(request, 'K7Q2M9XD', identity.roomId, NOW + ROOM_TTL_MS - 1)).toEqual(
      identity,
    );
    expect(cookies.read(request, 'K7Q2M9XD', identity.roomId, NOW + ROOM_TTL_MS)).toBeNull();
  });

  it('can not be moved to another room, by its name or its room id', () => {
    const cookie = issue('K7Q2M9XD');
    const renamed = requestWith({ [roomCookieName('AAAA1111')]: cookie.value });
    expect(cookies.read(renamed, 'AAAA1111', identity.roomId, NOW)).toBeNull();
    const request = requestWith({ [cookie.name]: cookie.value });
    expect(
      cookies.read(request, 'K7Q2M9XD', '0e0e0e0e-1111-4222-8333-444444444444', NOW),
    ).toBeNull();
  });

  it('refuses a tampered value, garbage or another secret', () => {
    const cookie = issue('K7Q2M9XD');
    const last = cookie.value.at(-1) === 'A' ? 'B' : 'A';
    for (const value of [
      cookie.value.slice(0, -1) + last,
      'v1.x.y.z',
      'v2' + cookie.value.slice(2),
      'not-a-cookie',
      issue('K7Q2M9XD', identity, 'o'.repeat(40)).value,
    ]) {
      expect(
        cookies.read(requestWith({ [cookie.name]: value }), 'K7Q2M9XD', identity.roomId, NOW),
      ).toBeNull();
    }
  });

  it('reads nothing without its cookie', () => {
    expect(cookies.read(requestWith({}), 'K7Q2M9XD', identity.roomId, NOW)).toBeNull();
  });

  it('clears the room cookie by name', () => {
    const { reply, cleared } = fakeReply();
    cookies.clear(reply, 'K7Q2M9XD');
    expect(cleared).toEqual(['palabreo_room_K7Q2M9XD']);
  });
});
