/**
 * Syllabus editing (Phase 2B). Node ids never change, so progress, links and
 * history stay attached through renames and moves. Every change is audited.
 */
import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@upsc/db';

export class EditorError extends Error {}

type Tx = Prisma.TransactionClient;
type NodeKind = 'CHAPTER' | 'TOPIC' | 'SUBTOPIC' | 'GROUP';

const kindForDepth = (current: NodeKind, depth: number): NodeKind => (current === 'GROUP' ? 'GROUP' : depth === 0 ? 'CHAPTER' : depth === 1 ? 'TOPIC' : 'SUBTOPIC');

async function audit(tx: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>, reason?: string | null) {
  await tx.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue, reason: reason ?? null } });
}

async function liveNode(tx: Tx, id: string) {
  const n = await tx.syllabusNode.findUnique({ where: { id } });
  if (!n || n.deletedAt) throw new EditorError('Topic not found (it may have been deleted).');
  return n;
}

async function subjectId(tx: Tx, key: string) {
  const s = await tx.subject.findUnique({ where: { key } });
  if (!s || s.deletedAt) throw new EditorError('Unknown subject.');
  return s.id;
}

async function depthOf(tx: Tx, parentId: string | null): Promise<number> {
  let d = 0;
  for (let p = parentId; p; d++) {
    const n = await tx.syllabusNode.findUnique({ where: { id: p }, select: { parentId: true } });
    p = n?.parentId ?? null;
  }
  return d;
}

async function descendantIds(tx: Tx, id: string, includeDeleted = false): Promise<string[]> {
  const out: string[] = [];
  let frontier = [id];
  while (frontier.length) {
    const kids = await tx.syllabusNode.findMany({ where: { parentId: { in: frontier }, ...(includeDeleted ? {} : { deletedAt: null }) }, select: { id: true } });
    frontier = kids.map((k) => k.id);
    out.push(...frontier);
  }
  return out;
}

/** Re-number siblings 0..n so positions stay clean. */
async function renumber(tx: Tx, subjectIdValue: string, parentId: string | null, orderedIds: string[]) {
  for (const [i, id] of orderedIds.entries()) await tx.syllabusNode.update({ where: { id }, data: { sortOrder: i } });
  void subjectIdValue;
}

async function siblingIds(tx: Tx, subjectIdValue: string, parentId: string | null, excludeId?: string) {
  const sibs = await tx.syllabusNode.findMany({ where: { subjectId: subjectIdValue, parentId, deletedAt: null, ...(excludeId ? { NOT: { id: excludeId } } : {}) }, orderBy: { sortOrder: 'asc' }, select: { id: true } });
  return sibs.map((s) => s.id);
}

/** Fix kinds for a moved subtree based on its new depth. */
async function refreshKinds(tx: Tx, rootId: string, depth: number) {
  const walk = async (id: string, d: number) => {
    const n = await tx.syllabusNode.findUnique({ where: { id }, select: { kind: true } });
    if (!n) return;
    const k = kindForDepth(n.kind as NodeKind, d);
    if (k !== n.kind) await tx.syllabusNode.update({ where: { id }, data: { kind: k } });
    const kids = await tx.syllabusNode.findMany({ where: { parentId: id, deletedAt: null }, select: { id: true } });
    for (const c of kids) await walk(c.id, d + 1);
  };
  await walk(rootId, depth);
}

const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });

// ───────────────────────── Tree ─────────────────────────

export function createNode(prisma: PrismaClient, input: { subjectKey: string; parentId: string | null; title: string; index?: number; asGroup?: boolean }) {
  return tx(prisma, async (t) => {
    const sid = await subjectId(t, input.subjectKey);
    if (input.parentId) {
      const p = await liveNode(t, input.parentId);
      if (p.subjectId !== sid) throw new EditorError('Parent belongs to another subject.');
    }
    const title = input.title.trim();
    if (!title) throw new EditorError('Title cannot be empty.');
    const depth = await depthOf(t, input.parentId);
    const node = await t.syllabusNode.create({
      data: { subjectId: sid, parentId: input.parentId, title, kind: input.asGroup ? 'GROUP' : kindForDepth('TOPIC', depth), sourceKind: 'USER', sortOrder: 0, reviewStatus: 'APPROVED' },
    });
    const sibs = await siblingIds(t, sid, input.parentId, node.id);
    const at = Math.max(0, Math.min(input.index ?? sibs.length, sibs.length));
    sibs.splice(at, 0, node.id);
    await renumber(t, sid, input.parentId, sibs);
    await audit(t, 'SyllabusNode', node.id, 'node-create', { title, parentId: input.parentId, subject: input.subjectKey });
    return { id: node.id };
  });
}

