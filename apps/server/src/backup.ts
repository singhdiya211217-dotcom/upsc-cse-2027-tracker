/**
 * Backups are logical snapshots: every table's rows as JSON, plus the list of
 * migrations the data was written under, gzip-compressed with a SHA-256 checksum.
 *
 * Restore runs in ONE transaction: drop schema → re-apply the backup's migrations →
 * load rows → apply any newer migrations → commit. If anything fails, the
 * database is left exactly as it was.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import pg from 'pg';
import type { Migration } from './migrate.js';

export const BACKUP_FORMAT = 'upsc-tracker-backup';
export const BACKUP_VERSION = 1;
const EXT = '.upscbak.json.gz';

export type BackupReason = 'manual' | 'pre-migration' | 'pre-restore' | 'pre-import' | 'scheduled';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  appVersion: string;
  createdAt: string;
  reason: BackupReason;
  migrations: string[];
  checksum: string;
  rowCounts: Record<string, number>;
  tables: Record<string, unknown[]>;
}

export interface BackupInfo {
  fileName: string;
  path: string;
  createdAt: string;
  reason: BackupReason;
  sizeBytes: number;
  migrations: string[];
  rowCounts: Record<string, number>;
}

const quoteIdent = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function userTables(client: pg.Client): Promise<string[]> {
  const { rows } = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'app_migrations'
     ORDER BY table_name`,
  );
  return rows.map((r) => r.table_name);
}

function checksumOf(tables: Record<string, unknown[]>): string {
  return createHash('sha256').update(JSON.stringify(tables)).digest('hex');
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

export async function createBackup(opts: {
  connectionString: string;
  backupDir: string;
  reason: BackupReason;
  appVersion: string;
  now?: Date;
}): Promise<BackupInfo> {
  const client = new pg.Client({ connectionString: opts.connectionString });
  await client.connect();
  try {
    // Repeatable-read gives a consistent snapshot across all tables.
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const tables: Record<string, unknown[]> = {};
    const rowCounts: Record<string, number> = {};
    for (const t of await userTables(client)) {
      const { rows } = await client.query<{ data: unknown[] | null }>(`SELECT json_agg(x) AS data FROM ${quoteIdent(t)} x`);
      tables[t] = rows[0]?.data ?? [];
      rowCounts[t] = tables[t].length;
    }
    const mig = await client.query<{ name: string }>('SELECT name FROM app_migrations ORDER BY name');
    await client.query('COMMIT');

    const now = opts.now ?? new Date();
    const file: BackupFile = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: opts.appVersion,
      createdAt: now.toISOString(),
      reason: opts.reason,
      migrations: mig.rows.map((r) => r.name),
      checksum: checksumOf(tables),
      rowCounts,
      tables,
    };
    mkdirSync(opts.backupDir, { recursive: true });
    let fileName = `upsc-${stamp(now)}-${opts.reason}${EXT}`;
    for (let i = 2; existsSync(join(opts.backupDir, fileName)); i++) fileName = `upsc-${stamp(now)}-${opts.reason}-${i}${EXT}`;
    const path = join(opts.backupDir, fileName);
    // Write to a temp name and rename, so a crash never leaves a half-written backup.
    writeFileSync(path + '.partial', gzipSync(JSON.stringify(file)));
    renameSync(path + '.partial', path);
    return { fileName, path, createdAt: file.createdAt, reason: file.reason, sizeBytes: statSync(path).size, migrations: file.migrations, rowCounts };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

export function readBackup(path: string): BackupFile {
  let parsed: BackupFile;
  try {
    parsed = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'));
  } catch {
    throw new Error('This file is not a readable UPSC Tracker backup.');
  }
  if (parsed.format !== BACKUP_FORMAT) throw new Error('This file is not a UPSC Tracker backup.');
  if (parsed.version > BACKUP_VERSION) throw new Error('This backup was made by a newer version of the app.');
  if (checksumOf(parsed.tables) !== parsed.checksum) throw new Error('Backup checksum mismatch — the file is damaged.');
  return parsed;
}

export function listBackups(backupDir: string): BackupInfo[] {
  if (!existsSync(backupDir)) return [];
  const out: BackupInfo[] = [];
  for (const name of readdirSync(backupDir)) {
    if (!name.endsWith(EXT)) continue;
    const path = join(backupDir, name);
    try {
      const b = readBackup(path);
      out.push({ fileName: basename(path), path, createdAt: b.createdAt, reason: b.reason, sizeBytes: statSync(path).size, migrations: b.migrations, rowCounts: b.rowCounts });
    } catch {
      /* unreadable files are skipped, not deleted */
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Restores a backup atomically. The caller must have disconnected Prisma first. */
export async function restoreBackup(opts: {
  connectionString: string;
  backup: BackupFile;
  knownMigrations: Migration[];
}): Promise<{ restoredRows: number; appliedAfter: string[] }> {
  const { backup, knownMigrations } = opts;
  const known = knownMigrations.map((m) => m.name);
  backup.migrations.forEach((name, i) => {
    if (known[i] !== name) throw new Error(`Backup uses schema "${name}", which this app version does not recognise.`);
  });

  const client = new pg.Client({ connectionString: opts.connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('DROP SCHEMA public CASCADE');
    await client.query('CREATE SCHEMA public');
    await client.query(`CREATE TABLE app_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);

    const applyMig = async (m: Migration) => {
      await client.query(m.sql);
      await client.query('INSERT INTO app_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum]);
    };
    for (const m of knownMigrations.slice(0, backup.migrations.length)) await applyMig(m);

    // Load rows with FK triggers deferred so table order does not matter.
    await client.query("SET LOCAL session_replication_role = 'replica'");
    let restoredRows = 0;
    const present = new Set(await userTables(client));
    for (const [table, rows] of Object.entries(backup.tables)) {
      if (!present.has(table)) throw new Error(`Backup contains unknown table "${table}".`);
      if (rows.length === 0) continue;
      await client.query(
        `INSERT INTO ${quoteIdent(table)} SELECT * FROM json_populate_recordset(NULL::${quoteIdent(table)}, $1::json)`,
        [JSON.stringify(rows)],
      );
      restoredRows += rows.length;
    }
    await client.query("SET LOCAL session_replication_role = 'origin'");

    const after = knownMigrations.slice(backup.migrations.length);
    for (const m of after) await applyMig(m);
    await client.query('COMMIT');
    return { restoredRows, appliedAfter: after.map((m) => m.name) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

/** Read a backup back and check it: checksum (in readBackup) and row counts per table. */
export function verifyBackup(path: string) {
  const b = readBackup(path);
  const problems: string[] = [];
  for (const [t, rows] of Object.entries(b.tables)) if ((b.rowCounts[t] ?? rows.length) !== rows.length) problems.push(`${t}: ${rows.length} rows but ${b.rowCounts[t]} recorded`);
  return { ok: problems.length === 0, createdAt: b.createdAt, reason: b.reason, migrations: b.migrations.length, tables: Object.keys(b.tables).length, rows: Object.values(b.tables).reduce((a, r) => a + r.length, 0), problems };
}

/**
 * D-116: one automatic ('scheduled') backup per local day; keep the newest
 * `keep` automatic ones. Manual and pre-migration backups are never pruned.
 */
let autoLock: Promise<unknown> = Promise.resolve();

/** Serialised: concurrent calls (e.g. a reload racing the first load) never create two backups for one day. */
export function autoBackup(opts: Parameters<typeof autoBackupOnce>[0]): ReturnType<typeof autoBackupOnce> {
  const run = autoLock.then(() => autoBackupOnce(opts), () => autoBackupOnce(opts));
  autoLock = run.catch(() => undefined);
  return run;
}

async function autoBackupOnce(opts: { connectionString: string; backupDir: string; appVersion: string; today: string; localDate: (iso: string) => string; keep: number }) {
  const autos = listBackups(opts.backupDir).filter((b) => b.reason === 'scheduled').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  let created: BackupInfo | null = null;
  if (!autos.some((b) => opts.localDate(b.createdAt) === opts.today)) {
    created = await createBackup({ connectionString: opts.connectionString, backupDir: opts.backupDir, reason: 'scheduled', appVersion: opts.appVersion });
    autos.unshift(created);
  }
  const removed: string[] = [];
  for (const old of autos.slice(Math.max(1, opts.keep))) {
    try { unlinkSync(old.path); removed.push(old.fileName); } catch { /* already gone */ }
  }
  return { created: created?.fileName ?? null, removed };
}
