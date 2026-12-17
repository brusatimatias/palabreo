// Chat message produced by every chat adapter (§5.1).
import { z } from 'zod';

export const PLATFORMS = ['twitch', 'kick', 'dev'] as const;

export const platformSchema = z.enum(PLATFORMS);

export type Platform = z.infer<typeof platformSchema>;

export const chatMessageSchema = z.object({
  platform: platformSchema,
  /** Streamer id in our database. */
  channelId: z.string().min(1),
  /** User id on the chat platform. */
  userId: z.string().min(1),
  /** Visible name. */
  username: z.string().min(1),
  text: z.string(),
  /** Epoch ms. */
  receivedAt: z.number().int().nonnegative(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;
