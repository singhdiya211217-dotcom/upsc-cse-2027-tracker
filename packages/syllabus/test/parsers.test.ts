/**
 * Parser regression tests. They run on the committed *.lines.json files, so
 * they need no PDFs and are fully deterministic.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { titleCaseIfShouting } from '../src/common.js';
import { EXCLUDED_PAGES, parseCompilation } from '../src/compilation.js';
import { orderPage } from '../src/extract.js';
import { HISTORY_TYPOS, parseHistoryOptional, splitPhrases } from '../src/history-optional.js';
import { importFileSchema } from '../src/schema.js';
import { finaliseProblems, flatten, indexTree, kindForDepth, splitOrders, type ReviewRow } from '../src/review.js';
import type { ExtractedDoc, SourceLine } from '../src/types.js';

const dir = resolve(__dirname, '..', '..', '..', 'syllabus-source', 'import');
const load = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as ExtractedDoc;
const A = load('compilation.lines.json');
const B = load('history-optional.lines.json');
const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();

describe('extraction output', () => {
  it('decoded every ligature (no unreadable glyphs) and rejoined split words', () => {
    expect(A.unreadableGlyphs).toEqual([]);
    const all = A.lines.map((l) => l.text).join('\n');
    expect(all).toContain('Characteristics of Aryan Culture');
    expect(all).toContain('Native Land of the Aryans');
    expect(all).toContain('Attitude');
    expect(all).not.toMatch(/Nat ive|Pa llavas|�/);
  });

  it('reads a full-width mid-page title before the band below it', () => {
    const l = (text: string, x: number, y: number, size = 11, col = 0): SourceLine => ({ page: 1, col, x, y, size, bold: false, text, segments: [], marker: null });
    const order = orderPage([
      l('left top', 70, 700), l('right top', 320, 700, 11, 1),
      l('NEW SECTION', 200, 450, 20),
      l('left bottom', 70, 400), l('right bottom', 320, 400, 11, 1),
      l('NANO TECH IN', 190, 300, 20), l('INDIA', 390, 296, 20, 1),
    ]).map((x) => x.text);
    expect(order).toEqual(['left top', 'right top', 'NEW SECTION', 'left bottom', 'right bottom', 'NANO TECH IN INDIA']);
  });
});

describe('compilation parser', () => {
  const f = parseCompilation(A);

  it('produces a valid import file', () => {
    expect(importFileSchema.safeParse(f).success).toBe(true);
  });

  it('loses no source text', () => {
    const blob = norm(f.items.map((i) => i.rawText).join(' '));
    const missing = A.lines.filter((l) => !EXCLUDED_PAGES.has(l.page) && l.size < 16 && !/^\d{1,3}$/.test(l.text) && l.text !== 'o' && !blob.includes(norm(l.text)));
    expect(missing).toEqual([]);
  });

  it('maps section titles to subjects and chapters (D-010, D-033)', () => {
    const chapters = f.items.filter((i) => i.sourceRef.endsWith('section title')).map((i) => `${i.subjectKey}/${i.title}`);
    expect(chapters).toContain('history/Ancient History');
    expect(chapters).toContain('history/Post-Independence Consolidation');
    expect(chapters).toContain('geography/Physical Geography of India');
    expect(chapters).toContain('science-tech/Nano Technologies in India');
    expect(chapters.some((c) => c.startsWith('polity/'))).toBe(false); // single-section: no repeated level
    const subjects = new Set(f.items.map((i) => i.subjectKey));
    expect([...subjects].sort()).toEqual(
      ['disaster-management', 'economy', 'environment-ecology', 'ethics', 'geography', 'governance-social-justice', 'history', 'indian-culture', 'indian-society', 'internal-security', 'international-relations', 'polity', 'science-tech'].sort(),
    );
  });

  it('reads two-column pages left first and joins wrapped headings', () => {
    const ancient = f.items.filter((i) => i.sourcePage === 2 && i.kind === 'TOPIC').map((i) => i.title);
    expect(ancient.slice(0, 4)).toEqual(['Pre History of India', 'Rural and Agricultural Communities', 'Indus Valley Civilization', 'Vedic Era']);
  });

  it('keeps the printed wording for corrections and flags them', () => {
    const t = f.items.find((i) => i.title === 'Post-Independence Consolidation')!;
    expect(t.originalTitle).toBe('POST INDEPENENCE CONSOLIDATION');
    expect(t.flags.map((x) => x.code)).toContain('TYPO_CORRECTED');
  });

  it('flags the truncated sentence on page 10 instead of completing it', () => {
    const t = f.items.find((i) => i.sourcePage === 10 && /Capitalism in the$/.test(i.title))!;
    expect(t.flags.map((x) => x.code)).toContain('TRUNCATED');
  });

  it('keys are stable across runs', () => {
    expect(parseCompilation(A).items.map((i) => i.key)).toEqual(f.items.map((i) => i.key));
  });
});

describe('History Optional parser', () => {
  const f = parseHistoryOptional(B);

  it('has 24 Paper I units and 27 Paper II units', () => {
    expect(f.stats.paper1Units).toBe(24);
    expect(f.stats.paper2Units).toBe(27);
    expect(importFileSchema.safeParse(f).success).toBe(true);
  });

  it('splits run-on lines at semicolons and sentence breaks', () => {
    expect(splitPhrases('Ashoka; Concept of Dharma; Edicts.')).toEqual(['Ashoka', 'Concept of Dharma', 'Edicts']);
    expect(splitPhrases('growth of Saiva religions. Tamil Bhakti movement, Shankaracharya;')).toEqual(['growth of Saiva religions', 'Tamil Bhakti movement, Shankaracharya']);
    expect(splitPhrases('U.P. the Madras Presidency, Outside India.')).toEqual(['U.P. the Madras Presidency, Outside India']);
  });

  it('uses the bold run-in as the unit title and keeps its phrases as subtopics', () => {
    const u12 = f.items.find((i) => i.sourceRef === 'Paper II · Unit 12')!;
    expect(u12.title).toBe('Politics of Separatism; the Muslim League; the Hindu Mahasabha');
    const kids = f.items.filter((i) => i.parentKey === u12.key).map((i) => i.title);
    expect(kids).toEqual(['Politics of Separatism', 'The Muslim League', 'The Hindu Mahasabha', 'Communalism and the politics of partition', 'Transfer of power', 'Independence']);
  });

  it('corrects the known typos and keeps the printed wording', () => {
    const fixed = f.items.filter((i) => i.flags.some((x) => x.code === 'TYPO_CORRECTED'));
    expect(fixed.length).toBe(11);
    for (const it of fixed) {
      expect(it.originalTitle).toBeTruthy();
      expect(HISTORY_TYPOS.some(([re]) => new RegExp(re.source).test(it.originalTitle!))).toBe(true);
    }
  });

  it('groups bullets under label lines ("Literary sources:")', () => {
    const g = f.items.find((i) => i.kind === 'GROUP' && i.title === 'Literary sources')!;
    expect(f.items.filter((i) => i.parentKey === g.key).map((i) => i.title)).toEqual(['Indigenous', 'Foreign account: Greek, Chinese and Arab writers']);
    // "Indigenous: Primary and secondary; poetry, …" → a labelled group of its phrases
    const ind = f.items.find((i) => i.parentKey === g.key && i.title === 'Indigenous')!;
    expect(ind.kind).toBe('GROUP');
    expect(f.items.filter((i) => i.parentKey === ind.key).map((i) => i.title)).toEqual([
      'Primary and secondary', 'Poetry, scientific literature, literature, literature in regional languages, religious literature',
    ]);
  });
});

describe('review tree logic', () => {
  const row = (key: string, parentKey: string | null, order: number, extra: Partial<ReviewRow> = {}): ReviewRow => ({
    key, subjectKey: 's', parentKey, editedParentKey: null, kind: 'TOPIC', proposedTitle: key, editedTitle: null, sortOrder: order, decision: 'APPROVED', mergedIntoKey: null, staleSince: null, flags: [], ...extra,
  });

  it('derives kind from depth and keeps groups', () => {
    expect(kindForDepth(row('a', null, 0), 0)).toBe('CHAPTER');
    expect(kindForDepth(row('a', null, 0), 1)).toBe('TOPIC');
    expect(kindForDepth(row('a', null, 0), 3)).toBe('SUBTOPIC');
    expect(kindForDepth(row('a', null, 0, { kind: 'GROUP' }), 2)).toBe('GROUP');
  });

  it('hides merged rows and honours moves', () => {
    const rows = [row('a', null, 0), row('b', 'a', 1), row('c', 'a', 2, { mergedIntoKey: 'b' }), row('d', 'a', 3, { editedParentKey: '' })];
    expect(flatten(indexTree(rows)).map((e) => `${e.row.key}${e.depth}`)).toEqual(['a0', 'b1', 'd0']);
  });

  it('blocks finalising pending rows and kept rows under rejected parents', () => {
    const rows = [row('a', null, 0, { decision: 'REJECTED' }), row('b', 'a', 1), row('c', null, 2, { decision: 'PENDING' })];
    expect(finaliseProblems(rows).map((p) => `${p.key}:${p.problem}`)).toEqual(['b:Kept, but its parent is rejected or missing', 'c:Not reviewed yet']);
  });

  it('places split rows between this row and the next', () => {
    expect(splitOrders(5, [4, 5, 6], 3)).toEqual([5.25, 5.5, 5.75]);
  });

  it('title-cases shouting headings but keeps acronyms', () => {
    expect(titleCaseIfShouting('PRE HISTORY OF INDIA')).toBe('Pre History of India');
    expect(titleCaseIfShouting('INDIA AND WTO')).toBe('India and WTO');
    expect(titleCaseIfShouting('Mixed Case')).toBe('Mixed Case');
  });
});
