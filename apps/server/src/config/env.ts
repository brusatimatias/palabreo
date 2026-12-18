import { z } from 'zod';
import { isValidTokenKey } from '../auth/token-cipher';

/** Optional variable; an empty value (`KEY=` in .env) counts as unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

// Variables become required as the features that use them land (docs/SPEC.md §9).
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
    PORT: z.coerce.number().int().positive().default(3000),
    PUBLIC_BASE_URL: z.url().default('http://localhost:5173'),
    /**
     * Proxies in front of the app whose X-Forwarded-For is trusted (Render: verify on deploy).
     * 0 trusts none: the client IP is the TCP peer.
     */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    DATABASE_URL: optional(z.string()),
    /** AES-256-GCM key for the OAuth tokens: 32 bytes in base64. */
    TOKEN_ENCRYPTION_KEY: optional(
      z.string().refine(isValidTokenKey, { message: 'must be 32 bytes encoded in base64' }),
    ),
    /** Signs and encrypts the session cookie (§8). */
    SESSION_SECRET: optional(z.string().min(32, 'must be at least 32 characters')),
    /** Twitch app (§3): both or neither. Without them "Entrar con Twitch" isn't offered. */
    TWITCH_CLIENT_ID: optional(z.string().min(1)),
    TWITCH_CLIENT_SECRET: optional(z.string().min(1)),
    /** Kick app (§3): both or neither. Without them "Entrar con Kick" isn't offered. */
    KICK_CLIENT_ID: optional(z.string().min(1)),
    KICK_CLIENT_SECRET: optional(z.string().min(1)),
  })
  // The running app needs a database and sessions; unit tests may build it without them (the
  // routes that use them are then left out, see buildApp).
  .superRefine((env, ctx) => {
    for (const [id, secret] of [
      ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'],
      ['KICK_CLIENT_ID', 'KICK_CLIENT_SECRET'],
    ] as const) {
      if (Boolean(env[id]) !== Boolean(env[secret])) {
        ctx.addIssue({
          code: 'custom',
          path: [env[id] ? secret : id],
          message: `${id} and ${secret} go together`,
        });
      }
    }
    if (env.NODE_ENV === 'test') return;
    for (const key of ['DATABASE_URL', 'SESSION_SECRET', 'TOKEN_ENCRYPTION_KEY'] as const) {
      if (!env[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'is required' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Only variable names and issues are printed, never values.
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
