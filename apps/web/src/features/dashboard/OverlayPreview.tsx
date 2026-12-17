import { useEffect, useRef, useState } from 'react';
import { copy } from '../../copy';
import { CANVAS_WIDTH } from '../overlay/layout';
import styles from './OverlayPreview.module.css';

export type OverlayPreviewProps = { overlayUrl: string };

/**
 * The real overlay in an iframe, at its 1920×1080 size scaled to the column (§7.9). It loads
 * the URL's path on this origin, so the preview works whatever host `PUBLIC_BASE_URL` names.
 */
export function OverlayPreview({ overlayUrl }: OverlayPreviewProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const { pathname } = new URL(overlayUrl);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(entry.contentRect.width / CANVAS_WIDTH);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frameRef} className={styles.frame}>
      <iframe
        className={styles.iframe}
        src={pathname}
        title={copy.dashboard.game.preview}
        tabIndex={-1}
        style={{ transform: `scale(${scale})`, visibility: scale > 0 ? 'visible' : 'hidden' }}
      />
    </div>
  );
}
