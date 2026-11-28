/**
 * Loads the live syllabus once and derives everything the screens need:
 * effective papers (inherited), checklist state, completion per leaf, and
 * weighted coverage for any scope with a full drill-down.
 */
import {
  computeCoverage,
  displayStatus,
  effectivePapers,
  stagesOfPapers,
  topicCompletion,
  type ChecklistEntry,
  type CoverageNode,
  type CoverageResult,
  type ItemScope,
  type LeafState,
  type TopicCompletion,
} from '@upsc/core';
import type { PrismaClient } from '@upsc/db';

export interface ChecklistView {
  /** Template item id, or the custom row id (prefixed "c:") */
  id: string;
  label: string;
  mandatory: boolean;
  appliesTo: ItemScope;
  applies: boolean;
  done: boolean;
  doneAt: string | null;
  custom: boolean;
  hidden: boolean;
}

export type Snapshot = Awaited<ReturnType<typeof loadSnapshot>>;

export async function loadSnapshot(prisma: PrismaClient) {
  const [subjects, nodes, links, equivalences, progress, topicItems, template, papers] = await Promise.all([
    prisma.subject.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: 'asc' }, include: { paperLinks: { include: { paper: true } } } }),
    prisma.syllabusNode.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, parentId: true, subjectId: true, kind: true, title: true, originalTitle: true, description: true, notes: true, priority: true, difficulty: true, sortOrder: true, sourceKind: true, sourceFile: true, sourcePage: true, sourceRef: true, sourceText: true, reviewStatus: true, weight: true },
    }),
    prisma.topicStageLink.findMany({ include: { paper: true } }),
    prisma.nodeEquivalence.findMany(),
    prisma.topicProgress.findMany(),
    prisma.topicChecklistItem.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.checklistTemplate.findFirst({ where: { isDefault: true }, include: { items: { where: { retiredAt: null }, orderBy: { sortOrder: 'asc' } } } }),
    prisma.paper.findMany({ where: { stage: { cycle: { isActive: true } } }, orderBy: [{ stage: { kind: 'asc' } }, { sortOrder: 'asc' }], include: { stage: true } }),
  ]);

  const subjectKeyById = new Map(subjects.map((s) => [s.id, s.key]));
  const liveIds = new Set(nodes.map((n) => n.id));
  const treeNodes = nodes
    .filter((n) => subjectKeyById.has(n.subjectId))
    .map((n) => ({ ...n, parentId: n.parentId && liveIds.has(n.parentId) ? n.parentId : null, subjectKey: subjectKeyById.get(n.subjectId)! }));
  const nodeById = new Map(treeNodes.map((n) => [n.id, n]));
  const childrenOf = new Map<string | null, typeof treeNodes>();
  for (const n of treeNodes) (childrenOf.get(n.parentId) ?? childrenOf.set(n.parentId, []).get(n.parentId)!).push(n);
  const isLeaf = (id: string) => !(childrenOf.get(id)?.length);

  const subjectPapers = Object.fromEntries(subjects.map((s) => [s.key, s.paperLinks.map((l) => l.paper.code)]));
  const papersByNode = effectivePapers(
    treeNodes,
    subjectPapers,
    links.filter((l) => liveIds.has(l.nodeId)).map((l) => ({ nodeId: l.nodeId, paper: l.paper.code, excluded: l.excluded })),
  );

  const progressByNode = new Map(progress.map((p) => [p.nodeId, p]));
  const itemsByNode = new Map<string, typeof topicItems>();
  for (const it of topicItems) (itemsByNode.get(it.nodeId) ?? itemsByNode.set(it.nodeId, []).get(it.nodeId)!).push(it);
  const groupOf = new Map(equivalences.filter((e) => liveIds.has(e.nodeId)).map((e) => [e.nodeId, e.groupId]));
  const templateItems = template?.items ?? [];

  /** Effective checklist for a topic: template items (unless hidden) + your own items. */
  const checklistOf = (nodeId: string): ChecklistView[] => {
    const stages = stagesOfPapers(papersByNode.get(nodeId) ?? []);
    const rows = itemsByNode.get(nodeId) ?? [];
    const out: ChecklistView[] = [];
    for (const t of templateItems) {
      const r = rows.find((x) => x.templateItemId === t.id);
      out.push({
        id: t.id,
        label: t.label,
        mandatory: t.mandatory,
        appliesTo: t.appliesTo,
        applies: t.appliesTo === 'ALL' || stages.has(t.appliesTo),
        done: !!r?.doneAt && !r.hidden,
        doneAt: r?.doneAt?.toISOString() ?? null,
        custom: false,
        hidden: r?.hidden ?? false,
      });
    }
    for (const r of rows.filter((x) => x.templateItemId === null)) {
      out.push({
        id: `c:${r.id}`,
        label: r.label,
        mandatory: r.mandatory,
        appliesTo: r.appliesTo,
        applies: r.appliesTo === 'ALL' || stages.has(r.appliesTo),
        done: !!r.doneAt,
        doneAt: r.doneAt?.toISOString() ?? null,
        custom: true,
        hidden: false,
      });
    }
    return out;
  };

  const completionCache = new Map<string, TopicCompletion>();
  const completionOf = (nodeId: string): TopicCompletion => {
    const cached = completionCache.get(nodeId);
    if (cached) return cached;
    const entries: ChecklistEntry[] = checklistOf(nodeId)
      .filter((c) => !c.hidden)
      .map((c) => ({ mandatory: c.mandatory, appliesTo: c.appliesTo, done: c.done }));
    const p = progressByNode.get(nodeId);
    const r = topicCompletion(entries, stagesOfPapers(papersByNode.get(nodeId) ?? []), p?.manualComplete ?? null);
    completionCache.set(nodeId, r);
    return r;
  };

  const leafState = new Map<string, LeafState>();
  for (const n of treeNodes) {
    if (!isLeaf(n.id)) continue;
    const c = completionOf(n.id);
    leafState.set(n.id, { complete: c.complete, fraction: c.fraction });
  }

  const coverageNodes: CoverageNode[] = treeNodes.map((n) => ({ id: n.id, parentId: n.parentId, subjectKey: n.subjectKey, weight: n.weight === null ? null : Number(n.weight), order: n.sortOrder }));
  const subjectWeights = Object.fromEntries(subjects.map((s) => [s.key, s.weight === null ? null : Number(s.weight)]));
  const optionalSubjects = new Set(subjects.filter((s) => s.isOptional).map((s) => s.key));

  return {
    subjects,
    papers,
    nodes: treeNodes,
    nodeById,
    childrenOf,
    isLeaf,
    papersByNode,
    subjectPapers,
    links,
    groupOf,
    progressByNode,
    templateItems,
    checklistOf,
    completionOf,
    statusOf: (nodeId: string) => displayStatus(completionOf(nodeId).derivedStatus, progressByNode.get(nodeId)?.manualStatus ?? null),
    coverage: (scope: CoverageScope = {}): CoverageResult =>
      computeCoverage({
        nodes: coverageNodes,
        subjectWeights,
        leafState,
        groups: groupOf,
        inScope: (id) => {
          const n = nodeById.get(id);
          if (!n) return false;
          if (scope.subjectKey && n.subjectKey !== scope.subjectKey) return false;
          if (scope.rootId && !isUnder(id, scope.rootId)) return false;
          const ps = papersByNode.get(id) ?? new Set<string>();
          if (scope.paperCode && !ps.has(scope.paperCode)) return false;
          if (scope.stage && !stagesOfPapers(ps).has(scope.stage)) return false;
          return true;
        },
        // GS topics represent a linked pair ahead of History Optional ones.
        preferRepresentative: (a, b) => Number(optionalSubjects.has(a.subjectKey)) - Number(optionalSubjects.has(b.subjectKey)) || a.order - b.order,
      }),
  };

  function isUnder(id: string, rootId: string): boolean {
    for (let cur = nodeById.get(id); cur; cur = cur.parentId ? nodeById.get(cur.parentId) : undefined) {
      if (cur.id === rootId) return true;
    }
    return false;
  }
}

export interface CoverageScope {
  subjectKey?: string;
  rootId?: string;
  paperCode?: string;
  stage?: 'PRELIMS' | 'MAINS';
}

/** Path of titles from the subject root down to a node. */
export function pathOf(s: Snapshot, id: string): string[] {
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  const out: string[] = [];
  for (let cur = byId.get(id); cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) out.unshift(cur.title);
  return out;
}
