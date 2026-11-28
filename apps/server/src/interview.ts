/**
 * Interview preparation (Phase 8): DAF tracker, question bank with practice
 * history, structured notes, mock interviews with eight-dimension ratings and
 * actions, and the overview of readiness inputs (D-093–D-100).
 * Everything stays local; nothing is written for you.
 */
import {
  dafCompletion,
  DEFAULT_STALE_DAYS,
  isStale,
  localDateString,
  marksPercent,
  meanRating,
  MOCK_DIMENSION_KEYS,
  mockTrend,
  questionsReady,
  rankMockDimensions,
  daysUntil,
  type MockDimension,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import * as pl from './planner.js';
import { addManualTx, TimeError } from './studyTime.js';

export class InterviewError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);
type Prep = 'NOT_STARTED' | 'IN_PROGRESS' | 'READY';
type Category = 'DAF' | 'CURRENT_AFFAIRS' | 'STATE_DISTRICT' | 'OPINION' | 'SUBJECT' | 'PERSONAL';
type Kind = 'ISSUE' | 'STATE' | 'DISTRICT' | 'TOPIC';
type Evaluator = 'SELF' | 'COACHING' | 'MENTOR' | 'PEER';

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new InterviewError('Profile missing.');
  return p;
}
async function audit(t: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue } });
}
const todayOf = async (t: Tx | PrismaClient, now: Date) => localDateString(now, (await profile(t)).timezone);
const need = (v: string | undefined | null, msg: string) => {
  const s = (v ?? '').trim();
  if (!s) throw new InterviewError(msg);
  return s;
};

// ───────────────────────── DAF ─────────────────────────

export async function daf(prisma: PrismaClient) {
  const sections = await prisma.dafSection.findMany({
    orderBy: { sortOrder: 'asc' },
    include: { entries: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: { questions: { select: { status: true } } } } },
  });
  const all = sections.flatMap((s) => s.entries);
  return {
    completion: dafCompletion(all.map((e) => e.status)),
    sections: sections.map((s) => ({
      id: s.id,
      name: s.name,
      isSystem: s.isSystem,
      entries: s.entries.map((e) => ({ id: e.id, title: e.title, details: e.details, status: e.status, isPrivate: e.isPrivate, questions: e.questions.length, questionsReady: e.questions.filter((q) => q.status === 'READY').length })),
    })),
  };
}

export function addSection(prisma: PrismaClient, name: string) {
  return tx(prisma, async (t) => {
    const n = need(name, 'Give the section a name.');
    if (await t.dafSection.findUnique({ where: { name: n } })) throw new InterviewError('That section already exists.');
    const max = await t.dafSection.aggregate({ _max: { sortOrder: true } });
    return { id: (await t.dafSection.create({ data: { name: n, sortOrder: (max._max.sortOrder ?? 0) + 1 } })).id };
  });
}

export function renameSection(prisma: PrismaClient, id: string, name: string) {
  return tx(prisma, async (t) => {
    const n = need(name, 'Give the section a name.');
    const clash = await t.dafSection.findFirst({ where: { name: n, NOT: { id } } });
    if (clash) throw new InterviewError('That section already exists.');
    await t.dafSection.update({ where: { id }, data: { name: n } });
    return { ok: true };
  });
}

export function deleteSection(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const n = await t.dafEntry.count({ where: { sectionId: id } });
    if (n) throw new InterviewError('Move or delete its entries first.');
    await t.dafSection.delete({ where: { id } });
    return { ok: true };
  });
}

export function saveEntry(prisma: PrismaClient, id: string | null, input: { sectionId: string; title: string; details?: string | null; status: Prep; isPrivate: boolean }) {
  return tx(prisma, async (t) => {
    const title = need(input.title, 'Give the entry a title.');
    if (!(await t.dafSection.findUnique({ where: { id: input.sectionId } }))) throw new InterviewError('Section not found.');
    const data = { sectionId: input.sectionId, title, details: input.details?.trim() || null, status: input.status, isPrivate: input.isPrivate };
    if (id) {
      const before = await t.dafEntry.findUnique({ where: { id } });
      if (!before) throw new InterviewError('Entry not found.');
      await t.dafEntry.update({ where: { id }, data });
      // Audit field names and status only, never the personal details (D-094).
      await audit(t, 'DafEntry', id, 'daf-edit', { status: { from: before.status, to: input.status }, private: input.isPrivate });
      return { id };
    }
    const order = await t.dafEntry.count({ where: { sectionId: input.sectionId } });
    const e = await t.dafEntry.create({ data: { ...data, sortOrder: order } });
    await audit(t, 'DafEntry', e.id, 'daf-create', { status: input.status, private: input.isPrivate });
    return { id: e.id };
  });
}

