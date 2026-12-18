// AES-256-GCM encryption for the OAuth tokens stored in `streamers` (§6.1, §8).
//
// Stored format: `v1:<iv>:<tag>:<ciphertext>`, each part base64url. The version prefix lets
// a future key or algorithm change coexist with rows written by this one. GCM authenticates
// the data, so a tampered value or the wrong key fails to decrypt instead of returning garbage.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
// 96-bit IV, the size GCM is designed for; random per encryption.
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type TokenCipher = {
  encrypt(plaintext: string): string;
  /** Throws if the value is malformed, was tampered with or was encrypted with another key. */
  decrypt(stored: string): string;
};

/** Whether a value is a valid `TOKEN_ENCRYPTION_KEY`: exactly 32 bytes, base64-encoded. */
export function isValidTokenKey(base64Key: string): boolean {
  const key = Buffer.from(base64Key, 'base64');
  // Buffer.from ignores invalid characters, so check that the input really was that key.
  return key.length === KEY_BYTES && key.toString('base64') === base64Key;
}

export function createTokenCipher(base64Key: string): TokenCipher {
  if (!isValidTokenKey(base64Key)) {
    throw new Error(`TOKEN_ENCRYPTION_KEY must be ${KEY_BYTES} bytes encoded in base64`);
  }
  const key = Buffer.from(base64Key, 'base64');

  return {
    encrypt(plaintext) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, iv);
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return [VERSION, ...[iv, tag, ciphertext].map((part) => part.toString('base64url'))].join(
        ':',
      );
    },

    decrypt(stored) {
      const parts = stored.split(':');
      if (parts[0] !== VERSION) throw new Error('Unsupported encrypted token version');
      const [, iv, tag, ciphertext] = parts;
      if (parts.length !== 4 || iv === undefined || tag === undefined || ciphertext === undefined) {
        throw new Error('Malformed encrypted token');
      }
      const ivBytes = Buffer.from(iv, 'base64url');
      const tagBytes = Buffer.from(tag, 'base64url');
      if (ivBytes.length !== IV_BYTES || tagBytes.length !== TAG_BYTES) {
        throw new Error('Malformed encrypted token');
      }
      const decipher = createDecipheriv(ALGORITHM, key, ivBytes, { authTagLength: TAG_BYTES });
      decipher.setAuthTag(tagBytes);
      // final() throws when the tag doesn't match: tampered data or a different key.
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}
