// Security headers (§8, plan step 9): same-origin CSP, overlay-only framing and no referrer.
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import {
  isFramablePath,
  registerSecurityHeaders,
  webSocketOrigin,
} from '../../src/http/security-headers';

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** A bare app with the headers and stand-ins for the pages the web build serves. */
async function appWithHeaders(publicBaseUrl: string, production: boolean) {
  app = Fastify();
  await registerSecurityHeaders(app, { publicBaseUrl, production });
  app.get('/overlay/:token', () => 'overlay');
  app.get('/dashboard', () => 'dashboard');
  app.get('/api/me', () => ({}));
  await app.ready();
  return app;
}

/** The CSP as a map of directive → value. */
function csp(header: unknown): Map<string, string> {
  return new Map(
    String(header)
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name = '', ...values] = part.split(/\s+/);
        return [name, values.join(' ')] as const;
      }),
  );
}

describe('security headers', () => {
  it('limits every resource to this origin, WebSocket included', async () => {
    const server = await appWithHeaders('https://palabreo.app', true);
    const response = await server.inject({ url: '/dashboard' });
    const policy = csp(response.headers['content-security-policy']);

    expect(policy.get('default-src')).toBe("'self'");
    expect(policy.get('script-src')).toBe("'self'");
    expect(policy.get('style-src')).toBe("'self'");
    expect(policy.get('font-src')).toBe("'self'");
    expect(policy.get('connect-src')).toBe("'self' wss://palabreo.app");
    expect(policy.get('img-src')).toBe(
      "'self' data: https://static-cdn.jtvnw.net https://files.kick.com",
    );
    expect(policy.get('object-src')).toBe("'none'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    // The overlay token travels in the URL: never in a Referer header.
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  it('lets only this origin frame the overlay, and nobody frame anything else', async () => {
    const server = await appWithHeaders('https://palabreo.app', true);

    const overlay = await server.inject({ url: '/overlay/some-token' });
    expect(csp(overlay.headers['content-security-policy']).get('frame-ancestors')).toBe("'self'");
    expect(overlay.headers['x-frame-options']).toBe('SAMEORIGIN');

    for (const url of ['/dashboard', '/api/me', '/overlay']) {
      const response = await server.inject({ url });
      expect(csp(response.headers['content-security-policy']).get('frame-ancestors')).toBe(
        "'none'",
      );
      expect(response.headers['x-frame-options']).toBe('DENY');
    }
  });

  it('upgrades to HTTPS and sends HSTS only in production', async () => {
    const production = await appWithHeaders('https://palabreo.app', true);
    const prod = await production.inject({ url: '/dashboard' });
    expect(csp(prod.headers['content-security-policy']).has('upgrade-insecure-requests')).toBe(
      true,
    );
    expect(prod.headers['strict-transport-security']).toBeDefined();
    await production.close();

    const local = await appWithHeaders('http://localhost:5173', false);
    const dev = await local.inject({ url: '/dashboard' });
    const policy = csp(dev.headers['content-security-policy']);
    expect(policy.has('upgrade-insecure-requests')).toBe(false);
    expect(policy.get('connect-src')).toBe("'self' ws://localhost:5173");
    expect(dev.headers['strict-transport-security']).toBeUndefined();
  });

  it('is on every response of the app', async () => {
    app = await buildApp(loadEnv({ NODE_ENV: 'test', PUBLIC_BASE_URL: 'http://localhost:5173' }));
    const response = await app.inject({ url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
    expect(response.headers['x-frame-options']).toBe('DENY');
  });
});

describe('security header helpers', () => {
  it('frames only overlay pages', () => {
    expect(isFramablePath('/overlay/abc?x=1')).toBe(true);
    expect(isFramablePath('/overlay')).toBe(false);
    expect(isFramablePath('/dashboard/overlay')).toBe(false);
    expect(isFramablePath(undefined)).toBe(false);
  });

  it('maps the page origin to its WebSocket origin', () => {
    expect(webSocketOrigin('https://palabreo.app/')).toBe('wss://palabreo.app');
    expect(webSocketOrigin('http://localhost:3000')).toBe('ws://localhost:3000');
  });
});
