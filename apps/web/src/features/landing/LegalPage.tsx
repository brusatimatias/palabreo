import { Fragment } from 'react';
import { copy } from '../../copy';
import { Logo } from '../../design/Logo';
import { Footer } from './Footer';
import { HOME_PATH } from './paths';
import styles from './LegalPage.module.css';

export type LegalPageKind = 'privacy' | 'terms';

/** A paragraph of legal copy, with `{email}` turned into a link to the contact email. */
function Paragraph({ text }: { text: string }) {
  const parts = text.split('{email}');
  return (
    <p className={styles.paragraph}>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <a href={`mailto:${copy.contactEmail}`}>{copy.contactEmail}</a>}
          {part}
        </Fragment>
      ))}
    </p>
  );
}

/** Privacidad or Términos (§7.10): short sections under the logo, with the landing's footer. */
export function LegalPage({ kind }: { kind: LegalPageKind }) {
  const page = copy.legal[kind];
  return (
    <>
      <header className={styles.header}>
        <a href={HOME_PATH} aria-label={copy.legal.back} className={styles.home}>
          <Logo size={28} />
        </a>
      </header>
      <main className={styles.main}>
        <article className={styles.article}>
          <h1 className={styles.title}>{page.title}</h1>
          <p className={styles.updated}>{copy.legal.updated}</p>
          <p className={styles.intro}>{page.intro}</p>
          {page.sections.map((section) => (
            <section key={section.title} className={styles.section}>
              <h2 className={styles.sectionTitle}>{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <Paragraph key={paragraph} text={paragraph} />
              ))}
            </section>
          ))}
          <p>
            <a href={HOME_PATH} className={styles.back}>
              ← {copy.legal.back}
            </a>
          </p>
        </article>
      </main>
      <Footer />
    </>
  );
}
