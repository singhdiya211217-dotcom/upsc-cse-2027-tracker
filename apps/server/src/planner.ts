/**
 * Planner (Phase 4): tasks, daily and weekly plans, carry-forward, calendar
 * and weekly metrics. Weekly history is never rewritten (D-060, D-062).
 */
import { addDaysStr, datesBetween, isoWeekday, localDateString, localMidnight, secondsByDay, taskCompletion, timeAchievement, weekStartOf } from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';

export class PlanError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new PlanError('Profile missing.');
  return p;
}
async function audit(t: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue } });
}
const todayOf = async (t: Tx | PrismaClient, now: Date) => localDateString(now, (await profile(t)).timezone);
/** A week is locked once its Sunday has passed. */
const weekLocked = (weekStart: string, today: string) => addDaysStr(weekStart, 6) < today;

// ───────────────────────── Tasks ─────────────────────────

export interface TaskInput {
  title: string;
  date: string;
  timeSlot?: string | null;
  estimateMin?: number | null;
  fixed?: boolean;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null;
  activityType?: string | null;
  subjectId?: string | null;
  nodeId?: string | null;
  resourceId?: string | null;
  unitId?: string | null;
  notes?: string | null;
}

function validSlot(s: string | null | undefined) {
  if (s && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new PlanError('Time slot looks like 07:30.');
}

export function createTask(prisma: PrismaClient, input: TaskInput, now = new Date()) {
  return tx(prisma, async (t) => {
    const title = input.title.trim();
    if (!title) throw new PlanError('Title cannot be empty.');
    validSlot(input.timeSlot);
    const today = await todayOf(t, now);
    if (weekLocked(weekStartOf(input.date), today)) throw new PlanError('That week has ended; plans for past weeks are locked.');
    let subjectId = input.subjectId ?? null;
    if (!subjectId && input.nodeId) subjectId = (await t.syllabusNode.findUnique({ where: { id: input.nodeId } }))?.subjectId ?? null;
    const order = await t.studyTask.count({ where: { plannedDate: D(input.date) } });
    const task = await t.studyTask.create({
      data: {
        title,
        plannedDate: D(input.date),
        originalDate: D(input.date),
        timeSlot: input.timeSlot ?? null,
        estimateMin: input.estimateMin ?? null,
        fixed: input.fixed ?? false,
        priority: input.priority ?? null,
        activityType: (input.activityType as never) ?? null,
        subjectId,
        nodeId: input.nodeId ?? null,
        resourceId: input.resourceId ?? null,
        unitId: input.unitId ?? null,
        notes: input.notes ?? null,
        sortOrder: order,
      },
    });
    await audit(t, 'StudyTask', task.id, 'task-create', { title, date: input.date });
    return { id: task.id };
  });
}

export function updateTask(prisma: PrismaClient, id: string, input: Partial<Omit<TaskInput, 'date'>>) {
  return tx(prisma, async (t) => {
    const task = await t.studyTask.findUnique({ where: { id } });
    if (!task) throw new PlanError('Task not found.');
    if (input.title !== undefined && !input.title.trim()) throw new PlanError('Title cannot be empty.');
    validSlot(input.timeSlot);
    await t.studyTask.update({
      where: { id },
      data: {
        title: input.title?.trim(),
        timeSlot: input.timeSlot,
        estimateMin: input.estimateMin,
        fixed: input.fixed,
        priority: input.priority,
        activityType: input.activityType as never,
        subjectId: input.subjectId,
        nodeId: input.nodeId,
        resourceId: input.resourceId,
        unitId: input.unitId,
        notes: input.notes,
      },
    });
    await audit(t, 'StudyTask', id, 'task-update', { ...input, notes: input.notes !== undefined ? '(notes)' : undefined });
    return { ok: true };
  });
}

export function setTaskStatus(prisma: PrismaClient, id: string, status: 'PLANNED' | 'DONE' | 'SKIPPED', now = new Date()) {
  return tx(prisma, async (t) => {
    const task = await t.studyTask.findUnique({ where: { id } });
    if (!task) throw new PlanError('Task not found.');
    await t.studyTask.update({ where: { id }, data: { status, completedAt: status === 'DONE' ? now : null } });
    await audit(t, 'StudyTask', id, 'task-status', { from: task.status, to: status });
    return { ok: true };
  });
}

/** Delete a task — only while its original week is still open, so history is never rewritten. */
export function deleteTask(prisma: PrismaClient, id: string, now = new Date()) {
  return tx(prisma, async (t) => {
    const task = await t.studyTask.findUnique({ where: { id } });
    if (!task) throw new PlanError('Task not found.');
    if (weekLocked(weekStartOf(S(task.originalDate)), await todayOf(t, now))) throw new PlanError('This task belongs to a past week and stays in its history. Mark it skipped instead.');
    await t.studyTask.delete({ where: { id } });
    await audit(t, 'StudyTask', id, 'task-delete', { title: task.title });
    return { ok: true };
  });
}

/**
 * Move a task to another day (calendar drag or "carry to tomorrow").
 * Before its day has passed and never carried → a reschedule (original date moves too).
 * Otherwise → a carry (original date kept, carryCount + 1). D-062.
 */
export function moveTask(prisma: PrismaClient, id: string, toDate: string, opts: { carry?: boolean } = {}, now = new Date()) {
  return tx(prisma, async (t) => {
    const task = await t.studyTask.findUnique({ where: { id } });
    if (!task) throw new PlanError('Task not found.');
    if (task.status === 'DONE') throw new PlanError('This task is already done.');
    const today = await todayOf(t, now);
    const planned = S(task.plannedDate);
    if (weekLocked(weekStartOf(toDate), today)) throw new PlanError('You can only move a task to a day in this week or later.');
    const isReschedule = !opts.carry && planned >= today && task.carryCount === 0 && !weekLocked(weekStartOf(S(task.originalDate)), today);
    await t.studyTask.update({
      where: { id },
      data: isReschedule
        ? { plannedDate: D(toDate), originalDate: D(toDate), status: 'PLANNED' }
        : { plannedDate: D(toDate), carryCount: { increment: 1 }, status: 'PLANNED' },
    });
    await audit(t, 'StudyTask', id, isReschedule ? 'task-reschedule' : 'task-carry', { from: planned, to: toDate, originalDate: S(task.originalDate) });
    return { kind: isReschedule ? ('rescheduled' as const) : ('carried' as const) };
  });
}

/** Next-day review: unfinished tasks from earlier days (D-062). */
export async function review(prisma: PrismaClient, now = new Date()) {
  const today = await todayOf(prisma, now);
  const rows = await prisma.studyTask.findMany({ where: { status: 'PLANNED', plannedDate: { lt: D(today) } }, orderBy: [{ plannedDate: 'asc' }, { sortOrder: 'asc' }], include: { subject: true } });
  return { today, tasks: rows.map((r) => ({ id: r.id, title: r.title, plannedDate: S(r.plannedDate), originalDate: S(r.originalDate), carryCount: r.carryCount, subject: r.subject?.name ?? null })) };
}

async function taskViews(prisma: PrismaClient, where: Prisma.StudyTaskWhereInput, now: Date) {
  const p = await profile(prisma);
  const rows = await prisma.studyTask.findMany({
    where,
    orderBy: [{ plannedDate: 'asc' }, { timeSlot: 'asc' }, { sortOrder: 'asc' }],
    include: { subject: true, node: true, resource: true, unit: true, sessions: { include: { segments: true } } },
  });
  const today = localDateString(now, p.timezone);
  return rows.map((r) => {
    const actual = r.sessions.reduce((a, s) => a + (s.state === 'STOPPED' ? s.activeSeconds : s.segments.reduce((b, g) => b + ((g.endedAt ?? now).getTime() - g.startedAt.getTime()) / 1000, 0)), 0);
    return {
      id: r.id,
      title: r.title,
      plannedDate: S(r.plannedDate),
      originalDate: S(r.originalDate),
      carried: r.carryCount > 0,
      carryCount: r.carryCount,
      timeSlot: r.timeSlot,
      estimateMin: r.estimateMin,
      actualSeconds: Math.round(actual),
      fixed: r.fixed,
      priority: r.priority,
      status: r.status,
      completedAt: r.completedAt?.toISOString() ?? null,
      overdue: r.status === 'PLANNED' && S(r.plannedDate) < today,
      activityType: r.activityType,
      subjectId: r.subjectId,
      subject: r.subject?.name ?? null,
      nodeId: r.nodeId,
      topic: r.node?.title ?? null,
      resourceId: r.resourceId,
      resource: r.resource?.name ?? null,
      unit: r.unit?.title ?? null,
      notes: r.notes,
    };
  });
}

// ───────────────────────── Daily plan ─────────────────────────

export async function day(prisma: PrismaClient, date: string, now = new Date()) {
  const p = await profile(prisma);
  const plan = await prisma.dailyPlan.findUnique({ where: { date: D(date) } });
  const isRestDay = plan ? plan.isRestDay : p.fixedRestDays.includes(isoWeekday(date));
  const target = isRestDay ? 0 : plan?.targetMinutes ?? p.dailyTargetMinutes;
  const sessions = await prisma.studySession.findMany({
    where: { startedAt: { lt: localMidnight(addDaysStr(date, 1), p.timezone) }, OR: [{ endedAt: null }, { endedAt: { gt: localMidnight(date, p.timezone) } }] },
    include: { segments: true },
  });
  let actual = 0;
  for (const s of sessions) actual += secondsByDay(s.segments.map((g) => ({ start: g.startedAt, end: g.endedAt })), p.timezone, now).get(date) ?? 0;
  const tasks = await taskViews(prisma, { plannedDate: D(date) }, now);
  return {
    date,
    today: localDateString(now, p.timezone),
    isRestDay,
    targetMinutes: target,
    customTarget: plan?.targetMinutes ?? null,
    notes: plan?.notes ?? null,
    actualSeconds: actual,
    tasks: tasks.filter((t) => !t.carried),
    carriedTasks: tasks.filter((t) => t.carried),
    locked: weekLocked(weekStartOf(date), localDateString(now, p.timezone)),
  };
}

export function setDay(prisma: PrismaClient, date: string, input: { targetMinutes?: number | null; isRestDay?: boolean; notes?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    if (weekLocked(weekStartOf(date), await todayOf(t, now))) throw new PlanError('That week has ended; its plan is locked.');
    const p = await profile(t);
    const existing = await t.dailyPlan.findUnique({ where: { date: D(date) } });
    const data = {
      targetMinutes: input.targetMinutes === undefined ? existing?.targetMinutes ?? null : input.targetMinutes,
      isRestDay: input.isRestDay ?? existing?.isRestDay ?? p.fixedRestDays.includes(isoWeekday(date)),
      notes: input.notes === undefined ? existing?.notes ?? null : input.notes,
    };
    await t.dailyPlan.upsert({ where: { date: D(date) }, update: data, create: { date: D(date), ...data } });
    await audit(t, 'DailyPlan', date, 'day-plan', { ...data, notes: data.notes ? '(notes)' : null });
    return { ok: true };
  });
}

