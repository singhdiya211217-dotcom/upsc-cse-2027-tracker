/**
 * Study time (Phase 4): timer, manual/back-dated sessions, timeline and hours
 * analytics. A session is one record; editing never creates a copy.
 */
import {
  activeSeconds,
  addDaysStr,
  datesBetween,
  isoWeekday,
  localDateString,
  localMidnight,
  needsConfirmation,
  overlappingPairs,
  secondsByDay,
  streaks,
  weekStartOf,
  type Segment,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';

export class TimeError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });

export const ACTIVITY_TYPES = ['READING', 'NOTE_MAKING', 'VIDEO_LECTURE', 'MCQ_PRACTICE', 'ANSWER_WRITING', 'REVISION', 'MOCK_TEST', 'CURRENT_AFFAIRS', 'FLASHCARDS', 'INTERVIEW_PREP', 'OTHER'] as const;
export type ActivityTypeKey = (typeof ACTIVITY_TYPES)[number];

export interface SessionLinks {
  activityType?: ActivityTypeKey;
  subjectId?: string | null;
  paperId?: string | null;
  nodeId?: string | null;
  resourceId?: string | null;
  unitId?: string | null;
  taskId?: string | null;
  /** The revision this time is spent on (Phase 5) */
  revisionId?: string | null;
  description?: string | null;
  notes?: string | null;
}

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new TimeError('Profile missing.');
  return p;
}

async function audit(t: Tx, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType: 'StudySession', entityId, action, changes: changes as Prisma.InputJsonValue } });
}

/** Fill subject (and paper) from the topic or resource when not given. */
async function resolveLinks(t: Tx, l: SessionLinks): Promise<SessionLinks> {
  const out = { ...l };
  if (l.nodeId) {
    const n = await t.syllabusNode.findUnique({ where: { id: l.nodeId } });
    if (!n) throw new TimeError('Topic not found.');
    out.subjectId = out.subjectId ?? n.subjectId;
  }
  if (l.unitId) {
    const u = await t.resourceUnit.findUnique({ where: { id: l.unitId } });
    if (!u) throw new TimeError('Chapter not found.');
    out.resourceId = out.resourceId ?? u.resourceId;
  }
  if (l.taskId) {
    const task = await t.studyTask.findUnique({ where: { id: l.taskId } });
    if (!task) throw new TimeError('Task not found.');
    out.subjectId = out.subjectId ?? task.subjectId;
    out.nodeId = out.nodeId ?? task.nodeId;
    out.resourceId = out.resourceId ?? task.resourceId;
    out.unitId = out.unitId ?? task.unitId;
    out.activityType = out.activityType ?? task.activityType ?? undefined;
  }
  if (l.revisionId) {
    const r = await t.revision.findUnique({ where: { id: l.revisionId }, include: { track: { include: { node: true } } } });
    if (!r) throw new TimeError('Revision not found.');
    if (r.status !== 'SCHEDULED') throw new TimeError('That revision is already closed.');
    out.nodeId = out.nodeId ?? r.track.nodeId;
    out.subjectId = out.subjectId ?? r.track.node.subjectId;
    out.activityType = out.activityType ?? 'REVISION';
  }
  return out;
}

const linkData = (l: SessionLinks) => ({
  ...(l.activityType ? { activityType: l.activityType } : {}),
  subjectId: l.subjectId ?? null,
  paperId: l.paperId ?? null,
  nodeId: l.nodeId ?? null,
  resourceId: l.resourceId ?? null,
  unitId: l.unitId ?? null,
  taskId: l.taskId ?? null,
  revisionId: l.revisionId ?? null,
  description: l.description ?? null,
  notes: l.notes ?? null,
});

// ───────────────────────── Timer ─────────────────────────

async function openSession(t: Tx | PrismaClient) {
  return t.studySession.findFirst({ where: { state: { in: ['RUNNING', 'PAUSED'] } }, include: { segments: { orderBy: { startedAt: 'asc' } } } });
}

