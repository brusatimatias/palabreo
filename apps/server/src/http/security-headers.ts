// Security headers (§8, plan step 9) for everything this process serves: API, WebSocket
// upgrades and, in production, the dashboard and overlay build.
//
// - CSP: only this origin for scripts, styles, fonts, images and connections (`connect-src`
//   names the WebSocket origin too, for browsers whose 'self' doesn't cover ws/wss).
// - Framing: the dashboard embeds the overlay in its live preview (§7.9), so `/overlay/*` may be
//   framed by this origin; nothing else may be framed at all. OBS loads the overlay URL directly,
//   so it is unaffected.
// - `Referrer-Policy: no-referrer` keeps the overlay token (it is in the URL) out of referrers.
import helmet from '@fastify/helmet';
import type { FastifyInstance } from 'fastify';
import type { IncomingMessage } from 'node:http';

/**
 * Where platform avatars are served from: Twitch's `profile_image_url` and Kick's
 * `profile_picture`. Kick doesn't document its host; files.kick.com is where its profile pictures
 * live, to be confirmed against a real login.
 */
export const AVATAR_HOSTS = ['https://static-cdn.jtvnw.net', 'https://files.kick.com'];

/** Pages that may be shown inside a same-origin frame (the dashboard's overlay preview). */
export function isFramablePath(url: string | undefined): boolean {
  return url?.startsWith('/overlay/') ?? false;
}

/** The page origin's WebSocket counterpart: `https://x` → `wss://x`. */
export function webSocketOrigin(publicBaseUrl: string): string {
  const { protocol, host } = new URL(publicBaseUrl);
  return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}`;
}

export async function registerSecurityHeaders(
  app: FastifyInstance,
  { publicBaseUrl, production }: { publicBaseUrl: string; production: boolean },
): Promise<void> {
  const frameAncestors = (request: IncomingMessage) =>
    isFramablePath(request.url) ? "'self'" : "'none'";

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        // Streamer avatars (dashboard "Cuenta"): Twitch's and Kick's CDNs.
        imgSrc: ["'self'", 'data:', ...AVATAR_HOSTS],
        connectSrc: ["'self'", webSocketOrigin(publicBaseUrl)],
        frameSrc: ["'self'"],
        frameAncestors: [frameAncestors],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        // Only behind HTTPS: on http://localhost it would rewrite every request to https.
        ...(production && { upgradeInsecureRequests: [] }),
      },
    },
    // Set per path below: X-Frame-Options can't be a function in helmet.
    frameguard: false,
    referrerPolicy: { policy: 'no-referrer' },
    // HSTS only means something over HTTPS (production on Render).
    strictTransportSecurity: production,
  });

  // X-Frame-Options for browsers without `frame-ancestors`; same rule as the CSP.
  app.addHook('onRequest', (request, reply, done) => {
    void reply.header('X-Frame-Options', isFramablePath(request.url) ? 'SAMEORIGIN' : 'DENY');
    done();
  });
}
