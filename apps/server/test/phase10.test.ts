/**
 * Phase 10 against a real embedded Postgres: explorer rows, saved views
 * (D-110), audited bulk actions with exact counts, global search with the
 * private-DAF rule (D-117), alert lifecycle and once-a-day notification
 * (D-111, D-112), exports matching the screen with CSV safety and real .xlsx
 * (D-114), the everything export (D-118), automatic backups and verification
 * (D-116).
 */
import ExcelJS from 'exceljs';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyFilters } from '@upsc/core';
import * as al from '../src/alertsService.js';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { autoBackup, listBackups, verifyBackup } from '../src/backup.js';
import { resolvePaths } from '../src/config.js';
import * as cu from '../src/customise.js';
import * as ex from '../src/exports.js';
import * as iv from '../src/interview.js';
import * as pl from '../src/planner.js';
import * as pr from '../src/practice.js';
import * as rv from '../src/revision.js';
import { appRouter } from '../src/router.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-p10-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
const out = join(root, 'out');
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
const NOW = at('2026-12-03T20:00:00');
const caller = () => appRouter.createCaller({ app });
let a = '';
let b = '';
let c = '';

beforeAll(async () => {
  app = await bootApp(paths);
  mkdirSync(out, { recursive: true });
  a = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
  b = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'DPSP' })).id;
  c = (await caller().editor.create({ subjectKey: 'history', parentId: null, title: 'Revolt of 1857' })).id;
  await pr.saveSet(P(), null, { kind: 'PRACTICE', name: 'FR', date: '2026-12-02', source: 'COACHING', entry: 'TALLY', status: 'DONE', tallies: [{ nodeId: a, correct: 2, incorrect: 8, skipped: 0 }] }, NOW);
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('explorer, views, bulk, search', () => {
  it('explorer rows carry each topic’s metrics', async () => {
    const rows = await cu.explorerRows(P(), NOW);
    expect(rows.map((r) => r.topic).sort()).toEqual(['DPSP', 'Fundamental Rights', 'Revolt of 1857']);
    expect(rows.find((r) => r.id === a)).toMatchObject({ subject: 'Polity', mcqAttempted: 10, mcqAccuracy: 20, weak: true, revision: 'NONE' });
  });

  it('six built-in views; custom views save; built-ins cannot be deleted but can be reset (D-110)', async () => {
    const v = await cu.views(P());
    expect(v.map((x) => x.name)).toEqual(['Essential', 'Detailed analysis', 'Prelims focus', 'Mains focus', 'Revision focus', 'Weekly performance']);
    const ess = v[0]!;
    expect(ess.isDefault).toBe(true);
    await expect(cu.deleteView(P(), ess.id)).rejects.toThrow(/Built-in/);
    await cu.saveView(P(), ess.id, { name: 'Essential', state: { ...ess.state, group: 'none' } });
    expect((await cu.views(P()))[0]!.state.group).toBe('none');
    await cu.resetView(P(), ess.id);
    expect((await cu.views(P()))[0]!.state.group).toBe('subject');
    const mine = await cu.saveView(P(), null, { name: 'My weak list', state: { ...ess.state, filters: { weakOnly: true } } });
    await expect(cu.saveView(P(), null, { name: 'My weak list' })).rejects.toThrow(/already exists/);
    await cu.setDefaultView(P(), mine.id);
    expect((await cu.views(P())).filter((x) => x.isDefault).map((x) => x.name)).toEqual(['My weak list']);
    await cu.deleteView(P(), mine.id);
  });

  it('bulk actions go through the normal paths and are audited with exact counts', async () => {
    const r1 = await cu.bulk(P(), [a, b], { kind: 'manualStatus', status: 'NEEDS_REVISION' }, NOW);
    expect(r1).toEqual({ selected: 2, done: 2, skipped: [] });
    expect((await cu.explorerRows(P(), NOW)).filter((r) => r.status === 'NEEDS_REVISION').length).toBe(2);
    await cu.bulk(P(), [a, b, c], { kind: 'priority', priority: 'HIGH' }, NOW);
    const r2 = await cu.bulk(P(), [a], { kind: 'startRevision' }, NOW);
    expect(r2.done).toBe(1);
    const r3 = await cu.bulk(P(), [a, b], { kind: 'startRevision' }, NOW);
    expect(r3).toMatchObject({ selected: 2, done: 1 });
    expect(r3.skipped[0]).toMatch(/already has a track/);
    const r4 = await cu.bulk(P(), [a, c], { kind: 'addToPlanner', date: '2026-12-04' }, NOW);
    expect(r4.done).toBe(2);
    expect((await pl.day(P(), '2026-12-04', NOW)).tasks.map((t) => t.title).sort()).toEqual(['Fundamental Rights', 'Revolt of 1857']);
    const audits = await P().auditLog.findMany({ where: { entityType: 'Bulk' }, orderBy: { at: 'asc' } });
    expect(audits.map((x) => [x.action, (x.changes as { done: number }).done])).toEqual([['bulk-manualStatus', 2], ['bulk-priority', 3], ['bulk-startRevision', 1], ['bulk-startRevision', 1], ['bulk-addToPlanner', 2]]);
  });

  it('search spans types; private DAF entries never appear (D-117)', async () => {
    const hobbies = (await iv.daf(P())).sections.find((s) => s.name === 'Hobbies & interests')!.id;
    await iv.saveEntry(P(), null, { sectionId: hobbies, title: 'Rights activism club', status: 'READY', isPrivate: true });
    await iv.saveEntry(P(), null, { sectionId: hobbies, title: 'Rights quiz team', status: 'READY', isPrivate: false });
    const g = await cu.search(P(), 'rights');
    const titles = g.flatMap((x) => x.items.map((i) => i.title));
    expect(titles).toContain('Fundamental Rights');
    expect(titles).toContain('Rights quiz team');
    expect(titles).not.toContain('Rights activism club');
    expect(await cu.search(P(), 'r')).toEqual([]);
  });
});

