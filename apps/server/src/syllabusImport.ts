/**
 * Syllabus import: loads committed import files into staging (ImportBatch /
 * ImportItem), applies review decisions, and finalises approved rows into
 * SyllabusNode. Your decisions survive re-loading a newer import file.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ImportItem, Prisma, PrismaClient, SourceKind } from '@upsc/db';
import {
  descendants,
  effectiveParent,
  effectiveTitle,
  finaliseProblems,
  flatten,
  importFileSchema,
  indexTree,
  isKept,
  kindForDepth,
  siblings,
  splitOrders,
  TOP_LEVEL,
  type ImportFile,
  type ReviewRow,
  type SourceLine,
} from '@upsc/syllabus';

export type ImportSourceKey = 'COMPILATION' | 'HISTORY_OPTIONAL' | 'OFFICIAL';

export const IMPORT_FILES: Record<ImportSourceKey, { importFile: string; linesFile: string | null; pdf: string; label: string }> = {
  COMPILATION: {
    importFile: 'compilation.import.json',
    linesFile: 'compilation.lines.json',
    pdf: 'SYLLABUS-COMPILATION-book-complete.pdf',
    label: 'Syllabus compilation (Source A)',
  },
  HISTORY_OPTIONAL: {
    importFile: 'history-optional.import.json',
    linesFile: 'history-optional.lines.json',
    pdf: 'upsc-history-optional-syllabus-pdf-1737722676876 (1).pdf',
    label: 'History Optional syllabus (Source B)',
  },
  OFFICIAL: {
    importFile: 'official.import.json',
    linesFile: null,
    pdf: 'Civil-Services-Preliminary-Examination-2026-Notice-E.pdf',
    label: 'UPSC CSE 2026 notification (CSAT, Essay, GS-IV case studies)',
  },
};

/** Committed import files live in the repository (DECISIONS D-031). */
export function defaultImportDir(): string {
  return process.env.UPSC_IMPORT_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'syllabus-source', 'import');
}

export class ImportError extends Error {}

const asRow = (i: ImportItem): ReviewRow & ImportItem => ({ ...i, flags: (i.flags as ReviewRow['flags']) ?? [] }) as ReviewRow & ImportItem;

async function batchOf(prisma: PrismaClient, source: ImportSourceKey) {
  const b = await prisma.importBatch.findUnique({ where: { source: source as SourceKind } });
  if (!b) throw new ImportError('This source has not been loaded yet.');
  return b;
}

async function rowsOf(prisma: PrismaClient, batchId: string) {
  return (await prisma.importItem.findMany({ where: { batchId } })).map(asRow);
}

function assertEditable(batch: { finalizedAt: Date | null }) {
  if (batch.finalizedAt) throw new ImportError('This source is already finalised. Further changes happen in the syllabus editor (Phase 2B).');
}

// ───────────────────────── Loading ─────────────────────────

export function readImportFile(dir: string, source: ImportSourceKey): { file: ImportFile; checksum: string } {
  const path = join(dir, IMPORT_FILES[source].importFile);
  if (!existsSync(path)) throw new ImportError(`Import file not found: ${IMPORT_FILES[source].importFile}`);
  const raw = readFileSync(path, 'utf8');
  const parsed = importFileSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new ImportError(`Import file is invalid: ${parsed.error.issues[0]?.message}`);
  if (parsed.data.source !== source) throw new ImportError('Import file is for a different source.');
  return { file: parsed.data as ImportFile, checksum: createHash('sha256').update(raw).digest('hex') };
}

