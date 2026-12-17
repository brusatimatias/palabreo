import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createTokenCipher, isValidTokenKey } from '../src/auth/token-cipher';

const newKey = () => randomBytes(32).toString('base64');

describe('createTokenCipher', () => {
  const cipher = createTokenCipher(newKey());

  it.each([
    ['an access token', 'gp762nuuoqcoxypju8c569th9wz7q5'],
    ['an empty string', ''],
    ['non-ASCII text', 'tokén-ñ-🔒'],
    ['a long value', 'x'.repeat(4096)],
  ])('round-trips %s', (_name, plaintext) => {
    expect(cipher.decrypt(cipher.encrypt(plaintext))).toBe(plaintext);
  });

  it('stores v1:<iv>:<tag>:<ciphertext> in base64url, without the plaintext', () => {
    const stored = cipher.encrypt('secret-token');
    expect(stored).toMatch(/^v1:[\w-]{16}:[\w-]{22}:[\w-]+$/);
    expect(stored).not.toContain('secret-token');
  });

  it('uses a fresh IV each time', () => {
    expect(cipher.encrypt('same')).not.toBe(cipher.encrypt('same'));
  });

  it('fails with another key', () => {
    const stored = cipher.encrypt('secret-token');
    expect(() => createTokenCipher(newKey()).decrypt(stored)).toThrow();
  });

  describe('detects tampering', () => {
    const stored = cipher.encrypt('secret-token');
    const [version, iv, tag, ciphertext] = stored.split(':') as [string, string, string, string];
    // Changes the first character, keeping the part valid base64url of the same length.
    const flip = (part: string) => (part.startsWith('A') ? 'B' : 'A') + part.slice(1);

    it.each([
      ['ciphertext', [version, iv, tag, flip(ciphertext)]],
      ['auth tag', [version, iv, flip(tag), ciphertext]],
      ['IV', [version, flip(iv), tag, ciphertext]],
    ])('in the %s', (_part, parts) => {
      expect(() => cipher.decrypt(parts.join(':'))).toThrow();
    });
  });

  it.each([
    ['a plaintext value', 'not-encrypted'],
    ['an unknown version', 'v2:a:b:c'],
    ['missing parts', 'v1:abc:def'],
    ['extra parts', `${createTokenCipher(newKey()).encrypt('x')}:extra`],
    ['a short IV', 'v1:AAAA:AAAAAAAAAAAAAAAAAAAAAA:AAAA'],
  ])('rejects %s', (_name, stored) => {
    expect(() => cipher.decrypt(stored)).toThrow();
  });

  it('refuses an invalid key', () => {
    expect(() => createTokenCipher('short')).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});

describe('isValidTokenKey', () => {
  it('accepts 32 bytes in base64', () => {
    expect(isValidTokenKey(newKey())).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['31 bytes', randomBytes(31).toString('base64')],
    ['33 bytes', randomBytes(33).toString('base64')],
    ['base64url', randomBytes(32).toString('base64url')],
    ['surrounding spaces', ` ${newKey()} `],
    ['a passphrase', 'correct horse battery staple, 32+ chars long'],
  ])('rejects %s', (_name, key) => {
    expect(isValidTokenKey(key)).toBe(false);
  });
});