describe('alerts (D-111, D-112)', () => {
  it('an overdue revision raises one alert; snooze holds it; it returns; completion resolves it', async () => {
    // Track on "a" started 2026-12-03 → Revision 1 due 12-04; overdue by 12-06.
    let l = await al.list(P(), at('2026-12-06T09:00:00'));
    const od = l.active.find((x) => x.type === 'REVISION_OVERDUE')!;
    expect(od.detail).toBe('Fundamental Rights (2 d), DPSP (2 d)'); // both tracks started by the bulk action
    l = await al.list(P(), at('2026-12-06T10:00:00'));
    expect(l.active.filter((x) => x.type === 'REVISION_OVERDUE')).toHaveLength(1); // updated, not duplicated
    await al.snooze(P(), od.id, 1, at('2026-12-06T10:00:00'));
    expect((await al.list(P(), at('2026-12-06T11:00:00'))).snoozed.map((x) => x.id)).toContain(od.id);
    expect((await al.list(P(), at('2026-12-07T09:00:00'))).active.map((x) => x.id)).toContain(od.id); // back after the snooze
    const overdue = (await rv.due(P(), at('2026-12-07T09:00:00'))).overdue;
    await rv.complete(P(), overdue[0]!.id, { check: { method: 'RECALL', rating: 4 }, durationMin: 10 }, at('2026-12-07T09:30:00'));
    expect((await al.list(P(), at('2026-12-07T09:40:00'))).active.find((x) => x.id === od.id)!.title).toBe('1 revision overdue'); // still one issue, updated
    await rv.complete(P(), overdue[1]!.id, { check: { method: 'RECALL', rating: 4 }, durationMin: 10 }, at('2026-12-07T09:45:00'));
    l = await al.list(P(), at('2026-12-07T10:00:00'));
    expect(l.active.map((x) => x.type)).not.toContain('REVISION_OVERDUE');
    expect(l.history.map((x) => x.id)).toContain(od.id);
  });

  it('disabled rules raise nothing; notifications at most once a day', async () => {
    const r = await al.rules(P());
    await al.setRules(P(), { ...r, WEAK_SUBJECT: { enabled: false }, TASKS_UNFINISHED: { enabled: false, minCount: 1 } });
    const l = await al.list(P(), at('2026-12-07T12:00:00'));
    expect(l.active.map((x) => x.type)).not.toContain('WEAK_SUBJECT');
    await al.setRules(P(), { ...r, TASKS_UNFINISHED: { enabled: true, minCount: 1 } });
    const n1 = await al.takeNotification(P(), at('2026-12-08T09:00:00')); // the 12-04 bulk tasks are now unfinished
    expect(n1).not.toBeNull();
    expect(await al.takeNotification(P(), at('2026-12-08T18:00:00'))).toBeNull();
    await expect(al.setRules(P(), { ...r, HOURS_LOW: { enabled: true, belowPercent: 0 } })).rejects.toThrow(/between 1 and 100/);
  });
});

