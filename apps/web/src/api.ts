// Same-origin JSON client for the server's REST routes (§5.6). Responses are parsed with the
// shared Zod schemas; a non-2xx response throws `ApiError` with the server's error code.
import { apiErrorSchema } from '@palabreo/shared';

/** Any Zod schema (web doesn't depend on zod itself, only on the shared schemas). */
type Schema<T> = { parse: (data: unknown) => T };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    /** The server's error code (`UNAUTHORIZED`, `SETTINGS_LOCKED_DURING_GAME`…), if any. */
    readonly code: string | null,
  ) {
    super(`API request failed with ${status}${code ? ` (${code})` : ''}`);
    this.name = 'ApiError';
  }
}

type RequestOptions = { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown; signal?: AbortSignal };

async function request(path: string, { method = 'GET', body, signal }: RequestOptions) {
  const response = await fetch(path, {
    method,
    signal,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = apiErrorSchema.safeParse(await response.json().catch(() => null));
    throw new ApiError(response.status, error.success ? error.data.error : null);
  }
  return response;
}

/** A JSON request whose response body is validated with `schema`. */
export async function apiJson<T>(
  path: string,
  schema: Schema<T>,
  options: RequestOptions = {},
): Promise<T> {
  const response = await request(path, options);
  return schema.parse(await response.json());
}

/** A request whose response body is ignored (204s, `{ ok: true }`). */
export async function apiSend(path: string, options: RequestOptions = {}): Promise<void> {
  await request(path, options);
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
