/**
 * Creates a new SQL migration by diffing prisma/schema.prisma against the schema
 * snapshot saved with the previous migration. Needs no database.
 *
 *   npm run db:new-migration -- add_resources
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = join(root, 'migrations');
const schema = join(root, 'prisma', 'schema.prisma');

const name = (process.argv[2] ?? '').trim();
if (!/^[a-z0-9_]+$/.test(name)) {
  console.error('Usage: npm run db:new-migration -- <snake_case_name>');
  process.exit(1);
}
mkdirSync(migrationsDir, { recursive: true });
const existing = readdirSync(migrationsDir).filter((d) => /^\d{4}_/.test(d)).sort();
const last = existing.at(-1);
const next = String(existing.length + 1).padStart(4, '0');

const prismaBin = join(root, '..', '..', 'node_modules', '.bin', process.platform === 'win32' ? 'prisma.cmd' : 'prisma');
const from = last ? ['--from-schema', join(migrationsDir, last, 'schema.snapshot.prisma')] : ['--from-empty'];
const sql = execFileSync(prismaBin, ['migrate', 'diff', ...from, '--to-schema', schema, '--script'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
});

if (!/\S/.test(sql.replace(/--.*$/gm, ''))) {
  console.log('Schema unchanged — no migration created.');
  process.exit(0);
}
const dir = join(migrationsDir, `${next}_${name}`);
if (existsSync(dir)) throw new Error(`${dir} already exists`);
mkdirSync(dir);
writeFileSync(join(dir, 'migration.sql'), sql);
copyFileSync(schema, join(dir, 'schema.snapshot.prisma'));
console.log(`Created ${dir}`);