// ───────────────────────── Weekly plan ─────────────────────────

/** Ensure a week has a plan row; the target is a snapshot of the default at the time (D-060). */
async function ensureWeek(t: Tx | PrismaClient, weekStart: string) {
  const existing = await t.weeklyPlan.findUnique({ where: { weekStart: D(weekStart) }, include: { targets: { include: { subject: true, paper: true } } } });
  if (existing) return existing;
  const p = await profile(t);
  const studyDays = 7 - new Set(p.fixedRestDays).size;
  const target = p.weeklyTargetMinutesOverride ?? p.dailyTargetMinutes * studyDays;
  return t.weeklyPlan.create({ data: { weekStart: D(weekStart), targetMinutes: target }, include: { targets: { include: { subject: true, paper: true } } } });
}

export async function week(prisma: PrismaClient, weekStart: string, now = new Date()) {
  if (weekStartOf(weekStart) !== weekStart) throw new PlanError('Weeks start on Monday.');
  const p = await profile(prisma);
  const plan = await ensureWeek(prisma, weekStart);
  const end = addDaysStr(weekStart, 6);
  const today = localDateString(now, p.timezone);
  const sessions = await prisma.studySession.findMany({
    where: { startedAt: { lt: localMidnight(addDaysStr(end, 1), p.timezone) }, OR: [{ endedAt: null }, { endedAt: { gt: localMidnight(weekStart, p.timezone) } }] },
    include: { segments: true, subject: true, paper: true },
  });
  const perDay = new Map<string, number>();
  const perSubject = new Map<string, number>();
  const perPaper = new Map<string, number>();
  for (const s of sessions) {
    for (const [d, sec] of secondsByDay(s.segments.map((g) => ({ start: g.startedAt, end: g.endedAt })), p.timezone, now)) {
      if (d < weekStart || d > end) continue;
      perDay.set(d, (perDay.get(d) ?? 0) + sec);
      if (s.subjectId) perSubject.set(s.subjectId, (perSubject.get(s.subjectId) ?? 0) + sec);
      if (s.paperId) perPaper.set(s.paperId, (perPaper.get(s.paperId) ?? 0) + sec);
    }
  }
  const actual = [...perDay.values()].reduce((a, b) => a + b, 0);
  const tasks = await prisma.studyTask.findMany({ where: { OR: [{ originalDate: { gte: D(weekStart), lte: D(end) } }, { plannedDate: { gte: D(weekStart), lte: D(end) } }] } });
  const tc = taskCompletion(
    tasks.map((t) => ({ originalDate: S(t.originalDate), status: t.status, completedOn: t.completedAt ? localDateString(t.completedAt, p.timezone) : null })),
    weekStart,
  );
  const ta = timeAchievement(actual, plan.targetMinutes * 60);
  const dailyPlans = await prisma.dailyPlan.findMany({ where: { date: { gte: D(weekStart), lte: D(end) } } });
  const dp = new Map(dailyPlans.map((d) => [S(d.date), d]));
  return {
    weekStart,
    weekEnd: end,
    locked: weekLocked(weekStart, today),
    targetMinutes: plan.targetMinutes,
    taskTarget: plan.taskTarget,
    notes: plan.notes,
    actualSeconds: actual,
    timeAchievement: { shown: ta.shown, overPercent: ta.overPercent },
    taskCompletion: tc,
    carriedIn: tasks.filter((t) => t.carryCount > 0 && S(t.originalDate) < weekStart && S(t.plannedDate) >= weekStart).length,
    days: datesBetween(weekStart, end).map((d) => {
      const plan2 = dp.get(d);
      const rest = plan2 ? plan2.isRestDay : p.fixedRestDays.includes(isoWeekday(d));
      return { date: d, actualSeconds: perDay.get(d) ?? 0, targetMinutes: rest ? 0 : plan2?.targetMinutes ?? p.dailyTargetMinutes, rest };
    }),
    targets: plan.targets.map((x) => ({
      id: x.id,
      subjectId: x.subjectId,
      paperId: x.paperId,
      label: x.subject?.name ?? x.paper?.name ?? '?',
      minutes: x.minutes,
      priority: x.priority,
      actualSeconds: x.subjectId ? perSubject.get(x.subjectId) ?? 0 : x.paperId ? perPaper.get(x.paperId) ?? 0 : 0,
    })),
  };
}

