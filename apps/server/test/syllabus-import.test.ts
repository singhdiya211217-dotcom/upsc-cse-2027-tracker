/**
 * Syllabus import against a real embedded Postgres: load, bulk approve (flagged
 * rows skipped), merge/split/indent/outdent/reject/undo, finalise with full
 * traceability, re-load keeps decisions, and the real History Optional file.
 */
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import { appRouter } from '../src/router.js';
import { stableKey } from '../../../packages/syllabus/src/common.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-import-'));
const importDir = join(root, 'import');
mkdirSync(importDir);
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
process.env.UPSC_IMPORT_DIR = importDir;
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const api = () => appRouter.createCaller({ app });

const k = (n: string) => stableKey('T', n);
type Draft = { key: string; parentKey: string | null; title: string; kind: 'CHAPTER' | 'TOPIC' | 'SUBTOPIC' | 'GROUP'; flags?: { code: string }[]; page?: number };

function writeFixture(items: Draft[]) {
  writeFileSync(
    join(importDir, 'compilation.import.json'),
    JSON.stringify({
      format: 'upsc-syllabus-import',
      version: 1,
      source: 'COMPILATION',
      sourceFile: 'fixture.pdf',
      generatedAt: new Date().toISOString(),
      parserVersion: 'test',
      stats: { items: items.length },
      items: items.map((it, i) => ({
        key: it.key,
        source: 'COMPILATION',
        subjectKey: 'polity',
        parentKey: it.parentKey,
        kind: it.kind,
        title: it.title,
        originalTitle: null,
        sourceFile: 'fixture.pdf',
        sourcePage: it.page ?? 28,
        sourceRef: `Page ${it.page ?? 28}`,
        rawText: it.title,
        order: i,
        flags: it.flags ?? [],
      })),
    }),
  );
}

// Polity › Preamble (heading) › 3 items; Fundamental Rights › "Right to" + "Equality" (split line); Empty heading.
const FIXTURE: Draft[] = [
  { key: k('pre'), parentKey: null, title: 'Preamble', kind: 'CHAPTER' },
  { key: k('pre1'), parentKey: k('pre'), title: 'Sovereign', kind: 'TOPIC' },
  { key: k('pre2'), parentKey: k('pre'), title: 'Socialist', kind: 'TOPIC' },
  { key: k('pre3'), parentKey: k('pre'), title: 'Types:', kind: 'TOPIC', flags: [{ code: 'PSEUDO_HEADING' }] },
  { key: k('fr'), parentKey: null, title: 'Fundamental Rights', kind: 'CHAPTER' },
  { key: k('fr1'), parentKey: k('fr'), title: 'Right to', kind: 'TOPIC', flags: [{ code: 'TRUNCATED' }] },
  { key: k('fr2'), parentKey: k('fr'), title: 'Equality', kind: 'TOPIC' },
  { key: k('fr3'), parentKey: k('fr'), title: 'Writs, Habeas Corpus', kind: 'TOPIC' },
  { key: k('empty'), parentKey: null, title: 'Empty heading', kind: 'CHAPTER', flags: [{ code: 'EMPTY_HEADING' }] },
];

