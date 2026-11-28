/**
 * Phase 8 against a real embedded Postgres: DAF sections and entries (private,
 * readiness you set), question bank with practice history and staleness,
 * structured notes, mocks with ratings / questions / actions, time counted once
 * as Interview prep (D-099), scheduled → done, actions to Today, the overview.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as iv from '../src/interview.js';
import * as pl from '../src/planner.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-iv-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
let hobbies = '';
let entry = '';
let q1 = '';
let note = '';
let mock = '';

beforeAll(async () => {
  app = await bootApp(paths);
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

const ratings = (r: Record<string, number | null>) => Object.entries(r).map(([dimension, rating]) => ({ dimension, rating }));

describe('DAF', () => {
  it('seeds the DAF sections (D-093)', async () => {
    const d = await iv.daf(P());
    expect(d.sections.map((s) => s.name)).toEqual(['Personal background', 'Education', 'Home state', 'District', 'Work experience', 'Hobbies & interests', 'Achievements', 'Extra-curricular', 'Service preferences', 'Optional subject', 'Other']);
    expect(d.completion).toEqual({ kind: 'no-data', reason: 'Insufficient data' });
    hobbies = d.sections.find((s) => s.name === 'Hobbies & interests')!.id;
  });

  it('entries: readiness is what you set (D-097); private flag kept; audit never stores details (D-094)', async () => {
    entry = (await iv.saveEntry(P(), null, { sectionId: hobbies, title: 'Classical music', details: 'Sandbox detail text', status: 'IN_PROGRESS', isPrivate: true })).id;
    await iv.saveEntry(P(), null, { sectionId: hobbies, title: 'Trekking', status: 'READY', isPrivate: false });
    const d = await iv.daf(P());
    expect(d.completion).toMatchObject({ value: 50, numerator: 1, denominator: 2 });
    expect(d.sections.find((s) => s.id === hobbies)!.entries[0]).toMatchObject({ title: 'Classical music', isPrivate: true, status: 'IN_PROGRESS' });
    const logs = await P().auditLog.findMany({ where: { entityType: 'DafEntry' } });
    expect(JSON.stringify(logs)).not.toContain('Sandbox detail text');
    await expect(iv.deleteSection(P(), hobbies)).rejects.toThrow(/entries first/);
  });
});

describe('questions and notes', () => {
  it('questions link to DAF entries; practice history and staleness (D-096)', async () => {
    q1 = (await iv.saveQuestion(P(), null, { category: 'DAF', question: 'Which raga do you like most and why?', status: 'DRAFT', dafEntryId: entry })).id;
    await iv.saveQuestion(P(), null, { category: 'OPINION', question: 'Should Indian classical music be taught in schools?', status: 'READY' });
    await iv.addPractice(P(), q1, { rating: 2 }, at('2026-12-01T10:00:00'));
    await iv.addPractice(P(), q1, { rating: 4, notes: 'better structure' }, at('2026-12-05T10:00:00'));
    await expect(iv.addPractice(P(), q1, { rating: 6 }, at('2026-12-05T10:00:00'))).rejects.toThrow(/1 to 5/);
    await expect(iv.addPractice(P(), q1, { rating: 3, date: '2026-12-09' }, at('2026-12-05T10:00:00'))).rejects.toThrow(/future/);
    const list = await iv.questions(P(), {}, at('2026-12-10T10:00:00'));
    const q = list.find((x) => x.id === q1)!;
    expect(q).toMatchObject({ practiceCount: 2, lastPractised: '2026-12-05', lastRating: 4, stale: false });
    expect(q.dafEntry).toMatchObject({ title: 'Classical music', isPrivate: true });
    expect((await iv.questions(P(), { staleOnly: true }, at('2026-12-10T10:00:00'))).map((x) => x.question)).toEqual(['Should Indian classical music be taught in schools?']);
    expect((await iv.questions(P(), {}, at('2026-12-25T10:00:00'))).find((x) => x.id === q1)!.stale).toBe(true);
    expect((await iv.daf(P())).sections.find((s) => s.id === hobbies)!.entries[0]).toMatchObject({ questions: 1, questionsReady: 0 });
  });

  it('issue notes keep their structured fields (D-098)', async () => {
    note = (await iv.saveNote(P(), null, { kind: 'ISSUE', title: 'One Nation One Election', background: 'Sandbox background', viewpoints: 'For / against', wayForward: 'Consensus', myView: 'Balanced', sources: 'Committee report' })).id;
    await iv.saveQuestion(P(), null, { category: 'CURRENT_AFFAIRS', question: 'Your view on simultaneous elections?', status: 'DRAFT', noteId: note });
    const n = (await iv.notes(P(), { kind: 'ISSUE' }))[0]!;
    expect(n).toMatchObject({ title: 'One Nation One Election', wayForward: 'Consensus', myView: 'Balanced', questions: 1 });
    await expect(iv.saveNote(P(), null, { kind: 'TOPIC', title: '  ' })).rejects.toThrow(/title/);
  });
});

describe('mocks', () => {
  it('a mock with ratings, asked questions (new ones join the bank) and actions; time counted once (D-095, D-099)', async () => {
    mock = (await iv.saveMock(P(), null, {
      date: '2026-12-06', panel: 'Coaching panel A', mode: 'IN_PERSON', status: 'DONE', minutes: 35, evaluator: 'COACHING', marks: 165, maxMarks: 275,
      ratings: ratings({ KNOWLEDGE: 3, COMMUNICATION: 4, CLARITY: 2, COMPOSURE: 4, OVERALL: 3 }),
      questions: [{ questionId: q1, howItWent: 3 }, { question: 'Tell us about your district.', category: 'STATE_DISTRICT', howItWent: 2 }],
      actions: [{ text: 'Prepare district economy facts', done: false }],
    }, at('2026-12-06T19:00:00'))).id;
    const m = await iv.getMock(P(), mock);
    expect(m).toMatchObject({ marksPercent: 60, overall: 3, evaluator: 'COACHING' });
    expect(m.average).toBeCloseTo(13 / 4, 10); // OVERALL left out of the average
    expect(m.questions.map((q) => q.question)).toEqual(['Which raga do you like most and why?', 'Tell us about your district.']);
    const bank = await iv.questions(P(), { category: 'STATE_DISTRICT' });
    expect(bank[0]).toMatchObject({ source: 'MOCK', askedInMocks: 1 });
    const tl = await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'));
    expect(tl.byActivity).toEqual([{ key: 'INTERVIEW_PREP', seconds: 2100 }]);
    // Re-saving unchanged keeps one session.
    await iv.saveMock(P(), mock, { date: '2026-12-06', panel: 'Coaching panel A', mode: 'IN_PERSON', status: 'DONE', minutes: 35, evaluator: 'COACHING', marks: 165, maxMarks: 275 }, at('2026-12-06T20:00:00'));
    expect((await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'))).totalSeconds).toBe(2100);
    expect((await iv.getMock(P(), mock)).questions).toHaveLength(2); // left out → kept
  });

  it('ratings or marks need who gave them; marks need a maximum', async () => {
    await expect(iv.saveMock(P(), null, { date: '2026-12-06', mode: 'ONLINE', status: 'DONE', ratings: ratings({ KNOWLEDGE: 3 }) }, at('2026-12-06T19:00:00'))).rejects.toThrow(/who gave/);
    await expect(iv.saveMock(P(), null, { date: '2026-12-06', mode: 'ONLINE', status: 'DONE', marks: 100, evaluator: 'SELF' }, at('2026-12-06T19:00:00'))).rejects.toThrow(/maximum/);
    await expect(iv.saveMock(P(), null, { date: '2026-12-09', mode: 'ONLINE', status: 'DONE' }, at('2026-12-06T19:00:00'))).rejects.toThrow(/future/);
  });

  it('a scheduled mock becomes done; trend compares the last with the previous three', async () => {
    const s = (await iv.saveMock(P(), null, { date: '2026-12-12', panel: 'Mentor', mode: 'ONLINE', status: 'SCHEDULED' }, at('2026-12-06T19:00:00'))).id;
    expect((await iv.glance(P(), at('2026-12-06T19:00:00'))).mocks.upcoming.map((u) => u.id)).toContain(s);
    await iv.saveMock(P(), s, { date: '2026-12-12', panel: 'Mentor', mode: 'ONLINE', status: 'DONE', evaluator: 'MENTOR', ratings: ratings({ KNOWLEDGE: 4, CLARITY: 3, OVERALL: 4 }) }, at('2026-12-12T20:00:00'));
    const o = await iv.overview(P(), at('2026-12-12T21:00:00'));
    expect(o.mocks.count).toBe(2);
    expect(o.mocks.trend).toEqual({ last: 4, previous: 3, change: 1 });
    expect(o.mocks.dimensions.find((d) => d.key === 'CLARITY')!.average).toBe(2.5);
    expect(o.mocks.ranked.weakest.map((d) => d.key)).toContain('CLARITY');
  });

  it('actions go to Today once and can be ticked (D-100)', async () => {
    const [a] = await iv.openActions(P());
    const r = await iv.sendActionToToday(P(), a!.id, at('2026-12-13T09:00:00'));
    expect((await pl.day(P(), r.date, at('2026-12-13T09:00:00'))).tasks.map((t) => t.title)).toContain('Interview: Prepare district economy facts');
    await expect(iv.sendActionToToday(P(), a!.id, at('2026-12-13T09:00:00'))).rejects.toThrow(/already/);
    await iv.setActionDone(P(), a!.id, true);
    expect(await iv.openActions(P())).toHaveLength(0);
  });

  it('the overview shows every readiness input', async () => {
    const o = await iv.overview(P(), at('2026-12-13T10:00:00'));
    expect(o.daf).toMatchObject({ ready: 1, total: 2, private: 1 });
    expect(o.questions).toMatchObject({ total: 4, readyCount: 1 });
    expect(o.notes).toEqual({ ISSUE: 1, STATE: 0, DISTRICT: 0, TOPIC: 0 });
    expect(o).toMatchObject({ interviewDate: null, daysLeft: null }); // not set until you add it in Settings
    expect(o.openActions).toBe(0);
  });

  it('deleting a mock removes its session but keeps bank questions', async () => {
    await iv.deleteMock(P(), mock);
    expect((await st.timeline(P(), '2026-12-06', at('2026-12-06T23:00:00'))).totalSeconds).toBe(0);
    expect((await iv.questions(P(), { category: 'STATE_DISTRICT' }))).toHaveLength(1);
  });
});
