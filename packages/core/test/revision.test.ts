import { describe, expect, it } from 'vitest';
import {
  checkScore,
  DEFAULT_INTERVAL_STEPS as STEPS,
  dueState,
  firstRevision,
  gapForStep,
  isWeak,
  missedReplacement,
  proposeBringForward,
  proposeNext,
  ratingToScore,
  retentionTrend,
  validateSteps,
} from '../src/revision.js';

describe('scores', () => {
  it('maps 1–5 ratings to 0/25/50/75/100 (D-066)', () => {
    expect([1, 2, 3, 4, 5].map(ratingToScore)).toEqual([0, 25, 50, 75, 100]);
    expect(() => ratingToScore(0)).toThrow();
    expect(() => ratingToScore(2.5)).toThrow();
  });
  it('MCQ excludes skipped; flashcards use recalled ÷ reviewed; nothing attempted is no data', () => {
    expect(checkScore({ method: 'MCQ', correct: 6, incorrect: 2, skipped: 12 })).toBe(75);
    expect(checkScore({ method: 'MCQ', correct: 0, incorrect: 0, skipped: 5 })).toBeNull();
    expect(checkScore({ method: 'FLASHCARDS', recalled: 18, reviewed: 24 })).toBe(75);
    expect(() => checkScore({ method: 'FLASHCARDS', recalled: 5, reviewed: 4 })).toThrow();
    expect(checkScore({ method: 'RECALL', rating: 4 })).toBe(75);
  });
});

describe('intervals', () => {
  it('validates steps', () => {
    expect(validateSteps(STEPS)).toBeNull();
    expect(validateSteps([])).toMatch(/between/);
    expect(validateSteps([1, 0])).toMatch(/whole number/);
  });
  it('repeats the last gap after the final step (D-064)', () => {
    expect(gapForStep(STEPS, 0)).toBe(1);
    expect(gapForStep(STEPS, 5)).toBe(60);
    expect(gapForStep(STEPS, 9)).toBe(60);
  });
  it('first revision is one first-step gap after first study', () => {
    expect(firstRevision(STEPS, '2026-11-28')).toMatchObject({ stepIndex: 0, date: '2026-11-29', outcome: 'first' });
  });
});

describe('proposals', () => {
  it('good → next step, counted from the actual date (D-068)', () => {
    // step index 2 (7 days) done 5 days late on 10 Dec → next step 15 days from 10 Dec
    const p = proposeNext({ steps: STEPS, stepIndex: 2, score: 75, threshold: 60, completedOn: '2026-12-10' });
    expect(p).toMatchObject({ stepIndex: 3, gapDays: 15, date: '2026-12-25', outcome: 'advance' });
  });
  it('poor → repeat the same step (D-067), with the reason', () => {
    const p = proposeNext({ steps: STEPS, stepIndex: 2, score: 25, threshold: 60, completedOn: '2026-12-10' });
    expect(p).toMatchObject({ stepIndex: 2, gapDays: 7, date: '2026-12-17', outcome: 'repeat' });
    expect(p.reason).toBe('Score 25% below 60% → repeat the 7-day step');
  });
  it('exactly the threshold counts as good', () => {
    expect(proposeNext({ steps: STEPS, stepIndex: 0, score: 60, threshold: 60, completedOn: '2026-12-01' }).outcome).toBe('advance');
  });
  it('beyond the last step keeps the last gap', () => {
    expect(proposeNext({ steps: STEPS, stepIndex: 5, score: 100, threshold: 60, completedOn: '2027-01-01' })).toMatchObject({ stepIndex: 6, gapDays: 60, date: '2027-03-02' });
  });
  it('missed proposes the same step for today', () => {
    expect(missedReplacement(STEPS, 3, '2026-12-01', '2026-12-05', 4)).toMatchObject({ stepIndex: 3, date: '2026-12-05', outcome: 'missed' });
  });
  it('a poor stand-alone check brings the next revision forward to tomorrow', () => {
    expect(proposeBringForward(40, 60, '2026-12-20', '2026-12-01')).toMatchObject({ date: '2026-12-02', outcome: 'bring-forward' });
    expect(proposeBringForward(80, 60, '2026-12-20', '2026-12-01')).toBeNull();
    expect(proposeBringForward(40, 60, '2026-12-02', '2026-12-01')).toBeNull();
    expect(proposeBringForward(40, 60, null, '2026-12-01')).toBeNull();
  });
});

describe('due state', () => {
  it('upcoming, today, overdue, then missed after the grace period (D-069)', () => {
    expect(dueState('2026-12-05', '2026-12-04', 3)).toEqual({ bucket: 'upcoming', overdueDays: 0 });
    expect(dueState('2026-12-05', '2026-12-05', 3)).toEqual({ bucket: 'today', overdueDays: 0 });
    expect(dueState('2026-12-05', '2026-12-08', 3)).toEqual({ bucket: 'overdue', overdueDays: 3 });
    expect(dueState('2026-12-05', '2026-12-09', 3)).toEqual({ bucket: 'missed', overdueDays: 4 });
    expect(dueState('2026-12-05', '2027-01-09', null).bucket).toBe('overdue');
  });
});

describe('weak and trend', () => {
  it('weak after N poor results in a row (D-070)', () => {
    expect(isWeak([80, 50, 25], 60, 2)).toBe(true);
    expect(isWeak([50, 80, 25], 60, 2)).toBe(false);
    expect(isWeak([25], 60, 2)).toBe(false);
  });
  it('trend over the last five', () => {
    expect(retentionTrend([])).toEqual({ latest: null, recent: [], direction: null });
    expect(retentionTrend([10, 20, 30, 40, 50, 75]).direction).toBe('up');
    expect(retentionTrend([75, 50]).direction).toBe('down');
    expect(retentionTrend([50, 52]).direction).toBe('flat');
  });
});
