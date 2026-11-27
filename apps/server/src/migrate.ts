import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

export interface Migration {
  name: string;
  sql: string;
  checksum: string;
}

export function readMigrations(dir: string): Migration[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((d) => /^\d{4}_[a-z0-9_]+$/.test(d))
    .sort()
    .map((name) => {
      // Normalise line endings so a Git checkout (CRLF/LF) never changes the checksum.
      const sql = readFileSync(join(dir, name, 'migration.sql'), 'utf8').replace(/\r\n/g, '\n');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

const LEDGER = `CREATE TABLE IF NOT EXISTS app_migrations (
  name text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
)`;

export async function pendingMigrations(client: pg.Client, all: Migration[]): Promise<Migration[]> {
  await client.query(LEDGER);
  const { rows } = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM app_migrations');
  const applied = new Map(rows.map((r) => [r.name, r.checksum]));
  for (const [name, checksum] of applied) {
    const m = all.find((x) => x.name === name);
    if (!m) throw new Error(`Database has migration "${name}" that this app version does not know. Is the app older than the data?`);
    if (m.checksum !== checksum) throw new Error(`Migration "${name}" was modified after being applied.`);
  }
  return all.filter((m) => !applied.has(m.name));
}

/** Applies each pending migration in its own transaction, in order. */
export async function applyMigrations(client: pg.Client, pending: Migration[]): Promise<string[]> {
  const done: string[] = [];
  for (const m of pending) {
    await client.query('BEGIN');
    try {
      await client.query(m.sql);
      await client.query('INSERT INTO app_migrations (name, checksum) VALUES ($1, $2)', [m.name, m.checksum]);
      await client.query('COMMIT');
      done.push(m.name);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${m.name} failed: ${(err as Error).message}`);
    }
  }
  return done;
}
