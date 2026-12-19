import { useCallback, useState } from 'react';

/** Where this device keeps its room sound preference (§13.6). */
export const SOUND_STORAGE_KEY = 'palabreo.room.sound';

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== 'off';
  } catch {
    // Storage blocked (private mode, settings): sound on, as by default.
    return true;
  }
}

/**
 * The room's sound, a preference of each device (§13.6): kept in `localStorage`, not in the
 * room's settings, and on until the player turns it off.
 */
export function useSoundPreference(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readPreference);
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // Not saved: it still applies until the page closes.
    }
  }, []);
  return [on, set];
}
