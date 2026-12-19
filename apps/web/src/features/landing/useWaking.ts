import { useEffect, useState } from 'react';

/**
 * The "despertando el servidor" notice (§12): every landing button leaves for the app, which may
 * take up to a minute to wake on Render Free while the browser keeps this page on screen. Back
 * from the app, the browser may restore this page as it was (bfcache): the notice goes then.
 */
export function useWaking(): [boolean, () => void] {
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setWaking(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);
  return [waking, () => setWaking(true)];
}
