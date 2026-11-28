import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Minimal structured logger. Only operational events are logged — never note,
 * answer or DAF text. Writes to logs/server.log and stderr (stdout is reserved
 * for the READY handshake with the Tauri shell).
 */
let file: string | null = null;

const MAX_LOG_BYTES = 5_000_000;

export function initLog(logsDir: string) {
  file = join(logsDir, 'server.log');
  // Keep at most two files (~10 MB): rotate once at start-up when the log is large.
  try {
    if (existsSync(file) && statSync(file).size > MAX_LOG_BYTES) renameSync(file, join(logsDir, 'server.previous.log'));
  } catch {
    /* never block start-up on logging */
  }
}

export function log(level: 'info' | 'warn' | 'error', msg: string, extra?: Record<string, unknown>) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra });
  process.stderr.write(line + '\n');
  if (file) {
    try {
      appendFileSync(file, line + '\n');
    } catch {
      /* logging must never crash the app */
    }
  }
}
