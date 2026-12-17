// End to end over a mini dictionary with 3 regions (§10): Hunspell expansion → filters →
// union with bitmasks → frequency threshold → whitelists → display → report.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { regionBit, type RegionCode } from '@palabreo/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { collectRegionWords } from '../src/expand';
import { parseFrequencyList, type FrequencyTable } from '../src/frequency';
import { toCopyLine } from '../src/load';
import { buildReport } from '../src/report';
import { selectWords, type WordRecord } from '../src/select';
import type { WordCollection } from '../src/words';

const fixture = (name: string) =>
  fileURLToPath(new URL(`./fixtures/hunspell/${name}`, import.meta.url));

const REGIONS: RegionCode[] = ['es_ES', 'es_AR', 'es_MX'];
const ES = regionBit('es_ES');
const AR = regionBit('es_AR');
const MX = regionBit('es_MX');

let collection: WordCollection;
let frequencies: FrequencyTable;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  collection = await collectRegionWords(
    REGIONS.map((region) => ({
      region,
      aff: fixture('common.aff'),
      dic: fixture(`${region}.dic`),
    })),
  );
  frequencies = parseFrequencyList(await readFile(fixture('frequency.txt'), 'utf8'));
});

describe('expansion and union', () => {
  it('expands the affix rules', () => {
    expect(collection.get('casas')?.forms).toEqual(new Set(['casas']));
    expect(collection.get('papas')?.forms).toEqual(new Set(['papás', 'papas']));
  });

  it('sets one bit per region where a word appears', () => {
    expect(collection.get('casa')?.regions).toBe(ES | AR | MX);
    expect(collection.get('vosotros')?.regions).toBe(ES);
    expect(collection.get('queres')?.regions).toBe(AR);
    expect(collection.get('ahorita')?.regions).toBe(MX);
  });

  it('merges accented and plain forms into one word', () => {
    // papá in ES and AR, papa in ES and MX.
    expect(collection.get('papa')).toEqual({
      regions: ES | AR | MX,
      forms: new Set(['papá', 'papa']),
    });
  });

  it('drops proper nouns, acronyms, bad characters and lengths outside 3–9', () => {
    for (const word of ['madrid', 'onu', 'buenos', 'email', 'ya', 'computadora', 'ordenadores']) {
      expect(collection.has(word), word).toBe(false);
    }
    expect(collection.get('che')?.regions).toBe(AR); // exactly 3 letters
    expect(collection.get('ordenador')?.regions).toBe(ES); // exactly 9 letters
  });
});

describe('selectWords', () => {
  const byWord = (records: WordRecord[]) =>
    new Map(records.map((record) => [record.normalized, record]));

  it('keeps only words at or above the frequency threshold', () => {
    const words = byWord(selectWords(collection, frequencies, [], 25));
    expect([...words.keys()]).toEqual([
      'cancion',
      'casa',
      'casas',
      'che',
      'ordenador',
      'papa',
      'queres',
      'vosotros',
    ]);
    expect(words.has('ahorita')).toBe(false); // 5
    expect(words.has('papas')).toBe(false); // 0
  });

  it('uses the added frequency of all forms and the most frequent display', () => {
    const words = byWord(selectWords(collection, frequencies, [], 25));
    expect(words.get('papa')).toEqual({
      normalized: 'papa',
      display: 'papá',
      regions: ES | AR | MX,
      frequency: 1050,
    });
    expect(words.get('cancion')).toMatchObject({ display: 'canción', frequency: 450 });
  });

  it('keeps a whitelisted word below the threshold with only its whitelisted region', () => {
    const words = byWord(
      selectWords(collection, frequencies, [{ region: 'es_MX', forms: ['ahorita'] }], 25),
    );
    expect(words.get('ahorita')).toEqual({
      normalized: 'ahorita',
      display: 'ahorita',
      regions: MX,
      frequency: 5,
    });
  });

  it('adds a whitelisted word that the dictionary lacks', () => {
    const words = byWord(
      selectWords(collection, frequencies, [{ region: 'es_AR', forms: ['pibe'] }], 25),
    );
    expect(words.get('pibe')).toEqual({
      normalized: 'pibe',
      display: 'pibe',
      regions: AR,
      frequency: 0,
    });
  });

  it("adds the whitelist's region to a word that already passes", () => {
    const words = byWord(
      selectWords(collection, frequencies, [{ region: 'es_ES', forms: ['che'] }], 25),
    );
    expect(words.get('che')?.regions).toBe(AR | ES);
  });

  it('refuses to COPY a value that would need escaping', () => {
    const word = { normalized: 'bad', display: 'ba\td', regions: 1, frequency: 0 };
    expect(() => toCopyLine(word)).toThrow('escaped');
  });

  it('returns rows sorted by normalized word, ready to COPY', () => {
    const records = selectWords(collection, frequencies, [], 0);
    const keys = records.map((record) => record.normalized);
    expect(keys).toEqual([...keys].sort());
    expect(toCopyLine(records[0]!)).toMatch(/^[a-zñ]+\t\S+\t\d+\t\d+\n$/);
  });
});

describe('buildReport', () => {
  it('counts words by profile, country and length', () => {
    const report = buildReport(selectWords(collection, frequencies, [], 25));
    expect(report).toContain('Words: 8');
    // General requires all 21 regions, which the fixture doesn't have.
    expect(report).toContain('  General: 0');
    expect(report).toContain('  Rioplatense: 6');
    expect(report).toContain('  es_ES España: 6');
    expect(report).toContain('  es_MX México: 4');
    expect(report).toContain('  3: 1');
    expect(report).toContain('  9: 1');
  });
});
