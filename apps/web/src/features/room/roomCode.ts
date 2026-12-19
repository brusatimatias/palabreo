import { ROOM_CODE_LENGTH } from '@palabreo/shared';

const HALF = ROOM_CODE_LENGTH / 2;

/**
 * What the code field shows while typing (§13.2): uppercase, the dash after the fourth
 * character, nothing past the eighth. A pasted link is left alone; `parseRoomCode` reads it.
 */
export function typedRoomCode(input: string): string {
  if (input.includes('/')) return input;
  const chars = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, ROOM_CODE_LENGTH);
  return chars.length > HALF ? `${chars.slice(0, HALF)}-${chars.slice(HALF)}` : chars;
}
