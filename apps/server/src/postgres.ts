import EmbeddedPostgres from 'embedded-postgres';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { log } from './log.js';

const run = promisify(execFile);

function binDir(): string {
  const require = createRequire(import.meta.url);
  const pkg = require.resolve(`@embedded-postgres/${process.platform === 'win32' ? 'windows' : process.platform}-x64/package.json`);
  return join(dirname(pkg), 'native', 'bin');
}
const exe = (name: string) => join(binDir(), process.platform === 'win32' ? `${name}.exe` : name);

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
 * A server left running by a crashed app, or a stale postmaster.pid, would block
 * startup. Stop the former gracefully; delete the latter.
 */
async function recoverStaleInstance(dataDir: string): Promise<void> {
  const pidFile = join(dataDir, 'postmaster.pid');
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]);
  if (Number.isInteger(pid) && pid > 0 && pidAlive(pid)) {
    log('warn', 'Found a database server left running by a previous session; stopping it', { pid });
    try {
      await run(exe('pg_ctl'), ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30']);
      return;
    } catch (err) {
      log('warn', 'pg_ctl stop of stale server failed', { error: (err as Error).message });
    }
  }
  if (existsSync(pidFile)) {
    log('warn', 'Removing stale postmaster.pid');
    rmSync(pidFile);
  }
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
    onError: (e) => log('warn', 'postgres', { detail: String(e).slice(0, 500) }),
  });

  const fresh = !existsSync(join(opts.dataDir, 'PG_VERSION'));
  if (fresh) {
    log('info', 'Initialising new database cluster');
    await ep.initialise();
  } else {
    await recoverStaleInstance(opts.dataDir);
  }
  await ep.start();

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
        await run(exe('pg_ctl'), ['stop', '-D', opts.dataDir, '-m', 'fast', '-w', '-t', '30']);
      } catch (err) {
        log('warn', 'Graceful stop failed; forcing', { error: (err as Error).message });
      }
      await ep.stop().catch(() => {});
      log('info', 'Database stopped');
    },
  };
}
