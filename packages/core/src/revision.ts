/**
 * Revision and retention rules (master spec §10; DECISIONS D-064–D-072).
 * Pure functions: dates are YYYY-MM-DD strings in the user's timezone.
 */
import { addDaysStr } from './time.js';

/** D-064 */
export const DEFAULT_INTERVAL_STEPS = [1, 3, 7, 15, 30, 60];
/** D-070 */
export const DEFAULT_POOR_THRESHOLD = 60;
export const DEFAULT_WEAK_STREAK = 2;
/** D-069 */
export const DEFAULT_GRACE_DAYS = 3;

export type RetentionMethod = 'RECALL' | 'MCQ' | 'FLASHCARDS' | 'MANUAL';

/** D-066: a 1–5 rating is stored as 0 / 25 / 50 / 75 / 100 %. */
export function ratingToScore(rating: number): number {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('A rating is a whole number from 1 to 5.');
  return (rating - 1) * 25;
}

export function scoreToRating(score: number): number {
  return Math.round(score / 25) + 1;
}

export type CheckInput =
  | { method: 'RECALL' | 'MANUAL'; rating: number }
  | { method: 'MCQ'; correct: number; incorrect: number; skipped?: number }
  | { method: 'FLASHCARDS'; recalled: number; reviewed: number };

/**
 * Score 0–100 for one retention check. MCQ = correct ÷ (correct + incorrect),
 * skipped excluded (§16). Flashcards = recalled ÷ reviewed. Returns null when
 * nothing was attempted (never shown as 0 %).
 */
export function checkScore(c: CheckInput): number | null {
  const whole = (n: number) => Number.isInteger(n) && n >= 0;
  switch (c.method) {
    case 'RECALL':
    case 'MANUAL':
      return ratingToScore(c.rating);
    case 'MCQ': {
      if (!whole(c.correct) || !whole(c.incorrect) || !whole(c.skipped ?? 0)) throw new Error('Counts must be whole numbers.');
      const attempted = c.correct + c.incorrect;
      return attempted === 0 ? null : (c.correct / attempted) * 100;
    }
    case 'FLASHCARDS': {
      if (!whole(c.recalled) || !whole(c.reviewed)) throw new Error('Counts must be whole numbers.');
      if (c.recalled > c.reviewed) throw new Error('Recalled cards cannot exceed reviewed cards.');
      return c.reviewed === 0 ? null : (c.recalled / c.reviewed) * 100;
    }
  }
}

/** Interval steps must be 1–20 whole numbers of days between 1 and 365. */
export function validateSteps(steps: number[]): string | null {
  if (steps.length === 0 || steps.length > 20) return 'Use between 1 and 20 steps.';
  if (steps.some((s) => !Number.isInteger(s) || s < 1 || s > 365)) return 'Each step is a whole number of days from 1 to 365.';
  return null;
}

/** Gap for a step; after the last step the last gap repeats (D-064). */
export function gapForStep(steps: number[], stepIndex: number): number {
  if (steps.length === 0) throw new Error('No interval steps.');
  return steps[Math.min(Math.max(0, stepIndex), steps.length - 1)]!;
}

export interface Proposal {
  stepIndex: number;
  gapDays: number;
  date: string;
  outcome: 'first' | 'advance' | 'repeat' | 'missed' | 'bring-forward';
  reason: string;
}

/** Revision 1 falls one first-step gap after the first study date. */
export function firstRevision(steps: number[], firstStudyDate: string): Proposal {
  const gap = gapForStep(steps, 0);
  return { stepIndex: 0, gapDays: gap, date: addDaysStr(firstStudyDate, gap), outcome: 'first', reason: `First study on ${firstStudyDate} + ${gap}-day step` };
}

/**
 * Next revision after one is done (D-067, D-068): a score at or above the
 * threshold moves to the next step; below it repeats the same step. The gap
 * always counts from the day the revision was actually done.
 */
export function proposeNext(i: { steps: number[]; stepIndex: number; score: number; threshold: number; completedOn: string }): Proposal {
  const good = i.score >= i.threshold;
  const stepIndex = good ? i.stepIndex + 1 : i.stepIndex;
  const gap = gapForStep(i.steps, stepIndex);
  const pct = `${Math.round(i.score)}%`;
  const reason = good
    ? `Score ${pct} ≥ ${i.threshold}% → next step (${gap} days)${stepIndex >= i.steps.length ? ', last gap repeats' : ''}`
    : `Score ${pct} below ${i.threshold}% → repeat the ${gap}-day step`;
  return { stepIndex, gapDays: gap, date: addDaysStr(i.completedOn, gap), outcome: good ? 'advance' : 'repeat', reason };
}

export type DueBucket = 'upcoming' | 'today' | 'overdue' | 'missed';

/** Where a scheduled revision stands today. `missed` once overdue days exceed the grace period (null = never automatic). */
export function dueState(scheduled: string, today: string, graceDays: number | null): { bucket: DueBucket; overdueDays: number } {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${scheduled}T00:00:00Z`)) / 864e5);
  if (days < 0) return { bucket: 'upcoming', overdueDays: 0 };
  if (days === 0) return { bucket: 'today', overdueDays: 0 };
  if (graceDays !== null && days > graceDays) return { bucket: 'missed', overdueDays: days };
  return { bucket: 'overdue', overdueDays: days };
}

/** After a miss, the same step is proposed again for today (D-069). */
export function missedReplacement(steps: number[], stepIndex: number, scheduled: string, today: string, overdueDays: number): Proposal {
  return { stepIndex, gapDays: gapForStep(steps, stepIndex), date: today, outcome: 'missed', reason: `Missed: due ${scheduled}, ${overdueDays} days overdue → same step proposed for today` };
}

/**
 * A stand-alone retention check below the threshold proposes bringing the next
 * revision forward to tomorrow, if it is later than that.
 */
export function proposeBringForward(score: number, threshold: number, nextScheduled: string | null, today: string): Proposal | null {
  if (score >= threshold || nextScheduled === null) return null;
  const tomorrow = addDaysStr(today, 1);
  if (nextScheduled <= tomorrow) return null;
  return { stepIndex: -1, gapDays: 1, date: tomorrow, outcome: 'bring-forward', reason: `Retention check ${Math.round(score)}% below ${threshold}% → revise tomorrow instead of ${nextScheduled}` };
}

/** D-070: weak when the last `streak` results (oldest → newest) are all below the threshold. */
export function isWeak(scores: number[], threshold: number, streak: number): boolean {
  if (streak < 1 || scores.length < streak) return false;
  return scores.slice(-streak).every((s) => s < threshold);
}

/** Latest score and direction over the last `n` results (oldest → newest). */
export function retentionTrend(scores: number[], n = 5): { latest: number | null; recent: number[]; direction: 'up' | 'down' | 'flat' | null } {
  const recent = scores.slice(-n);
  if (recent.length === 0) return { latest: null, recent, direction: null };
  const latest = recent.at(-1)!;
  if (recent.length < 2) return { latest, recent, direction: null };
  const diff = latest - recent[0]!;
  return { latest, recent, direction: Math.abs(diff) < 5 ? 'flat' : diff > 0 ? 'up' : 'down' };
}
