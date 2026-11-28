/**
 * Mains answer writing (master spec §12, §16; DECISIONS D-083–D-091).
 * Every comparison uses normalised % (marks ÷ max), never raw marks.
 */
import { percent, type MetricValue } from './metrics.js';

/** The nine self-evaluation dimensions (§12). */
export const DIMENSIONS = [
  { key: 'CONTENT', label: 'Content quality' },
  { key: 'STRUCTURE', label: 'Structure and presentation' },
  { key: 'INTRO_CONCLUSION', label: 'Introduction and conclusion' },
  { key: 'EXAMPLES', label: 'Examples and case studies' },
  { key: 'ACCURACY', label: 'Factual accuracy' },
  { key: 'RELEVANCE', label: 'Relevance to question' },
  { key: 'TIME', label: 'Time management' },
  { key: 'DIAGRAMS', label: 'Diagrams and flowcharts' },
  { key: 'MULTI_DIMENSIONAL', label: 'Multi-dimensional analysis' },
] as const;
export type DimensionKey = (typeof DIMENSIONS)[number]['key'];
export const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as DimensionKey[];

/** D-090 */
export const DIRECTIVE_PRESETS = ['Discuss', 'Critically examine', 'Analyse', 'Comment', 'Elucidate', 'Evaluate', 'Examine', 'Explain', 'Illustrate', 'Justify'];
export const EVALUATORS = ['SELF', 'COACHING', 'MENTOR', 'PEER'] as const;
export const FIRST_MAINS_ITEM = 'Write a Mains answer';

/** marks ÷ max × 100; "Not marked" when no marks are recorded. */
export function normalised(marks: number | null, max: number): MetricValue {
  if (!(max > 0)) throw new Error('Maximum marks must be more than 0.');
  if (marks === null) return { kind: 'no-data', reason: 'Not marked' };
  if (marks < 0 || marks > max) throw new Error(`Marks must be between 0 and ${max}.`);
  return percent(marks, max);
}

/** Mean of normalised % over marked answers (unmarked ones are left out). */
export function averageNormalised(items: { marks: number | null; max: number }[]): { value: number | null; n: number } {
  const marked = items.filter((i) => i.marks !== null && i.max > 0);
  if (marked.length === 0) return { value: null, n: 0 };
  return { value: marked.reduce((a, i) => a + (i.marks! / i.max) * 100, 0) / marked.length, n: marked.length };
}

/**
 * A paper's marks: the sum of its answers (per-answer entry) or the total you
 * entered. `ofAnswered` compares with the answers' maximum; `ofPaper` with the
 * paper's full maximum (questions you skipped score 0 there).
 */
export function paperTotal(i: { byAnswer: boolean; answers: { marks: number | null; max: number }[]; totalMarks: number | null; maxMarks: number | null }) {
  if (i.byAnswer) {
    const marked = i.answers.filter((a) => a.marks !== null);
    if (marked.length === 0) return { marks: null, answeredMax: null, ofAnswered: null, ofPaper: null, unmarked: i.answers.length };
    const marks = marked.reduce((a, x) => a + x.marks!, 0);
    const answeredMax = marked.reduce((a, x) => a + x.max, 0);
    return { marks, answeredMax, ofAnswered: (marks / answeredMax) * 100, ofPaper: i.maxMarks ? (marks / i.maxMarks) * 100 : null, unmarked: i.answers.length - marked.length };
  }
  if (i.totalMarks === null) return { marks: null, answeredMax: null, ofAnswered: null, ofPaper: null, unmarked: 0 };
  return { marks: i.totalMarks, answeredMax: null, ofAnswered: null, ofPaper: i.maxMarks ? (i.totalMarks / i.maxMarks) * 100 : null, unmarked: 0 };
}

/** D-083: mean of 1–5 ratings, ignoring "not applicable" (null). */
export function dimensionAverage(ratings: (number | null)[]): number | null {
  const r = ratings.filter((x): x is number => x !== null);
  for (const x of r) if (!Number.isInteger(x) || x < 1 || x > 5) throw new Error('Ratings are whole numbers from 1 to 5.');
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
}

/** Minutes per mark; null without both numbers. */
export const timePerMark = (minutes: number | null, max: number) => (minutes && max > 0 ? minutes / max : null);

/**
 * Topic coverage for a paper: leaf topics with at least one answer ÷ leaf
 * topics mapped to the paper. Linked topics (same group) count once.
 */
export function answerCoverage(paperLeaves: string[], answered: Set<string>, groupOf: Map<string, string>): { covered: number; total: number } {
  const unit = (id: string) => groupOf.get(id) ?? id;
  const all = new Set(paperLeaves.map(unit));
  const hit = new Set(paperLeaves.filter((l) => answered.has(l)).map(unit));
  return { covered: hit.size, total: all.size };
}

/** Strongest and weakest dimensions by average (needs ratings). */
export function rankDimensions(avg: Partial<Record<DimensionKey, number | null>>) {
  const rows = DIMENSIONS.map((d) => ({ key: d.key, label: d.label, average: avg[d.key] ?? null })).filter((r) => r.average !== null) as { key: DimensionKey; label: string; average: number }[];
  rows.sort((a, b) => b.average - a.average);
  // Never list a dimension as both: with few ratings, split them top half / bottom half.
  const top = Math.min(3, Math.ceil(rows.length / 2));
  const bottom = Math.min(3, rows.length - top);
  return { strongest: rows.slice(0, top), weakest: bottom ? rows.slice(-bottom).reverse() : [] };
}