/** Mark any running/paused timer as having crossed an app close (called at boot, D-059). */
export async function markCrossedAppClose(prisma: PrismaClient) {
  await prisma.studySession.updateMany({ where: { state: { in: ['RUNNING', 'PAUSED'] } }, data: { crossedAppClose: true } });
}

export async function current(prisma: PrismaClient, now = new Date()) {
  const s = await openSession(prisma);
  if (!s) return null;
  const p = await profile(prisma);
  const active = activeSeconds(s.segments.map((x) => ({ start: x.startedAt, end: x.endedAt })), now);
  const [subject, node, resource, task] = await Promise.all([
    s.subjectId ? prisma.subject.findUnique({ where: { id: s.subjectId } }) : null,
    s.nodeId ? prisma.syllabusNode.findUnique({ where: { id: s.nodeId } }) : null,
    s.resourceId ? prisma.resource.findUnique({ where: { id: s.resourceId } }) : null,
    s.taskId ? prisma.studyTask.findUnique({ where: { id: s.taskId } }) : null,
  ]);
  return {
    id: s.id,
    state: s.state,
    startedAt: s.startedAt.toISOString(),
    activeSeconds: active,
    runningSince: s.state === 'RUNNING' ? s.segments.at(-1)?.startedAt.toISOString() ?? null : null,
    activityType: s.activityType,
    description: s.description,
    subject: subject?.name ?? null,
    topic: node?.title ?? null,
    resource: resource?.name ?? null,
    task: task?.title ?? null,
    revisionId: s.revisionId,
    confirm: needsConfirmation(active, s.crossedAppClose, p.longSessionMinutes),
  };
}

export function start(prisma: PrismaClient, links: SessionLinks, now = new Date()) {
  return tx(prisma, async (t) => {
    if (await openSession(t)) throw new TimeError('A timer is already running. Stop it first.');
    const l = await resolveLinks(t, links);
    const s = await t.studySession.create({ data: { source: 'TIMER', state: 'RUNNING', startedAt: now, ...linkData(l) } });
    await t.studySegment.create({ data: { sessionId: s.id, startedAt: now } });
    await audit(t, s.id, 'timer-start', { activityType: l.activityType ?? 'READING' });
    return { id: s.id };
  });
}

export function pause(prisma: PrismaClient, now = new Date()) {
  return tx(prisma, async (t) => {
    const s = await openSession(t);
    if (!s || s.state !== 'RUNNING') throw new TimeError('No running timer to pause.');
    const open = s.segments.find((x) => !x.endedAt);
    if (open) await t.studySegment.update({ where: { id: open.id }, data: { endedAt: now } });
    await t.studySession.update({ where: { id: s.id }, data: { state: 'PAUSED' } });
    return { ok: true };
  });
}

export function resume(prisma: PrismaClient, now = new Date()) {
  return tx(prisma, async (t) => {
    const s = await openSession(t);
    if (!s || s.state !== 'PAUSED') throw new TimeError('No paused timer to resume.');
    await t.studySegment.create({ data: { sessionId: s.id, startedAt: now } });
    await t.studySession.update({ where: { id: s.id }, data: { state: 'RUNNING' } });
    return { ok: true };
  });
}

/** Update what the running timer is linked to (activity, topic, description…). */
export function updateCurrent(prisma: PrismaClient, links: SessionLinks) {
  return tx(prisma, async (t) => {
    const s = await openSession(t);
    if (!s) throw new TimeError('No timer running.');
    const l = await resolveLinks(t, links);
    await t.studySession.update({ where: { id: s.id }, data: linkData({ ...s, ...l } as SessionLinks) });
    return { ok: true };
  });
}

/**
 * Stop the timer. Long sessions, or ones that crossed an app close, need
 * `confirm` (keep as is) or `trimToMinutes` (shorten) — D-059. `discard` deletes it.
 */
