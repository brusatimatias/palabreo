import { useEffect } from 'react';

/** The CSS custom property with the visible height, in px, on the document's root element. */
export const VISIBLE_HEIGHT_PROPERTY = '--room-visible-height';

/**
 * Keeps `--room-visible-height` at the height the player actually sees (§13.6): on phones the
 * virtual keyboard shrinks the visual viewport but not `100dvh` everywhere, and the field to
 * send words must stay above the keyboard. Without `visualViewport` the CSS falls back to dvh.
 */
export function useVisibleHeight(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty(VISIBLE_HEIGHT_PROPERTY, `${viewport.height}px`);
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      root.style.removeProperty(VISIBLE_HEIGHT_PROPERTY);
    };
  }, []);
}
