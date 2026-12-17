// Signing Kick webhooks in tests: a local RSA key pair stands in for Kick's, served by a fake
// public-key endpoint, and requests are signed exactly as Kick documents
// (https://docs.kick.com/events/webhook-security).
import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';

export type KeyPair = { publicKey: KeyObject; privateKey: KeyObject };

export function rsaKeyPair(): KeyPair {
  return generateKeyPairSync('rsa', { modulusLength: 2048 });
}

/** The key as Kick's public-key endpoint could send it: PEM, or bare base64 (both handled). */
export function publicKeyText(pair: KeyPair, armored = true): string {
  const pem = pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return armored ? pem : pem.replace(/-----[^-]+-----|\s/g, '');
}

export function publicKeyBody(pair: KeyPair, armored = true) {
  return { data: { public_key: publicKeyText(pair, armored) }, message: 'OK' };
}

export function signature(pair: KeyPair, messageId: string, timestamp: string, body: string) {
  return sign('sha256', Buffer.from(`${messageId}.${timestamp}.${body}`), pair.privateKey).toString(
    'base64',
  );
}

/** A `chat.message.sent` v1 payload as documented, with what a test needs changed. */
export function chatPayload({
  broadcasterId = 123456789,
  senderId = 987654321,
  username = 'sender_name',
  content = 'camino',
  messageId = 'unique_message_id_123',
} = {}) {
  return {
    message_id: messageId,
    broadcaster: {
      is_anonymous: false,
      user_id: broadcasterId,
      username: 'broadcaster_name',
      is_verified: true,
      profile_picture: 'https://example.com/broadcaster_avatar.jpg',
      channel_slug: 'broadcaster_channel',
      identity: null,
    },
    sender: {
      is_anonymous: false,
      user_id: senderId,
      username,
      is_verified: false,
      profile_picture: 'https://example.com/sender_avatar.jpg',
      channel_slug: 'sender_channel',
      identity: {
        username_color: '#FF5733',
        badges: [{ text: 'Subscriber', type: 'subscriber', count: 3 }],
      },
    },
    content,
    emotes: [],
    created_at: '2025-01-14T16:08:06Z',
  };
}

let counter = 0;

/** Headers and body of a signed webhook; `override` changes them after signing. */
export function signedWebhook(
  pair: KeyPair,
  {
    body = JSON.stringify(chatPayload()),
    messageId = `01JH${String(++counter).padStart(22, '0')}`,
    timestamp = new Date().toISOString(),
    type = 'chat.message.sent',
    version = '1',
  }: Partial<{
    body: string;
    messageId: string;
    timestamp: string;
    type: string;
    version: string;
  }> = {},
) {
  return {
    payload: body,
    headers: {
      'content-type': 'application/json',
      'kick-event-message-id': messageId,
      'kick-event-subscription-id': '01JHSUBSCRIPTION0000000000',
      'kick-event-signature': signature(pair, messageId, timestamp, body),
      'kick-event-message-timestamp': timestamp,
      'kick-event-type': type,
      'kick-event-version': version,
    } as Record<string, string>,
  };
}
