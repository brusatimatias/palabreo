// @vitest-environment node
// The build config reads files and the environment: it runs in Node, not in the browser.
import { afterEach, describe, expect, it } from 'vitest';
import { requireAppUrl } from '../../vite.landing.config';

const original = process.env.VITE_APP_URL;
afterEach(() => {
  if (original === undefined) delete process.env.VITE_APP_URL;
  else process.env.VITE_APP_URL = original;
});

const withAppUrl = (value: string | undefined) => {
  if (value === undefined) delete process.env.VITE_APP_URL;
  else process.env.VITE_APP_URL = value;
  return requireAppUrl('production');
};

describe('landing build: VITE_APP_URL (§12)', () => {
  it('is required, so the login buttons never ship broken', () => {
    expect(() => withAppUrl(undefined)).toThrow(/required/);
  });

  it('takes an https origin, normalized without a trailing slash', () => {
    expect(withAppUrl('https://palabreo-app.onrender.com/')).toBe(
      'https://palabreo-app.onrender.com',
    );
    expect(withAppUrl('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it('refuses plain http outside localhost, and paths', () => {
    expect(() => withAppUrl('http://app.example')).toThrow(/https/);
    expect(() => withAppUrl('https://app.example/app')).toThrow(/origin/);
    expect(() => withAppUrl('https://app.example/?x=1')).toThrow(/origin/);
  });
});
