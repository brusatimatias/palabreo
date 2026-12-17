// EventSub WebSocket messages (§5.1), as documented on dev.twitch.tv (checked 2026-12-17):
// - https://dev.twitch.tv/docs/eventsub/handling-websocket-events/
// - https://dev.twitch.tv/docs/eventsub/websocket-reference/
// - https://dev.twitch.tv/docs/eventsub/reference/chat (channel.chat.message v1)
// Only the fields palabreo uses are declared; anything else Twitch sends is ignored.
import type { ChatMessage } from '@palabreo/shared';
import { z } from 'zod';

/** Keepalive asked for: Twitch sends at least one message this often (10–600 s allowed). */
export const KEEPALIVE_TIMEOUT_SECONDS = 30;

export const EVENTSUB_URL = `wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=${KEEPALIVE_TIMEOUT_SECONDS}`;

export const CHAT_MESSAGE_SUBSCRIPTION = { type: 'channel.chat.message', version: '1' } as const;

const metadataSchema = z.object({
  message_id: z.string().min(1),
  message_type: z.string(),
});

const sessionSchema = z.object({
  id: z.string().min(1),
  keepalive_timeout_seconds: z.number().int().positive().nullable(),
  reconnect_url: z.string().nullable(),
});

const subscriptionSchema = z.object({
  type: z.string(),
  status: z.string(),
});

export const chatMessageEventSchema = z.object({
  broadcaster_user_id: z.string(),
  chatter_user_id: z.string().min(1),
  chatter_user_login: z.string(),
  chatter_user_name: z.string(),
  message_id: z.string(),
  message: z.object({ text: z.string() }),
  /** Shared chat: the channel the message was written in; null when it is this one. */
  source_broadcaster_user_id: z.string().nullish(),
});

export type ChatMessageEvent = z.infer<typeof chatMessageEventSchema>;

export const eventSubMessageSchema = z.discriminatedUnion('message_type', [
  z.object({
    message_type: z.literal('session_welcome'),
    metadata: metadataSchema,
    payload: z.object({ session: sessionSchema }),
  }),
  z.object({ message_type: z.literal('session_keepalive'), metadata: metadataSchema }),
  z.object({
    message_type: z.literal('session_reconnect'),
    metadata: metadataSchema,
    payload: z.object({ session: sessionSchema }),
  }),
  z.object({
    message_type: z.literal('notification'),
    metadata: metadataSchema,
    payload: z.object({ subscription: subscriptionSchema, event: z.unknown() }),
  }),
  z.object({
    message_type: z.literal('revocation'),
    metadata: metadataSchema,
    payload: z.object({ subscription: subscriptionSchema }),
  }),
]);

export type EventSubMessage = z.infer<typeof eventSubMessageSchema>;

/**
 * A frame from Twitch, or null when it isn't one we understand. The discriminator lives in
 * `metadata.message_type`, lifted to the top so the union can switch on it.
 */
export function parseEventSubMessage(data: unknown): EventSubMessage | null {
  if (typeof data !== 'string') return null;
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  const messageType = z.object({ metadata: metadataSchema }).safeParse(json);
  if (!messageType.success) return null;
  const parsed = eventSubMessageSchema.safeParse({
    ...(json as object),
    message_type: messageType.data.metadata.message_type,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * The game's chat message for a `channel.chat.message` event, or null when it doesn't count:
 * malformed, or written in another channel of a shared chat (only the channel's own chat plays,
 * §5.1).
 */
export function toChatMessage(
  event: unknown,
  channelId: string,
  receivedAt: number,
): ChatMessage | null {
  const parsed = chatMessageEventSchema.safeParse(event);
  if (!parsed.success) return null;
  const { data } = parsed;
  if (
    data.source_broadcaster_user_id &&
    data.source_broadcaster_user_id !== data.broadcaster_user_id
  ) {
    return null;
  }
  return {
    platform: 'twitch',
    channelId,
    userId: data.chatter_user_id,
    // The visible name (with the user's capitalization); `login` is its lowercase handle.
    username: data.chatter_user_name || data.chatter_user_login,
    text: data.message.text,
    receivedAt,
  };
}

/** Revocations that only a new login can fix; any other one is a plain error (§8). */
export function isAuthRevocation(status: string): boolean {
  return status === 'authorization_revoked' || status === 'user_removed';
}
