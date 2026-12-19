import {
  isRunningPhase,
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
import { type SettingsSource, streamerSettings, useSettings } from './useSettings';

const text = copy.dashboard.settings;

/** Named profiles first, then countries, each group in `REGION_PROFILES` order (§7.9). */
const PROFILES = REGION_PROFILES.filter((profile) => profile.kind === 'profile');
const COUNTRIES = REGION_PROFILES.filter((profile) => profile.kind === 'country');

/** "Configuración" of the streamer's game page (§7.9, §7.13), sound included. */
export function SettingsSection() {
  const { game, checkSession } = useDashboard();
  return (
    <SettingsPanel
      running={game.game.synced && isRunningPhase(game.game.phase)}
      onUnauthorized={checkSession}
      source={streamerSettings}
      withSound
    />
  );
}

export type SettingsPanelProps = {
  /** A game under way: region and round length are locked (§7.9). */
  running: boolean;
  onUnauthorized: () => void;
  /** Where the settings live; it must keep its identity across renders. */
  source: SettingsSource;
  /** The sound setting: the streamer's page only; in a room it's each device's (§13.6). */
  withSound: boolean;
};

/**
 * "Configuración" (§7.9, §7.13): every change is saved by itself. Region and round length are
 * locked while a game runs; they apply from the next one. The streamer's page and a room's host
 * share it.
 */
export function SettingsPanel({ running, onUnauthorized, source, withSound }: SettingsPanelProps) {
  const { settings, loadFailed, status, change, retry } = useSettings(onUnauthorized, source);
  const id = useId();

  if (!settings) {
    return (
      <Section title={copy.dashboard.sections.settings}>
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
    <Section title={copy.dashboard.sections.settings} aside={saveStatus}>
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

      {withSound && (
        <Panel className={styles.group}>
          <h2 className={styles.heading}>{text.soundTitle}</h2>
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(event) => change({ soundEnabled: event.target.checked })}
            />
            <span className={styles.choiceLabel}>{text.sound}</span>
          </label>
        </Panel>
      )}
    </Section>
  );
}
