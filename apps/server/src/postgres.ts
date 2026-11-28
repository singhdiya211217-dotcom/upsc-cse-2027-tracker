import EmbeddedPostgres from 'embedded-postgres';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { log } from './log.js';

const run = promisify(execFile);

/** Path to pg_ctl, taken from the platform binary package's own export. */
async function pgCtl(): Promise<string> {
  const pkg = `@embedded-postgres/${process.platform === 'win32' ? 'windows' : process.platform}-x64`;
  const mod = (await import(pkg)) as { pg_ctl: string };
  if (!mod.pg_ctl || !existsSync(mod.pg_ctl)) throw new Error(`pg_ctl not found in ${pkg}`);
  return mod.pg_ctl;
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => (typeof addr === 'object' && addr ? resolve(addr.port) : reject(new Error('no port'))));
    });
  });
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * After a hard crash, PostgreSQL worker processes can outlive their parent and
 * keep the shared-memory block, which stops a new server from starting. End
 * only workers that run THIS app's bundled postgres.exe and whose parent
 * process no longer exists — a live server's workers are never touched.
 */
export async function killOrphanedWorkers(): Promise<number> {
  if (process.platform !== 'win32') return 0;
  const exe = (await pgCtl()).replace(/pg_ctl\.exe$/i, 'postgres.exe').toLowerCase();
  let list: { ProcessId: number; ParentProcessId: number; ExecutablePath: string | null; CommandLine: string | null }[] = [];
  try {
    const { stdout } = await run('powershell', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "Get-CimInstance Win32_Process -Filter \"name='postgres.exe'\" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress",
    ]);
    const parsed = stdout.trim() ? JSON.parse(stdout) : [];
    list = Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    log('warn', 'Could not list postgres processes', { error: String(err).slice(0, 200) });
    return 0;
  }
  let killed = 0;
  for (const p of list) {
    // ExecutablePath can be null for some child processes; the command line still starts with the exe path.
    const path = p.ExecutablePath ?? /^\s*"?([^"]+?\.exe)/i.exec(p.CommandLine ?? '')?.[1] ?? null;
    if (!path || path.replace(/\\/g, '/').toLowerCase() !== exe.replace(/\\/g, '/')) continue;
    if (pidAlive(p.ParentProcessId)) continue; // has a live parent (a running server or postmaster)
    try {
      await run('taskkill', ['/PID', String(p.ProcessId), '/F']);
      killed++;
    } catch {
      /* already gone */
    }
  }
  if (killed) log('warn', 'Ended orphaned database worker processes from a previous crash', { count: killed });
  return killed;
}

/**
 * A server left running by a crashed app, or a stale postmaster.pid, would block
 * startup. Stop the former gracefully; delete the latter.
 */
async function recoverStaleInstance(dataDir: string): Promise<void> {
  const pidFile = join(dataDir, 'postmaster.pid');
  if (!existsSync(pidFile)) {
    await killOrphanedWorkers();
    return;
  }
  const pid = Number(readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]);
  if (Number.isInteger(pid) && pid > 0 && pidAlive(pid)) {
    log('warn', 'Found a database server left running by a previous session; stopping it', { pid });
    try {
      await run(await pgCtl(), ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30']);
      return;
    } catch (err) {
      log('warn', 'pg_ctl stop of stale server failed', { error: (err as Error).message });
    }
  }
  if (existsSync(pidFile)) {
    log('warn', 'Removing stale postmaster.pid');
    rmSync(pidFile);
  }
  await killOrphanedWorkers();
}

export interface DbHandle {
  connectionString: string;
  database: string;
  port: number;
  adminClient: () => pg.Client;
  stop: () => Promise<void>;
}

export async function startDatabase(opts: {
  dataDir: string;
  user: string;
  password: string;
  database: string;
}): Promise<DbHandle> {
  const port = await freePort();
  const recentErrors: string[] = [];
  const ep = new EmbeddedPostgres({
    databaseDir: opts.dataDir,
    user: opts.user,
    password: opts.password,
    port,
    persistent: true,
    authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
    onError: (e) => {
      const detail = String(e).slice(0, 500);
      recentErrors.push(detail);
      if (recentErrors.length > 5) recentErrors.shift();
      log('warn', 'postgres', { detail });
    },
  });

  const fresh = !existsSync(join(opts.dataDir, 'PG_VERSION'));
  if (fresh) {
    log('info', 'Initialising new database cluster');
    await ep.initialise();
  } else {
    await recoverStaleInstance(opts.dataDir);
  }
  try {
    await ep.start();
  } catch (err) {
    // embedded-postgres can reject with nothing; give a readable reason instead.
    const why = err instanceof Error ? err.message : recentErrors.at(-1) ?? 'the database process exited during start-up';
    throw new Error(`The local database could not start: ${why}`);
  }

  const admin = ep.getPgClient('postgres', '127.0.0.1');
  await admin.connect();
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [opts.database]);
  if (!rowCount) await admin.query(`CREATE DATABASE "${opts.database}"`);
  await admin.end();

  const enc = encodeURIComponent;
  const connectionString = `postgresql://${enc(opts.user)}:${enc(opts.password)}@127.0.0.1:${port}/${opts.database}`;
  log('info', 'Database ready', { port, fresh });

  let stopped = false;
  return {
    connectionString,
    database: opts.database,
    port,
    adminClient: () => ep.getPgClient('postgres', '127.0.0.1'),
    stop: async () => {
      if (stopped) return;
      stopped = true;
      // Graceful shutdown first: embedded-postgres' own stop() force-kills on Windows.
      try {
        await run(await pgCtl(), ['stop', '-D', opts.dataDir, '-m', 'fast', '-w', '-t', '30']);
        log('info', 'Database stopped gracefully');
      } catch (err) {
        // Only force-kill when the graceful stop failed: after a clean stop the
        // library's stop() waits for an exit event that has already fired.
        log('warn', 'Graceful stop failed; forcing', { error: (err as Error).message });
        await Promise.race([ep.stop().catch(() => {}), new Promise((r) => setTimeout(r, 10_000))]);
      }
    },
  };
}