export function updateNode(
  prisma: PrismaClient,
  input: { id: string; title?: string; description?: string | null; notes?: string | null; priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null; difficulty?: number | null },
) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.id);
    const data: Prisma.SyllabusNodeUpdateInput = {};
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) throw new EditorError('Title cannot be empty.');
      if (title !== n.title) {
        data.title = title;
        // Keep the source wording the first time an imported title is changed.
        if (!n.originalTitle && n.sourceKind !== 'USER') data.originalTitle = n.title;
        before.title = n.title;
        after.title = title;
      }
    }
    for (const k of ['description', 'notes', 'priority', 'difficulty'] as const) {
      if (input[k] !== undefined && input[k] !== n[k]) {
        (data as Record<string, unknown>)[k] = input[k];
        before[k] = k === 'notes' ? '(note)' : n[k];
        after[k] = k === 'notes' ? '(note)' : input[k];
      }
    }
    if (!Object.keys(after).length) return { ok: true };
    await t.syllabusNode.update({ where: { id: n.id }, data });
    const changes = Object.fromEntries(Object.keys(after).map((k) => [k, { from: before[k] ?? null, to: after[k] }]));
    await audit(t, 'SyllabusNode', n.id, 'node-update', changes);
    return { ok: true };
  });
}

/** Move under a new parent (null = top level) at a position; optionally into another subject. */
export function moveNode(prisma: PrismaClient, input: { id: string; parentId: string | null; index: number; subjectKey?: string }) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.id);
    const targetSid = input.subjectKey ? await subjectId(t, input.subjectKey) : n.subjectId;
    if (input.parentId) {
      const p = await liveNode(t, input.parentId);
      if (p.subjectId !== targetSid) throw new EditorError('The new parent is in a different subject.');
      if (p.id === n.id || (await descendantIds(t, n.id)).includes(p.id)) throw new EditorError('A topic cannot be moved inside itself.');
    }
    const oldParent = n.parentId;
    const oldSid = n.subjectId;
    if (targetSid !== oldSid) {
      const ids = [n.id, ...(await descendantIds(t, n.id, true))];
      await t.syllabusNode.updateMany({ where: { id: { in: ids } }, data: { subjectId: targetSid } });
    }
    await t.syllabusNode.update({ where: { id: n.id }, data: { parentId: input.parentId } });
    if (oldParent !== input.parentId || oldSid !== targetSid) await renumber(t, oldSid, oldParent, await siblingIds(t, oldSid, oldParent, n.id));
    const sibs = await siblingIds(t, targetSid, input.parentId, n.id);
    const at = Math.max(0, Math.min(input.index, sibs.length));
    sibs.splice(at, 0, n.id);
    await renumber(t, targetSid, input.parentId, sibs);
    await refreshKinds(t, n.id, await depthOf(t, input.parentId));
    await audit(t, 'SyllabusNode', n.id, 'node-move', { parentId: { from: oldParent, to: input.parentId }, index: at, ...(targetSid !== oldSid ? { subject: { from: oldSid, to: targetSid } } : {}) });
    return { ok: true };
  });
}

/** Soft delete a topic and everything under it (recoverable from Trash; progress is kept). */
export function deleteNode(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, id);
    const ids = [n.id, ...(await descendantIds(t, n.id))];
    const at = new Date();
    await t.syllabusNode.updateMany({ where: { id: { in: ids } }, data: { deletedAt: at } });
    await audit(t, 'SyllabusNode', n.id, 'node-delete', { title: n.title, nodes: ids.length });
    return { deleted: ids.length };
  });
}

export function restoreNode(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const n = await t.syllabusNode.findUnique({ where: { id } });
    if (!n?.deletedAt) throw new EditorError('This topic is not in the Trash.');
    if (n.parentId) {
      const p = await t.syllabusNode.findUnique({ where: { id: n.parentId } });
      if (p?.deletedAt) throw new EditorError(`Restore its parent “${p.title}” first.`);
    }
    // Restore the subtree that was deleted together with it.
    const ids = [n.id, ...(await descendantIds(t, n.id, true))];
    await t.syllabusNode.updateMany({ where: { id: { in: ids }, deletedAt: n.deletedAt }, data: { deletedAt: null } });
    const sibs = await siblingIds(t, n.subjectId, n.parentId, n.id);
    await renumber(t, n.subjectId, n.parentId, [...sibs, n.id]);
    await audit(t, 'SyllabusNode', n.id, 'node-restore', { title: n.title });
    return { ok: true };
  });
}

