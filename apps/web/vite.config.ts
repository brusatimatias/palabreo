import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const SERVER = 'http://localhost:3000';

// App build (dashboard + overlay), served by Fastify in production.
// In development Vite proxies the server routes, so everything is same-origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': SERVER,
      '/auth': SERVER,
      '/webhooks': SERVER,
      '/health': SERVER,
      '/ws': { target: SERVER, ws: true },
    },
  },
});
