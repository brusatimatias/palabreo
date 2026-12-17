// REST payloads shared by the server and the dashboard (§5.6).
import { z } from 'zod';
import { platformSchema } from './chat';

/** Error body of every non-2xx JSON response. */
export const apiErrorSchema = z.object({
  error: z.string().min(1),
  message: z.string().optional(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

/** `GET /api/me`: the logged-in streamer. */
export const meResponseSchema = z.object({
  id: z.uuid(),
  platform: platformSchema,
  login: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.url().nullable(),
  /** URL to paste in OBS; it grants read-only access to the game (§5.3). */
  overlayUrl: z.url(),
});

export type MeResponse = z.infer<typeof meResponseSchema>;