export function deleteEntry(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    if (!(await t.dafEntry.findUnique({ where: { id } }))) throw new InterviewError('Entry not found.');
    await t.dafEntry.delete({ where: { id } }); // its questions stay, unlinked
    await audit(t, 'DafEntry', id, 'daf-delete', {});
    return { ok: true };
  });
}

// ───────────────────────── Questions ─────────────────────────

export interface QuestionIn { category: Category; question: string; points?: string | null; status: 'DRAFT' | 'READY'; dafEntryId?: string | null; noteId?: string | null; source?: 'OWN' | 'MOCK' | 'COACHING' }

export function saveQuestion(prisma: PrismaClient, id: string | null, input: QuestionIn) {
  return tx(prisma, async (t) => {
    const question = need(input.question, 'Enter the question.');
    const data = { category: input.category, question, points: input.points?.trim() || null, status: input.status, dafEntryId: input.dafEntryId ?? null, noteId: input.noteId ?? null, source: input.source ?? 'OWN' };
    if (id) {
      if (!(await t.interviewQuestion.findUnique({ where: { id } }))) throw new InterviewError('Question not found.');
      await t.interviewQuestion.update({ where: { id }, data });
      await audit(t, 'InterviewQuestion', id, 'question-edit', { status: input.status, category: input.category });
      return { id };
    }
    const q = await t.interviewQuestion.create({ data });
    await audit(t, 'InterviewQuestion', q.id, 'question-create', { category: input.category });
    return { id: q.id };
  });
}

export function deleteQuestion(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    if (!(await t.interviewQuestion.findUnique({ where: { id } }))) throw new InterviewError('Question not found.');
    await t.interviewQuestion.delete({ where: { id } });
    await audit(t, 'InterviewQuestion', id, 'question-delete', {});
    return { ok: true };
  });
}

export async function questions(prisma: PrismaClient, f: { category?: Category | null; status?: 'DRAFT' | 'READY' | null; dafEntryId?: string | null; noteId?: string | null; staleOnly?: boolean; search?: string | null } = {}, now = new Date()) {
  const today = await todayOf(prisma, now);
  const rows = await prisma.interviewQuestion.findMany({
    where: {
      ...(f.category ? { category: f.category } : {}),
      ...(f.status ? { status: f.status } : {}),
      ...(f.dafEntryId ? { dafEntryId: f.dafEntryId } : {}),
      ...(f.noteId ? { noteId: f.noteId } : {}),
      ...(f.search ? { OR: [{ question: { contains: f.search, mode: 'insensitive' as const } }, { points: { contains: f.search, mode: 'insensitive' as const } }] } : {}),
    },
    include: { practices: { orderBy: [{ practisedOn: 'asc' }, { createdAt: 'asc' }] }, dafEntry: { select: { id: true, title: true, isPrivate: true } }, note: { select: { id: true, title: true } }, mockLinks: { select: { mockId: true } } },
    orderBy: { updatedAt: 'desc' },
  });
  return rows
    .map((q) => {
      const last = q.practices.at(-1);
      return {
        id: q.id,
        category: q.category,
        question: q.question,
        points: q.points,
        status: q.status,
        source: q.source,
        dafEntry: q.dafEntry,
        note: q.note,
        practices: q.practices.map((p) => ({ id: p.id, on: S(p.practisedOn), rating: p.rating, notes: p.notes })),
        practiceCount: q.practices.length,
        lastPractised: last ? S(last.practisedOn) : null,
        lastRating: last?.rating ?? null,
        stale: isStale(last ? S(last.practisedOn) : null, today),
        askedInMocks: new Set(q.mockLinks.map((m) => m.mockId)).size,
      };
    })
    .filter((q) => !f.staleOnly || q.stale);
}

