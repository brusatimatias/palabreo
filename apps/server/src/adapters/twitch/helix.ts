// Helix EventSub subscriptions (https://dev.twitch.tv/docs/api/reference/eventsub/): a
// `channel.chat.message` subscription bound to a WebSocket session. WebSocket subscriptions
// need the user access token of `condition.user_id`; for palabreo that user is the broadcaster
// reading their own chat, so `user:read:chat` is enough.
import { TwitchApiError } from '../../auth/twitch-oauth';
import { CHAT_MESSAGE_SUBSCRIPTION } from './eventsub';

export const TWITCH_SUBSCRIPTIONS_URL = 'https://api.twitch.tv/helix/eventsub/subscriptions';

const REQUEST_TIMEOUT_MS = 10_000;

export type HelixClient = ReturnType<typeof createHelix>;

export function createHelix(clientId: string, fetchImpl: typeof fetch = fetch) {
  return {
    /**
     * Subscribes the session to the broadcaster's chat. Already subscribed (409) counts as done.
     * Throws TwitchApiError with the status otherwise (401: the token was rejected).
     */
    async subscribeToChat(
      accessToken: string,
      { sessionId, broadcasterId }: { sessionId: string; broadcasterId: string },
    ): Promise<void> {
      const response = await fetchImpl(TWITCH_SUBSCRIPTIONS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Client-Id': clientId,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...CHAT_MESSAGE_SUBSCRIPTION,
          condition: { broadcaster_user_id: broadcasterId, user_id: broadcasterId },
          transport: { method: 'websocket', session_id: sessionId },
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.ok || response.status === 409) return;
      throw new TwitchApiError('eventsub subscribe', response.status);
    },
  };
}
