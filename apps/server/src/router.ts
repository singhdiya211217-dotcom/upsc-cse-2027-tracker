import { daysUntil, stageDatesSchema, studyTargetsSchema, timezoneSchema, weeklyTargetMinutes, localDateString } from '@upsc/core';
import { createPrisma, type Prisma } from '@upsc/db';
import { initTRPC, TRPCError } from '@trpc/server';
import { existsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { APP_VERSION, backupDirOf, type AppContext } from './app.js';
import { createBackup, listBackups, readBackup, restoreBackup } from './backup.js';
import { log } from './log.js';
import { friendlyFsError, friendlyValidation } from './errors.js';
import { runIntegrityCheck } from './integrity.js';
import { ensureOptionalPaperLinks, seedStructure } from './seed.js';
import * as imp from './syllabusImport.js';
import * as ed from './syllabusEditor.js';
import * as res from './resources.js';
import * as st from './studyTime.js';
import * as pl from './planner.js';
import * as rv from './revision.js';
import * as pr from './practice.js';
import * as mn from './mains.js';
import * as iv from './interview.js';
import * as an from './analytics.js';
import * as cu from './customise.js';
import * as al from './alertsService.js';
import * as ex from './exports.js';
import { autoBackup, verifyBackup } from './backup.js';
import { mkdirSync as mkdirSync_ } from 'node:fs';
import { dirname, join as joinPath } from 'node:path';
import { loadSnapshot, pathOf } from './syllabusData.js';

export interface TrpcContext {
  app: AppContext;
}

const t = initTRPC.context<TrpcContext>().create({
  // Validation errors read as sentences instead of raw JSON (Phase 11).
  errorFormatter: ({ shape, error }) => {
    const v = error.code === 'BAD_REQUEST' ? friendlyValidation(error.cause) : null;
    return v ? { ...shape, message: v } : shape;
  },
});

const procedure = t.procedure.use(async ({ ctx, next, path }) => {
  if (ctx.app.maintenance) {
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'A restore is in progress. Please wait a moment.' });
  }
  const res = await next();
  if (!res.ok) {
    const cause = res.error.cause;
    const fs = friendlyFsError(cause);
    if (fs) throw new TRPCError({ code: 'BAD_REQUEST', message: fs, cause });
    // Unexpected failures are logged by procedure and error type only — never inputs or user text.
    if (res.error.code === 'INTERNAL_SERVER_ERROR') log('error', 'Request failed', { path, error: cause?.name ?? 'Error', code: (cause as { code?: unknown } | undefined)?.code });
  }
  return res;
});

const dateOnly = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDbDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

async function audit(
  tx: Prisma.TransactionClient,
  entityType: string,
  entityId: string,
  action: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  reason?: string,
) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = { from: before[k] ?? null, to: after[k] };
  }
  if (Object.keys(changes).length === 0) return;
  await tx.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue, reason: reason ?? null } });
}

async function getProfile(ctx: TrpcContext) {
  const p = await ctx.app.prisma.profile.findFirst();
  if (!p) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Profile missing — database not seeded.' });
  return p;
}

async function activeCycle(ctx: TrpcContext) {
  return ctx.app.prisma.examCycle.findFirst({
    where: { isActive: true },
    include: {
      stages: {
        orderBy: { kind: 'asc' },
        include: { papers: { orderBy: { sortOrder: 'asc' } } },
      },
    },
  });
}

const settingsRouter = t.router({
  get: procedure.query(async ({ ctx }) => {
    const p = await getProfile(ctx);
    const cycle = await activeCycle(ctx);
    return {
      timezone: p.timezone,
      targets: {
        dailyTargetMinutes: p.dailyTargetMinutes,
        weeklyTargetMinutesOverride: p.weeklyTargetMinutesOverride,
        fixedRestDays: p.fixedRestDays,
      },
      weeklyTargetMinutes: weeklyTargetMinutes({
        dailyTargetMinutes: p.dailyTargetMinutes,
        weeklyTargetMinutesOverride: p.weeklyTargetMinutesOverride,
        fixedRestDays: p.fixedRestDays,
      }),
      backupDirectory: p.backupDirectory,
      defaultBackupDirectory: ctx.app.paths.defaultBackupDir,
      activeThemeId: p.activeThemeId,
      coachingInstitute: p.coachingInstitute,
      streakMinutes: p.streakMinutes,
      longSessionMinutes: p.longSessionMinutes,
      mcqRules: { mcqWeakThreshold: p.mcqWeakThreshold, mcqWeakMinAttempts: p.mcqWeakMinAttempts },
      revisionRules: { revisionGraceDays: p.revisionGraceDays, poorScoreThreshold: p.poorScoreThreshold, weakStreak: p.weakStreak },
      cycle: cycle && {
        id: cycle.id,
        name: cycle.name,
        stages: cycle.stages.map((s) => ({
          id: s.id,
          kind: s.kind,
          startDate: dateOnly(s.startDate),
          endDate: dateOnly(s.endDate),
          papers: s.papers.map((pp) => ({ id: pp.id, code: pp.code, name: pp.name, maxMarks: pp.maxMarks, isQualifying: pp.isQualifying })),
        })),
      },
    };
  }),

  updateTargets: procedure.input(studyTargetsSchema).mutation(async ({ ctx, input }) => {
    const p = await getProfile(ctx);
    const fixedRestDays = [...new Set(input.fixedRestDays)].sort();
    await ctx.app.prisma.$transaction(async (tx) => {
      await tx.profile.update({ where: { id: p.id }, data: { ...input, fixedRestDays } });
      await audit(tx, 'Profile', p.id, 'update-targets',
        { dailyTargetMinutes: p.dailyTargetMinutes, weeklyTargetMinutesOverride: p.weeklyTargetMinutesOverride, fixedRestDays: p.fixedRestDays },
        { ...input, fixedRestDays });
    });
    return { ok: true };
  }),

  updateTimezone: procedure.input(z.object({ timezone: timezoneSchema })).mutation(async ({ ctx, input }) => {
    const p = await getProfile(ctx);
    await ctx.app.prisma.$transaction(async (tx) => {
      await tx.profile.update({ where: { id: p.id }, data: { timezone: input.timezone } });
      await audit(tx, 'Profile', p.id, 'update-timezone', { timezone: p.timezone }, { timezone: input.timezone });
    });
    return { ok: true };
  }),

  updateStageDates: procedure
    .input(z.object({ stageId: z.string().uuid(), dates: stageDatesSchema }))
    .mutation(async ({ ctx, input }) => {
      const stage = await ctx.app.prisma.examStage.findUnique({ where: { id: input.stageId } });
      if (!stage) throw new TRPCError({ code: 'NOT_FOUND', message: 'Exam stage not found' });
      await ctx.app.prisma.$transaction(async (tx) => {
        await tx.examStage.update({
          where: { id: stage.id },
          data: { startDate: toDbDate(input.dates.startDate), endDate: toDbDate(input.dates.endDate) },
        });
        await audit(tx, 'ExamStage', stage.id, 'update-dates',
          { startDate: dateOnly(stage.startDate), endDate: dateOnly(stage.endDate) },
          { startDate: input.dates.startDate, endDate: input.dates.endDate });
      });
      return { ok: true };
    }),

  setBackupDirectory: procedure
    .input(z.object({ path: z.string().min(1).max(500).nullable() }))
    .mutation(async ({ ctx, input }) => {
      if (input.path !== null) {
        if (!isAbsolute(input.path)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a full folder path.' });
        if (existsSync(input.path) && !statSync(input.path).isDirectory()) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'That path is a file, not a folder.' });
        }
      }
      const p = await getProfile(ctx);
      await ctx.app.prisma.$transaction(async (tx) => {
        await tx.profile.update({ where: { id: p.id }, data: { backupDirectory: input.path } });
        await audit(tx, 'Profile', p.id, 'update-backup-dir', { backupDirectory: p.backupDirectory }, { backupDirectory: input.path });
      });
      return { ok: true };
    }),

  setTheme: procedure.input(z.object({ themeId: z.string().max(50).nullable() })).mutation(async ({ ctx, input }) => {
    const p = await getProfile(ctx);
    await ctx.app.prisma.$transaction(async (tx) => {
      await tx.profile.update({ where: { id: p.id }, data: { activeThemeId: input.themeId } });
      await audit(tx, 'Profile', p.id, 'set-theme', { activeThemeId: p.activeThemeId }, { activeThemeId: input.themeId });
    });
    return { ok: true };
  }),

  /** Default institute for coaching-type resources (D-052). */
  setTimeRules: procedure
    .input(z.object({ streakMinutes: z.number().int().min(1).max(24 * 60), longSessionMinutes: z.number().int().min(30).max(24 * 60) }))
    .mutation(async ({ ctx, input }) => {
      const p = await getProfile(ctx);
      await ctx.app.prisma.$transaction(async (tx) => {
        await tx.profile.update({ where: { id: p.id }, data: input });
        await audit(tx, 'Profile', p.id, 'time-rules', { streakMinutes: p.streakMinutes, longSessionMinutes: p.longSessionMinutes }, input);
      });
      return { ok: true };
    }),

  setCoachingInstitute: procedure.input(z.object({ name: z.string().trim().max(200).nullable() })).mutation(async ({ ctx, input }) => {
    const p = await getProfile(ctx);
    const name = input.name ? input.name : null;
    await ctx.app.prisma.$transaction(async (tx) => {
      await tx.profile.update({ where: { id: p.id }, data: { coachingInstitute: name } });
      await audit(tx, 'Profile', p.id, 'set-institute', { coachingInstitute: p.coachingInstitute }, { coachingInstitute: name });
    });
    return { ok: true };
  }),
});

const dashboardRouter = t.router({
  summary: procedure.query(async ({ ctx }) => {
    const p = await getProfile(ctx);
    const cycle = await activeCycle(ctx);
    const now = new Date();
    const countdowns = (cycle?.stages ?? []).map((s) => ({
      kind: s.kind,
      date: dateOnly(s.startDate),
      daysLeft: s.startDate ? daysUntil(dateOnly(s.startDate)!, now, p.timezone) : null,
    }));
    const [subjects, nodes] = await Promise.all([
      ctx.app.prisma.subject.count({ where: { deletedAt: null } }),
      ctx.app.prisma.syllabusNode.count({ where: { deletedAt: null } }),
    ]);
    const backups = listBackups(await backupDirOf(ctx.app));
    return {
      today: localDateString(now, p.timezone),
      timezone: p.timezone,
      cycleName: cycle?.name ?? null,
      countdowns,
      dailyTargetMinutes: p.dailyTargetMinutes,
      weeklyTargetMinutes: weeklyTargetMinutes({
        dailyTargetMinutes: p.dailyTargetMinutes,
        weeklyTargetMinutesOverride: p.weeklyTargetMinutesOverride,
        fixedRestDays: p.fixedRestDays,
      }),
      syllabus: { subjects, nodes },
      lastBackup: backups[0] ? { createdAt: backups[0].createdAt, reason: backups[0].reason } : null,
    };
  }),
});