/** Load (or reload) an import file. Existing decisions are kept; vanished rows are marked stale. */
export async function loadSource(prisma: PrismaClient, dir: string, source: ImportSourceKey) {
  const { file, checksum } = readImportFile(dir, source);
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.importBatch.findUnique({ where: { source: source as SourceKind } });
      if (existing?.finalizedAt) throw new ImportError('Already finalised — reloading is not possible in Phase 2A.');
      const now = new Date();
      const batch = existing
        ? await tx.importBatch.update({ where: { id: existing.id }, data: { sourceFile: file.sourceFile, parserVersion: file.parserVersion, fileChecksum: checksum, stats: file.stats, loadedAt: now } })
        : await tx.importBatch.create({ data: { source: source as SourceKind, sourceFile: file.sourceFile, parserVersion: file.parserVersion, fileChecksum: checksum, stats: file.stats, loadedAt: now } });

      const current = await tx.importItem.findMany({ where: { batchId: batch.id }, select: { key: true, isUserCreated: true } });
      const inFile = new Set(file.items.map((i) => i.key));
      const existingKeys = new Set(current.map((c) => c.key));
      let created = 0;
      let updated = 0;

      const toCreate = file.items.filter((it) => !existingKeys.has(it.key));
      if (toCreate.length) {
        await tx.importItem.createMany({
          data: toCreate.map((it) => ({
            batchId: batch.id,
            key: it.key,
            subjectKey: it.subjectKey,
            parentKey: it.parentKey,
            kind: it.kind,
            proposedTitle: it.title,
            originalTitle: it.originalTitle,
            sourceFile: it.sourceFile,
            sourcePage: it.sourcePage,
            sourceRef: it.sourceRef,
            rawText: it.rawText,
            sortOrder: it.order,
            flags: it.flags as Prisma.InputJsonValue,
          })),
        });
        created = toCreate.length;
      }
      for (const it of file.items) {
        if (!existingKeys.has(it.key)) continue;
        await tx.importItem.update({
          where: { batchId_key: { batchId: batch.id, key: it.key } },
          data: {
            subjectKey: it.subjectKey,
            parentKey: it.parentKey,
            kind: it.kind,
            proposedTitle: it.title,
            originalTitle: it.originalTitle,
            sourcePage: it.sourcePage,
            sourceRef: it.sourceRef,
            rawText: it.rawText,
            sortOrder: it.order,
            flags: it.flags as Prisma.InputJsonValue,
            staleSince: null,
          },
        });
        updated++;
      }
      const stale = current.filter((c) => !c.isUserCreated && !inFile.has(c.key)).map((c) => c.key);
      if (stale.length) await tx.importItem.updateMany({ where: { batchId: batch.id, key: { in: stale }, staleSince: null }, data: { staleSince: now } });
      await tx.auditLog.create({ data: { entityType: 'ImportBatch', entityId: batch.id, action: existing ? 'import-reload' : 'import-load', changes: { source, created, updated, stale: stale.length } } });
      return { created, updated, stale: stale.length };
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}

// ───────────────────────── Reading ─────────────────────────

export async function status(prisma: PrismaClient, dir: string) {
  const out = [];
  for (const source of Object.keys(IMPORT_FILES) as ImportSourceKey[]) {
    const fileExists = existsSync(join(dir, IMPORT_FILES[source].importFile));
    const batch = await prisma.importBatch.findUnique({ where: { source: source as SourceKind } });
    if (!batch) {
      out.push({ source, label: IMPORT_FILES[source].label, loaded: false, fileAvailable: fileExists, finalizedAt: null, counts: null });
      continue;
    }
    const rows = await rowsOf(prisma, batch.id);
    const visible = rows.filter((r) => !r.mergedIntoKey && !r.staleSince);
    out.push({
      source,
      label: IMPORT_FILES[source].label,
      loaded: true,
      fileAvailable: fileExists,
      finalizedAt: batch.finalizedAt?.toISOString() ?? null,
      loadedAt: batch.loadedAt.toISOString(),
      counts: {
        total: visible.length,
        pending: visible.filter((r) => r.decision === 'PENDING').length,
        pendingFlagged: visible.filter((r) => r.decision === 'PENDING' && r.flags.length > 0).length,
        approved: visible.filter((r) => r.decision === 'APPROVED').length,
        flagged: visible.filter((r) => r.decision === 'FLAGGED').length,
        rejected: visible.filter((r) => r.decision === 'REJECTED').length,
        merged: rows.filter((r) => r.mergedIntoKey).length,
        stale: rows.filter((r) => r.staleSince).length,
        userCreated: rows.filter((r) => r.isUserCreated).length,
      },
    });
  }
  return out;
}