export function stop(prisma: PrismaClient, opts: { confirm?: boolean; trimToMinutes?: number; discard?: boolean }, now = new Date()) {
  return tx(prisma, async (t) => {
    const s = await openSession(t);
    if (!s) throw new TimeError('No timer running.');
    const p = await profile(t);
    if (opts.discard) {
      await t.studySession.delete({ where: { id: s.id } });
      await audit(t, s.id, 'timer-discard', {});
      return { stopped: true as const, discarded: true, activeSeconds: 0 };
    }
    const segs = s.segments.map((x) => ({ id: x.id, start: x.startedAt, end: x.endedAt ?? now }));
    let active = activeSeconds(segs, now);
    const check = needsConfirmation(active, s.crossedAppClose, p.longSessionMinutes);
    if (check.required && !opts.confirm && opts.trimToMinutes === undefined) {
      return { stopped: false as const, needsConfirmation: true, reasons: check.reasons, activeSeconds: active };
    }
    // Close the open segment first.
    const open = s.segments.find((x) => !x.endedAt);
    if (open) await t.studySegment.update({ where: { id: open.id }, data: { endedAt: now } });
    let endedAt = now;
    if (opts.trimToMinutes !== undefined) {
      if (opts.trimToMinutes < 1) throw new TimeError('Keep at least 1 minute, or discard the session.');
      let remaining = Math.min(opts.trimToMinutes * 60, active);
      for (const seg of segs) {
        const len = (seg.end.getTime() - seg.start.getTime()) / 1000;
        if (remaining <= 0) await t.studySegment.delete({ where: { id: seg.id } });
        else if (len > remaining) {
          endedAt = new Date(seg.start.getTime() + remaining * 1000);
          await t.studySegment.update({ where: { id: seg.id }, data: { endedAt } });
          remaining = 0;
        } else {
          remaining -= len;
          endedAt = seg.end;
        }
      }
      active = Math.min(opts.trimToMinutes * 60, active);
    }
    await t.studySession.update({ where: { id: s.id }, data: { state: 'STOPPED', endedAt, activeSeconds: Math.round(active) } });
    await audit(t, s.id, opts.trimToMinutes !== undefined ? 'timer-stop-trimmed' : 'timer-stop', { activeSeconds: Math.round(active), confirmedLong: check.required });
    return { stopped: true as const, discarded: false, activeSeconds: Math.round(active), revisionId: s.revisionId };
  });
}

// ───────────────────────── Manual sessions & edits ─────────────────────────

export interface ManualInput extends SessionLinks {
  date: string;
  /** "HH:MM" local; omit both for an untimed entry with a duration */
  startTime?: string | null;
  endTime?: string | null;
  durationMin?: number | null;
}

function localTime(date: string, hhmm: string, tz: string): Date {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new TimeError('Times look like 09:30.');
  return new Date(localMidnight(date, tz).getTime() + (Number(m[1]) * 60 + Number(m[2])) * 60_000);
}

function interval(input: ManualInput, tz: string, now: Date): { start: Date; end: Date; untimed: boolean } {
  if (input.startTime) {
    const start = localTime(input.date, input.startTime, tz);
    let end: Date;
    if (input.endTime) {
      end = localTime(input.date, input.endTime, tz);
      if (end <= start) end = new Date(end.getTime() + 864e5); // ends after midnight
    } else if (input.durationMin) end = new Date(start.getTime() + input.durationMin * 60_000);
    else throw new TimeError('Give an end time or a duration.');
    if (end > now) throw new TimeError('A manual entry cannot end in the future.');
    if ((end.getTime() - start.getTime()) / 36e5 > 16) throw new TimeError('One session cannot be longer than 16 hours.');
    return { start, end, untimed: false };
  }
  if (!input.durationMin || input.durationMin < 1) throw new TimeError('Give a duration, or start and end times.');
  if (input.durationMin > 16 * 60) throw new TimeError('One session cannot be longer than 16 hours.');
  const start = localMidnight(input.date, tz);
  if (start > now) throw new TimeError('That date is in the future.');
  return { start, end: new Date(start.getTime() + input.durationMin * 60_000), untimed: true };
}

export function addManual(prisma: PrismaClient, input: ManualInput, now = new Date()) {
  return tx(prisma, (t) => addManualTx(t, input, now));
}

