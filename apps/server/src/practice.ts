/**
 * Prelims practice & tests (Phase 6): practice sets and tests (counts or
 * question by question), marking schemes, the question bank, analytics with
 * drill-down to records, and links to study hours and revision
 * (DECISIONS D-074–D-081). Nothing is invented: every number comes from what
 * you recorded.
 */
import {
  accuracy,
  addCounts,
  countsProblem,
  emptyCounts,
  isWeakMcq,
  localDateString,
  netScore,
  percentOfMax,
  qualifies,
  resultOf,
  weekStartOf,
  type AttemptResult,
  type Counts,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import { addManualTx, TimeError } from './studyTime.js';

export class PracticeError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);

export const SOURCES = ['COACHING', 'PYQ', 'BOOK', 'OTHER'] as const;
export const TEST_TYPES = ['SECTIONAL', 'FULL_GS1', 'CSAT', 'CUSTOM'] as const;
export type Source = (typeof SOURCES)[number];
export type TestTypeKey = (typeof TEST_TYPES)[number];
export type Mistake = 'DIDNT_KNOW' | 'CONCEPT_CONFUSION' | 'MISREAD' | 'SILLY' | 'BAD_ELIMINATION';
export type Conf = 'SURE' | 'FIFTY_FIFTY' | 'GUESS';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new PracticeError('Profile missing.');
  return p;
}
async function audit(t: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue } });
}
const metric = (c: Counts) => accuracy(c);

// ───────────────────────── Schemes, types, rules ─────────────────────────

export async function schemes(prisma: PrismaClient) {
  const rows = await prisma.markingScheme.findMany({ orderBy: [{ isSystem: 'desc' }, { name: 'asc' }], include: { _count: { select: { sets: true } } } });
  return rows.map((r) => ({ id: r.id, name: r.name, plus: r.plus, minus: r.minus, blank: r.blank, questionCount: r.questionCount, maxMarks: r.maxMarks, qualifyingPercent: r.qualifyingPercent, isSystem: r.isSystem, sets: r._count.sets }));
}

export interface SchemeIn { id?: string; name: string; plus: number; minus: number; blank: number; questionCount?: number | null; maxMarks?: number | null; qualifyingPercent?: number | null }

export function saveScheme(prisma: PrismaClient, input: SchemeIn) {
  return tx(prisma, async (t) => {
    const name = input.name.trim();
    if (!name) throw new PracticeError('Give the scheme a name.');
    if (!(input.plus > 0)) throw new PracticeError('Marks for a correct answer must be more than 0.');
    if (input.minus < 0) throw new PracticeError('Enter negative marks as a positive number (e.g. 0.66).');
    if (input.qualifyingPercent != null && (input.qualifyingPercent <= 0 || input.qualifyingPercent > 100)) throw new PracticeError('Qualifying % is between 0 and 100.');
    const clash = await t.markingScheme.findFirst({ where: { name, ...(input.id ? { NOT: { id: input.id } } : {}) } });
    if (clash) throw new PracticeError('A scheme with that name already exists.');
    const data = { name, plus: input.plus, minus: input.minus, blank: input.blank, questionCount: input.questionCount ?? null, maxMarks: input.maxMarks ?? null, qualifyingPercent: input.qualifyingPercent ?? null };
    if (input.id) {
      const before = await t.markingScheme.findUnique({ where: { id: input.id } });
      if (!before) throw new PracticeError('Scheme not found.');
      await t.markingScheme.update({ where: { id: input.id }, data });
      // Tests keep the values they were scored with (D-076): nothing is rescored here.
      await audit(t, 'MarkingScheme', input.id, 'scheme-edit', { from: { plus: before.plus, minus: before.minus, blank: before.blank }, to: data });
      return { id: input.id };
    }
    const s = await t.markingScheme.create({ data });
    await audit(t, 'MarkingScheme', s.id, 'scheme-create', data);
    return { id: s.id };
  });
}

export function deleteScheme(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const s = await t.markingScheme.findUnique({ where: { id } });
    if (!s) throw new PracticeError('Scheme not found.');
    if (s.isSystem) throw new PracticeError('The UPSC schemes cannot be deleted (you can edit them).');
    await t.markingScheme.delete({ where: { id } }); // sets keep their stored values
    await audit(t, 'MarkingScheme', id, 'scheme-delete', { name: s.name });
    return { ok: true };
  });
}

export async function questionTypes(prisma: PrismaClient) {
  return prisma.questionType.findMany({ orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true, isSystem: true } });
}

