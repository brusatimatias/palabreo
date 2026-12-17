import { describe, expect, it } from 'vitest';
import {
  KEY_REFETCH_INTERVAL_MS,
  KEY_RETRY_INTERVAL_MS,
  KickKeyUnavailableError,
  RecentIds,
  createKickSignatureVerifier,
  isValidSignature,
  parseKickChatMessage,
  toChatMessage,
} from '../../../src/adapters/kick/webhook';
import { KICK_PUBLIC_KEY_URL, fakeFetch, json } from '../../helpers/fake-fetch';
import {
  chatPayload,
  publicKeyBody,
  rsaKeyPair,
  signature,
  type KeyPair,
} from '../../helpers/kick-webhook';

const kick = rsaKeyPair();
const attacker = rsaKeyPair();
const TS = '2026-12-17T12:00:00Z';
const BODY = JSON.stringify(chatPayload());

function signed(pair: KeyPair, { messageId = 'msg-1', timestamp = TS, body = BODY } = {}) {
  return {
    messageId,
    timestamp,
    rawBody: Buffer.from(body),
    signature: signature(pair, messageId, timestamp, body),
  };
}

describe('isValidSignature', () => {
  it("accepts Kick's signature over id.timestamp.body", () => {
    expect(isValidSignature(kick.publicKey, signed(kick))).toBe(true);
  });

  it('rejects a tampered body, id or timestamp, another key, and garbage', () => {
    const good = signed(kick);
    expect(isValidSignature(kick.publicKey, { ...good, rawBody: Buffer.from(`${BODY} `) })).toBe(
      false,
    );
    expect(isValidSignature(kick.publicKey, { ...good, messageId: 'msg-2' })).toBe(false);
    expect(isValidSignature(kick.publicKey, { ...good, timestamp: '2026-12-17T12:00:01Z' })).toBe(
      false,
    );
    expect(isValidSignature(kick.publicKey, signed(attacker))).toBe(false);
    expect(isValidSignature(kick.publicKey, { ...good, signature: 'not base64 !!' })).toBe(false);
    expect(isValidSignature(kick.publicKey, { ...good, signature: '' })).toBe(false);
  });
});

describe('createKickSignatureVerifier', () => {
  function setup(armored = true) {
    let now = Date.UTC(2026, 11, 17, 12);
    const api = fakeFetch({ [KICK_PUBLIC_KEY_URL]: json(publicKeyBody(kick, armored)) });
    const verifier = createKickSignatureVerifier({ fetch: api.fetch, now: () => now });
    return {
      api,
      verifier,
      advance: (ms: number) => (now += ms),
      keyFetches: () => api.to(KICK_PUBLIC_KEY_URL).length,
    };
  }

  it.each([true, false])('fetches the key once and verifies (PEM armor: %s)', async (armored) => {
    const { verifier, keyFetches } = setup(armored);
    expect(await verifier.verify(signed(kick))).toBe(true);
    expect(await verifier.verify(signed(kick, { messageId: 'msg-2' }))).toBe(true);
    expect(keyFetches()).toBe(1);
  });

  it('shares one fetch between concurrent first requests', async () => {
    const { verifier, keyFetches } = setup();
    await Promise.all([verifier.verify(signed(kick)), verifier.verify(signed(kick))]);
    expect(keyFetches()).toBe(1);
  });

  it('refetches a rotated key, at most once a minute however many forgeries arrive', async () => {
    const { verifier, api, advance, keyFetches } = setup();
    expect(await verifier.verify(signed(kick))).toBe(true);

    // Forgeries right after the first fetch don't reach Kick.
    for (let i = 0; i < 5; i++) expect(await verifier.verify(signed(attacker))).toBe(false);
    expect(keyFetches()).toBe(1);

    // Kick rotates its key: after the interval, the first failure refetches and accepts.
    const rotated = rsaKeyPair();
    api.on(KICK_PUBLIC_KEY_URL, json(publicKeyBody(rotated)));
    advance(KEY_REFETCH_INTERVAL_MS);
    expect(await verifier.verify(signed(rotated))).toBe(true);
    expect(keyFetches()).toBe(2);
    expect(await verifier.verify(signed(rotated))).toBe(true);
    expect(keyFetches()).toBe(2);
  });

  it('keeps the cached key when a refetch fails', async () => {
    const { verifier, api, advance } = setup();
    expect(await verifier.verify(signed(kick))).toBe(true);
    api.on(KICK_PUBLIC_KEY_URL, json({}, 500));
    advance(KEY_REFETCH_INTERVAL_MS);
    expect(await verifier.verify(signed(attacker))).toBe(false);
    expect(await verifier.verify(signed(kick))).toBe(true);
  });

  it('throws KickKeyUnavailableError with no key, retrying the fetch only after a pause', async () => {
    const { verifier, api, advance, keyFetches } = setup();
    api.on(KICK_PUBLIC_KEY_URL, json({}, 503));
    await expect(verifier.verify(signed(kick))).rejects.toBeInstanceOf(KickKeyUnavailableError);
    await expect(verifier.verify(signed(kick))).rejects.toBeInstanceOf(KickKeyUnavailableError);
    expect(keyFetches()).toBe(1);

    api.on(KICK_PUBLIC_KEY_URL, json(publicKeyBody(kick)));
    advance(KEY_RETRY_INTERVAL_MS);
    expect(await verifier.verify(signed(kick))).toBe(true);
    expect(keyFetches()).toBe(2);
  });

  it('treats a malformed key response as unavailable', async () => {
    const { verifier, api } = setup();
    api.on(KICK_PUBLIC_KEY_URL, json({ data: { public_key: 'not a key' } }));
    await expect(verifier.verify(signed(kick))).rejects.toBeInstanceOf(KickKeyUnavailableError);
  });
});

