// POST /api/dev/chat — the dashboard's chat simulator (§7.9), development only: sends a message
// to the logged-in streamer's own channel as a fictitious user, through the dev adapter and the
// same rate limits as a real chat.
import type { FastifyPluginCallback } from 'fastify';
import { z } from 'zod';
import type { DevChatAdapter } from '../adapters/dev/dev-adapter';
import { currentStreamerId, requireSession } from '../auth/session';

const simulatedMessageSchema = z.strictObject({
  username: z.string().trim().min(1).max(25),
  text: z.string().max(500),
});

export type DevChatRoutesOptions = { devChat: DevChatAdapter };

export const devChatRoutes: FastifyPluginCallback<DevChatRoutesOptions> = (
  app,
  { devChat },
  done,
) => {
  app.post('/api/dev/chat', { preHandler: requireSession }, (request, reply) => {
    const parsed = simulatedMessageSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'INVALID_MESSAGE', message: z.prettifyError(parsed.error) });
    }
    const channelId = currentStreamerId(request);
    if (!devChat.isConnected(channelId)) {
      // The chat is listened to while the dashboard is open (or the channel isn't a dev one).
      return reply.code(409).send({ error: 'CHAT_NOT_CONNECTED' });
    }
    devChat.simulate(channelId, parsed.data);
    return reply.code(202).send();
  });
  done();
};
