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
    DATABASE_URL: optional(z.string()),
    /** AES-256-GCM key for the OAuth tokens: 32 bytes in base64. Required once login exists. */
    TOKEN_ENCRYPTION_KEY: optional(
      z.string().refine(isValidTokenKey, { message: 'must be 32 bytes encoded in base64' }),
    ),
    /** Signs and encrypts the session cookie (§8). */
    SESSION_SECRET: optional(z.string().min(32, 'must be at least 32 characters')),
  })
  // The running app needs a database and sessions; unit tests may build it without them (the
  // routes that use them are then left out, see buildApp).
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'test') return;
    for (const key of ['DATABASE_URL', 'SESSION_SECRET'] as const) {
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
