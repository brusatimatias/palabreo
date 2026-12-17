import { DEFAULT_SETTINGS, SETTINGS_LOCKED_ERROR, type Settings } from '@palabreo/shared';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { SettingsSection } from '../../src/features/dashboard/SettingsSection';
import { initialDashboardState } from '../../src/features/dashboard/state';
import { initialOverlayState } from '../../src/features/overlay/state';
import {
  bodyOf,
  dashboardContext,
  jsonResponse,
  mockFetch,
  renderSection,
  sentBodies,
} from './render';

const text = copy.dashboard.settings;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A settings server: GET returns the stored settings, PATCH merges the body into them. */
function settingsServer(initial: Settings = { ...DEFAULT_SETTINGS }) {
  let stored = initial;
  return mockFetch((url, init) => {
    if (url !== '/api/settings') return jsonResponse({ error: 'NOT_FOUND' }, 404);
    if (init?.method === 'PATCH') {
      stored = { ...stored, ...(bodyOf(init) as Partial<Settings>) };
    }
    return jsonResponse(stored);
  });
}

const slider = (name: string) => screen.getByRole('slider', { name });
const region = () => screen.getByRole('combobox', { name: text.region });

describe('SettingsSection', () => {
  it('shows the saved settings', async () => {
    settingsServer({ ...DEFAULT_SETTINGS, goalPercent: 70, dictionaryRegion: 'rioplatense' });
    renderSection(<SettingsSection />);

    expect(await screen.findByRole('slider', { name: text.goalPercent })).toHaveProperty(
      'value',
      '70',
    );
    expect(screen.getByText(text.goalPercentValue(70))).toBeTruthy();
    expect(region()).toHaveProperty('value', 'rioplatense');
    expect(screen.getByText('Palabras que se usan en Argentina o Uruguay')).toBeTruthy();
  });

  it('lists the region profiles before the countries', async () => {
    settingsServer();
    renderSection(<SettingsSection />);
    const groups = (await screen.findByRole('combobox', { name: text.region })).querySelectorAll(
      'optgroup',
    );
    expect([...groups].map((group) => group.label)).toEqual([
      text.regionProfiles,
      text.regionCountries,
    ]);
    expect(groups[0]?.querySelectorAll('option')).toHaveLength(5);
  });

  it('saves changes by itself, merged in one request after a pause', async () => {
    const fetchMock = settingsServer();
    renderSection(<SettingsSection />);
    await screen.findByRole('slider', { name: text.goalPercent });

    fireEvent.change(slider(text.goalPercent), { target: { value: '65' } });
    fireEvent.change(slider(text.goalPercent), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('radio', { name: /Compacto/ }));
    // On screen at once, before the save.
    expect(screen.getByText(text.goalPercentValue(80))).toBeTruthy();
    expect(screen.getByText(text.status.saving)).toBeTruthy();

    await screen.findByText(text.status.saved, undefined, { timeout: 2000 });
    expect(sentBodies(fetchMock, '/api/settings', 'PATCH')).toEqual([
      { goalPercent: 80, overlayLayout: 'compact' },
    ]);
  });

  it('locks region and round length while a game runs', async () => {
    settingsServer();
    const context = dashboardContext({
      game: {
        ...initialDashboardState,
        game: { ...initialOverlayState, synced: true, phase: 'paused' },
      },
    });
    renderSection(<SettingsSection />, context);

    await screen.findByRole('slider', { name: text.goalPercent });
    expect(slider(text.roundSeconds)).toHaveProperty('disabled', true);
    expect(region()).toHaveProperty('disabled', true);
    expect(slider(text.goalPercent)).toHaveProperty('disabled', false);
    expect(screen.getAllByText(text.nextGame)).toHaveLength(2);
  });

  it('puts locked fields back when a game started before the save', async () => {
    const stored = { ...DEFAULT_SETTINGS };
    mockFetch((_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse({ error: SETTINGS_LOCKED_ERROR }, 409)
        : jsonResponse(stored),
    );
    renderSection(<SettingsSection />);
    await screen.findByRole('slider', { name: text.goalPercent });

    fireEvent.change(region(), { target: { value: 'mexico' } });
    expect(region()).toHaveProperty('value', 'mexico');

    await screen.findByText(text.status.locked, undefined, { timeout: 2000 });
    expect(region()).toHaveProperty('value', DEFAULT_SETTINGS.dictionaryRegion);
  });

  it('still saves the other edits of a patch refused for a locked field', async () => {
    const fetchMock = mockFetch((_url, init) => {
      const body = bodyOf(init) as Partial<Settings> | undefined;
      if (init?.method === 'PATCH' && body?.dictionaryRegion) {
        return jsonResponse({ error: SETTINGS_LOCKED_ERROR }, 409);
      }
      return jsonResponse({ ...DEFAULT_SETTINGS, ...body });
    });
    renderSection(<SettingsSection />);
    await screen.findByRole('slider', { name: text.goalPercent });

    fireEvent.change(region(), { target: { value: 'mexico' } });
    fireEvent.change(slider(text.goalPercent), { target: { value: '90' } });

    await screen.findByText(text.status.locked, undefined, { timeout: 2000 });
    expect(sentBodies(fetchMock, '/api/settings', 'PATCH')).toEqual([
      { dictionaryRegion: 'mexico', goalPercent: 90 },
      { goalPercent: 90 },
    ]);
    expect(region()).toHaveProperty('value', DEFAULT_SETTINGS.dictionaryRegion);
    expect(slider(text.goalPercent)).toHaveProperty('value', '90');
  });

  it('checks the session when a save gets a 401', async () => {
    mockFetch((_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse({ error: 'UNAUTHORIZED' }, 401)
        : jsonResponse(DEFAULT_SETTINGS),
    );
    const context = renderSection(<SettingsSection />);
    await screen.findByRole('slider', { name: text.goalPercent });
    fireEvent.change(slider(text.goalPercent), { target: { value: '90' } });
    await waitFor(() => expect(context.checkSession).toHaveBeenCalled(), { timeout: 2000 });
  });

  it('keeps a failed change and retries it', async () => {
    let failing = true;
    const fetchMock = mockFetch((_url, init) => {
      if (init?.method !== 'PATCH') return jsonResponse(DEFAULT_SETTINGS);
      if (failing) return jsonResponse({ error: 'INTERNAL' }, 500);
      return jsonResponse({ ...DEFAULT_SETTINGS, lockSeconds: 0 });
    });
    renderSection(<SettingsSection />);
    await screen.findByRole('slider', { name: text.lockSeconds });

    fireEvent.change(slider(text.lockSeconds), { target: { value: '0' } });
    await screen.findByText(text.status.error, undefined, { timeout: 2000 });
    expect(screen.getByText(text.lockSecondsValue(0))).toBeTruthy();

    failing = false;
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    await screen.findByText(text.status.saved);
    expect(sentBodies(fetchMock, '/api/settings', 'PATCH')).toEqual([
      { lockSeconds: 0 },
      { lockSeconds: 0 },
    ]);
  });

  it('offers to retry when the settings cannot be loaded', async () => {
    let up = false;
    mockFetch(() => (up ? jsonResponse(DEFAULT_SETTINGS) : jsonResponse({ error: 'DOWN' }, 503)));
    renderSection(<SettingsSection />);

    await screen.findByText(text.loadFailed);
    up = true;
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    await waitFor(() =>
      expect(screen.getByRole('slider', { name: text.goalPercent })).toBeTruthy(),
    );
  });
});
