import { regionBit } from '@palabreo/shared';
import { describe, expect, it } from 'vitest';
import { acceptForm, addRegionWords, type WordCollection } from '../src/words';

describe('acceptForm', () => {
  it.each(['sol', 'casa', 'canción', 'pingüino', 'ñandú', 'querés', 'ordenador'])(
    'accepts "%s"',
    (word) => {
      expect(acceptForm(word)).toBe(word);
    },
  );

  it.each([
    ['proper noun', 'Madrid'],
    ['acronym', 'ONU'],
    ['too short', 'ya'],
    ['too long (10 letters)', 'ordenadora'],
    ['hyphen', 'e-mail'],
    ['apostrophe', "o'clock"],
    ['digit', 'mp3'],
    ['letter outside Spanish', 'kaçak'],
    ['grave accent', 't\u00e0bano'],
  ])('rejects a %s: "%s"', (_case, word) => {
    expect(acceptForm(word)).toBeNull();
  });

  it('composes the form, so an accented letter counts once', () => {
    // "canción" with a decomposed ó is 8 code points but 7 letters.
    expect(acceptForm('cancio\u0301n')).toBe('canción');
    // "pingüinos" with a decomposed ü is 9 letters: still within the limit.
    expect(acceptForm('pingu\u0308inos')).toBe('pingüinos');
  });
});

describe('addRegionWords', () => {
  it('merges forms by normalized word and ORs the region bits', () => {
    const collection: WordCollection = new Map();
    expect(addRegionWords(collection, 'es_ES', ['papá', 'papa', 'Madrid'])).toBe(2);
    expect(addRegionWords(collection, 'es_AR', ['papá', 'che', 'ya'])).toBe(2);

    expect(collection.get('papa')).toEqual({
      regions: regionBit('es_ES') | regionBit('es_AR'),
      forms: new Set(['papá', 'papa']),
    });
    expect(collection.get('che')).toEqual({ regions: regionBit('es_AR'), forms: new Set(['che']) });
    expect(collection.has('madrid')).toBe(false);
    expect(collection.has('ya')).toBe(false);
  });

  it('counts repeated forms each time but stores them once', () => {
    const collection: WordCollection = new Map();
    expect(addRegionWords(collection, 'es_MX', ['casa', 'casa'])).toBe(2);
    expect(collection.get('casa')?.forms.size).toBe(1);
  });
});
