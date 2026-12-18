import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The E2E run points the proxy at its own server (e2e/playwright.config.ts).
const SERVER = process.env.PALABREO_SERVER_URL ?? 'http://localhost:3000';

// The repo's .env, shared with the server (PUBLIC_BASE_URL lives there).
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Hosts the dev server answers besides localhost: the one in PUBLIC_BASE_URL, so opening the
 * app through a tunnel (ngrok, cloudflared) only takes setting that variable. Vite refuses
 * unknown hosts by default (DNS rebinding protection), and a localhost URL needs nothing.
 */
export function allowedHostsFor(publicBaseUrl: string | undefined): string[] {
  if (!publicBaseUrl) return [];
  const { hostname } = new URL(publicBaseUrl);
  return hostname === 'localhost' || hostname === '127.0.0.1' ? [] : [hostname];
}

// App build (the game page), served by Fastify in production.
// In development Vite proxies the server routes, so everything is same-origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, REPO_ROOT, '');
  return {
    plugins: [react()],
    server: {
      port: 5173,
      allowedHosts: allowedHostsFor(env.PUBLIC_BASE_URL),
      proxy: {
        '/api': SERVER,
        '/auth': SERVER,
        '/webhooks': SERVER,
        '/health': SERVER,
        '/ws': { target: SERVER, ws: true },
      },
    },
  };
});
