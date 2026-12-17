import { useEffect, useState } from 'react';
import { canvasScale } from './layout';

/** Scale of the 1920×1080 canvas for the current window (the OBS Browser Source size). */
export function useCanvasScale(): number {
  const [scale, setScale] = useState(() => canvasScale(window.innerWidth, window.innerHeight));
  useEffect(() => {
    const update = () => setScale(canvasScale(window.innerWidth, window.innerHeight));
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return scale;
}
