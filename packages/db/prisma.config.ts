import { defineConfig } from 'prisma/config';

// The app applies migrations itself at startup (apps/server/src/migrate.ts), so
// Prisma's CLI is only used here for `generate` and offline `migrate diff`.
// The schema engine insists on a datasource even for offline diffs; this
// placeholder is never connected to.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://offline:offline@127.0.0.1:1/offline',
  },
});