export function addQuestionType(prisma: PrismaClient, name: string) {
  return tx(prisma, async (t) => {
    const n = name.trim();
    if (!n) throw new PracticeError('Give the type a name.');
    if (await t.questionType.findUnique({ where: { name: n } })) throw new PracticeError('That type already exists.');
    const max = await t.questionType.aggregate({ _max: { sortOrder: true } });
    const q = await t.questionType.create({ data: { name: n, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    return { id: q.id };
  });
}

export function setRules(prisma: PrismaClient, input: { mcqWeakThreshold: number; mcqWeakMinAttempts: number }) {
  return tx(prisma, async (t) => {
    const p = await profile(t);
    if (!Number.isInteger(input.mcqWeakThreshold) || input.mcqWeakThreshold < 1 || input.mcqWeakThreshold > 100) throw new PracticeError('Threshold is 1–100%.');
    if (!Number.isInteger(input.mcqWeakMinAttempts) || input.mcqWeakMinAttempts < 1 || input.mcqWeakMinAttempts > 1000) throw new PracticeError('Minimum attempts is 1–1000.');
    await t.profile.update({ where: { id: p.id }, data: input });
    await audit(t, 'Profile', p.id, 'mcq-rules', { from: { mcqWeakThreshold: p.mcqWeakThreshold, mcqWeakMinAttempts: p.mcqWeakMinAttempts }, to: input });
    return { ok: true };
  });
}

// ───────────────────────── Sets ─────────────────────────

export interface TallyIn { subjectId?: string | null; nodeId?: string | null; correct: number; incorrect: number; skipped: number }
export interface QuestionIn {
  questionId?: string | null;
  subjectId?: string | null;
  paperId?: string | null;
  nodeId?: string | null;
  ref?: string | null;
  pyqYear?: number | null;
  difficulty?: Difficulty | null;
  typeId?: string | null;
  text?: string | null;
  options?: string[] | null;
  correctOption?: string | null;
  explanation?: string | null;
  notes?: string | null;
  myAnswer?: string | null;
  result?: AttemptResult | null;
  mistake?: Mistake | null;
  confidence?: Conf | null;
}
export interface SetIn {
  kind: 'PRACTICE' | 'TEST';
  testType?: TestTypeKey | null;
  name: string;
  date: string;
  source: Source;
  sourceDetail?: string | null;
  pyqYear?: number | null;
  paperId?: string | null;
  entry: 'TALLY' | 'QUESTIONS';
  status: 'SCHEDULED' | 'DONE';
  schemeId?: string | null;
  plus?: number | null;
  minus?: number | null;
  blank?: number | null;
  maxMarks?: number | null;
  questionCount?: number | null;
  qualifyingPercent?: number | null;
  minutesAllowed?: number | null;
  minutesTaken?: number | null;
  /** You timed this sitting with the timer, so no extra session is added (D-079) */
  alreadyTimed?: boolean;
  notes?: string | null;
  tallies?: TallyIn[];
  questions?: QuestionIn[];
}

const OPT = /^[A-Z]$/;
const normOpt = (o: string | null | undefined) => {
  if (o === null || o === undefined || o.trim() === '') return null;
  const v = o.trim().toUpperCase();
  if (!OPT.test(v)) throw new PracticeError('Answers are single letters such as A, B, C or D.');
  return v;
};

/** Create (id = null) or replace a set. Questions stay in your bank; attempts are this set's. */
export function saveSet(prisma: PrismaClient, id: string | null, input: SetIn, now = new Date()) {
  return tx(prisma, async (t) => {
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    const name = input.name.trim();
    if (!name) throw new PracticeError('Give the set a name.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new PracticeError('Choose a date.');
    if (input.status === 'DONE' && input.date > today) throw new PracticeError('A result cannot be dated in the future. Schedule it instead.');
    if (input.kind === 'TEST' && !input.testType) throw new PracticeError('Choose the test type.');
    if (input.source === 'PYQ' && input.pyqYear != null && (input.pyqYear < 1979 || input.pyqYear > Number(today.slice(0, 4)))) throw new PracticeError('PYQ year looks wrong.');
    // Scheme snapshot (D-076): chosen scheme, then your overrides.
    let sc: { plus: number | null; minus: number | null; blank: number | null; maxMarks: number | null; questionCount: number | null; qualifyingPercent: number | null } = { plus: null, minus: null, blank: null, maxMarks: null, questionCount: null, qualifyingPercent: null };
    if (input.schemeId) {
      const s = await t.markingScheme.findUnique({ where: { id: input.schemeId } });
      if (!s) throw new PracticeError('Marking scheme not found.');
      sc = { plus: s.plus, minus: s.minus, blank: s.blank, maxMarks: s.maxMarks, questionCount: s.questionCount, qualifyingPercent: s.qualifyingPercent };
    }
    for (const k of ['plus', 'minus', 'blank', 'maxMarks', 'questionCount', 'qualifyingPercent'] as const) if (input[k] !== undefined) sc[k] = input[k] ?? null;
    if (input.kind === 'TEST' && (sc.plus === null || sc.minus === null)) throw new PracticeError('A test needs a marking scheme (marks for correct and wrong answers).');
    if (sc.plus !== null && sc.blank === null) sc.blank = 0;

    const before = id ? await t.practiceSet.findUnique({ where: { id }, include: { attempts: { select: { questionId: true } }, session: true } }) : null;
    if (id && !before) throw new PracticeError('Set not found.');
    const data = {
      kind: input.kind,
      testType: input.kind === 'TEST' ? input.testType! : null,
      name,
      date: D(input.date),
      source: input.source,
      sourceDetail: input.sourceDetail?.trim() || null,
      pyqYear: input.source === 'PYQ' ? input.pyqYear ?? null : null,
      paperId: input.paperId ?? null,
      entry: input.entry,
      status: input.status,
      schemeId: input.schemeId ?? null,
      ...sc,
      minutesAllowed: input.minutesAllowed ?? null,
      minutesTaken: input.minutesTaken ?? null,
      notes: input.notes ?? null,
    };
    const set = id ? await t.practiceSet.update({ where: { id }, data }) : await t.practiceSet.create({ data });
    if (id) {
      await t.practiceTally.deleteMany({ where: { setId: set.id } });
      await t.questionAttempt.deleteMany({ where: { setId: set.id } });
    }

    if (input.status === 'DONE') {
      if (input.entry === 'TALLY') {
        for (const [i, r] of (input.tallies ?? []).entries()) {
          for (const v of [r.correct, r.incorrect, r.skipped]) if (!Number.isInteger(v) || v < 0) throw new PracticeError('Counts must be whole numbers, 0 or more.');
          let subjectId = r.subjectId ?? null;
          if (r.nodeId) {
            const n = await t.syllabusNode.findUnique({ where: { id: r.nodeId } });
            if (!n) throw new PracticeError('Topic not found.');
            subjectId = subjectId ?? n.subjectId;
          }
          if (!subjectId && !r.nodeId) throw new PracticeError(`Row ${i + 1}: choose a subject or topic.`);
          if (r.correct + r.incorrect + r.skipped === 0) continue;
          await t.practiceTally.create({ data: { setId: set.id, subjectId, nodeId: r.nodeId ?? null, correct: r.correct, incorrect: r.incorrect, skipped: r.skipped, sortOrder: i } });
        }
      } else {
        for (const [i, q] of (input.questions ?? []).entries()) {
          let qid = q.questionId ?? null;
          const correctOption = normOpt(q.correctOption);
          const myAnswer = normOpt(q.myAnswer);
          let subjectId = q.subjectId ?? null;
          if (q.nodeId) {
            const n = await t.syllabusNode.findUnique({ where: { id: q.nodeId } });
            if (!n) throw new PracticeError('Topic not found.');
            subjectId = subjectId ?? n.subjectId;
          }
          const qdata = {
            subjectId,
            paperId: q.paperId ?? input.paperId ?? null,
            nodeId: q.nodeId ?? null,
            source: input.source,
            sourceDetail: input.sourceDetail?.trim() || null,
            pyqYear: q.pyqYear ?? (input.source === 'PYQ' ? input.pyqYear ?? null : null),
            ref: q.ref?.trim() || null,
            difficulty: q.difficulty ?? null,
            typeId: q.typeId ?? null,
            text: q.text?.trim() || null,
            options: q.options && q.options.some((o) => o.trim()) ? (q.options as Prisma.InputJsonValue) : undefined,
            correctOption,
            explanation: q.explanation?.trim() || null,
            notes: q.notes?.trim() || null,
          };
          if (qid) {
            const existing = await t.question.findUnique({ where: { id: qid } });
            if (!existing) throw new PracticeError('Question not found.');
            await t.question.update({ where: { id: qid }, data: qdata });
          } else {
            qid = (await t.question.create({ data: qdata })).id;
          }
          let result: AttemptResult;
          try {
            result = resultOf(correctOption, myAnswer, q.result ?? null);
          } catch {
            throw new PracticeError(`Question ${i + 1}: give the correct answer or mark the result.`);
          }
          await t.questionAttempt.create({
            data: { questionId: qid, setId: set.id, myAnswer, result, attemptedOn: D(input.date), mistake: result === 'INCORRECT' ? q.mistake ?? null : null, confidence: result === 'SKIPPED' ? null : q.confidence ?? null, sortOrder: i },
          });
        }
      }
    }
    // Questions that were only in this set's old attempts and now have none are removed.
    if (before) {
      const old = [...new Set(before.attempts.map((a) => a.questionId))];
      for (const q of old) if ((await t.questionAttempt.count({ where: { questionId: q } })) === 0) await t.question.delete({ where: { id: q } });
    }

    // Study hours (D-079): one session per set, counted once.
    const wantMinutes = input.status === 'DONE' && !input.alreadyTimed && input.minutesTaken ? input.minutesTaken : 0;
    const sess = before?.session ?? null;
    const sameSession = sess && wantMinutes && sess.activeSeconds === wantMinutes * 60 && localDateString(sess.startedAt, p.timezone) === input.date;
    if (sess && !sameSession) {
      await t.practiceSet.update({ where: { id: set.id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: sess.id } });
    }
    if (wantMinutes && !sameSession) {
      try {
        const s = await addManualTx(t, { date: input.date, durationMin: wantMinutes, activityType: input.kind === 'TEST' ? 'MOCK_TEST' : 'MCQ_PRACTICE', description: name }, now);
        await t.practiceSet.update({ where: { id: set.id }, data: { sessionId: s.id } });
      } catch (e) {
        if (e instanceof TimeError) throw new PracticeError(e.message);
        throw e;
      }
    }
    await audit(t, 'PracticeSet', set.id, id ? 'set-edit' : 'set-create', { name, kind: input.kind, status: input.status, entry: input.entry, date: input.date });
    return { id: set.id };
  });
}

export function deleteSet(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const s = await t.practiceSet.findUnique({ where: { id }, include: { attempts: { select: { questionId: true } } } });
    if (!s) throw new PracticeError('Set not found.');
    const qids = [...new Set(s.attempts.map((a) => a.questionId))];
    if (s.sessionId) {
      await t.practiceSet.update({ where: { id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: s.sessionId } });
    }
    await t.practiceSet.delete({ where: { id } });
    for (const q of qids) if ((await t.questionAttempt.count({ where: { questionId: q } })) === 0) await t.question.delete({ where: { id: q } });
    await audit(t, 'PracticeSet', id, 'set-delete', { name: s.name, date: S(s.date), attempts: s.attempts.length });
    return { ok: true };
  });
}

type SetFull = Prisma.PracticeSetGetPayload<{ include: { tallies: true; attempts: true; paper: true } }>;

function countsOfSet(s: SetFull): Counts {
  if (s.entry === 'QUESTIONS') return s.attempts.reduce((c, a) => addCounts(c, { correct: +(a.result === 'CORRECT'), incorrect: +(a.result === 'INCORRECT'), skipped: +(a.result === 'SKIPPED') }), emptyCounts());
  return s.tallies.reduce((c, r) => addCounts(c, r), emptyCounts());
}

function summary(s: SetFull) {
  const counts = countsOfSet(s);
  const net = s.plus !== null && s.minus !== null ? netScore(counts, { plus: s.plus, minus: s.minus, blank: s.blank ?? 0 }) : null;
  return {
    counts,
    accuracy: metric(counts),
    net,
    percentOfMax: net === null ? null : percentOfMax(net, s.maxMarks),
    qualifies: net === null ? null : qualifies(net, s.maxMarks, s.qualifyingPercent),
    problem: s.status === 'DONE' ? countsProblem(counts, s.questionCount) : null,
  };
}

const setHeader = (s: SetFull) => ({
  id: s.id,
  kind: s.kind,
  testType: s.testType,
  name: s.name,
  date: S(s.date),
  source: s.source,
  sourceDetail: s.sourceDetail,
  pyqYear: s.pyqYear,
  paperId: s.paperId,
  paper: s.paper?.code ?? null,
  entry: s.entry,
  status: s.status,
  schemeId: s.schemeId,
  plus: s.plus,
  minus: s.minus,
  blank: s.blank,
  maxMarks: s.maxMarks,
  questionCount: s.questionCount,
  qualifyingPercent: s.qualifyingPercent,
  minutesAllowed: s.minutesAllowed,
  minutesTaken: s.minutesTaken,
  sessionId: s.sessionId,
  notes: s.notes,
});

export async function listSets(prisma: PrismaClient, input: { kind?: 'PRACTICE' | 'TEST' | null; status?: 'SCHEDULED' | 'DONE' | null; limit?: number } = {}) {
  const rows = await prisma.practiceSet.findMany({
    where: { ...(input.kind ? { kind: input.kind } : {}), ...(input.status ? { status: input.status } : {}) },
    include: { tallies: true, attempts: true, paper: true },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: input.limit ?? 300,
  });
  return rows.map((s) => ({ ...setHeader(s), ...summary(s) }));
}

export async function getSet(prisma: PrismaClient, id: string) {
  const s = await prisma.practiceSet.findUnique({
    where: { id },
    include: { tallies: { orderBy: { sortOrder: 'asc' }, include: { subject: true, node: true } }, attempts: { orderBy: { sortOrder: 'asc' }, include: { question: { include: { node: true, subject: true, type: true } } } }, paper: true },
  });
  if (!s) throw new PracticeError('Set not found.');
  const sum = summary(s as unknown as SetFull);
  // Subject-wise performance (from tallies or questions).
  const bySubject = new Map<string, { subject: string; counts: Counts }>();
  const bump = (name: string, c: Counts) => {
    const e = bySubject.get(name) ?? { subject: name, counts: emptyCounts() };
    e.counts = addCounts(e.counts, c);
    bySubject.set(name, e);
  };
  if (s.entry === 'TALLY') for (const r of s.tallies) bump(r.subject?.name ?? 'No subject', r);
  else for (const a of s.attempts) bump(a.question.subject?.name ?? 'No subject', { correct: +(a.result === 'CORRECT'), incorrect: +(a.result === 'INCORRECT'), skipped: +(a.result === 'SKIPPED') });
  return {
    ...setHeader(s as unknown as SetFull),
    ...sum,
    bySubject: [...bySubject.values()].map((b) => ({ ...b, accuracy: metric(b.counts), net: s.plus !== null && s.minus !== null ? netScore(b.counts, { plus: s.plus, minus: s.minus, blank: s.blank ?? 0 }) : null })),
    tallies: s.tallies.map((r) => ({ id: r.id, subjectId: r.subjectId, subject: r.subject?.name ?? null, nodeId: r.nodeId, topic: r.node?.title ?? null, correct: r.correct, incorrect: r.incorrect, skipped: r.skipped })),
    questions: s.attempts.map((a) => ({
      attemptId: a.id,
      questionId: a.questionId,
      subjectId: a.question.subjectId,
      subject: a.question.subject?.name ?? null,
      nodeId: a.question.nodeId,
      topic: a.question.node?.title ?? null,
      paperId: a.question.paperId,
      ref: a.question.ref,
      pyqYear: a.question.pyqYear,
      difficulty: a.question.difficulty,
      typeId: a.question.typeId,
      type: a.question.type?.name ?? null,
      text: a.question.text,
      options: (a.question.options as string[] | null) ?? null,
      correctOption: a.question.correctOption,
      explanation: a.question.explanation,
      notes: a.question.notes,
      myAnswer: a.myAnswer,
      result: a.result,
      mistake: a.mistake,
      confidence: a.confidence,
    })),
  };
}

// ───────────────────────── Question bank ─────────────────────────

export async function listQuestions(prisma: PrismaClient, input: { search?: string | null; subjectId?: string | null; nodeId?: string | null; wrongOnly?: boolean; repeatedOnly?: boolean; limit?: number } = {}) {
  const rows = await prisma.question.findMany({
    where: {
      ...(input.subjectId ? { subjectId: input.subjectId } : {}),
      ...(input.nodeId ? { nodeId: input.nodeId } : {}),
      ...(input.search ? { OR: [{ text: { contains: input.search, mode: 'insensitive' } }, { ref: { contains: input.search, mode: 'insensitive' } }, { notes: { contains: input.search, mode: 'insensitive' } }, { node: { title: { contains: input.search, mode: 'insensitive' } } }] } : {}),
    },
    include: { attempts: { orderBy: [{ attemptedOn: 'asc' }, { createdAt: 'asc' }], include: { set: { select: { id: true, name: true } } } }, node: true, subject: true, type: true },
    orderBy: { updatedAt: 'desc' },
    take: 1000,
  });
  const out = rows
    .map((q) => {
      const wrong = q.attempts.filter((a) => a.result === 'INCORRECT').length;
      const last = q.attempts.at(-1);
      return {
        id: q.id,
        ref: q.ref,
        text: q.text,
        subject: q.subject?.name ?? null,
        topic: q.node?.title ?? null,
        nodeId: q.nodeId,
        source: q.source,
        sourceDetail: q.sourceDetail,
        pyqYear: q.pyqYear,
        difficulty: q.difficulty,
        type: q.type?.name ?? null,
        correctOption: q.correctOption,
        attempts: q.attempts.length,
        wrong,
        lastResult: last?.result ?? null,
        lastOn: last ? S(last.attemptedOn) : null,
        history: q.attempts.map((a) => ({ id: a.id, on: S(a.attemptedOn), result: a.result, myAnswer: a.myAnswer, mistake: a.mistake, confidence: a.confidence, set: a.set?.name ?? null, setId: a.set?.id ?? null })),
      };
    })
    .filter((q) => (!input.wrongOnly || q.wrong > 0) && (!input.repeatedOnly || q.wrong >= 2));
  return out.slice(0, input.limit ?? 300);
}

export async function getQuestion(prisma: PrismaClient, id: string) {
  const q = await prisma.question.findUnique({ where: { id }, include: { attempts: { orderBy: [{ attemptedOn: 'asc' }, { createdAt: 'asc' }], include: { set: { select: { id: true, name: true } } } }, node: true, subject: true, type: true } });
  if (!q) throw new PracticeError('Question not found.');
  return {
    id: q.id, ref: q.ref, text: q.text, options: (q.options as string[] | null) ?? null, correctOption: q.correctOption, explanation: q.explanation, notes: q.notes,
    subjectId: q.subjectId, subject: q.subject?.name ?? null, nodeId: q.nodeId, topic: q.node?.title ?? null, paperId: q.paperId, source: q.source, sourceDetail: q.sourceDetail, pyqYear: q.pyqYear, difficulty: q.difficulty, typeId: q.typeId, type: q.type?.name ?? null,
    attempts: q.attempts.map((a) => ({ id: a.id, on: S(a.attemptedOn), result: a.result, myAnswer: a.myAnswer, mistake: a.mistake, confidence: a.confidence, set: a.set?.name ?? null, setId: a.set?.id ?? null })),
  };
}

/** Re-attempt a question from the bank (outside a set); history is kept. */
export function addAttempt(prisma: PrismaClient, questionId: string, input: { myAnswer?: string | null; result?: AttemptResult | null; mistake?: Mistake | null; confidence?: Conf | null; date?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    const q = await t.question.findUnique({ where: { id: questionId } });
    if (!q) throw new PracticeError('Question not found.');
    const today = localDateString(now, (await profile(t)).timezone);
    const date = input.date ?? today;
    if (date > today) throw new PracticeError('An attempt cannot be in the future.');
    const myAnswer = normOpt(input.myAnswer);
    let result: AttemptResult;
    try {
      result = resultOf(q.correctOption, myAnswer, input.result ?? null);
    } catch {
      throw new PracticeError('Give your answer, or mark the result (this question has no correct answer recorded).');
    }
    const a = await t.questionAttempt.create({ data: { questionId, myAnswer, result, attemptedOn: D(date), mistake: result === 'INCORRECT' ? input.mistake ?? null : null, confidence: result === 'SKIPPED' ? null : input.confidence ?? null } });
    await audit(t, 'Question', questionId, 'attempt-add', { result, date });
    return { id: a.id, result };
  });
}

export function updateQuestion(prisma: PrismaClient, id: string, input: Omit<QuestionIn, 'questionId' | 'myAnswer' | 'result' | 'mistake' | 'confidence'>) {
  return tx(prisma, async (t) => {
    const q = await t.question.findUnique({ where: { id } });
    if (!q) throw new PracticeError('Question not found.');
    const data: Prisma.QuestionUncheckedUpdateInput = {};
    if (input.text !== undefined) data.text = input.text?.trim() || null;
    if (input.options !== undefined) data.options = input.options && input.options.some((o) => o.trim()) ? (input.options as Prisma.InputJsonValue) : undefined;
    if (input.correctOption !== undefined) data.correctOption = normOpt(input.correctOption);
    if (input.explanation !== undefined) data.explanation = input.explanation?.trim() || null;
    if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
    if (input.difficulty !== undefined) data.difficulty = input.difficulty;
    if (input.typeId !== undefined) data.typeId = input.typeId;
    if (input.ref !== undefined) data.ref = input.ref?.trim() || null;
    if (input.nodeId !== undefined) {
      data.nodeId = input.nodeId;
      if (input.nodeId) data.subjectId = (await t.syllabusNode.findUnique({ where: { id: input.nodeId } }))?.subjectId ?? null;
    }
    await t.question.update({ where: { id }, data });
    await audit(t, 'Question', id, 'question-edit', { fields: Object.keys(data) });
    return { ok: true };
  });
}

// ───────────────────────── Analytics & drill-down ─────────────────────────

export interface Filter {
  from?: string | null;
  to?: string | null;
  kind?: 'PRACTICE' | 'TEST' | null;
  testType?: TestTypeKey | null;
  source?: Source | null;
  subjectId?: string | null;
  nodeId?: string | null;
  difficulty?: Difficulty | null;
}

/** One record behind the numbers: a tally row or a single question attempt. */
interface Fact {
  kind: 'tally' | 'attempt';
  id: string;
  setId: string | null;
  setName: string | null;
  setKind: 'PRACTICE' | 'TEST' | null;
  date: string;
  source: Source;
  pyqYear: number | null;
  subjectId: string | null;
  nodeId: string | null;
  difficulty: Difficulty | null;
  mistake: Mistake | null;
  confidence: Conf | null;
  questionId: string | null;
  counts: Counts;
}

async function index(prisma: PrismaClient) {
  const [nodes, subjects] = await Promise.all([
    prisma.syllabusNode.findMany({ where: { deletedAt: null }, select: { id: true, parentId: true, title: true, subjectId: true } }),
    prisma.subject.findMany({ select: { id: true, name: true, key: true } }),
  ]);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const under = (id: string, root: string) => {
    for (let cur: string | null | undefined = id; cur; cur = byId.get(cur)?.parentId) if (cur === root) return true;
    return false;
  };
  const path = (id: string) => {
    const out: string[] = [];
    for (let cur = byId.get(id); cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) out.unshift(cur.title);
    return out;
  };
  return { byId, subjectById, under, path };
}

async function facts(prisma: PrismaClient, f: Filter) {
  const idx = await index(prisma);
  const dateWhere = { ...(f.from ? { gte: D(f.from) } : {}), ...(f.to ? { lte: D(f.to) } : {}) };
  const sets = await prisma.practiceSet.findMany({
    where: { status: 'DONE', ...(f.from || f.to ? { date: dateWhere } : {}), ...(f.kind ? { kind: f.kind } : {}), ...(f.testType ? { testType: f.testType } : {}), ...(f.source ? { source: f.source } : {}) },
    include: { tallies: true, attempts: { include: { question: true } } },
  });
  const out: Fact[] = [];
  for (const s of sets) {
    if (s.entry === 'TALLY') {
      for (const r of s.tallies) out.push({ kind: 'tally', id: r.id, setId: s.id, setName: s.name, setKind: s.kind, date: S(s.date), source: s.source, pyqYear: s.pyqYear, subjectId: r.subjectId, nodeId: r.nodeId, difficulty: null, mistake: null, confidence: null, questionId: null, counts: { correct: r.correct, incorrect: r.incorrect, skipped: r.skipped } });
    } else {
      for (const a of s.attempts) out.push(attemptFact(a, s));
    }
  }
  // Re-attempts from the bank (no set): practice only.
  if (!f.kind || f.kind === 'PRACTICE') {
    const loose = await prisma.questionAttempt.findMany({ where: { setId: null, ...(f.from || f.to ? { attemptedOn: dateWhere } : {}) }, include: { question: true } });
    for (const a of loose) if (!f.source || a.question.source === f.source) if (!f.testType) out.push(attemptFact(a, null));
  }
  return {
    idx,
    facts: out.filter((x) => (!f.subjectId || x.subjectId === f.subjectId) && (!f.nodeId || (x.nodeId && idx.under(x.nodeId, f.nodeId))) && (!f.difficulty || x.difficulty === f.difficulty)),
  };
}

function attemptFact(a: Prisma.QuestionAttemptGetPayload<{ include: { question: true } }>, s: { id: string; name: string; kind: 'PRACTICE' | 'TEST'; source: Source; pyqYear: number | null } | null): Fact {
  return {
    kind: 'attempt',
    id: a.id,
    setId: s?.id ?? null,
    setName: s?.name ?? null,
    setKind: s?.kind ?? null,
    date: S(a.attemptedOn),
    source: a.question.source,
    pyqYear: a.question.pyqYear ?? s?.pyqYear ?? null,
    subjectId: a.question.subjectId,
    nodeId: a.question.nodeId,
    difficulty: a.question.difficulty,
    mistake: a.mistake,
    confidence: a.confidence,
    questionId: a.questionId,
    counts: { correct: +(a.result === 'CORRECT'), incorrect: +(a.result === 'INCORRECT'), skipped: +(a.result === 'SKIPPED') },
  };
}

export type Dim = 'all' | 'subject' | 'topic' | 'difficulty' | 'source' | 'pyqYear' | 'mistake' | 'confidence' | 'week' | 'set';
const keyOf = (x: Fact, dim: Dim): string | null => {
  switch (dim) {
    case 'all': return 'all';
    case 'subject': return x.subjectId ?? 'none';
    case 'topic': return x.nodeId;
    case 'difficulty': return x.kind === 'attempt' ? x.difficulty ?? 'none' : null;
    case 'source': return x.source;
    case 'pyqYear': return x.source === 'PYQ' && x.pyqYear ? String(x.pyqYear) : null;
    case 'mistake': return x.mistake;
    case 'confidence': return x.kind === 'attempt' && x.counts.skipped === 0 ? x.confidence ?? 'none' : null;
    case 'week': return weekStartOf(x.date);
    case 'set': return x.setId;
  }
};

function group(fs: Fact[], dim: Dim) {
  const m = new Map<string, { key: string; counts: Counts; records: number }>();
  for (const x of fs) {
    const k = keyOf(x, dim);
    if (k === null) continue;
    const e = m.get(k) ?? { key: k, counts: emptyCounts(), records: 0 };
    e.counts = addCounts(e.counts, x.counts);
    e.records++;
    m.set(k, e);
  }
  return [...m.values()].map((e) => ({ ...e, accuracy: metric(e.counts) }));
}

export async function analytics(prisma: PrismaClient, f: Filter) {
  const p = await profile(prisma);
  const { idx, facts: fs } = await facts(prisma, f);
  const total = fs.reduce((c, x) => addCounts(c, x.counts), emptyCounts());
  const label = (dim: Dim, key: string) => {
    if (dim === 'subject') return key === 'none' ? 'No subject' : idx.subjectById.get(key)?.name ?? '(deleted)';
    if (dim === 'topic') return idx.byId.get(key)?.title ?? '(deleted topic)';
    return key;
  };
  const dimRows = (dim: Dim) => group(fs, dim).map((g) => ({ ...g, label: label(dim, g.key), ...(dim === 'topic' ? { path: idx.path(g.key), subject: idx.subjectById.get(idx.byId.get(g.key)?.subjectId ?? '')?.name ?? '' } : {}) }));
  const topics = dimRows('topic');
  // Tests: score progression.
  const tests = await prisma.practiceSet.findMany({
    where: { kind: 'TEST', status: 'DONE', ...(f.from || f.to ? { date: { ...(f.from ? { gte: D(f.from) } : {}), ...(f.to ? { lte: D(f.to) } : {}) } } : {}), ...(f.testType ? { testType: f.testType } : {}), ...(f.source ? { source: f.source } : {}) },
    include: { tallies: true, attempts: true, paper: true },
    orderBy: { date: 'asc' },
  });
  // Repeated mistakes: questions wrong at least twice (all time).
  const wrongs = await prisma.questionAttempt.groupBy({ by: ['questionId'], where: { result: 'INCORRECT' }, _count: { _all: true }, having: { questionId: { _count: { gte: 2 } } } });
  const repeatedQs = wrongs.length ? await prisma.question.findMany({ where: { id: { in: wrongs.map((w) => w.questionId) } }, include: { node: true } }) : [];
  // Recurring mistake types within a topic (same type ≥ 2 times in the filtered records).
  const rec = new Map<string, { nodeId: string; mistake: Mistake; count: number }>();
  for (const x of fs) if (x.mistake && x.nodeId) {
    const k = `${x.nodeId}|${x.mistake}`;
    const e = rec.get(k) ?? { nodeId: x.nodeId, mistake: x.mistake, count: 0 };
    e.count++;
    rec.set(k, e);
  }
  const net = tests.map((s) => ({ ...setHeader(s), ...summary(s) }));
  return {
    rules: { threshold: p.mcqWeakThreshold, minAttempts: p.mcqWeakMinAttempts },
    total: { counts: total, accuracy: metric(total), records: fs.length, questions: fs.filter((x) => x.kind === 'attempt').length },
    netTotal: net.length ? { tests: net.length, net: net.reduce((a, t) => a + (t.net ?? 0), 0), max: net.reduce((a, t) => a + (t.maxMarks ?? 0), 0) } : null,
    bySubject: dimRows('subject').sort((a, b) => b.records - a.records),
    byTopic: topics.sort((a, b) => b.counts.correct + b.counts.incorrect - (a.counts.correct + a.counts.incorrect)).slice(0, 100),
    byDifficulty: dimRows('difficulty'),
    bySource: dimRows('source'),
    byPyqYear: dimRows('pyqYear').sort((a, b) => a.key.localeCompare(b.key)),
    byMistake: dimRows('mistake').sort((a, b) => b.records - a.records),
    byConfidence: dimRows('confidence'),
    weeks: dimRows('week').sort((a, b) => a.key.localeCompare(b.key)),
    tests: net,
    weakTopics: topics.filter((t) => isWeakMcq(t.counts, p.mcqWeakThreshold, p.mcqWeakMinAttempts)),
    repeated: repeatedQs.map((q) => ({ id: q.id, ref: q.ref, text: q.text, topic: q.node?.title ?? null, wrong: wrongs.find((w) => w.questionId === q.id)!._count._all })),
    recurringMistakes: [...rec.values()].filter((r) => r.count >= 2).map((r) => ({ ...r, topic: idx.byId.get(r.nodeId)?.title ?? '' })).sort((a, b) => b.count - a.count),
  };
}

/** The records behind one number. */
export async function drill(prisma: PrismaClient, f: Filter, dim: Dim, key: string) {
  const { idx, facts: fs } = await facts(prisma, f);
  const hit = fs.filter((x) => keyOf(x, dim) === key);
  const qIds = hit.filter((x) => x.questionId).map((x) => x.questionId!);
  const qs = qIds.length ? await prisma.question.findMany({ where: { id: { in: qIds } }, include: { attempts: { where: { id: { in: hit.map((h) => h.id) } } } } }) : [];
  const qById = new Map(qs.map((q) => [q.id, q]));
  const counts = hit.reduce((c, x) => addCounts(c, x.counts), emptyCounts());
  return {
    counts,
    accuracy: metric(counts),
    records: hit
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((x) => {
        const q = x.questionId ? qById.get(x.questionId) : undefined;
        const a = q?.attempts.find((y) => y.id === x.id);
        return {
          kind: x.kind,
          id: x.id,
          date: x.date,
          setId: x.setId,
          setName: x.setName,
          subject: x.subjectId ? idx.subjectById.get(x.subjectId)?.name ?? null : null,
          topic: x.nodeId ? idx.byId.get(x.nodeId)?.title ?? null : null,
          counts: x.counts,
          questionId: x.questionId,
          ref: q?.ref ?? null,
          text: q?.text ?? null,
          correctOption: q?.correctOption ?? null,
          myAnswer: a?.myAnswer ?? null,
          mistake: x.mistake,
          confidence: x.confidence,
          difficulty: x.difficulty,
        };
      }),
  };
}

// ───────────────────────── Connections ─────────────────────────

/**
 * D-080: topic results in a set that a revision track covers (the topic's own
 * track, or a parent's), grouped by the track's topic; offered as MCQ
 * retention checks with one click.
 */
export async function retentionOffers(prisma: PrismaClient, setId: string) {
  const s = await prisma.practiceSet.findUnique({ where: { id: setId }, include: { tallies: true, attempts: { include: { question: true } } } });
  if (!s) throw new PracticeError('Set not found.');
  if (s.status !== 'DONE') return [];
  const idx = await index(prisma);
  const tracks = await prisma.revisionTrack.findMany({ where: { state: 'ACTIVE' }, select: { nodeId: true } });
  const tracked = new Set(tracks.map((t) => t.nodeId));
  const trackOf = (nodeId: string) => {
    for (let cur: string | null | undefined = nodeId; cur; cur = idx.byId.get(cur)?.parentId) if (tracked.has(cur)) return cur;
    return null;
  };
  const per = new Map<string, Counts>();
  const add = (nodeId: string | null, c: Counts) => {
    const t = nodeId ? trackOf(nodeId) : null;
    if (t) per.set(t, addCounts(per.get(t) ?? emptyCounts(), c));
  };
  if (s.entry === 'TALLY') for (const r of s.tallies) add(r.nodeId, r);
  else for (const a of s.attempts) add(a.question.nodeId, { correct: +(a.result === 'CORRECT'), incorrect: +(a.result === 'INCORRECT'), skipped: +(a.result === 'SKIPPED') });
  const out = [];
  for (const [nodeId, c] of per) {
    if (c.correct + c.incorrect === 0) continue;
    const saved = await prisma.retentionCheck.findFirst({ where: { nodeId, method: 'MCQ', takenOn: s.date, correct: c.correct, incorrect: c.incorrect } });
    out.push({ nodeId, title: idx.byId.get(nodeId)?.title ?? '', counts: c, accuracy: metric(c), date: S(s.date), alreadySaved: !!saved });
  }
  return out;
}

/** Subject page card: MCQ accuracy for one subject. */
export async function subjectSummary(prisma: PrismaClient, subjectId: string) {
  const p = await profile(prisma);
  const { facts: fs } = await facts(prisma, { subjectId });
  const total = fs.reduce((c, x) => addCounts(c, x.counts), emptyCounts());
  const weak = group(fs, 'topic').filter((t) => isWeakMcq(t.counts, p.mcqWeakThreshold, p.mcqWeakMinAttempts)).length;
  return { counts: total, accuracy: metric(total), records: fs.length, weakTopics: weak };
}

/** Upcoming tests and recent results (Dashboard, Today). */
export async function glance(prisma: PrismaClient, now = new Date()) {
  const today = localDateString(now, (await profile(prisma)).timezone);
  const upcoming = await prisma.practiceSet.findMany({ where: { status: 'SCHEDULED', date: { gte: D(today) } }, orderBy: { date: 'asc' }, take: 5, include: { tallies: true, attempts: true, paper: true } });
  const overdue = await prisma.practiceSet.count({ where: { status: 'SCHEDULED', date: { lt: D(today) } } });
  const recent = await prisma.practiceSet.findMany({ where: { status: 'DONE', kind: 'TEST' }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 3, include: { tallies: true, attempts: true, paper: true } });
  return {
    today,
    upcoming: upcoming.map((s) => ({ id: s.id, name: s.name, date: S(s.date), testType: s.testType, kind: s.kind })),
    notRecorded: overdue,
    recent: recent.map((s) => ({ ...setHeader(s), ...summary(s) })),
  };
}

export async function byDay(prisma: PrismaClient, from: string, to: string) {
  const rows = await prisma.practiceSet.findMany({ where: { date: { gte: D(from), lte: D(to) } }, orderBy: { date: 'asc' }, select: { id: true, name: true, kind: true, status: true, date: true, testType: true } });
  return rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind, status: r.status, testType: r.testType, date: S(r.date) }));
}
