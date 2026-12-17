import { copy } from '../../copy';
import { Section } from './Section';

/** "Configuración" (§7.9): round settings, dictionary region, layout and sound. */
export function SettingsSection() {
  return <Section title={copy.dashboard.nav.settings} />;
}
