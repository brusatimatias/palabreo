import { useEffect, useState, type ReactNode } from 'react';
import { AnswerSlot } from '../design/AnswerSlot';
import { Badge } from '../design/Badge';
import { Button } from '../design/Button';
import { LockChip } from '../design/LockChip';
import { Logo } from '../design/Logo';
import { Panel } from '../design/Panel';
import { Tile } from '../design/Tile';
import styles from './DesignPreview.module.css';

// Development-only catalogue of the design components in every state (/dev/design).
// Not product UI: its labels are for developers and stay out of copy.ts.

const ALPHABET = Array.from('abcdefghijklmnñopqrstuvwxyz');
const SWATCHES = [
  'navy-950',
  'navy-900',
  'navy-800',
  'navy-700',
  'navy-600',
  'navy-400',
  'mustard-600',
  'mustard-500',
  'mustard-400',
  'mustard-200',
  'coral-600',
  'coral-500',
  'coral-400',
  'coral-200',
  'cream-100',
  'cream-300',
];
const LOCK_DEMO_SECONDS = 15;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      {label && <span className={styles.label}>{label}</span>}
      {children}
    </div>
  );
}

/** A lock that empties over 15 s and starts again, ticking once a second like the overlay. */
function LiveLockChip() {
  const [secondsLeft, setSecondsLeft] = useState(LOCK_DEMO_SECONDS);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((left) => (left <= 0 ? LOCK_DEMO_SECONDS : left - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return <LockChip player="relojito" progress={secondsLeft / LOCK_DEMO_SECONDS} />;
}

export function DesignPreview() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Logo size={48} />
        <h1 className={styles.title}>Design system</h1>
      </header>

      <Section title="Logo">
        <Row label="full">
          <Logo />
        </Row>
        <Row label="icon">
          <Logo variant="icon" size={56} />
          <Logo variant="icon" size={28} />
        </Row>
        <Row label="mono">
          <Logo variant="mono" />
        </Row>
      </Section>

      <Section title="Colors">
        <div className={styles.swatches}>
          {SWATCHES.map((name) => (
            <span key={name} className={styles.swatch}>
              <span className={styles.chip} style={{ background: `var(--${name})` }} />
              {name}
            </span>
          ))}
        </div>
      </Section>

      <Section title="Typography">
        <p className={styles.display}>Fredoka 700 — 12 / 18 · 01:45</p>
        <p className={styles.ui}>Nunito 400 — Jugá con tu chat a encontrar palabras.</p>
        <p className={styles.uiStrong}>Nunito 800 — ¡Bien ahí, @juli! Ñandú, pingüino, ¿canción?</p>
      </Section>

      <Section title="Tile">
        <Row label="L">
          {Array.from('camino').map((letter, index) => (
            <Tile key={index} letter={letter} size="l" />
          ))}
        </Row>
        <Row label="M">
          {ALPHABET.map((letter) => (
            <Tile key={letter} letter={letter} />
          ))}
        </Row>
        <Row label="S">
          {Array.from('canción').map((letter, index) => (
            <Tile key={index} letter={letter} size="s" />
          ))}
          <Tile letter="ñ" size="s" showPoints={false} />
        </Row>
      </Section>

      <Section title="AnswerSlot">
        <div className={styles.slots}>
          <AnswerSlot length={4} status="empty" />
          <AnswerSlot length={6} status="found" word="camión" player="juli" />
          <AnswerSlot
            length={7}
            status="found"
            word="canción"
            player="un_nombre_larguisimo_de_twitch"
          />
          <AnswerSlot length={5} status="revealed" word="ñandú" />
          <AnswerSlot length={9} status="empty" />
        </div>
      </Section>

      <Section title="Button">
        {(['primary', 'secondary', 'danger'] as const).map((variant) => (
          <Row key={variant} label={variant}>
            <Button variant={variant}>Iniciar</Button>
            <Button variant={variant} size="lg">
              Saltar nivel
            </Button>
            <Button variant={variant} disabled>
              Deshabilitado
            </Button>
          </Row>
        ))}
      </Section>

      <Section title="Badge">
        <Row>
          <Badge variant="level">Nivel 3</Badge>
          <Badge variant="region">Rioplatense</Badge>
          <Badge variant="success">¡Meta!</Badge>
          <Badge variant="alert">Sin conexión</Badge>
        </Row>
      </Section>

      <Section title="LockChip">
        <Row>
          <LockChip player="juli" progress={1} />
          <LockChip player="pepe" progress={0.5} />
          <LockChip player="un_nombre_larguisimo" progress={0.1} />
          <LiveLockChip />
        </Row>
      </Section>

      <Section title="Panel">
        <Row>
          <Panel>solid (navy-800)</Panel>
          <div className={styles.streamBackdrop}>
            <Panel tone="overlay">overlay (navy-900 at 92 %, over the stream)</Panel>
          </div>
        </Row>
      </Section>
    </main>
  );
}
