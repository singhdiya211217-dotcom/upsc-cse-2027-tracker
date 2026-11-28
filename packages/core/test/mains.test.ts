import { describe, expect, it } from 'vitest';
import { answerCoverage, averageNormalised, dimensionAverage, normalised, paperTotal, rankDimensions, timePerMark } from '../src/mains.js';

describe('normalisation', () => {
  it('compares answers with different maximums as % of max', () => {
    expect(normalised(6, 10)).toMatchObject({ value: 60 });
    expect(normalised(9, 15)).toMatchObject({ value: 60 });
    expect(normalised(75, 125)).toMatchObject({ value: 60 });
    expect(normalised(null, 15)).toEqual({ kind: 'no-data', reason: 'Not marked' });
    expect(() => normalised(16, 15)).toThrow();
    expect(() => normalised(1, 0)).toThrow();
  });
  it('averages normalised %, never raw marks, skipping unmarked answers', () => {
    // raw average would be (5 + 100) / 2; normalised is (50% + 80%) / 2
    expect(averageNormalised([{ marks: 5, max: 10 }, { marks: 100, max: 125 }, { marks: null, max: 15 }])).toEqual({ value: 65, n: 2 });
    expect(averageNormalised([{ marks: null, max: 10 }])).toEqual({ value: null, n: 0 });
  });
});

describe('paper totals (D-089)', () => {
  it('sum of answers, with % of answered and % of the full paper', () => {
    const t = paperTotal({ byAnswer: true, answers: [{ marks: 6, max: 10 }, { marks: 7, max: 15 }, { marks: null, max: 15 }], totalMarks: null, maxMarks: 250 });
    expect(t).toMatchObject({ marks: 13, answeredMax: 25, unmarked: 1 });
    expect(t.ofAnswered).toBeCloseTo(52, 10);
    expect(t.ofPaper).toBeCloseTo(5.2, 10);
  });
  it('a total entered for the paper', () => {
    expect(paperTotal({ byAnswer: false, answers: [], totalMarks: 98, maxMarks: 250 })).toMatchObject({ marks: 98, ofPaper: 39.2 });
    expect(paperTotal({ byAnswer: false, answers: [], totalMarks: null, maxMarks: 250 }).marks).toBeNull();
  });
});

describe('dimensions (D-083)', () => {
  it('averages 1–5 ratings and ignores not applicable', () => {
    expect(dimensionAverage([4, null, 2])).toBe(3);
    expect(dimensionAverage([null])).toBeNull();
    expect(() => dimensionAverage([6])).toThrow();
  });
  it('ranks strongest and weakest', () => {
    const r = rankDimensions({ CONTENT: 4, STRUCTURE: 2, EXAMPLES: 3.5, DIAGRAMS: null, TIME: 1 });
    expect(r.strongest.map((x) => x.key)).toEqual(['CONTENT', 'EXAMPLES']);
    expect(r.weakest.map((x) => x.key)).toEqual(['TIME', 'STRUCTURE']);
  });
  it('never lists a dimension as both strongest and weakest', () => {
    const r = rankDimensions({ CONTENT: 3, STRUCTURE: 2, EXAMPLES: 2 });
    expect(r.strongest.map((x) => x.key)).toEqual(['CONTENT', 'STRUCTURE']);
    expect(r.weakest.map((x) => x.key)).toEqual(['EXAMPLES']);
    expect(rankDimensions({ CONTENT: 4 })).toEqual({ strongest: [expect.objectContaining({ key: 'CONTENT' })], weakest: [] });
  });
});

describe('coverage and time', () => {
  it('counts linked topics once', () => {
    const groups = new Map([['a', 'g1'], ['b', 'g1']]);
    expect(answerCoverage(['a', 'b', 'c', 'd'], new Set(['b', 'c']), groups)).toEqual({ covered: 2, total: 3 });
  });
  it('minutes per mark', () => {
    expect(timePerMark(9, 15)).toBeCloseTo(0.6, 10);
    expect(timePerMark(null, 15)).toBeNull();
  });
});
