import { describe, expect, it } from 'vitest';
import { dafCompletion, isStale, marksPercent, meanRating, mockTrend, questionsReady, rankMockDimensions } from '../src/interview.js';

describe('readiness inputs', () => {
  it('DAF completion counts only entries you marked ready (D-097)', () => {
    expect(dafCompletion(['READY', 'IN_PROGRESS', 'NOT_STARTED', 'READY'])).toMatchObject({ value: 50, numerator: 2, denominator: 4 });
    expect(dafCompletion([])).toEqual({ kind: 'no-data', reason: 'Insufficient data' });
  });
  it('questions ready', () => {
    expect(questionsReady(['READY', 'DRAFT', 'DRAFT'])).toMatchObject({ numerator: 1, denominator: 3 });
  });
  it('stale after 14 days; never practised is stale', () => {
    expect(isStale(null, '2026-12-20')).toBe(true);
    expect(isStale('2026-12-06', '2026-12-20')).toBe(false); // exactly 14
    expect(isStale('2026-12-05', '2026-12-20')).toBe(true);
  });
});

describe('mocks', () => {
  it('averages ratings ignoring unrated', () => {
    expect(meanRating([4, null, 2])).toBe(3);
    expect(meanRating([])).toBeNull();
    expect(() => meanRating([0])).toThrow();
  });
  it('trend: last vs mean of up to three before', () => {
    expect(mockTrend([])).toEqual({ last: null, previous: null, change: null });
    expect(mockTrend([3])).toEqual({ last: 3, previous: null, change: null });
    expect(mockTrend([1, 2, 3, 4, 5])).toEqual({ last: 5, previous: 3, change: 2 }); // (2+3+4)/3
  });
  it('marks as % of maximum', () => {
    expect(marksPercent(165, 275)).toBe(60);
    expect(marksPercent(null, 275)).toBeNull();
    expect(() => marksPercent(300, 275)).toThrow();
  });
  it('ranks dimensions without overlap and leaves Overall out', () => {
    const r = rankMockDimensions({ KNOWLEDGE: 4, CLARITY: 2, COMPOSURE: 3, OVERALL: 5 });
    expect(r.strongest.map((x) => x.key)).toEqual(['KNOWLEDGE', 'COMPOSURE']);
    expect(r.weakest.map((x) => x.key)).toEqual(['CLARITY']);
  });
});
