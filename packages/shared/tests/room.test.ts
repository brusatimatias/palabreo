import { describe, expect, it } from 'vitest';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  formatRoomCode,
  generateRoomCode,
  parseRoomCode,
  playerNameKey,
  playerNameSchema,
  roomNameRequestSchema,
  roomSettingsPatchSchema,
} from '../src/index';

const bytes = (values: number[]) => () => Uint8Array.from(values);

describe('generateRoomCode', () => {
  it('maps the low 5 bits of each byte to the alphabet', () => {
    expect(generateRoomCode(bytes([0, 1, 31, 32, 33, 255, 10, 18]))).toBe('01Z01ZAJ');
  });

  it('draws 8 symbols of the alphabet from the random source', () => {
    const sizes: number[] = [];
    const code = generateRoomCode((size) => {
      sizes.push(size);
      return Uint8Array.from({ length: size }, (_, i) => i * 37);
    });
    expect(sizes).toEqual([ROOM_CODE_LENGTH]);
    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    for (const char of code) expect(ROOM_CODE_ALPHABET).toContain(char);
  });

  it('fails on a short random source instead of a short code', () => {
    expect(() => generateRoomCode(bytes([1, 2, 3]))).toThrow();
  });

  it('never uses I, L, O or U', () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[ILOU]/);
  });
});

describe('parseRoomCode', () => {
  it.each([
    ['K7Q2M9XD', 'K7Q2M9XD'],
    ['k7q2m9xd', 'K7Q2M9XD'],
    ['K7Q2-M9XD', 'K7Q2M9XD'],
    ['  k7q2 m9xd ', 'K7Q2M9XD'],
    // Crockford: O is 0, I and L are 1.
    ['O1L2I3OO', '01121300'],
    ['https://palabreo-app.onrender.com/sala/K7Q2M9XD', 'K7Q2M9XD'],
    ['palabreo-app.onrender.com/sala/k7q2-m9xd?ref=wsp#top', 'K7Q2M9XD'],
  ])('reads %j as %s', (input, code) => {
    expect(parseRoomCode(input)).toBe(code);
  });

  it.each(['', 'K7Q2M9X', 'K7Q2M9XDD', 'K7Q2M9XU', 'K7Q2M9X!', 'ñ7Q2M9XD', '/sala/nueva'])(
    'refuses %j',
    (input) => {
      expect(parseRoomCode(input)).toBeNull();
    },
  );
});

describe('formatRoomCode', () => {
  it('shows the code in two groups of four, which parse back', () => {
    expect(formatRoomCode('K7Q2M9XD')).toBe('K7Q2-M9XD');
    expect(parseRoomCode(formatRoomCode('K7Q2M9XD'))).toBe('K7Q2M9XD');
  });
});

describe('playerNameSchema', () => {
  it('trims and collapses spaces', () => {
    expect(playerNameSchema.parse('  Juli   Pérez ')).toBe('Juli Pérez');
  });

  it.each(['Juli', 'Ñandú', 'pingüino_3', 'J.R. Ríos', 'tomi-99', 'ab', 'a'.repeat(16)])(
    'accepts %j',
    (name) => {
      expect(playerNameSchema.safeParse(name).success).toBe(true);
    },
  );

  it.each(['a', ' a ', 'a'.repeat(17), '🙂🙂', 'juli🙂', '<b>', '---', '. .', 'Юля'])(
    'refuses %j',
    (name) => {
      expect(playerNameSchema.safeParse(name).success).toBe(false);
    },
  );

  it('composes accents first, so a decomposed name counts by its letters', () => {
    expect(playerNameSchema.parse('Jose\u0301')).toBe('José');
  });

  it('is the only field of the name request', () => {
    expect(roomNameRequestSchema.safeParse({ name: 'Juli' }).success).toBe(true);
    expect(roomNameRequestSchema.safeParse({ name: 'Juli', isHost: true }).success).toBe(false);
  });
});

describe('playerNameKey', () => {
  it('ignores case and accents', () => {
    expect(playerNameKey('JULÍ')).toBe(playerNameKey('juli'));
    expect(playerNameKey('Pingüino')).toBe(playerNameKey('pinguino'));
  });

  it('keeps ñ apart from n, and other characters apart', () => {
    expect(playerNameKey('Ñoño')).not.toBe(playerNameKey('Nono'));
    expect(playerNameKey('juli2')).not.toBe(playerNameKey('juli3'));
    expect(playerNameKey('juli pérez')).not.toBe(playerNameKey('julipérez'));
  });
});

describe('roomSettingsPatchSchema', () => {
  it('takes the streamer settings but not the sound', () => {
    expect(roomSettingsPatchSchema.safeParse({ goalPercent: 80 }).success).toBe(true);
    expect(roomSettingsPatchSchema.safeParse({ soundEnabled: false }).success).toBe(false);
    expect(roomSettingsPatchSchema.safeParse({ goalPercent: 10 }).success).toBe(false);
  });
});
