/**
 * Interview preparation (master spec §13; DECISIONS D-093–D-100).
 * Readiness inputs for Phase 9, each a plain, explainable ratio.
 */
import { percent, type MetricValue } from './metrics.js';

/** D-093 */
export const DAF_SECTION_PRESETS = ['Personal background', 'Education', 'Home state', 'District', 'Work experience', 'Hobbies & interests', 'Achievements', 'Extra-curricular', 'Service preferences', 'Optional subject', 'Other'];

export const INTERVIEW_CATEGORIES = ['DAF', 'CURRENT_AFFAIRS', 'STATE_DISTRICT', 'OPINION', 'SUBJECT', 'PERSONAL'] as const;

/** The eight mock-evaluation dimensions (§13). */
export const MOCK_DIMENSIONS = [
  { key: 'KNOWLEDGE', label: 'Knowledge' },
  { key: 'COMMUNICATION', label: 'Communication' },
  { key: 'CLARITY', label: 'Clarity' },
  { key: 'CONFIDENCE', label: 'Confidence' },
  { key: 'STRUCTURE', label: 'Structured responses' },
  { key: 'BALANCE', label: 'Balanced opinions' },
  { key: 'COMPOSURE', label: 'Composure' },
  { key: 'OVERALL', label: 'Overall performance' },
] as const;
export type MockDimension = (typeof MOCK_DIMENSIONS)[number]['key'];
export const MOCK_DIMENSION_KEYS = MOCK_DIMENSIONS.map((d) => d.key) as MockDimension[];

export const DEFAULT_STALE_DAYS = 14;

/** D-097: entries you marked ready ÷ all entries. */
export function dafCompletion(statuses: string[]): MetricValue {
  return percent(statuses.filter((s) => s === 'READY').length, statuses.length, 'Insufficient data');
}

export function questionsReady(statuses: string[]): MetricValue {
  return percent(statuses.filter((s) => s === 'READY').length, statuses.length, 'Insufficient data');
}

/** Not practised in the last `days` days (never practised counts as stale). */
export function isStale(lastPractised: string | null, today: string, days = DEFAULT_STALE_DAYS): boolean {
  if (!lastPractised) return true;
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${lastPractised}T00:00:00Z`)) / 864e5;
  return diff > days;
}

/** Mean of 1–5 ratings, ignoring unrated (null). */
export function meanRating(ratings: (number | null)[]): number | null {
  const r = ratings.filter((x): x is number => x !== null);
  for (const x of r) if (!Number.isInteger(x) || x < 1 || x > 5) throw new Error('Ratings are whole numbers from 1 to 5.');
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
}

/**
 * Trend of a score over mocks (oldest → newest): the last value compared with
 * the mean of up to three before it. Needs at least two values.
 */
export function mockTrend(series: number[]): { last: number | null; previous: number | null; change: number | null } {
  if (series.length === 0) return { last: null, previous: null, change: null };
  const last = series.at(-1)!;
  const prev = series.slice(-4, -1);
  if (prev.length === 0) return { last, previous: null, change: null };
  const previous = prev.reduce((a, b) => a + b, 0) / prev.length;
  return { last, previous, change: last - previous };
}

/** Marks as % of maximum (e.g. of 275); null without both. */
export function marksPercent(marks: number | null, max: number | null): number | null {
  if (marks === null || !max || max <= 0) return null;
  if (marks < 0 || marks > max) throw new Error(`Marks must be between 0 and ${max}.`);
  return (marks / max) * 100;
}

/** Strongest / weakest mock dimensions, never overlapping (as in D-083 handling). */
export function rankMockDimensions(avg: Partial<Record<MockDimension, number | null>>) {
  const rows = MOCK_DIMENSIONS.filter((d) => d.key !== 'OVERALL').map((d) => ({ key: d.key, label: d.label, average: avg[d.key] ?? null })).filter((r) => r.average !== null) as { key: MockDimension; label: string; average: number }[];
  rows.sort((a, b) => b.average - a.average);
  const top = Math.min(3, Math.ceil(rows.length / 2));
  const bottom = Math.min(3, rows.length - top);
  return { strongest: rows.slice(0, top), weakest: bottom ? rows.slice(-bottom).reverse() : [] };
}
