import { regionBit } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import { parseAbbreviations, readAbbreviations } from '../src/abbreviations';
import { addRegionWords, excludeForms, type WordCollection } from '../src/words';

describe('parseAbbreviations', () => {
  it('reads one form per line, skipping blanks and comments', () => {
    expect(parseAbbreviations('# list\npág\n\nnúm  # number\n')).toEqual(['pág', 'núm']);
  });

  it('rejects an invalid line, naming it', () => {
    expect(() => parseAbbreviations('pág\npág.')).toThrow('abbreviations.txt:2');
  });

  it('parses the real list, which keeps words that are also real ones out', async () => {
    const forms = await readAbbreviations();
    expect(forms).toContain('pág');
    expect(forms).toContain('etc');
    for (const word of ['mar', 'ene', 'dom', 'des']) expect(forms).not.toContain(word);
  });
});

describe('excludeForms', () => {
  it('drops words left without forms and keeps the others', () => {
    const collection: WordCollection = new Map();
    addRegionWords(collection, 'es_AR', ['pág', 'páginas', 'etc', 'casa']);

    expect(excludeForms(collection, ['pág', 'etc', 'nada'])).toBe(2);
    expect([...collection.keys()].sort()).toEqual(['casa', 'paginas']);
  });

  it('removes only the excluded form when the word has others', () => {
    const collection: WordCollection = new Map();
    addRegionWords(collection, 'es_ES', ['dir', 'dír']);

    expect(excludeForms(collection, ['dir'])).toBe(0);
    expect(collection.get('dir')).toEqual({ regions: regionBit('es_ES'), forms: new Set(['dír']) });
  });
});
