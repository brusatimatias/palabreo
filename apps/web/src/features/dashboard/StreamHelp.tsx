import { copy } from '../../copy';
import styles from './StreamHelp.module.css';
import { Section } from './Section';

/** "Cómo mostrarlo en el stream" (§7.13): capture this window in OBS and keep it open. */
export function StreamHelp() {
  return (
    <Section title={copy.dashboard.sections.help}>
      <ol className={styles.steps}>
        {copy.dashboard.help.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </Section>
  );
}
