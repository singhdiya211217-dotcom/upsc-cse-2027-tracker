import { describe, expect, it } from 'vitest';
import { coverageLags, DEFAULT_MINIMUMS, DEFAULT_WEIGHTS, ratingTo100, readinessScore, recommendations, weakLevel, type ComponentInput, type RecInputs } from '../src/readiness.js';

const c = (key: string, value: number | null, evidence: number): ComponentInput => ({ key, label: key, value, evidence, evidenceUnit: 'records', formula: '' });

describe('readiness score (D-101, D-103, D-107)', () => {
  it('weights sum to 100 per stage', () => {
    for (const w of Object.values(DEFAULT_WEIGHTS)) expect(Object.values(w).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it('insufficient below 50% of weight — no number', () => {
    const r = readinessScore('PRELIMS', [c('coverage', 40, 1), c('mcq', 70, 20), c('mocks', null, 0), c('retention', 60, 3)], DEFAULT_WEIGHTS.PRELIMS, DEFAULT_MINIMUMS);
    expect(r.status).toBe('INSUFFICIENT'); // only coverage (30%) has enough evidence
    expect(r.score).toBeNull();
    expect(r.coveredWeight).toBeCloseTo(0.3, 10);
  });
  it('provisional: missing weight is left out, not filled in', () => {
    const r = readinessScore('PRELIMS', [c('coverage', 40, 1), c('mcq', 70, 150), c('mocks', null, 0), c('retention', 60, 3)], DEFAULT_WEIGHTS.PRELIMS, DEFAULT_MINIMUMS);
    expect(r.status).toBe('PROVISIONAL');
    expect(r.score).toBeCloseTo((30 * 40 + 30 * 70) / 60, 10); // 55
    expect(r.missing).toEqual(['mocks', 'retention']);
  });
  it('ready when every component has enough evidence', () => {
    const r = readinessScore('PRELIMS', [c('coverage', 40, 1), c('mcq', 70, 150), c('mocks', 50, 3), c('retention', 60, 12)], DEFAULT_WEIGHTS.PRELIMS, DEFAULT_MINIMUMS);
    expect(r.status).toBe('READY');
    expect(r.score).toBeCloseTo((30 * 40 + 30 * 70 + 25 * 50 + 15 * 60) / 100, 10);
  });
  it('custom weights renormalise; zero weight drops a component', () => {
    const r = readinessScore('INTERVIEW', [c('mocks', 50, 2), c('daf', 100, 5), c('knowledge', 0, 20), c('communication', 80, 2)], { mocks: 1, daf: 1, knowledge: 0, communication: 0 }, DEFAULT_MINIMUMS);
    expect(r.score).toBe(75);
    expect(r.status).toBe('READY');
  });
  it('maps 1–5 ratings to 0–100', () => {
    expect([1, 3, 5].map(ratingTo100)).toEqual([0, 50, 100]);
    expect(ratingTo100(null)).toBeNull();
  });
});

describe('weak areas (D-106)', () => {
  it('weak needs two different signals', () => {
    const s = (kind: 'MCQ_LOW' | 'REVISION_OVERDUE') => ({ kind, detail: '', link: '' });
    expect(weakLevel([s('MCQ_LOW'), s('MCQ_LOW')])).toBe('WATCH');
    expect(weakLevel([s('MCQ_LOW'), s('REVISION_OVERDUE')])).toBe('WEAK');
    expect(weakLevel([])).toBeNull();
  });
  it('coverage lags only when well behind a meaningful overall', () => {
    expect(coverageLags(10, 30)).toBe(true);
    expect(coverageLags(20, 30)).toBe(false);
    expect(coverageLags(0, 10)).toBe(false);
  });
});

describe('recommendations (D-105)', () => {
  const empty: RecInputs = { overdue: [], mcqWeak: [], retentionWeak: [], resourcesForWeak: [], mainsWeakestDimension: null, mainsWeakPapers: [], timeShare: [], interviewStale: 0, dafPending: 0, thresholds: { mcq: 50, mainsPercent: 40, mainsDimension: 3, staleQuestions: 5 } };
  it('nothing without evidence', () => {
    expect(recommendations(empty)).toEqual([]);
    expect(recommendations({ ...empty, mainsWeakestDimension: { key: 'X', label: 'Structure', average: 3.5, ratings: 10 }, interviewStale: 4 })).toEqual([]);
  });
  it('each rule fires with its evidence, highest priority first', () => {
    const r = recommendations({
      ...empty,
      overdue: [{ revisionId: 'r1', nodeId: 'n1', title: 'Preamble', overdueDays: 3 }],
      mcqWeak: [{ nodeId: 'n2', title: 'DPSP', correct: 3, attempted: 10 }],
      mainsWeakestDimension: { key: 'STRUCTURE', label: 'Structure and presentation', average: 2, ratings: 8 },
      timeShare: [{ subjectId: 's1', subject: 'Geography', hoursShare: 0.02, syllabusShare: 0.12, weak: true }],
      interviewStale: 6,
      dafPending: 2,
    });
    expect(r.map((x) => x.rule)).toEqual(['REVISE_OVERDUE', 'MCQ_WEAK_TOPIC', 'TIME_SHARE', 'MAINS_DIMENSION', 'INTERVIEW_STALE', 'DAF_PENDING']);
    expect(r[0]).toMatchObject({ key: 'REVISE_OVERDUE:r1', evidence: 'Revision is 3 days overdue.', task: { activityType: 'REVISION', nodeId: 'n1' } });
    expect(r[1]!.evidence).toBe('Accuracy 30% (3 of 10 attempted) is below 50%.');
    expect(r[2]!.evidence).toMatch(/2% of your study time .* 12% of the syllabus/);
  });
});
