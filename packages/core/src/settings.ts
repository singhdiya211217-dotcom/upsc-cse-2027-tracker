import { z } from 'zod';
import { parseDateOnly } from './dates.js';

const dateOnly = z.string().refine((v) => {
  try {
    parseDateOnly(v);
    return true;
  } catch {
    return false;
  }
}, 'Must be a valid date (YYYY-MM-DD)');

/** Study-target settings. Weekly target is derived from daily × study days unless overridden. */
export const studyTargetsSchema = z.object({
  dailyTargetMinutes: z.number().int().min(0).max(24 * 60),
  /** null = derive from daily target × study days per week */
  weeklyTargetMinutesOverride: z.number().int().min(0).max(7 * 24 * 60).nullable(),
  /** ISO weekday numbers (1 = Mon … 7 = Sun) that are fixed rest days; empty = no fixed rest day */
  fixedRestDays: z.array(z.number().int().min(1).max(7)).max(6),
});
export type StudyTargets = z.infer<typeof studyTargetsSchema>;

export function weeklyTargetMinutes(t: StudyTargets): number {
  if (t.weeklyTargetMinutesOverride !== null) return t.weeklyTargetMinutesOverride;
  const studyDays = 7 - new Set(t.fixedRestDays).size;
  return t.dailyTargetMinutes * studyDays;
}

export const stageDatesSchema = z
  .object({
    startDate: dateOnly.nullable(),
    endDate: dateOnly.nullable(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    message: 'End date cannot be before start date',
    path: ['endDate'],
  });

export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Unknown timezone');