export async function trash(prisma: PrismaClient) {
  const deleted = await prisma.syllabusNode.findMany({ where: { deletedAt: { not: null } }, orderBy: { deletedAt: 'desc' }, include: { subject: true } });
  const deletedIds = new Set(deleted.map((d) => d.id));
  // Show only the top of each deleted subtree.
  return deleted
    .filter((d) => !d.parentId || !deletedIds.has(d.parentId))
    .map((d) => ({ id: d.id, title: d.title, subject: d.subject.name, deletedAt: d.deletedAt!.toISOString() }));
}

// ───────────────────────── Mapping (D-043) ─────────────────────────

async function paperId(t: Tx, code: string) {
  const p = await t.paper.findFirst({ where: { code, stage: { cycle: { isActive: true } } } });
  if (!p) throw new EditorError(`Unknown paper ${code}.`);
  return p.id;
}

export function setSubjectPapers(prisma: PrismaClient, subjectKey: string, codes: string[]) {
  return tx(prisma, async (t) => {
    const sid = await subjectId(t, subjectKey);
    const before = await t.subjectPaperLink.findMany({ where: { subjectId: sid }, include: { paper: true } });
    await t.subjectPaperLink.deleteMany({ where: { subjectId: sid } });
    for (const c of [...new Set(codes)]) await t.subjectPaperLink.create({ data: { subjectId: sid, paperId: await paperId(t, c) } });
    await audit(t, 'Subject', sid, 'subject-papers', { papers: { from: before.map((b) => b.paper.code), to: codes } });
    return { ok: true };
  });
}

/** add = map here (and below); exclude = opt out here (and below); inherit = remove any override here. */
export function setNodePaper(prisma: PrismaClient, nodeId: string, code: string, mode: 'add' | 'exclude' | 'inherit') {
  return tx(prisma, async (t) => {
    await liveNode(t, nodeId);
    const pid = await paperId(t, code);
    const existing = await t.topicStageLink.findUnique({ where: { nodeId_paperId: { nodeId, paperId: pid } } });
    if (mode === 'inherit') {
      if (existing) await t.topicStageLink.delete({ where: { id: existing.id } });
    } else if (existing) await t.topicStageLink.update({ where: { id: existing.id }, data: { excluded: mode === 'exclude' } });
    else await t.topicStageLink.create({ data: { nodeId, paperId: pid, excluded: mode === 'exclude' } });
    await audit(t, 'SyllabusNode', nodeId, 'node-paper', { paper: code, mode });
    return { ok: true };
  });
}

// ───────────────────────── Equivalence links (D-016, D-047) ─────────────────────────

export function linkTopics(prisma: PrismaClient, ids: string[]) {
  return tx(prisma, async (t) => {
    const uniq = [...new Set(ids)];
    if (uniq.length < 2) throw new EditorError('Choose at least two topics to link.');
    for (const id of uniq) await liveNode(t, id);
    const existing = await t.nodeEquivalence.findMany({ where: { nodeId: { in: uniq } } });
    const groupIds = [...new Set(existing.map((e) => e.groupId))];
    const groupId = groupIds[0] ?? randomUUID();
    // Merge any existing groups into one.
    if (groupIds.length > 1) await t.nodeEquivalence.updateMany({ where: { groupId: { in: groupIds } }, data: { groupId } });
    for (const id of uniq) if (!existing.some((e) => e.nodeId === id)) await t.nodeEquivalence.create({ data: { nodeId: id, groupId } });
    await audit(t, 'NodeEquivalence', groupId, 'topics-link', { nodes: uniq });
    return { groupId };
  });
}

export function unlinkTopic(prisma: PrismaClient, nodeId: string) {
  return tx(prisma, async (t) => {
    const e = await t.nodeEquivalence.findUnique({ where: { nodeId } });
    if (!e) return { ok: true };
    await t.nodeEquivalence.delete({ where: { nodeId } });
    // A group of one is no longer a link.
    const rest = await t.nodeEquivalence.findMany({ where: { groupId: e.groupId } });
    if (rest.length === 1) await t.nodeEquivalence.delete({ where: { id: rest[0]!.id } });
    await audit(t, 'NodeEquivalence', e.groupId, 'topics-unlink', { node: nodeId });
    return { ok: true };
  });
}