export function setWeek(prisma: PrismaClient, weekStart: string, input: { targetMinutes?: number; taskTarget?: number | null; notes?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    if (weekLocked(weekStart, await todayOf(t, now))) throw new PlanError('That week has ended; its plan is locked.');
    const plan = await ensureWeek(t, weekStart);
    await t.weeklyPlan.update({ where: { id: plan.id }, data: { targetMinutes: input.targetMinutes, taskTarget: input.taskTarget, notes: input.notes } });
    await audit(t, 'WeeklyPlan', weekStart, 'week-plan', { targetMinutes: { from: plan.targetMinutes, to: input.targetMinutes ?? plan.targetMinutes }, taskTarget: input.taskTarget });
    return { ok: true };
  });
}

export function setWeekTarget(prisma: PrismaClient, weekStart: string, input: { subjectId?: string | null; paperId?: string | null; minutes: number | null; priority?: number }, now = new Date()) {
  return tx(prisma, async (t) => {
    if (weekLocked(weekStart, await todayOf(t, now))) throw new PlanError('That week has ended; its plan is locked.');
    if (!input.subjectId === !input.paperId) throw new PlanError('Choose a subject or a paper.');
    const plan = await ensureWeek(t, weekStart);
    const existing = await t.weeklyTarget.findFirst({ where: { planId: plan.id, subjectId: input.subjectId ?? null, paperId: input.paperId ?? null } });
    if (input.minutes === null) {
      if (existing) await t.weeklyTarget.delete({ where: { id: existing.id } });
    } else if (existing) await t.weeklyTarget.update({ where: { id: existing.id }, data: { minutes: input.minutes, priority: input.priority ?? existing.priority } });
    else await t.weeklyTarget.create({ data: { planId: plan.id, subjectId: input.subjectId ?? null, paperId: input.paperId ?? null, minutes: input.minutes, priority: input.priority ?? 0 } });
    await audit(t, 'WeeklyPlan', weekStart, 'week-target', { subjectId: input.subjectId, paperId: input.paperId, minutes: input.minutes });
    return { ok: true };
  });
}

