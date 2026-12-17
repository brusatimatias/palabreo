import {
  isRunningPhase,
  OVERLAY_LAYOUTS,
  REGION_PROFILES,
  type RegionProfileId,
  SETTINGS_LIMITS,
} from '@palabreo/shared';
import { useId } from 'react';
import { copy } from '../../copy';
import { Button } from '../../design/Button';
import { cx } from '../../design/cx';
import { Panel } from '../../design/Panel';
import { useDashboard } from './context';
import { Section } from './Section';
import { SettingSlider } from './SettingSlider';
import styles from './SettingsSection.module.css';
import { useSettings } from './useSettings';

const text = copy.dashboard.settings;

/** Named profiles first, then countries, each group in `REGION_PROFILES` order (§7.9). */
const PROFILES = REGION_PROFILES.filter((profile) => profile.kind === 'profile');
const COUNTRIES = REGION_PROFILES.filter((profile) => profile.kind === 'country');

/**
 * "Configuración" (§7.9): every change is saved by itself. Region and round length are locked
 * while a game runs; they apply from the next one.
 */
export function SettingsSection() {
  const { game, checkSession } = useDashboard();
  const { settings, loadFailed, status, change, retry } = useSettings(checkSession);
  const id = useId();
  const running = game.game.synced && isRunningPhase(game.game.phase);

  if (!settings) {
    return (
      <Section title={copy.dashboard.nav.settings}>
        {loadFailed ? (
          <div className={styles.failed}>
            <p role="alert">{text.loadFailed}</p>
            <Button variant="secondary" onClick={retry}>
              {text.retry}
            </Button>
          </div>
        ) : (
          <p role="status" className={styles.muted}>
            {copy.dashboard.connecting}
          </p>
        )}
      </Section>
    );
  }

  const region = REGION_PROFILES.find((profile) => profile.id === settings.dictionaryRegion);

  const saveStatus = (
    <div className={styles.statusRow}>
      <p
        role="status"
        className={cx(
          styles.status,
          (status === 'error' || status === 'locked') && styles.problem,
          status === 'saved' && styles.saved,
        )}
      >
        {text.status[status]}
      </p>
      {status === 'error' && (
        <Button variant="secondary" onClick={retry}>
          {text.retry}
        </Button>
      )}
    </div>
  );

  return (
    <Section title={copy.dashboard.nav.settings} aside={saveStatus}>
      <Panel className={styles.group}>
        <h2 className={styles.heading}>{text.round}</h2>
        <SettingSlider
          label={text.roundSeconds}
          value={settings.roundSeconds}
          {...SETTINGS_LIMITS.roundSeconds}
          step={15}
          format={text.roundSecondsValue}
          help={running ? text.nextGame : undefined}
          disabled={running}
          onChange={(roundSeconds) => change({ roundSeconds })}
        />
        <SettingSlider
          label={text.goalPercent}
          value={settings.goalPercent}
          {...SETTINGS_LIMITS.goalPercent}
          step={5}
          format={text.goalPercentValue}
          onChange={(goalPercent) => change({ goalPercent })}
        />
        <SettingSlider
          label={text.lockSeconds}
          value={settings.lockSeconds}
          {...SETTINGS_LIMITS.lockSeconds}
          step={5}
          format={text.lockSecondsValue}
          help={text.lockSecondsHelp}
          onChange={(lockSeconds) => change({ lockSeconds })}
        />
      </Panel>

      <Panel className={styles.group}>
        <label htmlFor={`${id}-region`} className={styles.heading}>
          {text.region}
        </label>
        <select
          id={`${id}-region`}
          className={styles.select}
          value={settings.dictionaryRegion}
          disabled={running}
          aria-describedby={`${id}-region-help`}
          onChange={(event) => change({ dictionaryRegion: event.target.value as RegionProfileId })}
        >
          <optgroup label={text.regionProfiles}>
            {PROFILES.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.label}
              </option>
            ))}
          </optgroup>
          <optgroup label={text.regionCountries}>
            {COUNTRIES.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.label}
              </option>
            ))}
          </optgroup>
        </select>
        <p id={`${id}-region-help`} className={styles.muted}>
          {running ? text.nextGame : region?.help}
        </p>
      </Panel>

      <Panel className={styles.group}>
        <h2 className={styles.heading}>{text.overlay}</h2>
        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{text.layout}</legend>
          <div className={styles.choices}>
            {OVERLAY_LAYOUTS.map((layout) => (
              <label key={layout} className={styles.choice}>
                <input
                  type="radio"
                  name={`${id}-layout`}
                  value={layout}
                  checked={settings.overlayLayout === layout}
                  onChange={() => change({ overlayLayout: layout })}
                />
                <span>
                  <span className={styles.choiceLabel}>{text.layoutOptions[layout].label}</span>
                  <span className={styles.muted}>{text.layoutOptions[layout].help}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className={styles.toggle}>
          <input
            type="checkbox"
            checked={settings.soundEnabled}
            onChange={(event) => change({ soundEnabled: event.target.checked })}
          />
          <span className={styles.choiceLabel}>{text.sound}</span>
        </label>
      </Panel>
    </Section>
  );
}
