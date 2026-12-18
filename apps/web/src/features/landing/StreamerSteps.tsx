import { copy } from '../../copy';
import { Panel } from '../../design/Panel';
import { LandingSection } from './LandingSection';
import { LoginButtons } from './LoginButtons';
import styles from './StreamerSteps.module.css';

const text = copy.landing.streamers;

/** "Para streamers": the two steps to play (§7.10), and the login buttons again to close. */
export function StreamerSteps() {
  return (
    <LandingSection title={text.title}>
      <ol className={styles.steps}>
        {text.steps.map((step, index) => (
          <li key={step.title}>
            <Panel className={styles.step}>
              <span className={styles.number} aria-hidden="true">
                {index + 1}
              </span>
              <div className={styles.body}>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p className={styles.stepText}>{step.text}</p>
              </div>
            </Panel>
          </li>
        ))}
      </ol>
      <div className={styles.cta}>
        <p className={styles.ctaTitle}>{text.cta}</p>
        <LoginButtons />
      </div>
    </LandingSection>
  );
}