/** Manual entry inside an existing transaction (used when completing a revision). */
export async function addManualTx(t: Tx, input: ManualInput, now = new Date()) {
  {
    const p = await profile(t);
    const { start, end, untimed } = interval(input, p.timezone, now);
    const l = await resolveLinks(t, input);
    const s = await t.studySession.create({
      data: { source: 'MANUAL', state: 'STOPPED', startedAt: start, endedAt: end, untimed, activeSeconds: Math.round((end.getTime() - start.getTime()) / 1000), ...linkData(l) },
    });
    await t.studySegment.create({ data: { sessionId: s.id, startedAt: start, endedAt: end } });
    await audit(t, s.id, 'session-add', { date: input.date, minutes: Math.round((end.getTime() - start.getTime()) / 60000), untimed });
    return { id: s.id };
  }
}

/**
 * Edit a stopped session in place (never a copy). Times can be changed for
 * single-segment sessions; a multi-segment timer session can set its active
 * minutes (the last segment is shortened or extended).
 */
export function editSession(prisma: PrismaClient, id: string, input: Partial<ManualInput> & { activeMinutes?: number }, now = new Date()) {
  return tx(prisma, async (t) => {
    const s = await t.studySession.findUnique({ where: { id }, include: { segments: { orderBy: { startedAt: 'asc' } } } });
    if (!s) throw new TimeError('Session not found.');
    if (s.state !== 'STOPPED') throw new TimeError('Stop the timer before editing this session.');
    const p = await profile(t);
    const before = { startedAt: s.startedAt.toISOString(), endedAt: s.endedAt?.toISOString(), activeSeconds: s.activeSeconds };
    const data: Prisma.StudySessionUpdateInput = {};
    if (input.date && (input.startTime !== undefined || input.durationMin !== undefined)) {
      if (s.segments.length > 1) throw new TimeError('This timer session had pauses; change its active minutes instead of its times.');
      const iv = interval(input as ManualInput, p.timezone, now);
      await t.studySegment.deleteMany({ where: { sessionId: id } });
      await t.studySegment.create({ data: { sessionId: id, startedAt: iv.start, endedAt: iv.end } });
      Object.assign(data, { startedAt: iv.start, endedAt: iv.end, untimed: iv.untimed, activeSeconds: Math.round((iv.end.getTime() - iv.start.getTime()) / 1000) });
    } else if (input.activeMinutes !== undefined) {
      if (input.activeMinutes < 1) throw new TimeError('At least 1 minute.');
      const segs = s.segments.map((x) => ({ start: x.startedAt, end: x.endedAt! }));
      const others = activeSeconds(segs.slice(0, -1), now);
      const last = s.segments.at(-1)!;
      const lastLen = input.activeMinutes * 60 - others;
      if (lastLen <= 0) throw new TimeError('That is shorter than the earlier parts of this session.');
      const newEnd = new Date(last.startedAt.getTime() + lastLen * 1000);
      await t.studySegment.update({ where: { id: last.id }, data: { endedAt: newEnd } });
      Object.assign(data, { endedAt: newEnd, activeSeconds: input.activeMinutes * 60 });
    }
    const l = await resolveLinks(t, { ...s, ...input } as SessionLinks);
    Object.assign(data, linkData({ ...l, activityType: input.activityType ?? s.activityType } as SessionLinks));
    await t.studySession.update({ where: { id }, data });
    const after = await t.studySession.findUnique({ where: { id } });
    await audit(t, id, 'session-edit', { before, after: { startedAt: after!.startedAt.toISOString(), endedAt: after!.endedAt?.toISOString(), activeSeconds: after!.activeSeconds } });
    return { ok: true };
  });
}

export function deleteSession(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const s = await t.studySession.findUnique({ where: { id } });
    if (!s) throw new TimeError('Session not found.');
    if (s.state !== 'STOPPED') throw new TimeError('Stop or discard the running timer instead.');
    await t.studySession.delete({ where: { id } });
    await audit(t, id, 'session-delete', { startedAt: s.startedAt.toISOString(), activeSeconds: s.activeSeconds });
    return { ok: true };
  });
}

// ───────────────────────── Reading: timeline & analytics ─────────────────────────

type SessionRow = Prisma.StudySessionGetPayload<{ include: { segments: true; subject: true; paper: true; node: true; resource: true; task: true } }>;

