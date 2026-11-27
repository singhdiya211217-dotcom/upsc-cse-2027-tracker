/**
 * Foundation integration tests against a real, throwaway embedded Postgres:
 * boot + migrate + seed, settings persistence with audit, backup/restore
 * round trip, damaged-backup rejection, restart persistence, and the HTTP
 * token gate.
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { createBackup, listBackups, readBackup } from '../src/backup.js';
import { resolvePaths } from '../src/config.js';
import { startHttp } from '../src/http.js';
import { appRouter } from '../src/router.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-test-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const caller = () => appRouter.createCaller({ app });

beforeAll(async () => {
  app = await bootApp(paths);
});

afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('boot', () => {
  it('migrates and seeds the exam structure', async () => {
    const s = await caller().settings.get();
    expect(s.timezone).toBe('Asia/Kolkata');
    expect(s.targets.dailyTargetMinutes).toBe(480);
    expect(s.targets.fixedRestDays).toEqual([]);
    expect(s.weeklyTargetMinutes).toBe(480 * 7);
    const stages = Object.fromEntries(s.cycle!.stages.map((st) => [st.kind, st]));
    expect(stages.PRELIMS!.startDate).toBe('2027-05-23');
    expect(stages.MAINS!.startDate).toBe('2027-08-20');
    expect(stages.INTERVIEW!.startDate).toBeNull();
    expect(stages.PRELIMS!.papers.map((p) => p.code)).toEqual(['PRE_GS1', 'PRE_CSAT']);
    expect(stages.MAINS!.papers).toHaveLength(7);
    const subjects = await caller().exam.subjects();
    expect(subjects).toHaveLength(16);
    expect(subjects.find((x) => x.key === 'history-optional')?.isOptional).toBe(true);
  });

  it('seeding is idempotent and never duplicates or overwrites', async () => {
    await caller().settings.updateTargets({ dailyTargetMinutes: 420, weeklyTargetMinutesOverride: null, fixedRestDays: [] });
    const { seedStructure } = await import('../src/seed.js');
    await seedStructure(app.prisma);
    expect(await app.prisma.subject.count()).toBe(16);
    expect(await app.prisma.paper.count()).toBe(9);
    expect((await caller().settings.get()).targets.dailyTargetMinutes).toBe(420);
  });

  it('dashboard reports honest empty data', async () => {
    const d = await caller().dashboard.summary();
    expect(d.syllabus).toEqual({ subjects: 16, nodes: 0 });
    expect(d.countdowns.find((c) => c.kind === 'INTERVIEW')?.daysLeft).toBeNull();
  });
});

describe('settings', () => {
  it('validates and audits target changes', async () => {
    await expect(caller().settings.updateTargets({ dailyTargetMinutes: 2000, weeklyTargetMinutesOverride: null, fixedRestDays: [] })).rejects.toThrow();
    await caller().settings.updateTargets({ dailyTargetMinutes: 480, weeklyTargetMinutesOverride: null, fixedRestDays: [7, 7] });
    const s = await caller().settings.get();
    expect(s.targets.fixedRestDays).toEqual([7]);
    expect(s.weeklyTargetMinutes).toBe(480 * 6);
    const audit = await caller().audit.recent({ limit: 5 });
    expect(audit[0]?.action).toBe('update-targets');
    expect((audit[0]?.changes as Record<string, unknown>).fixedRestDays).toEqual({ from: [], to: [7] });
  });

  it('rejects an end date before the start date', async () => {
    const mains = (await caller().settings.get()).cycle!.stages.find((s) => s.kind === 'MAINS')!;
    await expect(caller().settings.updateStageDates({ stageId: mains.id, dates: { startDate: '2027-08-20', endDate: '2027-08-01' } })).rejects.toThrow();
    await caller().settings.updateStageDates({ stageId: mains.id, dates: { startDate: '2027-08-20', endDate: '2027-08-29' } });
    expect((await caller().settings.get()).cycle!.stages.find((s) => s.kind === 'MAINS')!.endDate).toBe('2027-08-29');
  });

  it('rejects unknown timezones', async () => {
    await expect(caller().settings.updateTimezone({ timezone: 'Mars/Olympus' })).rejects.toThrow();
  });
});

describe('backup & restore', () => {
  it('round-trips every record and takes a safety backup first', async () => {
    const before = await caller().settings.get();
    const backup = await caller().backup.create();
    expect(backup.rowCounts.Subject).toBe(16);

    await caller().settings.updateTargets({ dailyTargetMinutes: 600, weeklyTargetMinutesOverride: 3000, fixedRestDays: [1] });
    await caller().settings.updateTimezone({ timezone: 'UTC' });

    const r = await caller().backup.restore({ path: backup.path });
    expect(r.safetyBackup).toMatch(/pre-restore/);
    const after = await caller().settings.get();
    expect(after.targets).toEqual(before.targets);
    expect(after.timezone).toBe('Asia/Kolkata');
    expect(after.cycle!.stages.map((s) => [s.kind, s.startDate, s.endDate])).toEqual(before.cycle!.stages.map((s) => [s.kind, s.startDate, s.endDate]));

    // The safety backup holds the pre-restore state, so the restore can be undone.
    const safety = listBackups(process.env.UPSC_BACKUP_DIR!).find((b) => b.reason === 'pre-restore')!;
    const undo = await caller().backup.restore({ path: safety.path });
    expect(undo.restoredRows).toBeGreaterThan(0);
    expect((await caller().settings.get()).timezone).toBe('UTC');
  });

  it('refuses a damaged backup and leaves data untouched', async () => {
    const good = await createBackup({ connectionString: app.db.connectionString, backupDir: process.env.UPSC_BACKUP_DIR!, reason: 'manual', appVersion: 'test' });
    const parsed = JSON.parse(gunzipSync(readFileSync(good.path)).toString());
    parsed.tables.Profile[0].timezone = 'Tampered/Zone';
    const bad = join(root, 'tampered.upscbak.json.gz');
    writeFileSync(bad, gzipSync(JSON.stringify(parsed)));
    expect(() => readBackup(bad)).toThrow(/checksum/);
    const tzBefore = (await caller().settings.get()).timezone;
    await expect(caller().backup.restore({ path: bad })).rejects.toThrow(/checksum/);
    expect((await caller().settings.get()).timezone).toBe(tzBefore);
  });

  it('refuses a non-backup file', async () => {
    const junk = join(root, 'junk.gz');
    writeFileSync(junk, 'not a backup');
    await expect(caller().backup.inspect({ path: junk })).rejects.toThrow(/not a readable/);
  });
});

describe('persistence across restart', () => {
  it('keeps data after a full stop and start', async () => {
    await caller().settings.updateTargets({ dailyTargetMinutes: 555, weeklyTargetMinutesOverride: null, fixedRestDays: [] });
    await shutdownApp(app);
    // A graceful stop removes the lock file; a forced kill would leave it behind.
    expect(existsSync(join(paths.pgDataDir, 'postmaster.pid'))).toBe(false);
    app = await bootApp(paths);
    expect((await caller().settings.get()).targets.dailyTargetMinutes).toBe(555);
    expect(await app.prisma.subject.count()).toBe(16);
  });
});

describe('http gate', () => {
  it('rejects requests without the token and from foreign origins', async () => {
    const { server, port } = await startHttp(app, { port: 0, token: 'secret-token-xyz' });
    try {
      const url = `http://127.0.0.1:${port}/system.health`;
      expect((await fetch(url)).status).toBe(401);
      expect((await fetch(url, { headers: { 'x-upsc-token': 'wrong-token-xyz' } })).status).toBe(401);
      expect((await fetch(url, { headers: { 'x-upsc-token': 'secret-token-xyz', origin: 'https://evil.example' } })).status).toBe(403);
      const ok = await fetch(url, { headers: { 'x-upsc-token': 'secret-token-xyz', origin: 'http://tauri.localhost' } });
      expect(ok.status).toBe(200);
      expect(ok.headers.get('access-control-allow-origin')).toBe('http://tauri.localhost');
    } finally {
      server.close();
    }
  });
});