describe('exports (D-113–D-115, D-118)', () => {
  it('a filtered syllabus export has exactly the rows on screen; CSV blocks formulas', async () => {
    await caller().editor.create({ subjectKey: 'polity', parentId: null, title: '=cmd|calc' });
    const filters = { subjectIds: [(await P().subject.findUniqueOrThrow({ where: { key: 'polity' } })).id] };
    const screen = applyFilters(await cu.explorerRows(P(), NOW), filters);
    const file = join(out, 'polity.csv');
    const r = await ex.write(P(), 'syllabus', 'csv', file, { explorer: filters, columns: ['topic', 'status', 'mcqAccuracy'] }, NOW);
    expect(r.rows).toEqual([{ sheet: 'Topics', rows: screen.length }]);
    const text = readFileSync(file, 'utf8');
    expect(text.split('\r\n')[0]).toBe('﻿Topic,Status,MCQ %');
    expect(text).toContain("'=cmd|calc");
    await expect(ex.write(P(), 'syllabus', 'csv', 'relative.csv', {}, NOW)).rejects.toThrow(/full file path/);
    await expect(ex.write(P(), 'syllabus', 'csv', join(out, 'x.xlsx'), {}, NOW)).rejects.toThrow(/\.csv/);
  });

  it('writes a real .xlsx with one sheet per table and a frozen header (D-114)', async () => {
    const file = join(out, 'mocks.xlsx');
    await ex.write(P(), 'mocks', 'xlsx', file, { from: '2026-01-01' }, NOW);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(file);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Prelims tests', 'Mains papers', 'Mock interviews']);
    expect(wb.worksheets[0]!.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });

  it('interview export leaves private DAF entries out', async () => {
    const d = await ex.build(P(), 'interview', {}, NOW);
    const daf = d.sheets.find((s) => s.name === 'DAF')!;
    expect(daf.rows.map((r) => r[1])).toContain('Rights quiz team');
    expect(daf.rows.map((r) => r[1])).not.toContain('Rights activism club');
    expect(daf.rows.at(-1)![0]).toBe('1 private entry left out');
  });

  it('every dataset builds; the everything export writes CSVs, a backup and a README (D-118)', async () => {
    for (const k of ex.DATASETS) expect((await ex.build(P(), k, {}, NOW)).sheets.length).toBeGreaterThan(0);
    const r = await ex.writeEverything(P(), out, { connectionString: app.db.connectionString, appVersion: 'test' }, NOW);
    const files = readdirSync(r.folder);
    expect(files.filter((f) => f.endsWith('.csv')).length).toBeGreaterThanOrEqual(ex.DATASETS.length);
    expect(files.some((f) => f.endsWith('.upscbak.json.gz'))).toBe(true);
    expect(files).toContain('README.txt');
  });
});

describe('backups (D-116)', () => {
  it('one automatic backup per day, keep N, never touching manual ones; verify reads it back', async () => {
    const dir = join(root, 'auto');
    mkdirSync(dir, { recursive: true });
    const local = (iso: string) => iso.slice(0, 10);
    const run = (today: string, keep = 2) => autoBackup({ connectionString: app.db.connectionString, backupDir: dir, appVersion: 'test', today, localDate: () => today, keep });
    expect((await run('2026-12-01')).created).not.toBeNull();
    expect((await run('2026-12-01')).created).toBeNull(); // same day
    await autoBackup({ connectionString: app.db.connectionString, backupDir: dir, appVersion: 'test', today: '2026-12-02', localDate: local, keep: 2 });
    await autoBackup({ connectionString: app.db.connectionString, backupDir: dir, appVersion: 'test', today: '2099-01-01', localDate: local, keep: 2 });
    const autos = listBackups(dir).filter((x) => x.reason === 'scheduled');
    expect(autos.length).toBe(2);
    const v = verifyBackup(autos[0]!.path);
    expect(v).toMatchObject({ ok: true, reason: 'scheduled', problems: [] });
    expect(v.rows).toBeGreaterThan(0);
    expect(existsSync(dir)).toBe(true);
  });

  it('two automatic backups requested at the same moment create only one', async () => {
    const dir = join(root, 'race');
    mkdirSync(dir, { recursive: true });
    const opts = { connectionString: app.db.connectionString, backupDir: dir, appVersion: 'test', today: '2026-12-05', localDate: () => '2026-12-05', keep: 14 };
    const [x, y] = await Promise.all([autoBackup(opts), autoBackup(opts)]);
    expect([x.created, y.created].filter(Boolean)).toHaveLength(1);
    expect(listBackups(dir).filter((b) => b.reason === 'scheduled')).toHaveLength(1);
  });
});
