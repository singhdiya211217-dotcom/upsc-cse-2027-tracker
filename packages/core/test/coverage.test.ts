import { describe, expect, it } from 'vitest';
import { computeCoverage, displayStatus, effectivePapers, stagesOfPapers, topicCompletion, type ChecklistEntry, type CoverageNode, type LeafState } from '../src/index.js';

// D-044 default checklist
const items = (done: string[] = []): (ChecklistEntry & { label: string })[] =>
  [
    { label: 'book', mandatory: true, appliesTo: 'ALL' as const },
    { label: 'coaching', mandatory: false, appliesTo: 'ALL' as const },
    { label: 'notes', mandatory: true, appliesTo: 'ALL' as const },
    { label: 'concept', mandatory: true, appliesTo: 'ALL' as const },
    { label: 'pyq', mandatory: true, appliesTo: 'ALL' as const },
    { label: 'mcq', mandatory: true, appliesTo: 'PRELIMS' as const },
    { label: 'answer', mandatory: true, appliesTo: 'MAINS' as const },
    { label: 'revision', mandatory: false, appliesTo: 'ALL' as const },
  ].map((i) => ({ ...i, done: done.includes(i.label) }));

const BOTH = new Set(['PRELIMS', 'MAINS'] as const);
const PRE = new Set(['PRELIMS'] as const);
const NONE = new Set<'PRELIMS' | 'MAINS'>();

describe('topic completion (D-044, D-045)', () => {
  it('needs every applicable mandatory item', () => {
    const core = ['book', 'notes', 'concept', 'pyq'];
    expect(topicCompletion(items(core), PRE, null).complete).toBe(false); // MCQ missing
    expect(topicCompletion(items([...core, 'mcq']), PRE, null).complete).toBe(true);
    expect(topicCompletion(items([...core, 'mcq']), BOTH, null).complete).toBe(false); // Mains answer missing
    expect(topicCompletion(items([...core, 'mcq', 'answer']), BOTH, null).complete).toBe(true);
  });

  it('ignores stage items for unmapped topics and optional items for completion', () => {
    const r = topicCompletion(items(['book', 'notes', 'concept', 'pyq']), NONE, null);
    expect(r.complete).toBe(true);
    expect(r.applicable).toBe(6); // 8 minus the two stage items
    expect(r.fraction).toBe(1); // optional items don't count
  });

  it('reports partial progress separately and derives the status', () => {
    const r = topicCompletion(items(['coaching']), BOTH, null);
    expect(r.complete).toBe(false);
    expect(r.fraction).toBe(0); // only an optional item is ticked
    expect(topicCompletion(items(['book', 'notes', 'coaching']), NONE, null).fraction).toBeCloseTo(2 / 4);
    expect(r.derivedStatus).toBe('IN_PROGRESS');
    expect(topicCompletion(items(), BOTH, null).derivedStatus).toBe('NOT_STARTED');
  });

  it('manual override wins either way, and is labelled as such', () => {
    expect(topicCompletion(items(), BOTH, true)).toMatchObject({ complete: true, basis: 'override', derivedStatus: 'COMPLETED' });
    expect(topicCompletion(items(['book', 'notes', 'concept', 'pyq', 'mcq', 'answer']), BOTH, false)).toMatchObject({ complete: false, basis: 'override' });
  });

  it('a checklist with no mandatory items cannot complete a topic on its own', () => {
    const r = topicCompletion([{ mandatory: false, appliesTo: 'ALL', done: true }], BOTH, null);
    expect(r).toMatchObject({ complete: false, basis: 'no-mandatory-items' });
  });

  it('manual statuses show on top of the derived one', () => {
    expect(displayStatus('COMPLETED', 'NEEDS_REVISION')).toBe('NEEDS_REVISION');
    expect(displayStatus('IN_PROGRESS', null)).toBe('IN_PROGRESS');
  });

  it('maps paper codes to stages', () => {
    expect([...stagesOfPapers(['PRE_GS1', 'MAINS_GS1'])].sort()).toEqual(['MAINS', 'PRELIMS']);
    expect([...stagesOfPapers(['MAINS_OPT1'])]).toEqual(['MAINS']);
  });
});

// Two subjects: geo has 3 leaves (one chapter with 2, one with 1); dm has 1 leaf.
const N = (id: string, parentId: string | null, subjectKey: string, order: number, weight: number | null = null): CoverageNode => ({ id, parentId, subjectKey, order, weight });
const nodes = [N('g1', null, 'geo', 0), N('g1a', 'g1', 'geo', 1), N('g1b', 'g1', 'geo', 2), N('g2', null, 'geo', 3), N('d1', null, 'dm', 4)];
const state = (complete: string[], partial: Record<string, number> = {}) =>
  new Map<string, LeafState>(['g1a', 'g1b', 'g2', 'd1'].map((id) => [id, { complete: complete.includes(id), fraction: complete.includes(id) ? 1 : partial[id] ?? 0 }]));

