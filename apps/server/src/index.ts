import { buildApp } from './app';
import { loadEnv } from './config/env';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const env = loadEnv();
const app = await buildApp(env, { sweepKickSubscriptions: true });

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  // docs/SPEC.md §12: notify clients and save pending snapshots, in under 10 s.
  const timer = setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS);
  timer.unref();
  await app.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: env.PORT, host: '0.0.0.0' });
