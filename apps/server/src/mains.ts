/**
 * Mains answer writing & History Optional (Phase 7): answers and essays with
 * nine-dimension self-evaluation, improvement actions, test papers, analytics
 * with drill-down, and the History Optional unit dashboard (D-083–D-091).
 * Evaluation is yours or typed in from an evaluator; nothing is invented.
 */
import {
  answerCoverage,
  averageNormalised,
  DIMENSION_KEYS,
  dimensionAverage,
  FIRST_MAINS_ITEM,
  localDateString,
  normalised,
  paperTotal,
  rankDimensions,
  timePerMark,
  weekStartOf,
  type DimensionKey,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import * as pl from './planner.js';
import { addManualTx, TimeError } from './studyTime.js';
import { loadSnapshot } from './syllabusData.js';

export class MainsError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);
export type EvaluatorKey = 'SELF' | 'COACHING' | 'MENTOR' | 'PEER';
type Source = 'COACHING' | 'PYQ' | 'BOOK' | 'OTHER';

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new MainsError('Profile missing.');
  return p;
}
async function audit(t: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue } });
}

/** One session per paper or stand-alone answer (D-087). */
async function syncSession(t: Tx, current: { id: string; activeSeconds: number; startedAt: Date } | null, want: { minutes: number; date: string; description: string; nodeId?: string | null; paperId?: string | null } | null, tz: string, now: Date) {
  const same = current && want && current.activeSeconds === want.minutes * 60 && localDateString(current.startedAt, tz) === want.date;
  if (same) return current!.id;
  if (current) await t.studySession.delete({ where: { id: current.id } });
  if (!want) return null;
  try {
    return (await addManualTx(t, { date: want.date, durationMin: want.minutes, activityType: 'ANSWER_WRITING', description: want.description, nodeId: want.nodeId ?? null, paperId: want.paperId ?? null }, now)).id;
  } catch (e) {
    if (e instanceof TimeError) throw new MainsError(e.message);
    throw e;
  }
}

// ───────────────────────── Directives ─────────────────────────

export async function directives(prisma: PrismaClient) {
  return prisma.directive.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, isSystem: true } });
}
export function addDirective(prisma: PrismaClient, name: string) {
  return tx(prisma, async (t) => {
    const n = name.trim();
    if (!n) throw new MainsError('Give the directive a name.');
    if (await t.directive.findUnique({ where: { name: n } })) throw new MainsError('That directive already exists.');
    const max = await t.directive.aggregate({ _max: { sortOrder: true } });
    return { id: (await t.directive.create({ data: { name: n, sortOrder: (max._max.sortOrder ?? 0) + 1 } })).id };
  });
}

// ───────────────────────── Papers ─────────────────────────

export interface PaperIn {
  kind: 'SECTIONAL' | 'FULL' | 'ESSAY';
  name: string;
  date: string;
  paperId?: string | null;
  status: 'SCHEDULED' | 'DONE';
  byAnswer: boolean;
  questionsTotal?: number | null;
  questionsAttempted?: number | null;
  minutesAllowed?: number | null;
  minutesTaken?: number | null;
  alreadyTimed?: boolean;
  totalMarks?: number | null;
  maxMarks?: number | null;
  evaluator?: EvaluatorKey | null;
  source?: Source;
  sourceDetail?: string | null;
  notes?: string | null;
}

