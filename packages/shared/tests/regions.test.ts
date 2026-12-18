import { describe, expect, it } from 'vitest';
import {
  ALL_REGIONS_MASK,
  REGION_CODES,
  REGION_PROFILE_IDS,
  REGION_PROFILES,
  getRegionProfile,
  matchesProfile,
  regionBit,
  regionCodesInMask,
  regionProfileIdSchema,
  regionsMask,
} from '../src/index';

describe('region bits', () => {
  it('has one bit per country, in the stored order', () => {
    expect(REGION_CODES).toHaveLength(21);
    expect(regionBit('es_ES')).toBe(1);
    expect(regionBit('es_AR')).toBe(2);
    expect(regionBit('es_VE')).toBe(1 << 20);
  });

  it('builds and reads masks', () => {
    const mask = regionsMask(['es_UY', 'es_AR']);
    expect(mask).toBe(regionBit('es_AR') | regionBit('es_UY'));
    expect(regionCodesInMask(mask)).toEqual(['es_AR', 'es_UY']);
    expect(regionCodesInMask(ALL_REGIONS_MASK)).toEqual([...REGION_CODES]);
    expect(regionsMask([])).toBe(0);
  });
});

describe('matchesProfile', () => {
  const everywhere = ALL_REGIONS_MASK;
  const rioplatenseOnly = regionsMask(['es_AR', 'es_UY']);
  const argentinaOnly = regionBit('es_AR');
  const spainOnly = regionBit('es_ES');
  const allButCuba = ALL_REGIONS_MASK & ~regionBit('es_CU');

  it('general requires every region', () => {
    expect(matchesProfile(everywhere, 'general')).toBe(true);
    expect(matchesProfile(allButCuba, 'general')).toBe(false);
    expect(matchesProfile(argentinaOnly, 'general')).toBe(false);
  });

  it('todo accepts any region', () => {
    expect(matchesProfile(spainOnly, 'todo')).toBe(true);
    expect(matchesProfile(argentinaOnly, 'todo')).toBe(true);
    expect(matchesProfile(0, 'todo')).toBe(false);
  });

  it('rioplatense accepts Argentina or Uruguay', () => {
    expect(matchesProfile(argentinaOnly, 'rioplatense')).toBe(true);
    expect(matchesProfile(regionBit('es_UY'), 'rioplatense')).toBe(true);
    expect(matchesProfile(rioplatenseOnly, 'rioplatense')).toBe(true);
    expect(matchesProfile(spainOnly, 'rioplatense')).toBe(false);
  });

  it('espana and mexico match their country', () => {
    expect(matchesProfile(spainOnly, 'espana')).toBe(true);
    expect(matchesProfile(argentinaOnly, 'espana')).toBe(false);
    expect(matchesProfile(regionBit('es_MX'), 'mexico')).toBe(true);
    expect(matchesProfile(spainOnly, 'mexico')).toBe(false);
  });

  it('a country profile matches only its bit', () => {
    expect(matchesProfile(regionBit('es_CL'), 'es_CL')).toBe(true);
    expect(matchesProfile(rioplatenseOnly, 'es_CL')).toBe(false);
  });

  it('a voseo form is valid in Rioplatense and not in Spain (§11.5)', () => {
    const queres = rioplatenseOnly;
    expect(matchesProfile(queres, 'rioplatense')).toBe(true);
    expect(matchesProfile(queres, 'espana')).toBe(false);
  });
});

describe('REGION_PROFILES', () => {
  it('resolves every id, including the hidden duplicate countries', () => {
    for (const id of REGION_PROFILE_IDS) expect(getRegionProfile(id).id).toBe(id);
    expect(getRegionProfile('es_ES').mask).toBe(getRegionProfile('espana').mask);
    expect(getRegionProfile('es_MX').mask).toBe(getRegionProfile('mexico').mask);
  });

  it('lists every id once except the countries already offered as a profile', () => {
    const listed = REGION_PROFILES.map((profile) => profile.id);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed).not.toContain('es_ES');
    expect(listed).not.toContain('es_MX');
    expect(listed.sort()).toEqual(
      REGION_PROFILE_IDS.filter((id) => id !== 'es_ES' && id !== 'es_MX').sort(),
    );
  });

  it('has no two options with the same label', () => {
    const labels = REGION_PROFILES.map((profile) => profile.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('lists named profiles first, then countries alphabetically', () => {
    const ids = REGION_PROFILES.map((profile) => profile.id);
    expect(ids.slice(0, 5)).toEqual(['general', 'todo', 'rioplatense', 'espana', 'mexico']);
    const countryLabels = REGION_PROFILES.slice(5).map((profile) => profile.label);
    expect(countryLabels).toEqual([...countryLabels].sort((a, b) => a.localeCompare(b, 'es')));
    expect(countryLabels[0]).toBe('Argentina');
  });

  it('marks the named profiles and the countries, each group together', () => {
    const kinds = REGION_PROFILES.map((profile) => profile.kind);
    expect(kinds.slice(0, 5)).toEqual(Array(5).fill('profile'));
    expect(kinds.slice(5).every((kind) => kind === 'country')).toBe(true);
  });

  it('gives every profile a label and a help line', () => {
    for (const profile of REGION_PROFILES) {
      expect(profile.label).not.toBe('');
      expect(profile.help).not.toBe('');
    }
  });

  it('validates profile ids', () => {
    expect(regionProfileIdSchema.safeParse('rioplatense').success).toBe(true);
    expect(regionProfileIdSchema.safeParse('es_AR').success).toBe(true);
    expect(regionProfileIdSchema.safeParse('es_XX').success).toBe(false);
  });
});
