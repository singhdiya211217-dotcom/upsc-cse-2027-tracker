import { describe, expect, it } from 'vitest';
import { coveredLeaves, defaultPrimaryUnit, pagesRead, parseStructure, resourceProgress } from '../src/index.js';

describe('pages read', () => {
  it('counts overlapping and adjacent ranges once', () => {
    expect(pagesRead([{ from: 1, to: 10 }, { from: 5, to: 15 }, { from: 16, to: 20 }], 100)).toBe(20);
  });
  it('clips to the book and ignores reversed input direction', () => {
    expect(pagesRead([{ from: 95, to: 120 }], 100)).toBe(6);
    expect(pagesRead([{ from: 30, to: 21 }], 100)).toBe(10);
  });
  it('handles gaps and no ranges', () => {
    expect(pagesRead([{ from: 1, to: 1 }, { from: 3, to: 3 }], 10)).toBe(2);
    expect(pagesRead([], 10)).toBe(0);
  });
});

describe('resource progress (D-055)', () => {
  const units = [
    { kind: 'CHAPTER' as const, done: true },
    { kind: 'CHAPTER' as const, done: false },
    { kind: 'SECTION' as const, done: true },
    { kind: 'SECTION' as const, done: true },
    { kind: 'SECTION' as const, done: false },
  ];
  it('keeps one denominator per unit kind', () => {
    const p = resourceProgress({ units, ranges: [{ from: 1, to: 25 }], totalPages: 100, primary: 'CHAPTER' });
    expect(p.byKind.CHAPTER).toMatchObject({ done: 1, total: 2 });
    expect(p.byKind.SECTION).toMatchObject({ done: 2, total: 3 });
    expect(p.byKind.PAGE).toMatchObject({ done: 25, total: 100 });
    expect(p.headline).toMatchObject({ kind: 'value', value: 50 });
  });
  it('headline follows the chosen primary unit', () => {
    const p = resourceProgress({ units, ranges: [{ from: 1, to: 25 }], totalPages: 100, primary: 'PAGE' });
    expect(p.headline).toMatchObject({ kind: 'value', value: 25 });
  });
  it('no structure is "no data", not 0 %', () => {
    expect(resourceProgress({ units: [], ranges: [], totalPages: null, primary: 'CHAPTER' }).headline).toMatchObject({ kind: 'no-data', reason: 'No structure yet' });
    expect(resourceProgress({ units: [], ranges: [], totalPages: null, primary: 'PAGE' }).headline).toMatchObject({ kind: 'no-data', reason: 'No page count yet' });
  });
  it('tracks video minutes separately from lecture count', () => {
    const p = resourceProgress({
      units: [{ kind: 'LECTURE', done: true, durationMin: 30 }, { kind: 'LECTURE', done: false, durationMin: 90 }],
      ranges: [], totalPages: null, primary: 'LECTURE',
    });
    expect(p.headline).toMatchObject({ value: 50 });
    expect(p.videoMinutes).toMatchObject({ done: 30, total: 120 });
    if (p.videoMinutes?.metric.kind === 'value') expect(p.videoMinutes.metric.value).toBe(25);
  });
  it('suggests sensible primary units', () => {
    expect(defaultPrimaryUnit('VIDEO_LECTURES')).toBe('LECTURE');
    expect(defaultPrimaryUnit('NEWSPAPER')).toBe('ISSUE');
    expect(defaultPrimaryUnit('PDF')).toBe('PAGE');
    expect(defaultPrimaryUnit('STANDARD_BOOK')).toBe('CHAPTER');
  });
});

describe('pasted structure', () => {
  it('reads chapters, sections and page ranges', () => {
    const r = parseStructure('Ch 1 Making of the Constitution | 1-18\n  1.1 Constituent Assembly | 1-9\n- Objectives Resolution\n\nCh 2 Salient Features | 19-30\n');
    expect(r.errors).toEqual([]);
    expect(r.units.map((u) => [u.kind, u.title, u.pageStart, u.pageEnd, u.parentIndex])).toEqual([
      ['CHAPTER', 'Ch 1 Making of the Constitution', 1, 18, null],
      ['SECTION', '1.1 Constituent Assembly', 1, 9, 0],
      ['SECTION', 'Objectives Resolution', null, null, 0],
      ['CHAPTER', 'Ch 2 Salient Features', 19, 30, null],
    ]);
  });
  it('reports bad lines instead of guessing', () => {
    const r = parseStructure('  orphan section\nCh 1 | ten-twenty\nCh 2 | 30-20\nCh 3 | 45');
    expect(r.errors.map((e) => e.line)).toEqual([1, 2, 3]);
    expect(r.units).toEqual([{ kind: 'CHAPTER', title: 'Ch 3', pageStart: 45, pageEnd: 45, parentIndex: null }]);
  });
});

describe('topic coverage by resources', () => {
  it('a link on a chapter covers every leaf under it', () => {
    const nodes = [{ id: 'c', parentId: null }, { id: 'a', parentId: 'c' }, { id: 'b', parentId: 'c' }, { id: 'd', parentId: null }];
    const leaf = (id: string) => id !== 'c';
    expect([...coveredLeaves(nodes, leaf, new Set(['c']))].sort()).toEqual(['a', 'b']);
    expect([...coveredLeaves(nodes, leaf, new Set(['d']))]).toEqual(['d']);
  });
});
