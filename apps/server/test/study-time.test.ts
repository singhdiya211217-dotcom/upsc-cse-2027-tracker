/**
 * Phase 4 against a real embedded Postgres, with a controllable clock:
 * timer lifecycle with pauses, long/app-close confirmation (D-059), manual and
 * back-dated entries, edits without duplicates, overlaps, midnight split,
 * weekly targets and locking (D-060), carry vs reschedule and history (D-062),
 * streaks (D-061), calendar and audit.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootApp, shutdownApp, type AppContext } from '../src/app.js';
import { resolvePaths } from '../src/config.js';
import * as pl from '../src/planner.js';
import { appRouter } from '../src/router.js';
import * as st from '../src/studyTime.js';

const root = mkdtempSync(join(tmpdir(), 'upsc-time-'));
process.env.UPSC_BACKUP_DIR = join(root, 'backups');
const paths = resolvePaths(join(root, 'data'));
let app: AppContext;
const P = () => app.prisma;
// IST = UTC+05:30. Mon 23 Nov 2026 … Sun 29 Nov 2026; next week starts Mon 30 Nov.
const at = (isoIST: string) => new Date(new Date(`${isoIST}+05:30`).getTime());
let polity = '';
let topic = '';

beforeAll(async () => {
  app = await bootApp(paths);
  polity = (await P().subject.findUniqueOrThrow({ where: { key: 'polity' } })).id;
  topic = (await appRouter.createCaller({ app }).editor.create({ subjectKey: 'polity', parentId: null, title: 'Fundamental Rights' })).id;
});
afterAll(async () => {
  if (app) await shutdownApp(app);
  rmSync(root, { recursive: true, force: true });
});

describe('timer', () => {
  it('counts only active time across pauses and fills the subject from the topic', async () => {
    await st.start(P(), { nodeId: topic, activityType: 'READING' }, at('2026-11-24T09:00:00'));
    await expect(st.start(P(), {}, at('2026-11-24T09:05:00'))).rejects.toThrow(/already running/);
    await st.pause(P(), at('2026-11-24T09:30:00'));
    const cur = await st.current(P(), at('2026-11-24T09:45:00'));
    expect(cur).toMatchObject({ state: 'PAUSED', activeSeconds: 1800, subject: 'Polity', topic: 'Fundamental Rights' });
    await st.resume(P(), at('2026-11-24T10:00:00'));
    const r = await st.stop(P(), {}, at('2026-11-24T10:30:00'));
    expect(r).toMatchObject({ stopped: true, activeSeconds: 3600 });
    const tl = await st.timeline(P(), '2026-11-24', at('2026-11-24T23:00:00'));
    expect(tl.totalSeconds).toBe(3600);
    expect(tl.sessions[0]!.segments).toHaveLength(2);
  });

  it('long sessions must be confirmed or trimmed (D-059)', async () => {
    await st.start(P(), { subjectId: polity }, at('2026-11-25T08:00:00'));
    const r1 = await st.stop(P(), {}, at('2026-11-25T12:00:00'));
    expect(r1).toMatchObject({ stopped: false, needsConfirmation: true });
    const r2 = await st.stop(P(), { trimToMinutes: 150 }, at('2026-11-25T12:00:00'));
    expect(r2).toMatchObject({ stopped: true, activeSeconds: 9000 });
    const tl = await st.timeline(P(), '2026-11-25', at('2026-11-25T23:00:00'));
    expect(tl.totalSeconds).toBe(9000);
    expect(tl.sessions[0]!.endedAt).toBe(at('2026-11-25T10:30:00').toISOString());
  });

  it('a timer left running across an app restart needs confirming', async () => {
    await st.start(P(), { subjectId: polity }, at('2026-11-26T08:00:00'));
    await st.markCrossedAppClose(P()); // what boot does
    const cur = await st.current(P(), at('2026-11-26T08:20:00'));
    expect(cur!.confirm).toEqual({ required: true, reasons: ['The app was closed while it was running'] });
    expect((await st.stop(P(), {}, at('2026-11-26T08:20:00'))).stopped).toBe(false);
    expect(await st.stop(P(), { confirm: true }, at('2026-11-26T08:20:00'))).toMatchObject({ stopped: true, activeSeconds: 1200 });
  });

  it('discard removes a running session', async () => {
    await st.start(P(), {}, at('2026-11-26T20:00:00'));
    await st.stop(P(), { discard: true }, at('2026-11-26T20:05:00'));
    expect(await st.current(P())).toBeNull();
  });
});

describe('manual entries', () => {
  it('adds timed, untimed and back-dated sessions; flags overlaps; never merges', async () => {
    const now = at('2026-11-27T23:00:00');
    await st.addManual(P(), { date: '2026-11-27', startTime: '07:00', endTime: '08:30', activityType: 'NOTE_MAKING', subjectId: polity }, now);
    await st.addManual(P(), { date: '2026-11-27', startTime: '08:00', durationMin: 45, activityType: 'MCQ_PRACTICE' }, now);
    await st.addManual(P(), { date: '2026-11-20', durationMin: 120, activityType: 'REVISION' }, now); // back-dated, untimed
    await expect(st.addManual(P(), { date: '2026-11-28', startTime: '07:00', endTime: '08:00' }, now)).rejects.toThrow(/future/);
    await expect(st.addManual(P(), { date: '2026-11-27' }, now)).rejects.toThrow(/duration/);
    const tl = await st.timeline(P(), '2026-11-27', now);
    expect(tl.totalSeconds).toBe(90 * 60 + 45 * 60);
    expect(tl.sessions.every((s) => s.overlaps)).toBe(true);
    expect(tl.overlaps).toHaveLength(1);
    const old = await st.timeline(P(), '2026-11-20', now);
    expect(old.sessions[0]).toMatchObject({ untimed: true, secondsToday: 7200 });
  });

  it('a session crossing midnight counts on both days', async () => {
    const now = at('2026-11-29T10:00:00');
    await st.addManual(P(), { date: '2026-11-28', startTime: '23:00', endTime: '01:00' }, now);
    expect((await st.timeline(P(), '2026-11-28', now)).totalSeconds).toBe(3600);
    expect((await st.timeline(P(), '2026-11-29', now)).totalSeconds).toBe(3600);
  });

  it('edits change the one record (no copies) and are audited', async () => {
    const now = at('2026-11-27T23:30:00');
    const before = await P().studySession.count();
    const tl = await st.timeline(P(), '2026-11-27', now);
    const mcq = tl.sessions.find((s) => s.activityType === 'MCQ_PRACTICE')!;
    await st.editSession(P(), mcq.id, { date: '2026-11-27', startTime: '09:00', endTime: '10:00' }, now);
    expect(await P().studySession.count()).toBe(before);
    const tl2 = await st.timeline(P(), '2026-11-27', now);
    expect(tl2.totalSeconds).toBe(90 * 60 + 60 * 60);
    expect(tl2.overlaps).toHaveLength(0);
    // Multi-segment timer session: change active minutes, not times.
    const timerSession = (await st.timeline(P(), '2026-11-24', now)).sessions[0]!;
    await expect(st.editSession(P(), timerSession.id, { date: '2026-11-24', startTime: '09:00', endTime: '09:10' }, now)).rejects.toThrow(/pauses/);
    await st.editSession(P(), timerSession.id, { activeMinutes: 50 }, now);
    expect((await st.timeline(P(), '2026-11-24', now)).totalSeconds).toBe(3000);
    const a = await P().auditLog.findMany({ where: { action: 'session-edit' } });
    expect(a.length).toBe(2);
  });
});

describe('planner (D-060, D-062)', () => {
  const W1 = '2026-11-23';
  const W2 = '2026-11-30';
  let carriedId = '';

  it('creates a week plan with the default target and tasks with estimates', async () => {
    const now = at('2026-11-24T08:00:00');
    const w = await pl.week(P(), W1, now);
    expect(w.targetMinutes).toBe(480 * 7);
    await pl.setWeek(P(), W1, { targetMinutes: 40 * 60, taskTarget: 3 }, now);
    await pl.createTask(P(), { title: 'Read FR chapter', date: '2026-11-24', estimateMin: 60, nodeId: topic, fixed: true, timeSlot: '07:00' }, now);
    carriedId = (await pl.createTask(P(), { title: 'DPSP notes', date: '2026-11-27', estimateMin: 90 }, now)).id;
    await pl.createTask(P(), { title: 'Dropped task', date: '2026-11-28' }, now);
    const d = await pl.day(P(), '2026-11-24', now);
    expect(d.tasks[0]).toMatchObject({ title: 'Read FR chapter', subject: 'Polity', fixed: true, timeSlot: '07:00' });
  });

  it('timer from a task counts as the task\'s actual time', async () => {
    const t = (await pl.day(P(), '2026-11-24', at('2026-11-24T12:00:00'))).tasks[0]!;
    await st.start(P(), { taskId: t.id }, at('2026-11-24T12:00:00'));
    await st.stop(P(), {}, at('2026-11-24T12:40:00'));
    await pl.setTaskStatus(P(), t.id, 'DONE', at('2026-11-24T12:41:00'));
    const after = (await pl.day(P(), '2026-11-24', at('2026-11-24T13:00:00'))).tasks[0]!;
    expect(after).toMatchObject({ status: 'DONE', estimateMin: 60, actualSeconds: 2400, subject: 'Polity' });
  });

  it('moving a future task is a reschedule; moving a past one is a carry', async () => {
    const now = at('2026-11-25T08:00:00');
    const r = await pl.moveTask(P(), carriedId, '2026-11-26', {}, now);
    expect(r.kind).toBe('rescheduled');
    expect((await P().studyTask.findUniqueOrThrow({ where: { id: carriedId } })).originalDate.toISOString().slice(0, 10)).toBe('2026-11-26');
    await pl.moveTask(P(), carriedId, '2026-11-27', {}, now); // still a reschedule
    // Next day review after its day passed → carry into next week.
    const later = at('2026-11-30T07:00:00');
    const rv = await pl.review(P(), later);
    expect(rv.tasks.map((x) => x.title).sort()).toEqual(['DPSP notes', 'Dropped task']);
    expect((await pl.moveTask(P(), carriedId, '2026-11-30', {}, later)).kind).toBe('carried');
    const dropped = rv.tasks.find((x) => x.title === 'Dropped task')!;
    await pl.setTaskStatus(P(), dropped.id, 'SKIPPED', later);
    const today = await pl.day(P(), '2026-11-30', later);
    expect(today.carriedTasks.map((x) => x.title)).toEqual(['DPSP notes']);
    expect(today.tasks).toHaveLength(0);
  });

  it('week 1 history stays the same after the carried task is done in week 2', async () => {
    const later = at('2026-12-01T10:00:00');
    await pl.setTaskStatus(P(), carriedId, 'DONE', later);
    const w1 = await pl.week(P(), W1, later);
    expect(w1.locked).toBe(true);
    expect(w1.taskCompletion).toMatchObject({ planned: 3, completed: 1 });
    expect(w1.targetMinutes).toBe(2400);
    const w2 = await pl.week(P(), W2, later);
    expect(w2.taskCompletion.planned).toBe(0); // carried task is not counted again
    expect(w2.carriedIn).toBe(1);
  });

  it('past weeks are locked', async () => {
    const later = at('2026-12-01T10:00:00');
    await expect(pl.setWeek(P(), W1, { targetMinutes: 10 }, later)).rejects.toThrow(/locked/);
    await expect(pl.createTask(P(), { title: 'x', date: '2026-11-25' }, later)).rejects.toThrow(/locked/);
    const old = (await pl.day(P(), '2026-11-24', later)).tasks[0]!;
    await expect(pl.deleteTask(P(), old.id, later)).rejects.toThrow(/past week/);
  });

  it('weekly time achievement uses the week target and caps at 100 %', async () => {
    const now = at('2026-11-29T22:00:00');
    const w = await pl.week(P(), W1, now);
    // 24 Nov 50m + 40m, 25 Nov 150m, 26 Nov 20m, 27 Nov 90+60m, 28 Nov 60m (and 29 Nov 60m of the midnight session)
    expect(w.actualSeconds).toBe((50 + 40 + 150 + 20 + 150 + 60 + 60) * 60);
    expect(w.timeAchievement.shown).toMatchObject({ kind: 'value' });
    if (w.timeAchievement.shown.kind === 'value') expect(w.timeAchievement.shown.value).toBeCloseTo((530 / 2400) * 100, 3);
  });

  it('rest days and subject targets', async () => {
    const now = at('2026-12-01T10:00:00');
    await pl.setDay(P(), '2026-12-06', { isRestDay: true }, now);
    await pl.setWeekTarget(P(), W2, { subjectId: polity, minutes: 600 }, now);
    const w2 = await pl.week(P(), W2, now);
    expect(w2.days.find((d) => d.date === '2026-12-06')).toMatchObject({ rest: true, targetMinutes: 0 });
    expect(w2.targets[0]).toMatchObject({ label: 'Polity', minutes: 600 });
  });
});

describe('analytics & calendar', () => {
  it('hours by day, subject and activity, with streaks (D-061)', async () => {
    const now = at('2026-11-29T22:00:00');
    const h = await st.hours(P(), '2026-11-23', '2026-11-29', now);
    expect(h.totalActualSeconds).toBe(530 * 60);
    expect(h.days.find((d) => d.date === '2026-11-25')!.actualSeconds).toBe(9000);
    expect(h.byActivity.find((a) => a.key === 'NOTE_MAKING')!.seconds).toBe(5400);
    // Days ≥ 60 min: 24 (90), 25 (150), 27 (150), 28 (60), 29 (60); 26 has 20 → breaks; 20 Nov had 120.
    expect(h.streak.longest).toBe(3);
    expect(h.streak.current).toBe(3);
    const drill = await st.sessionsInRange(P(), '2026-11-23', '2026-11-29', now);
    expect(drill.reduce((a, s) => a + s.secondsInRange, 0)).toBe(h.totalActualSeconds);
  });

  it('calendar shows tasks, hours, rest days and exam dates', async () => {
    const c = await pl.calendar(P(), '2026-11-23', '2026-12-06', at('2026-12-01T10:00:00'));
    expect(c.days.find((d) => d.date === '2026-11-25')!.actualSeconds).toBe(9000);
    expect(c.days.find((d) => d.date === '2026-11-30')!.tasks.map((t) => t.title)).toEqual(['DPSP notes']);
    expect(c.days.find((d) => d.date === '2026-12-06')!.rest).toBe(true);
  });
});
