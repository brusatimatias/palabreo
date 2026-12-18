import { copy } from '../../copy';
import { Badge } from '../../design/Badge';
import { LandingSection } from './LandingSection';
import styles from './RegionSection.module.css';

const text = copy.landing.region;

/** "Tu español, tus palabras": the dictionary region the streamer picks (§6.2, §7.10). */
export function RegionSection() {
  return (
    <LandingSection title={text.title}>
      <p className={styles.text}>{text.text}</p>
      <ul className={styles.badges}>
        {text.profiles.map((profile) => (
          <li key={profile}>
            <Badge variant="region">{profile}</Badge>
          </li>
        ))}
        <li>
          <Badge variant="region">{text.countries}</Badge>
        </li>
      </ul>
    </LandingSection>
  );
}
