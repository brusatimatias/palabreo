// @vitest-environment node
// The Vite config runs in Node, not in the browser.
import { describe, expect, it } from 'vitest';
import { allowedHostsFor } from '../vite.config';

describe('dev server: allowed hosts from PUBLIC_BASE_URL', () => {
  it("allows the tunnel's host, so the app opens through it", () => {
    expect(allowedHostsFor('https://abc-123.ngrok-free.app')).toEqual(['abc-123.ngrok-free.app']);
    expect(allowedHostsFor('https://palabreo.example.com/')).toEqual(['palabreo.example.com']);
  });

  it('adds nothing for localhost or an unset variable', () => {
    expect(allowedHostsFor('http://localhost:5173')).toEqual([]);
    expect(allowedHostsFor('http://127.0.0.1:5173')).toEqual([]);
    expect(allowedHostsFor(undefined)).toEqual([]);
    expect(allowedHostsFor('')).toEqual([]);
  });
});
