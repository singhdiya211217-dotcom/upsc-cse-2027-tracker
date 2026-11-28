import { describe, expect, it } from 'vitest';
import { accuracy, countsFromResults, countsProblem, isWeakMcq, netScore, percentOfMax, qualifies, resultOf, roundMarks, UPSC_CSAT, UPSC_GS1 } from '../src/practice.js';

describe('accuracy', () => {
  it('excludes skipped questions and ignores negative marking', () => {
    expect(accuracy({ correct: 60, incorrect: 20, skipped: 20 })).toMatchObject({ kind: 'value', value: 75 });
  });
  it('no attempts is insufficient data, never 0%', () => {
    expect(accuracy({ correct: 0, incorrect: 0, skipped: 10 })).toEqual({ kind: 'no-data', reason: 'Insufficient data' });
  });
  it('rejects negative or fractional counts', () => {
    expect(() => accuracy({ correct: -1, incorrect: 0, skipped: 0 })).toThrow();
    expect(() => accuracy({ correct: 1.5, incorrect: 0, skipped: 0 })).toThrow();
  });
});

describe('net score (D-076)', () => {
  it('GS-I: +2, −2/3 exact', () => {
    const n = netScore({ correct: 60, incorrect: 30, skipped: 10 }, UPSC_GS1);
    expect(n).toBeCloseTo(100, 10); // 120 − 20
    expect(roundMarks(netScore({ correct: 50, incorrect: 1, skipped: 49 }, UPSC_GS1))).toBe(99.33);
  });
  it('CSAT: +2.5, −5/6 and the 33% qualifying mark', () => {
    const n = netScore({ correct: 30, incorrect: 9, skipped: 41 }, UPSC_CSAT); // 75 − 7.5 = 67.5
    expect(n).toBeCloseTo(67.5, 10);
    expect(qualifies(n, 200, 33)).toBe(true);
    expect(qualifies(65.9, 200, 33)).toBe(false);
    expect(qualifies(66, 200, 33)).toBe(true);
    expect(qualifies(50, 200, null)).toBeNull();
  });
  it('a blank mark applies to skipped questions', () => {
    expect(netScore({ correct: 1, incorrect: 1, skipped: 2 }, { plus: 4, minus: 1, blank: 0.5 })).toBe(4);
  });
  it('% of max can be negative', () => {
    expect(percentOfMax(-10, 200)).toBe(-5);
    expect(percentOfMax(10, null)).toBeNull();
  });
});

describe('consistency', () => {
  it('flags counts that do not add up to the question count', () => {
    expect(countsProblem({ correct: 50, incorrect: 30, skipped: 20 }, 100)).toBeNull();
    expect(countsProblem({ correct: 50, incorrect: 30, skipped: 10 }, 100)).toMatch(/90 of 100/);
    expect(countsProblem({ correct: 80, incorrect: 30, skipped: 0 }, 100)).toMatch(/more than/);
    expect(countsProblem({ correct: 1, incorrect: 0, skipped: 0 }, null)).toBeNull();
  });
});

describe('results', () => {
  it('derives the result from the answers when both are known', () => {
    expect(resultOf('B', 'b')).toBe('CORRECT');
    expect(resultOf('B', 'C')).toBe('INCORRECT');
    expect(resultOf('B', null)).toBe('SKIPPED');
    expect(resultOf(null, 'A', 'CORRECT')).toBe('CORRECT');
    expect(() => resultOf(null, 'A')).toThrow();
  });
  it('aggregates results into counts', () => {
    expect(countsFromResults(['CORRECT', 'INCORRECT', 'SKIPPED', 'CORRECT'])).toEqual({ correct: 2, incorrect: 1, skipped: 1 });
  });
});

describe('weak topics (D-078)', () => {
  it('below 50% with at least 10 attempted', () => {
    expect(isWeakMcq({ correct: 4, incorrect: 6, skipped: 5 }, 50, 10)).toBe(true);
    expect(isWeakMcq({ correct: 5, incorrect: 5, skipped: 0 }, 50, 10)).toBe(false); // exactly 50%
    expect(isWeakMcq({ correct: 1, incorrect: 8, skipped: 20 }, 50, 10)).toBe(false); // only 9 attempted
  });
});
