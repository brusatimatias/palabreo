import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';

describe('loadEnv TOKEN_ENCRYPTION_KEY', () => {
  it('is optional, and an empty value counts as unset', () => {
    expect(loadEnv({}).TOKEN_ENCRYPTION_KEY).toBeUndefined();
    expect(loadEnv({ TOKEN_ENCRYPTION_KEY: '' }).TOKEN_ENCRYPTION_KEY).toBeUndefined();
  });

  it('accepts a 32-byte base64 key', () => {
    const key = randomBytes(32).toString('base64');
    expect(loadEnv({ TOKEN_ENCRYPTION_KEY: key }).TOKEN_ENCRYPTION_KEY).toBe(key);
  });

  it('rejects an invalid key without printing it', () => {
    const key = 'not-a-valid-key';
    expect(() => loadEnv({ TOKEN_ENCRYPTION_KEY: key })).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(() => loadEnv({ TOKEN_ENCRYPTION_KEY: key })).not.toThrow(key);
  });
});
