import { type MeResponse, meResponseSchema } from '@palabreo/shared';
import { useCallback, useEffect, useState } from 'react';
import { apiJson, isUnauthorized } from '../../api';

/**
 * `loading` until `/api/me` answers, `anonymous` without a valid session, `unavailable` when the
 * server can't be reached (it may be waking up, §12), `ready` with the streamer.
 */
export type Session =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'unavailable' }
  | { status: 'ready'; me: MeResponse };

/** Reads `/api/me` and says how the session changes; null when the request was aborted. */
async function loadSession(signal?: AbortSignal): Promise<((current: Session) => Session) | null> {
  try {
    const me = await apiJson('/api/me', meResponseSchema, { signal });
    return () => ({ status: 'ready', me });
  } catch (error) {
    if (signal?.aborted) return null;
    if (isUnauthorized(error)) return () => ({ status: 'anonymous' });
    // A logged-in dashboard stays on screen through a network blip; its socket reconnects.
    return (current) => (current.status === 'ready' ? current : { status: 'unavailable' });
  }
}

/** The logged-in streamer, read once on mount and again with `refresh`. */
export function useSession() {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    void loadSession(controller.signal).then((change) => change && setSession(change));
    return () => controller.abort();
  }, []);

  const refresh = useCallback(async () => {
    const change = await loadSession();
    if (change) setSession(change);
  }, []);

  /** Updates the streamer after a change made elsewhere (e.g. a regenerated overlay URL). */
  const update = useCallback((patch: Partial<MeResponse>) => {
    setSession((current) =>
      current.status === 'ready' ? { status: 'ready', me: { ...current.me, ...patch } } : current,
    );
  }, []);

  const clear = useCallback(() => setSession({ status: 'anonymous' }), []);

  return { session, refresh, update, clear };
}
