/**
 * Resource progress (master spec §6, §16; DECISIONS D-054, D-055).
 * Every unit kind has its own denominator — pages, sections and chapters are
 * never mixed. Pure functions, no database.
 */
import { percent, type MetricValue } from './metrics.js';

export type UnitKind = 'CHAPTER' | 'SECTION' | 'LECTURE' | 'ISSUE';
export type PrimaryUnit = UnitKind | 'PAGE';

export interface UnitLike {
  kind: UnitKind;
  done: boolean;
  durationMin?: number | null;
}

/** Number of distinct pages covered by inclusive ranges, clipped to [1, totalPages]. */
export function pagesRead(ranges: { from: number; to: number }[], totalPages: number | null): number {
  const clipped = ranges
    .map((r) => ({ from: Math.max(1, Math.min(r.from, r.to)), to: Math.max(r.from, r.to) }))
    .map((r) => (totalPages ? { from: r.from, to: Math.min(r.to, totalPages) } : r))
    .filter((r) => r.to >= r.from)
    .sort((a, b) => a.from - b.from);
  let total = 0;
  let curFrom = -1;
  let curTo = -2;
  for (const r of clipped) {
    if (r.from > curTo + 1) {
      if (curTo >= curFrom && curFrom > 0) total += curTo - curFrom + 1;
      curFrom = r.from;
      curTo = r.to;
    } else curTo = Math.max(curTo, r.to);
  }
  if (curFrom > 0 && curTo >= curFrom) total += curTo - curFrom + 1;
  return total;
}

export interface ResourceProgress {
  byKind: Partial<Record<PrimaryUnit, { done: number; total: number; metric: MetricValue }>>;
  videoMinutes: { done: number; total: number; metric: MetricValue } | null;
  headline: MetricValue;
  primary: PrimaryUnit;
}

export function resourceProgress(input: { units: UnitLike[]; ranges: { from: number; to: number }[]; totalPages: number | null; primary: PrimaryUnit }): ResourceProgress {
  const byKind: ResourceProgress['byKind'] = {};
  for (const kind of ['CHAPTER', 'SECTION', 'LECTURE', 'ISSUE'] as const) {
    const us = input.units.filter((u) => u.kind === kind);
    if (!us.length) continue;
    const done = us.filter((u) => u.done).length;
    byKind[kind] = { done, total: us.length, metric: percent(done, us.length) };
  }
  if (input.totalPages && input.totalPages > 0) {
    const done = pagesRead(input.ranges, input.totalPages);
    byKind.PAGE = { done, total: input.totalPages, metric: percent(done, input.totalPages) };
  }
  const lectures = input.units.filter((u) => u.kind === 'LECTURE' && (u.durationMin ?? 0) > 0);
  const totalMin = lectures.reduce((a, u) => a + (u.durationMin ?? 0), 0);
  const doneMin = lectures.filter((u) => u.done).reduce((a, u) => a + (u.durationMin ?? 0), 0);
  const videoMinutes = totalMin > 0 ? { done: doneMin, total: totalMin, metric: percent(doneMin, totalMin) } : null;
  const p = byKind[input.primary];
  const headline: MetricValue = p ? p.metric : { kind: 'no-data', reason: input.primary === 'PAGE' ? 'No page count yet' : 'No structure yet' };
  return { byKind, videoMinutes, headline, primary: input.primary };
}

/** Suggested primary unit for a new resource of a given type (you can change it). */
export function defaultPrimaryUnit(type: string): PrimaryUnit {
  if (type === 'VIDEO_LECTURES') return 'LECTURE';
  if (type === 'NEWSPAPER' || type === 'MAGAZINE') return 'ISSUE';
  if (type === 'PDF') return 'PAGE';
  return 'CHAPTER';
}

export interface ParsedUnit {
  kind: 'CHAPTER' | 'SECTION';
  title: string;
  pageStart: number | null;
  pageEnd: number | null;
  /** index of the parent chapter in the result, for sections */
  parentIndex: number | null;
}

/**
 * Parses a pasted structure, one unit per line:
 *   Ch 3 Parliament | 120-158        chapter with pages
 *     3.1 Lok Sabha | 120-131        indented or "-"/"•" prefixed → section of the chapter above
 *   - Rajya Sabha
 * Blank lines are ignored. Errors are reported per line, nothing is guessed.
 */
export function parseStructure(text: string): { units: ParsedUnit[]; errors: { line: number; message: string }[] } {
  const units: ParsedUnit[] = [];
  const errors: { line: number; message: string }[] = [];
  let lastChapter: number | null = null;
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const isSection = /^(\s{2,}|\t)/.test(raw) || /^\s*[-•–]\s+/.test(raw);
    const line = raw.trim().replace(/^[-•–]\s+/, '');
    const [titlePart, pagePart] = line.split('|').map((s) => s.trim());
    const title = (titlePart ?? '').trim();
    if (!title) {
      errors.push({ line: i + 1, message: 'Missing title' });
      return;
    }
    let pageStart: number | null = null;
    let pageEnd: number | null = null;
    if (pagePart) {
      const m = /^(\d{1,5})\s*(?:[-–]\s*(\d{1,5}))?$/.exec(pagePart);
      if (!m) {
        errors.push({ line: i + 1, message: `Pages “${pagePart}” should look like 120-158` });
        return;
      }
      pageStart = Number(m[1]);
      pageEnd = m[2] ? Number(m[2]) : pageStart;
      if (pageEnd < pageStart) {
        errors.push({ line: i + 1, message: 'Page range ends before it starts' });
        return;
      }
    }
    if (isSection) {
      if (lastChapter === null) {
        errors.push({ line: i + 1, message: 'A section needs a chapter above it' });
        return;
      }
      units.push({ kind: 'SECTION', title, pageStart, pageEnd, parentIndex: lastChapter });
    } else {
      units.push({ kind: 'CHAPTER', title, pageStart, pageEnd, parentIndex: null });
      lastChapter = units.length - 1;
    }
  });
  return { units, errors };
}

/** Topic coverage by resources: a leaf is covered if it or any ancestor is linked to a resource. */
export function coveredLeaves(
  nodes: { id: string; parentId: string | null }[],
  isLeaf: (id: string) => boolean,
  linkedNodeIds: Set<string>,
): Set<string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const covered = new Set<string>();
  for (const n of nodes) {
    if (!isLeaf(n.id)) continue;
    for (let cur: { id: string; parentId: string | null } | undefined = n; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) {
      if (linkedNodeIds.has(cur.id)) {
        covered.add(n.id);
        break;
      }
    }
  }
  return covered;
}
