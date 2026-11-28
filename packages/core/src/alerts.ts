/**
 * Alert rules and lifecycle (master spec §18; DECISIONS D-111, D-112).
 * Pure: inputs are records already computed elsewhere; each alert carries its
 * evidence and link. One alert per issue (type + key), never duplicated.
 */

export const ALERT_TYPES = ['REVISION_OVERDUE', 'REVISION_UPCOMING', 'TASKS_UNFINISHED', 'WEEKLY_TARGET', 'HOURS_LOW', 'WEAK_SUBJECT', 'TEST_UPCOMING', 'EXAM_APPROACHING'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_LABEL: Record<AlertType, string> = {
  REVISION_OVERDUE: 'Overdue revisions',
  REVISION_UPCOMING: 'Revisions coming up',
  TASKS_UNFINISHED: 'Unfinished tasks',
  WEEKLY_TARGET: 'Weekly target falling behind',
  HOURS_LOW: 'Too few study hours',
  WEAK_SUBJECT: 'Weak subjects',
  TEST_UPCOMING: 'Upcoming tests and mocks',
  EXAM_APPROACHING: 'Exam dates approaching',
};

export interface AlertRules {
  REVISION_OVERDUE: { enabled: boolean; minCount: number };
  REVISION_UPCOMING: { enabled: boolean; withinDays: number; minCount: number };
  TASKS_UNFINISHED: { enabled: boolean; minCount: number };
  WEEKLY_TARGET: { enabled: boolean; fromWeekday: number; belowPercent: number };
  HOURS_LOW: { enabled: boolean; belowPercent: number };
  WEAK_SUBJECT: { enabled: boolean };
  TEST_UPCOMING: { enabled: boolean; withinDays: number };
  EXAM_APPROACHING: { enabled: boolean; days: number[] };
  notifications: { enabled: boolean };
}

export const DEFAULT_ALERT_RULES: AlertRules = {
  REVISION_OVERDUE: { enabled: true, minCount: 1 },
  REVISION_UPCOMING: { enabled: true, withinDays: 1, minCount: 3 },
  TASKS_UNFINISHED: { enabled: true, minCount: 1 },
  WEEKLY_TARGET: { enabled: true, fromWeekday: 4, belowPercent: 60 },
  HOURS_LOW: { enabled: true, belowPercent: 50 },
  WEAK_SUBJECT: { enabled: true },
  TEST_UPCOMING: { enabled: true, withinDays: 3 },
  EXAM_APPROACHING: { enabled: true, days: [90, 30, 7] },
  notifications: { enabled: true },
};

export interface AlertInputs {
  today: string;
  /** ISO weekday of today, 1 = Monday */
  weekday: number;
  overdueRevisions: { title: string; overdueDays: number }[];
  upcomingRevisions: { title: string; date: string }[];
  unfinishedTasks: { title: string; date: string }[];
  week: { weekStart: string; actualSeconds: number; targetMinutes: number; daysElapsed: number; studyDays: number };
  yesterday: { date: string; actualSeconds: number; targetMinutes: number; rest: boolean } | null;
  weakSubjects: { key: string; subject: string; signals: string[] }[];
  upcomingTests: { id: string; name: string; date: string; kind: 'PRELIMS' | 'MAINS' | 'INTERVIEW'; link: string }[];
  exams: { stage: string; label: string; date: string; daysLeft: number }[];
}

export interface AlertItem { type: AlertType; key: string; title: string; detail: string; link: string; severity: 'info' | 'warning' }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Every alert currently justified by the records, with its evidence. */
export function computeAlerts(i: AlertInputs, r: AlertRules): AlertItem[] {
  const out: AlertItem[] = [];
  if (r.REVISION_OVERDUE.enabled && i.overdueRevisions.length >= r.REVISION_OVERDUE.minCount && i.overdueRevisions.length > 0) {
    const top = [...i.overdueRevisions].sort((a, b) => b.overdueDays - a.overdueDays);
    out.push({ type: 'REVISION_OVERDUE', key: 'REVISION_OVERDUE', title: `${plural(i.overdueRevisions.length, 'revision')} overdue`, detail: top.slice(0, 3).map((x) => `${x.title} (${x.overdueDays} d)`).join(', ') + (top.length > 3 ? ` and ${top.length - 3} more` : ''), link: '/revision', severity: 'warning' });
  }
  if (r.REVISION_UPCOMING.enabled && i.upcomingRevisions.length >= Math.max(1, r.REVISION_UPCOMING.minCount)) {
    out.push({ type: 'REVISION_UPCOMING', key: `REVISION_UPCOMING:${i.today}`, title: `${plural(i.upcomingRevisions.length, 'revision')} due in the next ${plural(r.REVISION_UPCOMING.withinDays, 'day')}`, detail: i.upcomingRevisions.slice(0, 3).map((x) => x.title).join(', ') + (i.upcomingRevisions.length > 3 ? ` and ${i.upcomingRevisions.length - 3} more` : ''), link: '/revision', severity: 'info' });
  }
  if (r.TASKS_UNFINISHED.enabled && i.unfinishedTasks.length >= Math.max(1, r.TASKS_UNFINISHED.minCount)) {
    out.push({ type: 'TASKS_UNFINISHED', key: 'TASKS_UNFINISHED', title: `${plural(i.unfinishedTasks.length, 'unfinished task')} from earlier days`, detail: i.unfinishedTasks.slice(0, 3).map((x) => `${x.title} (${x.date})`).join(', '), link: '/planner', severity: 'warning' });
  }
  const w = i.week;
  if (r.WEEKLY_TARGET.enabled && i.weekday >= r.WEEKLY_TARGET.fromWeekday && w.targetMinutes > 0 && w.studyDays > 0) {
    const expected = (w.targetMinutes * 60 * Math.min(w.daysElapsed, w.studyDays)) / w.studyDays;
    const pct = expected > 0 ? (w.actualSeconds / expected) * 100 : 100;
    if (pct < r.WEEKLY_TARGET.belowPercent) {
      out.push({ type: 'WEEKLY_TARGET', key: `WEEKLY_TARGET:${w.weekStart}`, title: 'This week is behind its hour target', detail: `${Math.round(w.actualSeconds / 3600)} h of an expected ${Math.round(expected / 3600)} h so far (${Math.round(pct)}%, threshold ${r.WEEKLY_TARGET.belowPercent}%)`, link: '/planner/week', severity: 'warning' });
    }
  }
  const y = i.yesterday;
  if (r.HOURS_LOW.enabled && y && !y.rest && y.targetMinutes > 0) {
    const pct = (y.actualSeconds / (y.targetMinutes * 60)) * 100;
    if (pct < r.HOURS_LOW.belowPercent) out.push({ type: 'HOURS_LOW', key: `HOURS_LOW:${y.date}`, title: 'Yesterday was below your study target', detail: `${Math.round(y.actualSeconds / 60)} min of ${y.targetMinutes} min (${Math.round(pct)}%, threshold ${r.HOURS_LOW.belowPercent}%)`, link: '/tracker/hours', severity: 'info' });
  }
  if (r.WEAK_SUBJECT.enabled) for (const s of i.weakSubjects) out.push({ type: 'WEAK_SUBJECT', key: `WEAK_SUBJECT:${s.key}`, title: `${s.subject} is weak`, detail: s.signals.join(' · '), link: '/analytics/weaknesses', severity: 'warning' });
  if (r.TEST_UPCOMING.enabled) for (const t of i.upcomingTests) {
    const days = Math.round((Date.parse(`${t.date}T00:00:00Z`) - Date.parse(`${i.today}T00:00:00Z`)) / 864e5);
    if (days >= 0 && days <= r.TEST_UPCOMING.withinDays) out.push({ type: 'TEST_UPCOMING', key: `TEST_UPCOMING:${t.id}`, title: `${t.name} ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}`, detail: `${t.kind === 'PRELIMS' ? 'Prelims test' : t.kind === 'MAINS' ? 'Mains paper' : 'Mock interview'} on ${t.date}`, link: t.link, severity: 'info' });
  }
  if (r.EXAM_APPROACHING.enabled) for (const e of i.exams) {
    const crossed = [...r.EXAM_APPROACHING.days].sort((a, b) => a - b).find((d) => e.daysLeft >= 0 && e.daysLeft <= d);
    if (crossed !== undefined) out.push({ type: 'EXAM_APPROACHING', key: `EXAM_APPROACHING:${e.stage}:${crossed}`, title: `${e.label} in ${plural(e.daysLeft, 'day')}`, detail: `${e.label} on ${e.date} (within ${crossed} days)`, link: '/dashboard', severity: crossed <= 7 ? 'warning' : 'info' });
  }
  return out;
}

export type AlertStatus = 'ACTIVE' | 'SNOOZED' | 'DISMISSED' | 'RESOLVED';

/**
 * D-112 lifecycle for one issue. `present` = the rule still produces it today.
 * Snoozed returns to active after its date; dismissed stays dismissed while the
 * evidence persists; any alert resolves when the evidence goes away, and a
 * resolved alert that comes back becomes active again.
 */
export function nextStatus(current: { status: AlertStatus; snoozedUntil: string | null } | null, present: boolean, today: string): AlertStatus | null {
  if (!current) return present ? 'ACTIVE' : null;
  if (!present) return current.status === 'RESOLVED' ? 'RESOLVED' : 'RESOLVED';
  switch (current.status) {
    case 'ACTIVE': return 'ACTIVE';
    case 'SNOOZED': return current.snoozedUntil && current.snoozedUntil > today ? 'SNOOZED' : 'ACTIVE';
    case 'DISMISSED': return 'DISMISSED';
    case 'RESOLVED': return 'ACTIVE';
  }
}
