/**
 * Phase 3 against a real embedded Postgres: library CRUD (soft delete),
 * pasted structure, unit ticks log chapter pages, page ranges never double
 * count, automatic status, issues and lectures, topic links (resource and
 * unit level), the topic-panel suggestion (D-053), coverage by resources,
 * and backups include resources.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import { appRouter } from '../src/router.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-res-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const call = () => appRouter.createCaller({ app });
const r = () => call().resources;
const ids = {} as Record<'book' | 'paper' | 'fr' | 'art14' | 'art19' | 'dpsp' | 'ch1' | 'ch2' | 'news' | 'video', string>;

beforeAll(async () => {
  app = await bootApp(paths);
  const e = call().editor;
  ids.fr = (await e.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
  ids.art14 = (await e.create({ subjectKey: 'polity', parentId: ids.fr, title: 'Article 14' })).id;
  ids.art19 = (await e.create({ subjectKey: 'polity', parentId: ids.fr, title: 'Article 19' })).id;
  ids.dpsp = (await e.create({ subjectKey: 'polity', parentId: null, title: 'DPSP' })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('library', () => {
  it('creates resources with type defaults and the coaching institute', async () => {
    await call().settings.setCoachingInstitute({ name: 'Sample Academy' });
    ids.book = (await r().create({ type: 'STANDARD_BOOK', name: 'Indian Polity', author: 'Author A', totalPages: 100, subjectKeys: ['polity'] })).id;
    ids.news = (await r().create({ type: 'NEWSPAPER', name: 'Daily paper' })).id;
    ids.video = (await r().create({ type: 'VIDEO_LECTURES', name: 'Polity lectures' })).id;
    const notes = await r().create({ type: 'COACHING_NOTES', name: 'Class notes' });
    const d = await r().detail({ id: notes.id });
    expect(d.institute).toBe('Sample Academy');
    expect((await r().detail({ id: ids.book })).primaryUnit).toBe('CHAPTER');
    expect((await r().detail({ id: ids.news })).primaryUnit).toBe('ISSUE');
    expect((await r().detail({ id: ids.video })).primaryUnit).toBe('LECTURE');
    expect((await r().detail({ id: ids.book })).progress.headline).toMatchObject({ kind: 'no-data' });
  });

  it('filters and searches', async () => {
    expect((await r().list({ type: 'NEWSPAPER' })).map((x) => x.name)).toEqual(['Daily paper']);
    expect((await r().list({ subjectKey: 'polity' })).map((x) => x.name)).toEqual(['Indian Polity']);
    expect((await r().list({ q: 'author a' })).map((x) => x.name)).toEqual(['Indian Polity']);
  });
});

describe('structure and progress', () => {
  it('adds pasted chapters and sections and reports bad lines', async () => {
    await expect(r().pasteStructure({ id: ids.book, text: '  orphan' })).rejects.toThrow(/Line 1/);
    const out = await r().pasteStructure({ id: ids.book, text: 'Ch 1 Rights | 1-40\n  1.1 Equality | 1-20\n  1.2 Freedom | 21-40\nCh 2 DPSP | 41-60' });
    expect(out.added).toBe(4);
    const d = await r().detail({ id: ids.book });
    ids.ch1 = d.units.find((u) => u.title === 'Ch 1 Rights')!.id;
    ids.ch2 = d.units.find((u) => u.title === 'Ch 2 DPSP')!.id;
    expect(d.units.filter((u) => u.parentId === ids.ch1).map((u) => u.title)).toEqual(['1.1 Equality', '1.2 Freedom']);
    expect(d.progress.byKind.CHAPTER).toMatchObject({ done: 0, total: 2 });
    expect(d.progress.byKind.SECTION).toMatchObject({ done: 0, total: 2 });
  });

  it('ticking a chapter logs its pages; pages are never double counted; status follows', async () => {
    await r().addPageRange({ id: ids.book, from: 30, to: 50 });
    let d = await r().detail({ id: ids.book });
    expect(d.status).toBe('IN_PROGRESS');
    expect(d.startedOn).toBeTruthy();
    await r().setUnitDone({ unitId: ids.ch1, done: true });
    d = await r().detail({ id: ids.book });
    expect(d.progress.byKind.PAGE).toMatchObject({ done: 50, total: 100 }); // 1-40 ∪ 30-50
    expect(d.progress.byKind.CHAPTER).toMatchObject({ done: 1, total: 2 });
    expect(d.progress.headline).toMatchObject({ value: 50 });
    await expect(r().deletePageRange({ rangeId: d.pageRanges.find((p) => p.fromUnit)!.id })).rejects.toThrow(/untick the chapter/);
    await r().setUnitDone({ unitId: ids.ch2, done: true });
    d = await r().detail({ id: ids.book });
    expect(d.status).toBe('COMPLETED');
    expect(d.completedOn).toBeTruthy();
    await r().setUnitDone({ unitId: ids.ch2, done: false });
    d = await r().detail({ id: ids.book });
    expect(d.status).toBe('IN_PROGRESS');
    expect(d.progress.byKind.PAGE).toMatchObject({ done: 50 }); // ch2's pages removed again
  });

  it('switching the primary unit changes only the headline', async () => {
    await r().update({ id: ids.book, primaryUnit: 'PAGE' });
    const d = await r().detail({ id: ids.book });
    expect(d.progress.headline).toMatchObject({ value: 50 });
    expect(d.progress.byKind.CHAPTER).toMatchObject({ done: 1, total: 2 });
    await r().update({ id: ids.book, primaryUnit: 'CHAPTER' });
  });

  it('paused resources are never changed automatically', async () => {
    await r().update({ id: ids.book, status: 'PAUSED' });
    await r().setUnitDone({ unitId: ids.ch2, done: true });
    expect((await r().detail({ id: ids.book })).status).toBe('PAUSED');
    await r().setUnitDone({ unitId: ids.ch2, done: false });
    await r().update({ id: ids.book, status: 'IN_PROGRESS' });
  });

  it('newspaper issues and video lectures', async () => {
    const a = await r().addIssues({ id: ids.news, from: '2026-11-01', to: '2026-11-07', every: 'day' });
    expect(a.added).toBe(7);
    expect((await r().addIssues({ id: ids.news, from: '2026-11-05', to: '2026-11-10', every: 'day' })).added).toBe(3); // no duplicates
    const n = await r().detail({ id: ids.news });
    await r().setUnitDone({ unitId: n.units[0]!.id, done: true });
    expect((await r().detail({ id: ids.news })).progress.byKind.ISSUE).toMatchObject({ done: 1, total: 10 });
    await r().addUnit({ resourceId: ids.video, parentId: null, kind: 'LECTURE', title: 'L1 Preamble', durationMin: 60 });
    await r().addUnit({ resourceId: ids.video, parentId: null, kind: 'LECTURE', title: 'L2 Rights', durationMin: 120 });
    const v = await r().detail({ id: ids.video });
    await r().setUnitDone({ unitId: v.units[0]!.id, done: true });
    const v2 = await r().detail({ id: ids.video });
    expect(v2.progress.byKind.LECTURE).toMatchObject({ done: 1, total: 2 });
    expect(v2.progress.videoMinutes).toMatchObject({ done: 60, total: 180 });
  });
});

describe('syllabus links (D-053)', () => {
  it('links a chapter to a topic and suggests the checklist item when it is done', async () => {
    await r().link({ resourceId: ids.book, unitId: ids.ch1, nodeIds: [ids.fr] });
    await r().link({ resourceId: ids.book, unitId: ids.ch1, nodeIds: [ids.fr] }); // idempotent
    const t = await r().forTopic({ nodeId: ids.art14 });
    expect(t.resources).toHaveLength(1);
    expect(t.resources[0]!.units).toEqual([{ id: ids.ch1, title: 'Ch 1 Rights', done: true, inherited: true }]);
    expect(t.suggestions).toEqual([{ label: 'Read standard book', because: ['Indian Polity'] }]);
    // Untick → no suggestion; nothing was ticked on the topic automatically.
    await r().setUnitDone({ unitId: ids.ch1, done: false });
    expect((await r().forTopic({ nodeId: ids.art14 })).suggestions).toEqual([]);
    const topic = await call().editor.topic({ id: ids.art14 });
    expect(topic.checklist.find((c) => c.label === 'Read standard book')!.done).toBe(false);
    await r().setUnitDone({ unitId: ids.ch1, done: true });
  });

  it('coverage by resources counts leaves under linked nodes', async () => {
    let o = await r().overview();
    expect(o.topicCoverage).toEqual({ leaves: 3, covered: 2 });
    expect((await r().uncovered({ subjectKey: 'polity' })).map((x) => x.path.join(' › '))).toEqual(['DPSP']);
    await r().link({ resourceId: ids.video, unitId: null, nodeIds: [ids.dpsp] });
    o = await r().overview();
    expect(o.topicCoverage).toEqual({ leaves: 3, covered: 3 });
    expect(o.byType.STANDARD_BOOK).toBe(1);
    expect(o.pendingChapters).toBe(1);
  });

  it('unlinking and deleting units removes links', async () => {
    const d = await r().detail({ id: ids.video });
    await r().unlink({ linkId: d.links[0]!.id });
    expect((await r().overview()).topicCoverage.covered).toBe(2);
    await r().deleteUnit({ unitId: ids.ch1 });
    expect((await r().forTopic({ nodeId: ids.art14 })).resources).toHaveLength(0);
  });
});

describe('delete, restore and backups', () => {
  it('soft delete hides a resource and restore brings it back with its progress', async () => {
    await r().delete({ id: ids.news });
    expect((await r().list({})).map((x) => x.name)).not.toContain('Daily paper');
    expect((await r().list({ deleted: true })).map((x) => x.name)).toContain('Daily paper');
    await r().restore({ id: ids.news });
    expect((await r().detail({ id: ids.news })).progress.byKind.ISSUE).toMatchObject({ done: 1 });
  });

  it('backups include resources, units and page ranges', async () => {
    const b = await call().backup.create();
    expect(b.rowCounts.Resource).toBe(4);
    expect(b.rowCounts.ResourceUnit).toBeGreaterThan(5);
    expect(b.rowCounts.ResourcePageRange).toBeGreaterThan(0);
    await r().update({ id: ids.book, name: 'Renamed' });
    await call().backup.restore({ path: b.path });
    expect((await r().detail({ id: ids.book })).name).toBe('Indian Polity');
  });

  it('every change is audited', async () => {
    const a = await call().audit.recent({ limit: 200 });
    for (const action of ['resource-create', 'units-paste', 'unit-done', 'pages-read', 'link-topics', 'resource-status-auto']) expect(a.some((x) => x.action === action)).toBe(true);
  });
});
