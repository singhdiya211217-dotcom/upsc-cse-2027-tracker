/**
 * Weighted syllabus coverage (master spec §16, DECISIONS D-046, D-047).
 *
 *   coverage = Σ(effective leaf weight × completion) / Σ(effective leaf weight) × 100
 *
 * - The completion unit is a leaf topic (a live node without live children).
 * - Weights are normalised within each parent. A node without its own weight
 *   defaults to the number of in-scope leaves under it, so with no custom
 *   weights every leaf counts equally (D-046). Subjects are weighted the same way.
 * - Linked topics (an equivalence group) count once per scope: one
 *   representative carries the weight and is complete if ANY member is (D-047).
 * - Primary metric uses binary completion; partial progress uses the checklist
 *   fraction. Empty scopes return "no-data", never 0 %.
 */
import { percent, type MetricValue } from './metrics.js';

export interface CoverageNode {
  id: string;
  parentId: string | null;
  subjectKey: string;
  /** null = default (in-scope leaf count) */
  weight: number | null;
  order: number;
}

export interface LeafState {
  complete: boolean;
  fraction: number | null;
}

export interface CoverageInput {
  nodes: CoverageNode[];
  subjectWeights: Record<string, number | null>;
  leafState: Map<string, LeafState>;
  /** node id → equivalence group id */
  groups: Map<string, string>;
  /** Keep only these leaves (e.g. a paper or stage filter); undefined = all leaves */
  inScope?: (leafId: string) => boolean;
  /** Prefer this member as a group's representative (e.g. GS over Optional) */
  preferRepresentative?: (a: CoverageNode, b: CoverageNode) => number;
}

export interface CoverageRow {
  id: string;
  subjectKey: string;
  /** Share of the total weight, 0–1 */
  share: number;
  complete: boolean;
  fraction: number | null;
  /** Other linked topics folded into this row */
  linkedIds: string[];
}

export interface CoverageResult {
  completion: MetricValue;
  partial: MetricValue;
  leafCount: number;
  completeCount: number;
  /** Numerator and denominator in weight units (shares sum to 1) */
  completeWeight: number;
  rows: CoverageRow[];
}

