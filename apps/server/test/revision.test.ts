/**
 * Phase 5 against a real embedded Postgres with a controllable clock:
 * start suggestion (D-065), no completion without logged time (D-072), time
 * counted once, repeat-on-poor (D-067), late basis (D-068), missed + proposal
 * with history (D-069), weak rule and bring-forward (D-070), paused/stopped
 * tracks, parent tracks (D-071), interval sets and audit.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as rv from '../src/revision.js';
import { appRouter } from '../src/router.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-rev-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
const caller = () => appRouter.createCaller({ app });
let topic = '';
let track = '';

async function tickStartItems(nodeId: string, doneAtIST: string) {
  const tpl = await caller().editor.checklistTemplate();
  for (const label of rv.START_ITEMS) {
    const item = tpl.find((i) => i.label === label)!;
    await caller().editor.tick({ nodeId, itemId: item.id, done: true });
  }
  await P().topicChecklistItem.updateMany({ where: { nodeId }, data: { doneAt: at(doneAtIST) } });
}
const history = (nodeId: string, now: Date) => rv.nodeHistory(P(), nodeId, now);

beforeAll(async () => {
  app = await bootApp(paths);
  topic = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Preamble' })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('setup', () => {
  it('seeds the default interval set 1-3-7-15-30-60 (D-064)', async () => {
    const { sets } = await rv.intervalSets(P());
    expect(sets).toEqual([expect.objectContaining({ name: 'Standard', steps: [1, 3, 7, 15, 30, 60], isDefault: true })]);
  });

  it('rejects invalid interval steps', async () => {
    await expect(rv.saveIntervalSet(P(), { name: 'Bad', steps: [0, 3] })).rejects.toThrow(/whole number/);
  });
});

describe('lifecycle', () => {
  it('suggests a track once both start items are ticked, dated by the later tick (D-065)', async () => {
    await tickStartItems(topic, '2026-12-01T10:00:00');
    const d = await rv.due(P(), at('2026-12-01T20:00:00'));
    expect(d.ready.items).toContainEqual(expect.objectContaining({ nodeId: topic, firstStudyDate: '2026-12-01' }));
    const r = await rv.startTrack(P(), { nodeId: topic }, at('2026-12-01T20:00:00'));
    track = r.id;
    expect(r.firstRevision).toBe('2026-12-02');
    expect((await rv.due(P(), at('2026-12-01T20:00:00'))).ready.items.map((x) => x.nodeId)).not.toContain(topic);
    await expect(rv.startTrack(P(), { nodeId: topic })).rejects.toThrow(/already has/);
  });

  it('a revision cannot be completed without logged time (D-072)', async () => {
    const h = await history(topic, at('2026-12-02T08:00:00'));
    const rev1 = h.track!.revisions[0]!;
    await expect(rv.complete(P(), rev1.id, { check: { method: 'RECALL', rating: 4 } }, at('2026-12-02T08:00:00'))).rejects.toThrow(/log the time/);
    expect((await history(topic, at('2026-12-02T08:00:00'))).track!.revisions[0]!.status).toBe('SCHEDULED');
  });

  it('timer time counts once; a poor result repeats the same step (D-067) and suggests the checklist item', async () => {
    const rev1 = (await history(topic, at('2026-12-02T08:00:00'))).track!.revisions[0]!;
    await st.start(P(), { revisionId: rev1.id }, at('2026-12-02T09:00:00'));
    const cur = await st.current(P(), at('2026-12-02T09:10:00'));
    expect(cur).toMatchObject({ activityType: 'REVISION', topic: 'Preamble', subject: 'Polity', revisionId: rev1.id });
    await expect(rv.complete(P(), rev1.id, { check: { method: 'RECALL', rating: 2 } }, at('2026-12-02T09:20:00'))).rejects.toThrow(/Stop the timer/);
    await st.stop(P(), {}, at('2026-12-02T09:30:00'));
    const pv = await rv.preview(P(), rev1.id, { method: 'RECALL', rating: 2 }, null, at('2026-12-02T10:00:00'));
    expect(pv).toMatchObject({ score: 25, loggedSeconds: 1800, next: { outcome: 'repeat', date: '2026-12-03' } });
    const r = await rv.complete(P(), rev1.id, { check: { method: 'RECALL', rating: 2 } }, at('2026-12-02T10:00:00'));
    expect(r).toMatchObject({ score: 25, seconds: 1800, next: { date: '2026-12-03', outcome: 'repeat' }, suggestItem: 'Complete first revision' });
    expect(r.next.reason).toBe('Score 25% below 60% → repeat the 1-day step');
    const tl = await st.timeline(P(), '2026-12-02', at('2026-12-02T23:00:00'));
    expect(tl.totalSeconds).toBe(1800);
    expect(tl.byActivity).toEqual([{ key: 'REVISION', seconds: 1800 }]);
    expect((await history(topic, at('2026-12-02T23:00:00'))).suggestFirstRevisionItem).toBe('Complete first revision');
  });

  it('a late revision schedules the next one from the actual date (D-068); manual minutes count', async () => {
    const h = await history(topic, at('2026-12-05T18:00:00'));
    const rev2 = h.track!.revisions.find((r) => r.seq === 2)!;
    expect(rev2).toMatchObject({ scheduledFor: '2026-12-03', overdueDays: 2, stepIndex: 0 });
    // 2 days overdue is within the 3-day grace: still overdue, not missed.
    const d = await rv.due(P(), at('2026-12-05T18:00:00'));
    expect(d.overdue.map((x) => x.id)).toContain(rev2.id);
    const r = await rv.complete(P(), rev2.id, { check: { method: 'MCQ', correct: 8, incorrect: 2, skipped: 5 }, durationMin: 20 }, at('2026-12-05T18:00:00'));
    expect(r).toMatchObject({ score: 80, seconds: 1200, next: { date: '2026-12-08', outcome: 'advance' } });
    const tl = await st.timeline(P(), '2026-12-05', at('2026-12-05T23:00:00'));
    expect(tl.sessions).toContainEqual(expect.objectContaining({ untimed: true, activityType: 'REVISION', secondsToday: 1200 }));
  });

  it('more than 3 days overdue → missed, kept, and the same step proposed for today (D-069)', async () => {
    const d = await rv.due(P(), at('2026-12-12T09:00:00'));
    expect(d.needsDecision).toHaveLength(1);
    const prop = d.needsDecision[0]!;
    expect(prop).toMatchObject({ seq: 3, stepIndex: 1, scheduledFor: '2026-12-12', proposed: true });
    expect(prop.reason).toMatch(/^Missed: due 2026-12-08, 4 days overdue/);
    const h = await history(topic, at('2026-12-12T09:00:00'));
    expect(h.track!.revisions.map((r) => [r.seq, r.status])).toEqual([[1, 'DONE'], [2, 'DONE'], [3, 'MISSED'], [3, 'SCHEDULED']]);
    // A second sweep changes nothing (proposals wait for you).
    await rv.sweep(P(), at('2026-12-20T09:00:00'));
    expect((await history(topic, at('2026-12-12T09:00:00'))).track!.revisions).toHaveLength(4);
    await expect(rv.acceptProposal(P(), prop.id, '2026-12-11', at('2026-12-12T09:00:00'))).rejects.toThrow(/today or a later/);
    await rv.acceptProposal(P(), prop.id, '2026-12-13', at('2026-12-12T09:00:00'));
    const d2 = await rv.due(P(), at('2026-12-13T09:00:00'));
    expect(d2.today_.map((x) => x.id)).toContain(prop.id);
    const audit = await P().auditLog.findMany({ where: { entityType: 'Revision', action: 'revision-missed' } });
    expect(audit).toHaveLength(1);
  });

  it('two poor results in a row flag the topic weak; a poor check proposes bringing the revision forward (D-070)', async () => {
    const open = (await rv.due(P(), at('2026-12-13T09:00:00'))).today_[0]!;
    await rv.complete(P(), open.id, { check: { method: 'RECALL', rating: 1 }, durationMin: 15 }, at('2026-12-13T19:00:00'));
    let h = await history(topic, at('2026-12-13T20:00:00'));
    expect(h.weak).toBe(false); // 80 then 0
    const next = h.track!.revisions.at(-1)!;
    expect(next).toMatchObject({ seq: 4, stepIndex: 1, scheduledFor: '2026-12-16', status: 'SCHEDULED' });
    const c = await rv.addCheck(P(), { nodeId: topic, check: { method: 'FLASHCARDS', recalled: 3, reviewed: 10 } }, at('2026-12-14T09:00:00'));
    expect(c.score).toBe(30);
    expect(c.proposal).toMatchObject({ date: '2026-12-15', outcome: 'bring-forward', revisionId: next.id });
    h = await history(topic, at('2026-12-14T10:00:00'));
    expect(h.weak).toBe(true);
    expect(h.trend.latest).toBe(30);
    expect(h.track!.revisions.at(-1)!.scheduledFor).toBe('2026-12-16'); // proposal only, not applied
    const ov = await rv.overview(P(), at('2026-12-14T10:00:00'));
    expect(ov.weakTopics.map((w) => w.nodeId)).toContain(topic);
    const polity = ov.subjects.find((s) => s.subject === 'Polity')!;
    expect(polity).toMatchObject({ tracks: 1, active: 1, done: 3, missed: 1, weak: 1 });
    await rv.reschedule(P(), next.id, '2026-12-15', c.proposal!.reason, at('2026-12-14T10:00:00'));
    const moved = (await history(topic, at('2026-12-14T10:00:00'))).track!.revisions.at(-1)!;
    expect(moved).toMatchObject({ scheduledFor: '2026-12-15', originalScheduledFor: '2026-12-16' });
  });

  it("a revision's result cannot be deleted; a stand-alone check can", async () => {
    const all = await rv.checks(P());
    const attached = all.find((c) => c.revisionId)!;
    const standalone = all.find((c) => !c.revisionId)!;
    await expect(rv.deleteCheck(P(), attached.id)).rejects.toThrow(/kept with its history/);
    await rv.deleteCheck(P(), standalone.id);
  });
});

describe('track states and parents', () => {
  it('a paused track has no due items and is never swept; resuming moves its revision to today', async () => {
    await rv.setTrackState(P(), track, 'PAUSED', at('2026-12-14T10:00:00'));
    const d = await rv.due(P(), at('2026-12-28T09:00:00'));
    expect([...d.today_, ...d.overdue, ...d.needsDecision].map((x) => x.nodeId)).not.toContain(topic);
    await rv.setTrackState(P(), track, 'ACTIVE', at('2026-12-28T09:00:00'));
    const open = (await history(topic, at('2026-12-28T09:00:00'))).track!.revisions.at(-1)!;
    expect(open).toMatchObject({ status: 'SCHEDULED', scheduledFor: '2026-12-28', originalScheduledFor: '2026-12-16' });
  });

  it('a track with history cannot be deleted; stopping keeps it and skips the open revision', async () => {
    await expect(rv.deleteTrack(P(), track)).rejects.toThrow(/Stop it instead/);
    await rv.setTrackState(P(), track, 'STOPPED', at('2026-12-28T09:00:00'));
    const h = await history(topic, at('2026-12-28T09:00:00'));
    expect(h.track!.state).toBe('STOPPED');
    expect(h.track!.revisions.at(-1)!.status).toBe('SKIPPED');
    expect(h.track!.revisions.map((r) => r.status)).toEqual(["DONE", "DONE", "MISSED", "DONE", "SKIPPED"]);
  });

  it('a parent track covers its sub-topics (D-071) and uses the subject interval set', async () => {
    const parent = (await caller().editor.create({ subjectKey: 'history', parentId: null, title: 'Revolt of 1857' })).id;
    const a = (await caller().editor.create({ subjectKey: 'history', parentId: parent, title: 'Causes' })).id;
    await caller().editor.create({ subjectKey: 'history', parentId: parent, title: 'Consequences' });
    const dense = await rv.saveIntervalSet(P(), { name: 'Dense', steps: [2, 4, 8] });
    const historyId = (await P().subject.findUniqueOrThrow({ where: { key: 'history' } })).id;
    await rv.setSubjectIntervalSet(P(), historyId, dense.id);
    const r = await rv.startTrack(P(), { nodeId: parent, firstStudyDate: '2026-12-20' }, at('2026-12-20T12:00:00'));
    expect(r.firstRevision).toBe('2026-12-22');
    await tickStartItems(a, '2026-12-20T09:00:00');
    const d = await rv.due(P(), at('2026-12-21T09:00:00'));
    expect(d.ready.items.map((x) => x.nodeId)).not.toContain(a); // covered by its parent's track
    const h = await history(a, at('2026-12-21T09:00:00'));
    expect(h.coveredBy).toMatchObject({ nodeId: parent, title: 'Revolt of 1857' });
    const ov = await rv.overview(P(), at('2026-12-21T09:00:00'));
    expect(ov.subjects.find((s) => s.subject === 'History')).toMatchObject({ tracks: 1, topicsCovered: 2 });
    const up = (await rv.due(P(), at('2026-12-21T09:00:00'))).upcoming.find((x) => x.nodeId === parent)!;
    expect(up).toMatchObject({ topicsCovered: 2, gapDays: 2, isLeaf: false });
  });

  it('a back-dated first study never starts already missed', async () => {
    const n = (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'Citizenship' })).id;
    const r = await rv.startTrack(P(), { nodeId: n, firstStudyDate: '2026-11-01' }, at('2026-12-21T09:00:00'));
    expect(r.firstRevision).toBe('2026-12-21');
    await expect(rv.startTrack(P(), { nodeId: (await caller().editor.create({ subjectKey: 'polity', parentId: null, title: 'X' })).id, firstStudyDate: '2027-01-01' }, at('2026-12-21T09:00:00'))).rejects.toThrow(/future/);
  });
});
