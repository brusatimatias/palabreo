import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The app origin the login buttons link to (§12): the landing is served from another domain,
 * so a build without it would ship broken buttons. Only https, except a local origin.
 */
function requireAppUrl(mode: string): string {
  const value = loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_URL;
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

// Landing-only static build (docs/SPEC.md §12), published by Render Static Site.
export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    // Normalized (no trailing slash) for the client code.
    process.env.VITE_APP_URL = requireAppUrl(mode);
  }
  return {
    plugins: [react()],
    build: {
      outDir: 'dist-landing',
      rollupOptions: {
        input: 'landing.html',
      },
    },
  };
});