const examRouter = t.router({
  subjects: procedure.query(({ ctx }) =>
    ctx.app.prisma.subject.findMany({
      where: { deletedAt: null },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, key: true, name: true, isOptional: true, _count: { select: { nodes: { where: { deletedAt: null } } } } },
    }),
  ),
});

const backupRouter = t.router({
  list: procedure.query(async ({ ctx }) => {
    const dir = await backupDirOf(ctx.app);
    return { directory: dir, backups: listBackups(dir) };
  }),

  create: procedure.mutation(async ({ ctx }) => {
    const dir = await backupDirOf(ctx.app);
    const b = await createBackup({ connectionString: ctx.app.db.connectionString, backupDir: dir, reason: 'manual', appVersion: APP_VERSION });
    log('info', 'Manual backup written', { file: b.fileName });
    return b;
  }),

  inspect: procedure.input(z.object({ path: z.string().min(1) })).query(({ input }) => {
    try {
      const b = readBackup(input.path);
      return { createdAt: b.createdAt, reason: b.reason, appVersion: b.appVersion, migrations: b.migrations, rowCounts: b.rowCounts };
    } catch (err) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: (err as Error).message });
    }
  }),

  verify: procedure.input(z.object({ path: z.string().min(1) })).query(({ input }) => {
    try {
      return verifyBackup(input.path);
    } catch (e) {
      return { ok: false, createdAt: null, reason: null, migrations: 0, tables: 0, rows: 0, problems: [(e as Error).message] };
    }
  }),
  autoSettings: procedure.query(({ ctx }) => backupKeep(ctx)),
  setAutoSettings: procedure.input(z.object({ enabled: z.boolean(), keep: z.number().int().min(1).max(365) })).mutation(async ({ ctx, input }) => {
    await ctx.app.prisma.appSetting.upsert({ where: { key: 'backup.auto' }, create: { key: 'backup.auto', value: input }, update: { value: input } });
    return { ok: true };
  }),
  autoIfDue: procedure.mutation(async ({ ctx }) => {
    const cfg = await backupKeep(ctx);
    if (!cfg.enabled) return { created: null, removed: [] as string[] };
    const p = await getProfile(ctx);
    return autoBackup({ connectionString: ctx.app.db.connectionString, backupDir: await backupDirOf(ctx.app), appVersion: APP_VERSION, today: localDateString(new Date(), p.timezone), localDate: (iso) => localDateString(new Date(iso), p.timezone), keep: cfg.keep });
  }),
  restore: procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
    const app = ctx.app;
    let backup;
    try {
      backup = readBackup(input.path);
    } catch (err) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: (err as Error).message });
    }
    const dir = await backupDirOf(app);
    // Safety net: snapshot the current data before replacing it.
    const safety = await createBackup({ connectionString: app.db.connectionString, backupDir: dir, reason: 'pre-restore', appVersion: APP_VERSION });
    app.maintenance = true;
    await app.prisma.$disconnect();
    try {
      const result = await restoreBackup({ connectionString: app.db.connectionString, backup, knownMigrations: app.migrations });
      log('info', 'Restore completed', { rows: result.restoredRows, appliedAfter: result.appliedAfter });
      return { ...result, safetyBackup: safety.fileName };
    } finally {
      app.prisma = createPrisma(app.db.connectionString);
      await seedStructure(app.prisma).catch((err) => log('error', 'Re-seed after restore failed', { error: String(err) }));
      app.maintenance = false;
    }
  }),
});

const sourceKey = z.enum(['COMPILATION', 'HISTORY_OPTIONAL', 'OFFICIAL']);
const rowKey = z.string().regex(/^[0-9a-f]{16}$/);

/** Map import-domain errors to user-facing BAD_REQUEST errors. */
async function importCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof imp.ImportError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const syllabusImportRouter = t.router({
  status: procedure.query(({ ctx }) => imp.status(ctx.app.prisma, imp.defaultImportDir())),
  load: procedure.input(z.object({ source: sourceKey })).mutation(({ ctx, input }) =>
    importCall(() => imp.loadSource(ctx.app.prisma, imp.defaultImportDir(), input.source)),
  ),
  subjects: procedure.input(z.object({ source: sourceKey })).query(({ ctx, input }) => importCall(() => imp.subjects(ctx.app.prisma, input.source))),
  rows: procedure
    .input(z.object({ source: sourceKey, subjectKey: z.string().min(1).max(60) }))
    .query(({ ctx, input }) => importCall(() => imp.subjectRows(ctx.app.prisma, input.source, input.subjectKey))),
  approve: procedure.input(z.object({ source: sourceKey, keys: z.array(rowKey).min(1).max(5000) })).mutation(({ ctx, input }) =>
    importCall(() => imp.approve(ctx.app.prisma, input.source, input.keys)),
  ),
  approveClean: procedure
    .input(z.object({ source: sourceKey, subjectKey: z.string().min(1).max(60), rootKey: rowKey.nullable() }))
    .mutation(({ ctx, input }) => importCall(() => imp.approveClean(ctx.app.prisma, input.source, input.subjectKey, input.rootKey))),
  flag: procedure.input(z.object({ source: sourceKey, key: rowKey, note: z.string().max(1000).nullable() })).mutation(({ ctx, input }) =>
    importCall(() => imp.flag(ctx.app.prisma, input.source, input.key, input.note)),
  ),
  rename: procedure.input(z.object({ source: sourceKey, key: rowKey, title: z.string().min(1).max(1000) })).mutation(({ ctx, input }) =>
    importCall(() => imp.rename(ctx.app.prisma, input.source, input.key, input.title)),
  ),
  reject: procedure
    .input(z.object({ source: sourceKey, key: rowKey, reason: z.string().trim().min(1, 'Give a short reason').max(500), withChildren: z.boolean() }))
    .mutation(({ ctx, input }) => importCall(() => imp.reject(ctx.app.prisma, input.source, input.key, input.reason, input.withChildren))),
  indent: procedure.input(z.object({ source: sourceKey, key: rowKey })).mutation(({ ctx, input }) => importCall(() => imp.indent(ctx.app.prisma, input.source, input.key))),
  outdent: procedure.input(z.object({ source: sourceKey, key: rowKey })).mutation(({ ctx, input }) => importCall(() => imp.outdent(ctx.app.prisma, input.source, input.key))),
  mergeNext: procedure.input(z.object({ source: sourceKey, key: rowKey })).mutation(({ ctx, input }) => importCall(() => imp.mergeNext(ctx.app.prisma, input.source, input.key))),
  split: procedure
    .input(z.object({ source: sourceKey, key: rowKey, parts: z.array(z.string().max(1000)).min(2).max(30) }))
    .mutation(({ ctx, input }) => importCall(() => imp.split(ctx.app.prisma, input.source, input.key, input.parts))),
  undo: procedure.input(z.object({ source: sourceKey, key: rowKey })).mutation(({ ctx, input }) => importCall(() => imp.undo(ctx.app.prisma, input.source, input.key))),
  finaliseCheck: procedure.input(z.object({ source: sourceKey })).query(({ ctx, input }) => importCall(() => imp.finaliseCheck(ctx.app.prisma, input.source))),
  finalise: procedure.input(z.object({ source: sourceKey })).mutation(({ ctx, input }) =>
    importCall(async () => {
      const check = await imp.finaliseCheck(ctx.app.prisma, input.source);
      if (check.problemCount) throw new imp.ImportError(`${check.problemCount} row(s) still need attention before finalising.`);
      const backup = await createBackup({ connectionString: ctx.app.db.connectionString, backupDir: await backupDirOf(ctx.app), reason: 'pre-import', appVersion: APP_VERSION });
      const result = await imp.finalise(ctx.app.prisma, input.source);
      await ensureOptionalPaperLinks(ctx.app.prisma);
      log('info', 'Import finalised', { source: input.source, nodes: result.created, backup: backup.fileName });
      return { ...result, backup: backup.fileName };
    }),
  ),
  sourceLines: procedure
    .input(z.object({ source: sourceKey, page: z.number().int().min(1).max(2000) }))
    .query(({ input }) => imp.sourceLines(imp.defaultImportDir(), input.source, input.page)),
  pdfStatus: procedure.query(({ ctx }) => imp.sourcePdfStatus(ctx.app.paths.dataDir)),
  installPdfs: procedure.mutation(({ ctx }) => imp.installSourcePdfs(ctx.app.paths.dataDir)),
});

const syllabusRouter = t.router({
  /** All live nodes of a subject (read-only in 2A; the editor arrives in 2B). */
  tree: procedure.input(z.object({ subjectKey: z.string().min(1).max(60) })).query(async ({ ctx, input }) => {
    const subject = await ctx.app.prisma.subject.findUnique({ where: { key: input.subjectKey } });
    if (!subject) throw new TRPCError({ code: 'NOT_FOUND', message: 'Unknown subject' });
    const nodes = await ctx.app.prisma.syllabusNode.findMany({
      where: { subjectId: subject.id, deletedAt: null },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, parentId: true, kind: true, title: true, originalTitle: true, sourceKind: true, sourceFile: true, sourcePage: true, sourceRef: true, sourceText: true, reviewStatus: true, notes: true },
    });
    return { subject: { key: subject.key, name: subject.name }, nodes };
  }),
});

// ───────────────────────── Syllabus editor & coverage (Phase 2B) ─────────────────────────

const id = z.string().uuid();
const paperCode = z.string().regex(/^(PRE|MAINS)_[A-Z0-9]+$/);
const scopeSchema = z.object({
  subjectKey: z.string().max(60).optional(),
  rootId: id.optional(),
  paperCode: paperCode.optional(),
  stage: z.enum(['PRELIMS', 'MAINS']).optional(),
});

async function editorCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ed.EditorError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const metric = (m: { kind: 'value'; value: number; numerator: number; denominator: number } | { kind: 'no-data'; reason: string }) =>
  m.kind === 'value' ? { kind: 'value' as const, value: m.value } : m;

