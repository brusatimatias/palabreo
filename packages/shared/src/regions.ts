// Dictionary regions and selectable profiles (§6.2).
import { z } from 'zod';

/**
 * One bit per country, in this order: bit N is REGION_CODES[N].
 * The bitmask is stored in `words.regions` and `boards.answers`, so this list is
 * append-only: never reorder or remove an entry, or every stored mask changes meaning.
 */
export const REGION_CODES = [
  'es_ES',
  'es_AR',
  'es_BO',
  'es_CL',
  'es_CO',
  'es_CR',
  'es_CU',
  'es_DO',
  'es_EC',
  'es_GT',
  'es_HN',
  'es_MX',
  'es_NI',
  'es_PA',
  'es_PE',
  'es_PR',
  'es_PY',
  'es_SV',
  'es_US',
  'es_UY',
  'es_VE',
] as const;

export type RegionCode = (typeof REGION_CODES)[number];

export const regionCodeSchema = z.enum(REGION_CODES);

export const REGION_NAMES: Readonly<Record<RegionCode, string>> = {
  es_ES: 'España',
  es_AR: 'Argentina',
  es_BO: 'Bolivia',
  es_CL: 'Chile',
  es_CO: 'Colombia',
  es_CR: 'Costa Rica',
  es_CU: 'Cuba',
  es_DO: 'República Dominicana',
  es_EC: 'Ecuador',
  es_GT: 'Guatemala',
  es_HN: 'Honduras',
  es_MX: 'México',
  es_NI: 'Nicaragua',
  es_PA: 'Panamá',
  es_PE: 'Perú',
  es_PR: 'Puerto Rico',
  es_PY: 'Paraguay',
  es_SV: 'El Salvador',
  es_US: 'Estados Unidos',
  es_UY: 'Uruguay',
  es_VE: 'Venezuela',
};

/** Bit of one country. */
export function regionBit(code: RegionCode): number {
  return 1 << REGION_CODES.indexOf(code);
}

/** Bitmask with the bits of the given countries. */
export function regionsMask(codes: Iterable<RegionCode>): number {
  let mask = 0;
  for (const code of codes) mask |= regionBit(code);
  return mask;
}

/** Every country bit set. */
export const ALL_REGIONS_MASK = regionsMask(REGION_CODES);

/** Countries whose bit is set in a mask, in bit order. */
export function regionCodesInMask(mask: number): RegionCode[] {
  return REGION_CODES.filter((code) => (mask & regionBit(code)) !== 0);
}

const NAMED_PROFILE_IDS = ['general', 'todo', 'rioplatense', 'espana', 'mexico'] as const;

/** Values of `settings.dictionary_region`: the named profiles plus every single country. */
export const REGION_PROFILE_IDS = [...NAMED_PROFILE_IDS, ...REGION_CODES] as const;

export type RegionProfileId = (typeof REGION_PROFILE_IDS)[number];

export const regionProfileIdSchema = z.enum(REGION_PROFILE_IDS);

export const DEFAULT_REGION_PROFILE: RegionProfileId = 'general';

export type RegionProfile = {
  id: RegionProfileId;
  /** Name shown in the selector and in the overlay's region badge. */
  label: string;
  /** Help line shown under the option in the selector. */
  help: string;
  /** Named profiles come first in the selector, then the countries (§7.9). */
  kind: 'profile' | 'country';
  mask: number;
  /** Valid only in every region of the mask (intersection) instead of any (union). */
  requiresAll: boolean;
};

const NAMED_PROFILES: readonly RegionProfile[] = [
  {
    id: 'general',
    label: 'General',
    help: 'Solo palabras que se usan en todos los países',
    kind: 'profile',
    mask: ALL_REGIONS_MASK,
    requiresAll: true,
  },
  {
    id: 'todo',
    label: 'Todo el español',
    help: 'Palabras que se usan en al menos un país',
    kind: 'profile',
    mask: ALL_REGIONS_MASK,
    requiresAll: false,
  },
  {
    id: 'rioplatense',
    label: 'Rioplatense',
    help: 'Palabras que se usan en Argentina o Uruguay',
    kind: 'profile',
    mask: regionsMask(['es_AR', 'es_UY']),
    requiresAll: false,
  },
  {
    id: 'espana',
    label: 'España',
    help: 'Palabras que se usan en España',
    kind: 'profile',
    mask: regionBit('es_ES'),
    requiresAll: false,
  },
  {
    id: 'mexico',
    label: 'México',
    help: 'Palabras que se usan en México',
    kind: 'profile',
    mask: regionBit('es_MX'),
    requiresAll: false,
  },
];

const COUNTRY_PROFILES: readonly RegionProfile[] = REGION_CODES.map((code) => ({
  id: code,
  label: REGION_NAMES[code],
  help: `Palabras que se usan en ${REGION_NAMES[code]}`,
  kind: 'country' as const,
  mask: regionBit(code),
  requiresAll: false,
})).sort((a, b) => a.label.localeCompare(b.label, 'es'));

/** Countries already offered as a named profile (`espana`, `mexico`): hidden from the selector. */
const COUNTRIES_SHOWN_AS_PROFILE: readonly RegionProfileId[] = ['es_ES', 'es_MX'];

/**
 * Selector options: named profiles first, then countries alphabetically (§7.9), without the
 * countries that duplicate a named profile. Their ids stay valid (see getRegionProfile).
 */
export const REGION_PROFILES: readonly RegionProfile[] = [
  ...NAMED_PROFILES,
  ...COUNTRY_PROFILES.filter((profile) => !COUNTRIES_SHOWN_AS_PROFILE.includes(profile.id)),
];

const PROFILES_BY_ID = new Map(
  [...NAMED_PROFILES, ...COUNTRY_PROFILES].map((profile) => [profile.id, profile]),
);

export function getRegionProfile(id: RegionProfileId): RegionProfile {
  const profile = PROFILES_BY_ID.get(id);
  if (!profile) throw new Error(`Unknown region profile "${id}"`);
  return profile;
}

/**
 * Whether a word with the given region bitmask is valid for a profile:
 * `(regions & mask) != 0`, except `general`, which requires every bit.
 */
export function matchesProfile(regions: number, profileId: RegionProfileId): boolean {
  const { mask, requiresAll } = getRegionProfile(profileId);
  return requiresAll ? (regions & mask) === mask : (regions & mask) !== 0;
}
