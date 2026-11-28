/**
 * Alert centre (Phase 10; DECISIONS D-111, D-112, D-118). Alerts are derived
 * from the records on each sync; one row per issue, updated not duplicated,
 * auto-resolved when the evidence disappears and kept in history.
 */
import { addDaysStr, ALERT_TYPES, computeAlerts, daysUntil, DEFAULT_ALERT_RULES, isoWeekday, localDateString, nextStatus, weekStartOf, type AlertRules, type AlertStatus } from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import * as an from './analytics.js';
import * as iv from './interview.js';
import * as mn from './mains.js';
import * as pl from './planner.js';
import * as pr from './practice.js';
import * as rv from './revision.js';
import * as st from './studyTime.js';

export class AlertError extends Error {}
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);

export async function rules(prisma: PrismaClient): Promise<AlertRules> {
  const row = await prisma.appSetting.findUnique({ where: { key: 'alerts.rules' } });
  const saved = (row?.value ?? {}) as Partial<AlertRules>;
  const out = structuredClone(DEFAULT_ALERT_RULES) as AlertRules;
  for (const k of [...ALERT_TYPES, 'notifications'] as const) Object.assign(out[k], saved[k] ?? {});
  return out;
}

export async function setRules(prisma: PrismaClient, input: AlertRules) {
  const num = (v: unknown, lo: number, hi: number, name: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) throw new AlertError(`${name} must be between ${lo} and ${hi}.`); };
  num(input.REVISION_OVERDUE.minCount, 1, 1000, 'Minimum overdue revisions');
  num(input.REVISION_UPCOMING.withinDays, 1, 30, 'Upcoming window');
  num(input.REVISION_UPCOMING.minCount, 1, 1000, 'Minimum upcoming revisions');
  num(input.TASKS_UNFINISHED.minCount, 1, 1000, 'Minimum unfinished tasks');
  num(input.WEEKLY_TARGET.fromWeekday, 1, 7, 'Weekday');
  num(input.WEEKLY_TARGET.belowPercent, 1, 100, 'Weekly threshold');
  num(input.HOURS_LOW.belowPercent, 1, 100, 'Daily threshold');
  num(input.TEST_UPCOMING.withinDays, 0, 60, 'Test window');
  if (!Array.isArray(input.EXAM_APPROACHING.days) || input.EXAM_APPROACHING.days.some((d) => !Number.isInteger(d) || d < 1 || d > 400)) throw new AlertError('Exam reminders are whole days between 1 and 400.');
  await prisma.appSetting.upsert({ where: { key: 'alerts.rules' }, create: { key: 'alerts.rules', value: input as unknown as Prisma.InputJsonValue }, update: { value: input as unknown as Prisma.InputJsonValue } });
  return { ok: true };
}

/** Recompute alerts from the records and apply the lifecycle (D-112). */
export async function sync(prisma: PrismaClient, now = new Date()) {
  const p = await prisma.profile.findFirst();
  if (!p) throw new AlertError('Profile missing.');
  const today = localDateString(now, p.timezone);
  const r = await rules(prisma);
  const ws = weekStartOf(today);
  const yesterday = addDaysStr(today, -1);
  const [due, review, week, yh, weak, pg, mg, ig, stages] = await Promise.all([
    rv.due(prisma, now),
    pl.review(prisma, now),
    pl.week(prisma, ws, now),
    st.hours(prisma, yesterday, yesterday, now),
    an.weakAreas(prisma, now),
    pr.glance(prisma, now),
    mn.glance(prisma, now),
    iv.glance(prisma, now),
    prisma.examStage.findMany({ where: { cycle: { isActive: true }, startDate: { not: null } } }),
  ]);
  const completedStudyDays = week.days.filter((d) => d.date < today && !d.rest).length;
  const items = computeAlerts({
    today,
    weekday: isoWeekday(today),
    overdueRevisions: due.overdue.map((x) => ({ title: x.title, overdueDays: x.overdueDays })),
    upcomingRevisions: [...due.today_, ...due.upcoming].filter((x) => x.scheduledFor >= today && x.scheduledFor <= addDaysStr(today, r.REVISION_UPCOMING.withinDays)).map((x) => ({ title: x.title, date: x.scheduledFor })),
    unfinishedTasks: review.tasks.map((t) => ({ title: t.title, date: t.plannedDate })),
    week: { weekStart: ws, actualSeconds: week.days.filter((d) => d.date < today).reduce((a, d) => a + d.actualSeconds, 0), targetMinutes: week.targetMinutes, daysElapsed: completedStudyDays, studyDays: week.days.filter((d) => !d.rest).length },
    yesterday: yh.days[0] ? { date: yesterday, actualSeconds: yh.days[0].actualSeconds, targetMinutes: Math.round(yh.days[0].plannedSeconds / 60), rest: yh.days[0].rest } : null,
    weakSubjects: weak.subjects.filter((s) => s.level === 'WEAK').map((s) => ({ key: s.key, subject: s.subject, signals: [...new Set(s.signals.map((x) => x.detail))] })),
    upcomingTests: [
      ...pg.upcoming.map((u) => ({ id: u.id, name: u.name, date: u.date, kind: 'PRELIMS' as const, link: `/prelims/set/${u.id}` })),
      ...mg.upcoming.map((u) => ({ id: u.id, name: u.name, date: u.date, kind: 'MAINS' as const, link: `/mains/paper/${u.id}` })),
      ...ig.mocks.upcoming.map((u) => ({ id: u.id, name: `Mock interview${u.panel ? ` · ${u.panel}` : ''}`, date: u.date, kind: 'INTERVIEW' as const, link: `/interview/mock/${u.id}` })),
    ],
    exams: stages.map((s) => ({ stage: s.kind, label: s.kind === 'PRELIMS' ? 'Prelims' : s.kind === 'MAINS' ? 'Mains' : 'Interview', date: S(s.startDate!), daysLeft: daysUntil(S(s.startDate!), now, p.timezone) })),
  }, r);
  const existing = await prisma.alert.findMany();
  const byKey = new Map(existing.map((a) => [a.key, a]));
  const present = new Set(items.map((i) => i.key));
  await prisma.$transaction(async (t) => {
    for (const it of items) {
      const cur = byKey.get(it.key);
      const status = nextStatus(cur ? { status: cur.status as AlertStatus, snoozedUntil: cur.snoozedUntil ? S(cur.snoozedUntil) : null } : null, true, today)!;
      if (!cur) await t.alert.create({ data: { key: it.key, type: it.type, title: it.title, detail: it.detail, link: it.link, severity: it.severity, status, firstSeen: now, lastSeen: now } });
      else await t.alert.update({ where: { id: cur.id }, data: { title: it.title, detail: it.detail, link: it.link, severity: it.severity, status, lastSeen: now, ...(status === 'ACTIVE' && cur.status === 'RESOLVED' ? { resolvedAt: null, firstSeen: now } : {}), ...(status === 'ACTIVE' && cur.status === 'SNOOZED' ? { snoozedUntil: null } : {}) } });
    }
    for (const cur of existing) if (!present.has(cur.key) && cur.status !== 'RESOLVED') await t.alert.update({ where: { id: cur.id }, data: { status: 'RESOLVED', resolvedAt: now } });
  });
  return { active: items.length };
}

