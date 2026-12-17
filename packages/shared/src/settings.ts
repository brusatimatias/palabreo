// Streamer settings (§2, §6.1, §7.9): ranges, defaults and validation.
import { z } from 'zod';
import { DEFAULT_REGION_PROFILE, regionProfileIdSchema } from './regions';

export const SETTINGS_LIMITS = {
  roundSeconds: { min: 60, max: 300 },
  goalPercent: { min: 30, max: 100 },
  /** 0 disables locks. */
  lockSeconds: { min: 0, max: 60 },
} as const;

export const OVERLAY_LAYOUTS = ['full', 'compact'] as const;

export const overlayLayoutSchema = z.enum(OVERLAY_LAYOUTS);

export type OverlayLayout = z.infer<typeof overlayLayoutSchema>;

const intInRange = ({ min, max }: { min: number; max: number }) =>
  z.number().int().min(min).max(max);

/** Complete settings. No defaults here: use DEFAULT_SETTINGS. */
export const settingsSchema = z.strictObject({
  roundSeconds: intInRange(SETTINGS_LIMITS.roundSeconds),
  goalPercent: intInRange(SETTINGS_LIMITS.goalPercent),
  lockSeconds: intInRange(SETTINGS_LIMITS.lockSeconds),
  dictionaryRegion: regionProfileIdSchema,
  overlayLayout: overlayLayoutSchema,
  soundEnabled: z.boolean(),
});

export type Settings = z.infer<typeof settingsSchema>;

/** Body of `PATCH /api/settings`: any subset of the fields, nothing unknown. */
export const settingsPatchSchema = settingsSchema.partial();

export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/**
 * Fields that can't change while a round is in progress; they apply from the next game (§7.9).
 */
export const ROUND_LOCKED_SETTINGS = [
  'roundSeconds',
  'dictionaryRegion',
] as const satisfies readonly (keyof Settings)[];

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  roundSeconds: 120,
  goalPercent: 60,
  lockSeconds: 15,
  dictionaryRegion: DEFAULT_REGION_PROFILE,
  overlayLayout: 'full',
  soundEnabled: true,
});
