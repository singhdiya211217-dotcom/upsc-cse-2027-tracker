/** The real committed import files load and finalise on their own, once. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { autoImport } from '../src/autoImport.js';
import { resolvePaths } from '../src/config.js';
import * as imp from '../src/syllabusImport.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-auto-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
delete process.env.UPSC_IMPORT_DIR;
let app: AppContext;

beforeAll(async () => {
  app = await bootApp(resolvePaths(join(root, 'data')));
}, 180_000);
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

it('imports every source once', async () => {
  await autoImport(app);
  const status = await imp.status(app.prisma, imp.defaultImportDir());
  for (const s of status) expect(s.finalizedAt, s.source).not.toBeNull();
  expect(status.every((s) => s.counts!.pending === 0)).toBe(true);
  // Every listed merge matched its row: 35 single, 3 double, 1 triple.
  expect(status.find((s) => s.source === 'COMPILATION')!.counts!.merged).toBe(41);
  const nodes = await app.prisma.syllabusNode.count();
  expect(nodes).toBeGreaterThan(3000);
  console.log(status.map((s) => [s.source, s.counts]), nodes);

  await autoImport(app);
  expect(await app.prisma.syllabusNode.count()).toBe(nodes);
}, 600_000);
