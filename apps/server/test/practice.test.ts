/**
 * Phase 6 against a real embedded Postgres: seeded UPSC schemes, count-based
 * and question-by-question sets, marking with exact negatives, scheme edits not
 * rescoring old tests, PYQ re-attempts keeping history, scheduled → done,
 * time counted once (D-079), analytics drill-down to exact records, weak topics
 * (D-078) and retention offers (D-080).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as pr from '../src/practice.js';
import * as rv from '../src/revision.js';
import { appRouter } from '../src/router.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-prac-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
const caller = () => appRouter.createCaller({ app });
let gs1 = '';
let csat = '';
let polity = '';
let history = '';
let fr = '';
let dpsp = '';

beforeAll(async () => {
  app = await bootApp(paths);
  const sc = await pr.schemes(P());
  gs1 = sc.find((s) => s.name === 'UPSC GS-I')!.id;
  csat = sc.find((s) => s.name === 'UPSC CSAT')!.id;
  polity = (await P().subject.findUniqueOrThrow({ where: { key: 'polity' } })).id;
  history = (await P().subject.findUniqueOrThrow({ where: { key: 'history' } })).id;
  fr = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
  dpsp = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'DPSP' })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

const base = { source: 'COACHING' as const, sourceDetail: 'Test series', status: 'DONE' as const };

describe('seed', () => {
  it('has the UPSC schemes with exact negatives and the question-type presets (D-076, D-081)', async () => {
    const sc = await pr.schemes(P());
    expect(sc.find((s) => s.id === gs1)).toMatchObject({ plus: 2, blank: 0, questionCount: 100, maxMarks: 200, isSystem: true });
    expect(sc.find((s) => s.id === gs1)!.minus).toBeCloseTo(2 / 3, 12);
    expect(sc.find((s) => s.id === csat)).toMatchObject({ plus: 2.5, qualifyingPercent: 33, questionCount: 80 });
    expect((await pr.questionTypes(P())).map((t) => t.name)).toContain('Assertion–Reason');
    await expect(pr.deleteScheme(P(), gs1)).rejects.toThrow(/cannot be deleted/);
  });
});

describe('tests and marking', () => {
  let mock = '';
  it('a full GS-I mock from counts scores with the stored scheme and adds its time once (D-079)', async () => {
    const r = await pr.saveSet(P(), null, {
      ...base, kind: 'TEST', testType: 'FULL_GS1', name: 'Mock 1', date: '2026-12-06', entry: 'TALLY', schemeId: gs1, minutesTaken: 120,
      tallies: [
        { subjectId: polity, correct: 10, incorrect: 4, skipped: 1 },
        { subjectId: history, correct: 40, incorrect: 26, skipped: 19 },
      ],
    }, at('2026-12-06T18:00:00'));
    mock = r.id;
    const s = await pr.getSet(P(), mock);
    expect(s.counts).toEqual({ correct: 50, incorrect: 30, skipped: 20 });
    expect(s.net).toBeCloseTo(80, 10); // 100 − 20
    expect(s.percentOfMax).toBeCloseTo(40, 10);
    expect(s.accuracy).toMatchObject({ value: 62.5 });
    expect(s.problem).toBeNull();
    expect(s.bySubject.find((b) => b.subject === 'Polity')!.net).toBeCloseTo(20 - 8 / 3, 10);
    const tl = await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'));
    expect(tl.byActivity).toEqual([{ key: 'MOCK_TEST', seconds: 7200 }]);
    // Saving again without changes keeps the same single session.
    await pr.saveSet(P(), mock, { ...base, kind: 'TEST', testType: 'FULL_GS1', name: 'Mock 1', date: '2026-12-06', entry: 'TALLY', schemeId: gs1, minutesTaken: 120, tallies: [{ subjectId: polity, correct: 10, incorrect: 4, skipped: 1 }, { subjectId: history, correct: 40, incorrect: 26, skipped: 19 }] }, at('2026-12-06T18:30:00'));
    expect((await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'))).totalSeconds).toBe(7200);
  });

  it('counts that do not add up to the question count are flagged, not guessed', async () => {
    const r = await pr.saveSet(P(), null, { ...base, kind: 'TEST', testType: 'SECTIONAL', name: 'Short', date: '2026-12-06', entry: 'TALLY', schemeId: gs1, questionCount: 25, alreadyTimed: true, minutesTaken: 30, tallies: [{ subjectId: polity, correct: 10, incorrect: 5, skipped: 0 }] }, at('2026-12-06T19:00:00'));
    const s = await pr.getSet(P(), r.id);
    expect(s.problem).toBe('Counts add up to 15 of 25 questions (10 unaccounted).');
    expect(s.sessionId).toBeNull(); // timed with the timer → no extra session
  });

  it('editing a scheme never rescores an old test', async () => {
    await pr.saveScheme(P(), { id: gs1, name: 'UPSC GS-I', plus: 2, minus: 1, blank: 0, questionCount: 100, maxMarks: 200 });
    expect((await pr.getSet(P(), mock)).net).toBeCloseTo(80, 10);
    await pr.saveScheme(P(), { id: gs1, name: 'UPSC GS-I', plus: 2, minus: 2 / 3, blank: 0, questionCount: 100, maxMarks: 200 });
  });

  it('CSAT shows its qualifying status', async () => {
    const r = await pr.saveSet(P(), null, { ...base, kind: 'TEST', testType: 'CSAT', name: 'CSAT 1', date: '2026-12-07', entry: 'TALLY', schemeId: csat, tallies: [{ subjectId: polity, correct: 26, incorrect: 3, skipped: 51 }] }, at('2026-12-07T18:00:00'));
    const s = await pr.getSet(P(), r.id);
    expect(s.net).toBeCloseTo(62.5, 10); // 65 − 2.5
    expect(s.qualifies).toBe(false);
  });

  it('a test needs a scheme; a result cannot be in the future', async () => {
    await expect(pr.saveSet(P(), null, { ...base, kind: 'TEST', testType: 'CUSTOM', name: 'X', date: '2026-12-07', entry: 'TALLY' }, at('2026-12-07T18:00:00'))).rejects.toThrow(/marking scheme/);
    await expect(pr.saveSet(P(), null, { ...base, kind: 'PRACTICE', name: 'X', date: '2026-12-09', entry: 'TALLY' }, at('2026-12-07T18:00:00'))).rejects.toThrow(/future/);
  });

  it('a scheduled test shows as upcoming and becomes a result when recorded', async () => {
    const r = await pr.saveSet(P(), null, { ...base, status: 'SCHEDULED', kind: 'TEST', testType: 'FULL_GS1', name: 'Mock 2', date: '2026-12-13', entry: 'TALLY', schemeId: gs1 }, at('2026-12-07T18:00:00'));
    expect((await pr.glance(P(), at('2026-12-07T18:00:00'))).upcoming.map((u) => u.id)).toContain(r.id);
    expect((await pr.byDay(P(), '2026-12-13', '2026-12-13')).map((x) => x.status)).toEqual(['SCHEDULED']);
    await pr.saveSet(P(), r.id, { ...base, kind: 'TEST', testType: 'FULL_GS1', name: 'Mock 2', date: '2026-12-13', entry: 'TALLY', schemeId: gs1, tallies: [{ subjectId: polity, correct: 60, incorrect: 20, skipped: 20 }] }, at('2026-12-13T18:00:00'));
    expect((await pr.glance(P(), at('2026-12-13T18:00:00'))).upcoming.map((u) => u.id)).not.toContain(r.id);
    expect((await pr.getSet(P(), r.id)).net).toBeCloseTo(120 - 40 / 3, 10);
  });
});

describe('questions, PYQs and analytics', () => {
  let pyqSet = '';
  let qid = '';
  it('question-by-question entry derives results; mistakes only on wrong answers', async () => {
    const r = await pr.saveSet(P(), null, {
      kind: 'PRACTICE', name: 'PYQ 2023 Polity', date: '2026-12-08', source: 'PYQ', pyqYear: 2023, entry: 'QUESTIONS', status: 'DONE', minutesTaken: 15,
      questions: [
        { nodeId: fr, ref: 'Q12', correctOption: 'B', myAnswer: 'B', difficulty: 'EASY', confidence: 'SURE', mistake: 'SILLY' },
        { nodeId: fr, ref: 'Q13', correctOption: 'C', myAnswer: 'a', difficulty: 'HARD', mistake: 'CONCEPT_CONFUSION', confidence: 'GUESS', text: 'Which article…?', options: ['Art 14', 'Art 19', 'Art 21', 'Art 32'] },
        { nodeId: dpsp, ref: 'Q20', correctOption: 'D', myAnswer: null, difficulty: 'MEDIUM', confidence: 'SURE' },
        { nodeId: dpsp, ref: 'Q21', result: 'INCORRECT', myAnswer: 'A', mistake: 'MISREAD' },
      ],
    }, at('2026-12-08T20:00:00'));
    pyqSet = r.id;
    const s = await pr.getSet(P(), pyqSet);
    expect(s.counts).toEqual({ correct: 1, incorrect: 2, skipped: 1 });
    expect(s.net).toBeNull(); // practice without a scheme has no net score
    expect(s.questions.map((q) => [q.result, q.mistake, q.confidence])).toEqual([['CORRECT', null, 'SURE'], ['INCORRECT', 'CONCEPT_CONFUSION', 'GUESS'], ['SKIPPED', null, null], ['INCORRECT', 'MISREAD', null]]);
    expect(s.questions[1]!.myAnswer).toBe('A');
    expect(s.questions[1]!.pyqYear).toBe(2023);
    qid = s.questions[1]!.questionId;
    expect((await st.timeline(P(), '2026-12-08', at('2026-12-08T23:00:00'))).byActivity).toEqual([{ key: 'MCQ_PRACTICE', seconds: 900 }]);
  });

  it('a PYQ re-attempt keeps history; a second wrong answer makes it a repeated mistake', async () => {
    await pr.addAttempt(P(), qid, { myAnswer: 'B', mistake: 'DIDNT_KNOW' }, at('2026-12-10T09:00:00'));
    const q = await pr.getQuestion(P(), qid);
    expect(q.attempts.map((a) => a.result)).toEqual(['INCORRECT', 'INCORRECT']);
    const a = await pr.analytics(P(), {});
    expect(a.repeated).toEqual([expect.objectContaining({ id: qid, wrong: 2 })]);
    expect((await pr.listQuestions(P(), { repeatedOnly: true })).map((x) => x.id)).toEqual([qid]);
    await pr.addAttempt(P(), qid, { myAnswer: 'C' }, at('2026-12-11T09:00:00'));
    expect((await pr.getQuestion(P(), qid)).attempts.map((a) => a.result)).toEqual(['INCORRECT', 'INCORRECT', 'CORRECT']);
  });

  it('analytics totals and every number drill down to exactly its records', async () => {
    const a = await pr.analytics(P(), {});
    // Mock 1 (50/30/20) + Short (10/5/0) + CSAT (26/3/51) + Mock 2 (60/20/20) + PYQ set (1/2/1) + 2 bank attempts (1/1/0)
    expect(a.total.counts).toEqual({ correct: 148, incorrect: 61, skipped: 92 });
    const polityRow = a.bySubject.find((r) => r.label === 'Polity')!;
    const d = await pr.drill(P(), {}, 'subject', polityRow.key);
    expect(d.counts).toEqual(polityRow.counts);
    expect(d.records.length).toBe(polityRow.records);
    const hard = a.byDifficulty.find((r) => r.key === 'HARD')!;
    expect(hard.counts).toEqual({ correct: 1, incorrect: 2, skipped: 0 }); // Q13 three times
    const yr = a.byPyqYear.find((r) => r.key === '2023')!;
    expect(yr.counts).toEqual({ correct: 2, incorrect: 3, skipped: 1 });
    const dy = await pr.drill(P(), {}, 'pyqYear', '2023');
    expect(dy.records.every((r) => r.kind === 'attempt')).toBe(true);
    expect(dy.records.length).toBe(6);
    expect(a.byMistake.find((m) => m.key === 'CONCEPT_CONFUSION')!.counts.incorrect).toBe(1);
    expect(a.tests.map((t) => t.name)).toEqual(['Mock 1', 'Short', 'CSAT 1', 'Mock 2']);
    // Difficulty is a filter only: it never changes a test's score.
    expect(a.tests.find((t) => t.name === 'Mock 1')!.net).toBeCloseTo(80, 10);
  });

  it('filters narrow every number', async () => {
    const a = await pr.analytics(P(), { kind: 'PRACTICE' });
    expect(a.total.counts).toEqual({ correct: 2, incorrect: 3, skipped: 1 });
    const b = await pr.analytics(P(), { from: '2026-12-13', to: '2026-12-13' });
    expect(b.total.counts).toEqual({ correct: 60, incorrect: 20, skipped: 20 });
  });

  it('weak topics: below 50% with at least 10 attempted (D-078)', async () => {
    // Before: DPSP has 0 right, 1 wrong (Q21) → only 1 attempted, not enough evidence.
    let a = await pr.analytics(P(), {});
    expect(a.weakTopics.map((w) => w.label)).not.toContain('DPSP');
    await pr.saveSet(P(), null, { ...base, kind: 'PRACTICE', name: 'DPSP drill', date: '2026-12-11', entry: 'TALLY', tallies: [{ nodeId: dpsp, correct: 3, incorrect: 6, skipped: 0 }] }, at('2026-12-11T20:00:00'));
    // After: tally 3/6 + Q20 skipped + Q21 wrong → 3 correct, 7 incorrect = 10 attempted, 30%
    a = await pr.analytics(P(), {});
    expect(a.byTopic.find((t) => t.label === 'DPSP')!.counts).toEqual({ correct: 3, incorrect: 7, skipped: 1 });
    expect(a.weakTopics.map((w) => w.label)).toContain('DPSP');
    expect((await pr.subjectSummary(P(), polity)).weakTopics).toBe(1);
  });

  it('offers MCQ results as retention checks for tracked topics, once (D-080)', async () => {
    await rv.startTrack(P(), { nodeId: fr, firstStudyDate: '2026-12-01' }, at('2026-12-08T20:00:00'));
    let offers = await pr.retentionOffers(P(), pyqSet);
    expect(offers).toEqual([expect.objectContaining({ nodeId: fr, counts: { correct: 1, incorrect: 1, skipped: 0 }, alreadySaved: false })]);
    await rv.addCheck(P(), { nodeId: fr, check: { method: 'MCQ', correct: 1, incorrect: 1, skipped: 0 }, date: '2026-12-08' }, at('2026-12-12T09:00:00'));
    offers = await pr.retentionOffers(P(), pyqSet);
    expect(offers[0]!.alreadySaved).toBe(true);
  });

  it('deleting a set removes its attempts, its session and questions left without attempts', async () => {
    const before = await P().question.count();
    await pr.deleteSet(P(), pyqSet);
    expect(await P().question.count()).toBe(before - 3); // Q13 survives: it has bank attempts
    expect((await st.timeline(P(), '2026-12-08', at('2026-12-08T23:00:00'))).totalSeconds).toBe(0);
    expect((await pr.getQuestion(P(), qid)).attempts).toHaveLength(2);
  });
});
