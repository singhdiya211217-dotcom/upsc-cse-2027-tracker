/**
 * Phase 7 against a real embedded Postgres: answers with evaluation and
 * actions, normalisation, evaluator labelling (D-084), time counted once
 * (D-087), papers by answer or total (D-089), the checklist offer (D-091),
 * actions sent to Today (D-086), analytics drill-down, coverage and the
 * History Optional unit dashboard (D-088).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as mn from '../src/mains.js';
import * as pl from '../src/planner.js';
import { appRouter } from '../src/router.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-mains-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
const caller = () => appRouter.createCaller({ app });
let gs2 = '';
let gs1 = '';
let opt1 = '';
let fr = '';
let answerId = '';

beforeAll(async () => {
  app = await bootApp(paths);
  const papers = await P().paper.findMany();
  gs2 = papers.find((p) => p.code === 'MAINS_GS2')!.id;
  gs1 = papers.find((p) => p.code === 'MAINS_GS1')!.id;
  opt1 = papers.find((p) => p.code === 'MAINS_OPT1')!.id;
  fr = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

const evals = (r: Record<string, number | null>) => Object.entries(r).map(([dimension, rating]) => ({ dimension, rating }));

describe('answers', () => {
  it('seeds the directive presets (D-090)', async () => {
    expect((await mn.directives(P())).map((d) => d.name)).toEqual(expect.arrayContaining(['Discuss', 'Critically examine', 'Justify']));
  });

  it('records an answer with evaluation, actions and time; offers the checklist tick (D-091)', async () => {
    const r = await mn.saveAnswer(P(), null, {
      date: '2026-12-06', paperId: gs2, nodeId: fr, question: 'Discuss the scope of Article 21.', directive: 'Discuss', wordLimit: 250, wordsWritten: 240,
      maxMarks: 15, marks: 9, evaluator: 'COACHING', minutes: 12, source: 'COACHING', sourceDetail: 'Test series',
      evaluations: evals({ CONTENT: 4, STRUCTURE: 3, DIAGRAMS: null, EXAMPLES: 2 }),
      actions: [{ text: 'Add two SC judgments', done: false }, { text: 'Shorter intro', done: false }],
    }, at('2026-12-06T20:00:00'));
    answerId = r.id;
    expect(r.suggestItem).toMatchObject({ label: 'Write a Mains answer', nodeId: fr });
    const a = await mn.getAnswer(P(), answerId);
    expect(a).toMatchObject({ percent: 60, evaluator: 'COACHING', subject: 'Polity', paper: 'MAINS_GS2', selfAverage: 3 });
    expect(a.evaluations.find((e) => e.dimension === 'DIAGRAMS')).toMatchObject({ rated: true, rating: null });
    const tl = await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'));
    expect(tl.byActivity).toEqual([{ key: 'ANSWER_WRITING', seconds: 720 }]);
    // Ticking the item removes the offer.
    await caller().editor.tick({ nodeId: fr, itemId: r.suggestItem!.itemId, done: true });
    expect((await mn.getAnswer(P(), answerId)).suggestItem).toBeNull();
  });

  it('marks need an evaluator and must be within the maximum (D-084)', async () => {
    await expect(mn.saveAnswer(P(), null, { date: '2026-12-06', question: 'Q', maxMarks: 10, marks: 5 }, at('2026-12-06T20:00:00'))).rejects.toThrow(/who gave the marks/);
    await expect(mn.saveAnswer(P(), null, { date: '2026-12-06', question: 'Q', maxMarks: 10, marks: 11, evaluator: 'SELF' }, at('2026-12-06T20:00:00'))).rejects.toThrow(/between 0 and 10/);
    await expect(mn.saveAnswer(P(), null, { date: '2026-12-08', question: 'Q', maxMarks: 10 }, at('2026-12-06T20:00:00'))).rejects.toThrow(/future/);
  });

  it('editing marks re-normalises and keeps one session; actions keep their ids', async () => {
    const a = await mn.getAnswer(P(), answerId);
    await mn.saveAnswer(P(), answerId, {
      date: a.date, paperId: gs2, nodeId: fr, question: a.question, maxMarks: 15, marks: 6, evaluator: 'COACHING', minutes: 12,
      evaluations: evals({ CONTENT: 4, STRUCTURE: 3, DIAGRAMS: null, EXAMPLES: 2 }),
      actions: [{ id: a.actions[0]!.id, text: 'Add two SC judgments', done: true }],
    }, at('2026-12-06T21:00:00'));
    const b = await mn.getAnswer(P(), answerId);
    expect(b.percent).toBe(40);
    expect(b.actions).toEqual([expect.objectContaining({ id: a.actions[0]!.id, done: true })]);
    expect((await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'))).totalSeconds).toBe(720);
  });
});

describe('papers', () => {
  let paper = '';
  it('a sectional paper scored by its answers; time counts once via the paper (D-087, D-089)', async () => {
    paper = (await mn.savePaper(P(), null, { kind: 'SECTIONAL', name: 'GS-I sectional 1', date: '2026-12-07', paperId: gs1, status: 'DONE', byAnswer: true, questionsTotal: 5, questionsAttempted: 2, minutesTaken: 40, maxMarks: 62.5, evaluator: 'COACHING' }, at('2026-12-07T20:00:00'))).id;
    await mn.saveAnswer(P(), null, { mainsPaperId: paper, date: '2026-12-01', question: 'Q1', maxMarks: 10, marks: 5, evaluator: 'COACHING', minutes: 15 }, at('2026-12-07T20:00:00'));
    await mn.saveAnswer(P(), null, { mainsPaperId: paper, date: '2026-12-01', question: 'Q2', maxMarks: 15, marks: 9, evaluator: 'COACHING', minutes: 20, evaluations: evals({ CONTENT: 2, STRUCTURE: 1 }) }, at('2026-12-07T20:00:00'));
    const p = await mn.getPaper(P(), paper);
    expect(p).toMatchObject({ marks: 14, answeredMax: 25, unmarked: 0 });
    expect(p.ofAnswered).toBeCloseTo(56, 10);
    expect(p.ofPaper).toBeCloseTo(22.4, 10);
    expect(p.answers.map((a) => [a.date, a.paper])).toEqual([['2026-12-07', 'MAINS_GS1'], ['2026-12-07', 'MAINS_GS1']]); // take the paper's date and paper
    expect((await st.timeline(P(), '2026-12-07', at('2026-12-07T23:00:00'))).totalSeconds).toBe(2400);
  });

  it('a full paper with only a total', async () => {
    const id = (await mn.savePaper(P(), null, { kind: 'FULL', name: 'GS-II full 1', date: '2026-12-07', paperId: gs2, status: 'DONE', byAnswer: false, totalMarks: 98, maxMarks: 250, evaluator: 'COACHING', alreadyTimed: true, minutesTaken: 180 }, at('2026-12-07T21:00:00'))).id;
    const p = await mn.getPaper(P(), id);
    expect(p).toMatchObject({ marks: 98, ofPaper: 39.2, sessionId: null });
    await expect(mn.savePaper(P(), null, { kind: 'FULL', name: 'X', date: '2026-12-07', status: 'DONE', byAnswer: false, totalMarks: 300, maxMarks: 250 }, at('2026-12-07T21:00:00'))).rejects.toThrow(/exceed/);
  });

  it('a scheduled paper is upcoming; an essay paper links to the Essay paper', async () => {
    const id = (await mn.savePaper(P(), null, { kind: 'ESSAY', name: 'Essay mock', date: '2026-12-12', status: 'SCHEDULED', byAnswer: true, maxMarks: 250 }, at('2026-12-07T21:00:00'))).id;
    expect((await mn.glance(P(), at('2026-12-07T21:00:00'))).upcoming.map((u) => u.id)).toContain(id);
    expect((await mn.getPaper(P(), id)).paper).toBe('MAINS_ESSAY');
  });
});

describe('actions, analytics and Optional', () => {
  it('sends an improvement action to Today as a task (D-086)', async () => {
    const open = await mn.openActions(P());
    expect(open).toHaveLength(0); // the remaining action was ticked done
    const a = await mn.getAnswer(P(), answerId);
    await mn.saveAnswer(P(), answerId, { date: a.date, paperId: gs2, nodeId: fr, question: a.question, maxMarks: 15, marks: 6, evaluator: 'COACHING', minutes: 12, actions: [{ id: a.actions[0]!.id, text: a.actions[0]!.text, done: true }, { text: 'Practise flowcharts', done: false }] }, at('2026-12-08T09:00:00'));
    const [act] = await mn.openActions(P());
    const r = await mn.sendActionToToday(P(), act!.id, at('2026-12-08T09:00:00'));
    expect(r.date).toBe('2026-12-08');
    const day = await pl.day(P(), '2026-12-08', at('2026-12-08T09:00:00'));
    expect(day.tasks.map((t) => t.title)).toContain('Improve: Practise flowcharts');
    await expect(mn.sendActionToToday(P(), act!.id, at('2026-12-08T09:00:00'))).rejects.toThrow(/already/);
    await mn.setActionDone(P(), act!.id, true);
    expect(await mn.openActions(P())).toHaveLength(0);
  });

  it('analytics normalise across maximums and drill down to exactly the answers', async () => {
    const a = await mn.analytics(P(), {});
    // Answers: FR 6/15 (40%), Q1 5/10 (50%), Q2 9/15 (60%) → mean 50%
    expect(a.total).toMatchObject({ answers: 3, marked: 3 });
    expect(a.total.averagePercent).toBeCloseTo(50, 10);
    const gs1Row = a.byPaper.find((r) => r.key === 'MAINS_GS1')!;
    expect(gs1Row.averagePercent).toBeCloseTo(55, 10);
    const d = await mn.drill(P(), {}, 'paper', 'MAINS_GS1');
    expect(d.answers.map((x) => x.question).sort()).toEqual(['Q1', 'Q2']);
    expect(a.dimensions.find((x) => x.key === 'CONTENT')).toMatchObject({ average: 3, ratings: 2 }); // (4 + 2) / 2
    expect(a.dimensions.find((x) => x.key === 'DIAGRAMS')).toMatchObject({ average: null, ratings: 0 }); // only N/A
    expect(a.ranked.strongest[0]!.key).toBe('CONTENT'); // 3
    expect(a.ranked.weakest.map((x) => x.average)).toEqual([2]); // STRUCTURE or EXAMPLES, never also in strongest
    expect(a.byDirective).toEqual([expect.objectContaining({ key: 'Discuss', answers: 1 })]);
    const gs2cov = a.coverage.find((c) => c.code === 'MAINS_GS2')!;
    expect(gs2cov.covered).toBe(1);
    expect(a.papers.map((p) => p.name)).toEqual(['GS-I sectional 1', 'GS-II full 1']);
  });

  it('History Optional units show progress, answers and tests (D-088)', async () => {
    const paperI = (await caller().editor.create({ subjectKey: 'history-optional', parentId: null, title: 'Paper I' })).id;
    const unit = (await caller().editor.create({ subjectKey: 'history-optional', parentId: paperI, title: '1. Sources' })).id;
    const leaf = (await caller().editor.create({ subjectKey: 'history-optional', parentId: unit, title: 'Archaeological sources' })).id;
    await caller().editor.create({ subjectKey: 'history-optional', parentId: unit, title: 'Literary sources' });
    await mn.saveAnswer(P(), null, { date: '2026-12-08', paperId: opt1, nodeId: leaf, question: 'Examine the value of inscriptions.', maxMarks: 20, marks: 12, evaluator: 'SELF' }, at('2026-12-08T20:00:00'));
    await mn.savePaper(P(), null, { kind: 'SECTIONAL', name: 'Opt I sectional', date: '2026-12-08', paperId: opt1, status: 'DONE', byAnswer: false, totalMarks: 50, maxMarks: 125 }, at('2026-12-08T20:00:00'));
    const u = await mn.optionalUnits(P(), 'I', at('2026-12-08T21:00:00'));
    expect(u.units).toEqual([expect.objectContaining({ title: '1. Sources', leaves: 2, complete: 0, answers: 1, averagePercent: 60 })]);
    expect(u.tests).toMatchObject({ count: 1, averagePercent: 40 });
  });

  it('deleting an answer removes its session', async () => {
    await mn.deleteAnswer(P(), answerId);
    expect((await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'))).totalSeconds).toBe(0);
  });
});
