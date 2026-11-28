/**
 * Study time and planning metrics (master spec §7–9; DECISIONS D-059–D-062).
 * All day boundaries are local midnights in the user's timezone.
 */
import { TZDate } from '@date-fns/tz';
import { addDays, startOfDay } from 'date-fns';
import { capAchievement, percent, type MetricValue } from './metrics.js';
import { localDateString, parseDateOnly } from './dates.js';

export interface Segment {
  start: Date;
  /** null = still running */
  end: Date | null;
}

const segEnd = (s: Segment, now: Date) => (s.end ?? now);

/** Active seconds across segments (pauses are the gaps). A running segment counts up to `now`. */
export function activeSeconds(segments: Segment[], now: Date): number {
  return Math.round(segments.reduce((a, s) => a + Math.max(0, segEnd(s, now).getTime() - s.start.getTime()), 0) / 1000);
}

/** Local midnight that starts the day containing `instant`. */
function localDayStart(instant: Date, tz: string): Date {
  return new Date(startOfDay(new TZDate(instant, tz)).getTime());
}

/** Seconds per local calendar day (YYYY-MM-DD). Sessions crossing midnight are split. */
export function secondsByDay(segments: Segment[], tz: string, now: Date): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of segments) {
    let cur = s.start;
    const end = segEnd(s, now);
    while (cur < end) {
      const nextMidnight = new Date(addDays(new TZDate(localDayStart(cur, tz), tz), 1).getTime());
      const sliceEnd = end < nextMidnight ? end : nextMidnight;
      const key = localDateString(cur, tz);
      out.set(key, (out.get(key) ?? 0) + (sliceEnd.getTime() - cur.getTime()) / 1000);
      cur = sliceEnd;
    }
  }
  for (const [k, v] of out) out.set(k, Math.round(v));
  return out;
}

/** UTC instant of local midnight at the start of a YYYY-MM-DD date. */
export function localMidnight(date: string, tz: string): Date {
  const { y, m, d } = parseDateOnly(date);
  return new Date(new TZDate(y, m - 1, d, 0, 0, 0, tz).getTime());
}

export function addDaysStr(date: string, n: number): string {
  const { y, m, d } = parseDateOnly(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Monday of the week containing `date` (weeks run Monday–Sunday). */
export function weekStartOf(date: string): string {
  const { y, m, d } = parseDateOnly(date);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDaysStr(date, -((dow + 6) % 7));
}

export function isoWeekday(date: string): number {
  const { y, m, d } = parseDateOnly(date);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDaysStr(d, 1)) out.push(d);
  return out;
}

export interface Interval {
  id: string;
  start: Date;
  end: Date;
}

/** Pairs of sessions whose active time overlaps (flagged, never merged). */
export function overlappingPairs(intervals: Interval[]): [string, string][] {
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const pairs = new Set<string>();
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length && sorted[j]!.start < sorted[i]!.end; j++) {
      if (sorted[i]!.id !== sorted[j]!.id) pairs.add([sorted[i]!.id, sorted[j]!.id].sort().join('|'));
    }
  }
  return [...pairs].map((p) => p.split('|') as [string, string]);
}

/** Weekly time achievement (D-060): display capped at 100 %, overachievement separate. */
export function timeAchievement(actualSeconds: number, plannedSeconds: number) {
  const raw = percent(actualSeconds, plannedSeconds, 'No plan for this week');
  const { shown, overPercent } = capAchievement(raw);
  return { raw, shown, overPercent };
}

export interface TaskForMetrics {
  originalDate: string;
  status: 'PLANNED' | 'DONE' | 'SKIPPED';
  /** local date the task was completed, if DONE */
  completedOn: string | null;
}

/**
 * Weekly task completion: tasks ORIGINALLY planned in the week, completed by the
 * end of that week. Carrying a task never moves it to another week's count and
 * completing it later never rewrites the old week.
 */
export function taskCompletion(tasks: TaskForMetrics[], weekStart: string): { metric: MetricValue; planned: number; completed: number } {
  const weekEnd = addDaysStr(weekStart, 6);
  const inWeek = tasks.filter((t) => t.originalDate >= weekStart && t.originalDate <= weekEnd);
  const completed = inWeek.filter((t) => t.status === 'DONE' && t.completedOn !== null && t.completedOn <= weekEnd).length;
  return { metric: percent(completed, inWeek.length, 'No tasks planned this week'), planned: inWeek.length, completed };
}

/**
 * Streaks and consistency (D-061). A day counts when active minutes ≥ threshold.
 * Rest days neither break nor extend a streak. Today never breaks the current
 * streak while it is still in progress.
 */
export function streaks(input: { minutesByDay: Map<string, number>; restDays: Set<string>; thresholdMin: number; from: string | null; today: string }) {
  const { minutesByDay, restDays, thresholdMin, today } = input;
  if (!input.from) return { current: 0, longest: 0, studyDays: 0, countedDays: 0, consistency: { kind: 'no-data', reason: 'No study recorded yet' } as MetricValue };
  const days = datesBetween(input.from, today);
  const qualifies = (d: string) => (minutesByDay.get(d) ?? 0) >= thresholdMin;
  let longest = 0;
  let run = 0;
  let studyDays = 0;
  let countedDays = 0;
  for (const d of days) {
    if (restDays.has(d) && !qualifies(d)) continue;
    if (d === today && !qualifies(d)) continue; // today is still in progress
    countedDays++;
    if (qualifies(d)) {
      studyDays++;
      run++;
      longest = Math.max(longest, run);
    } else run = 0;
  }
  // Current streak: walk back from today.
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]!;
    if (qualifies(d)) current++;
    else if (restDays.has(d) || d === today) continue;
    else break;
  }
  return { current, longest, studyDays, countedDays, consistency: percent(studyDays, countedDays, 'Not enough days yet') };
}

/** D-059: long sessions or sessions that stayed open while the app was closed need confirming. */
export function needsConfirmation(activeSec: number, crossedAppClose: boolean, longThresholdMin: number): { required: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (activeSec > longThresholdMin * 60) reasons.push(`It ran for more than ${Math.round(longThresholdMin / 60 * 10) / 10} hours`);
  if (crossedAppClose) reasons.push('The app was closed while it was running');
  return { required: reasons.length > 0, reasons };
}
