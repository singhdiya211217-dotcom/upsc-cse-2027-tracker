/**
 * Exports (Phase 10; DECISIONS D-113–D-115, D-118). Each dataset is built
 * once as sheets of rows and written as CSV or .xlsx, or returned for the
 * printable PDF report. Private DAF entries are never exported (D-094).
 */
import { applyFilters, DIMENSIONS, localDateString, MOCK_DIMENSIONS, sortRows, toCsv, weekStartOf, addDaysStr, type ExplorerFilters } from '@upsc/core';
import type { PrismaClient } from '@upsc/db';
import ExcelJS from 'exceljs';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join } from 'node:path';
import * as an from './analytics.js';
import { createBackup } from './backup.js';
import { explorerRows } from './customise.js';
import * as iv from './interview.js';
import * as mn from './mains.js';
import * as pl from './planner.js';
import * as pr from './practice.js';
import * as st from './studyTime.js';
import { loadSnapshot } from './syllabusData.js';

export class ExportError extends Error {}
const S = (d: Date) => d.toISOString().slice(0, 10);
type Cell = string | number | null;
export interface Sheet { name: string; head: string[]; rows: Cell[][] }
export interface Dataset { title: string; sheets: Sheet[] }

export const DATASETS = ['syllabus', 'progress', 'studyLog', 'weekly', 'revisions', 'mcq', 'mocks', 'mains', 'readiness', 'interview'] as const;
export type DatasetKey = (typeof DATASETS)[number];
export const DATASET_LABEL: Record<DatasetKey, string> = {
  syllabus: 'Syllabus (topic explorer)', progress: 'Subject progress', studyLog: 'Study log', weekly: 'Weekly performance', revisions: 'Revision history',
  mcq: 'MCQ results', mocks: 'Mock tests', mains: 'Mains evaluations', readiness: 'Readiness report', interview: 'Interview preparation',
};

export interface ExportFilters { from?: string | null; to?: string | null; explorer?: ExplorerFilters; sort?: { key: string; dir: 'asc' | 'desc' }[]; columns?: string[] }

const r1 = (v: number | null | undefined) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const inRange = (d: string, f: ExportFilters) => (!f.from || d >= f.from) && (!f.to || d <= f.to);