/** Subjects in a source, with review progress. */
export async function subjects(prisma: PrismaClient, source: ImportSourceKey) {
  const batch = await batchOf(prisma, source);
  const rows = (await rowsOf(prisma, batch.id)).filter((r) => !r.mergedIntoKey && !r.staleSince);
  const subjectsDb = await prisma.subject.findMany({ select: { key: true, name: true, sortOrder: true } });
  const bySubject = new Map<string, typeof rows>();
  for (const r of rows) (bySubject.get(r.subjectKey) ?? bySubject.set(r.subjectKey, []).get(r.subjectKey)!).push(r);
  return subjectsDb
    .filter((s) => bySubject.has(s.key))
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s) => {
      const rs = bySubject.get(s.key)!;
      return {
        key: s.key,
        name: s.name,
        total: rs.length,
        pending: rs.filter((r) => r.decision === 'PENDING').length,
        pendingFlagged: rs.filter((r) => r.decision === 'PENDING' && r.flags.length > 0).length,
      };
    });
}

/** The subject's rows in tree order, with depth. */
export async function subjectRows(prisma: PrismaClient, source: ImportSourceKey, subjectKey: string) {
  const batch = await batchOf(prisma, source);
  const all = await rowsOf(prisma, batch.id);
  const rows = all.filter((r) => r.subjectKey === subjectKey);
  const idx = indexTree(rows);
  const mergedInto = new Map<string, string[]>();
  for (const r of all) if (r.mergedIntoKey) (mergedInto.get(r.mergedIntoKey) ?? mergedInto.set(r.mergedIntoKey, []).get(r.mergedIntoKey)!).push(r.rawText);
  return {
    finalized: !!batch.finalizedAt,
    rows: flatten(idx).map(({ row, depth }) => ({
      key: row.key,
      depth,
      kind: kindForDepth(row, depth),
      title: effectiveTitle(row),
      proposedTitle: row.proposedTitle,
      originalTitle: row.originalTitle,
      edited: row.editedTitle !== null,
      moved: row.editedParentKey !== null,
      decision: row.decision,
      flags: row.flags,
      note: row.note,
      rejectReason: row.rejectReason,
      sourcePage: row.sourcePage,
      sourceRef: row.sourceRef,
      rawText: row.rawText,
      mergedTexts: mergedInto.get(row.key) ?? [],
      isUserCreated: row.isUserCreated,
      childCount: (idx.children.get(row.key) ?? []).length,
    })),
  };
}

// ───────────────────────── Decisions ─────────────────────────

type Tx = Prisma.TransactionClient;

async function withRows<T>(prisma: PrismaClient, source: ImportSourceKey, fn: (tx: Tx, ctx: { batchId: string; rows: (ReviewRow & ImportItem)[] }) => Promise<T>) {
  const batch = await batchOf(prisma, source);
  assertEditable(batch);
  return prisma.$transaction(async (tx) => fn(tx, { batchId: batch.id, rows: (await tx.importItem.findMany({ where: { batchId: batch.id } })).map(asRow) }), { timeout: 60_000 });
}

const setRow = (tx: Tx, batchId: string, key: string, data: Prisma.ImportItemUpdateInput) =>
  tx.importItem.update({ where: { batchId_key: { batchId, key } }, data });

function mustFind(rows: (ReviewRow & ImportItem)[], key: string) {
  const r = rows.find((x) => x.key === key);
  if (!r) throw new ImportError('Row not found.');
  if (r.mergedIntoKey) throw new ImportError('This row was merged into another row.');
  return r;
}

export function approve(prisma: PrismaClient, source: ImportSourceKey, keys: string[]) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    for (const k of keys) mustFind(rows, k);
    await tx.importItem.updateMany({ where: { batchId, key: { in: keys } }, data: { decision: 'APPROVED', decidedAt: new Date(), rejectReason: null } });
    return { approved: keys.length };
  });
}

