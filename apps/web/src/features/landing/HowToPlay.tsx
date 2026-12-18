import type { ReactNode } from 'react';
import { copy } from '../../copy';
import { AnswerSlot } from '../../design/AnswerSlot';
import { Badge } from '../../design/Badge';
import { LockChip } from '../../design/LockChip';
import { Panel } from '../../design/Panel';
import { Tile } from '../../design/Tile';
import { Stars } from '../game/Stars';
import { LandingSection } from './LandingSection';
import styles from './HowToPlay.module.css';

const text = copy.landing.howTo;

/** The seed CAMINO as it shows up in a round: shuffled. */
const LETTERS = ['n', 'o', 'c', 'a', 'm', 'i'];

/** Each idea with a real piece of the game in miniature; the pieces are illustrations only. */
const BLOCKS: { key: keyof typeof text.steps; art: ReactNode }[] = [
  {
    key: 'letters',
    art: (
      <div className={styles.letters}>
        {LETTERS.map((letter, index) => (
          <Tile key={index} letter={letter} size="m" />
        ))}
      </div>
    ),
  },
  {
    key: 'hidden',
    art: (
      <div className={styles.slots}>
        <AnswerSlot status="found" length={4} word="cama" player={text.examplePlayer} />
        <AnswerSlot status="empty" length={4} />
        <AnswerSlot status="empty" length={6} />
      </div>
    ),
  },
  {
    key: 'locks',
    art: (
      <div className={styles.locks}>
        <LockChip player={text.examplePlayer} progress={0.65} />
        <LockChip player={text.otherPlayer} progress={0.3} />
      </div>
    ),
  },
  {
    key: 'levels',
    art: (
      <div className={styles.levels}>
        <Badge variant="level">{text.exampleLevel}</Badge>
        <Stars count={2} />
      </div>
    ),
  },
];

export function HowToPlay() {
  return (
    <LandingSection title={text.title} lead={text.lead}>
      <ol className={styles.blocks}>
        {BLOCKS.map(({ key, art }) => (
          <li key={key}>
            <Panel className={styles.block}>
              <div className={styles.art} aria-hidden="true">
                {art}
              </div>
              <h3 className={styles.blockTitle}>{text.steps[key].title}</h3>
              <p className={styles.blockText}>{text.steps[key].text}</p>
            </Panel>
          </li>
        ))}
      </ol>
    </LandingSection>
  );
}