export async function build(prisma: PrismaClient, key: DatasetKey, f: ExportFilters = {}, now = new Date()): Promise<Dataset> {
  const p = await prisma.profile.findFirst();
  const today = localDateString(now, p!.timezone);
  const from = f.from ?? addDaysStr(today, -365);
  const to = f.to ?? today;
  switch (key) {
    case 'syllabus': {
      const all: Record<string, { label: string; get: (r: Awaited<ReturnType<typeof explorerRows>>[number]) => Cell }> = {
        subject: { label: 'Subject', get: (r) => r.subject }, chapter: { label: 'Chapter', get: (r) => r.chapter }, topic: { label: 'Topic', get: (r) => r.topic }, papers: { label: 'Papers', get: (r) => r.papers.join(' ') },
        status: { label: 'Status', get: (r) => r.status }, completion: { label: 'Checklist %', get: (r) => r.completion }, difficulty: { label: 'Difficulty', get: (r) => r.difficulty }, priority: { label: 'Priority', get: (r) => r.priority },
        revision: { label: 'Revision', get: (r) => r.revision }, nextRevision: { label: 'Next revision', get: (r) => r.nextRevision }, retention: { label: 'Retention %', get: (r) => r.retention }, resources: { label: 'Resources', get: (r) => r.resources },
        mcqAccuracy: { label: 'MCQ %', get: (r) => r.mcqAccuracy }, mcqAttempted: { label: 'MCQs attempted', get: (r) => r.mcqAttempted }, mainsAverage: { label: 'Mains %', get: (r) => r.mainsAverage }, mainsAnswers: { label: 'Mains answers', get: (r) => r.mainsAnswers },
        hours: { label: 'Hours', get: (r) => r.hours }, lastStudied: { label: 'Last studied', get: (r) => r.lastStudied }, weak: { label: 'Weak', get: (r) => (r.weak ? 'yes' : '') },
      };
      const cols = (f.columns?.length ? f.columns : Object.keys(all)).filter((c) => all[c]);
      const rows = sortRows(applyFilters(await explorerRows(prisma, now), f.explorer ?? {}), (f.sort ?? []) as never);
      return { title: 'Syllabus — topic explorer', sheets: [{ name: 'Topics', head: cols.map((c) => all[c]!.label), rows: rows.map((r) => cols.map((c) => all[c]!.get(r))) }] };
    }
    case 'progress': {
      const s = await loadSnapshot(prisma);
      const rows = s.subjects.map((x) => { const c = s.coverage({ subjectKey: x.key }); return [x.name, c.leafCount, c.completeCount, r1(c.completion.kind === 'value' ? c.completion.value : null), r1(c.partial.kind === 'value' ? c.partial.value : null)] as Cell[]; }).filter((r) => (r[1] as number) > 0);
      const stage = (['PRELIMS', 'MAINS'] as const).map((sg) => { const c = s.coverage({ stage: sg }); return [sg === 'PRELIMS' ? 'Prelims' : 'Mains', c.leafCount, c.completeCount, r1(c.completion.kind === 'value' ? c.completion.value : null), r1(c.partial.kind === 'value' ? c.partial.value : null)] as Cell[]; });
      const head = ['Scope', 'Topics', 'Complete', 'Complete % (weighted)', 'Partial %'];
      return { title: 'Subject progress', sheets: [{ name: 'Subjects', head, rows }, { name: 'Stages', head, rows: stage }] };
    }
    case 'studyLog': {
      const rows = await st.sessionsInRange(prisma, from, to, now);
      return { title: `Study log ${from} – ${to}`, sheets: [{ name: 'Sessions', head: ['Date', 'Start', 'Activity', 'Subject', 'Topic', 'Resource', 'Task', 'Source', 'Minutes'], rows: rows.map((x) => [x.date, x.untimed ? 'untimed' : x.startedAt.slice(11, 16) + ' UTC', x.activityType, x.subject, x.topic, x.resource, x.task, x.source, Math.round(x.secondsInRange / 60)]) }] };
    }
    case 'weekly': {
      const out: Cell[][] = [];
      for (let w = weekStartOf(from), n = 0; w <= to && n < 60; w = addDaysStr(w, 7), n++) {
        const k = await pl.week(prisma, w, now);
        out.push([w, r1(k.actualSeconds / 3600), r1(k.targetMinutes / 60), r1(k.timeAchievement.shown.kind === 'value' ? k.timeAchievement.shown.value : null), k.taskCompletion.planned, k.taskCompletion.completed, r1(k.taskCompletion.metric.kind === 'value' ? k.taskCompletion.metric.value : null), k.locked ? 'locked' : 'open']);
      }
      return { title: `Weekly performance ${from} – ${to}`, sheets: [{ name: 'Weeks', head: ['Week of', 'Actual h', 'Target h', 'Time achievement %', 'Tasks planned', 'Tasks done', 'Task completion %', 'Week'], rows: out }] };
    }
    case 'revisions': {
      const rows = await prisma.revision.findMany({ include: { track: { include: { node: { select: { title: true } } } } }, orderBy: [{ scheduledFor: 'asc' }] });
      return { title: 'Revision history', sheets: [{ name: 'Revisions', head: ['Topic', 'Revision', 'Scheduled', 'First set for', 'Status', 'Done on', 'Score %', 'Why this date', 'Notes'], rows: rows.filter((r) => inRange(S(r.scheduledFor), { from, to: f.to ?? '9999-12-31' })).map((r) => [r.track.node.title, r.seq, S(r.scheduledFor), S(r.originalScheduledFor), r.proposed ? 'PROPOSED' : r.status, r.completedOn ? S(r.completedOn) : null, r1(r.score), r.reason, r.notes]) }] };
    }
    case 'mcq': {
      const sets = (await pr.listSets(prisma, { kind: 'PRACTICE', status: 'DONE' })).filter((x) => inRange(x.date, { from, to }));
      const qs = await pr.listQuestions(prisma, { limit: 1000 });
      return { title: `MCQ results ${from} – ${to}`, sheets: [
        { name: 'Practice sets', head: ['Date', 'Name', 'Source', 'Entry', 'Correct', 'Incorrect', 'Skipped', 'Accuracy %'], rows: sets.map((x) => [x.date, x.name, x.source + (x.pyqYear ? ` ${x.pyqYear}` : ''), x.entry, x.counts.correct, x.counts.incorrect, x.counts.skipped, r1(x.accuracy.kind === 'value' ? x.accuracy.value : null)]) },
        { name: 'Question attempts', head: ['Date', 'Question', 'Topic', 'Source', 'Your answer', 'Key', 'Result', 'Mistake', 'Confidence'], rows: qs.flatMap((q) => q.history.filter((h) => inRange(h.on, { from, to })).map((h) => [h.on, q.ref ?? (q.text ?? '').slice(0, 120), q.topic, q.source + (q.pyqYear ? ` ${q.pyqYear}` : ''), h.myAnswer, q.correctOption, h.result, h.mistake, h.confidence])) },
      ] };
    }
    case 'mocks': {
      const tests = (await pr.listSets(prisma, { kind: 'TEST', status: 'DONE' })).filter((x) => inRange(x.date, { from, to }));
      const papers = (await mn.listPapers(prisma, { status: 'DONE' })).filter((x) => inRange(x.date, { from, to }));
      const mocks = (await iv.mocks(prisma)).filter((m) => m.status === 'DONE' && inRange(m.date, { from, to }));
      return { title: `Mock tests ${from} – ${to}`, sheets: [
        { name: 'Prelims tests', head: ['Date', 'Name', 'Type', 'Correct', 'Incorrect', 'Skipped', 'Accuracy %', 'Net', 'Max', '% of max', 'Qualifies'], rows: tests.map((x) => [x.date, x.name, x.testType, x.counts.correct, x.counts.incorrect, x.counts.skipped, r1(x.accuracy.kind === 'value' ? x.accuracy.value : null), r1(x.net), x.maxMarks, r1(x.percentOfMax), x.qualifies === null ? null : x.qualifies ? 'yes' : 'no']) },
        { name: 'Mains papers', head: ['Date', 'Name', 'Kind', 'Paper', 'Marks', 'Max', '% of paper', '% of answered', 'Marked by'], rows: papers.map((x) => [x.date, x.name, x.kind, x.paper, r1(x.marks), x.maxMarks, r1(x.ofPaper), r1(x.ofAnswered), x.evaluator]) },
        { name: 'Mock interviews', head: ['Date', 'Panel', 'Mode', 'Overall /5', 'Average /5', 'Marks', 'Max', 'Rated by'], rows: mocks.map((m) => [m.date, m.panel, m.mode, m.overall, r1(m.average), m.marks, m.maxMarks, m.evaluator]) },
      ] };
    }
    case 'mains': {
      const answers = await mn.listAnswers(prisma, { from, to });
      return { title: `Mains evaluations ${from} – ${to}`, sheets: [{ name: 'Answers', head: ['Date', 'Paper', 'Topic', 'Question', 'Directive', 'Marks', 'Max', '%', 'Marked by', 'Minutes', ...DIMENSIONS.map((d) => d.label), 'Self avg /5'], rows: answers.map((a) => [a.date, a.paper, a.topic, a.question, a.directive, a.marks, a.maxMarks, r1(a.percent), a.evaluator, a.minutes, ...DIMENSIONS.map((d) => { const e = a.evaluations.find((x) => x.dimension === d.key)!; return e.rated ? (e.rating ?? 'N/A') : null; }), r1(a.selfAverage)]) }] };
    }
    case 'readiness': {
      const r = await an.computeReadiness(prisma, now);
      const hist = await prisma.readinessSnapshot.findMany({ orderBy: { date: 'asc' } });
      return { title: `Readiness report ${r.today}`, sheets: [
        { name: 'Scores', head: ['Stage', 'Score', 'Status', 'Weight with evidence %', 'Missing'], rows: (['PRELIMS', 'MAINS', 'INTERVIEW'] as const).map((s) => [s, r1(r[s].score), r[s].status, Math.round(r[s].coveredWeight * 100), r[s].missing.join('; ')]) },
        { name: 'Components', head: ['Stage', 'Component', 'Weight', 'Value', 'Evidence', 'Minimum', 'Counts', 'How'], rows: (['PRELIMS', 'MAINS', 'INTERVIEW'] as const).flatMap((s) => r[s].components.map((c) => [s, c.label, c.weight, r1(c.value), `${c.evidence} ${c.evidenceUnit}`, c.minimum, c.enough ? 'yes' : 'no', c.formula])) },
        { name: 'History', head: ['Date', 'Stage', 'Score', 'Status'], rows: hist.map((h) => [S(h.date), h.stage, r1(h.score), h.status]) },
      ] };
    }
    case 'interview': {
      const d = await iv.daf(prisma);
      const qs = await iv.questions(prisma, {}, now);
      const mocks = (await iv.mocks(prisma)).filter((m) => m.status === 'DONE');
      const priv = d.sections.flatMap((s) => s.entries).filter((e) => e.isPrivate).length;
      return { title: 'Interview preparation', sheets: [
        { name: 'DAF', head: ['Section', 'Entry', 'Status', 'Details', 'Questions ready'], rows: d.sections.flatMap((s) => s.entries.filter((e) => !e.isPrivate).map((e) => [s.name, e.title, e.status, e.details, `${e.questionsReady}/${e.questions}`])).concat(priv ? [[`${priv} private entr${priv === 1 ? 'y' : 'ies'} left out`, null, null, null, null]] : []) },
        { name: 'Questions', head: ['Category', 'Question', 'Status', 'Practised', 'Last practised', 'Last rating'], rows: qs.filter((q) => !q.dafEntry?.isPrivate).map((q) => [q.category, q.question, q.status, q.practiceCount, q.lastPractised, q.lastRating]) },
        { name: 'Mocks', head: ['Date', 'Panel', ...MOCK_DIMENSIONS.map((m) => m.label), 'Rated by'], rows: mocks.map((m) => [m.date, m.panel, ...MOCK_DIMENSIONS.map((x) => m.ratings.find((r) => r.dimension === x.key)?.rating ?? null), m.evaluator]) },
      ] };
    }
  }
}

