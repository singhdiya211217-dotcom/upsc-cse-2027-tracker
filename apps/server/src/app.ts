import { createPrisma, migrationsDir, type PrismaClient } from '@upsc/db';
import pg from 'pg';
import { createBackup } from './backup.js';
import { loadDbSecret, type AppPaths } from './config.js';
import { log } from './log.js';
import { applyMigrations, pendingMigrations, readMigrations, type Migration } from './migrate.js';
import { startDatabase, type DbHandle } from './postgres.js';
import { seedStructure } from './seed.js';
import { markCrossedAppClose } from './studyTime.js';

export const APP_VERSION = '0.1.0';

/** Everything the API needs. `prisma` is swapped out during a restore. */
export interface AppContext {
  paths: AppPaths;
  db: DbHandle;
  prisma: PrismaClient;
  migrations: Migration[];
  /** true while a restore is in progress — API calls are rejected */
  maintenance: boolean;
  startedAt: Date;
}

export async function backupDirOf(ctx: Pick<AppContext, 'prisma' | 'paths'>): Promise<string> {
  const profile = await ctx.prisma.profile.findFirst({ select: { backupDirectory: true } });
  return profile?.backupDirectory || ctx.paths.defaultBackupDir;
}

/** Start Postgres, migrate (with a safety backup if data exists), seed. */
export async function bootApp(paths: AppPaths): Promise<AppContext> {
  const secret = loadDbSecret(paths);
  const db = await startDatabase({ dataDir: paths.pgDataDir, ...secret });
  try {
    const migrations = readMigrations(migrationsDir);
    const client = new pg.Client({ connectionString: db.connectionString });
    await client.connect();
    try {
      const pending = await pendingMigrations(client, migrations);
      const { rows } = await client.query<{ n: string }>('SELECT count(*)::text AS n FROM app_migrations');
      const hasData = Number(rows[0]?.n ?? 0) > 0;
      if (pending.length && hasData) {
        // Pre-migration safety backup. Backup folder comes from the profile when it exists.
        let backupDir = paths.defaultBackupDir;
        try {
          const r = await client.query<{ backupDirectory: string | null }>('SELECT "backupDirectory" FROM "Profile" LIMIT 1');
          backupDir = r.rows[0]?.backupDirectory || backupDir;
        } catch {
          /* older schema without Profile */
        }
        const b = await createBackup({ connectionString: db.connectionString, backupDir, reason: 'pre-migration', appVersion: APP_VERSION });
        log('info', 'Pre-migration backup written', { file: b.fileName });
      }
      const applied = await applyMigrations(client, pending);
      if (applied.length) log('info', 'Migrations applied', { applied });
    } finally {
      await client.end();
    }

    const prisma = createPrisma(db.connectionString);
    await seedStructure(prisma);
    // A timer still open from the last run crossed an app close (D-059).
    await markCrossedAppClose(prisma);
    return { paths, db, prisma, migrations, maintenance: false, startedAt: new Date() };
  } catch (err) {
    await db.stop();
    throw err;
  }
}

export async function shutdownApp(ctx: AppContext): Promise<void> {
  await ctx.prisma.$disconnect().catch(() => {});
  await ctx.db.stop();
}