export function addPractice(prisma: PrismaClient, questionId: string, input: { rating: number; notes?: string | null; date?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    if (!(await t.interviewQuestion.findUnique({ where: { id: questionId } }))) throw new InterviewError('Question not found.');
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) throw new InterviewError('Rate your answer from 1 to 5.');
    const today = await todayOf(t, now);
    const date = input.date ?? today;
    if (date > today) throw new InterviewError('A practice cannot be in the future.');
    const p = await t.questionPractice.create({ data: { questionId, practisedOn: D(date), rating: input.rating, notes: input.notes?.trim() || null } });
    await audit(t, 'InterviewQuestion', questionId, 'practice-add', { rating: input.rating, date });
    return { id: p.id };
  });
}

export function deletePractice(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const p = await t.questionPractice.findUnique({ where: { id } });
    if (!p) throw new InterviewError('Practice not found.');
    await t.questionPractice.delete({ where: { id } });
    await audit(t, 'InterviewQuestion', p.questionId, 'practice-delete', { rating: p.rating });
    return { ok: true };
  });
}

// ───────────────────────── Notes ─────────────────────────

export interface NoteIn { kind: Kind; title: string; background?: string | null; viewpoints?: string | null; wayForward?: string | null; myView?: string | null; body?: string | null; sources?: string | null }

export function saveNote(prisma: PrismaClient, id: string | null, input: NoteIn) {
  return tx(prisma, async (t) => {
    const title = need(input.title, 'Give the note a title.');
    const clean = (v: string | null | undefined) => v?.trim() || null;
    const data = { kind: input.kind, title, background: clean(input.background), viewpoints: clean(input.viewpoints), wayForward: clean(input.wayForward), myView: clean(input.myView), body: clean(input.body), sources: clean(input.sources) };
    if (id) {
      if (!(await t.interviewNote.findUnique({ where: { id } }))) throw new InterviewError('Note not found.');
      await t.interviewNote.update({ where: { id }, data });
      await audit(t, 'InterviewNote', id, 'note-edit', { kind: input.kind });
      return { id };
    }
    const n = await t.interviewNote.create({ data });
    await audit(t, 'InterviewNote', n.id, 'note-create', { kind: input.kind });
    return { id: n.id };
  });
}

export function deleteNote(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    if (!(await t.interviewNote.findUnique({ where: { id } }))) throw new InterviewError('Note not found.');
    await t.interviewNote.delete({ where: { id } });
    await audit(t, 'InterviewNote', id, 'note-delete', {});
    return { ok: true };
  });
}

export async function notes(prisma: PrismaClient, f: { kind?: Kind | null; search?: string | null } = {}) {
  const rows = await prisma.interviewNote.findMany({
    where: { ...(f.kind ? { kind: f.kind } : {}), ...(f.search ? { OR: [{ title: { contains: f.search, mode: 'insensitive' as const } }, { body: { contains: f.search, mode: 'insensitive' as const } }, { background: { contains: f.search, mode: 'insensitive' as const } }] } : {}) },
    include: { questions: { select: { id: true, status: true } } },
    orderBy: { updatedAt: 'desc' },
  });
  return rows.map((n) => ({ id: n.id, kind: n.kind, title: n.title, background: n.background, viewpoints: n.viewpoints, wayForward: n.wayForward, myView: n.myView, body: n.body, sources: n.sources, updated: S(n.updatedAt), questions: n.questions.length }));
}

// ───────────────────────── Mocks ─────────────────────────

export interface MockIn {
  date: string;
  panel?: string | null;
  mode: 'IN_PERSON' | 'ONLINE' | 'SELF_RECORDED';
  status: 'SCHEDULED' | 'DONE';
  minutes?: number | null;
  alreadyTimed?: boolean;
  recordingPath?: string | null;
  evaluator?: Evaluator | null;
  marks?: number | null;
  maxMarks?: number | null;
  feedback?: string | null;
  ratings?: { dimension: string; rating: number | null; comment?: string | null }[];
  /** Questions asked: an existing bank question, or a new one added to the bank */
  questions?: { questionId?: string | null; question?: string | null; category?: Category | null; howItWent?: number | null; note?: string | null }[];
  actions?: { id?: string | null; text: string; done: boolean }[];
}

