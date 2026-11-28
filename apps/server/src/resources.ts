/**
 * Resources (Phase 3): library, structure (chapters / sections / lectures /
 * issues), page ranges, syllabus links, and the resource overview.
 * Units are never mixed in one denominator (DECISIONS D-055).
 */
import { coveredLeaves, defaultPrimaryUnit, parseStructure, resourceProgress, type PrimaryUnit } from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import { loadSnapshot, pathOf } from './syllabusData.js';

export class ResourceError extends Error {}
type Tx = Prisma.TransactionClient;

export const RESOURCE_TYPES = ['STANDARD_BOOK', 'PDF', 'COACHING_NOTES', 'NEWSPAPER', 'MAGAZINE', 'MCQ_MATERIAL', 'MAINS_MATERIAL', 'REVISION_MATERIAL', 'MOCK_TESTS', 'FLASHCARDS', 'SELF_NOTES', 'VIDEO_LECTURES'] as const;
export type ResourceTypeKey = (typeof RESOURCE_TYPES)[number];
const COACHING_TYPES = new Set<ResourceTypeKey>(['COACHING_NOTES', 'MCQ_MATERIAL', 'MAINS_MATERIAL', 'MOCK_TESTS', 'VIDEO_LECTURES']);

/** Which checklist item a finished resource can suggest ticking (D-053). */
const SUGGEST_ITEM: Partial<Record<ResourceTypeKey, string>> = {
  STANDARD_BOOK: 'Read standard book',
  PDF: 'Read standard book',
  COACHING_NOTES: 'Read coaching notes',
};