/** Approve every PENDING, unflagged row under a root (or the whole subject). Flagged rows are skipped (D-036). */
export function approveClean(prisma: PrismaClient, source: ImportSourceKey, subjectKey: string, rootKey: string | null) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const idx = indexTree(rows.filter((r) => r.subjectKey === subjectKey));
    const scope = rootKey ? [mustFind(rows, rootKey), ...descendants(idx, rootKey)] : flatten(idx).map((e) => e.row);
    const pending = scope.filter((r) => r.decision === 'PENDING');
    const clean = pending.filter((r) => r.flags.length === 0).map((r) => r.key);
    if (clean.length) await tx.importItem.updateMany({ where: { batchId, key: { in: clean } }, data: { decision: 'APPROVED', decidedAt: new Date() } });
    return { approved: clean.length, skippedFlagged: pending.length - clean.length };
  });
}

export function flag(prisma: PrismaClient, source: ImportSourceKey, key: string, note: string | null) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    mustFind(rows, key);
    await setRow(tx, batchId, key, { decision: 'FLAGGED', note, decidedAt: new Date() });
    return { ok: true };
  });
}

export function rename(prisma: PrismaClient, source: ImportSourceKey, key: string, title: string) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const t = title.trim().replace(/\s+/g, ' ');
    if (!t) throw new ImportError('Title cannot be empty.');
    await setRow(tx, batchId, key, { editedTitle: t === r.proposedTitle ? null : t, decision: r.decision === 'PENDING' ? 'APPROVED' : r.decision, decidedAt: new Date() });
    return { ok: true };
  });
}

export function reject(prisma: PrismaClient, source: ImportSourceKey, key: string, reason: string, withChildren: boolean) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const idx = indexTree(rows.filter((x) => x.subjectKey === r.subjectKey));
    const kids = descendants(idx, key).filter((d) => d.decision !== 'REJECTED');
    if (kids.length && !withChildren) throw new ImportError(`This row has ${kids.length} row(s) under it. Reject them too, or move them first.`);
    const now = new Date();
    await setRow(tx, batchId, key, { decision: 'REJECTED', rejectReason: reason, decidedAt: now });
    if (kids.length) {
      await tx.importItem.updateMany({ where: { batchId, key: { in: kids.map((k) => k.key) } }, data: { decision: 'REJECTED', rejectReason: `Parent rejected: ${reason}`, decidedAt: now } });
    }
    return { rejected: 1 + kids.length };
  });
}

/** Move one level deeper: becomes the last child of the row above it. */
export function indent(prisma: PrismaClient, source: ImportSourceKey, key: string) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const idx = indexTree(rows.filter((x) => x.subjectKey === r.subjectKey));
    const sibs = siblings(idx, r);
    const prev = sibs[sibs.indexOf(r) - 1];
    if (!prev) throw new ImportError('Nothing above this row at the same level to move it under.');
    await setRow(tx, batchId, key, { editedParentKey: prev.key === r.parentKey ? null : prev.key });
    return { ok: true };
  });
}

/** Move one level up: becomes a sibling of its current parent. */
export function outdent(prisma: PrismaClient, source: ImportSourceKey, key: string) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const p = effectiveParent(r);
    if (p === null) throw new ImportError('Already at the top level.');
    const parent = rows.find((x) => x.key === p);
    const grand = parent ? effectiveParent(parent) : null;
    const target = grand === r.parentKey ? null : (grand ?? TOP_LEVEL);
    await setRow(tx, batchId, key, { editedParentKey: target });
    return { ok: true };
  });
}

/** Merge the next row at the same level into this one (its text is appended, its children move here). */
export function mergeNext(prisma: PrismaClient, source: ImportSourceKey, key: string) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const idx = indexTree(rows.filter((x) => x.subjectKey === r.subjectKey));
    const sibs = siblings(idx, r);
    const next = sibs[sibs.indexOf(r) + 1];
    if (!next) throw new ImportError('There is no next row at the same level to merge.');
    const joined = `${effectiveTitle(r)} ${effectiveTitle(next)}`.replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim();
    await setRow(tx, batchId, key, { editedTitle: joined, decision: r.decision === 'PENDING' ? 'APPROVED' : r.decision, decidedAt: new Date() });
    await setRow(tx, batchId, next.key, { mergedIntoKey: key });
    for (const c of idx.children.get(next.key) ?? []) await setRow(tx, batchId, c.key, { editedParentKey: key });
    return { mergedTitle: joined };
  });
}

