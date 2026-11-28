import { PrismaPg } from '@prisma/adapter-pg';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from './generated/client.js';

export * from './generated/client.js';

export function createPrisma(connectionString: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString, max: 5 });
  return new PrismaClient({ adapter });
}

/** Folder holding NNNN_name/migration.sql files, applied by the server at startup. */
export const migrationsDir = process.env.UPSC_MIGRATIONS_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