export function saveMock(prisma: PrismaClient, id: string | null, input: MockIn, now = new Date()) {
  return tx(prisma, async (t) => {
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    if (input.status === 'DONE' && input.date > today) throw new InterviewError('A mock cannot be recorded in the future. Schedule it instead.');
    try {
      marksPercent(input.marks ?? null, input.maxMarks ?? null);
    } catch (e) {
      throw new InterviewError((e as Error).message);
    }
    if (input.marks != null && !input.maxMarks) throw new InterviewError('Give the maximum marks too (e.g. 275).');
    if ((input.marks != null || input.ratings?.some((r) => r.rating !== null)) && !input.evaluator) throw new InterviewError('Say who gave the ratings (you, coaching, mentor or peer).');
    for (const r of input.ratings ?? []) {
      if (!MOCK_DIMENSION_KEYS.includes(r.dimension as MockDimension)) throw new InterviewError('Unknown dimension.');
      if (r.rating !== null && (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5)) throw new InterviewError('Ratings are 1 to 5.');
    }
    const before = id ? await t.mockInterview.findUnique({ where: { id }, include: { session: true } }) : null;
    if (id && !before) throw new InterviewError('Mock not found.');
    const data = { date: D(input.date), panel: input.panel?.trim() || null, mode: input.mode, status: input.status, minutes: input.minutes ?? null, recordingPath: input.recordingPath?.trim() || null, evaluator: input.evaluator ?? null, marks: input.marks ?? null, maxMarks: input.maxMarks ?? null, feedback: input.feedback?.trim() || null };
    const m = id ? await t.mockInterview.update({ where: { id }, data }) : await t.mockInterview.create({ data });
    if (input.ratings) {
      await t.mockRating.deleteMany({ where: { mockId: m.id } });
      for (const r of input.ratings) await t.mockRating.create({ data: { mockId: m.id, dimension: r.dimension, rating: r.rating, comment: r.comment?.trim() || null } });
    }
    if (input.questions) {
      await t.mockQuestion.deleteMany({ where: { mockId: m.id } });
      for (const [i, q] of input.questions.entries()) {
        let qid = q.questionId ?? null;
        if (!qid) {
          const text = (q.question ?? '').trim();
          if (!text) continue;
          qid = (await t.interviewQuestion.create({ data: { category: q.category ?? 'PERSONAL', question: text, source: 'MOCK' } })).id;
        }
        if (q.howItWent != null && (!Number.isInteger(q.howItWent) || q.howItWent < 1 || q.howItWent > 5)) throw new InterviewError('Rate how each answer went from 1 to 5.');
        await t.mockQuestion.create({ data: { mockId: m.id, questionId: qid, howItWent: q.howItWent ?? null, note: q.note?.trim() || null, sortOrder: i } });
      }
    }
    if (input.actions) {
      const keep = input.actions.filter((a) => a.id).map((a) => a.id!);
      await t.mockAction.deleteMany({ where: { mockId: m.id, id: { notIn: keep } } });
      for (const [i, a] of input.actions.entries()) {
        const text = a.text.trim();
        if (!text) continue;
        if (a.id) {
          const cur = await t.mockAction.findUnique({ where: { id: a.id } });
          await t.mockAction.update({ where: { id: a.id }, data: { text, sortOrder: i, doneAt: a.done ? cur?.doneAt ?? now : null } });
        } else await t.mockAction.create({ data: { mockId: m.id, text, sortOrder: i, doneAt: a.done ? now : null } });
      }
    }
    // Hours (D-099): one Interview prep session for a done mock.
    const want = input.status === 'DONE' && !input.alreadyTimed && input.minutes ? input.minutes : 0;
    const sess = before?.session ?? null;
    const same = sess && want && sess.activeSeconds === want * 60 && localDateString(sess.startedAt, p.timezone) === input.date;
    if (sess && !same) {
      await t.mockInterview.update({ where: { id: m.id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: sess.id } });
    }
    if (want && !same) {
      try {
        const s = await addManualTx(t, { date: input.date, durationMin: want, activityType: 'INTERVIEW_PREP', description: `Mock interview${input.panel ? ` · ${input.panel}` : ''}` }, now);
        await t.mockInterview.update({ where: { id: m.id }, data: { sessionId: s.id } });
      } catch (e) {
        if (e instanceof TimeError) throw new InterviewError(e.message);
        throw e;
      }
    }
    await audit(t, 'MockInterview', m.id, id ? 'mock-edit' : 'mock-create', { date: input.date, status: input.status, evaluator: input.evaluator ?? null });
    return { id: m.id };
  });
}