describe('weighted coverage', () => {
  it('counts every leaf equally by default (D-046)', () => {
    const r = computeCoverage({ nodes, subjectWeights: {}, leafState: state(['g1a', 'd1']), groups: new Map() });
    expect(r.leafCount).toBe(4);
    expect(r.completion).toMatchObject({ kind: 'value' });
    if (r.completion.kind === 'value') expect(r.completion.value).toBeCloseTo(50);
    expect(r.rows.every((x) => Math.abs(x.share - 0.25) < 1e-9)).toBe(true);
  });

  it('honours custom subject and node weights, normalised within each parent', () => {
    // Subjects equal (1:1); inside geo, chapter g2 weighs 3 vs g1 default (2 leaves) → g1 2/5, g2 3/5 of geo.
    const ns = nodes.map((n) => (n.id === 'g2' ? { ...n, weight: 3 } : n));
    const r = computeCoverage({ nodes: ns, subjectWeights: { geo: 1, dm: 1 }, leafState: state(['g2']), groups: new Map() });
    const share = Object.fromEntries(r.rows.map((x) => [x.id, x.share]));
    expect(share.d1).toBeCloseTo(0.5);
    expect(share.g2).toBeCloseTo(0.5 * 3 / 5);
    expect(share.g1a).toBeCloseTo(0.5 * 2 / 5 / 2);
    if (r.completion.kind === 'value') expect(r.completion.value).toBeCloseTo(30);
  });

  it('shows partial checklist progress separately from binary completion', () => {
    const r = computeCoverage({ nodes, subjectWeights: {}, leafState: state([], { g1a: 0.5 }), groups: new Map() });
    if (r.completion.kind === 'value') expect(r.completion.value).toBe(0);
    if (r.partial.kind === 'value') expect(r.partial.value).toBeCloseTo(12.5);
  });

  it('counts a linked pair once, complete when either is complete (D-047)', () => {
    const groups = new Map([['g2', 'G'], ['d1', 'G']]);
    const r = computeCoverage({ nodes, subjectWeights: {}, leafState: state(['d1']), groups });
    expect(r.leafCount).toBe(3);
    const rep = r.rows.find((x) => x.linkedIds.length)!;
    expect(rep.id).toBe('g2'); // first by order
    expect(rep.complete).toBe(true);
    if (r.completion.kind === 'value') expect(r.completion.value).toBeCloseTo(100 / 3);
  });

  it('restricts to a scope and re-normalises within it', () => {
    const r = computeCoverage({ nodes, subjectWeights: {}, leafState: state(['g2']), groups: new Map(), inScope: (id) => id.startsWith('g') });
    expect(r.leafCount).toBe(3);
    if (r.completion.kind === 'value') expect(r.completion.value).toBeCloseTo(100 / 3);
  });

  it('returns no-data (not 0 %) for an empty scope or empty syllabus', () => {
    expect(computeCoverage({ nodes: [], subjectWeights: {}, leafState: new Map(), groups: new Map() }).completion.kind).toBe('no-data');
    expect(computeCoverage({ nodes, subjectWeights: {}, leafState: state([]), groups: new Map(), inScope: () => false }).completion.kind).toBe('no-data');
  });

  it('a zero weight removes a branch from the denominator', () => {
    const ns = nodes.map((n) => (n.id === 'g1' ? { ...n, weight: 0 } : n));
    const r = computeCoverage({ nodes: ns, subjectWeights: {}, leafState: state(['g2']), groups: new Map() });
    expect(r.rows.find((x) => x.id === 'g1a')!.share).toBe(0);
    // geo keeps its default subject weight (3 leaves) but all of it now sits on g2.
    expect(r.rows.find((x) => x.id === 'g2')!.share).toBeCloseTo(3 / 4);
  });
});

describe('inherited stage mapping (D-043)', () => {
  const tree = [
    { id: 'pol', parentId: null, subjectKey: 'polity' },
    { id: 'fr', parentId: 'pol', subjectKey: 'polity' },
    { id: 'fr1', parentId: 'fr', subjectKey: 'polity' },
    { id: 'eth', parentId: null, subjectKey: 'ethics' },
  ];
  it('inherits subject defaults and applies add/exclude overrides down the tree', () => {
    const eff = effectivePapers(tree, { polity: ['PRE_GS1', 'MAINS_GS2'], ethics: ['MAINS_GS4'] }, [
      { nodeId: 'fr', paper: 'PRE_GS1', excluded: true },
      { nodeId: 'fr1', paper: 'MAINS_ESSAY', excluded: false },
    ]);
    expect([...eff.get('pol')!].sort()).toEqual(['MAINS_GS2', 'PRE_GS1']);
    expect([...eff.get('fr')!]).toEqual(['MAINS_GS2']);
    expect([...eff.get('fr1')!].sort()).toEqual(['MAINS_ESSAY', 'MAINS_GS2']);
    expect([...eff.get('eth')!]).toEqual(['MAINS_GS4']);
  });
});