// ───────────────────────── Weights (D-046) ─────────────────────────

export function setWeight(prisma: PrismaClient, input: { target: 'subject' | 'node'; id: string; weight: number | null }) {
  return tx(prisma, async (t) => {
    if (input.weight !== null && (!Number.isFinite(input.weight) || input.weight < 0 || input.weight > 1e6)) throw new EditorError('Weight must be 0 or more.');
    if (input.target === 'subject') {
      const s = await t.subject.findUnique({ where: { key: input.id } });
      if (!s) throw new EditorError('Unknown subject.');
      await t.subject.update({ where: { id: s.id }, data: { weight: input.weight } });
      await audit(t, 'Subject', s.id, 'weight', { weight: { from: s.weight === null ? null : Number(s.weight), to: input.weight } });
    } else {
      const n = await liveNode(t, input.id);
      await t.syllabusNode.update({ where: { id: n.id }, data: { weight: input.weight } });
      await audit(t, 'SyllabusNode', n.id, 'weight', { weight: { from: n.weight === null ? null : Number(n.weight), to: input.weight } });
    }
    return { ok: true };
  });
}

// ───────────────────────── Checklist template ─────────────────────────

async function defaultTemplate(t: Tx) {
  const tpl = await t.checklistTemplate.findFirst({ where: { isDefault: true } });
  if (!tpl) throw new EditorError('No default checklist template.');
  return tpl;
}

export function upsertTemplateItem(prisma: PrismaClient, input: { id?: string; label: string; mandatory: boolean; appliesTo: 'ALL' | 'PRELIMS' | 'MAINS' }) {
  return tx(prisma, async (t) => {
    const tpl = await defaultTemplate(t);
    const label = input.label.trim();
    if (!label) throw new EditorError('Label cannot be empty.');
    if (input.id) {
      const before = await t.checklistTemplateItem.findUnique({ where: { id: input.id } });
      if (!before || before.templateId !== tpl.id) throw new EditorError('Checklist item not found.');
      await t.checklistTemplateItem.update({ where: { id: input.id }, data: { label, mandatory: input.mandatory, appliesTo: input.appliesTo } });
      await audit(t, 'ChecklistTemplateItem', input.id, 'checklist-item-update', { label: { from: before.label, to: label }, mandatory: { from: before.mandatory, to: input.mandatory }, appliesTo: { from: before.appliesTo, to: input.appliesTo } });
      return { id: input.id };
    }
    const count = await t.checklistTemplateItem.count({ where: { templateId: tpl.id } });
    const created = await t.checklistTemplateItem.create({ data: { templateId: tpl.id, label, mandatory: input.mandatory, appliesTo: input.appliesTo, sortOrder: count } });
    await audit(t, 'ChecklistTemplateItem', created.id, 'checklist-item-create', { label, mandatory: input.mandatory, appliesTo: input.appliesTo });
    return { id: created.id };
  });
}

/** Retire (not delete) a template item: it disappears from topics, past ticks stay in history. */
export function retireTemplateItem(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const item = await t.checklistTemplateItem.findUnique({ where: { id } });
    if (!item) throw new EditorError('Checklist item not found.');
    await t.checklistTemplateItem.update({ where: { id }, data: { retiredAt: new Date() } });
    await audit(t, 'ChecklistTemplateItem', id, 'checklist-item-retire', { label: item.label });
    return { ok: true };
  });
}

export function reorderTemplateItems(prisma: PrismaClient, ids: string[]) {
  return tx(prisma, async (t) => {
    for (const [i, id] of ids.entries()) await t.checklistTemplateItem.update({ where: { id }, data: { sortOrder: i } });
    return { ok: true };
  });
}

// ───────────────────────── Topic checklist, status, override ─────────────────────────

