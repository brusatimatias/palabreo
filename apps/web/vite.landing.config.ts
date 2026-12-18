import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The app origin the login buttons link to (§12): the landing is served from another domain,
 * so a build without it would ship broken buttons. Only https, except a local origin.
 */
export function requireAppUrl(mode: string): string {
  const value = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_').VITE_APP_URL;
  if (!value) {
    throw new Error('VITE_APP_URL is required for the landing build (e.g. https://app.example)');
  }
  const url = new URL(value);
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) {
    throw new Error(`VITE_APP_URL must be https: ${url.origin}`);
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`VITE_APP_URL must be an origin, without path: ${value}`);
  }
  return url.origin;
}

const here = fileURLToPath(new URL('.', import.meta.url));

/**
 * Landing-only static build (docs/SPEC.md §12), published by Render Static Site. Its root is
 * `landing/`, so the pages land where a static host serves them: `index.html` at `/`, and
 * `privacidad/index.html` and `terminos/index.html` at `/privacidad/` and `/terminos/` (§7.10).
 * The three load the same script, which renders the page named in `<body data-page>`.
 */
export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    // Normalized (no trailing slash) for the client code.
    process.env.VITE_APP_URL = requireAppUrl(mode);
  }
  return {
    root: resolve(here, 'landing'),
    publicDir: resolve(here, 'public'),
    envDir: here,
    plugins: [react()],
    build: {
      outDir: resolve(here, 'dist-landing'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: resolve(here, 'landing/index.html'),
          privacidad: resolve(here, 'landing/privacidad/index.html'),
          terminos: resolve(here, 'landing/terminos/index.html'),
        },
      },
    },
  };
});
