// Security headers (§8) for everything this process serves: API, WebSocket upgrades and, in
// production, the game page build.
//
// - CSP: only this origin for scripts, styles, fonts, images and connections (`connect-src`
//   names the WebSocket origin too, for browsers whose 'self' doesn't cover ws/wss).
// - Framing: nothing may be framed, here or by anyone else (`frame-ancestors 'none'`,
//   `X-Frame-Options: DENY`). OBS captures the browser window, it doesn't load a URL (§7.13).
// - `Referrer-Policy: no-referrer`: no path or query of ours leaks to other sites.
import helmet from '@fastify/helmet';
import type { FastifyInstance } from 'fastify';

/**
 * Where platform avatars are served from: Twitch's `profile_image_url` and Kick's
 * `profile_picture`. Kick doesn't document its hosts: uploaded pictures live on files.kick.com,
 * and an account without one gets a default avatar from kick.com itself (seen in production),
 * allowed by path only so the rest of kick.com stays out of `img-src`.
 */
export const AVATAR_HOSTS = [
  'https://static-cdn.jtvnw.net',
  'https://files.kick.com',
  'https://kick.com/img/default-profile-pictures/',
];

/** The page origin's WebSocket counterpart: `https://x` → `wss://x`. */
export function webSocketOrigin(publicBaseUrl: string): string {
  const { protocol, host } = new URL(publicBaseUrl);
  return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}`;
}

export async function registerSecurityHeaders(
  app: FastifyInstance,
  { publicBaseUrl, production }: { publicBaseUrl: string; production: boolean },
): Promise<void> {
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
        frameSrc: ["'none'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        // Only behind HTTPS: on http://localhost it would rewrite every request to https.
        ...(production && { upgradeInsecureRequests: [] }),
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    // HSTS only means something over HTTPS (production on Render).
    strictTransportSecurity: production,
  });
}
