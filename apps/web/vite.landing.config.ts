import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Landing-only static build (docs/SPEC.md §12), published by Render Static Site.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist-landing',
    rollupOptions: {
      input: 'landing.html',
    },
  },
});