const day = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00Z`) : null);
const dayStr = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });

async function audit(t: Tx, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType: 'Resource', entityId, action, changes: changes as Prisma.InputJsonValue } });
}

async function live(t: Tx, id: string) {
  const r = await t.resource.findUnique({ where: { id } });
  if (!r || r.deletedAt) throw new ResourceError('Resource not found.');
  return r;
}

async function unitOf(t: Tx, unitId: string) {
  const u = await t.resourceUnit.findUnique({ where: { id: unitId }, include: { resource: true } });
  if (!u || u.resource.deletedAt) throw new ResourceError('Unit not found.');
  return u;
}

type LoadedResource = Prisma.ResourceGetPayload<{ include: { units: true; pageRanges: true; subjects: { include: { subject: true } }; topicLinks: true } }>;

function progressOf(r: LoadedResource) {
  return resourceProgress({
    units: r.units.map((u) => ({ kind: u.kind, done: !!u.doneAt, durationMin: u.durationMin })),
    ranges: r.pageRanges.map((p) => ({ from: p.fromPage, to: p.toPage })),
    totalPages: r.totalPages,
    primary: r.primaryUnit as PrimaryUnit,
  });
}

/**
 * Keep status in step with progress, only between Not started / In progress /
 * Completed. Paused and Dropped are yours and never changed automatically.
 */
async function syncStatus(t: Tx, id: string) {
  // Load relations one at a time: inside a transaction Prisma would otherwise
  // issue parallel queries on the single transaction connection.
  const base = await t.resource.findUnique({ where: { id } });
  if (!base || base.status === 'PAUSED' || base.status === 'DROPPED') return;
  const units = await t.resourceUnit.findMany({ where: { resourceId: id } });
  const pageRanges = await t.resourcePageRange.findMany({ where: { resourceId: id } });
  const r = { ...base, units, pageRanges, subjects: [], topicLinks: [] } as unknown as LoadedResource;
  const p = progressOf(r);
  const anyProgress = r.units.some((u) => u.doneAt) || r.pageRanges.length > 0;
  const full = p.headline.kind === 'value' && p.headline.value >= 100;
  const next = full ? 'COMPLETED' : anyProgress ? 'IN_PROGRESS' : r.status === 'COMPLETED' ? 'IN_PROGRESS' : r.status;
  if (next === r.status) return;
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  await t.resource.update({
    where: { id },
    data: { status: next, startedOn: r.startedOn ?? (anyProgress ? today : null), completedOn: next === 'COMPLETED' ? today : null },
  });
  await audit(t, id, 'resource-status-auto', { status: { from: r.status, to: next } });
}

// ───────────────────────── Library ─────────────────────────

export async function list(prisma: PrismaClient, f: { type?: ResourceTypeKey; subjectKey?: string; status?: string; q?: string; deleted?: boolean }) {
  const rows = await prisma.resource.findMany({
    where: {
      deletedAt: f.deleted ? { not: null } : null,
      ...(f.type ? { type: f.type } : {}),
      ...(f.status ? { status: f.status as never } : {}),
      ...(f.subjectKey ? { subjects: { some: { subject: { key: f.subjectKey } } } } : {}),
      ...(f.q ? { OR: [{ name: { contains: f.q, mode: 'insensitive' } }, { author: { contains: f.q, mode: 'insensitive' } }] } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }],
    include: { units: true, pageRanges: true, subjects: { include: { subject: true } }, topicLinks: true },
  });
  return rows.map((r) => {
    const p = progressOf(r);
    return {
      id: r.id,
      type: r.type,
      name: r.name,
      author: r.author,
      institute: r.institute,
      status: r.status,
      primaryUnit: r.primaryUnit,
      subjects: r.subjects.map((s) => s.subject.name),
      headline: p.headline,
      byKind: Object.fromEntries(Object.entries(p.byKind).map(([k, v]) => [k, { done: v!.done, total: v!.total }])),
      linkCount: r.topicLinks.length,
      hasFile: !!r.filePath,
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

export interface ResourceInput {
  type: ResourceTypeKey;
  name: string;
  author?: string | null;
  publisher?: string | null;
  institute?: string | null;
  edition?: string | null;
  primaryUnit?: PrimaryUnit;
  totalPages?: number | null;
  filePath?: string | null;
  url?: string | null;
  notes?: string | null;
  subjectKeys?: string[];
  status?: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'PAUSED' | 'DROPPED';
  startedOn?: string | null;
  completedOn?: string | null;
}

async function setSubjects(t: Tx, resourceId: string, keys: string[]) {
  const subs = await t.subject.findMany({ where: { key: { in: keys } } });
  if (subs.length !== new Set(keys).size) throw new ResourceError('Unknown subject.');
  await t.resourceSubject.deleteMany({ where: { resourceId } });
  for (const s of subs) await t.resourceSubject.create({ data: { resourceId, subjectId: s.id } });
}

export function create(prisma: PrismaClient, input: ResourceInput) {
  return tx(prisma, async (t) => {
    const name = input.name.trim();
    if (!name) throw new ResourceError('Name cannot be empty.');
    const profile = await t.profile.findFirst();
    const r = await t.resource.create({
      data: {
        type: input.type,
        name,
        author: input.author ?? null,
        publisher: input.publisher ?? null,
        institute: input.institute ?? (COACHING_TYPES.has(input.type) ? profile?.coachingInstitute ?? null : null),
        edition: input.edition ?? null,
        primaryUnit: input.primaryUnit ?? defaultPrimaryUnit(input.type),
        totalPages: input.totalPages ?? null,
        filePath: input.filePath ?? null,
        url: input.url ?? null,
        notes: input.notes ?? null,
      },
    });
    if (input.subjectKeys?.length) await setSubjects(t, r.id, input.subjectKeys);
    await audit(t, r.id, 'resource-create', { type: input.type, name });
    return { id: r.id };
  });
}

export function update(prisma: PrismaClient, id: string, input: Partial<ResourceInput>) {
  return tx(prisma, async (t) => {
    const r = await live(t, id);
    const data: Prisma.ResourceUpdateInput = {};
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const set = <K extends keyof typeof r>(key: K, value: unknown) => {
      if (value === undefined) return;
      const before = r[key] instanceof Date ? dayStr(r[key] as Date) : r[key];
      if (JSON.stringify(before) === JSON.stringify(value)) return;
      (data as Record<string, unknown>)[key as string] = key === 'startedOn' || key === 'completedOn' ? day(value as string | null) : value;
      changes[key as string] = { from: key === 'notes' ? '(notes)' : before, to: key === 'notes' ? '(notes)' : value };
    };
    if (input.name !== undefined && !input.name.trim()) throw new ResourceError('Name cannot be empty.');
    if (input.totalPages !== undefined && input.totalPages !== null && input.totalPages < 1) throw new ResourceError('Page count must be at least 1.');
    set('type', input.type);
    set('name', input.name?.trim());
    for (const k of ['author', 'publisher', 'institute', 'edition', 'primaryUnit', 'totalPages', 'filePath', 'url', 'notes', 'status', 'startedOn', 'completedOn'] as const) set(k, input[k]);
    if (Object.keys(data).length) await t.resource.update({ where: { id }, data });
    if (input.subjectKeys) await setSubjects(t, id, input.subjectKeys);
    if (Object.keys(changes).length || input.subjectKeys) await audit(t, id, 'resource-update', { ...changes, ...(input.subjectKeys ? { subjects: input.subjectKeys } : {}) });
    if (input.primaryUnit !== undefined || input.totalPages !== undefined) await syncStatus(t, id);
    return { ok: true };
  });
}

/** Soft delete (restorable); progress and links are kept. */
export function remove(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const r = await live(t, id);
    await t.resource.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(t, id, 'resource-delete', { name: r.name });
    return { ok: true };
  });
}

export function restore(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const r = await t.resource.findUnique({ where: { id } });
    if (!r?.deletedAt) throw new ResourceError('This resource is not deleted.');
    await t.resource.update({ where: { id }, data: { deletedAt: null } });
    await audit(t, id, 'resource-restore', { name: r.name });
    return { ok: true };
  });
}

export async function detail(prisma: PrismaClient, id: string) {
  const r = await prisma.resource.findUnique({ where: { id }, include: { units: { orderBy: { sortOrder: 'asc' } }, pageRanges: { orderBy: { fromPage: 'asc' } }, subjects: { include: { subject: true } }, topicLinks: true } });
  if (!r) throw new ResourceError('Resource not found.');
  const p = progressOf(r);
  const nodes = await prisma.syllabusNode.findMany({ where: { id: { in: r.topicLinks.map((l) => l.nodeId) } }, include: { subject: true } });
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  return {
    id: r.id,
    type: r.type,
    name: r.name,
    author: r.author,
    publisher: r.publisher,
    institute: r.institute,
    edition: r.edition,
    status: r.status,
    primaryUnit: r.primaryUnit,
    totalPages: r.totalPages,
    filePath: r.filePath,
    url: r.url,
    notes: r.notes,
    startedOn: dayStr(r.startedOn),
    completedOn: dayStr(r.completedOn),
    deleted: !!r.deletedAt,
    subjects: r.subjects.map((s) => ({ key: s.subject.key, name: s.subject.name })),
    progress: p,
    units: r.units.map((u) => ({
      id: u.id,
      parentId: u.parentId,
      kind: u.kind,
      title: u.title,
      pageStart: u.pageStart,
      pageEnd: u.pageEnd,
      durationMin: u.durationMin,
      issueDate: dayStr(u.issueDate),
      done: !!u.doneAt,
      doneAt: u.doneAt?.toISOString() ?? null,
      notes: u.notes,
      links: r.topicLinks.filter((l) => l.unitId === u.id).map((l) => ({ id: l.id, nodeId: l.nodeId, title: nodeById.get(l.nodeId)?.title ?? '(deleted topic)', subject: nodeById.get(l.nodeId)?.subject.name ?? '' })),
    })),
    pageRanges: r.pageRanges.map((x) => ({ id: x.id, from: x.fromPage, to: x.toPage, readOn: dayStr(x.readOn), fromUnit: !!x.unitId })),
    links: r.topicLinks.filter((l) => !l.unitId).map((l) => ({ id: l.id, nodeId: l.nodeId, title: nodeById.get(l.nodeId)?.title ?? '(deleted topic)', subject: nodeById.get(l.nodeId)?.subject.name ?? '', deletedNode: !!nodeById.get(l.nodeId)?.deletedAt })),
  };
}

// ───────────────────────── Structure ─────────────────────────

/** Add units from a pasted list (chapters / indented sections, optional page ranges). */
export function pasteStructure(prisma: PrismaClient, resourceId: string, text: string) {
  return tx(prisma, async (t) => {
    await live(t, resourceId);
    const parsed = parseStructure(text);
    if (parsed.errors.length) throw new ResourceError(parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(' · '));
    if (!parsed.units.length) throw new ResourceError('Nothing to add.');
    let chapterOrder = await t.resourceUnit.count({ where: { resourceId, parentId: null } });
    const createdIds: string[] = [];
    const sectionOrder = new Map<string, number>();
    for (const u of parsed.units) {
      const parentId = u.parentIndex === null ? null : createdIds[u.parentIndex]!;
      const order = parentId ? (sectionOrder.get(parentId) ?? 0) : chapterOrder++;
      if (parentId) sectionOrder.set(parentId, order + 1);
      const row = await t.resourceUnit.create({ data: { resourceId, parentId, kind: u.kind, title: u.title, pageStart: u.pageStart, pageEnd: u.pageEnd, sortOrder: order } });
      createdIds.push(row.id);
    }
    await audit(t, resourceId, 'units-paste', { chapters: parsed.units.filter((u) => u.kind === 'CHAPTER').length, sections: parsed.units.filter((u) => u.kind === 'SECTION').length });
    await syncStatus(t, resourceId);
    return { added: parsed.units.length };
  });
}

/** "N chapters" or "N lectures" when only the size is known. */
export function addNumbered(prisma: PrismaClient, resourceId: string, kind: 'CHAPTER' | 'LECTURE', count: number, prefix: string) {
  return tx(prisma, async (t) => {
    await live(t, resourceId);
    if (count < 1 || count > 500) throw new ResourceError('Between 1 and 500 at a time.');
    const start = await t.resourceUnit.count({ where: { resourceId, parentId: null, kind } });
    const base = await t.resourceUnit.count({ where: { resourceId, parentId: null } });
    for (let i = 0; i < count; i++) {
      await t.resourceUnit.create({ data: { resourceId, kind, title: `${prefix} ${start + i + 1}`.trim(), sortOrder: base + i } });
    }
    await audit(t, resourceId, 'units-numbered', { kind, count });
    await syncStatus(t, resourceId);
    return { added: count };
  });
}

/** Issues for a periodical: daily (newspaper) or monthly (magazine) between two dates (D-054). */
export function addIssues(prisma: PrismaClient, resourceId: string, from: string, to: string, every: 'day' | 'month') {
  return tx(prisma, async (t) => {
    const r = await live(t, resourceId);
    const a = day(from)!;
    const b = day(to)!;
    if (b < a) throw new ResourceError('End date is before start date.');
    const existing = new Set((await t.resourceUnit.findMany({ where: { resourceId, kind: 'ISSUE' } })).map((u) => dayStr(u.issueDate)));
    const dates: Date[] = [];
    for (const d = new Date(a); d <= b; every === 'day' ? d.setUTCDate(d.getUTCDate() + 1) : d.setUTCMonth(d.getUTCMonth() + 1)) {
      if (!existing.has(dayStr(d))) dates.push(new Date(d));
      if (dates.length > 800) throw new ResourceError('That is more than 800 issues; add them in smaller batches.');
    }
    let order = await t.resourceUnit.count({ where: { resourceId, parentId: null } });
    for (const d of dates) {
      const title = every === 'day' ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      await t.resourceUnit.create({ data: { resourceId, kind: 'ISSUE', title, issueDate: d, sortOrder: order++ } });
    }
    await audit(t, r.id, 'issues-add', { from, to, every, added: dates.length });
    return { added: dates.length };
  });
}

export function addUnit(prisma: PrismaClient, input: { resourceId: string; parentId: string | null; kind: 'CHAPTER' | 'SECTION' | 'LECTURE' | 'ISSUE'; title: string; pageStart?: number | null; pageEnd?: number | null; durationMin?: number | null; issueDate?: string | null }) {
  return tx(prisma, async (t) => {
    await live(t, input.resourceId);
    const title = input.title.trim();
    if (!title) throw new ResourceError('Title cannot be empty.');
    if (input.kind === 'SECTION' && !input.parentId) throw new ResourceError('A section belongs to a chapter.');
    if (input.parentId) {
      const p = await unitOf(t, input.parentId);
      if (p.resourceId !== input.resourceId || p.kind !== 'CHAPTER') throw new ResourceError('Sections can only go under a chapter of this resource.');
    }
    if (input.pageStart && input.pageEnd && input.pageEnd < input.pageStart) throw new ResourceError('Page range ends before it starts.');
    const order = await t.resourceUnit.count({ where: { resourceId: input.resourceId, parentId: input.parentId } });
    const u = await t.resourceUnit.create({
      data: { resourceId: input.resourceId, parentId: input.parentId, kind: input.kind, title, pageStart: input.pageStart ?? null, pageEnd: input.pageEnd ?? input.pageStart ?? null, durationMin: input.durationMin ?? null, issueDate: day(input.issueDate), sortOrder: order },
    });
    await audit(t, input.resourceId, 'unit-add', { kind: input.kind, title });
    await syncStatus(t, input.resourceId);
    return { id: u.id };
  });
}

export function updateUnit(prisma: PrismaClient, unitId: string, input: { title?: string; pageStart?: number | null; pageEnd?: number | null; durationMin?: number | null; notes?: string | null }) {
  return tx(prisma, async (t) => {
    const u = await unitOf(t, unitId);
    if (input.title !== undefined && !input.title.trim()) throw new ResourceError('Title cannot be empty.');
    const ps = input.pageStart !== undefined ? input.pageStart : u.pageStart;
    const pe = input.pageEnd !== undefined ? input.pageEnd : u.pageEnd;
    if (ps && pe && pe < ps) throw new ResourceError('Page range ends before it starts.');
    await t.resourceUnit.update({ where: { id: unitId }, data: { title: input.title?.trim(), pageStart: input.pageStart, pageEnd: input.pageEnd, durationMin: input.durationMin, notes: input.notes } });
    await audit(t, u.resourceId, 'unit-update', { unit: unitId, ...input, notes: input.notes !== undefined ? '(notes)' : undefined });
    return { ok: true };
  });
}

export function deleteUnit(prisma: PrismaClient, unitId: string) {
  return tx(prisma, async (t) => {
    const u = await unitOf(t, unitId);
    await t.resourceUnit.delete({ where: { id: unitId } }); // sections, auto page ranges and unit links cascade
    await audit(t, u.resourceId, 'unit-delete', { title: u.title, kind: u.kind });
    await syncStatus(t, u.resourceId);
    return { ok: true };
  });
}

export function moveUnit(prisma: PrismaClient, unitId: string, direction: 'up' | 'down') {
  return tx(prisma, async (t) => {
    const u = await unitOf(t, unitId);
    const sibs = await t.resourceUnit.findMany({ where: { resourceId: u.resourceId, parentId: u.parentId }, orderBy: { sortOrder: 'asc' } });
    const i = sibs.findIndex((s) => s.id === unitId);
    const j = direction === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= sibs.length) return { ok: true };
    [sibs[i], sibs[j]] = [sibs[j]!, sibs[i]!];
    for (const [k, s] of sibs.entries()) await t.resourceUnit.update({ where: { id: s.id }, data: { sortOrder: k } });
    return { ok: true };
  });
}

/**
 * Tick a unit done/undone. A chapter or section with known pages also logs
 * those pages as read (and removes them again when unticked).
 */
export function setUnitDone(prisma: PrismaClient, unitId: string, done: boolean, on?: string | null) {
  return tx(prisma, async (t) => {
    const u = await unitOf(t, unitId);
    const when = on ? day(on)! : new Date();
    await t.resourceUnit.update({ where: { id: unitId }, data: { doneAt: done ? when : null } });
    await t.resourcePageRange.deleteMany({ where: { unitId } });
    if (done && u.pageStart && (u.kind === 'CHAPTER' || u.kind === 'SECTION')) {
      await t.resourcePageRange.create({ data: { resourceId: u.resourceId, unitId, fromPage: u.pageStart, toPage: u.pageEnd ?? u.pageStart, readOn: day(when.toISOString().slice(0, 10))! } });
    }
    await audit(t, u.resourceId, done ? 'unit-done' : 'unit-undone', { unit: u.title });
    await syncStatus(t, u.resourceId);
    return { ok: true };
  });
}

export function addPageRange(prisma: PrismaClient, resourceId: string, from: number, to: number, readOn?: string | null) {
  return tx(prisma, async (t) => {
    const r = await live(t, resourceId);
    if (from < 1 || to < from) throw new ResourceError('Enter a range like 21 to 35.');
    if (r.totalPages && from > r.totalPages) throw new ResourceError(`This resource has ${r.totalPages} pages.`);
    await t.resourcePageRange.create({ data: { resourceId, fromPage: from, toPage: to, readOn: day(readOn ?? new Date().toISOString().slice(0, 10))! } });
    await audit(t, resourceId, 'pages-read', { from, to });
    await syncStatus(t, resourceId);
    return { ok: true };
  });
}

export function deletePageRange(prisma: PrismaClient, rangeId: string) {
  return tx(prisma, async (t) => {
    const p = await t.resourcePageRange.findUnique({ where: { id: rangeId } });
    if (!p) throw new ResourceError('Range not found.');
    if (p.unitId) throw new ResourceError('This range comes from a ticked chapter — untick the chapter instead.');
    await t.resourcePageRange.delete({ where: { id: rangeId } });
    await audit(t, p.resourceId, 'pages-remove', { from: p.fromPage, to: p.toPage });
    await syncStatus(t, p.resourceId);
    return { ok: true };
  });
}

// ───────────────────────── Syllabus links ─────────────────────────

export function link(prisma: PrismaClient, input: { resourceId: string; unitId: string | null; nodeIds: string[] }) {
  return tx(prisma, async (t) => {
    await live(t, input.resourceId);
    if (input.unitId) {
      const u = await unitOf(t, input.unitId);
      if (u.resourceId !== input.resourceId) throw new ResourceError('Unit belongs to another resource.');
    }
    let added = 0;
    for (const nodeId of [...new Set(input.nodeIds)]) {
      const n = await t.syllabusNode.findUnique({ where: { id: nodeId } });
      if (!n || n.deletedAt) throw new ResourceError('Topic not found.');
      // NULL unitId does not take part in the unique index, so check explicitly.
      const exists = await t.resourceTopicLink.findFirst({ where: { resourceId: input.resourceId, unitId: input.unitId, nodeId } });
      if (exists) continue;
      await t.resourceTopicLink.create({ data: { resourceId: input.resourceId, unitId: input.unitId, nodeId } });
      added++;
    }
    await audit(t, input.resourceId, 'link-topics', { unit: input.unitId, nodes: input.nodeIds });
    return { added };
  });
}

export function unlink(prisma: PrismaClient, linkId: string) {
  return tx(prisma, async (t) => {
    const l = await t.resourceTopicLink.findUnique({ where: { id: linkId } });
    if (!l) throw new ResourceError('Link not found.');
    await t.resourceTopicLink.delete({ where: { id: linkId } });
    await audit(t, l.resourceId, 'unlink-topic', { node: l.nodeId, unit: l.unitId });
    return { ok: true };
  });
}

/**
 * Resources for a topic (links on the topic or any ancestor), and the
 * checklist suggestion when everything linked is finished (D-053).
 */
export async function forTopic(prisma: PrismaClient, nodeId: string) {
  const node = await prisma.syllabusNode.findUnique({ where: { id: nodeId } });
  if (!node) throw new ResourceError('Topic not found.');
  const chain: string[] = [];
  for (let cur: { id: string; parentId: string | null } | null = node; cur; cur = cur.parentId ? await prisma.syllabusNode.findUnique({ where: { id: cur.parentId }, select: { id: true, parentId: true } }) : null) chain.push(cur.id);
  const links = await prisma.resourceTopicLink.findMany({
    where: { nodeId: { in: chain }, resource: { deletedAt: null } },
    include: { unit: true, resource: { include: { units: true, pageRanges: true, subjects: { include: { subject: true } }, topicLinks: true } } },
  });
  const byResource = new Map<string, typeof links>();
  for (const l of links) (byResource.get(l.resourceId) ?? byResource.set(l.resourceId, []).get(l.resourceId)!).push(l);
  const resources = [...byResource.values()].map((ls) => {
    const r = ls[0]!.resource;
    const p = progressOf(r);
    const units = ls.filter((l) => l.unit).map((l) => ({ id: l.unit!.id, title: l.unit!.title, done: !!l.unit!.doneAt, inherited: l.nodeId !== nodeId }));
    const whole = ls.some((l) => !l.unitId);
    const finished = units.length ? units.every((u) => u.done) : whole && p.headline.kind === 'value' && p.headline.value >= 100;
    return { id: r.id, name: r.name, type: r.type as ResourceTypeKey, headline: p.headline, whole, units, finished, inherited: ls.every((l) => l.nodeId !== nodeId) };
  });
  const suggestions = [...new Set(resources.filter((r) => r.finished).map((r) => SUGGEST_ITEM[r.type]).filter((x): x is string => !!x))].map((label) => ({
    label,
    because: resources.filter((r) => r.finished && SUGGEST_ITEM[r.type] === label).map((r) => r.name),
  }));
  return { resources, suggestions };
}

// ───────────────────────── Overview ─────────────────────────

export async function overview(prisma: PrismaClient) {
  const rows = await prisma.resource.findMany({ where: { deletedAt: null }, include: { units: true, pageRanges: true, subjects: { include: { subject: true } }, topicLinks: true } });
  const byStatus: Record<string, number> = {};
  const byType: Record<string, number> = {};
  let pendingChapters = 0;
  let pendingPages = 0;
  const headlines: number[] = [];
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    byType[r.type] = (byType[r.type] ?? 0) + 1;
    const p = progressOf(r);
    if (r.status !== 'DROPPED') {
      if (p.byKind.CHAPTER) pendingChapters += p.byKind.CHAPTER.total - p.byKind.CHAPTER.done;
      if (p.byKind.PAGE) pendingPages += p.byKind.PAGE.total - p.byKind.PAGE.done;
    }
    if (p.headline.kind === 'value' && r.status !== 'DROPPED') headlines.push(p.headline.value);
  }
  const cov = await topicCoverage(prisma);
  return {
    total: rows.length,
    byStatus,
    byType,
    pendingChapters,
    pendingPages,
    averageCompletion: headlines.length ? headlines.reduce((a, b) => a + b, 0) / headlines.length : null,
    measuredResources: headlines.length,
    topicCoverage: cov.overall,
    subjects: cov.subjects,
  };
}

/** Leaf topics with at least one linked resource (on the topic or an ancestor). */
export async function topicCoverage(prisma: PrismaClient) {
  const s = await loadSnapshot(prisma);
  const links = await prisma.resourceTopicLink.findMany({ where: { resource: { deletedAt: null } }, select: { nodeId: true } });
  const covered = coveredLeaves(s.nodes, s.isLeaf, new Set(links.map((l) => l.nodeId)));
  const leaves = s.nodes.filter((n) => s.isLeaf(n.id));
  const subjects = s.subjects
    .map((sub) => {
      const ls = leaves.filter((l) => l.subjectKey === sub.key);
      const c = ls.filter((l) => covered.has(l.id)).length;
      return { key: sub.key, name: sub.name, leaves: ls.length, covered: c };
    })
    .filter((x) => x.leaves > 0);
  return {
    overall: { leaves: leaves.length, covered: covered.size },
    subjects,
    uncovered: (subjectKey: string) => leaves.filter((l) => l.subjectKey === subjectKey && !covered.has(l.id)).map((l) => ({ id: l.id, path: pathOf(s, l.id) })),
  };
}

export async function uncoveredTopics(prisma: PrismaClient, subjectKey: string) {
  const c = await topicCoverage(prisma);
  return c.uncovered(subjectKey);
}