beforeAll(async () => {
  writeFixture(FIXTURE);
  app = await bootApp(paths);
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

const rows = async () => (await api().syllabusImport.rows({ source: 'COMPILATION', subjectKey: 'polity' })).rows;
const byTitle = async (t: string) => (await rows()).find((r) => r.title === t)!;

describe('loading', () => {
  it('stages every row as pending, in source order', async () => {
    const r = await api().syllabusImport.load({ source: 'COMPILATION' });
    expect(r).toMatchObject({ created: 9, updated: 0, stale: 0 });
    const list = await rows();
    expect(list.map((x) => [x.title, x.depth])).toEqual([
      ['Preamble', 0], ['Sovereign', 1], ['Socialist', 1], ['Types:', 1],
      ['Fundamental Rights', 0], ['Right to', 1], ['Equality', 1], ['Writs, Habeas Corpus', 1], ['Empty heading', 0],
    ]);
    expect(list.every((x) => x.decision === 'PENDING')).toBe(true);
  });
});

describe('review actions', () => {
  it('bulk-approves only clean rows (flagged rows need individual decisions)', async () => {
    const r = await api().syllabusImport.approveClean({ source: 'COMPILATION', subjectKey: 'polity', rootKey: k('pre') });
    expect(r).toEqual({ approved: 3, skippedFlagged: 1 });
    expect((await byTitle('Types:')).decision).toBe('PENDING');
  });

  it('merges the next row and undo restores both', async () => {
    await api().syllabusImport.mergeNext({ source: 'COMPILATION', key: k('fr1') });
    let list = await rows();
    expect(list.find((x) => x.title === 'Right to Equality')).toBeTruthy();
    expect(list.find((x) => x.title === 'Equality')).toBeUndefined();
    await api().syllabusImport.undo({ source: 'COMPILATION', key: k('fr1') });
    list = await rows();
    expect(list.map((x) => x.title)).toContain('Right to');
    expect(list.map((x) => x.title)).toContain('Equality');
    // Do it for real this time.
    await api().syllabusImport.mergeNext({ source: 'COMPILATION', key: k('fr1') });
  });

  it('splits a row into several, and undo removes the extra rows', async () => {
    await api().syllabusImport.split({ source: 'COMPILATION', key: k('fr3'), parts: ['Writs', 'Habeas Corpus'] });
    let titles = (await rows()).map((x) => x.title);
    expect(titles.slice(titles.indexOf('Writs'), titles.indexOf('Writs') + 2)).toEqual(['Writs', 'Habeas Corpus']);
    await api().syllabusImport.undo({ source: 'COMPILATION', key: k('fr3') });
    titles = (await rows()).map((x) => x.title);
    expect(titles).toContain('Writs, Habeas Corpus');
    expect(titles).not.toContain('Habeas Corpus');
    await api().syllabusImport.split({ source: 'COMPILATION', key: k('fr3'), parts: ['Writs', 'Habeas Corpus'] });
  });

  it('indents and outdents', async () => {
    await api().syllabusImport.indent({ source: 'COMPILATION', key: k('pre3') }); // under "Socialist"
    expect((await byTitle('Types:')).depth).toBe(2);
    await api().syllabusImport.outdent({ source: 'COMPILATION', key: k('pre3') });
    expect((await byTitle('Types:')).depth).toBe(1);
    await api().syllabusImport.outdent({ source: 'COMPILATION', key: k('pre3') }); // to top level
    expect((await byTitle('Types:')).depth).toBe(0);
    await expect(api().syllabusImport.outdent({ source: 'COMPILATION', key: k('pre3') })).rejects.toThrow(/top level/);
  });

  it('rejecting a heading with children requires withChildren', async () => {
    await expect(api().syllabusImport.reject({ source: 'COMPILATION', key: k('fr'), reason: 'test', withChildren: false })).rejects.toThrow(/row\(s\) under it/);
  });

  it('renames (keeps the proposal) and flags with a note', async () => {
    await api().syllabusImport.rename({ source: 'COMPILATION', key: k('pre3'), title: 'Types of Preamble terms' });
    const r = await byTitle('Types of Preamble terms');
    expect(r.edited).toBe(true);
    expect(r.proposedTitle).toBe('Types:');
    await api().syllabusImport.flag({ source: 'COMPILATION', key: k('empty'), note: 'Check against the PDF' });
    expect((await byTitle('Empty heading')).decision).toBe('FLAGGED');
  });
});

describe('finalise', () => {
  it('lists what still needs a decision', async () => {
    const c = await api().syllabusImport.finaliseCheck({ source: 'COMPILATION' });
    expect(c.problemCount).toBeGreaterThan(0);
    expect(c.problems.some((p) => p.problem === 'Not reviewed yet')).toBe(true);
    await expect(api().syllabusImport.finalise({ source: 'COMPILATION' })).rejects.toThrow(/need attention/);
  });

  it('re-loading the file keeps every decision and marks vanished rows stale', async () => {
    writeFixture(FIXTURE.filter((f) => f.key !== k('pre2')));
    const r = await api().syllabusImport.load({ source: 'COMPILATION' });
    expect(r.stale).toBe(1);
    expect((await byTitle('Sovereign')).decision).toBe('APPROVED');
    expect((await rows()).find((x) => x.title === 'Socialist')).toBeUndefined();
    expect((await byTitle('Right to Equality')).decision).toBe('APPROVED');
  });

  it('creates syllabus nodes with source traceability, in one go', async () => {
    const pending = (await rows()).filter((x) => x.decision === 'PENDING').map((x) => x.key);
    await api().syllabusImport.approve({ source: 'COMPILATION', keys: pending });
    const r = await api().syllabusImport.finalise({ source: 'COMPILATION' });
    expect(r.backup).toMatch(/pre-import/);

    const nodes = await app.prisma.syllabusNode.findMany({ where: { subject: { key: 'polity' } }, orderBy: { sortOrder: 'asc' } });
    const titles = nodes.map((n) => n.title);
    expect(titles).toEqual(['Preamble', 'Sovereign', 'Types of Preamble terms', 'Fundamental Rights', 'Right to Equality', 'Writs', 'Habeas Corpus', 'Empty heading']);
    const merged = nodes.find((n) => n.title === 'Right to Equality')!;
    expect(merged.sourceText).toBe('Right to ⏎ Equality');
    expect(merged.sourceKind).toBe('COMPILATION');
    expect(merged.sourcePage).toBe(28);
    const renamed = nodes.find((n) => n.title === 'Types of Preamble terms')!;
    expect(renamed.originalTitle).toBe('Types:');
    expect(renamed.kind).toBe('CHAPTER'); // moved to top level → kind from depth
    expect(nodes.find((n) => n.title === 'Empty heading')!.reviewStatus).toBe('FLAGGED');
    const fr = nodes.find((n) => n.title === 'Fundamental Rights')!;
    expect(nodes.filter((n) => n.parentId === fr.id).map((n) => n.title)).toEqual(['Right to Equality', 'Writs', 'Habeas Corpus']);
  });

  it('a finalised source can no longer be changed', async () => {
    await expect(api().syllabusImport.approve({ source: 'COMPILATION', keys: [k('pre1')] })).rejects.toThrow(/already finalised/);
    await expect(api().syllabusImport.load({ source: 'COMPILATION' })).rejects.toThrow(/finalised/);
  });
});

describe('real History Optional file', () => {
  it('loads all 24 + 27 units, approves clean rows in bulk and finalises the rest', async () => {
    const repoImport = resolve(__dirname, '..', '..', '..', 'syllabus-source', 'import');
    copyFileSync(join(repoImport, 'history-optional.import.json'), join(importDir, 'history-optional.import.json'));
    const loaded = await api().syllabusImport.load({ source: 'HISTORY_OPTIONAL' });
    expect(loaded.created).toBe(339);
    const subj = await api().syllabusImport.subjects({ source: 'HISTORY_OPTIONAL' });
    expect(subj).toHaveLength(1);
    const bulk = await api().syllabusImport.approveClean({ source: 'HISTORY_OPTIONAL', subjectKey: 'history-optional', rootKey: null });
    expect(bulk.skippedFlagged).toBe(subj[0]!.pendingFlagged);
    const list = (await api().syllabusImport.rows({ source: 'HISTORY_OPTIONAL', subjectKey: 'history-optional' })).rows;
    await api().syllabusImport.approve({ source: 'HISTORY_OPTIONAL', keys: list.filter((r) => r.decision === 'PENDING').map((r) => r.key) });
    const f = await api().syllabusImport.finalise({ source: 'HISTORY_OPTIONAL' });
    expect(f.created).toBe(339);
    const papers = await app.prisma.syllabusNode.findMany({ where: { subject: { key: 'history-optional' }, parentId: null }, include: { children: true } });
    expect(papers.map((p) => [p.title, p.children.length])).toEqual([['Paper I', 24], ['Paper II', 27]]);
    const typo = await app.prisma.syllabusNode.findFirst({ where: { title: 'Spread of Jainism and Buddhism' } });
    expect(typo?.originalTitle).toBe('Spread of Jainism and Buddism');
    expect(typo?.sourceKind).toBe('HISTORY_OPTIONAL');
  });
});
