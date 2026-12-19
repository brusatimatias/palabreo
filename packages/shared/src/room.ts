// Online rooms (§13): room codes, player names and the rooms REST payloads.
import { z } from 'zod';
import { settingsPatchSchema, settingsSchema } from './settings';

/** Crockford's Base32: digits and uppercase letters without I, L, O and U (§13.2). */
export const ROOM_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const ROOM_CODE_LENGTH = 8;

/** Players per room, host included (§13.3). */
export const ROOM_MAX_PLAYERS = 20;

/** A room expires this long after its last activity (§13.7). */
export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * A new room code from a random source. 32 symbols divide 256 evenly, so taking the low 5 bits
 * of each byte keeps every symbol equally likely: 40 random bits in all.
 */
export function generateRoomCode(randomBytes: (size: number) => Uint8Array): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  if (bytes.length < ROOM_CODE_LENGTH) throw new Error('Not enough random bytes for a room code');
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[bytes[i]! & 31];
  return code;
}

/** Crockford's decoding of the characters people confuse with digits. */
const LOOKALIKES: Record<string, string> = { O: '0', I: '1', L: '1' };

const ROOM_LINK_PATTERN = /\/sala\/([^/?#\s]+)/i;

/**
 * The canonical code in what someone typed or pasted (§13.2): any case, with or without dashes
 * or spaces, O read as 0 and I/L as 1, or a whole invite link. Null when it can't be a code.
 */
export function parseRoomCode(input: string): string | null {
  const fromLink = ROOM_LINK_PATTERN.exec(input)?.[1];
  const raw = (fromLink ?? input).toUpperCase().replace(/[\s-]/g, '');
  const code = raw.replace(/[OIL]/g, (char) => LOOKALIKES[char]!);
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const char of code) if (!ROOM_CODE_ALPHABET.includes(char)) return null;
  return code;
}

/** How a code is shown, in two groups of four (`K7Q2-M9XD`); links carry it without the dash. */
export function formatRoomCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export const PLAYER_NAME_LIMITS = { min: 2, max: 16 } as const;

/** Latin letters (accents, ñ and ü included), digits, spaces, `_`, `-` and `.` (§13.3). */
const PLAYER_NAME_PATTERN = /^[\p{Script=Latin}0-9 _.-]+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{Script=Latin}0-9]/u;

/** A player's name: trimmed and with inner spaces collapsed before it's checked (§13.3). */
export const playerNameSchema = z
  .string()
  .transform((name) => name.normalize('NFC').trim().replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(PLAYER_NAME_LIMITS.min)
      .max(PLAYER_NAME_LIMITS.max)
      .regex(PLAYER_NAME_PATTERN, 'Only letters, digits, spaces, _, - and .')
      .regex(HAS_LETTER_OR_DIGIT, 'At least one letter or digit'),
  );

/**
 * What two names are compared by to keep them unique in a room: no case and no accents (§13.3).
 * The ñ stays a letter of its own, as in `normalize()`.
 */
export function playerNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/(?!\u0303)\p{M}/gu, '')
    .normalize('NFC')
    .toLocaleLowerCase('es');
}

/** Body of `POST /api/rooms` and `POST /api/rooms/:code/players`. */
export const roomNameRequestSchema = z.strictObject({ name: playerNameSchema });

export type RoomNameRequest = z.infer<typeof roomNameRequestSchema>;

/** A player as the room's page knows it. */
export const roomPlayerSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  isHost: z.boolean(),
});

export type RoomPlayer = z.infer<typeof roomPlayerSchema>;

/** `POST /api/rooms`: the new room's code; the host's cookie comes with it. */
export const createRoomResponseSchema = z.object({ code: z.string().length(ROOM_CODE_LENGTH) });

export type CreateRoomResponse = z.infer<typeof createRoomResponseSchema>;

/**
 * `GET /api/rooms/:code`, and `POST /api/rooms/:code/players` once in: the room, who this
 * browser is in it (null before joining) and, for the host only, its settings.
 */
export const roomResponseSchema = z.object({
  code: z.string().length(ROOM_CODE_LENGTH),
  me: roomPlayerSchema.nullable(),
  settings: settingsSchema.nullable(),
});

export type RoomResponse = z.infer<typeof roomResponseSchema>;

/**
 * Body of `PATCH /api/rooms/:code/settings`: like the streamer's, without the sound, which in a
 * room is each device's own preference (§13.6).
 */
export const roomSettingsPatchSchema = settingsPatchSchema.omit({ soundEnabled: true });

export type RoomSettingsPatch = z.infer<typeof roomSettingsPatchSchema>;

/** 404 of every `/api/rooms/:code` route: no such room, or it expired (§13.7). */
export const ROOM_NOT_FOUND_ERROR = 'ROOM_NOT_FOUND';

/** 409 of `POST /api/rooms/:code/players` (§13.3). */
export const ROOM_FULL_ERROR = 'ROOM_FULL';
export const NAME_TAKEN_ERROR = 'NAME_TAKEN';