/** Split a row into several rows. The first part stays in this row. */
export function split(prisma: PrismaClient, source: ImportSourceKey, key: string, parts: string[]) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const clean = parts.map((p) => p.trim().replace(/\s+/g, ' ')).filter(Boolean);
    if (clean.length < 2) throw new ImportError('Give at least two parts to split into.');
    const orders = splitOrders(r.sortOrder, rows.map((x) => x.sortOrder), clean.length - 1);
    await setRow(tx, batchId, key, { editedTitle: clean[0]!, decision: r.decision === 'PENDING' ? 'APPROVED' : r.decision, decidedAt: new Date() });
    for (const [i, part] of clean.slice(1).entries()) {
      const newKey = createHash('sha1').update(`${key}|split|${i}|${part}|${Date.now()}`).digest('hex').slice(0, 16);
      await tx.importItem.create({
        data: {
          batchId,
          key: newKey,
          subjectKey: r.subjectKey,
          parentKey: effectiveParent(r),
          kind: r.kind === 'GROUP' ? 'SUBTOPIC' : r.kind,
          proposedTitle: part,
          sourceFile: r.sourceFile,
          sourcePage: r.sourcePage,
          sourceRef: r.sourceRef,
          rawText: r.rawText,
          sortOrder: orders[i]!,
          flags: [],
          decision: 'APPROVED',
          decidedAt: new Date(),
          isUserCreated: true,
          splitFromKey: key,
        },
      });
    }
    return { rows: clean.length };
  });
}

/** Undo every decision and edit on a row (unmerges rows merged into it, removes rows split from it). */
export function undo(prisma: PrismaClient, source: ImportSourceKey, key: string) {
  return withRows(prisma, source, async (tx, { batchId, rows }) => {
    const r = mustFind(rows, key);
    const merged = rows.filter((x) => x.mergedIntoKey === key);
    for (const m of merged) {
      await setRow(tx, batchId, m.key, { mergedIntoKey: null });
      // Children that were moved here by the merge go back.
      for (const c of rows.filter((x) => x.editedParentKey === key && x.parentKey === m.key)) await setRow(tx, batchId, c.key, { editedParentKey: null });
    }
    const splitRows = rows.filter((x) => x.splitFromKey === key && x.isUserCreated);
    if (splitRows.length) await tx.importItem.deleteMany({ where: { batchId, key: { in: splitRows.map((s) => s.key) } } });
    if (r.isUserCreated) {
      await tx.importItem.delete({ where: { batchId_key: { batchId, key } } });
      return { removed: true };
    }
    await setRow(tx, batchId, key, { decision: 'PENDING', editedTitle: null, editedParentKey: null, rejectReason: null, note: null, decidedAt: null });
    return { removed: false };
  });
}

// ───────────────────────── Finalise ─────────────────────────

export async function finaliseCheck(prisma: PrismaClient, source: ImportSourceKey) {
  const batch = await batchOf(prisma, source);
  const rows = await rowsOf(prisma, batch.id);
  const problems = finaliseProblems(rows);
  return { finalized: !!batch.finalizedAt, problems: problems.slice(0, 200), problemCount: problems.length, keep: rows.filter(isKept).length };
}

