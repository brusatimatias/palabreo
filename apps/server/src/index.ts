import { buildApp } from './app';
import { loadEnv } from './config/env';

/** §12 asks to close in under 10 s; past this the process exits anyway. */
const SHUTDOWN_TIMEOUT_MS = 9_000;

const env = loadEnv();
// The Kick sweep deletes every chat subscription of the Kick app: only production runs it, so a
// local server sharing the app's credentials never silences the live one (§12).
const app = await buildApp(env, { sweepKickSubscriptions: env.NODE_ENV === 'production' });

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'shutting down');
  // docs/SPEC.md §12: the pages hear `restarting`, the writes in flight finish (the app's
  // preClose hook), then the database closes; all in under 10 s.
  const timer = setTimeout(() => {
    app.log.warn('shutdown timed out');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  timer.unref();
  try {
    await app.close();
  } catch (error) {
    app.log.error({ err: error }, 'shutdown failed');
    process.exit(1);
  }
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: env.PORT, host: '0.0.0.0' });
