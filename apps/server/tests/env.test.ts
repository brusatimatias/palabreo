import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';

describe('loadEnv TOKEN_ENCRYPTION_KEY', () => {
  it('is optional only in tests, and an empty value counts as unset', () => {
    expect(loadEnv({ NODE_ENV: 'test' }).TOKEN_ENCRYPTION_KEY).toBeUndefined();
    expect(
      loadEnv({ NODE_ENV: 'test', TOKEN_ENCRYPTION_KEY: '' }).TOKEN_ENCRYPTION_KEY,
    ).toBeUndefined();
  });

  it('accepts a 32-byte base64 key', () => {
    const key = randomBytes(32).toString('base64');
    expect(loadEnv({ NODE_ENV: 'test', TOKEN_ENCRYPTION_KEY: key }).TOKEN_ENCRYPTION_KEY).toBe(key);
  });

  it('rejects an invalid key without printing it', () => {
    const key = 'not-a-valid-key';
    expect(() => loadEnv({ NODE_ENV: 'test', TOKEN_ENCRYPTION_KEY: key })).toThrow(
      /TOKEN_ENCRYPTION_KEY/,
    );
    expect(() => loadEnv({ NODE_ENV: 'test', TOKEN_ENCRYPTION_KEY: key })).not.toThrow(key);
  });
});

describe('loadEnv database and session', () => {
  const secret = 'x'.repeat(32);
  const key = randomBytes(32).toString('base64');

  it('requires DATABASE_URL, SESSION_SECRET and TOKEN_ENCRYPTION_KEY outside tests', () => {
    expect(() => loadEnv({ NODE_ENV: 'development' })).toThrow(
      /DATABASE_URL[\s\S]*SESSION_SECRET[\s\S]*TOKEN_ENCRYPTION_KEY/,
    );
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://db',
        SESSION_SECRET: '',
        TOKEN_ENCRYPTION_KEY: key,
      }),
    ).toThrow(/SESSION_SECRET/);
    expect(() =>
      loadEnv({ NODE_ENV: 'production', DATABASE_URL: 'postgres://db', SESSION_SECRET: secret }),
    ).toThrow(/TOKEN_ENCRYPTION_KEY/);
    expect(
      loadEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://db',
        SESSION_SECRET: secret,
        TOKEN_ENCRYPTION_KEY: key,
      }).SESSION_SECRET,
    ).toBe(secret);
  });

  it('rejects a short session secret without printing it', () => {
    const short = 'too-short-secret';
    expect(() => loadEnv({ NODE_ENV: 'test', SESSION_SECRET: short })).toThrow(/32 characters/);
    expect(() => loadEnv({ NODE_ENV: 'test', SESSION_SECRET: short })).not.toThrow(short);
  });
});

describe('loadEnv platform apps', () => {
  it.each([
    ['TWITCH_CLIENT_ID', 'TWITCH_CLIENT_SECRET'],
    ['KICK_CLIENT_ID', 'KICK_CLIENT_SECRET'],
  ])('needs %s and %s together, without printing the secret', (id, secret) => {
    expect(
      loadEnv({ NODE_ENV: 'test', [id]: 'client', [secret]: 'shh-secret' })[id as 'KICK_CLIENT_ID'],
    ).toBe('client');
    expect(() => loadEnv({ NODE_ENV: 'test', [id]: 'client' })).toThrow(secret);
    expect(() => loadEnv({ NODE_ENV: 'test', [secret]: 'shh-secret' })).toThrow(id);
    expect(() => loadEnv({ NODE_ENV: 'test', [secret]: 'shh-secret' })).not.toThrow('shh-secret');
  });
});