const editorRouter = t.router({
  papers: procedure.query(async ({ ctx }) => {
    const s = await loadSnapshot(ctx.app.prisma);
    return s.papers.map((p) => ({ id: p.id, code: p.code, name: p.name, stage: p.stage.kind }));
  }),

  /** Coverage for every subject plus overall, per stage and per paper. */
  overview: procedure.query(async ({ ctx }) => {
    const s = await loadSnapshot(ctx.app.prisma);
    const sum = (scope: Parameters<typeof s.coverage>[0]) => {
      const c = s.coverage(scope);
      return { completion: metric(c.completion), partial: metric(c.partial), leafCount: c.leafCount, completeCount: c.completeCount };
    };
    return {
      overall: sum({}),
      stages: { PRELIMS: sum({ stage: 'PRELIMS' }), MAINS: sum({ stage: 'MAINS' }) },
      papers: s.papers.map((p) => ({ code: p.code, name: p.name, ...sum({ paperCode: p.code }) })),
      subjects: s.subjects.map((sub) => ({
        key: sub.key,
        name: sub.name,
        isOptional: sub.isOptional,
        weight: sub.weight === null ? null : Number(sub.weight),
        papers: s.subjectPapers[sub.key] ?? [],
        nodeCount: s.nodes.filter((n) => n.subjectKey === sub.key).length,
        ...sum({ subjectKey: sub.key }),
      })),
      flaggedCount: s.nodes.filter((n) => n.reviewStatus === 'FLAGGED').length,
    };
  }),

  /** A subject's tree with per-node progress, papers and weights. */
  subjectTree: procedure.input(z.object({ subjectKey: z.string().min(1).max(60) })).query(async ({ ctx, input }) => {
    const s = await loadSnapshot(ctx.app.prisma);
    const subject = s.subjects.find((x) => x.key === input.subjectKey);
    if (!subject) throw new TRPCError({ code: 'NOT_FOUND', message: 'Unknown subject' });
    const cov = s.coverage({ subjectKey: input.subjectKey });
    const share = new Map(cov.rows.map((r) => [r.id, r]));
    const nodes = s.nodes.filter((n) => n.subjectKey === input.subjectKey);
    // Aggregate leaf shares bottom-up: subtree completion = Σ complete share / Σ share.
    const agg = new Map<string, { total: number; complete: number; partial: number; leaves: number; done: number }>();
    const visit = (nid: string): { total: number; complete: number; partial: number; leaves: number; done: number } => {
      const kids = s.childrenOf.get(nid) ?? [];
      let a = { total: 0, complete: 0, partial: 0, leaves: 0, done: 0 };
      if (!kids.length) {
        const r = share.get(nid);
        if (r) a = { total: r.share, complete: r.complete ? r.share : 0, partial: r.share * (r.complete ? 1 : r.fraction ?? 0), leaves: 1, done: r.complete ? 1 : 0 };
      } else for (const k of kids) {
        const c = visit(k.id);
        a = { total: a.total + c.total, complete: a.complete + c.complete, partial: a.partial + c.partial, leaves: a.leaves + c.leaves, done: a.done + c.done };
      }
      agg.set(nid, a);
      return a;
    };
    for (const n of nodes.filter((x) => x.parentId === null)) visit(n.id);
    const explicit = new Map<string, { code: string; excluded: boolean }[]>();
    for (const l of s.links) if (nodes.some((n) => n.id === l.nodeId)) (explicit.get(l.nodeId) ?? explicit.set(l.nodeId, []).get(l.nodeId)!).push({ code: l.paper.code, excluded: l.excluded });
    return {
      subject: { key: subject.key, name: subject.name, weight: subject.weight === null ? null : Number(subject.weight), papers: s.subjectPapers[subject.key] ?? [] },
      completion: metric(cov.completion),
      partial: metric(cov.partial),
      nodes: nodes.map((n) => {
        const a = agg.get(n.id) ?? { total: 0, complete: 0, partial: 0, leaves: 0, done: 0 };
        const leaf = s.isLeaf(n.id);
        const c = leaf ? s.completionOf(n.id) : null;
        return {
          id: n.id,
          parentId: n.parentId,
          kind: n.kind,
          title: n.title,
          originalTitle: n.originalTitle,
          priority: n.priority,
          difficulty: n.difficulty,
          reviewStatus: n.reviewStatus,
          sourceKind: n.sourceKind,
          sourcePage: n.sourcePage,
          weight: n.weight === null ? null : Number(n.weight),
          leaf,
          leafCount: a.leaves,
          doneCount: a.done,
          completion: a.total > 0 ? (a.complete / a.total) * 100 : null,
          partial: a.total > 0 ? (a.partial / a.total) * 100 : null,
          status: leaf ? s.statusOf(n.id) : null,
          checklist: c ? { done: c.done, applicable: c.applicable, mandatoryDone: c.mandatoryDone, mandatoryApplicable: c.mandatoryApplicable } : null,
          papers: [...(s.papersByNode.get(n.id) ?? [])],
          explicitPapers: explicit.get(n.id) ?? [],
          linked: s.groupOf.has(n.id),
        };
      }),
    };
  }),

  /** Everything about one topic for the detail panel. */
  topic: procedure.input(z.object({ id })).query(async ({ ctx, input }) => {
    const s = await loadSnapshot(ctx.app.prisma);
    const n = s.nodeById.get(input.id);
    if (!n) throw new TRPCError({ code: 'NOT_FOUND', message: 'Topic not found' });
    const leaf = s.isLeaf(n.id);
    const p = s.progressByNode.get(n.id);
    const group = s.groupOf.get(n.id);
    const linked = group ? [...s.groupOf.entries()].filter(([nid, g]) => g === group && nid !== n.id).map(([nid]) => ({ id: nid, path: pathOf(s, nid), subject: s.nodeById.get(nid)?.subjectKey })) : [];
    // Where each effective paper comes from.
    const ancestors: typeof n[] = [];
    for (let cur = n.parentId ? s.nodeById.get(n.parentId) : undefined; cur; cur = cur.parentId ? s.nodeById.get(cur.parentId) : undefined) ancestors.unshift(cur);
    const chain = [...ancestors, n];
    const origin = (code: string) => {
      let from = (s.subjectPapers[n.subjectKey] ?? []).includes(code) ? 'subject' : null;
      for (const a of chain) {
        const l = s.links.find((x) => x.nodeId === a.id && x.paper.code === code);
        if (l) from = l.excluded ? null : a.id === n.id ? 'here' : `inherited:${a.title}`;
      }
      return from;
    };
    return {
      id: n.id,
      subjectKey: n.subjectKey,
      path: pathOf(s, n.id),
      title: n.title,
      originalTitle: n.originalTitle,
      description: n.description,
      notes: n.notes,
      priority: n.priority,
      difficulty: n.difficulty,
      kind: n.kind,
      reviewStatus: n.reviewStatus,
      source: { kind: n.sourceKind, file: n.sourceFile, page: n.sourcePage, ref: n.sourceRef, text: n.sourceText },
      weight: n.weight === null ? null : Number(n.weight),
      leaf,
      childCount: (s.childrenOf.get(n.id) ?? []).length,
      papers: s.papers.map((pp) => {
        const here = s.links.find((l) => l.nodeId === n.id && l.paper.code === pp.code);
        return { code: pp.code, name: pp.name, effective: (s.papersByNode.get(n.id) ?? new Set()).has(pp.code), override: here ? (here.excluded ? 'exclude' : 'add') : null, origin: origin(pp.code) };
      }),
      checklist: leaf ? s.checklistOf(n.id) : [],
      completion: leaf ? s.completionOf(n.id) : null,
      status: leaf ? s.statusOf(n.id) : null,
      manualStatus: p?.manualStatus ?? null,
      override: p?.manualComplete ?? null,
      overrideReason: p?.overrideReason ?? null,
      firstStudiedAt: p?.firstStudiedAt?.toISOString() ?? null,
      linked,
    };
  }),

  /** Coverage with a full drill-down: every included topic, its share, and its state. */
  coverage: procedure.input(scopeSchema).query(async ({ ctx, input }) => {
    const s = await loadSnapshot(ctx.app.prisma);
    const c = s.coverage(input);
    const titleOf = (nid: string) => s.nodeById.get(nid)?.title ?? '?';
    return {
      completion: c.completion,
      partial: c.partial,
      leafCount: c.leafCount,
      completeCount: c.completeCount,
      completeShare: c.completeWeight,
      rows: c.rows
        .map((r) => ({
          id: r.id,
          subject: s.subjects.find((x) => x.key === r.subjectKey)?.name ?? r.subjectKey,
          path: pathOf(s, r.id).slice(0, -1).join(' › '),
          title: titleOf(r.id),
          sharePct: r.share * 100,
          complete: r.complete,
          fractionPct: r.fraction === null ? null : r.fraction * 100,
          linked: r.linkedIds.map(titleOf),
        }))
        .sort((a, b) => Number(b.complete) - Number(a.complete) || b.sharePct - a.sharePct),
    };
  }),

  search: procedure.input(z.object({ q: z.string().min(2).max(100) })).query(async ({ ctx, input }) => {
    const nodes = await ctx.app.prisma.syllabusNode.findMany({
      where: { deletedAt: null, title: { contains: input.q, mode: 'insensitive' } },
      take: 40,
      include: { subject: true, parent: { select: { title: true } } },
      orderBy: { sortOrder: 'asc' },
    });
    return nodes.map((n) => ({ id: n.id, title: n.title, subject: n.subject.name, subjectKey: n.subject.key, parent: n.parent?.title ?? null }));
  }),

  trash: procedure.query(({ ctx }) => ed.trash(ctx.app.prisma)),
  checklistTemplate: procedure.query(async ({ ctx }) => {
    const tpl = await ctx.app.prisma.checklistTemplate.findFirst({ where: { isDefault: true }, include: { items: { where: { retiredAt: null }, orderBy: { sortOrder: 'asc' } } } });
    return tpl?.items.map((i) => ({ id: i.id, label: i.label, mandatory: i.mandatory, appliesTo: i.appliesTo })) ?? [];
  }),

  // ── mutations ──
  create: procedure
    .input(z.object({ subjectKey: z.string().min(1).max(60), parentId: id.nullable(), title: z.string().min(1).max(500), index: z.number().int().min(0).optional(), asGroup: z.boolean().optional() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.createNode(ctx.app.prisma, input))),
  update: procedure
    .input(z.object({
      id,
      title: z.string().min(1).max(500).optional(),
      description: z.string().max(5000).nullable().optional(),
      notes: z.string().max(20000).nullable().optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).nullable().optional(),
      difficulty: z.number().int().min(1).max(5).nullable().optional(),
    }))
    .mutation(({ ctx, input }) => editorCall(() => ed.updateNode(ctx.app.prisma, input))),
  move: procedure
    .input(z.object({ id, parentId: id.nullable(), index: z.number().int().min(0), subjectKey: z.string().max(60).optional() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.moveNode(ctx.app.prisma, input))),
  delete: procedure.input(z.object({ id })).mutation(({ ctx, input }) => editorCall(() => ed.deleteNode(ctx.app.prisma, input.id))),
  restore: procedure.input(z.object({ id })).mutation(({ ctx, input }) => editorCall(() => ed.restoreNode(ctx.app.prisma, input.id))),
  setSubjectPapers: procedure
    .input(z.object({ subjectKey: z.string().min(1).max(60), papers: z.array(paperCode).max(20) }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setSubjectPapers(ctx.app.prisma, input.subjectKey, input.papers))),
  setNodePaper: procedure
    .input(z.object({ id, paper: paperCode, mode: z.enum(['add', 'exclude', 'inherit']) }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setNodePaper(ctx.app.prisma, input.id, input.paper, input.mode))),
  link: procedure.input(z.object({ ids: z.array(id).min(2).max(10) })).mutation(({ ctx, input }) => editorCall(() => ed.linkTopics(ctx.app.prisma, input.ids))),
  unlink: procedure.input(z.object({ id })).mutation(({ ctx, input }) => editorCall(() => ed.unlinkTopic(ctx.app.prisma, input.id))),
  setWeight: procedure
    .input(z.object({ target: z.enum(['subject', 'node']), id: z.string().min(1).max(60), weight: z.number().min(0).max(1e6).nullable() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setWeight(ctx.app.prisma, input))),
  upsertTemplateItem: procedure
    .input(z.object({ id: id.optional(), label: z.string().min(1).max(200), mandatory: z.boolean(), appliesTo: z.enum(['ALL', 'PRELIMS', 'MAINS']) }))
    .mutation(({ ctx, input }) => editorCall(() => ed.upsertTemplateItem(ctx.app.prisma, input))),
  retireTemplateItem: procedure.input(z.object({ id })).mutation(({ ctx, input }) => editorCall(() => ed.retireTemplateItem(ctx.app.prisma, input.id))),
  reorderTemplateItems: procedure.input(z.object({ ids: z.array(id).max(100) })).mutation(({ ctx, input }) => editorCall(() => ed.reorderTemplateItems(ctx.app.prisma, input.ids))),
  tick: procedure
    .input(z.object({ nodeId: id, itemId: z.string().min(1).max(60), done: z.boolean() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.tick(ctx.app.prisma, input))),
  addTopicItem: procedure
    .input(z.object({ nodeId: id, label: z.string().min(1).max(200), mandatory: z.boolean(), appliesTo: z.enum(['ALL', 'PRELIMS', 'MAINS']) }))
    .mutation(({ ctx, input }) => editorCall(() => ed.addTopicItem(ctx.app.prisma, input))),
  setTopicItemHidden: procedure
    .input(z.object({ nodeId: id, itemId: z.string().min(1).max(60), hidden: z.boolean() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setTopicItemHidden(ctx.app.prisma, input))),
  setManualStatus: procedure
    .input(z.object({ nodeId: id, status: z.enum(['NEEDS_REVISION', 'WEAK', 'ON_HOLD']).nullable() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setManualStatus(ctx.app.prisma, input.nodeId, input.status))),
  setOverride: procedure
    .input(z.object({ nodeId: id, complete: z.boolean().nullable(), reason: z.string().max(500).nullable() }))
    .mutation(({ ctx, input }) => editorCall(() => ed.setOverride(ctx.app.prisma, input))),
});

// ───────────────────────── Resources (Phase 3) ─────────────────────────

const resourceType = z.enum(res.RESOURCE_TYPES);
const primaryUnit = z.enum(['CHAPTER', 'SECTION', 'PAGE', 'LECTURE', 'ISSUE']);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const resourceFields = z.object({
  type: resourceType,
  name: z.string().min(1).max(300),
  author: z.string().max(200).nullable().optional(),
  publisher: z.string().max(200).nullable().optional(),
  institute: z.string().max(200).nullable().optional(),
  edition: z.string().max(100).nullable().optional(),
  primaryUnit: primaryUnit.optional(),
  totalPages: z.number().int().min(1).max(100000).nullable().optional(),
  filePath: z.string().max(1000).nullable().optional(),
  url: z.string().url().max(1000).nullable().optional(),
  notes: z.string().max(20000).nullable().optional(),
  subjectKeys: z.array(z.string().max(60)).max(20).optional(),
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'DROPPED']).optional(),
  startedOn: isoDay.nullable().optional(),
  completedOn: isoDay.nullable().optional(),
});

async function resourceCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof res.ResourceError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const resourcesRouter = t.router({
  list: procedure
    .input(z.object({ type: resourceType.optional(), subjectKey: z.string().max(60).optional(), status: z.string().max(20).optional(), q: z.string().max(100).optional(), deleted: z.boolean().optional() }))
    .query(({ ctx, input }) => res.list(ctx.app.prisma, input)),
  detail: procedure.input(z.object({ id })).query(({ ctx, input }) => resourceCall(() => res.detail(ctx.app.prisma, input.id))),
  overview: procedure.query(({ ctx }) => res.overview(ctx.app.prisma)),
  uncovered: procedure.input(z.object({ subjectKey: z.string().min(1).max(60) })).query(({ ctx, input }) => res.uncoveredTopics(ctx.app.prisma, input.subjectKey)),
  forTopic: procedure.input(z.object({ nodeId: id })).query(({ ctx, input }) => resourceCall(() => res.forTopic(ctx.app.prisma, input.nodeId))),

  create: procedure.input(resourceFields).mutation(({ ctx, input }) => resourceCall(() => res.create(ctx.app.prisma, input))),
  update: procedure.input(z.object({ id }).extend(resourceFields.partial().shape)).mutation(({ ctx, input }) => {
    const { id: rid, ...rest } = input;
    return resourceCall(() => res.update(ctx.app.prisma, rid, rest));
  }),
  delete: procedure.input(z.object({ id })).mutation(({ ctx, input }) => resourceCall(() => res.remove(ctx.app.prisma, input.id))),
  restore: procedure.input(z.object({ id })).mutation(({ ctx, input }) => resourceCall(() => res.restore(ctx.app.prisma, input.id))),

  pasteStructure: procedure.input(z.object({ id, text: z.string().min(1).max(200000) })).mutation(({ ctx, input }) => resourceCall(() => res.pasteStructure(ctx.app.prisma, input.id, input.text))),
  addNumbered: procedure
    .input(z.object({ id, kind: z.enum(['CHAPTER', 'LECTURE']), count: z.number().int().min(1).max(500), prefix: z.string().max(40) }))
    .mutation(({ ctx, input }) => resourceCall(() => res.addNumbered(ctx.app.prisma, input.id, input.kind, input.count, input.prefix))),
  addIssues: procedure
    .input(z.object({ id, from: isoDay, to: isoDay, every: z.enum(['day', 'month']) }))
    .mutation(({ ctx, input }) => resourceCall(() => res.addIssues(ctx.app.prisma, input.id, input.from, input.to, input.every))),
  addUnit: procedure
    .input(z.object({
      resourceId: id,
      parentId: id.nullable(),
      kind: z.enum(['CHAPTER', 'SECTION', 'LECTURE', 'ISSUE']),
      title: z.string().min(1).max(300),
      pageStart: z.number().int().min(1).nullable().optional(),
      pageEnd: z.number().int().min(1).nullable().optional(),
      durationMin: z.number().int().min(0).max(100000).nullable().optional(),
      issueDate: isoDay.nullable().optional(),
    }))
    .mutation(({ ctx, input }) => resourceCall(() => res.addUnit(ctx.app.prisma, input))),
  updateUnit: procedure
    .input(z.object({ unitId: id, title: z.string().min(1).max(300).optional(), pageStart: z.number().int().min(1).nullable().optional(), pageEnd: z.number().int().min(1).nullable().optional(), durationMin: z.number().int().min(0).max(100000).nullable().optional(), notes: z.string().max(5000).nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const { unitId, ...rest } = input;
      return resourceCall(() => res.updateUnit(ctx.app.prisma, unitId, rest));
    }),
  deleteUnit: procedure.input(z.object({ unitId: id })).mutation(({ ctx, input }) => resourceCall(() => res.deleteUnit(ctx.app.prisma, input.unitId))),
  moveUnit: procedure.input(z.object({ unitId: id, direction: z.enum(['up', 'down']) })).mutation(({ ctx, input }) => resourceCall(() => res.moveUnit(ctx.app.prisma, input.unitId, input.direction))),
  setUnitDone: procedure.input(z.object({ unitId: id, done: z.boolean(), on: isoDay.nullable().optional() })).mutation(({ ctx, input }) => resourceCall(() => res.setUnitDone(ctx.app.prisma, input.unitId, input.done, input.on))),
  addPageRange: procedure
    .input(z.object({ id, from: z.number().int().min(1), to: z.number().int().min(1), readOn: isoDay.nullable().optional() }))
    .mutation(({ ctx, input }) => resourceCall(() => res.addPageRange(ctx.app.prisma, input.id, input.from, input.to, input.readOn))),
  deletePageRange: procedure.input(z.object({ rangeId: id })).mutation(({ ctx, input }) => resourceCall(() => res.deletePageRange(ctx.app.prisma, input.rangeId))),
  link: procedure.input(z.object({ resourceId: id, unitId: id.nullable(), nodeIds: z.array(id).min(1).max(200) })).mutation(({ ctx, input }) => resourceCall(() => res.link(ctx.app.prisma, input))),
  unlink: procedure.input(z.object({ linkId: id })).mutation(({ ctx, input }) => resourceCall(() => res.unlink(ctx.app.prisma, input.linkId))),
});

// ───────────────────────── Study time & planner (Phase 4) ─────────────────────────

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Times look like 09:30');
const activity = z.enum(st.ACTIVITY_TYPES);
const sessionLinks = z.object({
  activityType: activity.optional(),
  subjectId: id.nullable().optional(),
  paperId: id.nullable().optional(),
  nodeId: id.nullable().optional(),
  resourceId: id.nullable().optional(),
  unitId: id.nullable().optional(),
  taskId: id.nullable().optional(),
  revisionId: id.nullable().optional(),
  description: z.string().max(500).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

async function timeCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof st.TimeError || err instanceof pl.PlanError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const timeRouter = t.router({
  current: procedure.query(({ ctx }) => st.current(ctx.app.prisma)),
  start: procedure.input(sessionLinks).mutation(({ ctx, input }) => timeCall(() => st.start(ctx.app.prisma, input))),
  pause: procedure.mutation(({ ctx }) => timeCall(() => st.pause(ctx.app.prisma))),
  resume: procedure.mutation(({ ctx }) => timeCall(() => st.resume(ctx.app.prisma))),
  updateCurrent: procedure.input(sessionLinks).mutation(({ ctx, input }) => timeCall(() => st.updateCurrent(ctx.app.prisma, input))),
  stop: procedure
    .input(z.object({ confirm: z.boolean().optional(), trimToMinutes: z.number().int().min(1).max(24 * 60).optional(), discard: z.boolean().optional() }))
    .mutation(({ ctx, input }) => timeCall(() => st.stop(ctx.app.prisma, input))),
  addManual: procedure
    .input(sessionLinks.extend({ date: day, startTime: hhmm.nullable().optional(), endTime: hhmm.nullable().optional(), durationMin: z.number().int().min(1).max(16 * 60).nullable().optional() }))
    .mutation(({ ctx, input }) => timeCall(() => st.addManual(ctx.app.prisma, input))),
  edit: procedure
    .input(sessionLinks.extend({ id, date: day.optional(), startTime: hhmm.nullable().optional(), endTime: hhmm.nullable().optional(), durationMin: z.number().int().min(1).max(16 * 60).nullable().optional(), activeMinutes: z.number().int().min(1).max(16 * 60).optional() }))
    .mutation(({ ctx, input }) => {
      const { id: sid, ...rest } = input;
      return timeCall(() => st.editSession(ctx.app.prisma, sid, rest));
    }),
  delete: procedure.input(z.object({ id })).mutation(({ ctx, input }) => timeCall(() => st.deleteSession(ctx.app.prisma, input.id))),
  timeline: procedure.input(z.object({ date: day })).query(({ ctx, input }) => timeCall(() => st.timeline(ctx.app.prisma, input.date))),
  hours: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => timeCall(() => st.hours(ctx.app.prisma, input.from, input.to))),
  sessions: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => timeCall(() => st.sessionsInRange(ctx.app.prisma, input.from, input.to))),
});

const taskFields = z.object({
  title: z.string().min(1).max(300),
  timeSlot: hhmm.nullable().optional(),
  estimateMin: z.number().int().min(1).max(16 * 60).nullable().optional(),
  fixed: z.boolean().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).nullable().optional(),
  activityType: activity.nullable().optional(),
  subjectId: id.nullable().optional(),
  nodeId: id.nullable().optional(),
  resourceId: id.nullable().optional(),
  unitId: id.nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});

const plannerRouter = t.router({
  day: procedure.input(z.object({ date: day })).query(({ ctx, input }) => timeCall(() => pl.day(ctx.app.prisma, input.date))),
  setDay: procedure
    .input(z.object({ date: day, targetMinutes: z.number().int().min(0).max(24 * 60).nullable().optional(), isRestDay: z.boolean().optional(), notes: z.string().max(5000).nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const { date, ...rest } = input;
      return timeCall(() => pl.setDay(ctx.app.prisma, date, rest));
    }),
  week: procedure.input(z.object({ weekStart: day })).query(({ ctx, input }) => timeCall(() => pl.week(ctx.app.prisma, input.weekStart))),
  setWeek: procedure
    .input(z.object({ weekStart: day, targetMinutes: z.number().int().min(0).max(7 * 24 * 60).optional(), taskTarget: z.number().int().min(0).max(1000).nullable().optional(), notes: z.string().max(5000).nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const { weekStart, ...rest } = input;
      return timeCall(() => pl.setWeek(ctx.app.prisma, weekStart, rest));
    }),
  setWeekTarget: procedure
    .input(z.object({ weekStart: day, subjectId: id.nullable().optional(), paperId: id.nullable().optional(), minutes: z.number().int().min(0).max(7 * 24 * 60).nullable(), priority: z.number().int().min(0).max(10).optional() }))
    .mutation(({ ctx, input }) => {
      const { weekStart, ...rest } = input;
      return timeCall(() => pl.setWeekTarget(ctx.app.prisma, weekStart, rest));
    }),
  createTask: procedure.input(taskFields.extend({ date: day })).mutation(({ ctx, input }) => timeCall(() => pl.createTask(ctx.app.prisma, input))),
  updateTask: procedure.input(taskFields.partial().extend({ id })).mutation(({ ctx, input }) => {
    const { id: tid, ...rest } = input;
    return timeCall(() => pl.updateTask(ctx.app.prisma, tid, rest));
  }),
  setTaskStatus: procedure.input(z.object({ id, status: z.enum(['PLANNED', 'DONE', 'SKIPPED']) })).mutation(({ ctx, input }) => timeCall(() => pl.setTaskStatus(ctx.app.prisma, input.id, input.status))),
  deleteTask: procedure.input(z.object({ id })).mutation(({ ctx, input }) => timeCall(() => pl.deleteTask(ctx.app.prisma, input.id))),
  moveTask: procedure.input(z.object({ id, toDate: day, carry: z.boolean().optional() })).mutation(({ ctx, input }) => timeCall(() => pl.moveTask(ctx.app.prisma, input.id, input.toDate, { carry: input.carry }))),
  review: procedure.query(({ ctx }) => pl.review(ctx.app.prisma)),
  calendar: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => timeCall(() => pl.calendar(ctx.app.prisma, input.from, input.to))),
  glance: procedure.query(({ ctx }) => pl.glance(ctx.app.prisma)),
});

// ───────────────────────── Revision & retention (Phase 5) ─────────────────────────

async function revCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof rv.RevisionError || err instanceof st.TimeError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const rating = z.number().int().min(1).max(5);
const count = z.number().int().min(0).max(100000);
const check = z.discriminatedUnion('method', [
  z.object({ method: z.literal('RECALL'), rating }),
  z.object({ method: z.literal('MANUAL'), rating }),
  z.object({ method: z.literal('MCQ'), correct: count, incorrect: count, skipped: count.optional() }),
  z.object({ method: z.literal('FLASHCARDS'), recalled: count, reviewed: count }),
]);

const revisionRouter = t.router({
  due: procedure.query(({ ctx }) => revCall(() => rv.due(ctx.app.prisma))),
  get: procedure.input(z.object({ id })).query(({ ctx, input }) => revCall(() => rv.getOne(ctx.app.prisma, input.id))),
  overview: procedure.query(({ ctx }) => revCall(() => rv.overview(ctx.app.prisma))),
  glance: procedure.query(({ ctx }) => revCall(() => rv.glance(ctx.app.prisma))),
  node: procedure.input(z.object({ nodeId: id })).query(({ ctx, input }) => revCall(() => rv.nodeHistory(ctx.app.prisma, input.nodeId))),
  byDay: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => revCall(() => rv.byDay(ctx.app.prisma, input.from, input.to))),
  checks: procedure.input(z.object({ limit: z.number().int().min(1).max(1000).optional(), method: z.enum(['RECALL', 'MCQ', 'FLASHCARDS', 'MANUAL']).nullable().optional() })).query(({ ctx, input }) => revCall(() => rv.checks(ctx.app.prisma, input))),
  intervalSets: procedure.query(({ ctx }) => rv.intervalSets(ctx.app.prisma)),
  saveIntervalSet: procedure
    .input(z.object({ id: id.optional(), name: z.string().max(100), steps: z.array(z.number().int()).max(20), isDefault: z.boolean().optional() }))
    .mutation(({ ctx, input }) => revCall(() => rv.saveIntervalSet(ctx.app.prisma, input))),
  deleteIntervalSet: procedure.input(z.object({ id })).mutation(({ ctx, input }) => revCall(() => rv.deleteIntervalSet(ctx.app.prisma, input.id))),
  setSubjectIntervalSet: procedure.input(z.object({ subjectId: id, intervalSetId: id.nullable() })).mutation(({ ctx, input }) => revCall(() => rv.setSubjectIntervalSet(ctx.app.prisma, input.subjectId, input.intervalSetId))),
  setRules: procedure
    .input(z.object({ revisionGraceDays: z.number().int().nullable(), poorScoreThreshold: z.number().int(), weakStreak: z.number().int() }))
    .mutation(({ ctx, input }) => revCall(() => rv.setRules(ctx.app.prisma, input))),
  startTrack: procedure
    .input(z.object({ nodeId: id, firstStudyDate: day.nullable().optional(), intervalSetId: id.nullable().optional(), notes: z.string().max(5000).nullable().optional() }))
    .mutation(({ ctx, input }) => revCall(() => rv.startTrack(ctx.app.prisma, input))),
  setTrackState: procedure.input(z.object({ trackId: id, state: z.enum(['ACTIVE', 'PAUSED', 'STOPPED']) })).mutation(({ ctx, input }) => revCall(() => rv.setTrackState(ctx.app.prisma, input.trackId, input.state))),
  setTrackIntervalSet: procedure.input(z.object({ trackId: id, intervalSetId: id.nullable() })).mutation(({ ctx, input }) => revCall(() => rv.setTrackIntervalSet(ctx.app.prisma, input.trackId, input.intervalSetId))),
  deleteTrack: procedure.input(z.object({ trackId: id })).mutation(({ ctx, input }) => revCall(() => rv.deleteTrack(ctx.app.prisma, input.trackId))),
  reschedule: procedure.input(z.object({ id, date: day, reason: z.string().max(500).nullable().optional() })).mutation(({ ctx, input }) => revCall(() => rv.reschedule(ctx.app.prisma, input.id, input.date, input.reason ?? null))),
  accept: procedure.input(z.object({ id, date: day.nullable().optional() })).mutation(({ ctx, input }) => revCall(() => rv.acceptProposal(ctx.app.prisma, input.id, input.date ?? null))),
  markMissed: procedure.input(z.object({ id })).mutation(({ ctx, input }) => revCall(() => rv.markMissed(ctx.app.prisma, input.id))),
  preview: procedure.input(z.object({ id, check, date: day.nullable().optional() })).query(({ ctx, input }) => revCall(() => rv.preview(ctx.app.prisma, input.id, input.check, input.date ?? null))),
  complete: procedure
    .input(z.object({ id, check, notes: z.string().max(5000).nullable().optional(), durationMin: z.number().int().min(1).max(16 * 60).nullable().optional(), date: day.nullable().optional(), nextDate: day.nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const { id: rid, ...rest } = input;
      return revCall(() => rv.complete(ctx.app.prisma, rid, rest));
    }),
  addCheck: procedure
    .input(z.object({ nodeId: id, check, date: day.nullable().optional(), notes: z.string().max(5000).nullable().optional() }))
    .mutation(({ ctx, input }) => revCall(() => rv.addCheck(ctx.app.prisma, input))),
  deleteCheck: procedure.input(z.object({ id })).mutation(({ ctx, input }) => revCall(() => rv.deleteCheck(ctx.app.prisma, input.id))),
});

// ───────────────────────── Prelims practice & tests (Phase 6) ─────────────────────────

async function prCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof pr.PracticeError || err instanceof st.TimeError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}
const opt = z.string().max(1).nullable().optional();
const result = z.enum(['CORRECT', 'INCORRECT', 'SKIPPED']);
const mistake = z.enum(['DIDNT_KNOW', 'CONCEPT_CONFUSION', 'MISREAD', 'SILLY', 'BAD_ELIMINATION']);
const confidence = z.enum(['SURE', 'FIFTY_FIFTY', 'GUESS']);
const difficulty = z.enum(['EASY', 'MEDIUM', 'HARD']);
const source = z.enum(pr.SOURCES);
const testType = z.enum(pr.TEST_TYPES);
const marks = z.number().min(-1000).max(1000);
const questionFields = z.object({
  subjectId: id.nullable().optional(),
  paperId: id.nullable().optional(),
  nodeId: id.nullable().optional(),
  ref: z.string().max(100).nullable().optional(),
  pyqYear: z.number().int().nullable().optional(),
  difficulty: difficulty.nullable().optional(),
  typeId: id.nullable().optional(),
  text: z.string().max(10000).nullable().optional(),
  options: z.array(z.string().max(2000)).max(6).nullable().optional(),
  correctOption: opt,
  explanation: z.string().max(10000).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});
const setInput = z.object({
  kind: z.enum(['PRACTICE', 'TEST']),
  testType: testType.nullable().optional(),
  name: z.string().max(200),
  date: day,
  source,
  sourceDetail: z.string().max(200).nullable().optional(),
  pyqYear: z.number().int().nullable().optional(),
  paperId: id.nullable().optional(),
  entry: z.enum(['TALLY', 'QUESTIONS']),
  status: z.enum(['SCHEDULED', 'DONE']),
  schemeId: id.nullable().optional(),
  plus: marks.nullable().optional(),
  minus: marks.nullable().optional(),
  blank: marks.nullable().optional(),
  maxMarks: z.number().min(0).max(10000).nullable().optional(),
  questionCount: z.number().int().min(1).max(1000).nullable().optional(),
  qualifyingPercent: z.number().min(0).max(100).nullable().optional(),
  minutesAllowed: z.number().int().min(1).max(16 * 60).nullable().optional(),
  minutesTaken: z.number().int().min(1).max(16 * 60).nullable().optional(),
  alreadyTimed: z.boolean().optional(),
  notes: z.string().max(5000).nullable().optional(),
  tallies: z.array(z.object({ subjectId: id.nullable().optional(), nodeId: id.nullable().optional(), correct: z.number().int(), incorrect: z.number().int(), skipped: z.number().int() })).max(500).optional(),
  questions: z.array(questionFields.extend({ questionId: id.nullable().optional(), myAnswer: opt, result: result.nullable().optional(), mistake: mistake.nullable().optional(), confidence: confidence.nullable().optional() })).max(300).optional(),
});
const filter = z.object({ from: day.nullable().optional(), to: day.nullable().optional(), kind: z.enum(['PRACTICE', 'TEST']).nullable().optional(), testType: testType.nullable().optional(), source: source.nullable().optional(), subjectId: id.nullable().optional(), nodeId: id.nullable().optional(), difficulty: difficulty.nullable().optional() });

const practiceRouter = t.router({
  schemes: procedure.query(({ ctx }) => pr.schemes(ctx.app.prisma)),
  saveScheme: procedure
    .input(z.object({ id: id.optional(), name: z.string().max(100), plus: marks, minus: marks, blank: marks, questionCount: z.number().int().min(1).max(1000).nullable().optional(), maxMarks: z.number().min(0).max(10000).nullable().optional(), qualifyingPercent: z.number().min(0).max(100).nullable().optional() }))
    .mutation(({ ctx, input }) => prCall(() => pr.saveScheme(ctx.app.prisma, input))),
  deleteScheme: procedure.input(z.object({ id })).mutation(({ ctx, input }) => prCall(() => pr.deleteScheme(ctx.app.prisma, input.id))),
  questionTypes: procedure.query(({ ctx }) => pr.questionTypes(ctx.app.prisma)),
  addQuestionType: procedure.input(z.object({ name: z.string().max(100) })).mutation(({ ctx, input }) => prCall(() => pr.addQuestionType(ctx.app.prisma, input.name))),
  setRules: procedure.input(z.object({ mcqWeakThreshold: z.number().int(), mcqWeakMinAttempts: z.number().int() })).mutation(({ ctx, input }) => prCall(() => pr.setRules(ctx.app.prisma, input))),
  sets: procedure.input(z.object({ kind: z.enum(['PRACTICE', 'TEST']).nullable().optional(), status: z.enum(['SCHEDULED', 'DONE']).nullable().optional(), limit: z.number().int().min(1).max(1000).optional() })).query(({ ctx, input }) => prCall(() => pr.listSets(ctx.app.prisma, input))),
  set: procedure.input(z.object({ id })).query(({ ctx, input }) => prCall(() => pr.getSet(ctx.app.prisma, input.id))),
  saveSet: procedure.input(setInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: sid, ...rest } = input;
    return prCall(() => pr.saveSet(ctx.app.prisma, sid ?? null, rest));
  }),
  deleteSet: procedure.input(z.object({ id })).mutation(({ ctx, input }) => prCall(() => pr.deleteSet(ctx.app.prisma, input.id))),
  questions: procedure
    .input(z.object({ search: z.string().max(100).nullable().optional(), subjectId: id.nullable().optional(), nodeId: id.nullable().optional(), wrongOnly: z.boolean().optional(), repeatedOnly: z.boolean().optional(), limit: z.number().int().min(1).max(1000).optional() }))
    .query(({ ctx, input }) => prCall(() => pr.listQuestions(ctx.app.prisma, input))),
  question: procedure.input(z.object({ id })).query(({ ctx, input }) => prCall(() => pr.getQuestion(ctx.app.prisma, input.id))),
  updateQuestion: procedure.input(questionFields.extend({ id })).mutation(({ ctx, input }) => {
    const { id: qid, ...rest } = input;
    return prCall(() => pr.updateQuestion(ctx.app.prisma, qid, rest));
  }),
  addAttempt: procedure
    .input(z.object({ questionId: id, myAnswer: opt, result: result.nullable().optional(), mistake: mistake.nullable().optional(), confidence: confidence.nullable().optional(), date: day.nullable().optional() }))
    .mutation(({ ctx, input }) => {
      const { questionId, ...rest } = input;
      return prCall(() => pr.addAttempt(ctx.app.prisma, questionId, rest));
    }),
  analytics: procedure.input(filter).query(({ ctx, input }) => prCall(() => pr.analytics(ctx.app.prisma, input))),
  drill: procedure
    .input(z.object({ filter, dim: z.enum(['all', 'subject', 'topic', 'difficulty', 'source', 'pyqYear', 'mistake', 'confidence', 'week', 'set']), key: z.string().max(100) }))
    .query(({ ctx, input }) => prCall(() => pr.drill(ctx.app.prisma, input.filter, input.dim, input.key))),
  retentionOffers: procedure.input(z.object({ setId: id })).query(({ ctx, input }) => prCall(() => pr.retentionOffers(ctx.app.prisma, input.setId))),
  subjectSummary: procedure.input(z.object({ subjectId: id })).query(({ ctx, input }) => prCall(() => pr.subjectSummary(ctx.app.prisma, input.subjectId))),
  glance: procedure.query(({ ctx }) => prCall(() => pr.glance(ctx.app.prisma))),
  byDay: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => prCall(() => pr.byDay(ctx.app.prisma, input.from, input.to))),
});

