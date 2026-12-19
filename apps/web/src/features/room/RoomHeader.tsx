import { formatRoomCode } from '@palabreo/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Logo } from '../../design/Logo';
import styles from './RoomHeader.module.css';
import { roomLink } from './roomLink';

const text = copy.room.header;

/** How long "¡Copiado!" stays on the button. */
const COPIED_MS = 2_000;

export type RoomHeaderProps = {
  code: string;
  soundOn: boolean;
  onSoundChange: (on: boolean) => void;
};

/** Whether the system share sheet is the better way: phones and tablets that have one. */
function canShare(): boolean {
  return (
    typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches
  );
}

/**
 * The room page's header (§13.6): logo, the room code, "Copiar link" (the system share sheet on
 * phones) and this device's sound.
 */
export function RoomHeader({ code, soundOn, onSoundChange }: RoomHeaderProps) {
  const [feedback, setFeedback] = useState<'copied' | 'failed' | null>(null);
  const shown = formatRoomCode(code);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function shareLink() {
    const url = roomLink(code, window.location);
    if (canShare()) {
      // Cancelling the sheet rejects: nothing to report.
      await navigator
        .share({ title: text.shareTitle, text: text.shareText(shown), url })
        .catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('copied');
    } catch {
      setFeedback('failed');
    }
  }

  return (
    <header className={styles.header}>
      <Link to="/" className={styles.brand} aria-label={copy.brand}>
        {/* The wordmark, or its "P" tile where the header must fit in one 320 px line. */}
        <Logo size={24} className={styles.wordmark} />
        <Logo variant="icon" size={32} className={styles.icon} />
      </Link>
      <p className={styles.code}>
        <span className={styles.codeLabel}>{text.code}</span>
        <span className={styles.codeValue}>{shown}</span>
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => void shareLink()} aria-live="polite">
          {feedback === 'copied'
            ? text.copied
            : feedback === 'failed'
              ? text.copyFailed
              : canShare()
                ? text.share
                : text.copyLink}
        </Button>
        <Button
          variant="secondary"
          className={styles.sound}
          aria-pressed={soundOn}
          aria-label={soundOn ? text.soundOn : text.soundOff}
          title={soundOn ? text.soundOn : text.soundOff}
          onClick={() => onSoundChange(!soundOn)}
        >
          <span aria-hidden="true">{soundOn ? '🔊' : '🔇'}</span>
        </Button>
      </div>
    </header>
  );
}
