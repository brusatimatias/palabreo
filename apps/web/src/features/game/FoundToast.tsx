import { useEffect, useState } from 'react';
import { copy } from '../../copy';
import { cx } from '../../design/cx';
import { truncateName } from '../../design/letters';
import { usePlayerName } from '../../design/playerName';
import type { Toast } from './state';
import styles from './FoundToast.module.css';

/** How long a toast stays readable, and how long its exit fade takes (§7.7). */
export const TOAST_VISIBLE_MS = 2_500;
export const TOAST_EXIT_MS = 200;

export type FoundToastProps = {
  /** The queue; only its head is on screen, the rest wait their turn (max 3, §7.5). */
  toasts: Toast[];
  onDone: (id: number) => void;
};

/** "¡@pepe encontró CANCIÓN! +18", one at a time, under the board (§7.5). */
export function FoundToast({ toasts, onDone }: FoundToastProps) {
  const toast = toasts[0];
  if (!toast) return null;
  // Keyed by id: each toast gets its own timers and entry animation.
  return <ToastCard key={toast.id} toast={toast} onDone={onDone} />;
}

function ToastCard({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  const showName = usePlayerName();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const leave = setTimeout(() => setLeaving(true), TOAST_VISIBLE_MS);
    const done = setTimeout(() => onDone(toast.id), TOAST_VISIBLE_MS + TOAST_EXIT_MS);
    return () => {
      clearTimeout(leave);
      clearTimeout(done);
    };
  }, [toast.id, onDone]);

  return (
    <div
      role="status"
      className={cx(styles.toast, toast.isFullWord && styles.fullWord, leaving && styles.leaving)}
      data-full-word={toast.isFullWord}
    >
      {toast.isFullWord && <span className={styles.badge}>{copy.toast.fullWord}</span>}
      <span className={styles.text}>
        {copy.toast.lead(showName(truncateName(toast.player.username)))}{' '}
        <strong className={styles.word}>{toast.word.toLocaleUpperCase('es')}</strong>
        {copy.toast.tail(toast.points)}
      </span>
    </div>
  );
}