function checkTarget(path: string, ext: '.csv' | '.xlsx') {
  if (!isAbsolute(path)) throw new ExportError('Choose a full file path.');
  if (extname(path).toLowerCase() !== ext) throw new ExportError(`The file name must end in ${ext}.`);
  if (!existsSync(dirname(path)) || !statSync(dirname(path)).isDirectory()) throw new ExportError('That folder does not exist.');
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60);

async function writeXlsx(ds: Dataset, path: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'UPSC CSE 2027 Tracker';
  for (const sh of ds.sheets) {
    const ws = wb.addWorksheet(safeName(sh.name).slice(0, 31) || 'Sheet');
    ws.addRow(sh.head).font = { bold: true };
    for (const r of sh.rows) ws.addRow(r.map((c) => (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c) ? new Date(`${c}T00:00:00Z`) : c)));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.columns.forEach((col, i) => { col.width = Math.min(60, Math.max(10, sh.head[i]!.length + 2, ...sh.rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 2))); });
    ws.eachRow((row, n) => { if (n > 1) row.eachCell((cell) => { if (cell.value instanceof Date) cell.numFmt = 'yyyy-mm-dd'; }); });
  }
  await wb.xlsx.writeFile(path);
}

/** Write one dataset; a multi-sheet CSV export writes one file per sheet next to the chosen name. */
export async function write(prisma: PrismaClient, key: DatasetKey, format: 'csv' | 'xlsx', path: string, f: ExportFilters = {}, now = new Date()) {
  checkTarget(path, format === 'csv' ? '.csv' : '.xlsx');
  const ds = await build(prisma, key, f, now);
  const written: string[] = [];
  if (format === 'xlsx') {
    await writeXlsx(ds, path);
    written.push(path);
  } else {
    ds.sheets.forEach((sh, i) => {
      const target = i === 0 ? path : path.replace(/\.csv$/i, ` - ${safeName(sh.name)}.csv`);
      writeFileSync(target, toCsv(sh.head, sh.rows), 'utf8');
      written.push(target);
    });
  }
  await prisma.auditLog.create({ data: { entityType: 'Export', entityId: key, action: `export-${format}`, changes: { files: written.length, rows: ds.sheets.reduce((a, s) => a + s.rows.length, 0) } } });
  return { written, rows: ds.sheets.map((s) => ({ sheet: s.name, rows: s.rows.length })) };
}