// ───────────────────────── Calendar ─────────────────────────

export async function calendar(prisma: PrismaClient, from: string, to: string, now = new Date()) {
  if (to < from || datesBetween(from, to).length > 62) throw new PlanError('Choose up to two months.');
  const p = await profile(prisma);
  const tasks = await taskViews(prisma, { plannedDate: { gte: D(from), lte: D(to) } }, now);
  const sessions = await prisma.studySession.findMany({
    where: { startedAt: { lt: localMidnight(addDaysStr(to, 1), p.timezone) }, OR: [{ endedAt: null }, { endedAt: { gt: localMidnight(from, p.timezone) } }] },
    include: { segments: true, subject: true },
  });
  const secs = new Map<string, number>();
  const bySubject = new Map<string, Map<string, number>>();
  for (const s of sessions) {
    for (const [d, sec] of secondsByDay(s.segments.map((g) => ({ start: g.startedAt, end: g.endedAt })), p.timezone, now)) {
      if (d < from || d > to) continue;
      secs.set(d, (secs.get(d) ?? 0) + sec);
      const m = bySubject.get(d) ?? bySubject.set(d, new Map()).get(d)!;
      const k = s.subject?.name ?? 'No subject';
      m.set(k, (m.get(k) ?? 0) + sec);
    }
  }
  const plans = await prisma.dailyPlan.findMany({ where: { date: { gte: D(from), lte: D(to) } } });
  const dp = new Map(plans.map((d) => [S(d.date), d]));
  const cycle = await prisma.examCycle.findFirst({ where: { isActive: true }, include: { stages: true } });
  const deadlines = (cycle?.stages ?? []).filter((s) => s.startDate).map((s) => ({ date: S(s.startDate!), label: `${s.kind === 'PRELIMS' ? 'Prelims' : s.kind === 'MAINS' ? 'Mains' : 'Interview'} begins` }));
  const weeks = [...new Set(datesBetween(from, to).map(weekStartOf))];
  const weekPlans = await prisma.weeklyPlan.findMany({ where: { weekStart: { in: weeks.map(D) } } });
  return {
    from,
    to,
    today: localDateString(now, p.timezone),
    days: datesBetween(from, to).map((d) => {
      const plan = dp.get(d);
      const rest = plan ? plan.isRestDay : p.fixedRestDays.includes(isoWeekday(d));
      return {
        date: d,
        rest,
        targetMinutes: rest ? 0 : plan?.targetMinutes ?? p.dailyTargetMinutes,
        actualSeconds: secs.get(d) ?? 0,
        bySubject: [...(bySubject.get(d) ?? new Map()).entries()].map(([k, v]) => ({ subject: k, seconds: v })),
        tasks: tasks.filter((t) => t.plannedDate === d),
        deadlines: deadlines.filter((x) => x.date === d).map((x) => x.label),
      };
    }),
    weekTargets: weekPlans.map((w) => ({ weekStart: S(w.weekStart), targetMinutes: w.targetMinutes })),
  };
}

/** Today and this week at a glance (dashboard). */
export async function glance(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const d = await day(prisma, today, now);
  const w = await week(prisma, weekStartOf(today), now);
  const overdue = await prisma.studyTask.count({ where: { status: 'PLANNED', plannedDate: { lt: D(today) } } });
  return { today: d, week: w, overdue };
}
