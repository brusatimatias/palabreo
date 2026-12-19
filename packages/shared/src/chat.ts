// Chat message produced by every chat adapter (§5.1).
import { z } from 'zod';

/** Where a game's guesses come from: a platform's chat, the dev simulator or a room (§5.1). */
export const PLATFORMS = ['twitch', 'kick', 'dev', 'room'] as const;

export const platformSchema = z.enum(PLATFORMS);

export type Platform = z.infer<typeof platformSchema>;

/** Platforms a streamer logs in with: every one but rooms, which have no login (§13). */
export const streamerPlatformSchema = platformSchema.exclude(['room']);

export type StreamerPlatform = z.infer<typeof streamerPlatformSchema>;

export const chatMessageSchema = z.object({
  platform: platformSchema,
  /** Streamer (or room) id in our database. */
  channelId: z.string().min(1),
  /** User id on the chat platform; a room's player id. */
  userId: z.string().min(1),
  /** Visible name. */
  username: z.string().min(1),
  text: z.string(),
  /** Epoch ms. */
  receivedAt: z.number().int().nonnegative(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;
