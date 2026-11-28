/**
 * Phase 9 against a real embedded Postgres with a controllable clock:
 * insufficient → provisional readiness (D-107), missing weight never filled,
 * daily snapshots (D-104), custom weights (D-109), weak areas from two
 * different signals (D-106), recommendations with evidence, add-to-Today and
 * dismiss (D-105), and chart series built only from recorded data.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as an from '../src/analytics.js';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as pl from '../src/planner.js';
import * as pr from '../src/practice.js';
import * as rv from '../src/revision.js';
import { appRouter } from '../src/router.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-an-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
const NOW = at('2026-12-01T20:00:00');
const caller = () => appRouter.createCaller({ app });
let fr = '';
let polity = '';

beforeAll(async () => {
  app = await bootApp(paths);
  polity = (await P().subject.findUniqueOrThrow({ where: { key: 'polity' } })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('readiness', () => {
  it('with no records every score is insufficient — no numbers, no recommendations', async () => {
    const r = await an.computeReadiness(P(), NOW);
    for (const s of ['PRELIMS', 'MAINS', 'INTERVIEW'] as const) {
      expect(r[s]).toMatchObject({ status: 'INSUFFICIENT', score: null });
    }
    expect(await an.recs(P(), NOW)).toEqual([]);
    expect((await an.weakAreas(P(), NOW)).subjects).toEqual([]);
  });

  it('coverage + enough MCQs → provisional; missing components are left out, not filled in', async () => {
    fr = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
    await pr.saveSet(P(), null, { kind: 'PRACTICE', name: 'FR drill', date: '2026-11-30', source: 'COACHING', entry: 'TALLY', status: 'DONE', tallies: [{ nodeId: fr, correct: 40, incorrect: 80, skipped: 5 }] }, NOW);
    const r = await an.computeReadiness(P(), NOW);
    const p = r.PRELIMS;
    expect(p.status).toBe('PROVISIONAL');
    expect(p.coveredWeight).toBeCloseTo(0.6, 10);
    const mcq = p.components.find((c) => c.key === 'mcq')!;
    expect(mcq).toMatchObject({ evidence: 120, enough: true });
    expect(mcq.value).toBeCloseTo(100 / 3, 10);
    const cov = p.components.find((c) => c.key === 'coverage')!;
    expect(cov).toMatchObject({ value: 0, enough: true });
    expect(p.score).toBeCloseTo((30 * 0 + 30 * (100 / 3)) / 60, 10);
    expect(p.missing).toEqual(['Sectional / full mocks (GS-I)', 'Retention & revision']);
    expect(mcq.formula).toBe('accuracy = 40 correct ÷ 120 attempted (skipped excluded) → 33.3%');
    expect(p.extra).toMatch(/CSAT is qualifying and not part of the score/);
  });

  it('one snapshot per stage per day; history returns them', async () => {
    await an.readiness(P(), NOW);
    const r = await an.readiness(P(), NOW);
    expect(await P().readinessSnapshot.count()).toBe(3);
    expect(r.history.PRELIMS).toEqual([expect.objectContaining({ date: '2026-12-01', status: 'PROVISIONAL' })]);
    await an.readiness(P(), at('2026-12-02T09:00:00'));
    expect(await P().readinessSnapshot.count()).toBe(6);
  });

  it('custom weights change the score; invalid weights are refused (D-109)', async () => {
    const cfg = await an.config(P());
    await an.setConfig(P(), { weights: { ...cfg.weights, PRELIMS: { coverage: 0, mcq: 100, mocks: 0, retention: 0 } }, minimums: cfg.minimums });
    const r = await an.computeReadiness(P(), NOW);
    expect(r.PRELIMS).toMatchObject({ status: 'READY' });
    expect(r.PRELIMS.score).toBeCloseTo(100 / 3, 10);
    await expect(an.setConfig(P(), { weights: { ...cfg.weights, PRELIMS: { coverage: 0, mcq: 0, mocks: 0, retention: 0 } }, minimums: cfg.minimums })).rejects.toThrow(/at least one weight/);
    await expect(an.setConfig(P(), { weights: cfg.weights, minimums: { ...cfg.minimums, 'PRELIMS.mcq': -1 } })).rejects.toThrow(/Invalid minimum/);
    await an.setConfig(P(), { weights: cfg.defaults.weights as never, minimums: cfg.defaults.minimums });
  });
});

describe('weak areas and recommendations', () => {
  it('one signal = watch; a second, different signal = weak (D-106)', async () => {
    let w = await an.weakAreas(P(), NOW);
    const pol = () => w.subjects.find((s) => s.subjectId === polity)!;
    expect(pol()).toMatchObject({ level: 'WATCH' });
    expect(pol().signals.map((s) => s.kind)).toEqual(['MCQ_LOW']);
    // An overdue revision adds a second, different signal.
    await rv.startTrack(P(), { nodeId: fr, firstStudyDate: '2026-11-28' }, at('2026-11-28T20:00:00'));
    w = await an.weakAreas(P(), NOW);
    expect(pol()).toMatchObject({ level: 'WEAK' });
    expect(pol().signals.map((s) => s.kind).sort()).toEqual(['MCQ_LOW', 'REVISION_OVERDUE']);
    expect(w.chapters.find((c) => c.nodeId === fr)).toMatchObject({ level: 'WEAK' });
  });

  it('recommendations come with evidence; add to Today once; dismiss hides for 7 days (D-105)', async () => {
    const list = await an.recs(P(), NOW);
    expect(list.map((r) => r.rule)).toEqual(['REVISE_OVERDUE', 'MCQ_WEAK_TOPIC']);
    expect(list[0]!.evidence).toBe('Revision is 2 days overdue.');
    expect(list[1]!.evidence).toBe('Accuracy 33% (40 of 120 attempted) is below 50%.');
    const added = await an.addRecToToday(P(), list[1]!.key, NOW);
    expect((await pl.day(P(), added.date, NOW)).tasks.map((t) => t.title)).toContain('MCQs: Fundamental Rights');
    await expect(an.addRecToToday(P(), list[1]!.key, NOW)).rejects.toThrow(/Already/);
    expect((await an.recs(P(), NOW)).find((r) => r.key === list[1]!.key)!.plannedTask).not.toBeNull();
    await an.dismissRec(P(), list[0]!.key, NOW);
    expect((await an.recs(P(), NOW)).map((r) => r.key)).not.toContain(list[0]!.key);
    // Back after 7 days if the evidence is still there (auto-missing off so the revision stays overdue).
    await rv.setRules(P(), { revisionGraceDays: null, poorScoreThreshold: 60, weakStreak: 2 });
    expect((await an.recs(P(), at('2026-12-08T20:00:00'))).map((r) => r.rule)).toContain('REVISE_OVERDUE');
  });
});

describe('charts', () => {
  it('series come only from recorded data', async () => {
    await st.addManual(P(), { date: '2026-11-30', startTime: '09:00', endTime: '10:30', subjectId: polity }, NOW);
    await pr.saveSet(P(), null, { kind: 'TEST', testType: 'FULL_GS1', name: 'Mock 1', date: '2026-11-29', source: 'COACHING', entry: 'TALLY', status: 'DONE', schemeId: (await pr.schemes(P())).find((x) => x.name === 'UPSC GS-I')!.id, tallies: [{ subjectId: polity, correct: 50, incorrect: 30, skipped: 20 }] }, NOW);
    const c = await an.charts(P(), { from: '2026-11-23', to: '2026-12-06' }, NOW);
    expect(c.weeklyHours.reduce((a, w) => a + w.actualSeconds, 0)).toBe(5400);
    expect(c.timeBySubject).toEqual([{ key: 'Polity', seconds: 5400 }]);
    expect(c.mockProgression).toEqual([expect.objectContaining({ label: 'Mock 1', kind: 'PRELIMS', percent: 40 })]);
    expect(c.subjectCompletion.find((s) => s.key === 'polity')).toMatchObject({ topics: 1, complete: 0 });
    expect(c.consistency.find((d) => d.date === '2026-11-30')!.minutes).toBe(90);
    expect(c.readinessTrend.PRELIMS.length).toBeGreaterThan(0);
    const empty = await an.charts(P(), { from: '2025-01-01', to: '2025-01-31' }, NOW);
    expect(empty.weeklyHours.every((w) => w.actualSeconds === 0)).toBe(true);
    expect(empty.mockProgression).toEqual([]);
    expect(empty.mcqAccuracy).toEqual([]);
    await expect(an.charts(P(), { from: '2026-12-02', to: '2026-12-01' }, NOW)).rejects.toThrow(/before/);
  });
});
