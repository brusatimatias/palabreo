import { cx } from './cx';
import styles from './PlatformLogo.module.css';

export type LogoPlatform = 'twitch' | 'kick';

// Single-color glyphs drawn in `currentColor`, so they take the button's text color: the
// platforms' brand guidelines allow their marks in one solid color. Paths from Simple Icons
// (simpleicons.org, CC0).
const PATHS: Record<LogoPlatform, string> = {
  twitch:
    'M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z',
  kick: 'M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z',
};

export type PlatformLogoProps = {
  platform: LogoPlatform;
  className?: string;
};

/** The Twitch or Kick mark, decorative: the text next to it already names the platform. */
export function PlatformLogo({ platform, className }: PlatformLogoProps) {
  return (
    <svg
      className={cx(styles.logo, className)}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-platform={platform}
    >
      <path d={PATHS[platform]} fill="currentColor" />
    </svg>
  );
}