export function deleteMock(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const m = await t.mockInterview.findUnique({ where: { id } });
    if (!m) throw new InterviewError('Mock not found.');
    if (m.sessionId) {
      await t.mockInterview.update({ where: { id }, data: { sessionId: null } });
      await t.studySession.delete({ where: { id: m.sessionId } });
    }
    await t.mockInterview.delete({ where: { id } });
    await audit(t, 'MockInterview', id, 'mock-delete', { date: S(m.date) });
    return { ok: true };
  });
}

type MockRow = Prisma.MockInterviewGetPayload<{ include: { ratings: true; questions: { include: { question: true } }; actions: true } }>;
function mockView(m: MockRow) {
  const r = (k: string) => m.ratings.find((x) => x.dimension === k);
  return {
    id: m.id, date: S(m.date), panel: m.panel, mode: m.mode, status: m.status, minutes: m.minutes, recordingPath: m.recordingPath, evaluator: m.evaluator,
    marks: m.marks, maxMarks: m.maxMarks, marksPercent: marksPercent(m.marks, m.maxMarks), feedback: m.feedback, sessionId: m.sessionId,
    ratings: MOCK_DIMENSION_KEYS.map((k) => ({ dimension: k, rating: r(k)?.rating ?? null, comment: r(k)?.comment ?? null })),
    average: meanRating(m.ratings.filter((x) => x.dimension !== 'OVERALL').map((x) => x.rating)),
    overall: r('OVERALL')?.rating ?? null,
    questions: m.questions.sort((a, b) => a.sortOrder - b.sortOrder).map((q) => ({ id: q.id, questionId: q.questionId, question: q.question.question, category: q.question.category, howItWent: q.howItWent, note: q.note })),
    actions: m.actions.sort((a, b) => a.sortOrder - b.sortOrder).map((a) => ({ id: a.id, text: a.text, done: !!a.doneAt, taskId: a.taskId })),
  };
}
const mockInclude = { ratings: true, questions: { include: { question: true } }, actions: true } as const;

export async function mocks(prisma: PrismaClient) {
  const rows = await prisma.mockInterview.findMany({ include: mockInclude, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] });
  return rows.map(mockView);
}
export async function getMock(prisma: PrismaClient, id: string) {
  const m = await prisma.mockInterview.findUnique({ where: { id }, include: mockInclude });
  if (!m) throw new InterviewError('Mock not found.');
  return mockView(m);
}

export async function openActions(prisma: PrismaClient) {
  const rows = await prisma.mockAction.findMany({ where: { doneAt: null }, include: { mock: true, task: true }, orderBy: { createdAt: 'desc' } });
  return rows.map((a) => ({ id: a.id, text: a.text, mockId: a.mockId, mockDate: S(a.mock.date), panel: a.mock.panel, task: a.task ? { id: a.task.id, date: S(a.task.plannedDate) } : null }));
}
export function setActionDone(prisma: PrismaClient, id: string, done: boolean, now = new Date()) {
  return tx(prisma, async (t) => {
    if (!(await t.mockAction.findUnique({ where: { id } }))) throw new InterviewError('Action not found.');
    await t.mockAction.update({ where: { id }, data: { doneAt: done ? now : null } });
    return { ok: true };
  });
}
export async function sendActionToToday(prisma: PrismaClient, id: string, now = new Date()) {
  const a = await prisma.mockAction.findUnique({ where: { id } });
  if (!a) throw new InterviewError('Action not found.');
  if (a.taskId) throw new InterviewError('This action is already on your plan.');
  const today = await todayOf(prisma, now);
  const task = await pl.createTask(prisma, { title: `Interview: ${a.text}`.slice(0, 300), date: today, activityType: 'INTERVIEW_PREP' }, now);
  await prisma.mockAction.update({ where: { id }, data: { taskId: task.id } });
  return { taskId: task.id, date: today };
}