export function savePaper(prisma: PrismaClient, id: string | null, input: PaperIn, now = new Date()) {
  return tx(prisma, async (t) => {
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    const name = input.name.trim();
    if (!name) throw new MainsError('Give the paper a name.');
    if (input.status === 'DONE' && input.date > today) throw new MainsError('A result cannot be dated in the future. Schedule it instead.');
    if (input.maxMarks != null && input.maxMarks <= 0) throw new MainsError('Maximum marks must be more than 0.');
    if (!input.byAnswer && input.totalMarks != null) {
      if (input.totalMarks < 0) throw new MainsError('Marks cannot be negative.');
      if (input.maxMarks != null && input.totalMarks > input.maxMarks) throw new MainsError('Marks cannot exceed the maximum.');
    }
    if (input.questionsAttempted != null && input.questionsTotal != null && input.questionsAttempted > input.questionsTotal) throw new MainsError('Attempted cannot exceed the number of questions.');
    let paperId = input.paperId ?? null;
    if (input.kind === 'ESSAY' && !paperId) paperId = (await t.paper.findFirst({ where: { code: 'MAINS_ESSAY', stage: { cycle: { isActive: true } } } }))?.id ?? null;
    const before = id ? await t.mainsPaper.findUnique({ where: { id }, include: { session: true } }) : null;
    if (id && !before) throw new MainsError('Paper not found.');
    const data = {
      kind: input.kind, name, date: D(input.date), paperId, status: input.status, byAnswer: input.byAnswer,
      questionsTotal: input.questionsTotal ?? null, questionsAttempted: input.questionsAttempted ?? null,
      minutesAllowed: input.minutesAllowed ?? null, minutesTaken: input.minutesTaken ?? null,
      totalMarks: input.byAnswer ? null : input.totalMarks ?? null, maxMarks: input.maxMarks ?? null, evaluator: input.evaluator ?? null,
      source: input.source ?? 'COACHING', sourceDetail: input.sourceDetail?.trim() || null, notes: input.notes ?? null,
    };
    const paper = id ? await t.mainsPaper.update({ where: { id }, data }) : await t.mainsPaper.create({ data });
    const want = input.status === 'DONE' && !input.alreadyTimed && input.minutesTaken ? { minutes: input.minutesTaken, date: input.date, description: name } : null;
    if (before?.session) await t.mainsPaper.update({ where: { id: paper.id }, data: { sessionId: null } });
    const sid = await syncSession(t, before?.session ?? null, want, p.timezone, now);
    await t.mainsPaper.update({ where: { id: paper.id }, data: { sessionId: sid } });
    // Answers in a paper share its date and paper.
    if (id) await t.mainsAnswer.updateMany({ where: { mainsPaperId: paper.id }, data: { date: D(input.date), ...(paperId ? { paperId } : {}) } });
    await audit(t, 'MainsPaper', paper.id, id ? 'paper-edit' : 'paper-create', { name, status: input.status, date: input.date });
    return { id: paper.id };
  });
}

export function deletePaper(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const p = await t.mainsPaper.findUnique({ where: { id }, include: { answers: { select: { id: true } } } });
    if (!p) throw new MainsError('Paper not found.');
    if (p.sessionId) {
      await t.mainsPaper.update({ where: { id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: p.sessionId } });
    }
    await t.mainsPaper.delete({ where: { id } });
    await audit(t, 'MainsPaper', id, 'paper-delete', { name: p.name, answers: p.answers.length });
    return { ok: true };
  });
}

type AnswerRow = Prisma.MainsAnswerGetPayload<{ include: { evaluations: true; actions: true; node: true; subject: true; paper: true; mainsPaper: { select: { id: true; name: true } } } }>;

function answerView(a: AnswerRow) {
  const pct = normalised(a.marks, a.maxMarks);
  const ratings = DIMENSION_KEYS.map((k) => a.evaluations.find((e) => e.dimension === k));
  return {
    id: a.id,
    mainsPaperId: a.mainsPaperId,
    mainsPaper: a.mainsPaper?.name ?? null,
    date: S(a.date),
    paperId: a.paperId,
    paper: a.paper?.code ?? null,
    paperName: a.paper?.name ?? null,
    subjectId: a.subjectId,
    subject: a.subject?.name ?? null,
    nodeId: a.nodeId,
    topic: a.node?.title ?? null,
    question: a.question,
    directive: a.directive,
    wordLimit: a.wordLimit,
    wordsWritten: a.wordsWritten,
    maxMarks: a.maxMarks,
    marks: a.marks,
    percent: pct.kind === 'value' ? pct.value : null,
    evaluator: a.evaluator,
    minutes: a.minutes,
    source: a.source,
    sourceDetail: a.sourceDetail,
    pyqYear: a.pyqYear,
    answerText: a.answerText,
    attachmentPath: a.attachmentPath,
    feedback: a.feedback,
    essaySection: a.essaySection,
    sessionId: a.sessionId,
    evaluations: DIMENSION_KEYS.map((k, i) => ({ dimension: k, rated: !!ratings[i], rating: ratings[i]?.rating ?? null, comment: ratings[i]?.comment ?? null })),
    selfAverage: dimensionAverage(a.evaluations.map((e) => e.rating)),
    actions: a.actions.sort((x, y) => x.sortOrder - y.sortOrder).map((x) => ({ id: x.id, text: x.text, done: !!x.doneAt, taskId: x.taskId })),
  };
}
const answerInclude = { evaluations: true, actions: true, node: true, subject: true, paper: true, mainsPaper: { select: { id: true, name: true } } } as const;