export function computeCoverage(input: CoverageInput): CoverageResult {
  const { nodes, subjectWeights, leafState, groups } = input;
  const children = new Map<string | null, CoverageNode[]>();
  for (const n of nodes) (children.get(n.parentId) ?? children.set(n.parentId, []).get(n.parentId)!).push(n);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isLeaf = (n: CoverageNode) => !(children.get(n.id)?.length);
  let leaves = nodes.filter(isLeaf).filter((l) => (input.inScope ? input.inScope(l.id) : true));

  // ── Fold equivalence groups: one representative per group in this scope ──
  const linkedInto = new Map<string, string[]>();
  const repOf = new Map<string, CoverageNode>();
  const groupMembers = new Map<string, CoverageNode[]>();
  for (const l of leaves) {
    const g = groups.get(l.id);
    if (g) (groupMembers.get(g) ?? groupMembers.set(g, []).get(g)!).push(l);
  }
  const dropped = new Set<string>();
  for (const members of groupMembers.values()) {
    if (members.length < 2) continue;
    const sorted = [...members].sort(input.preferRepresentative ?? ((a, b) => a.order - b.order));
    const rep = sorted[0]!;
    linkedInto.set(rep.id, sorted.slice(1).map((m) => m.id));
    for (const m of sorted.slice(1)) {
      dropped.add(m.id);
      repOf.set(m.id, rep);
    }
  }
  leaves = leaves.filter((l) => !dropped.has(l.id));
  const scoped = new Set(leaves.map((l) => l.id));

  // ── In-scope leaf counts per node (for default weights) ──
  const leafCount = new Map<string, number>();
  const countUnder = (n: CoverageNode): number => {
    const cached = leafCount.get(n.id);
    if (cached !== undefined) return cached;
    const kids = children.get(n.id) ?? [];
    const c = kids.length ? kids.reduce((a, k) => a + countUnder(k), 0) : scoped.has(n.id) ? 1 : 0;
    leafCount.set(n.id, c);
    return c;
  };
  for (const n of nodes) countUnder(n);

  const weightOf = (n: CoverageNode) => (countUnder(n) === 0 ? 0 : n.weight ?? countUnder(n));

  // ── Subject shares ──
  const subjectLeafCount = new Map<string, number>();
  for (const l of leaves) subjectLeafCount.set(l.subjectKey, (subjectLeafCount.get(l.subjectKey) ?? 0) + 1);
  const subjectW = (s: string) => ((subjectLeafCount.get(s) ?? 0) === 0 ? 0 : subjectWeights[s] ?? subjectLeafCount.get(s)!);
  const subjectTotal = [...subjectLeafCount.keys()].reduce((a, s) => a + subjectW(s), 0);

  // ── Effective share of each leaf = product of normalised weights down the path ──
  const shareOf = (leaf: CoverageNode): number => {
    let share = subjectTotal ? subjectW(leaf.subjectKey) / subjectTotal : 0;
    const path: CoverageNode[] = [];
    for (let cur: CoverageNode | undefined = leaf; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) path.unshift(cur);
    for (const n of path) {
      const sibs = (children.get(n.parentId) ?? []).filter((s) => s.subjectKey === n.subjectKey);
      const total = sibs.reduce((a, s) => a + weightOf(s), 0);
      share *= total ? weightOf(n) / total : 0;
    }
    return share;
  };

  const rows: CoverageRow[] = leaves.map((l) => {
    const members = [l.id, ...(linkedInto.get(l.id) ?? [])];
    const states = members.map((id) => leafState.get(id) ?? { complete: false, fraction: null });
    const complete = states.some((s) => s.complete);
    const fractions = states.map((s) => s.fraction).filter((f): f is number => f !== null);
    return {
      id: l.id,
      subjectKey: l.subjectKey,
      share: shareOf(l),
      complete,
      fraction: fractions.length ? Math.max(...fractions) : null,
      linkedIds: linkedInto.get(l.id) ?? [],
    };
  });

  const totalShare = rows.reduce((a, r) => a + r.share, 0);
  const completeWeight = rows.reduce((a, r) => a + (r.complete ? r.share : 0), 0);
  const partialWeight = rows.reduce((a, r) => a + r.share * (r.complete ? 1 : r.fraction ?? 0), 0);
  // Shares sum to 1 unless every in-scope weight is zero.
  return {
    completion: percent(completeWeight, totalShare, 'No topics in this scope yet'),
    partial: percent(partialWeight, totalShare, 'No topics in this scope yet'),
    leafCount: rows.length,
    completeCount: rows.filter((r) => r.complete).length,
    completeWeight,
    rows,
  };
}

/**
 * Effective papers for every node with inheritance (D-043): start from the
 * subject defaults, then walk down applying each node's added and excluded papers.
 */
export function effectivePapers(
  nodes: { id: string; parentId: string | null; subjectKey: string }[],
  subjectPapers: Record<string, string[]>,
  links: { nodeId: string; paper: string; excluded: boolean }[],
): Map<string, Set<string>> {
  const byParent = new Map<string | null, typeof nodes>();
  for (const n of nodes) (byParent.get(n.parentId) ?? byParent.set(n.parentId, []).get(n.parentId)!).push(n);
  const linkMap = new Map<string, { add: string[]; remove: string[] }>();
  for (const l of links) {
    const e = linkMap.get(l.nodeId) ?? linkMap.set(l.nodeId, { add: [], remove: [] }).get(l.nodeId)!;
    (l.excluded ? e.remove : e.add).push(l.paper);
  }
  const out = new Map<string, Set<string>>();
  const walk = (parent: string | null, inherited: Set<string> | null) => {
    for (const n of byParent.get(parent) ?? []) {
      const base = new Set(inherited ?? subjectPapers[n.subjectKey] ?? []);
      const e = linkMap.get(n.id);
      if (e) {
        for (const p of e.remove) base.delete(p);
        for (const p of e.add) base.add(p);
      }
      out.set(n.id, base);
      walk(n.id, base);
    }
  };
  walk(null, null);
  return out;
}