/** Create SyllabusNodes from every kept row, in one transaction. Caller takes a backup first. */
export async function finalise(prisma: PrismaClient, source: ImportSourceKey) {
  const batch = await batchOf(prisma, source);
  assertEditable(batch);
  const rows = await rowsOf(prisma, batch.id);
  const problems = finaliseProblems(rows);
  if (problems.length) throw new ImportError(`${problems.length} row(s) still need attention before finalising.`);

  const subjectsDb = await prisma.subject.findMany({ select: { id: true, key: true } });
  const subjectId = new Map(subjectsDb.map((s) => [s.key, s.id]));
  const kept = rows.filter(isKept);
  const bySubject = new Map<string, typeof kept>();
  for (const r of kept) (bySubject.get(r.subjectKey) ?? bySubject.set(r.subjectKey, []).get(r.subjectKey)!).push(r);
  const mergedTexts = new Map<string, string[]>();
  for (const r of rows) if (r.mergedIntoKey) (mergedTexts.get(r.mergedIntoKey) ?? mergedTexts.set(r.mergedIntoKey, []).get(r.mergedIntoKey)!).push(r.rawText);

  return prisma.$transaction(
    async (tx) => {
      let created = 0;
      for (const [subjectKey, list] of bySubject) {
        const sid = subjectId.get(subjectKey);
        if (!sid) throw new ImportError(`Unknown subject "${subjectKey}" in import file.`);
        const existingTop = await tx.syllabusNode.count({ where: { subjectId: sid, parentId: null, deletedAt: null } });
        const idx = indexTree(list);
        const nodeIdOf = new Map<string, string>();
        let order = existingTop;
        for (const { row, depth } of flatten(idx)) {
          const p = effectiveParent(row);
          const node = await tx.syllabusNode.create({
            data: {
              subjectId: sid,
              parentId: p ? nodeIdOf.get(p)! : null,
              kind: kindForDepth(row, depth),
              title: effectiveTitle(row),
              originalTitle: row.originalTitle ?? (row.editedTitle ? row.proposedTitle : null),
              sortOrder: order++,
              sourceKind: source as SourceKind,
              sourceFile: row.sourceFile,
              sourcePage: row.sourcePage,
              sourceRef: row.sourceRef,
              sourceText: [row.rawText, ...(mergedTexts.get(row.key) ?? [])].join(' ⏎ '),
              reviewStatus: row.decision === 'FLAGGED' ? 'FLAGGED' : 'APPROVED',
              notes: row.note,
            },
          });
          nodeIdOf.set(row.key, node.id);
          await tx.importItem.update({ where: { id: row.id }, data: { nodeId: node.id } });
          created++;
        }
      }
      await tx.importBatch.update({ where: { id: batch.id }, data: { finalizedAt: new Date() } });
      await tx.auditLog.create({ data: { entityType: 'ImportBatch', entityId: batch.id, action: 'import-finalise', changes: { source, nodesCreated: created, rejected: rows.filter((r) => r.decision === 'REJECTED').length } } });
      return { created };
    },
    { timeout: 300_000, maxWait: 20_000 },
  );
}

// ───────────────────────── Source documents ─────────────────────────

const linesCache = new Map<string, SourceLine[]>();

export function sourceLines(dir: string, source: ImportSourceKey, page: number) {
  const f = IMPORT_FILES[source].linesFile;
  if (!f) return [];
  let lines = linesCache.get(f);
  if (!lines) {
    const path = join(dir, f);
    if (!existsSync(path)) return [];
    lines = (JSON.parse(readFileSync(path, 'utf8')) as { lines: SourceLine[] }).lines;
    linesCache.set(f, lines);
  }
  return lines.filter((l) => l.page === page).map((l) => ({ text: l.text, x: l.x, y: l.y, col: l.col, marker: l.marker, size: l.size }));
}

/** Local copies of the source PDFs for the page viewer (DECISIONS D-032). */
export function sourcesDir(dataDir: string) {
  return join(dataDir, 'sources');
}

export function sourcePdfStatus(dataDir: string) {
  const dir = sourcesDir(dataDir);
  return (Object.keys(IMPORT_FILES) as ImportSourceKey[]).map((s) => ({ source: s, file: IMPORT_FILES[s].pdf, available: existsSync(join(dir, IMPORT_FILES[s].pdf)) }));
}

/** Copy any missing source PDFs from the Downloads folder. */
export function installSourcePdfs(dataDir: string, fromDir = join(homedir(), 'Downloads')) {
  const dir = sourcesDir(dataDir);
  mkdirSync(dir, { recursive: true });
  const copied: string[] = [];
  const missing: string[] = [];
  for (const s of Object.keys(IMPORT_FILES) as ImportSourceKey[]) {
    const name = IMPORT_FILES[s].pdf;
    if (existsSync(join(dir, name))) continue;
    const from = join(fromDir, name);
    if (existsSync(from)) {
      copyFileSync(from, join(dir, name));
      copied.push(name);
    } else missing.push(name);
  }
  return { copied, missing, directory: dir };
}
