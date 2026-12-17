import { NavLink } from 'react-router';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { Logo } from '../../design/Logo';
import styles from './Sidebar.module.css';

const SECTIONS = [
  { to: '/dashboard', label: copy.dashboard.nav.game, end: true },
  { to: '/dashboard/configuracion', label: copy.dashboard.nav.settings, end: false },
  { to: '/dashboard/overlay', label: copy.dashboard.nav.overlay, end: false },
  { to: '/dashboard/cuenta', label: copy.dashboard.nav.account, end: false },
] as const;

export type SidebarProps = { displayName: string };

/** Navy-800 side bar with the four sections (§7.9); a top bar on narrow screens. */
export function Sidebar({ displayName }: SidebarProps) {
  return (
    <aside className={styles.sidebar}>
      <Logo size={22} className={styles.logo} />
      <nav aria-label={copy.dashboard.nav.label}>
        <ul className={styles.list}>
          {SECTIONS.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.end}
                className={({ isActive }) => cx(styles.link, isActive && styles.active)}
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <p className={styles.streamer}>{displayName}</p>
    </aside>
  );
}
