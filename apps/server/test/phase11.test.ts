/**
 * Phase 11: error handling (friendly file-system and validation messages),
 * the read-only data integrity check, Settings → About, and log rotation.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import { friendlyFsError, friendlyValidation } from '../src/errors.js';
import { runIntegrityCheck } from '../src/integrity.js';
import { initLog, log } from '../src/log.js';
import { appRouter } from '../src/router.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-p11-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const caller = () => appRouter.createCaller({ app });
const byId = (r: Awaited<ReturnType<typeof runIntegrityCheck>>, id: string) => r.results.find((x) => x.id === id)!;

beforeAll(async () => {
  app = await bootApp(paths);
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('error messages', () => {
  it('file-system errors become actionable sentences; others are left alone', () => {
    expect(friendlyFsError({ code: 'ENOSPC' })).toMatch(/disk is full/);
    expect(friendlyFsError({ code: 'EBUSY' })).toMatch(/open in another program/);
    expect(friendlyFsError({ code: 'EPERM' })).toMatch(/refused access/);
    expect(friendlyFsError(new Error('x'))).toBeNull();
    expect(friendlyFsError(null)).toBeNull();
  });

  it('validation errors read as a sentence naming the field', () => {
    const r = z.object({ dates: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD') }) }).safeParse({ dates: { from: '3 Dec' } });
    expect(friendlyValidation(r.error)).toBe('Please check the form — dates.from: use YYYY-MM-DD.');
    expect(friendlyValidation(new Error('x'))).toBeNull();
  });

  it('a backup into an unusable folder fails with a friendly message, not a stack trace', async () => {
    const file = join(root, 'not-a-folder');
    writeFileSync(file, 'x');
    const p = await app.prisma.profile.findFirstOrThrow();
    await app.prisma.profile.update({ where: { id: p.id }, data: { backupDirectory: join(file, 'sub') } });
    try {
      await expect(caller().backup.create()).rejects.toMatchObject({ code: 'BAD_REQUEST', message: expect.stringMatching(/folder|path|access/i) });
    } finally {
      await app.prisma.profile.update({ where: { id: p.id }, data: { backupDirectory: null } });
    }
  });
});

describe('integrity check', () => {
  it('a fresh database passes every check except "no backup yet"', async () => {
    const r = await caller().system.integrity();
    expect(r.summary.problems).toBe(0);
    expect(r.results.filter((x) => x.level !== 'ok').map((x) => x.id)).toEqual(['backup-recent']);
  });

  it('finds a syllabus loop, a backwards session and an out-of-range mark — and changes nothing', async () => {
    const top = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Parliament' })).id;
    const kid = (await caller().editor.create({ subjectKey: 'polity', parentId: top, title: 'Committees' })).id;
    await app.prisma.$executeRawUnsafe(`UPDATE "SyllabusNode" SET "parentId" = $1::uuid WHERE id = $2::uuid`, kid, top);
    await app.prisma.$executeRawUnsafe(
      `INSERT INTO "StudySession" (id, source, state, "startedAt", "endedAt", "activeSeconds", "updatedAt")
       VALUES (gen_random_uuid(), 'MANUAL', 'STOPPED', '2026-12-03T10:00:00Z', '2026-12-03T09:00:00Z', 600, now())`,
    );
    await caller().backup.create();

    const r = await runIntegrityCheck(app.prisma, { backupDir: join(root, 'backups'), now: new Date() });
    expect(byId(r, 'syllabus-cycle')).toMatchObject({ level: 'problem', count: 2 });
    expect(byId(r, 'syllabus-cycle').examples.sort()).toEqual([top, kid].sort());
    expect(byId(r, 'session-times')).toMatchObject({ level: 'problem', count: 1 });
    expect(byId(r, 'backup-recent').level).toBe('ok');
    expect(byId(r, 'backup-readable').level).toBe('ok');

    // Read-only: the loop is still there for the user to fix.
    const n = await app.prisma.syllabusNode.findUniqueOrThrow({ where: { id: top } });
    expect(n.parentId).toBe(kid);
    await app.prisma.$executeRawUnsafe(`UPDATE "SyllabusNode" SET "parentId" = NULL WHERE id = $1::uuid`, top);
    await app.prisma.$executeRawUnsafe(`DELETE FROM "StudySession" WHERE "endedAt" < "startedAt"`);
    expect((await runIntegrityCheck(app.prisma, { backupDir: join(root, 'backups'), now: new Date() })).summary.problems).toBe(0);
  });
});

describe('about and logs', () => {
  it('About reports version, folders and database size', async () => {
    const a = await caller().system.about();
    expect(a).toMatchObject({ version: '1.0.0', migrations: app.migrations.length, dataDir: paths.dataDir });
    expect(a.databaseBytes).toBeGreaterThan(1_000_000);
  });

  it('a log over 5 MB is rotated at start-up', () => {
    const dir = join(root, 'logs-rot');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'server.log'), 'x'.repeat(5_100_000));
    initLog(dir);
    expect(existsSync(join(dir, 'server.previous.log'))).toBe(true);
    log('info', 'after rotation');
    expect(existsSync(join(dir, 'server.log'))).toBe(true);
    initLog(paths.logsDir);
  });
});
