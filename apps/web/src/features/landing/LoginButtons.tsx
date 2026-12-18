import { useEffect, useState } from 'react';
import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import { type LoginPlatform, loginUrl } from './appUrl';
import styles from './LoginButtons.module.css';

const BUTTONS: { platform: LoginPlatform; label: string }[] = [
  { platform: 'twitch', label: copy.landing.loginTwitch },
  { platform: 'kick', label: copy.landing.loginKick },
];

/**
 * "Entrar con Twitch" / "Entrar con Kick" (§7.10). They are plain links to the app's login: the
 * browser keeps this page on screen while the app wakes up (up to a minute on Render Free, §12),
 * so a click shows the "despertando el servidor" notice and lets the navigation go on.
 */
export function LoginButtons() {
  const [waking, setWaking] = useState(false);

  // Back from the platform's page, the browser may restore this page as it was (bfcache).
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setWaking(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  return (
    <div className={styles.login}>
      <div className={styles.buttons}>
        {BUTTONS.map(({ platform, label }) => (
          <a
            key={platform}
            className={buttonClassName('primary', 'lg')}
            href={loginUrl(platform)}
            onClick={() => setWaking(true)}
          >
            {label}
          </a>
        ))}
      </div>
      <p role="status" className={styles.notice}>
        {waking ? copy.landing.wakingServer : ''}
      </p>
    </div>
  );
}
