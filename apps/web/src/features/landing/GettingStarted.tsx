import { copy } from '../../copy';
import { Panel } from '../../design/Panel';
import styles from './GettingStarted.module.css';
import { LandingSection } from './LandingSection';
import { LoginButtons } from './LoginButtons';
import { RoomButtons } from './RoomButtons';
import { useWaking } from './useWaking';
import { WakingNotice } from './WakingNotice';

const text = copy.landing.start;

type Step = { title: string; text: string };

function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map((step, index) => (
        <li key={step.title} className={styles.step}>
          <span className={styles.number} aria-hidden="true">
            {index + 1}
          </span>
          <div className={styles.body}>
            <h4 className={styles.stepTitle}>{step.title}</h4>
            <p className={styles.stepText}>{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * "Cómo arrancar" (§7.10): the two ways to play in two columns of the same size, each with its
 * steps and its buttons, so whoever came for either finds how to start right there.
 */
export function GettingStarted() {
  const [waking, leave] = useWaking();
  return (
    <LandingSection title={text.title}>
      <div className={styles.columns}>
        <Panel className={styles.column}>
          <h3 className={styles.columnTitle}>{text.stream.title}</h3>
          <Steps steps={text.stream.steps} />
          <LoginButtons onLeave={leave} />
        </Panel>
        <Panel className={styles.column}>
          <h3 className={styles.columnTitle}>{text.friends.title}</h3>
          <Steps steps={text.friends.steps} />
          <RoomButtons onLeave={leave} />
        </Panel>
      </div>
      <div className={styles.notice}>
        <WakingNotice waking={waking} />
      </div>
    </LandingSection>
  );
}
