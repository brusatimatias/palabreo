// EventSub WebSocket frames, shaped like the examples on dev.twitch.tv
// (eventsub/handling-websocket-events, eventsub/reference/chat `channel.chat.message` v1).

export const BROADCASTER_ID = '1971641';

let ids = 0;
const nextId = () => `msg-${++ids}`;

function frame(messageType: string, payload: unknown, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    metadata: {
      message_id: nextId(),
      message_type: messageType,
      message_timestamp: '2026-12-17T12:00:00.000Z',
      ...extra,
    },
    payload,
  });
}

function session(id: string, keepaliveSeconds: number | null, reconnectUrl: string | null) {
  return {
    session: {
      id,
      status: reconnectUrl ? 'reconnecting' : 'connected',
      connected_at: '2026-12-17T12:00:00.000Z',
      keepalive_timeout_seconds: keepaliveSeconds,
      reconnect_url: reconnectUrl,
      recovery_url: null,
    },
  };
}

export const welcome = (id = 'session-1', keepaliveSeconds = 30) =>
  frame('session_welcome', session(id, keepaliveSeconds, null));

export const keepalive = () => frame('session_keepalive', {});

export const reconnect = (url: string, id = 'session-1') =>
  frame('session_reconnect', session(id, null, url));

const subscription = (status: string) => ({
  id: 'f1c2a387-161a-49f9-a165-0f21d7a4e1c4',
  status,
  type: 'channel.chat.message',
  version: '1',
  cost: 0,
  condition: { broadcaster_user_id: BROADCASTER_ID, user_id: BROADCASTER_ID },
  transport: { method: 'websocket', session_id: 'session-1' },
  created_at: '2026-12-17T12:00:00.000Z',
});

export function chatEvent(overrides: Record<string, unknown> = {}) {
  return {
    broadcaster_user_id: BROADCASTER_ID,
    broadcaster_user_login: 'streamer',
    broadcaster_user_name: 'streamer',
    chatter_user_id: '4145994',
    chatter_user_login: 'viewer32',
    chatter_user_name: 'Viewer32',
    message_id: 'cc106a89-1814-919d-454c-f4f2f970aae7',
    message: {
      text: 'camino',
      fragments: [{ type: 'text', text: 'camino', cheermote: null, emote: null, mention: null }],
    },
    color: '#00FF7F',
    badges: [],
    message_type: 'text',
    cheer: null,
    reply: null,
    channel_points_custom_reward_id: null,
    source_broadcaster_user_id: null,
    source_broadcaster_user_login: null,
    source_broadcaster_user_name: null,
    source_message_id: null,
    source_badges: null,
    ...overrides,
  };
}

/** A chat notification; `messageId` repeats a delivery Twitch already made. */
export const notification = (event: unknown = chatEvent(), messageId = nextId()) =>
  JSON.stringify({
    metadata: {
      message_id: messageId,
      message_type: 'notification',
      message_timestamp: '2026-12-17T12:00:00.000Z',
      subscription_type: 'channel.chat.message',
      subscription_version: '1',
    },
    payload: { subscription: subscription('enabled'), event },
  });

export const revocation = (status: string) =>
  frame(
    'revocation',
    { subscription: subscription(status) },
    {
      subscription_type: 'channel.chat.message',
      subscription_version: '1',
    },
  );
