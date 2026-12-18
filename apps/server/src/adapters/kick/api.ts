// Kick event subscriptions (https://docs.kick.com/events/subscribe-to-events, checked
// 2026-12-17). With a user access token (`events:subscribe`) Kick infers the broadcaster from the
// token, so a streamer can only subscribe to their own chat. Events are delivered to the webhook
// URL set in the Kick app's settings (one per app): there is no per-subscription URL. The app
// access token may list, create and delete subscriptions too (checked 2026-12-18).
import { z } from 'zod';
import { KickApiError } from '../../auth/kick-oauth';
import { CHAT_MESSAGE_EVENT } from './webhook';

export const KICK_SUBSCRIPTIONS_URL = 'https://api.kick.com/public/v1/events/subscriptions';

const REQUEST_TIMEOUT_MS = 10_000;

const listResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      broadcaster_user_id: z.number().int(),
      event: z.string(),
      version: z.number().int(),
      method: z.string().optional(),
    }),
  ),
});

const subscribeResponseSchema = z.object({
  data: z.array(
    z.object({
      name: z.string(),
      version: z.number().int(),
      subscription_id: z.string().nullish(),
      /** Per event: a 200 can still carry a failed subscription. */
      error: z.string().nullish(),
    }),
  ),
});

export type KickChatSubscription = { id: string; broadcasterId: string };

/** Kick answered 200 but didn't create the subscription; the message is Kick's, never a token. */
export class KickSubscriptionError extends Error {
  constructor(reason: string) {
    super(`Kick refused the chat subscription: ${reason}`);
    this.name = 'KickSubscriptionError';
  }
}

export type KickApi = ReturnType<typeof createKickApi>;

export function createKickApi(fetchImpl: typeof fetch = fetch) {
  async function request(endpoint: string, accessToken: string, url: string, init: RequestInit) {
    const response = await fetchImpl(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok && !(init.method === 'DELETE' && response.status === 404)) {
      throw new KickApiError(endpoint, response.status);
    }
    return response;
  }

  const api = {
    /**
     * This app's `chat.message.sent` subscriptions, of one broadcaster or (no filter) of every
     * channel. Both tokens are accepted: the user's for its own channel, the app's for any. The
     * docs list no pagination, and don't say that an unfiltered list with the app token holds
     * every subscription of the app (check it on the first real run).
     */
    async listChatSubscriptions(
      accessToken: string,
      broadcasterId?: string,
    ): Promise<KickChatSubscription[]> {
      const url = new URL(KICK_SUBSCRIPTIONS_URL);
      if (broadcasterId !== undefined) url.searchParams.set('broadcaster_user_id', broadcasterId);
      const response = await request('subscriptions list', accessToken, url.toString(), {});
      const { data } = listResponseSchema.parse(await response.json());
      return data
        .filter(
          (subscription) =>
            subscription.event === CHAT_MESSAGE_EVENT.type &&
            String(subscription.version) === CHAT_MESSAGE_EVENT.version &&
            (subscription.method === undefined || subscription.method === 'webhook') &&
            (broadcasterId === undefined ||
              String(subscription.broadcaster_user_id) === broadcasterId),
        )
        .map((subscription) => ({
          id: subscription.id,
          broadcasterId: String(subscription.broadcaster_user_id),
        }));
    },

    /** Subscribes the token's own channel to `chat.message.sent`; returns the subscription id. */
    async subscribeToChat(accessToken: string): Promise<string> {
      const response = await request('subscribe', accessToken, KICK_SUBSCRIPTIONS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          method: 'webhook',
          events: [{ name: CHAT_MESSAGE_EVENT.type, version: Number(CHAT_MESSAGE_EVENT.version) }],
        }),
      });
      const { data } = subscribeResponseSchema.parse(await response.json());
      const [result] = data;
      if (!result) throw new KickSubscriptionError('empty response');
      if (result.error) throw new KickSubscriptionError(result.error);
      if (!result.subscription_id) throw new KickSubscriptionError('no subscription id');
      return result.subscription_id;
    },

    /** Deletes subscriptions by id; Kick answers 204. Already gone (404) counts as done. */
    async unsubscribe(accessToken: string, subscriptionIds: string[]): Promise<void> {
      if (subscriptionIds.length === 0) return;
      const url = new URL(KICK_SUBSCRIPTIONS_URL);
      for (const id of subscriptionIds) url.searchParams.append('id', id);
      await request('unsubscribe', accessToken, url.toString(), { method: 'DELETE' });
    },

    /** The id of the channel's chat subscription, if it already has one (a previous run's). */
    async findChatSubscription(accessToken: string, broadcasterId: string): Promise<string | null> {
      const [found] = await api.listChatSubscriptions(accessToken, broadcasterId);
      return found?.id ?? null;
    },
  };
  return api;
}
