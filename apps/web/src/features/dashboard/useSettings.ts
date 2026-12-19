// Settings form with autosave (§7.9): every change shows at once and is sent as a PATCH after a
// short pause, merging the fields changed meanwhile. One request at a time; edits made while it
// runs go in the next one, so a slow response never undoes them.
import {
  ROUND_LOCKED_SETTINGS,
  type Settings,
  SETTINGS_LOCKED_ERROR,
  type SettingsPatch,
  settingsSchema,
} from '@palabreo/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiJson, isUnauthorized } from '../../api';

/** Wait after the last change before saving: a slider drag sends one request, not dozens. */
export const SAVE_DELAY_MS = 500;

/**
 * `saving` while changes wait or travel, `saved` once the server has them all, `error` when a
 * save failed (kept for the next try), `locked` when the server refused a field locked during a
 * game (§7.9).
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'locked';

const isEmpty = (patch: SettingsPatch) => Object.keys(patch).length === 0;

/** A patch without the fields a running game locks (§7.9). */
function withoutLockedFields(patch: SettingsPatch): SettingsPatch {
  const rest = { ...patch };
  for (const field of ROUND_LOCKED_SETTINGS) delete rest[field];
  return rest;
}

/** Where the settings are read and saved: the streamer's, or a room's (§13.6). */
export type SettingsSource = {
  load: (signal?: AbortSignal) => Promise<Settings>;
  save: (patch: SettingsPatch) => Promise<Settings>;
};

/** The logged-in streamer's settings (§5.6). */
export const streamerSettings: SettingsSource = {
  load: (signal) => apiJson('/api/settings', settingsSchema, { signal }),
  save: (patch) => apiJson('/api/settings', settingsSchema, { method: 'PATCH', body: patch }),
};

/**
 * `onUnauthorized` runs when the session is gone (a 401), to bring back the login screen.
 * `source` must keep its identity across renders (a module constant or a memoized object).
 */
export function useSettings(onUnauthorized: () => void, source: SettingsSource = streamerSettings) {
  const fetchSettings = source.load;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const pending = useRef<SettingsPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);

  /** Shows the server's settings under the local edits not saved yet. */
  const show = useCallback((loaded: Settings) => {
    setLoadFailed(false);
    setSettings({ ...loaded, ...pending.current });
  }, []);

  const flush = useCallback(async () => {
    timer.current = null;
    // A running save picks up whatever is pending when it ends.
    if (inFlight.current) return;
    inFlight.current = true;
    let locked = false;
    try {
      while (!isEmpty(pending.current)) {
        const patch = pending.current;
        pending.current = {};
        setStatus('saving');
        try {
          show(await source.save(patch));
        } catch (error) {
          if (error instanceof ApiError && error.code === SETTINGS_LOCKED_ERROR) {
            // A game started meanwhile: the locked fields go back to their saved values and the
            // other edits (of this patch and later ones) are still saved.
            locked = true;
            pending.current = withoutLockedFields({ ...patch, ...pending.current });
            // If that read fails too, the screen keeps the edit until the next load.
            await fetchSettings().then(show, () => undefined);
            continue;
          }
          // Kept for the next try, under any newer edit of the same field.
          pending.current = { ...patch, ...pending.current };
          setStatus('error');
          if (isUnauthorized(error)) onUnauthorized();
          return;
        }
      }
      setStatus(locked ? 'locked' : 'saved');
    } finally {
      inFlight.current = false;
    }
  }, [show, onUnauthorized, source, fetchSettings]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSettings(controller.signal).then(show, (error: unknown) => {
      if (controller.signal.aborted) return;
      setLoadFailed(true);
      if (isUnauthorized(error)) onUnauthorized();
    });
    return () => {
      controller.abort();
      // Leaving the section saves what is still waiting instead of dropping it.
      if (timer.current) {
        clearTimeout(timer.current);
        void flush();
      }
    };
  }, [show, flush, onUnauthorized, fetchSettings]);

  /** Applies a change on screen at once and schedules its save. */
  const change = useCallback(
    (patch: SettingsPatch) => {
      setSettings((current) => current && { ...current, ...patch });
      pending.current = { ...pending.current, ...patch };
      setStatus('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  /** Tries again: the failed save, or the first load. */
  const retry = useCallback(() => {
    if (settings) {
      void flush();
      return;
    }
    fetchSettings().then(show, (error: unknown) => {
      setLoadFailed(true);
      if (isUnauthorized(error)) onUnauthorized();
    });
  }, [settings, flush, show, onUnauthorized, fetchSettings]);

  return { settings, loadFailed, status, change, retry };
}
