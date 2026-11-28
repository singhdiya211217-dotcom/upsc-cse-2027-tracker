import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

export interface AppPaths {
  dataDir: string;
  pgDataDir: string;
  logsDir: string;
  defaultBackupDir: string;
  secretsFile: string;
}

export function resolvePaths(dataDirOverride?: string): AppPaths {
  const appData = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming');
  const dataDir = resolve(dataDirOverride ?? process.env.UPSC_DATA_DIR ?? join(appData, 'UPSC-CSE-2027'));
  const paths: AppPaths = {
    dataDir,
    pgDataDir: join(dataDir, 'pgdata'),
    logsDir: join(dataDir, 'logs'),
    defaultBackupDir: resolve(process.env.UPSC_BACKUP_DIR ?? join(homedir(), 'Documents', 'UPSC-Backups')),
    secretsFile: join(dataDir, 'db-secret.json'),
  };
  mkdirSync(paths.dataDir, { recursive: true });
  mkdirSync(paths.logsDir, { recursive: true });
  return paths;
}

/** Local database credentials, generated once and stored next to the data. */
export function loadDbSecret(paths: AppPaths): { user: string; password: string; database: string } {
  if (existsSync(paths.secretsFile)) {
    return JSON.parse(readFileSync(paths.secretsFile, 'utf8'));
  }
  const secret = { user: 'upsc', password: randomBytes(24).toString('base64url'), database: 'upsc' };
  writeFileSync(paths.secretsFile, JSON.stringify(secret), { mode: 0o600 });
  return secret;
}

export interface CliArgs {
  port: number;
  token: string;
  dataDir?: string;
}

export function parseArgs(argv: string[]): CliArgs {
  const get = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const token = get('--token') ?? process.env.UPSC_TOKEN;
  if (!token || token.length < 8) throw new Error('A --token of at least 8 characters is required');
  const port = Number(get('--port') ?? '0');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid --port');
  const backupDir = get('--backup-dir');
  if (backupDir) process.env.UPSC_BACKUP_DIR = backupDir;
  return { port, token, dataDir: get('--data-dir') };
}
