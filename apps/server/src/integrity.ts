/**
 * Phase 11: "Check my data". Read-only checks for states the app should never
 * produce. Each check returns a count and up to 10 example ids, so a problem
 * can be found and fixed. Nothing is changed and no user text is returned.
 *
 * Foreign keys, unique keys and migration checksums are already enforced by
 * PostgreSQL and the migration runner; these checks cover the rules above that.
 */
import type { PrismaClient } from '@upsc/db';
import { listBackups, verifyBackup } from './backup.js';

export type CheckLevel = 'ok' | 'warning' | 'problem';

export interface CheckResult {
  id: string;
  label: string;
  level: CheckLevel;
  count: number;
  examples: string[];
  hint: string;
}

interface SqlCheck {
  id: string;
  label: string;
  /** Severity when count > 0 */
  level: Exclude<CheckLevel, 'ok'>;
  hint: string;
  /** Must select a single column "id" */
  sql: string;
}

export const SQL_CHECKS: SqlCheck[] = [
  {
    id: 'syllabus-cycle',
    label: 'Syllabus tree has no loops',
    level: 'problem',
    hint: 'A topic is (indirectly) its own parent. Move one of the listed topics to a different parent in Syllabus → Editor.',
    sql: `WITH RECURSIVE walk(start, cur, path, cycle) AS (
            SELECT id, "parentId", ARRAY[id], false FROM "SyllabusNode" WHERE "parentId" IS NOT NULL
            UNION ALL
            SELECT w.start, n."parentId", w.path || n.id, n.id = ANY(w.path)
            FROM walk w JOIN "SyllabusNode" n ON n.id = w.cur
            WHERE NOT w.cycle AND array_length(w.path, 1) < 64)
          SELECT DISTINCT start::text AS id FROM walk WHERE cycle`,
  },
  {
    id: 'syllabus-orphan',
    label: 'No visible topic sits under a deleted one',
    level: 'warning',
    hint: 'These topics are hidden because a parent was deleted. Restore the parent or move them.',
    sql: `SELECT n.id::text AS id FROM "SyllabusNode" n JOIN "SyllabusNode" p ON p.id = n."parentId"
          WHERE n."deletedAt" IS NULL AND p."deletedAt" IS NOT NULL`,
  },
  {
    id: 'session-times',
    label: 'Study sessions end after they start',
    level: 'problem',
    hint: 'Open the session in Study tracker → Log and correct its times.',
    sql: `SELECT id::text AS id FROM "StudySession"
          WHERE ("endedAt" IS NOT NULL AND "endedAt" < "startedAt") OR "activeSeconds" < 0`,
  },
  {
    id: 'session-overlong',
    label: 'Timed sessions are not longer than their clock time',
    level: 'warning',
    hint: 'Active time is longer than end − start. Edit the session to fix its duration.',
    sql: `SELECT id::text AS id FROM "StudySession"
          WHERE state = 'STOPPED' AND NOT untimed AND "endedAt" IS NOT NULL
            AND "activeSeconds" > EXTRACT(EPOCH FROM ("endedAt" - "startedAt")) + 60`,
  },
  {
    id: 'session-running',
    label: 'At most one timer is running',
    level: 'problem',
    hint: 'Stop the extra timers in Study tracker → Timer.',
    sql: `SELECT id::text AS id FROM "StudySession" WHERE state IN ('RUNNING','PAUSED')
          AND (SELECT count(*) FROM "StudySession" WHERE state IN ('RUNNING','PAUSED')) > 1`,
  },
  {
    id: 'session-future',
    label: 'No study sessions in the future',
    level: 'warning',
    hint: 'A session starts more than a day from now — probably a typo in the date.',
    sql: `SELECT id::text AS id FROM "StudySession" WHERE "startedAt" > now() + interval '1 day'`,
  },
  {
    id: 'revision-open-duplicates',
    label: 'Each revision track has at most one open revision',
    level: 'warning',
    hint: 'Two scheduled revisions on one track. Skip one in Revision → Due.',
    sql: `SELECT "trackId"::text AS id FROM "Revision" WHERE status = 'SCHEDULED' AND NOT proposed
          GROUP BY "trackId" HAVING count(*) > 1`,
  },
  {
    id: 'revision-done-date',
    label: 'Completed revisions have a completion date',
    level: 'problem',
    hint: 'Re-record the revision in Revision → Topic history.',
    sql: `SELECT id::text AS id FROM "Revision" WHERE status = 'DONE' AND ("completedOn" IS NULL OR "completedAt" IS NULL)`,
  },
  {
    id: 'mains-marks',
    label: 'Mains marks are between 0 and the maximum',
    level: 'problem',
    hint: 'Open the answer in Mains → Answers and correct the marks.',
    sql: `SELECT id::text AS id FROM "MainsAnswer" WHERE marks IS NOT NULL AND (marks < 0 OR marks > "maxMarks")`,
  },
  {
    id: 'task-done-date',
    label: 'Done tasks have a completion time',
    level: 'warning',
    hint: 'Mark the task as not done and done again in the planner.',
    sql: `SELECT id::text AS id FROM "StudyTask" WHERE status = 'DONE' AND "completedAt" IS NULL`,
  },
];

const ok = (r: Omit<CheckResult, 'level'>, level: Exclude<CheckLevel, 'ok'>): CheckResult => ({ ...r, level: r.count > 0 ? level : 'ok' });

export async function runIntegrityCheck(prisma: PrismaClient, opts: { backupDir: string; now: Date }) {
  const results: CheckResult[] = [];
  for (const c of SQL_CHECKS) {
    const rows = await prisma.$queryRawUnsafe<{ id: string }[]>(c.sql);
    results.push(ok({ id: c.id, label: c.label, count: rows.length, examples: rows.slice(0, 10).map((r) => r.id), hint: c.hint }, c.level));
  }

  // Backups: a recent, readable backup exists.
  const backups = listBackups(opts.backupDir);
  const latest = backups[0];
  const ageDays = latest ? (opts.now.getTime() - new Date(latest.createdAt).getTime()) / 86_400_000 : Infinity;
  results.push({
    id: 'backup-recent',
    label: 'A backup from the last 7 days exists',
    level: ageDays <= 7 ? 'ok' : 'warning',
    count: ageDays <= 7 ? 0 : 1,
    examples: latest ? [latest.fileName] : [],
    hint: latest ? `Newest backup is ${Math.floor(ageDays)} days old. Use Settings → Backup & restore → Back up now.` : 'No backups yet. Use Settings → Backup & restore → Back up now.',
  });
  if (latest) {
    let v: { ok: boolean; problems: string[] };
    try { v = verifyBackup(latest.path); } catch (e) { v = { ok: false, problems: [(e as Error).message] }; }
    results.push({ id: 'backup-readable', label: 'The newest backup can be read back', level: v.ok ? 'ok' : 'problem', count: v.ok ? 0 : 1, examples: [latest.fileName], hint: v.ok ? 'Checksum and row counts match.' : `${v.problems.join('; ')} — make a new backup now.` });
  }

  const summary = { ok: results.filter((r) => r.level === 'ok').length, warnings: results.filter((r) => r.level === 'warning').length, problems: results.filter((r) => r.level === 'problem').length };
  return { checkedAt: opts.now.toISOString(), summary, results };
}
