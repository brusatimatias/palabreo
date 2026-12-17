import { overlayTokenRotateResponseSchema } from '@palabreo/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { apiJson, isUnauthorized } from '../../api';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { Panel } from '../../design/Panel';
import { useDashboard } from './context';
import styles from './OverlaySection.module.css';
import { Section } from './Section';

const text = copy.dashboard.overlay;

/** How long "Copiada ✓" stays before the button reads "Copiar" again. */
const COPIED_MS = 2_000;

type CopyState = 'idle' | 'copied' | 'failed';
type RegenerateState = 'idle' | 'confirming' | 'busy' | 'done' | 'failed';

/**
 * "Overlay" (§7.9): the URL hidden by default with show and copy, the OBS steps (dashboard
 * first, then OBS), and "Regenerar URL" with confirmation: the old URL stops working at once
 * (§8), so the overlays open with it ask for the new one.
 */
export function OverlaySection() {
  const { me, updateMe, checkSession } = useDashboard();
  const id = useId();
  const [shown, setShown] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [regenerate, setRegenerate] = useState<RegenerateState>('idle');
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (copyState !== 'copied') return;
    const timer = setTimeout(() => setCopyState('idle'), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copyState]);

  // The confirmation takes the focus, so the keyboard lands on the decision.
  useEffect(() => {
    if (regenerate === 'confirming') confirmRef.current?.focus();
  }, [regenerate]);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(me.overlayUrl);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  async function rotate() {
    setRegenerate('busy');
    try {
      const { overlayUrl } = await apiJson(
        '/api/overlay-token/rotate',
        overlayTokenRotateResponseSchema,
        { method: 'POST' },
      );
      updateMe({ overlayUrl });
      setCopyState('idle');
      setRegenerate('done');
    } catch (error) {
      setRegenerate('failed');
      if (isUnauthorized(error)) checkSession();
    }
  }

  return (
    <Section title={copy.dashboard.nav.overlay}>
      <Panel className={styles.group}>
        <h2 className={styles.heading}>{text.urlTitle}</h2>
        <p className={styles.muted}>{text.urlHelp}</p>
        <div className={styles.urlRow}>
          <label htmlFor={`${id}-url`} className={styles.srOnly}>
            {text.urlLabel}
          </label>
          {shown ? (
            <input
              id={`${id}-url`}
              className={styles.url}
              value={me.overlayUrl}
              readOnly
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
            />
          ) : (
            <output id={`${id}-url`} className={`${styles.url} ${styles.masked}`}>
              {text.hidden}
            </output>
          )}
          <Button variant="secondary" aria-pressed={shown} onClick={() => setShown(!shown)}>
            {shown ? text.hide : text.show}
          </Button>
          <Button onClick={() => void copyUrl()}>
            {copyState === 'copied' ? text.copied : text.copy}
          </Button>
        </div>
        {copyState === 'failed' && (
          <p role="alert" className={styles.error}>
            {text.copyFailed}
          </p>
        )}
      </Panel>

      <Panel className={styles.group}>
        <h2 className={styles.heading}>{text.stepsTitle}</h2>
        <ol className={styles.steps}>
          {text.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className={styles.note}>{text.keepOpen}</p>
      </Panel>

      <Panel className={styles.group}>
        <h2 className={styles.heading}>{text.regenerateTitle}</h2>
        <p className={styles.muted}>{text.regenerateHelp}</p>
        {regenerate === 'confirming' || regenerate === 'busy' ? (
          <div role="alertdialog" aria-labelledby={`${id}-confirm`} className={styles.confirm}>
            <p id={`${id}-confirm`} className={styles.confirmText}>
              {text.confirm}
            </p>
            <div className={styles.actions}>
              <Button
                ref={confirmRef}
                variant="danger"
                disabled={regenerate === 'busy'}
                onClick={() => void rotate()}
              >
                {text.confirmYes}
              </Button>
              <Button
                variant="secondary"
                disabled={regenerate === 'busy'}
                onClick={() => setRegenerate('idle')}
              >
                {text.confirmNo}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.actions}>
            <Button variant="danger" onClick={() => setRegenerate('confirming')}>
              {text.regenerate}
            </Button>
          </div>
        )}
        {regenerate === 'done' && (
          <p role="status" className={styles.done}>
            {text.regenerated}
          </p>
        )}
        {regenerate === 'failed' && (
          <p role="alert" className={styles.error}>
            {text.regenerateFailed}
          </p>
        )}
      </Panel>
    </Section>
  );
}
