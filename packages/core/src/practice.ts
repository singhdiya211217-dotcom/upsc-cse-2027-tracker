/**
 * Prelims practice and test scoring (master spec §11, §16; DECISIONS D-074–D-081).
 * Accuracy ignores skipped questions and negative marking; net score follows
 * the marking scheme stored on each test.
 */
import { percent, type MetricValue } from './metrics.js';

export interface Counts {
  correct: number;
  incorrect: number;
  skipped: number;
}

export interface Scheme {
  plus: number;
  minus: number;
  blank: number;
}

/** D-076. Negatives are stored exactly (one third of the marks for a correct answer). */
export const UPSC_GS1 = { name: 'UPSC GS-I', plus: 2, minus: 2 / 3, blank: 0, questionCount: 100, maxMarks: 200, qualifyingPercent: null as number | null };
export const UPSC_CSAT = { name: 'UPSC CSAT', plus: 2.5, minus: 2.5 / 3, blank: 0, questionCount: 80, maxMarks: 200, qualifyingPercent: 33 as number | null };

export const MISTAKE_TYPES = ['DIDNT_KNOW', 'CONCEPT_CONFUSION', 'MISREAD', 'SILLY', 'BAD_ELIMINATION'] as const;
export const CONFIDENCE = ['SURE', 'FIFTY_FIFTY', 'GUESS'] as const;
/** D-081 presets */
export const QUESTION_TYPE_PRESETS = ['Direct', 'Statement-based', 'Pair matching', 'Assertion–Reason', 'Chronology / sequence', 'Map / location', 'CSAT comprehension', 'CSAT quant / reasoning'];
export const DEFAULT_MCQ_WEAK_THRESHOLD = 50;
export const DEFAULT_MCQ_WEAK_MIN_ATTEMPTS = 10;

export const emptyCounts = (): Counts => ({ correct: 0, incorrect: 0, skipped: 0 });
export const addCounts = (a: Counts, b: Counts): Counts => ({ correct: a.correct + b.correct, incorrect: a.incorrect + b.incorrect, skipped: a.skipped + b.skipped });
export const totalOf = (c: Counts) => c.correct + c.incorrect + c.skipped;

function check(c: Counts) {
  for (const v of [c.correct, c.incorrect, c.skipped]) if (!Number.isInteger(v) || v < 0) throw new Error('Counts must be whole numbers, 0 or more.');
}

/** Accuracy = correct ÷ (correct + incorrect) × 100; skipped excluded (§11). */
export function accuracy(c: Counts): MetricValue {
  check(c);
  return percent(c.correct, c.correct + c.incorrect, 'Insufficient data');
}

/** Net score = correct × plus − incorrect × minus + skipped × blank. */
export function netScore(c: Counts, s: Scheme): number {
  check(c);
  return c.correct * s.plus - c.incorrect * s.minus + c.skipped * s.blank;
}

/** Round marks for display (2 dp) without changing the stored exact value. */
export const roundMarks = (n: number) => Math.round(n * 100) / 100;

/** % of maximum (can be negative). null when no maximum is known. */
export function percentOfMax(net: number, maxMarks: number | null): number | null {
  if (!maxMarks || maxMarks <= 0) return null;
  return (net / maxMarks) * 100;
}

/** CSAT-style qualifying check; null when the test has no qualifying mark. */
export function qualifies(net: number, maxMarks: number | null, qualifyingPercent: number | null): boolean | null {
  if (qualifyingPercent === null || !maxMarks) return null;
  return net >= (maxMarks * qualifyingPercent) / 100 - 1e-9;
}

/** Counts must add up to the question count when one is given; anything else is flagged, never guessed. */
export function countsProblem(c: Counts, questionCount: number | null): string | null {
  if (questionCount === null) return null;
  const t = totalOf(c);
  if (t === questionCount) return null;
  return t < questionCount ? `Counts add up to ${t} of ${questionCount} questions (${questionCount - t} unaccounted).` : `Counts add up to ${t}, more than the ${questionCount} questions.`;
}

export type AttemptResult = 'CORRECT' | 'INCORRECT' | 'SKIPPED';

/** Result from the answers when both are known; a blank answer is skipped. */
export function resultOf(correctOption: string | null, myAnswer: string | null, given?: AttemptResult | null): AttemptResult {
  if (myAnswer === null || myAnswer.trim() === '') return 'SKIPPED';
  if (correctOption) return myAnswer.trim().toUpperCase() === correctOption.trim().toUpperCase() ? 'CORRECT' : 'INCORRECT';
  if (!given) throw new Error('Give the correct answer or mark the result.');
  return given;
}

export const countsFromResults = (results: AttemptResult[]): Counts => ({
  correct: results.filter((r) => r === 'CORRECT').length,
  incorrect: results.filter((r) => r === 'INCORRECT').length,
  skipped: results.filter((r) => r === 'SKIPPED').length,
});

/** D-078: weak when accuracy is below the threshold with at least `minAttempts` attempted (correct + incorrect). */
export function isWeakMcq(c: Counts, threshold: number, minAttempts: number): boolean {
  const attempted = c.correct + c.incorrect;
  if (attempted < minAttempts || attempted === 0) return false;
  return (c.correct / attempted) * 100 < threshold;
}
