import { describe, expect, it } from 'vitest';
import { parseFrequencyList, pickDisplay } from '../src/frequency';

describe('parseFrequencyList', () => {
  const table = parseFrequencyList(
    [
      'canción 400',
      'cancion 50',
      'papá 900',
      'papá 50',
      'de 1000',
      'Madrid 30',
      'rota',
      'x 12abc',
      '',
      'sol 0',
    ].join('\n'),
  );

  it('adds up every form that normalizes to the same word', () => {
    expect(table.byNormalized.get('cancion')).toBe(450);
  });

  it('keeps exact form counts, adding repeated lines', () => {
    expect(table.byForm.get('canción')).toBe(400);
    expect(table.byForm.get('cancion')).toBe(50);
    expect(table.byForm.get('papá')).toBe(950);
  });

  it('skips forms that cannot be game words and malformed lines', () => {
    expect(table.byNormalized.has('de')).toBe(false); // too short
    expect(table.byNormalized.has('madrid')).toBe(false); // capitalized
    expect(table.byNormalized.has('rota')).toBe(false); // no count
    expect(table.byNormalized.has('sol')).toBe(false); // zero count
    expect(table.byNormalized.size).toBe(2);
  });
});

describe('pickDisplay', () => {
  const table = parseFrequencyList('papá 950\npapa 100\nmamá 10\nmama 10');

  it('picks the most frequent visible form', () => {
    expect(pickDisplay(['papa', 'papá'], table)).toBe('papá');
  });

  it('prefers the accented (spelled) form on a tie or when no form was seen', () => {
    expect(pickDisplay(['mama', 'mamá'], table)).toBe('mamá');
    expect(pickDisplay(['tenes', 'tenés'], table)).toBe('tenés');
  });

  it('falls back to alphabetical order, whatever the input order', () => {
    expect(pickDisplay(['sola', 'sol'], table)).toBe('sol');
    expect(pickDisplay(['sol', 'sola'], table)).toBe('sol');
  });

  it('needs at least one form', () => {
    expect(() => pickDisplay([], table)).toThrow();
  });
});