// ───────────────────────── Mains answer writing (Phase 7) ─────────────────────────

async function mnCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof mn.MainsError || err instanceof st.TimeError || err instanceof pl.PlanError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}
const evaluator = z.enum(['SELF', 'COACHING', 'MENTOR', 'PEER']);
const mainsFilter = z.object({ from: day.nullable().optional(), to: day.nullable().optional(), paperId: id.nullable().optional(), subjectId: id.nullable().optional(), evaluator: evaluator.nullable().optional(), source: source.nullable().optional(), search: z.string().max(100).nullable().optional() });
const answerInput = z.object({
  mainsPaperId: id.nullable().optional(),
  date: day,
  paperId: id.nullable().optional(),
  subjectId: id.nullable().optional(),
  nodeId: id.nullable().optional(),
  question: z.string().max(5000),
  directive: z.string().max(100).nullable().optional(),
  wordLimit: z.number().int().min(1).max(5000).nullable().optional(),
  wordsWritten: z.number().int().min(0).max(20000).nullable().optional(),
  maxMarks: z.number().min(0).max(1000),
  marks: z.number().min(0).max(1000).nullable().optional(),
  evaluator: evaluator.nullable().optional(),
  minutes: z.number().int().min(1).max(16 * 60).nullable().optional(),
  alreadyTimed: z.boolean().optional(),
  source: source.optional(),
  sourceDetail: z.string().max(200).nullable().optional(),
  pyqYear: z.number().int().nullable().optional(),
  answerText: z.string().max(100000).nullable().optional(),
  attachmentPath: z.string().max(2000).nullable().optional(),
  feedback: z.string().max(10000).nullable().optional(),
  essaySection: z.enum(['A', 'B']).nullable().optional(),
  evaluations: z.array(z.object({ dimension: z.string().max(40), rating: z.number().int().nullable(), comment: z.string().max(2000).nullable().optional() })).max(9).optional(),
  actions: z.array(z.object({ id: id.nullable().optional(), text: z.string().max(1000), done: z.boolean() })).max(50).optional(),
});
const paperInput = z.object({
  kind: z.enum(['SECTIONAL', 'FULL', 'ESSAY']),
  name: z.string().max(200),
  date: day,
  paperId: id.nullable().optional(),
  status: z.enum(['SCHEDULED', 'DONE']),
  byAnswer: z.boolean(),
  questionsTotal: z.number().int().min(1).max(100).nullable().optional(),
  questionsAttempted: z.number().int().min(0).max(100).nullable().optional(),
  minutesAllowed: z.number().int().min(1).max(16 * 60).nullable().optional(),
  minutesTaken: z.number().int().min(1).max(16 * 60).nullable().optional(),
  alreadyTimed: z.boolean().optional(),
  totalMarks: z.number().min(0).max(10000).nullable().optional(),
  maxMarks: z.number().min(0).max(10000).nullable().optional(),
  evaluator: evaluator.nullable().optional(),
  source: source.optional(),
  sourceDetail: z.string().max(200).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
});
const mainsDim = z.enum(['all', 'paper', 'subject', 'topic', 'directive', 'evaluator', 'week', 'source']);