describe('RecentIds', () => {
  it('reports the first sighting only, until the id expires', () => {
    let now = 0;
    const ids = new RecentIds(1000, 100, () => now);
    expect(ids.add('a')).toBe(true);
    expect(ids.add('a')).toBe(false);
    now = 999;
    expect(ids.add('a')).toBe(false);
    now = 1000;
    expect(ids.add('a')).toBe(true);
  });

  it('forgets the oldest ids beyond its size', () => {
    const ids = new RecentIds(60_000, 2, () => 0);
    ids.add('a');
    ids.add('b');
    ids.add('c');
    expect(ids.add('a')).toBe(true);
    expect(ids.add('c')).toBe(false);
  });
});

describe('Kick chat payload', () => {
  it('parses the documented payload into a game chat message', () => {
    const event = parseKickChatMessage(chatPayload({ content: 'camino' }));
    expect(event).not.toBeNull();
    expect(toChatMessage(event!, 'channel-1', 42)).toEqual({
      platform: 'kick',
      channelId: 'channel-1',
      userId: '987654321',
      username: 'sender_name',
      text: 'camino',
      receivedAt: 42,
    });
  });

  it('turns emote tags into their names, like Twitch sends them', () => {
    const content = 'Hello [emote:4148074:HYPERCLAP] [emote:4148074:HYPERCLAP] [emote:37226:KEKW]';
    const event = parseKickChatMessage(chatPayload({ content }))!;
    expect(toChatMessage(event, 'c', 0)?.text).toBe('Hello HYPERCLAP HYPERCLAP KEKW');
    const leading = parseKickChatMessage(chatPayload({ content: '[emote:1:KEKW] camino' }))!;
    expect(toChatMessage(leading, 'c', 0)?.text).toBe('KEKW camino');
  });

  it('drops anonymous senders and payloads that are not chat messages', () => {
    const anonymous = chatPayload();
    anonymous.sender.is_anonymous = true;
    expect(toChatMessage(parseKickChatMessage(anonymous)!, 'c', 0)).toBeNull();
    expect(parseKickChatMessage({ message_id: 'x' })).toBeNull();
    expect(parseKickChatMessage(null)).toBeNull();
    expect(parseKickChatMessage({ ...chatPayload(), sender: { user_id: '1' } })).toBeNull();
  });
});
