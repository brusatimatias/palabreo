// Kick's chat webhooks (§3, §5.1, §8): signature verification, deduplication and the
// `chat.message.sent` payload. As documented on docs.kick.com (checked 2026-12-17):
// - https://docs.kick.com/events/webhook-security
// - https://docs.kick.com/events/event-types
// - https://docs.kick.com/apis/public-key
// Every request is signed with Kick's private key: RSA PKCS#1 v1.5 over SHA-256 of
// `${Kick-Event-Message-Id}.${Kick-Event-Message-Timestamp}.${raw body}`, base64 in
// `Kick-Event-Signature`. The public key is fetched at runtime because Kick may rotate it.
import { createPublicKey, type KeyObject, verify } from 'node:crypto';
import type { ChatMessage } from '@palabreo/shared';
import { z } from 'zod';

export const KICK_PUBLIC_KEY_URL = 'https://api.kick.com/public/v1/public-key';

/** The headers Kick sends with every webhook (lowercase, as Node exposes them). */
export const KICK_HEADERS = {
  messageId: 'kick-event-message-id',
  subscriptionId: 'kick-event-subscription-id',
  signature: 'kick-event-signature',
  timestamp: 'kick-event-message-timestamp',
  type: 'kick-event-type',
  version: 'kick-event-version',
} as const;

export const CHAT_MESSAGE_EVENT = { type: 'chat.message.sent', version: '1' } as const;

const REQUEST_TIMEOUT_MS = 10_000;
/** A failed verification refetches the key (it may have rotated), but at most this often. */
export const KEY_REFETCH_INTERVAL_MS = 60_000;
/** With no key yet, a failed fetch is retried no sooner than this, whatever arrives meanwhile. */
export const KEY_RETRY_INTERVAL_MS = 5_000;

const publicKeyResponseSchema = z.object({ data: z.object({ public_key: z.string().min(1) }) });

/** Kick's key as PEM; the docs don't show whether it comes with its PEM armor, so add it if not. */
function toKeyObject(publicKey: string): KeyObject {
  const trimmed = publicKey.trim();
  const pem = trimmed.startsWith('-----BEGIN')
    ? trimmed
    : `-----BEGIN PUBLIC KEY-----\n${trimmed.replace(/\s+/g, '')}\n-----END PUBLIC KEY-----`;
  return createPublicKey(pem);
}

export type SignedRequest = {
  messageId: string;
  timestamp: string;
  signature: string;
  rawBody: Buffer;
};

/** Whether `signature` is Kick's over this request, with this key. Never throws. */
export function isValidSignature(key: KeyObject, request: SignedRequest): boolean {
  const signed = Buffer.concat([
    Buffer.from(`${request.messageId}.${request.timestamp}.`),
    request.rawBody,
  ]);
  try {
    return verify('sha256', signed, key, Buffer.from(request.signature, 'base64'));
  } catch {
    return false;
  }
}

/** Couldn't get Kick's public key: the request can't be checked yet, so Kick should retry. */
export class KickKeyUnavailableError extends Error {
  constructor(cause: unknown) {
    super('Kick public key unavailable', { cause });
    this.name = 'KickKeyUnavailableError';
  }
}

export type KickSignatureVerifier = ReturnType<typeof createKickSignatureVerifier>;

/**
 * Verifies webhook signatures with Kick's public key, fetched on first use and kept in memory.
 * A signature that fails refetches the key in case Kick rotated it, at most once a minute so a
 * flood of forged requests can't turn into a flood of requests to Kick. A refetch replaces the
 * cached key only when it succeeds, and requests arriving meanwhile wait for it.
 */
