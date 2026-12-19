import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { Panel } from '../../design/Panel';
import styles from './RoomScreen.module.css';

/** The centered card of the room screens before playing: create, enter, not found (§13.6). */
export function RoomScreen({ children }: { children: ReactNode }) {
  return (
    <main className={styles.screen}>
      <Panel className={styles.card}>
        <Link to="/" className={styles.logo} aria-label={copy.brand}>
          <Logo size="clamp(28px, 8vw, 40px)" />
        </Link>
        {children}
      </Panel>
    </main>
  );
}
