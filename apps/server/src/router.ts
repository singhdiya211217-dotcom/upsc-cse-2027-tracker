import { daysUntil, stageDatesSchema, studyTargetsSchema, timezoneSchema, weeklyTargetMinutes, localDateString } from '@upsc/core';
import { createPrisma, type Prisma } from '@upsc/db';
import { initTRPC, TRPCError } from '@trpc/server';
import { existsSync, statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { APP_VERSION, backupDirOf, type AppContext } from './app.js';
import { createBackup, listBackups, readBackup, restoreBackup } from './backup.js';
import { log } from './log.js';
import { seedStructure } from './seed.js';
import * as imp from './syllabusImport.js';

export interface TrpcContext {
  app: AppContext;
}

const t = initTRPC.context<TrpcContext>().create();

const procedure = t.procedure.use(({ ctx, next }) => {
  if (ctx.app.maintenance) {
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'A restore is in progress. Please wait a moment.' });
  }
  return next();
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
  }),
  settings: settingsRouter,
  dashboard: dashboardRouter,
  exam: examRouter,
  backup: backupRouter,
  audit: auditRouter,
  syllabusImport: syllabusImportRouter,
  syllabus: syllabusRouter,
});

export type AppRouter = typeof appRouter;
