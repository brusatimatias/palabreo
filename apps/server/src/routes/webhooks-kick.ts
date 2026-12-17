// POST /webhooks/kick (§5.6, §8): Kick's chat events. `/webhooks/` is exempt from the Origin check
// and from rate limiting, so the signature check is the first thing the route does, over the raw
// body (this plugin's own content parser keeps it as bytes). Then, in order: drop redeliveries
// (by `Kick-Event-Message-Id`, only once the signature proves the id is Kick's), drop stale
// events, parse the payload and hand it on. Kick gets its answer right away; nothing here waits
// on the game. Never logged: the body, the signature or the message content.
import type { FastifyPluginCallback } from 'fastify';
import {
  CHAT_MESSAGE_EVENT,
  KICK_HEADERS,
  KickKeyUnavailableError,
  type KickChatMessageEvent,
  type KickSignatureVerifier,
  parseKickChatMessage,
  RecentIds,
} from '../adapters/kick/webhook';

/** Kick's chat messages are short (500 characters); anything far larger isn't one. */
export const WEBHOOK_BODY_LIMIT_BYTES = 64 * 1024;
/**
 * Older events are dropped: a guess minutes late is useless to a round, and it bounds replays of
 * a captured request to the dedup window. Kick doesn't document a tolerance; this is ours.
 */
export const MAX_EVENT_AGE_MS = 10 * 60 * 1000;
/** A clock a little ahead of ours is fine; far in the future is not. */
const MAX_CLOCK_SKEW_MS = 60 * 1000;
/** Ids are remembered at least as long as an event is accepted, so a replay is always caught. */
const DEDUP_TTL_MS = MAX_EVENT_AGE_MS + MAX_CLOCK_SKEW_MS;
const DEDUP_MAX_IDS = 50_000;

export type KickWebhookRoutesOptions = {
  verifier: KickSignatureVerifier;
  /** A verified, new `chat.message.sent` event; the Kick adapter routes it to its channel. */
  onChatMessage: (event: KickChatMessageEvent, receivedAt: number) => void;
  now?: () => number;
};

function header(headers: Record<string, string | string[] | undefined>, name: string) {
  const value = headers[name];
  return typeof value === 'string' && value !== '' ? value : null;
}

export const kickWebhookRoutes: FastifyPluginCallback<KickWebhookRoutesOptions> = (
  app,
  { verifier, onChatMessage, now = Date.now },
  done,
) => {
  const recent = new RecentIds(DEDUP_TTL_MS, DEDUP_MAX_IDS, now);
  let keyOutage = false;

  // Scoped to this plugin: every body arrives as the exact bytes Kick signed.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, parsed) => {
    parsed(null, body);
  });

  app.post('/webhooks/kick', { bodyLimit: WEBHOOK_BODY_LIMIT_BYTES }, async (request, reply) => {
    const { headers } = request;
    const messageId = header(headers, KICK_HEADERS.messageId);
    const timestamp = header(headers, KICK_HEADERS.timestamp);
    const signature = header(headers, KICK_HEADERS.signature);
    const rawBody = Buffer.isBuffer(request.body) ? request.body : null;
    if (!messageId || !timestamp || !signature || !rawBody) {
      return reply.code(401).send({ error: 'INVALID_SIGNATURE' });
    }

    let valid;
    try {
      valid = await verifier.verify({ messageId, timestamp, signature, rawBody });
    } catch (error) {
      if (!(error instanceof KickKeyUnavailableError)) throw error;
      // Nothing can be checked without the key: Kick should deliver it again later.
      // Anyone can trigger this path: log the outage once, not once per request.
      if (!keyOutage) request.log.error({ err: error }, 'kick webhook: public key unavailable');
      keyOutage = true;
      return reply.code(503).send({ error: 'UNAVAILABLE' });
    }
    keyOutage = false;
    if (!valid) {
      // Unauthenticated and not rate limited: debug only, and no attacker-chosen values.
      request.log.debug('kick webhook: invalid signature');
      return reply.code(401).send({ error: 'INVALID_SIGNATURE' });
    }

    // From here the request is Kick's: answer 2xx even when it's dropped, so it isn't retried.
    if (!recent.add(messageId)) return reply.code(204).send();

    const receivedAt = now();
    const sentAt = Date.parse(timestamp);
    if (
      Number.isNaN(sentAt) ||
      receivedAt - sentAt > MAX_EVENT_AGE_MS ||
      sentAt - receivedAt > MAX_CLOCK_SKEW_MS
    ) {
      request.log.info({ messageId, timestamp }, 'kick webhook: stale event dropped');
      return reply.code(204).send();
    }

    const type = header(headers, KICK_HEADERS.type);
    const version = header(headers, KICK_HEADERS.version);
    if (type !== CHAT_MESSAGE_EVENT.type || version !== CHAT_MESSAGE_EVENT.version) {
      request.log.info({ messageId, type, version }, 'kick webhook: event ignored');
      return reply.code(204).send();
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      payload = null;
    }
    const event = parseKickChatMessage(payload);
    if (!event) {
      request.log.warn({ messageId }, 'kick webhook: unexpected chat.message.sent payload');
      return reply.code(204).send();
    }

    // The id is already marked as seen, so a failure here must not ask Kick for a retry.
    try {
      onChatMessage(event, receivedAt);
    } catch (error) {
      request.log.error({ err: error, messageId }, 'kick webhook: chat message not handled');
    }
    return reply.code(204).send();
  });

  done();
};