export function createKickSignatureVerifier({
  fetch: fetchImpl = fetch,
  now = Date.now,
}: { fetch?: typeof fetch; now?: () => number } = {}) {
  let current: KeyObject | null = null;
  let pending: Promise<KeyObject> | null = null;
  let fetchedAt = -Infinity;

  async function fetchKey(): Promise<KeyObject> {
    const response = await fetchImpl(KICK_PUBLIC_KEY_URL, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Kick public-key answered ${response.status}`);
    return toKeyObject(publicKeyResponseSchema.parse(await response.json()).data.public_key);
  }

  /** One fetch at a time; concurrent callers share it. */
  function refetch(): Promise<KeyObject> {
    if (pending) return pending;
    fetchedAt = now();
    pending = fetchKey()
      .then((key) => (current = key))
      .finally(() => (pending = null));
    return pending;
  }

  /** The key to check against; with none cached yet, a failure means "can't check now". */
  async function cachedKey(): Promise<KeyObject> {
    if (current) return current;
    if (!pending && now() - fetchedAt < KEY_RETRY_INTERVAL_MS) {
      throw new KickKeyUnavailableError(new Error('Kick public key fetch failed recently'));
    }
    try {
      return await refetch();
    } catch (error) {
      throw new KickKeyUnavailableError(error);
    }
  }

  return {
    /** Throws KickKeyUnavailableError when no key could be fetched; false for a bad signature. */
    async verify(request: SignedRequest): Promise<boolean> {
      const key = await cachedKey();
      if (isValidSignature(key, request)) return true;
      // A rotation in progress is awaited; otherwise refetch only if the last one is old enough.
      if (!pending && now() - fetchedAt < KEY_REFETCH_INTERVAL_MS) return false;
      try {
        return isValidSignature(await refetch(), request);
      } catch {
        // Kick's endpoint failed: keep the cached key, and this signature didn't match it.
        return false;
      }
    },
  };
}

/**
 * Message ids seen recently, to drop Kick's redeliveries. Bounded in time and size, so it can't
 * grow without limit; one server instance (§12) makes memory enough.
 */
export class RecentIds {
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxSize: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** True the first time an id is seen within the TTL, false for a repeat. */
  add(id: string): boolean {
    const now = this.now();
    this.prune(now);
    if (this.seen.has(id)) return false;
    if (this.seen.size >= this.maxSize) {
      // Insertion order is age order: forget the oldest.
      const oldest = this.seen.keys().next();
      if (!oldest.done) this.seen.delete(oldest.value);
    }
    this.seen.set(id, now + this.ttlMs);
    return true;
  }

  private prune(now: number) {
    for (const [id, expiresAt] of this.seen) {
      if (expiresAt > now) break;
      this.seen.delete(id);
    }
  }
}

/** A user as Kick describes it in events; only what the game uses is required. */
const kickUserSchema = z.object({
  user_id: z.number().int(),
  username: z.string(),
  is_anonymous: z.boolean().optional(),
});

export const kickChatMessageSchema = z.object({
  message_id: z.string(),
  broadcaster: kickUserSchema,
  sender: kickUserSchema,
  /** Emotes come inline as `[emote:ID:NAME]`. */
  content: z.string(),
  created_at: z.string().optional(),
});

export type KickChatMessageEvent = z.infer<typeof kickChatMessageSchema>;

/** The parsed event, or null when it isn't one. */
export function parseKickChatMessage(payload: unknown): KickChatMessageEvent | null {
  const parsed = kickChatMessageSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

const EMOTE_TAG = /\[emote:\d+:([^\]]*)\]/g;

/**
 * The game's chat message, with emote tags turned into their names: the text as viewers read it,
 * like Twitch sends it, so a tag never reaches the game as a strange word.
 */
export function toChatMessage(
  event: KickChatMessageEvent,
  channelId: string,
  receivedAt: number,
): ChatMessage | null {
  if (event.sender.is_anonymous || !event.sender.username) return null;
  return {
    platform: 'kick',
    channelId,
    userId: String(event.sender.user_id),
    username: event.sender.username,
    text: event.content.replace(EMOTE_TAG, '$1'),
    receivedAt,
  };
}