async function sessionsBetween(prisma: PrismaClient, from: Date, to: Date): Promise<SessionRow[]> {
  return prisma.studySession.findMany({
    where: { startedAt: { lt: to }, OR: [{ endedAt: null }, { endedAt: { gt: from } }] },
    include: { segments: true, subject: true, paper: true, node: true, resource: true, task: true },
    orderBy: { startedAt: 'asc' },
  });
}

const segsOf = (s: SessionRow): Segment[] => s.segments.map((x) => ({ start: x.startedAt, end: x.endedAt }));

/** One day: blocks, untimed entries, overlaps and totals. */
export async function timeline(prisma: PrismaClient, date: string, now = new Date()) {
  const p = await profile(prisma);
  const from = localMidnight(date, p.timezone);
  const to = localMidnight(addDaysStr(date, 1), p.timezone);
  const rows = await sessionsBetween(prisma, from, to);
  const clip = (d: Date) => new Date(Math.min(Math.max(d.getTime(), from.getTime()), to.getTime()));
  const timed = rows.filter((r) => !r.untimed);
  const pairs = overlappingPairs(
    timed.flatMap((r) => r.segments.map((g) => ({ id: r.id, start: g.startedAt, end: g.endedAt ?? now }))),
  );
  const overlapping = new Set(pairs.flat());
  const daySeconds = (r: SessionRow) => secondsByDay(segsOf(r), p.timezone, now).get(date) ?? 0;
  const view = (r: SessionRow) => ({
    id: r.id,
    source: r.source,
    state: r.state,
    activityType: r.activityType,
    subject: r.subject?.name ?? null,
    subjectKey: r.subject?.key ?? null,
    paper: r.paper?.code ?? null,
    topic: r.node?.title ?? null,
    nodeId: r.nodeId,
    resource: r.resource?.name ?? null,
    resourceId: r.resourceId,
    task: r.task?.title ?? null,
    taskId: r.taskId,
    description: r.description,
    notes: r.notes,
    untimed: r.untimed,
    startedAt: r.startedAt.toISOString(),
    endedAt: r.endedAt?.toISOString() ?? null,
    segments: r.segments.map((g) => ({ start: clip(g.startedAt).toISOString(), end: clip(g.endedAt ?? now).toISOString() })),
    secondsToday: daySeconds(r),
    overlaps: overlapping.has(r.id),
    crossedAppClose: r.crossedAppClose,
  });
  const sessions = rows.map(view);
  const totals = (key: (r: SessionRow) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + daySeconds(r));
    return [...m.entries()].map(([k, v]) => ({ key: k, seconds: v })).sort((a, b) => b.seconds - a.seconds);
  };
  return {
    date,
    totalSeconds: sessions.reduce((a, s) => a + s.secondsToday, 0),
    sessions,
    bySubject: totals((r) => r.subject?.name ?? 'No subject'),
    byActivity: totals((r) => r.activityType),
    byPaper: totals((r) => r.paper?.code ?? 'No paper'),
    overlaps: pairs,
  };
}

async function restDaysBetween(prisma: PrismaClient, from: string, to: string, fixedRest: number[]) {
  const plans = await prisma.dailyPlan.findMany({ where: { date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } } });
  const ad = new Map(plans.map((d) => [d.date.toISOString().slice(0, 10), d]));
  const rest = new Set<string>();
  for (const d of datesBetween(from, to)) {
    const plan = ad.get(d);
    if (plan ? plan.isRestDay : fixedRest.includes(isoWeekday(d))) rest.add(d);
  }
  return { rest, plans: ad };
}