const mainsRouter = t.router({
  directives: procedure.query(({ ctx }) => mn.directives(ctx.app.prisma)),
  addDirective: procedure.input(z.object({ name: z.string().max(100) })).mutation(({ ctx, input }) => mnCall(() => mn.addDirective(ctx.app.prisma, input.name))),
  papers: procedure.input(z.object({ status: z.enum(['SCHEDULED', 'DONE']).nullable().optional() })).query(({ ctx, input }) => mnCall(() => mn.listPapers(ctx.app.prisma, input))),
  paper: procedure.input(z.object({ id })).query(({ ctx, input }) => mnCall(() => mn.getPaper(ctx.app.prisma, input.id))),
  savePaper: procedure.input(paperInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: pid, ...rest } = input;
    return mnCall(() => mn.savePaper(ctx.app.prisma, pid ?? null, rest));
  }),
  deletePaper: procedure.input(z.object({ id })).mutation(({ ctx, input }) => mnCall(() => mn.deletePaper(ctx.app.prisma, input.id))),
  answers: procedure.input(mainsFilter).query(({ ctx, input }) => mnCall(() => mn.listAnswers(ctx.app.prisma, input))),
  answer: procedure.input(z.object({ id })).query(({ ctx, input }) => mnCall(() => mn.getAnswer(ctx.app.prisma, input.id))),
  saveAnswer: procedure.input(answerInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: aid, ...rest } = input;
    return mnCall(() => mn.saveAnswer(ctx.app.prisma, aid ?? null, rest));
  }),
  deleteAnswer: procedure.input(z.object({ id })).mutation(({ ctx, input }) => mnCall(() => mn.deleteAnswer(ctx.app.prisma, input.id))),
  actions: procedure.query(({ ctx }) => mn.openActions(ctx.app.prisma)),
  setActionDone: procedure.input(z.object({ id, done: z.boolean() })).mutation(({ ctx, input }) => mnCall(() => mn.setActionDone(ctx.app.prisma, input.id, input.done))),
  sendActionToToday: procedure.input(z.object({ id })).mutation(({ ctx, input }) => mnCall(() => mn.sendActionToToday(ctx.app.prisma, input.id))),
  analytics: procedure.input(mainsFilter).query(({ ctx, input }) => mnCall(() => mn.analytics(ctx.app.prisma, input))),
  drill: procedure.input(z.object({ filter: mainsFilter, dim: mainsDim, key: z.string().max(100) })).query(({ ctx, input }) => mnCall(() => mn.drill(ctx.app.prisma, input.filter, input.dim, input.key))),
  optionalUnits: procedure.input(z.object({ paper: z.enum(['I', 'II']) })).query(({ ctx, input }) => mnCall(() => mn.optionalUnits(ctx.app.prisma, input.paper))),
  subjectSummary: procedure.input(z.object({ subjectId: id })).query(({ ctx, input }) => mnCall(() => mn.subjectSummary(ctx.app.prisma, input.subjectId))),
  glance: procedure.query(({ ctx }) => mnCall(() => mn.glance(ctx.app.prisma))),
  byDay: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => mnCall(() => mn.byDay(ctx.app.prisma, input.from, input.to))),
});