/** D-118: "everything" = a dated folder of CSVs for every dataset plus a full backup file. */
export async function writeEverything(prisma: PrismaClient, folder: string, opts: { connectionString: string; appVersion: string }, now = new Date()) {
  if (!isAbsolute(folder) || !existsSync(folder) || !statSync(folder).isDirectory()) throw new ExportError('Choose an existing folder.');
  const p = await prisma.profile.findFirst();
  const stamp = `${localDateString(now, p!.timezone)}-${String(now.getTime()).slice(-6)}`;
  const dir = join(folder, `UPSC-export-${stamp}`);
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const key of DATASETS) {
    const ds = await build(prisma, key, { from: '2000-01-01' }, now);
    for (const sh of ds.sheets) {
      const file = join(dir, `${key} - ${safeName(sh.name)}.csv`);
      writeFileSync(file, toCsv(sh.head, sh.rows), 'utf8');
      files.push(file);
    }
  }
  const b = await createBackup({ connectionString: opts.connectionString, backupDir: dir, reason: 'manual', appVersion: opts.appVersion });
  files.push(b.path);
  writeFileSync(join(dir, 'README.txt'), `UPSC CSE 2027 Tracker — full export (${stamp}).\r\n\r\nEach .csv opens in Excel or any spreadsheet. The .upscbak.json.gz file is a complete backup the app can restore (Settings → Backup & restore).\r\nBackups are plain gzipped JSON, not encrypted. Private DAF entries are not in the CSVs but are in the backup.\r\n`, 'utf8');
  await prisma.auditLog.create({ data: { entityType: 'Export', entityId: 'everything', action: 'export-everything', changes: { files: files.length } } });
  return { folder: dir, files: files.length };
}
