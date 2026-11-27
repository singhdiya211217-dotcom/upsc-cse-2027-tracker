import { TZDate } from '@date-fns/tz';
import { differenceInCalendarDays, startOfISOWeek, endOfISOWeek } from 'date-fns';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

/** A calendar date (YYYY-MM-DD) as seen in the given timezone. */
export function localDateString(instant: Date, timezone: string = DEFAULT_TIMEZONE): string {
  const d = new TZDate(instant, timezone);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse a YYYY-MM-DD string strictly. */
export function parseDateOnly(value: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid date "${value}" (expected YYYY-MM-DD)`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date "${value}"`);
  }
  return { y, m, d };
}

/**
 * Whole days from "today" (in the user's timezone) until an exam date.
 * 0 = exam is today, negative = exam has passed.
 */
export function daysUntil(examDate: string, now: Date, timezone: string = DEFAULT_TIMEZONE): number {
  const today = parseDateOnly(localDateString(now, timezone));
  const exam = parseDateOnly(examDate);
  return differenceInCalendarDays(
    new Date(exam.y, exam.m - 1, exam.d),
    new Date(today.y, today.m - 1, today.d),
  );
}

/** Monday–Sunday week containing `now`, as YYYY-MM-DD strings in the user's timezone. */
export function currentWeek(now: Date, timezone: string = DEFAULT_TIMEZONE): { start: string; end: string } {
  const local = new TZDate(now, timezone);
  return {
    start: localDateString(startOfISOWeek(local), timezone),
    end: localDateString(endOfISOWeek(local), timezone),
  };
}

/** Minutes → "7h 30m". */
export function formatMinutes(total: number): string {
  if (!Number.isFinite(total) || total < 0) throw new Error('formatMinutes(): invalid input');
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}
