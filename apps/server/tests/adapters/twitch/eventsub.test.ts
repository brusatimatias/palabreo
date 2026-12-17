import { describe, expect, it } from 'vitest';
import {
  isAuthRevocation,
  parseEventSubMessage,
  toChatMessage,
} from '../../../src/adapters/twitch/eventsub';
import {
  BROADCASTER_ID,
  chatEvent,
  keepalive,
  notification,
  reconnect,
  revocation,
  welcome,
} from './fixtures';

describe('parseEventSubMessage', () => {
  it('reads the session messages palabreo uses', () => {
    expect(parseEventSubMessage(welcome('abc', 30))).toMatchObject({
      message_type: 'session_welcome',
      payload: { session: { id: 'abc', keepalive_timeout_seconds: 30 } },
    });
    expect(parseEventSubMessage(keepalive())).toMatchObject({ message_type: 'session_keepalive' });
    expect(parseEventSubMessage(reconnect('wss://example.test/ws'))).toMatchObject({
      message_type: 'session_reconnect',
      payload: { session: { reconnect_url: 'wss://example.test/ws' } },
    });
  });

  it('reads notifications and revocations', () => {
    expect(parseEventSubMessage(notification(chatEvent(), 'n-1'))).toMatchObject({
      message_type: 'notification',
      metadata: { message_id: 'n-1' },
      payload: { subscription: { type: 'channel.chat.message' } },
    });
    expect(parseEventSubMessage(revocation('authorization_revoked'))).toMatchObject({
      message_type: 'revocation',
      payload: { subscription: { status: 'authorization_revoked' } },
    });
  });

  it('ignores anything else: non-text, broken JSON, unknown types, missing fields', () => {
    expect(parseEventSubMessage(Buffer.from(keepalive()))).toBeNull();
    expect(parseEventSubMessage('{')).toBeNull();
    expect(parseEventSubMessage(JSON.stringify({ payload: {} }))).toBeNull();
    expect(
      parseEventSubMessage(
        JSON.stringify({ metadata: { message_id: 'x', message_type: 'session_party' } }),
      ),
    ).toBeNull();
    expect(
      parseEventSubMessage(
        JSON.stringify({ metadata: { message_id: 'x', message_type: 'session_welcome' } }),
      ),
    ).toBeNull();
  });
});

describe('toChatMessage', () => {
  it('turns a chat event into a game message with the visible name', () => {
    expect(toChatMessage(chatEvent(), 'channel-1', 42)).toEqual({
      platform: 'twitch',
      channelId: 'channel-1',
      userId: '4145994',
      username: 'Viewer32',
      text: 'camino',
      receivedAt: 42,
    });
  });

  it('falls back to the login when the display name is empty', () => {
    expect(toChatMessage(chatEvent({ chatter_user_name: '' }), 'c', 0)?.username).toBe('viewer32');
  });

  it('plays only the channel own chat in a shared chat session', () => {
    expect(
      toChatMessage(chatEvent({ source_broadcaster_user_id: BROADCASTER_ID }), 'c', 0),
    ).not.toBeNull();
    expect(toChatMessage(chatEvent({ source_broadcaster_user_id: '999' }), 'c', 0)).toBeNull();
  });

  it('drops malformed events', () => {
    expect(toChatMessage({ ...chatEvent(), message: null }, 'c', 0)).toBeNull();
    expect(toChatMessage(chatEvent({ chatter_user_id: '' }), 'c', 0)).toBeNull();
    expect(toChatMessage('nope', 'c', 0)).toBeNull();
  });
});

describe('isAuthRevocation', () => {
  it('needs a new login only when the streamer revoked access or left Twitch', () => {
    expect(isAuthRevocation('authorization_revoked')).toBe(true);
    expect(isAuthRevocation('user_removed')).toBe(true);
    expect(isAuthRevocation('version_removed')).toBe(false);
    expect(isAuthRevocation('chat_user_banned')).toBe(false);
  });
});
