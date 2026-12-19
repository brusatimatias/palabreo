// REST payloads shared by the server and the dashboard (§5.6).
import { z } from 'zod';
import { streamerPlatformSchema } from './chat';
import { regionProfileIdSchema } from './regions';

/** Error body of every non-2xx JSON response. */
export const apiErrorSchema = z.object({
  error: z.string().min(1),
  message: z.string().optional(),
});

export type ApiError = z.infer<typeof apiErrorSchema>;

/** `GET /api/me`: the logged-in streamer. */
export const meResponseSchema = z.object({
  id: z.uuid(),
  platform: streamerPlatformSchema,
  login: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.url().nullable(),
});

export type MeResponse = z.infer<typeof meResponseSchema>;

/** `GET /api/regions`: the selector's options, in display order (§7.9). */
export const regionsResponseSchema = z.array(
  z.object({ id: regionProfileIdSchema, label: z.string().min(1), help: z.string().min(1) }),
);

export type RegionsResponse = z.infer<typeof regionsResponseSchema>;

/**
 * Why a platform login didn't finish; the OAuth callback redirects to `/dashboard?login=<reason>`
 * and the login screen explains it. `denied`: the streamer cancelled on the platform.
 * `unavailable`: this server has no app configured for that platform.
 */
export const LOGIN_FAILURES = ['denied', 'failed', 'unavailable'] as const;

export const loginFailureSchema = z.enum(LOGIN_FAILURES);

export type LoginFailure = z.infer<typeof loginFailureSchema>;

/** 409 of `PATCH /api/settings` while a game is running (§7.9). */
export const SETTINGS_LOCKED_ERROR = 'SETTINGS_LOCKED_DURING_GAME';
