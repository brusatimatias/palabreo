import { useId } from 'react';
import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { PRIVACY_PATH, TERMS_PATH } from './paths';
import styles from './Footer.module.css';

const text = copy.landing.footer;

/** Links to the legal pages and contact, and the dictionary credits with their licenses (§6.2). */
export function Footer() {
  const creditsId = useId();
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.brand}>
          <Logo variant="icon" size={32} />
          <p className={styles.note}>{text.notAffiliated}</p>
        </div>
        <nav aria-label={text.nav}>
          <ul className={styles.links}>
            <li>
              <a href={PRIVACY_PATH}>{text.privacy}</a>
            </li>
            <li>
              <a href={TERMS_PATH}>{text.terms}</a>
            </li>
            <li>
              <a href={`mailto:${copy.contactEmail}`}>{text.contact}</a>
            </li>
          </ul>
        </nav>
        <section className={styles.credits} aria-labelledby={creditsId}>
          <h2 id={creditsId} className={styles.creditsTitle}>
            {text.creditsTitle}
          </h2>
          {text.credits.map((credit) => (
            <p key={credit.name} className={styles.credit}>
              {credit.before}
              <a href={credit.href} rel="noopener noreferrer" target="_blank">
                {credit.name}
              </a>
              {credit.after}
              <a href={credit.licenseHref} rel="noopener noreferrer" target="_blank">
                {credit.license}
              </a>
              .
            </p>
          ))}
        </section>
      </div>
    </footer>
  );
}