// ───────────────────────── Interview preparation (Phase 8) ─────────────────────────

async function ivCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof iv.InterviewError || err instanceof st.TimeError || err instanceof pl.PlanError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}
const prep = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'READY']);
const category = z.enum(['DAF', 'CURRENT_AFFAIRS', 'STATE_DISTRICT', 'OPINION', 'SUBJECT', 'PERSONAL']);
const noteKind = z.enum(['ISSUE', 'STATE', 'DISTRICT', 'TOPIC']);
const long = z.string().max(20000).nullable().optional();
const questionInput = z.object({ category, question: z.string().max(2000), points: long, status: z.enum(['DRAFT', 'READY']), dafEntryId: id.nullable().optional(), noteId: id.nullable().optional(), source: z.enum(['OWN', 'MOCK', 'COACHING']).optional() });
const noteInput = z.object({ kind: noteKind, title: z.string().max(300), background: long, viewpoints: long, wayForward: long, myView: long, body: long, sources: long });
const mockInput = z.object({
  date: day,
  panel: z.string().max(200).nullable().optional(),
  mode: z.enum(['IN_PERSON', 'ONLINE', 'SELF_RECORDED']),
  status: z.enum(['SCHEDULED', 'DONE']),
  minutes: z.number().int().min(1).max(600).nullable().optional(),
  alreadyTimed: z.boolean().optional(),
  recordingPath: z.string().max(2000).nullable().optional(),
  evaluator: evaluator.nullable().optional(),
  marks: z.number().min(0).max(1000).nullable().optional(),
  maxMarks: z.number().min(0).max(1000).nullable().optional(),
  feedback: long,
  ratings: z.array(z.object({ dimension: z.string().max(40), rating: z.number().int().nullable(), comment: z.string().max(2000).nullable().optional() })).max(8).optional(),
  questions: z.array(z.object({ questionId: id.nullable().optional(), question: z.string().max(2000).nullable().optional(), category: category.nullable().optional(), howItWent: z.number().int().nullable().optional(), note: z.string().max(2000).nullable().optional() })).max(100).optional(),
  actions: z.array(z.object({ id: id.nullable().optional(), text: z.string().max(1000), done: z.boolean() })).max(50).optional(),
});