/** Hours analytics for a date range: daily series (actual vs planned), splits, streaks. */
export async function hours(prisma: PrismaClient, from: string, to: string, now = new Date()) {
  if (to < from) throw new TimeError('End date is before start date.');
  if (datesBetween(from, to).length > 400) throw new TimeError('Choose a range of at most about a year.');
  const p = await profile(prisma);
  const rows = await sessionsBetween(prisma, localMidnight(from, p.timezone), localMidnight(addDaysStr(to, 1), p.timezone));
  const perDay = new Map<string, number>();
  const bySubject = new Map<string, number>();
  const byActivity = new Map<string, number>();
  const byPaper = new Map<string, number>();
  for (const r of rows) {
    for (const [d, sec] of secondsByDay(segsOf(r), p.timezone, now)) {
      if (d < from || d > to) continue;
      perDay.set(d, (perDay.get(d) ?? 0) + sec);
      const sub = r.subject?.name ?? 'No subject';
      bySubject.set(sub, (bySubject.get(sub) ?? 0) + sec);
      byActivity.set(r.activityType, (byActivity.get(r.activityType) ?? 0) + sec);
      const pap = r.paper?.code ?? 'No paper';
      byPaper.set(pap, (byPaper.get(pap) ?? 0) + sec);
    }
  }
  const { rest, plans } = await restDaysBetween(prisma, from, to, p.fixedRestDays);
  const days = datesBetween(from, to).map((d) => ({
    date: d,
    actualSeconds: perDay.get(d) ?? 0,
    plannedSeconds: rest.has(d) ? 0 : (plans.get(d)?.targetMinutes ?? p.dailyTargetMinutes) * 60,
    rest: rest.has(d),
  }));
  // Streaks look at all history, not only the selected range.
  const first = await prisma.studySession.findFirst({ where: { state: 'STOPPED' }, orderBy: { startedAt: 'asc' } });
  const today = localDateString(now, p.timezone);
  let streak = streaks({ minutesByDay: new Map(), restDays: new Set(), thresholdMin: p.streakMinutes, from: null, today });
  if (first) {
    const firstDay = localDateString(first.startedAt, p.timezone);
    const all = await sessionsBetween(prisma, localMidnight(firstDay, p.timezone), localMidnight(addDaysStr(today, 1), p.timezone));
    const mins = new Map<string, number>();
    for (const r of all) for (const [d, sec] of secondsByDay(segsOf(r), p.timezone, now)) mins.set(d, (mins.get(d) ?? 0) + sec / 60);
    const allRest = await restDaysBetween(prisma, firstDay, today, p.fixedRestDays);
    streak = streaks({ minutesByDay: mins, restDays: allRest.rest, thresholdMin: p.streakMinutes, from: firstDay, today });
  }
  const studied = days.filter((d) => d.actualSeconds > 0).length;
  const sum = (m: Map<string, number>) => [...m.entries()].map(([key, seconds]) => ({ key, seconds })).sort((a, b) => b.seconds - a.seconds);
  const totalActual = days.reduce((a, d) => a + d.actualSeconds, 0);
  return {
    from,
    to,
    totalActualSeconds: totalActual,
    totalPlannedSeconds: days.reduce((a, d) => a + d.plannedSeconds, 0),
    averagePerDaySeconds: days.length ? totalActual / days.length : 0,
    averagePerStudyDaySeconds: studied ? totalActual / studied : 0,
    days,
    bySubject: sum(bySubject),
    byActivity: sum(byActivity),
    byPaper: sum(byPaper),
    streak: { ...streak, thresholdMinutes: p.streakMinutes },
    weekStart: weekStartOf(from),
  };
}

/** Sessions behind a number (drill-down): every session touching the range. */
export async function sessionsInRange(prisma: PrismaClient, from: string, to: string, now = new Date()) {
  const p = await profile(prisma);
  const rows = await sessionsBetween(prisma, localMidnight(from, p.timezone), localMidnight(addDaysStr(to, 1), p.timezone));
  return rows.map((r) => {
    const days = secondsByDay(segsOf(r), p.timezone, now);
    const inRange = [...days.entries()].filter(([d]) => d >= from && d <= to).reduce((a, [, s]) => a + s, 0);
    return { id: r.id, date: localDateString(r.startedAt, p.timezone), startedAt: r.startedAt.toISOString(), untimed: r.untimed, activityType: r.activityType, subject: r.subject?.name ?? null, topic: r.node?.title ?? null, resource: r.resource?.name ?? null, task: r.task?.title ?? null, source: r.source, secondsInRange: inRange };
  });
}
