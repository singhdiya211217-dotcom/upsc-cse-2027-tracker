/**
 * Sidecar entry point. Started by the Tauri shell (or `npm run dev:server`).
 *
 * Handshake: once ready, prints exactly one line to stdout:
 *   UPSC_READY {"port":12345}
 * Shutdown: SIGINT/SIGTERM, or stdin closing (the shell exited) → graceful stop.
 */
import { bootApp, shutdownApp } from './app.js';
import { autoImport } from './autoImport.js';
import { parseArgs, resolvePaths } from './config.js';
import { startHttp } from './http.js';
import { initLog, log } from './log.js';

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const paths = resolvePaths(args.dataDir);
  initLog(paths.logsDir);
  log('info', 'Starting sidecar', { pid: process.pid });

  const app = await bootApp(paths);
  // A failed import must not stop the app; Import review still works by hand.
  await autoImport(app).catch((err) => log('error', 'Automatic syllabus import failed', { error: String(err) }));
  const { server, port } = await startHttp(app, { port: args.port, token: args.token });

  let stopping = false;
  const stop = async (why: string) => {
    if (stopping) return;
    stopping = true;
    log('info', 'Shutting down', { why });
    server.close();
    await shutdownApp(app);
    process.exit(0);
  };
  process.on('SIGINT', () => void stop('SIGINT'));
  process.on('SIGTERM', () => void stop('SIGTERM'));
  if (process.env.UPSC_WATCH_STDIN === '1') {
    process.stdin.on('end', () => void stop('parent closed stdin'));
    process.stdin.on('close', () => void stop('parent closed stdin'));
    process.stdin.resume();
  }

  process.stdout.write(`UPSC_READY ${JSON.stringify({ port })}\n`);
  log('info', 'Sidecar ready', { port });
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err ?? 'Unknown start-up error');
  log('error', 'Fatal startup error', { error: message });
  process.stdout.write(`UPSC_FAILED ${JSON.stringify({ message })}\n`);
  process.exit(1);
});