const interviewRouter = t.router({
  daf: procedure.query(({ ctx }) => ivCall(() => iv.daf(ctx.app.prisma))),
  addSection: procedure.input(z.object({ name: z.string().max(100) })).mutation(({ ctx, input }) => ivCall(() => iv.addSection(ctx.app.prisma, input.name))),
  renameSection: procedure.input(z.object({ id, name: z.string().max(100) })).mutation(({ ctx, input }) => ivCall(() => iv.renameSection(ctx.app.prisma, input.id, input.name))),
  deleteSection: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deleteSection(ctx.app.prisma, input.id))),
  saveEntry: procedure.input(z.object({ id: id.nullable().optional(), sectionId: id, title: z.string().max(300), details: long, status: prep, isPrivate: z.boolean() })).mutation(({ ctx, input }) => {
    const { id: eid, ...rest } = input;
    return ivCall(() => iv.saveEntry(ctx.app.prisma, eid ?? null, rest));
  }),
  deleteEntry: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deleteEntry(ctx.app.prisma, input.id))),
  questions: procedure.input(z.object({ category: category.nullable().optional(), status: z.enum(['DRAFT', 'READY']).nullable().optional(), dafEntryId: id.nullable().optional(), noteId: id.nullable().optional(), staleOnly: z.boolean().optional(), search: z.string().max(100).nullable().optional() })).query(({ ctx, input }) => ivCall(() => iv.questions(ctx.app.prisma, input))),
  saveQuestion: procedure.input(questionInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: qid, ...rest } = input;
    return ivCall(() => iv.saveQuestion(ctx.app.prisma, qid ?? null, rest));
  }),
  deleteQuestion: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deleteQuestion(ctx.app.prisma, input.id))),
  addPractice: procedure.input(z.object({ questionId: id, rating: z.number().int(), notes: z.string().max(2000).nullable().optional(), date: day.nullable().optional() })).mutation(({ ctx, input }) => {
    const { questionId, ...rest } = input;
    return ivCall(() => iv.addPractice(ctx.app.prisma, questionId, rest));
  }),
  deletePractice: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deletePractice(ctx.app.prisma, input.id))),
  notes: procedure.input(z.object({ kind: noteKind.nullable().optional(), search: z.string().max(100).nullable().optional() })).query(({ ctx, input }) => ivCall(() => iv.notes(ctx.app.prisma, input))),
  saveNote: procedure.input(noteInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: nid, ...rest } = input;
    return ivCall(() => iv.saveNote(ctx.app.prisma, nid ?? null, rest));
  }),
  deleteNote: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deleteNote(ctx.app.prisma, input.id))),
  mocks: procedure.query(({ ctx }) => ivCall(() => iv.mocks(ctx.app.prisma))),
  mock: procedure.input(z.object({ id })).query(({ ctx, input }) => ivCall(() => iv.getMock(ctx.app.prisma, input.id))),
  saveMock: procedure.input(mockInput.extend({ id: id.nullable().optional() })).mutation(({ ctx, input }) => {
    const { id: mid, ...rest } = input;
    return ivCall(() => iv.saveMock(ctx.app.prisma, mid ?? null, rest));
  }),
  deleteMock: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.deleteMock(ctx.app.prisma, input.id))),
  actions: procedure.query(({ ctx }) => iv.openActions(ctx.app.prisma)),
  setActionDone: procedure.input(z.object({ id, done: z.boolean() })).mutation(({ ctx, input }) => ivCall(() => iv.setActionDone(ctx.app.prisma, input.id, input.done))),
  sendActionToToday: procedure.input(z.object({ id })).mutation(({ ctx, input }) => ivCall(() => iv.sendActionToToday(ctx.app.prisma, input.id))),
  overview: procedure.query(({ ctx }) => ivCall(() => iv.overview(ctx.app.prisma))),
  glance: procedure.query(({ ctx }) => ivCall(() => iv.glance(ctx.app.prisma))),
  byDay: procedure.input(z.object({ from: day, to: day })).query(({ ctx, input }) => ivCall(() => iv.byDay(ctx.app.prisma, input.from, input.to))),
});

// ───────────────────────── Analytics, readiness & recommendations (Phase 9) ─────────────────────────

async function anCall<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof an.AnalyticsError || err instanceof st.TimeError || err instanceof pl.PlanError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}

const analyticsRouter = t.router({
  readiness: procedure.query(({ ctx }) => anCall(() => an.readiness(ctx.app.prisma))),
  glance: procedure.query(({ ctx }) => anCall(() => an.glance(ctx.app.prisma))),
  weak: procedure.query(({ ctx }) => anCall(() => an.weakAreas(ctx.app.prisma))),
  recommendations: procedure.query(({ ctx }) => anCall(() => an.recs(ctx.app.prisma))),
  dismiss: procedure.input(z.object({ key: z.string().max(300) })).mutation(({ ctx, input }) => anCall(() => an.dismissRec(ctx.app.prisma, input.key))),
  addToToday: procedure.input(z.object({ key: z.string().max(300) })).mutation(({ ctx, input }) => anCall(() => an.addRecToToday(ctx.app.prisma, input.key))),
  charts: procedure
    .input(z.object({ from: day, to: day, subjectId: id.nullable().optional(), paperId: id.nullable().optional(), stage: z.enum(['PRELIMS', 'MAINS']).nullable().optional() }))
    .query(({ ctx, input }) => anCall(() => an.charts(ctx.app.prisma, input))),
  config: procedure.query(({ ctx }) => an.config(ctx.app.prisma)),
  setConfig: procedure
    .input(z.object({ weights: z.record(z.string(), z.record(z.string(), z.number())), minimums: z.record(z.string(), z.number()) }))
    .mutation(({ ctx, input }) => anCall(() => an.setConfig(ctx.app.prisma, input))),
});