export function tick(prisma: PrismaClient, input: { nodeId: string; itemId: string; done: boolean }) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.nodeId);
    const doneAt = input.done ? new Date() : null;
    if (input.itemId.startsWith('c:')) {
      const row = await t.topicChecklistItem.findUnique({ where: { id: input.itemId.slice(2) } });
      if (!row || row.nodeId !== n.id) throw new EditorError('Checklist item not found.');
      await t.topicChecklistItem.update({ where: { id: row.id }, data: { doneAt } });
    } else {
      const tItem = await t.checklistTemplateItem.findUnique({ where: { id: input.itemId } });
      if (!tItem || tItem.retiredAt) throw new EditorError('Checklist item not found.');
      await t.topicChecklistItem.upsert({
        where: { nodeId_templateItemId: { nodeId: n.id, templateItemId: tItem.id } },
        update: { doneAt },
        create: { nodeId: n.id, templateItemId: tItem.id, label: tItem.label, mandatory: tItem.mandatory, appliesTo: tItem.appliesTo, doneAt },
      });
    }
    if (input.done) {
      const p = await t.topicProgress.findUnique({ where: { nodeId: n.id } });
      if (!p) await t.topicProgress.create({ data: { nodeId: n.id, firstStudiedAt: doneAt } });
      else if (!p.firstStudiedAt) await t.topicProgress.update({ where: { id: p.id }, data: { firstStudiedAt: doneAt } });
    }
    await audit(t, 'SyllabusNode', n.id, 'checklist-tick', { item: input.itemId, done: input.done });
    return { ok: true };
  });
}

export function addTopicItem(prisma: PrismaClient, input: { nodeId: string; label: string; mandatory: boolean; appliesTo: 'ALL' | 'PRELIMS' | 'MAINS' }) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.nodeId);
    const label = input.label.trim();
    if (!label) throw new EditorError('Label cannot be empty.');
    const row = await t.topicChecklistItem.create({ data: { nodeId: n.id, templateItemId: null, label, mandatory: input.mandatory, appliesTo: input.appliesTo, sortOrder: 100 } });
    await audit(t, 'SyllabusNode', n.id, 'checklist-add', { label, mandatory: input.mandatory, appliesTo: input.appliesTo });
    return { id: `c:${row.id}` };
  });
}

/** Switch a template item off/on for one topic, or remove one of your own items. */
export function setTopicItemHidden(prisma: PrismaClient, input: { nodeId: string; itemId: string; hidden: boolean }) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.nodeId);
    if (input.itemId.startsWith('c:')) {
      const row = await t.topicChecklistItem.findUnique({ where: { id: input.itemId.slice(2) } });
      if (!row || row.nodeId !== n.id) throw new EditorError('Checklist item not found.');
      if (input.hidden) await t.topicChecklistItem.delete({ where: { id: row.id } });
    } else {
      const tItem = await t.checklistTemplateItem.findUnique({ where: { id: input.itemId } });
      if (!tItem) throw new EditorError('Checklist item not found.');
      await t.topicChecklistItem.upsert({
        where: { nodeId_templateItemId: { nodeId: n.id, templateItemId: tItem.id } },
        update: { hidden: input.hidden },
        create: { nodeId: n.id, templateItemId: tItem.id, label: tItem.label, mandatory: tItem.mandatory, appliesTo: tItem.appliesTo, hidden: input.hidden },
      });
    }
    await audit(t, 'SyllabusNode', n.id, input.hidden ? 'checklist-hide' : 'checklist-unhide', { item: input.itemId });
    return { ok: true };
  });
}

export function setManualStatus(prisma: PrismaClient, nodeId: string, status: 'NEEDS_REVISION' | 'WEAK' | 'ON_HOLD' | null) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, nodeId);
    const p = await t.topicProgress.findUnique({ where: { nodeId } });
    if (p) await t.topicProgress.update({ where: { id: p.id }, data: { manualStatus: status } });
    else await t.topicProgress.create({ data: { nodeId: n.id, manualStatus: status } });
    await audit(t, 'SyllabusNode', n.id, 'status', { manualStatus: { from: p?.manualStatus ?? null, to: status } });
    return { ok: true };
  });
}

/** Manual completion override. Needs a reason; null clears it (D-044, master spec §5). */
export function setOverride(prisma: PrismaClient, input: { nodeId: string; complete: boolean | null; reason: string | null }) {
  return tx(prisma, async (t) => {
    const n = await liveNode(t, input.nodeId);
    if (input.complete !== null && !input.reason?.trim()) throw new EditorError('Give a short reason for the manual override.');
    const p = await t.topicProgress.findUnique({ where: { nodeId: n.id } });
    const data = { manualComplete: input.complete, overrideReason: input.complete === null ? null : input.reason!.trim() };
    if (p) await t.topicProgress.update({ where: { id: p.id }, data });
    else await t.topicProgress.create({ data: { nodeId: n.id, ...data } });
    await audit(t, 'SyllabusNode', n.id, 'completion-override', { manualComplete: { from: p?.manualComplete ?? null, to: input.complete } }, input.reason);
    return { ok: true };
  });
}