// ───────────────────────── Overview (readiness inputs) ─────────────────────────

export async function overview(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const stage = await prisma.examStage.findFirst({ where: { kind: 'INTERVIEW', cycle: { isActive: true } } });
  const interviewDate = stage?.startDate ? S(stage.startDate) : null;
  const [d, qs, ns, done, actions, scheduled] = await Promise.all([
    daf(prisma),
    questions(prisma, {}, now),
    prisma.interviewNote.groupBy({ by: ['kind'], _count: { _all: true } }),
    prisma.mockInterview.findMany({ where: { status: 'DONE' }, include: mockInclude, orderBy: { date: 'asc' } }),
    prisma.mockAction.count({ where: { doneAt: null } }),
    prisma.mockInterview.findMany({ where: { status: 'SCHEDULED', date: { gte: D(today) } }, orderBy: { date: 'asc' }, take: 3 }),
  ]);
  const views = done.map(mockView);
  const overallSeries = views.map((m) => m.overall ?? m.average).filter((x): x is number => x !== null);
  const dimAvg = Object.fromEntries(MOCK_DIMENSION_KEYS.map((k) => [k, meanRating(views.map((m) => m.ratings.find((r) => r.dimension === k)!.rating))])) as Record<MockDimension, number | null>;
  const communication = meanRating(views.flatMap((m) => m.ratings.filter((r) => ['COMMUNICATION', 'CLARITY', 'STRUCTURE'].includes(r.dimension)).map((r) => r.rating)));
  const allEntries = d.sections.flatMap((s) => s.entries);
  return {
    today,
    interviewDate,
    daysLeft: interviewDate ? daysUntil(interviewDate, now, p.timezone) : null,
    staleDays: DEFAULT_STALE_DAYS,
    daf: { completion: d.completion, ready: allEntries.filter((e) => e.status === 'READY').length, total: allEntries.length, private: allEntries.filter((e) => e.isPrivate).length },
    questions: { ready: questionsReady(qs.map((q) => q.status)), total: qs.length, readyCount: qs.filter((q) => q.status === 'READY').length, stale: qs.filter((q) => q.stale).length, practisedThisWeek: qs.reduce((a, q) => a + q.practices.filter((x) => x.on > S(new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 864e5))).length, 0), staleList: qs.filter((q) => q.stale).slice(0, 8).map((q) => ({ id: q.id, question: q.question, lastPractised: q.lastPractised })) },
    notes: Object.fromEntries(['ISSUE', 'STATE', 'DISTRICT', 'TOPIC'].map((k) => [k, ns.find((n) => n.kind === k)?._count._all ?? 0])) as Record<Kind, number>,
    mocks: {
      count: views.length,
      trend: mockTrend(overallSeries),
      series: views.map((m) => ({ id: m.id, date: m.date, overall: m.overall, average: m.average, marksPercent: m.marksPercent, evaluator: m.evaluator })),
      dimensions: MOCK_DIMENSION_KEYS.map((k) => ({ key: k, average: dimAvg[k] })),
      ranked: rankMockDimensions(dimAvg),
      communication,
      upcoming: scheduled.map((m) => ({ id: m.id, date: S(m.date), panel: m.panel })),
    },
    openActions: actions,
  };
}

export async function glance(prisma: PrismaClient, now = new Date()) {
  const o = await overview(prisma, now);
  return { daysLeft: o.daysLeft, interviewDate: o.interviewDate, daf: o.daf, questions: { readyCount: o.questions.readyCount, total: o.questions.total, stale: o.questions.stale }, mocks: { count: o.mocks.count, last: o.mocks.trend.last, change: o.mocks.trend.change, upcoming: o.mocks.upcoming }, openActions: o.openActions };
}

export async function byDay(prisma: PrismaClient, from: string, to: string) {
  const rows = await prisma.mockInterview.findMany({ where: { date: { gte: D(from), lte: D(to) } }, select: { id: true, date: true, status: true, panel: true } });
  return rows.map((m) => ({ id: m.id, date: S(m.date), status: m.status, panel: m.panel }));
}