// ───────────────────────── Customisation, alerts & exports (Phase 10) ─────────────────────────

async function p10<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof cu.CustomiseError || err instanceof al.AlertError || err instanceof ex.ExportError || err instanceof rv.RevisionError || err instanceof pl.PlanError || err instanceof ed.EditorError || err instanceof res.ResourceError || err instanceof st.TimeError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    throw err;
  }
}
const explorerFilters = z.object({
  subjectIds: z.array(id).max(100).optional(), paperCodes: z.array(z.string().max(40)).max(20).optional(), chapterIds: z.array(id).max(500).optional(), search: z.string().max(200).optional(),
  statuses: z.array(z.string().max(40)).max(10).optional(), difficulty: z.array(z.number().int()).max(5).optional(), priorities: z.array(z.string().max(20)).max(5).optional(), revision: z.array(z.string().max(20)).max(5).optional(),
  resourceTypes: z.array(z.string().max(40)).max(20).optional(), from: day.nullable().optional(), to: day.nullable().optional(), stage: z.enum(['PRELIMS', 'MAINS']).nullable().optional(), weakOnly: z.boolean().optional(),
  mcqBelow: z.number().min(0).max(100).nullable().optional(), mcqAtLeast: z.number().min(0).max(100).nullable().optional(),
});
const viewState = z.object({ columns: z.array(z.object({ key: z.string().max(40), visible: z.boolean(), width: z.number().min(40).max(800) })).max(40), sort: z.array(z.object({ key: z.string().max(40), dir: z.enum(['asc', 'desc']) })).max(5), group: z.enum(['subject', 'chapter', 'status', 'revision', 'priority', 'none']), filters: explorerFilters });
const dashLayout = z.object({ cards: z.array(z.object({ id: z.string().max(40), visible: z.boolean(), wide: z.boolean() })).max(40) });
const bulkAction = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('manualStatus'), status: z.enum(['NEEDS_REVISION', 'WEAK', 'ON_HOLD']).nullable() }),
  z.object({ kind: z.literal('priority'), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).nullable() }),
  z.object({ kind: z.literal('difficulty'), difficulty: z.number().int().min(1).max(5).nullable() }),
  z.object({ kind: z.literal('startRevision') }),
  z.object({ kind: z.literal('rescheduleRevision'), date: day }),
  z.object({ kind: z.literal('linkResource'), resourceId: id }),
  z.object({ kind: z.literal('addToPlanner'), date: day }),
]);
const exportFilters = z.object({ from: day.nullable().optional(), to: day.nullable().optional(), explorer: explorerFilters.optional(), sort: z.array(z.object({ key: z.string().max(40), dir: z.enum(['asc', 'desc']) })).max(5).optional(), columns: z.array(z.string().max(40)).max(40).optional() });
const datasetKey = z.enum(ex.DATASETS);
const alertRulesSchema = z.object({
  REVISION_OVERDUE: z.object({ enabled: z.boolean(), minCount: z.number() }), REVISION_UPCOMING: z.object({ enabled: z.boolean(), withinDays: z.number(), minCount: z.number() }),
  TASKS_UNFINISHED: z.object({ enabled: z.boolean(), minCount: z.number() }), WEEKLY_TARGET: z.object({ enabled: z.boolean(), fromWeekday: z.number(), belowPercent: z.number() }),
  HOURS_LOW: z.object({ enabled: z.boolean(), belowPercent: z.number() }), WEAK_SUBJECT: z.object({ enabled: z.boolean() }),
  TEST_UPCOMING: z.object({ enabled: z.boolean(), withinDays: z.number() }), EXAM_APPROACHING: z.object({ enabled: z.boolean(), days: z.array(z.number()).max(10) }),
  notifications: z.object({ enabled: z.boolean() }),
});

async function backupKeep(ctx: TrpcContext) {
  const r = await ctx.app.prisma.appSetting.findUnique({ where: { key: 'backup.auto' } });
  const v = (r?.value ?? {}) as { enabled?: boolean; keep?: number };
  return { enabled: v.enabled ?? true, keep: v.keep ?? 14 };
}

const customiseRouter = t.router({
  explorer: procedure.query(({ ctx }) => p10(() => cu.explorerRows(ctx.app.prisma))),
  views: procedure.query(({ ctx }) => p10(() => cu.views(ctx.app.prisma))),
  saveView: procedure.input(z.object({ id: id.nullable().optional(), name: z.string().max(80), state: viewState.optional(), dashboard: dashLayout.optional() })).mutation(({ ctx, input }) => p10(() => cu.saveView(ctx.app.prisma, input.id ?? null, input as never))),
  deleteView: procedure.input(z.object({ id })).mutation(({ ctx, input }) => p10(() => cu.deleteView(ctx.app.prisma, input.id))),
  resetView: procedure.input(z.object({ id })).mutation(({ ctx, input }) => p10(() => cu.resetView(ctx.app.prisma, input.id))),
  setDefaultView: procedure.input(z.object({ id })).mutation(({ ctx, input }) => p10(() => cu.setDefaultView(ctx.app.prisma, input.id))),
  bulk: procedure.input(z.object({ ids: z.array(id).max(1000), action: bulkAction })).mutation(({ ctx, input }) => p10(() => cu.bulk(ctx.app.prisma, input.ids, input.action))),
  search: procedure.input(z.object({ q: z.string().max(100) })).query(({ ctx, input }) => p10(() => cu.search(ctx.app.prisma, input.q))),
});

const alertsRouter = t.router({
  list: procedure.query(({ ctx }) => p10(() => al.list(ctx.app.prisma))),
  count: procedure.query(({ ctx }) => p10(() => al.count(ctx.app.prisma))),
  snooze: procedure.input(z.object({ id, days: z.number().int() })).mutation(({ ctx, input }) => p10(() => al.snooze(ctx.app.prisma, input.id, input.days))),
  dismiss: procedure.input(z.object({ id })).mutation(({ ctx, input }) => p10(() => al.dismiss(ctx.app.prisma, input.id))),
  reactivate: procedure.input(z.object({ id })).mutation(({ ctx, input }) => p10(() => al.reactivate(ctx.app.prisma, input.id))),
  rules: procedure.query(({ ctx }) => al.rules(ctx.app.prisma)),
  setRules: procedure.input(alertRulesSchema).mutation(({ ctx, input }) => p10(() => al.setRules(ctx.app.prisma, input as never))),
  takeNotification: procedure.mutation(({ ctx }) => p10(() => al.takeNotification(ctx.app.prisma))),
});

const exportsRouter = t.router({
  datasets: procedure.query(({ ctx }) => ({ datasets: ex.DATASETS.map((k) => ({ key: k, label: ex.DATASET_LABEL[k] })), defaultDir: joinPath(dirname(ctx.app.paths.defaultBackupDir), 'UPSC-Exports') })),
  preview: procedure.input(z.object({ dataset: datasetKey, filters: exportFilters })).query(({ ctx, input }) => p10(() => ex.build(ctx.app.prisma, input.dataset, input.filters))),
  write: procedure.input(z.object({ dataset: datasetKey, format: z.enum(['csv', 'xlsx']), path: z.string().min(3).max(1000), filters: exportFilters })).mutation(({ ctx, input }) => p10(() => ex.write(ctx.app.prisma, input.dataset, input.format, input.path, input.filters))),
  everything: procedure.input(z.object({ folder: z.string().min(3).max(1000) })).mutation(({ ctx, input }) => p10(() => ex.writeEverything(ctx.app.prisma, input.folder, { connectionString: ctx.app.db.connectionString, appVersion: APP_VERSION }))),
  ensureDefaultDir: procedure.mutation(({ ctx }) => { const d = joinPath(dirname(ctx.app.paths.defaultBackupDir), 'UPSC-Exports'); mkdirSync_(d, { recursive: true }); return { dir: d }; }),
});

const auditRouter = t.router({
  recent: procedure.input(z.object({ limit: z.number().int().min(1).max(200).default(50) })).query(({ ctx, input }) =>
    ctx.app.prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: input.limit }),
  ),
});

export const appRouter = t.router({
  system: t.router({
    health: t.procedure.query(({ ctx }) => ({
      ok: !ctx.app.maintenance,
      version: APP_VERSION,
      startedAt: ctx.app.startedAt.toISOString(),
      dataDir: ctx.app.paths.dataDir,
      migrations: ctx.app.migrations.map((m) => m.name),
    })),
    /** Settings → About: version, where things live, sizes. No user content. */
    about: procedure.query(async ({ ctx }) => {
      const size = await ctx.app.prisma.$queryRawUnsafe<{ bytes: bigint }[]>('SELECT pg_database_size(current_database()) AS bytes');
      return {
        version: APP_VERSION,
        node: process.version,
        packaged: process.env.NODE_ENV === 'production',
        dataDir: ctx.app.paths.dataDir,
        logsDir: ctx.app.paths.logsDir,
        backupDir: await backupDirOf(ctx.app),
        databaseBytes: Number(size[0]?.bytes ?? 0),
        migrations: ctx.app.migrations.length,
        startedAt: ctx.app.startedAt.toISOString(),
      };
    }),
    integrity: procedure.mutation(async ({ ctx }) => {
      const r = await runIntegrityCheck(ctx.app.prisma, { backupDir: await backupDirOf(ctx.app), now: new Date() });
      log('info', 'Integrity check', r.summary);
      return r;
    }),
  }),
  settings: settingsRouter,
  dashboard: dashboardRouter,
  exam: examRouter,
  backup: backupRouter,
  audit: auditRouter,
  syllabusImport: syllabusImportRouter,
  syllabus: syllabusRouter,
  editor: editorRouter,
  resources: resourcesRouter,
  time: timeRouter,
  planner: plannerRouter,
  revision: revisionRouter,
  practice: practiceRouter,
  mains: mainsRouter,
  interview: interviewRouter,
  analytics: analyticsRouter,
  customise: customiseRouter,
  alerts: alertsRouter,
  exports: exportsRouter,
});

export type AppRouter = typeof appRouter;