export async function list(prisma: PrismaClient, now = new Date()) {
  await sync(prisma, now);
  const rows = await prisma.alert.findMany({ orderBy: [{ lastSeen: 'desc' }] });
  const view = (a: (typeof rows)[number]) => ({ id: a.id, key: a.key, type: a.type, title: a.title, detail: a.detail, link: a.link, severity: a.severity, status: a.status, snoozedUntil: a.snoozedUntil ? S(a.snoozedUntil) : null, firstSeen: a.firstSeen.toISOString(), lastSeen: a.lastSeen.toISOString(), resolvedAt: a.resolvedAt?.toISOString() ?? null });
  return {
    active: rows.filter((a) => a.status === 'ACTIVE').map(view),
    snoozed: rows.filter((a) => a.status === 'SNOOZED' || a.status === 'DISMISSED').map(view),
    history: rows.filter((a) => a.status === 'RESOLVED').slice(0, 200).map(view),
  };
}

export async function count(prisma: PrismaClient, now = new Date()) {
  await sync(prisma, now);
  return { active: await prisma.alert.count({ where: { status: 'ACTIVE' } }) };
}

export async function snooze(prisma: PrismaClient, id: string, days: number, now = new Date()) {
  if (![1, 3, 7].includes(days)) throw new AlertError('Snooze for 1, 3 or 7 days.');
  const p = await prisma.profile.findFirst();
  const today = localDateString(now, p!.timezone);
  const a = await prisma.alert.findUnique({ where: { id } });
  if (!a || a.status === 'RESOLVED') throw new AlertError('That alert is no longer active.');
  await prisma.alert.update({ where: { id }, data: { status: 'SNOOZED', snoozedUntil: D(addDaysStr(today, days)) } });
  return { until: addDaysStr(today, days) };
}

export async function dismiss(prisma: PrismaClient, id: string) {
  const a = await prisma.alert.findUnique({ where: { id } });
  if (!a || a.status === 'RESOLVED') throw new AlertError('That alert is no longer active.');
  await prisma.alert.update({ where: { id }, data: { status: 'DISMISSED', snoozedUntil: null } });
  return { ok: true };
}

export async function reactivate(prisma: PrismaClient, id: string) {
  const a = await prisma.alert.findUnique({ where: { id } });
  if (!a || a.status === 'RESOLVED') throw new AlertError('That alert is already resolved.');
  await prisma.alert.update({ where: { id }, data: { status: 'ACTIVE', snoozedUntil: null } });
  return { ok: true };
}

/**
 * D-111: at most one Windows notification per day, summarising active alerts
 * not yet notified. Returns null when nothing should be shown.
 */
export async function takeNotification(prisma: PrismaClient, now = new Date()) {
  const r = await rules(prisma);
  if (!r.notifications.enabled) return null;
  const p = await prisma.profile.findFirst();
  const today = localDateString(now, p!.timezone);
  await sync(prisma, now);
  if (await prisma.alert.count({ where: { notifiedOn: D(today) } })) return null;
  const fresh = await prisma.alert.findMany({ where: { status: 'ACTIVE', OR: [{ notifiedOn: null }, { notifiedOn: { lt: D(today) } }] }, orderBy: { severity: 'desc' } });
  if (!fresh.length) return null;
  await prisma.alert.updateMany({ where: { id: { in: fresh.map((a) => a.id) } }, data: { notifiedOn: D(today) } });
  return { title: fresh.length === 1 ? fresh[0]!.title : `${fresh.length} things need attention`, body: fresh.slice(0, 3).map((a) => a.title).join(' · ') };
}
