import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsPatchSchema, settingsSchema } from '../src/index';

describe('settingsSchema', () => {
  it('accepts the defaults from §6.1', () => {
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual({
      roundSeconds: 120,
      goalPercent: 60,
      lockSeconds: 15,
      dictionaryRegion: 'general',
      soundEnabled: true,
    });
  });

  it.each([
    ['roundSeconds', 60, 300],
    ['goalPercent', 30, 100],
    ['lockSeconds', 0, 60],
  ] as const)('enforces the %s range %i–%i', (field, min, max) => {
    const withValue = (value: number) => ({ ...DEFAULT_SETTINGS, [field]: value });
    expect(settingsSchema.safeParse(withValue(min)).success).toBe(true);
    expect(settingsSchema.safeParse(withValue(max)).success).toBe(true);
    expect(settingsSchema.safeParse(withValue(min - 1)).success).toBe(false);
    expect(settingsSchema.safeParse(withValue(max + 1)).success).toBe(false);
    expect(settingsSchema.safeParse(withValue(min + 0.5)).success).toBe(false);
  });

  it('rejects unknown regions and fields', () => {
    expect(
      settingsSchema.safeParse({ ...DEFAULT_SETTINGS, dictionaryRegion: 'es_XX' }).success,
    ).toBe(false);
    // The overlay layout is gone (§7.13): an old client sending it is refused, not ignored.
    expect(settingsSchema.safeParse({ ...DEFAULT_SETTINGS, overlayLayout: 'full' }).success).toBe(
      false,
    );
  });
});

describe('settingsPatchSchema', () => {
  it('accepts any subset of fields', () => {
    expect(settingsPatchSchema.parse({})).toEqual({});
    expect(settingsPatchSchema.parse({ lockSeconds: 0, dictionaryRegion: 'es_AR' })).toEqual({
      lockSeconds: 0,
      dictionaryRegion: 'es_AR',
    });
  });

  it('does not fill in defaults', () => {
    expect(settingsPatchSchema.parse({ soundEnabled: false })).toEqual({ soundEnabled: false });
  });

  it('rejects unknown fields and out-of-range values', () => {
    expect(settingsPatchSchema.safeParse({ streamerId: 'x' }).success).toBe(false);
    expect(settingsPatchSchema.safeParse({ goalPercent: 120 }).success).toBe(false);
  });
});
