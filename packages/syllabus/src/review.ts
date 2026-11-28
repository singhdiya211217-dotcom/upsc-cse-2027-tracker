/**
 * Pure review-tree logic shared by the server (and tests). A row's effective
 * position and title combine the parser's proposal with your edits; merged
 * rows are hidden; kind is derived from depth when finalising.
 */
export type Decision = 'PENDING' | 'APPROVED' | 'FLAGGED' | 'REJECTED';
export type Kind = 'CHAPTER' | 'TOPIC' | 'SUBTOPIC' | 'GROUP';

export interface ReviewRow {
  key: string;
  subjectKey: string;
  parentKey: string | null;
  editedParentKey: string | null;
  kind: Kind;
  proposedTitle: string;
  editedTitle: string | null;
  sortOrder: number;
  decision: Decision;
  mergedIntoKey: string | null;
  staleSince: Date | string | null;
  flags: { code: string; detail?: string }[];
}

export const effectiveParent = (r: ReviewRow) => (r.editedParentKey !== null ? (r.editedParentKey === '' ? null : r.editedParentKey) : r.parentKey);
export const effectiveTitle = (r: ReviewRow) => r.editedTitle ?? r.proposedTitle;
export const isVisible = (r: ReviewRow) => r.mergedIntoKey === null && !r.staleSince;
export const isKept = (r: ReviewRow) => isVisible(r) && (r.decision === 'APPROVED' || r.decision === 'FLAGGED');

/** Marker stored in editedParentKey meaning "moved to top level". */
export const TOP_LEVEL = '';

export interface TreeIndex<R extends ReviewRow> {
  byKey: Map<string, R>;
  children: Map<string | null, R[]>; // null = top level
}

export function indexTree<R extends ReviewRow>(rows: R[]): TreeIndex<R> {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const children = new Map<string | null, R[]>();
  for (const r of rows) {
    if (!isVisible(r)) continue;
    let p = effectiveParent(r);
    if (p !== null && !byKey.has(p)) p = null;
    (children.get(p) ?? children.set(p, []).get(p)!).push(r);
  }
  for (const list of children.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
  return { byKey, children };
}

/** Depth-first order with depth, starting from the top level (or a given root). */
export function flatten<R extends ReviewRow>(idx: TreeIndex<R>, rootKey: string | null = null): { row: R; depth: number }[] {
  const out: { row: R; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const r of idx.children.get(parent) ?? []) {
      out.push({ row: r, depth });
      walk(r.key, depth + 1);
    }
  };
  if (rootKey === null) walk(null, 0);
  else {
    const root = idx.byKey.get(rootKey);
    if (root) {
      out.push({ row: root, depth: 0 });
      walk(rootKey, 1);
    }
  }
  return out;
}

export function descendants<R extends ReviewRow>(idx: TreeIndex<R>, key: string): R[] {
  const out: R[] = [];
  const walk = (k: string) => {
    for (const c of idx.children.get(k) ?? []) {
      out.push(c);
      walk(c.key);
    }
  };
  walk(key);
  return out;
}

export function siblings<R extends ReviewRow>(idx: TreeIndex<R>, r: R): R[] {
  let p = effectiveParent(r);
  if (p !== null && !idx.byKey.has(p)) p = null;
  return idx.children.get(p) ?? [];
}

/** Kind written to the syllabus: groups stay groups, otherwise by depth. */
export function kindForDepth(row: ReviewRow, depth: number): Kind {
  if (row.kind === 'GROUP') return 'GROUP';
  return depth === 0 ? 'CHAPTER' : depth === 1 ? 'TOPIC' : 'SUBTOPIC';
}

export interface FinaliseProblem {
  key: string;
  title: string;
  problem: string;
}

/** Everything that would stop a clean finalise. */
export function finaliseProblems<R extends ReviewRow>(rows: R[]): FinaliseProblem[] {
  const idx = indexTree(rows);
  const problems: FinaliseProblem[] = [];
  for (const r of rows) {
    if (!isVisible(r)) continue;
    if (r.decision === 'PENDING') problems.push({ key: r.key, title: effectiveTitle(r), problem: 'Not reviewed yet' });
    if (isKept(r)) {
      const p = effectiveParent(r);
      const parent = p !== null ? idx.byKey.get(p) : undefined;
      if (p !== null && (!parent || !isKept(parent))) problems.push({ key: r.key, title: effectiveTitle(r), problem: 'Kept, but its parent is rejected or missing' });
      if (!effectiveTitle(r).trim()) problems.push({ key: r.key, title: '(empty)', problem: 'Empty title' });
    }
  }
  return problems;
}

/** Order used for new rows created by "split": evenly between this row and the next one. */
export function splitOrders(thisOrder: number, allOrders: number[], count: number): number[] {
  const next = allOrders.filter((o) => o > thisOrder).sort((a, b) => a - b)[0] ?? thisOrder + 1;
  const step = (next - thisOrder) / (count + 1);
  return Array.from({ length: count }, (_, i) => thisOrder + step * (i + 1));
}
