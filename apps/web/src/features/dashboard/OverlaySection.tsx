import { copy } from '../../copy';
import { Section } from './Section';

/** "Overlay" (§7.9): the OBS URL, setup steps and "Regenerar URL". */
export function OverlaySection() {
  return <Section title={copy.dashboard.nav.overlay} />;
}
