// Settings form with autosave (§7.9): every change shows at once and is sent as a PATCH after a
// short pause, merging the fields changed meanwhile. One request at a time; edits made while it
// runs go in the next one, so a slow response never undoes them.
import {
  type Settings,
  SETTINGS_LOCKED_ERROR,
  type SettingsPatch,
  settingsSchema,
} from '@palabreo/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiJson } from '../../api';

/** Wait after the last change before saving: a slider drag sends one request, not dozens. */
export const SAVE_DELAY_MS = 500;

/**
 * `saving` while changes wait or travel, `saved` once the server has them all, `error` when a
 * save failed (kept for the next try), `locked` when the server refused a field locked during a
 * game (§7.9).
 */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'locked';

const isEmpty = (patch: SettingsPatch) => Object.keys(patch).length === 0;

const fetchSettings = (signal?: AbortSignal) =>
  apiJson('/api/settings', settingsSchema, { signal });

export function useSettings() {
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
    try {
      while (!isEmpty(pending.current)) {
        const patch = pending.current;
        pending.current = {};
        setStatus('saving');
        try {
          show(await apiJson('/api/settings', settingsSchema, { method: 'PATCH', body: patch }));
          if (isEmpty(pending.current)) setStatus('saved');
        } catch (error) {
          if (error instanceof ApiError && error.code === SETTINGS_LOCKED_ERROR) {
            // A game started meanwhile: the locked fields go back to their saved values.
            // If that read fails too, the screen keeps the edit until the next load.
            await fetchSettings().then(show, () => undefined);
            setStatus('locked');
          } else {
            // Kept for the next try, under any newer edit of the same field.
            pending.current = { ...patch, ...pending.current };
            setStatus('error');
          }
          return;
        }
      }
    } finally {
      inFlight.current = false;
    }
  }, [show]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSettings(controller.signal).then(show, () => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => {
      controller.abort();
      // Leaving the section saves what is still waiting instead of dropping it.
      if (timer.current) {
        clearTimeout(timer.current);
        void flush();
      }
    };
  }, [show, flush]);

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
    fetchSettings().then(show, () => setLoadFailed(true));
  }, [settings, flush, show]);

  return { settings, loadFailed, status, change, retry };
}