export async function listPapers(prisma: PrismaClient, input: { status?: 'SCHEDULED' | 'DONE' | null } = {}) {
  const rows = await prisma.mainsPaper.findMany({ where: input.status ? { status: input.status } : {}, include: { answers: { select: { marks: true, maxMarks: true } }, paper: true }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
  return rows.map((p) => ({ ...paperHeader(p), ...paperTotal({ byAnswer: p.byAnswer, answers: p.answers.map((a) => ({ marks: a.marks, max: a.maxMarks })), totalMarks: p.totalMarks, maxMarks: p.maxMarks }), answers: p.answers.length }));
}

function paperHeader(p: Prisma.MainsPaperGetPayload<{ include: { paper: true } }>) {
  return { id: p.id, kind: p.kind, name: p.name, date: S(p.date), paperId: p.paperId, paper: p.paper?.code ?? null, paperName: p.paper?.name ?? null, status: p.status, byAnswer: p.byAnswer, questionsTotal: p.questionsTotal, questionsAttempted: p.questionsAttempted, minutesAllowed: p.minutesAllowed, minutesTaken: p.minutesTaken, totalMarks: p.totalMarks, maxMarks: p.maxMarks, evaluator: p.evaluator, source: p.source, sourceDetail: p.sourceDetail, sessionId: p.sessionId, notes: p.notes };
}

export async function getPaper(prisma: PrismaClient, id: string) {
  const p = await prisma.mainsPaper.findUnique({ where: { id }, include: { paper: true, answers: { include: answerInclude, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } });
  if (!p) throw new MainsError('Paper not found.');
  const answers = p.answers.map(answerView);
  return { ...paperHeader(p), ...paperTotal({ byAnswer: p.byAnswer, answers: p.answers.map((a) => ({ marks: a.marks, max: a.maxMarks })), totalMarks: p.totalMarks, maxMarks: p.maxMarks }), answers };
}

// ───────────────────────── Answers ─────────────────────────

export interface AnswerIn {
  mainsPaperId?: string | null;
  date: string;
  paperId?: string | null;
  subjectId?: string | null;
  nodeId?: string | null;
  question: string;
  directive?: string | null;
  wordLimit?: number | null;
  wordsWritten?: number | null;
  maxMarks: number;
  marks?: number | null;
  evaluator?: EvaluatorKey | null;
  minutes?: number | null;
  alreadyTimed?: boolean;
  source?: Source;
  sourceDetail?: string | null;
  pyqYear?: number | null;
  answerText?: string | null;
  attachmentPath?: string | null;
  feedback?: string | null;
  essaySection?: string | null;
  evaluations?: { dimension: string; rating: number | null; comment?: string | null }[];
  actions?: { id?: string | null; text: string; done: boolean }[];
}

/** Create or update an answer. Returns the checklist suggestion (D-091) when it applies. */
export async function saveAnswer(prisma: PrismaClient, id: string | null, sent: AnswerIn, now = new Date()) {
  const saved = await tx(prisma, async (t) => {
    // On an update, a field you leave out keeps its current value.
    let input = sent;
    if (id) {
      const cur = await t.mainsAnswer.findUnique({ where: { id } });
      if (!cur) throw new MainsError('Answer not found.');
      const keys = ['mainsPaperId', 'paperId', 'subjectId', 'nodeId', 'directive', 'wordLimit', 'wordsWritten', 'marks', 'evaluator', 'minutes', 'source', 'sourceDetail', 'pyqYear', 'answerText', 'attachmentPath', 'feedback', 'essaySection'] as const;
      input = { ...sent };
      for (const k of keys) if (sent[k] === undefined) (input as unknown as Record<string, unknown>)[k] = cur[k];
    }
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    const question = input.question.trim();
    if (!question) throw new MainsError('Enter the question.');
    if (!(input.maxMarks > 0)) throw new MainsError('Maximum marks must be more than 0.');
    if (input.marks != null && (input.marks < 0 || input.marks > input.maxMarks)) throw new MainsError(`Marks must be between 0 and ${input.maxMarks}.`);
    if (input.marks != null && !input.evaluator) throw new MainsError('Say who gave the marks (you, coaching, mentor or peer).');
    let date = input.date;
    let paperId = input.paperId ?? null;
    const sitting = input.mainsPaperId ? await t.mainsPaper.findUnique({ where: { id: input.mainsPaperId } }) : null;
    if (input.mainsPaperId && !sitting) throw new MainsError('Test paper not found.');
    if (sitting) {
      date = S(sitting.date);
      paperId = paperId ?? sitting.paperId;
    }
    if (date > today) throw new MainsError('An answer cannot be dated in the future.');
    let subjectId = input.subjectId ?? null;
    if (input.nodeId) {
      const n = await t.syllabusNode.findUnique({ where: { id: input.nodeId } });
      if (!n) throw new MainsError('Topic not found.');
      subjectId = subjectId ?? n.subjectId;
    }
    for (const e of input.evaluations ?? []) {
      if (!DIMENSION_KEYS.includes(e.dimension as DimensionKey)) throw new MainsError('Unknown evaluation dimension.');
      if (e.rating !== null && (!Number.isInteger(e.rating) || e.rating < 1 || e.rating > 5)) throw new MainsError('Ratings are 1 to 5, or not applicable.');
    }
    const before = id ? await t.mainsAnswer.findUnique({ where: { id }, include: { session: true } }) : null;
    if (id && !before) throw new MainsError('Answer not found.');
    const data = {
      mainsPaperId: input.mainsPaperId ?? null, date: D(date), paperId, subjectId, nodeId: input.nodeId ?? null, question,
      directive: input.directive?.trim() || null, wordLimit: input.wordLimit ?? null, wordsWritten: input.wordsWritten ?? null,
      maxMarks: input.maxMarks, marks: input.marks ?? null, evaluator: input.marks != null ? input.evaluator ?? null : input.evaluator ?? null,
      minutes: input.minutes ?? null, source: input.source ?? (sitting?.source ?? 'OTHER'), sourceDetail: input.sourceDetail?.trim() || sitting?.sourceDetail || null,
      pyqYear: input.source === 'PYQ' ? input.pyqYear ?? null : null, answerText: input.answerText?.trim() || null,
      attachmentPath: input.attachmentPath?.trim() || null, feedback: input.feedback?.trim() || null, essaySection: input.essaySection ?? null,
    };
    let sortOrder = before?.sortOrder ?? 0;
    if (!id && sitting) sortOrder = await t.mainsAnswer.count({ where: { mainsPaperId: sitting.id } });
    const a = id ? await t.mainsAnswer.update({ where: { id }, data }) : await t.mainsAnswer.create({ data: { ...data, sortOrder } });
    // Evaluations and actions are replaced only when sent; leaving them out keeps them.
    if (input.evaluations) await t.answerEvaluation.deleteMany({ where: { answerId: a.id } });
    for (const e of input.evaluations ?? []) await t.answerEvaluation.create({ data: { answerId: a.id, dimension: e.dimension, rating: e.rating, comment: e.comment?.trim() || null } });
    // Actions: keep ids you sent (and their task links), remove the rest.
    const keep = (input.actions ?? []).filter((x) => x.id).map((x) => x.id!);
    if (input.actions) await t.improvementAction.deleteMany({ where: { answerId: a.id, id: { notIn: keep } } });
    for (const [i, x] of (input.actions ?? []).entries()) {
      const text = x.text.trim();
      if (!text) continue;
      if (x.id) {
        const cur = await t.improvementAction.findUnique({ where: { id: x.id } });
        await t.improvementAction.update({ where: { id: x.id }, data: { text, sortOrder: i, doneAt: x.done ? cur?.doneAt ?? now : null } });
      } else await t.improvementAction.create({ data: { answerId: a.id, text, sortOrder: i, doneAt: x.done ? now : null } });
    }
    // Hours (D-087): answers inside a paper count through the paper.
    const want = !sitting && !input.alreadyTimed && input.minutes ? { minutes: input.minutes, date, description: question.slice(0, 80), nodeId: input.nodeId ?? null, paperId } : null;
    if (before?.session) await t.mainsAnswer.update({ where: { id: a.id }, data: { sessionId: null } });
    const sid = await syncSession(t, before?.session ?? null, want, p.timezone, now);
    await t.mainsAnswer.update({ where: { id: a.id }, data: { sessionId: sid } });
    await audit(t, 'MainsAnswer', a.id, id ? 'answer-edit' : 'answer-create', { paperId, nodeId: input.nodeId ?? null, marks: input.marks ?? null, maxMarks: input.maxMarks, evaluator: input.evaluator ?? null });
    return { id: a.id, nodeId: input.nodeId ?? null };
  });
  return { id: saved.id, suggestItem: saved.nodeId ? await checklistSuggestion(prisma, saved.nodeId) : null };
}

/** D-091: offer "Write a Mains answer" when it applies to the topic and is not ticked. */
async function checklistSuggestion(prisma: PrismaClient, nodeId: string) {
  const s = await loadSnapshot(prisma);
  if (!s.isLeaf(nodeId)) return null;
  const item = s.checklistOf(nodeId).find((c) => c.label === FIRST_MAINS_ITEM && c.applies && !c.hidden && !c.done);
  return item ? { nodeId, itemId: item.id, label: item.label } : null;
}

export function deleteAnswer(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const a = await t.mainsAnswer.findUnique({ where: { id } });
    if (!a) throw new MainsError('Answer not found.');
    if (a.sessionId) {
      await t.mainsAnswer.update({ where: { id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: a.sessionId } });
    }
    await t.mainsAnswer.delete({ where: { id } });
    await audit(t, 'MainsAnswer', id, 'answer-delete', { question: a.question.slice(0, 80) });
    return { ok: true };
  });
}

export async function getAnswer(prisma: PrismaClient, id: string) {
  const a = await prisma.mainsAnswer.findUnique({ where: { id }, include: answerInclude });
  if (!a) throw new MainsError('Answer not found.');
  return { ...answerView(a), suggestItem: a.nodeId ? await checklistSuggestion(prisma, a.nodeId) : null };
}

export interface Filter { from?: string | null; to?: string | null; paperId?: string | null; subjectId?: string | null; evaluator?: EvaluatorKey | null; source?: Source | null; search?: string | null }

async function answersWhere(f: Filter): Promise<Prisma.MainsAnswerWhereInput> {
  return {
    ...(f.from || f.to ? { date: { ...(f.from ? { gte: D(f.from) } : {}), ...(f.to ? { lte: D(f.to) } : {}) } } : {}),
    ...(f.paperId ? { paperId: f.paperId } : {}),
    ...(f.subjectId ? { subjectId: f.subjectId } : {}),
    ...(f.evaluator ? { evaluator: f.evaluator } : {}),
    ...(f.source ? { source: f.source } : {}),
    ...(f.search ? { OR: [{ question: { contains: f.search, mode: 'insensitive' as const } }, { node: { title: { contains: f.search, mode: 'insensitive' as const } } }] } : {}),
  };
}

export async function listAnswers(prisma: PrismaClient, f: Filter = {}) {
  const rows = await prisma.mainsAnswer.findMany({ where: await answersWhere(f), include: answerInclude, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 500 });
  return rows.map(answerView);
}

// ───────────────────────── Improvement actions ─────────────────────────

export async function openActions(prisma: PrismaClient) {
  const rows = await prisma.improvementAction.findMany({ where: { doneAt: null }, include: { answer: { include: { paper: true, node: true } }, task: true }, orderBy: { createdAt: 'desc' } });
  return rows.map((x) => ({ id: x.id, text: x.text, answerId: x.answerId, question: x.answer.question, paper: x.answer.paper?.code ?? null, topic: x.answer.node?.title ?? null, date: S(x.answer.date), task: x.task ? { id: x.task.id, date: S(x.task.plannedDate), status: x.task.status } : null }));
}

export function setActionDone(prisma: PrismaClient, id: string, done: boolean, now = new Date()) {
  return tx(prisma, async (t) => {
    const a = await t.improvementAction.findUnique({ where: { id } });
    if (!a) throw new MainsError('Action not found.');
    await t.improvementAction.update({ where: { id }, data: { doneAt: done ? now : null } });
    await audit(t, 'ImprovementAction', id, done ? 'action-done' : 'action-reopen', {});
    return { ok: true };
  });
}

/** D-086: turn an action into a task on today's plan. */
export async function sendActionToToday(prisma: PrismaClient, id: string, now = new Date()) {
  const a = await prisma.improvementAction.findUnique({ where: { id }, include: { answer: true } });
  if (!a) throw new MainsError('Action not found.');
  if (a.taskId) throw new MainsError('This action is already on your plan.');
  const today = localDateString(now, (await profile(prisma)).timezone);
  const task = await pl.createTask(prisma, { title: `Improve: ${a.text}`.slice(0, 300), date: today, activityType: 'ANSWER_WRITING', nodeId: a.answer.nodeId, notes: `From your answer: ${a.answer.question.slice(0, 200)}` }, now);
  await prisma.improvementAction.update({ where: { id }, data: { taskId: task.id } });
  return { taskId: task.id, date: today };
}

// ───────────────────────── Analytics & drill-down ─────────────────────────

export type Dim = 'all' | 'paper' | 'subject' | 'topic' | 'directive' | 'evaluator' | 'week' | 'source';

const keyOf = (a: ReturnType<typeof answerView>, dim: Dim): string | null => {
  switch (dim) {
    case 'all': return 'all';
    case 'paper': return a.paper ?? 'none';
    case 'subject': return a.subjectId ?? 'none';
    case 'topic': return a.nodeId;
    case 'directive': return a.directive;
    case 'evaluator': return a.evaluator ?? 'none';
    case 'week': return weekStartOf(a.date);
    case 'source': return a.source;
  }
};

function summarise(rows: ReturnType<typeof answerView>[]) {
  const avg = averageNormalised(rows.map((r) => ({ marks: r.marks, max: r.maxMarks })));
  const timed = rows.filter((r) => r.minutes);
  const tpm = timed.length ? timed.reduce((a, r) => a + timePerMark(r.minutes, r.maxMarks)!, 0) / timed.length : null;
  return { answers: rows.length, marked: avg.n, averagePercent: avg.value, minutesPerMark: tpm };
}

export async function analytics(prisma: PrismaClient, f: Filter = {}) {
  const rows = await listAnswers(prisma, f);
  const group = (dim: Dim, label: (k: string, r: ReturnType<typeof answerView>) => string) => {
    const m = new Map<string, { key: string; label: string; rows: ReturnType<typeof answerView>[] }>();
    for (const r of rows) {
      const k = keyOf(r, dim);
      if (k === null) continue;
      const e = m.get(k) ?? { key: k, label: label(k, r), rows: [] };
      e.rows.push(r);
      m.set(k, e);
    }
    return [...m.values()].map((e) => ({ key: e.key, label: e.label, ...summarise(e.rows) }));
  };
  // Dimension averages (overall and by week).
  const dimAvg = Object.fromEntries(DIMENSION_KEYS.map((k) => [k, dimensionAverage(rows.flatMap((r) => r.evaluations.filter((e) => e.dimension === k && e.rated).map((e) => e.rating)))])) as Record<DimensionKey, number | null>;
  const dimCount = Object.fromEntries(DIMENSION_KEYS.map((k) => [k, rows.flatMap((r) => r.evaluations.filter((e) => e.dimension === k && e.rating !== null)).length]));
  const weeks = [...new Set(rows.map((r) => weekStartOf(r.date)))].sort();
  const dimWeeks = weeks.map((w) => {
    const wr = rows.filter((r) => weekStartOf(r.date) === w);
    return { weekStart: w, ...Object.fromEntries(DIMENSION_KEYS.map((k) => [k, dimensionAverage(wr.flatMap((r) => r.evaluations.filter((e) => e.dimension === k && e.rated).map((e) => e.rating)))])) } as { weekStart: string } & Record<DimensionKey, number | null>;
  });
  // Coverage per Mains paper (topics with ≥1 answer ÷ topics mapped to the paper).
  const s = await loadSnapshot(prisma);
  const all = await prisma.mainsAnswer.findMany({ where: { nodeId: { not: null } }, select: { nodeId: true } });
  const answered = new Set<string>();
  for (const a of all) {
    const stack = [a.nodeId!];
    while (stack.length) {
      const n = stack.pop()!;
      const kids = s.childrenOf.get(n) ?? [];
      if (!kids.length) answered.add(n);
      else stack.push(...kids.map((k) => k.id));
    }
  }
  const mainsPapers = s.papers.filter((p) => p.stage.kind === 'MAINS');
  const coverage = mainsPapers.map((p) => {
    const leaves = s.nodes.filter((n) => s.isLeaf(n.id) && (s.papersByNode.get(n.id)?.has(p.code) ?? false)).map((n) => n.id);
    return { paperId: p.id, code: p.code, name: p.name, ...answerCoverage(leaves, answered, s.groupOf) };
  });
  const papers = await prisma.mainsPaper.findMany({ where: { status: 'DONE', ...(f.from || f.to ? { date: { ...(f.from ? { gte: D(f.from) } : {}), ...(f.to ? { lte: D(f.to) } : {}) } } : {}), ...(f.paperId ? { paperId: f.paperId } : {}) }, include: { answers: { select: { marks: true, maxMarks: true } }, paper: true }, orderBy: { date: 'asc' } });
  return {
    total: summarise(rows),
    byPaper: group('paper', (k, r) => r.paperName ?? 'No paper'),
    bySubject: group('subject', (k, r) => r.subject ?? 'No subject'),
    byTopic: group('topic', (k, r) => r.topic ?? '').sort((a, b) => b.answers - a.answers).slice(0, 100),
    byDirective: group('directive', (k) => k),
    byEvaluator: group('evaluator', (k) => k),
    weeks: group('week', (k) => k).sort((a, b) => a.key.localeCompare(b.key)),
    dimensions: DIMENSION_KEYS.map((k) => ({ key: k, average: dimAvg[k], ratings: dimCount[k] })),
    dimensionWeeks: dimWeeks,
    ranked: rankDimensions(dimAvg),
    coverage,
    papers: papers.map((p) => ({ ...paperHeader(p), ...paperTotal({ byAnswer: p.byAnswer, answers: p.answers.map((a) => ({ marks: a.marks, max: a.maxMarks })), totalMarks: p.totalMarks, maxMarks: p.maxMarks }) })),
  };
}

export async function drill(prisma: PrismaClient, f: Filter, dim: Dim, key: string) {
  const rows = (await listAnswers(prisma, f)).filter((r) => keyOf(r, dim) === key);
  return { ...summarise(rows), answers: rows };
}

// ───────────────────────── History Optional units (D-088) ─────────────────────────

export async function optionalUnits(prisma: PrismaClient, paper: 'I' | 'II', now = new Date()) {
  const s = await loadSnapshot(prisma);
  const root = s.nodes.find((n) => n.subjectKey === 'history-optional' && n.parentId === null && n.title === `Paper ${paper}`);
  if (!root) return { units: [], tests: null };
  const code = paper === 'I' ? 'MAINS_OPT1' : 'MAINS_OPT2';
  const today = localDateString(now, (await profile(prisma)).timezone);
  const units = s.childrenOf.get(root.id) ?? [];
  const subtree = (id: string): string[] => [id, ...(s.childrenOf.get(id) ?? []).flatMap((k) => subtree(k.id))];
  const [links, tracks, answers] = await Promise.all([
    prisma.resourceTopicLink.findMany({ select: { nodeId: true, resourceId: true } }),
    prisma.revisionTrack.findMany({ where: { state: 'ACTIVE' }, include: { revisions: { where: { status: 'SCHEDULED' } } } }),
    prisma.mainsAnswer.findMany({ where: { nodeId: { not: null } }, select: { nodeId: true, marks: true, maxMarks: true } }),
  ]);
  const out = units.map((u) => {
    const ids = new Set(subtree(u.id));
    const leaves = [...ids].filter((i) => s.isLeaf(i));
    const complete = leaves.filter((l) => s.completionOf(l).complete).length;
    const res = new Set(links.filter((l) => ids.has(l.nodeId)).map((l) => l.resourceId));
    const tr = tracks.filter((t) => ids.has(t.nodeId));
    const due = tr.flatMap((t) => t.revisions).filter((r) => S(r.scheduledFor) <= today).length;
    const ans = answers.filter((a) => ids.has(a.nodeId!));
    const avg = averageNormalised(ans.map((a) => ({ marks: a.marks, max: a.maxMarks })));
    return { id: u.id, title: u.title, leaves: leaves.length, complete, resources: res.size, tracks: tr.length, revisionsDue: due, answers: ans.length, averagePercent: avg.value };
  });
  const papers = await prisma.mainsPaper.findMany({ where: { status: 'DONE', paper: { code } }, include: { answers: { select: { marks: true, maxMarks: true } }, paper: true }, orderBy: { date: 'asc' } });
  const totals = papers.map((p) => paperTotal({ byAnswer: p.byAnswer, answers: p.answers.map((a) => ({ marks: a.marks, max: a.maxMarks })), totalMarks: p.totalMarks, maxMarks: p.maxMarks }));
  const pcts = totals.map((t) => t.ofPaper ?? t.ofAnswered).filter((x): x is number => x !== null);
  return { units: out, tests: { count: papers.length, averagePercent: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null, last: papers.at(-1) ? { id: papers.at(-1)!.id, name: papers.at(-1)!.name, date: S(papers.at(-1)!.date) } : null } };
}

// ───────────────────────── Connections ─────────────────────────

export async function subjectSummary(prisma: PrismaClient, subjectId: string) {
  return summarise(await listAnswers(prisma, { subjectId }));
}

export async function glance(prisma: PrismaClient, now = new Date()) {
  const today = localDateString(now, (await profile(prisma)).timezone);
  const upcoming = await prisma.mainsPaper.findMany({ where: { status: 'SCHEDULED', date: { gte: D(today) } }, orderBy: { date: 'asc' }, take: 5 });
  const recent = await listAnswers(prisma, { from: weekStartOf(today), to: today });
  const actions = await prisma.improvementAction.count({ where: { doneAt: null } });
  return { today, upcoming: upcoming.map((p) => ({ id: p.id, name: p.name, date: S(p.date), kind: p.kind })), thisWeek: summarise(recent), openActions: actions };
}

export async function byDay(prisma: PrismaClient, from: string, to: string) {
  const [papers, answers] = await Promise.all([
    prisma.mainsPaper.findMany({ where: { date: { gte: D(from), lte: D(to) } }, select: { id: true, name: true, status: true, date: true } }),
    prisma.mainsAnswer.groupBy({ by: ['date'], where: { mainsPaperId: null, date: { gte: D(from), lte: D(to) } }, _count: { _all: true } }),
  ]);
  return {
    papers: papers.map((p) => ({ id: p.id, name: p.name, status: p.status, date: S(p.date) })),
    answers: answers.map((a) => ({ date: S(a.date), count: a._count._all })),
  };
}
