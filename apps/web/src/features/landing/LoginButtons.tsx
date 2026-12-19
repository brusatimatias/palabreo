import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import { PlatformLogo } from '../../design/PlatformLogo';
import { type LoginPlatform, loginUrl } from './appUrl';
import styles from './LoginButtons.module.css';

const BUTTONS: { platform: LoginPlatform; label: string }[] = [
  { platform: 'twitch', label: copy.landing.loginTwitch },
  { platform: 'kick', label: copy.landing.loginKick },
];

export type LoginButtonsProps = {
  /** A button was used: the app may take a while to wake up (§12). */
  onLeave: () => void;
};

/**
 * "Entrar con Twitch" / "Entrar con Kick" (§7.10): plain links to the app's login, so the browser
 * keeps this page (and its waking notice) on screen while the app wakes up.
 */
export function LoginButtons({ onLeave }: LoginButtonsProps) {
  return (
    <div className={styles.buttons}>
      {BUTTONS.map(({ platform, label }) => (
        <a
          key={platform}
          className={buttonClassName('primary', 'lg')}
          href={loginUrl(platform)}
          onClick={onLeave}
        >
          <PlatformLogo platform={platform} />
          {label}
        </a>
      ))}
    </div>
  );
}
