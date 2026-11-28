/**
 * Revision & retention (Phase 5): tracks, scheduled revisions, retention
 * checks, adaptive proposals and the revision dashboard (DECISIONS D-064–D-072).
 *
 * Nothing is ever overwritten: a missed revision stays MISSED and a new one is
 * proposed; a reschedule keeps the original date; every change is audited.
 */
import {
  addDaysStr,
  checkScore,
  dueState,
  firstRevision,
  gapForStep,
  isWeak,
  localDateString,
  missedReplacement,
  proposeBringForward,
  proposeNext,
  retentionTrend,
  validateSteps,
  weekStartOf,
  type CheckInput,
  type Proposal,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import { addManualTx, TimeError } from './studyTime.js';

export class RevisionError extends Error {}
type Tx = Prisma.TransactionClient;
const tx = <T>(prisma: PrismaClient, fn: (t: Tx) => Promise<T>) => prisma.$transaction(fn, { timeout: 60_000 });
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);

/** Checklist items that, both ticked, suggest starting a track (D-065). */
export const START_ITEMS = ['Read standard book', 'Understand concept'] as const;
/** Checklist item suggested after Revision 1 (same rule as D-053). */
export const FIRST_REVISION_ITEM = 'Complete first revision';

async function profile(t: Tx | PrismaClient) {
  const p = await t.profile.findFirst();
  if (!p) throw new RevisionError('Profile missing.');
  return p;
}
async function audit(t: Tx, entityType: string, entityId: string, action: string, changes: Record<string, unknown>) {
  await t.auditLog.create({ data: { entityType, entityId, action, changes: changes as Prisma.InputJsonValue } });
}
const todayOf = async (t: Tx | PrismaClient, now: Date) => localDateString(now, (await profile(t)).timezone);

// ───────────────────────── Interval sets ─────────────────────────

export async function intervalSets(prisma: PrismaClient) {
  const sets = await prisma.intervalSet.findMany({ orderBy: [{ isDefault: 'desc' }, { name: 'asc' }], include: { _count: { select: { tracks: true, subjects: true } } } });
  const subjects = await prisma.subject.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, intervalSetId: true } });
  return { sets: sets.map((s) => ({ id: s.id, name: s.name, steps: s.steps, isDefault: s.isDefault, tracks: s._count.tracks, subjects: s._count.subjects })), subjects };
}

export function saveIntervalSet(prisma: PrismaClient, input: { id?: string; name: string; steps: number[]; isDefault?: boolean }) {
  return tx(prisma, async (t) => {
    const name = input.name.trim();
    if (!name) throw new RevisionError('Give the interval set a name.');
    const bad = validateSteps(input.steps);
    if (bad) throw new RevisionError(bad);
    const clash = await t.intervalSet.findFirst({ where: { name, ...(input.id ? { NOT: { id: input.id } } : {}) } });
    if (clash) throw new RevisionError('An interval set with that name already exists.');
    if (input.isDefault) await t.intervalSet.updateMany({ data: { isDefault: false } });
    let id = input.id;
    if (id) {
      const before = await t.intervalSet.findUnique({ where: { id } });
      if (!before) throw new RevisionError('Interval set not found.');
      if (before.isDefault && input.isDefault === false) throw new RevisionError('Make another set the default first.');
      await t.intervalSet.update({ where: { id }, data: { name, steps: input.steps, ...(input.isDefault ? { isDefault: true } : {}) } });
      await audit(t, 'IntervalSet', id, 'interval-set-edit', { from: { name: before.name, steps: before.steps }, to: { name, steps: input.steps } });
    } else {
      const anyDefault = await t.intervalSet.count({ where: { isDefault: true } });
      id = (await t.intervalSet.create({ data: { name, steps: input.steps, isDefault: input.isDefault || anyDefault === 0 } })).id;
      await audit(t, 'IntervalSet', id, 'interval-set-create', { name, steps: input.steps });
    }
    return { id };
  });
}

export function deleteIntervalSet(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const s = await t.intervalSet.findUnique({ where: { id } });
    if (!s) throw new RevisionError('Interval set not found.');
    if (s.isDefault) throw new RevisionError('The default set cannot be deleted. Make another set the default first.');
    await t.intervalSet.delete({ where: { id } }); // tracks and subjects fall back to the default
    await audit(t, 'IntervalSet', id, 'interval-set-delete', { name: s.name, steps: s.steps });
    return { ok: true };
  });
}

export function setSubjectIntervalSet(prisma: PrismaClient, subjectId: string, intervalSetId: string | null) {
  return tx(prisma, async (t) => {
    const before = await t.subject.findUnique({ where: { id: subjectId } });
    if (!before) throw new RevisionError('Subject not found.');
    await t.subject.update({ where: { id: subjectId }, data: { intervalSetId } });
    await audit(t, 'Subject', subjectId, 'subject-interval-set', { from: before.intervalSetId, to: intervalSetId });
    return { ok: true };
  });
}

export function setRules(prisma: PrismaClient, input: { revisionGraceDays: number | null; poorScoreThreshold: number; weakStreak: number }) {
  return tx(prisma, async (t) => {
    const p = await profile(t);
    if (input.revisionGraceDays !== null && (!Number.isInteger(input.revisionGraceDays) || input.revisionGraceDays < 0 || input.revisionGraceDays > 60)) throw new RevisionError('Grace period is 0–60 days, or never.');
    if (!Number.isInteger(input.poorScoreThreshold) || input.poorScoreThreshold < 1 || input.poorScoreThreshold > 100) throw new RevisionError('Poor-score threshold is 1–100%.');
    if (!Number.isInteger(input.weakStreak) || input.weakStreak < 1 || input.weakStreak > 10) throw new RevisionError('Weak streak is 1–10 results.');
    await t.profile.update({ where: { id: p.id }, data: input });
    await audit(t, 'Profile', p.id, 'revision-rules', { from: { revisionGraceDays: p.revisionGraceDays, poorScoreThreshold: p.poorScoreThreshold, weakStreak: p.weakStreak }, to: input });
    return { ok: true };
  });
}

/** Steps for a track: its own set, else its subject's, else the default. */
async function stepsFor(t: Tx | PrismaClient, track: { intervalSetId: string | null; nodeId: string }) {
  if (track.intervalSetId) {
    const s = await t.intervalSet.findUnique({ where: { id: track.intervalSetId } });
    if (s) return { steps: s.steps, set: s };
  }
  const node = await t.syllabusNode.findUnique({ where: { id: track.nodeId }, include: { subject: { include: { intervalSet: true } } } });
  if (node?.subject.intervalSet) return { steps: node.subject.intervalSet.steps, set: node.subject.intervalSet };
  const def = await t.intervalSet.findFirst({ where: { isDefault: true } });
  if (!def) throw new RevisionError('No default interval set. Add one in Settings → Revision.');
  return { steps: def.steps, set: def };
}

// ───────────────────────── Missed sweep (D-069) ─────────────────────────

/**
 * Marks revisions missed once they are more than the grace period overdue and
 * proposes the same step again for today. App proposals themselves are never
 * swept (they wait for your decision). Paused and stopped tracks are skipped.
 */
export async function sweep(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  if (p.revisionGraceDays === null) return { missed: 0 };
  const today = localDateString(now, p.timezone);
  const cutoff = addDaysStr(today, -p.revisionGraceDays);
  const late = await prisma.revision.findMany({
    where: { status: 'SCHEDULED', proposed: false, scheduledFor: { lt: D(cutoff) }, track: { state: 'ACTIVE' } },
    include: { track: true },
  });
  let missed = 0;
  for (const r of late) {
    await tx(prisma, async (t) => {
      const fresh = await t.revision.findUnique({ where: { id: r.id } });
      if (!fresh || fresh.status !== 'SCHEDULED') return;
      const { overdueDays, bucket } = dueState(S(r.scheduledFor), today, p.revisionGraceDays);
      if (bucket !== 'missed') return;
      await markMissedTx(t, r, today, overdueDays, 'auto');
      missed++;
    });
  }
  return { missed };
}

async function markMissedTx(t: Tx, r: { id: string; trackId: string; seq: number; stepIndex: number; scheduledFor: Date; track: { intervalSetId: string | null; nodeId: string } }, today: string, overdueDays: number, by: 'auto' | 'you') {
  const { steps } = await stepsFor(t, r.track);
  const prop = missedReplacement(steps, r.stepIndex, S(r.scheduledFor), today, overdueDays);
  await t.revision.update({ where: { id: r.id }, data: { status: 'MISSED' } });
  const repl = await t.revision.create({
    data: { trackId: r.trackId, seq: r.seq, stepIndex: prop.stepIndex, scheduledFor: D(prop.date), originalScheduledFor: D(prop.date), proposed: true, reason: by === 'you' ? `Marked missed by you (due ${S(r.scheduledFor)}) → same step proposed for today` : prop.reason, replacesId: r.id },
  });
  await audit(t, 'Revision', r.id, 'revision-missed', { by, scheduledFor: S(r.scheduledFor), overdueDays, replacementId: repl.id });
  return repl;
}

export function markMissed(prisma: PrismaClient, revisionId: string, now = new Date()) {
  return tx(prisma, async (t) => {
    const r = await t.revision.findUnique({ where: { id: revisionId }, include: { track: true } });
    if (!r || r.status !== 'SCHEDULED') throw new RevisionError('Only a scheduled revision can be marked missed.');
    const today = await todayOf(t, now);
    const { overdueDays } = dueState(S(r.scheduledFor), today, null);
    const repl = await markMissedTx(t, r, today, overdueDays, 'you');
    return { replacementId: repl.id };
  });
}

// ───────────────────────── Tracks ─────────────────────────

export function startTrack(prisma: PrismaClient, input: { nodeId: string; firstStudyDate?: string | null; intervalSetId?: string | null; notes?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    const node = await t.syllabusNode.findUnique({ where: { id: input.nodeId } });
    if (!node || node.deletedAt) throw new RevisionError('Topic not found.');
    if (await t.revisionTrack.findUnique({ where: { nodeId: node.id } })) throw new RevisionError('This topic already has a revision track.');
    const today = await todayOf(t, now);
    const first = input.firstStudyDate ?? (await firstStudyFromChecklist(t, node.id)) ?? today;
    if (first > today) throw new RevisionError('The first study date cannot be in the future.');
    const track = await t.revisionTrack.create({ data: { nodeId: node.id, intervalSetId: input.intervalSetId ?? null, firstStudyDate: D(first), notes: input.notes ?? null } });
    const { steps } = await stepsFor(t, track);
    const p = firstRevision(steps, first);
    // A back-dated first study must not start life already missed.
    const date = p.date < today ? today : p.date;
    const reason = p.date < today ? `${p.reason} = ${p.date}, already past → today` : p.reason;
    await t.revision.create({ data: { trackId: track.id, seq: 1, stepIndex: 0, scheduledFor: D(date), originalScheduledFor: D(date), reason } });
    await audit(t, 'RevisionTrack', track.id, 'track-start', { nodeId: node.id, firstStudyDate: first, firstRevision: date });
    return { id: track.id, firstRevision: date };
  });
}

/** Later of the two "done" ticks for Read standard book and Understand concept (D-065). */
async function firstStudyFromChecklist(t: Tx | PrismaClient, nodeId: string): Promise<string | null> {
  const rows = await t.topicChecklistItem.findMany({ where: { nodeId, doneAt: { not: null }, hidden: false, templateItem: { label: { in: [...START_ITEMS] } } }, include: { templateItem: true } });
  if (new Set(rows.map((r) => r.templateItem!.label)).size < START_ITEMS.length) return null;
  const tz = (await profile(t)).timezone;
  return rows.map((r) => localDateString(r.doneAt!, tz)).sort().at(-1)!;
}

export function setTrackState(prisma: PrismaClient, trackId: string, state: 'ACTIVE' | 'PAUSED' | 'STOPPED', now = new Date()) {
  return tx(prisma, async (t) => {
    const tr = await t.revisionTrack.findUnique({ where: { id: trackId }, include: { revisions: { orderBy: [{ seq: 'desc' }, { createdAt: 'desc' }] } } });
    if (!tr) throw new RevisionError('Track not found.');
    if (tr.state === state) return { ok: true };
    const today = await todayOf(t, now);
    const open = tr.revisions.find((r) => r.status === 'SCHEDULED');
    if (state === 'STOPPED' && open) {
      await t.revision.update({ where: { id: open.id }, data: { status: 'SKIPPED', reason: `${open.reason ?? ''} · track stopped`.trim() } });
    }
    if (state === 'ACTIVE') {
      if (open && S(open.scheduledFor) < today) {
        await t.revision.update({ where: { id: open.id }, data: { scheduledFor: D(today), reason: `Track resumed → moved from ${S(open.scheduledFor)} to today` } });
      } else if (!open) {
        const last = tr.revisions[0];
        await t.revision.create({ data: { trackId, seq: last ? (last.status === 'DONE' ? last.seq + 1 : last.seq) : 1, stepIndex: last?.stepIndex ?? 0, scheduledFor: D(today), originalScheduledFor: D(today), reason: 'Track restarted → revision today' } });
      }
    }
    await t.revisionTrack.update({ where: { id: trackId }, data: { state } });
    await audit(t, 'RevisionTrack', trackId, 'track-state', { from: tr.state, to: state });
    return { ok: true };
  });
}

export function setTrackIntervalSet(prisma: PrismaClient, trackId: string, intervalSetId: string | null) {
  return tx(prisma, async (t) => {
    const tr = await t.revisionTrack.findUnique({ where: { id: trackId } });
    if (!tr) throw new RevisionError('Track not found.');
    await t.revisionTrack.update({ where: { id: trackId }, data: { intervalSetId } });
    await audit(t, 'RevisionTrack', trackId, 'track-interval-set', { from: tr.intervalSetId, to: intervalSetId });
    return { ok: true };
  });
}

/** Only a track with no completed revision can be deleted; otherwise stop it (history is kept). */
export function deleteTrack(prisma: PrismaClient, trackId: string) {
  return tx(prisma, async (t) => {
    const tr = await t.revisionTrack.findUnique({ where: { id: trackId }, include: { revisions: true } });
    if (!tr) throw new RevisionError('Track not found.');
    if (tr.revisions.some((r) => r.status === 'DONE' || r.status === 'MISSED')) throw new RevisionError('This track has history. Stop it instead — its revisions are kept.');
    await t.revisionTrack.delete({ where: { id: trackId } });
    await audit(t, 'RevisionTrack', trackId, 'track-delete', { nodeId: tr.nodeId });
    return { ok: true };
  });
}

// ───────────────────────── Revisions ─────────────────────────

/** Move a scheduled revision; its original date is kept for history. */
export function reschedule(prisma: PrismaClient, revisionId: string, date: string, reason: string | null, now = new Date()) {
  return tx(prisma, async (t) => {
    const r = await t.revision.findUnique({ where: { id: revisionId } });
    if (!r || r.status !== 'SCHEDULED') throw new RevisionError('Only a scheduled revision can be moved.');
    const today = await todayOf(t, now);
    if (date < today) throw new RevisionError('Choose today or a later date.');
    await t.revision.update({ where: { id: revisionId }, data: { scheduledFor: D(date), proposed: false, reason: reason ?? `Moved by you from ${S(r.scheduledFor)}` } });
    await audit(t, 'Revision', revisionId, 'revision-reschedule', { from: S(r.scheduledFor), to: date, reason });
    return { ok: true };
  });
}

/** Accept an app proposal (optionally on another date). */
export function acceptProposal(prisma: PrismaClient, revisionId: string, date: string | null, now = new Date()) {
  return tx(prisma, async (t) => {
    const r = await t.revision.findUnique({ where: { id: revisionId } });
    if (!r || r.status !== 'SCHEDULED' || !r.proposed) throw new RevisionError('Nothing to accept.');
    const today = await todayOf(t, now);
    if (date && date < today) throw new RevisionError('Choose today or a later date.');
    const to = date ?? (S(r.scheduledFor) < today ? today : S(r.scheduledFor));
    await t.revision.update({ where: { id: revisionId }, data: { proposed: false, scheduledFor: D(to), ...(to !== S(r.scheduledFor) ? { reason: `${r.reason} · you chose ${to}` } : {}) } });
    await audit(t, 'Revision', revisionId, 'proposal-accept', { proposed: S(r.scheduledFor), chosen: to });
    return { ok: true };
  });
}

async function loggedSeconds(t: Tx | PrismaClient, revisionId: string) {
  const agg = await t.studySession.aggregate({ where: { revisionId, state: 'STOPPED' }, _sum: { activeSeconds: true } });
  return agg._sum.activeSeconds ?? 0;
}

function scoreOf(c: CheckInput) {
  try {
    return checkScore(c);
  } catch (e) {
    throw new RevisionError((e as Error).message);
  }
}

/** What completing with this result would schedule next (shown before you confirm). */
export async function preview(prisma: PrismaClient, revisionId: string, check: CheckInput, date: string | null, now = new Date()) {
  const r = await prisma.revision.findUnique({ where: { id: revisionId }, include: { track: true } });
  if (!r) throw new RevisionError('Revision not found.');
  const p = await profile(prisma);
  const score = scoreOf(check);
  const completedOn = date ?? localDateString(now, p.timezone);
  const { steps } = await stepsFor(prisma, r.track);
  return { score, loggedSeconds: await loggedSeconds(prisma, revisionId), next: score === null ? null : proposeNext({ steps, stepIndex: r.stepIndex, score, threshold: p.poorScoreThreshold, completedOn }) };
}

export interface CompleteInput {
  check: CheckInput;
  notes?: string | null;
  /** Log time by hand instead of (or as well as) the timer */
  durationMin?: number | null;
  /** Day the revision was done (default today) */
  date?: string | null;
  /** Your own date for the next revision instead of the proposal */
  nextDate?: string | null;
}

/**
 * Complete a revision. Requires logged time (timer sessions linked to it, or
 * `durationMin`, D-072); stores the result as a retention check and schedules
 * the next revision (D-067, D-068).
 */
export function complete(prisma: PrismaClient, revisionId: string, input: CompleteInput, now = new Date()) {
  return tx(prisma, async (t) => {
    const r = await t.revision.findUnique({ where: { id: revisionId }, include: { track: true } });
    if (!r) throw new RevisionError('Revision not found.');
    if (r.status !== 'SCHEDULED') throw new RevisionError('This revision is already closed.');
    if (r.track.state === 'STOPPED') throw new RevisionError('This track is stopped. Resume it first.');
    const running = await t.studySession.findFirst({ where: { revisionId, state: { not: 'STOPPED' } } });
    if (running) throw new RevisionError('Stop the timer for this revision first.');
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    const completedOn = input.date ?? today;
    if (completedOn > today) throw new RevisionError('A revision cannot be completed in the future.');
    const score = scoreOf(input.check);
    if (score === null) throw new RevisionError('Nothing was attempted, so there is no score. Record at least one question or card.');
    if (input.durationMin) {
      try {
        await addManualTx(t, { date: completedOn, durationMin: input.durationMin, activityType: 'REVISION', nodeId: r.track.nodeId, revisionId }, now);
      } catch (e) {
        if (e instanceof TimeError) throw new RevisionError(e.message);
        throw e;
      }
    }
    const seconds = await loggedSeconds(t, revisionId);
    if (seconds <= 0) throw new RevisionError('A revision counts only when you study and log the time. Use the timer or enter the minutes.');
    const c = input.check;
    await t.retentionCheck.create({
      data: {
        nodeId: r.track.nodeId,
        revisionId,
        method: c.method,
        takenOn: D(completedOn),
        rating: 'rating' in c ? c.rating : null,
        correct: c.method === 'MCQ' ? c.correct : null,
        incorrect: c.method === 'MCQ' ? c.incorrect : null,
        skipped: c.method === 'MCQ' ? (c.skipped ?? 0) : null,
        recalled: c.method === 'FLASHCARDS' ? c.recalled : null,
        reviewed: c.method === 'FLASHCARDS' ? c.reviewed : null,
        score,
        notes: input.notes ?? null,
      },
    });
    await t.revision.update({ where: { id: revisionId }, data: { status: 'DONE', proposed: false, completedAt: now, completedOn: D(completedOn), score, notes: input.notes ?? null } });
    const { steps } = await stepsFor(t, r.track);
    const prop = proposeNext({ steps, stepIndex: r.stepIndex, score, threshold: p.poorScoreThreshold, completedOn });
    if (input.nextDate && input.nextDate < today) throw new RevisionError('The next revision must be today or later.');
    const nextDate = input.nextDate ?? prop.date;
    const reason = input.nextDate && input.nextDate !== prop.date ? `You chose ${input.nextDate} (proposed ${prop.date}: ${prop.reason})` : prop.reason;
    const next = await t.revision.create({ data: { trackId: r.trackId, seq: r.seq + 1, stepIndex: prop.stepIndex, scheduledFor: D(nextDate), originalScheduledFor: D(nextDate), reason } });
    await audit(t, 'Revision', revisionId, 'revision-complete', { seq: r.seq, score, seconds, completedOn, next: { id: next.id, date: nextDate, outcome: prop.outcome } });
    let suggestItem: string | null = null;
    if (r.seq === 1) {
      const row = await t.topicChecklistItem.findFirst({ where: { nodeId: r.track.nodeId, templateItem: { label: FIRST_REVISION_ITEM } } });
      if (!row?.doneAt) suggestItem = FIRST_REVISION_ITEM;
    }
    return { score, seconds, next: { id: next.id, date: nextDate, reason, outcome: prop.outcome }, suggestItem };
  });
}

// ───────────────────────── Retention checks ─────────────────────────

/** A stand-alone retention check. A poor score proposes (never applies) bringing the next revision forward. */
export function addCheck(prisma: PrismaClient, input: { nodeId: string; check: CheckInput; date?: string | null; notes?: string | null }, now = new Date()) {
  return tx(prisma, async (t) => {
    const node = await t.syllabusNode.findUnique({ where: { id: input.nodeId } });
    if (!node || node.deletedAt) throw new RevisionError('Topic not found.');
    const p = await profile(t);
    const today = localDateString(now, p.timezone);
    const date = input.date ?? today;
    if (date > today) throw new RevisionError('A check cannot be dated in the future.');
    const score = scoreOf(input.check);
    const c = input.check;
    const row = await t.retentionCheck.create({
      data: {
        nodeId: node.id,
        method: c.method,
        takenOn: D(date),
        rating: 'rating' in c ? c.rating : null,
        correct: c.method === 'MCQ' ? c.correct : null,
        incorrect: c.method === 'MCQ' ? c.incorrect : null,
        skipped: c.method === 'MCQ' ? (c.skipped ?? 0) : null,
        recalled: c.method === 'FLASHCARDS' ? c.recalled : null,
        reviewed: c.method === 'FLASHCARDS' ? c.reviewed : null,
        score,
        notes: input.notes ?? null,
      },
    });
    await audit(t, 'RetentionCheck', row.id, 'check-add', { nodeId: node.id, method: c.method, score });
    let proposal: (Proposal & { revisionId: string }) | null = null;
    const track = await t.revisionTrack.findUnique({ where: { nodeId: node.id }, include: { revisions: { where: { status: 'SCHEDULED' } } } });
    const open = track?.state === 'ACTIVE' ? track.revisions[0] : undefined;
    if (score !== null && open) {
      const bf = proposeBringForward(score, p.poorScoreThreshold, S(open.scheduledFor), today);
      if (bf) proposal = { ...bf, revisionId: open.id };
    }
    return { id: row.id, score, proposal };
  });
}

/** Only stand-alone checks can be deleted; a revision's result is part of its history. */
export function deleteCheck(prisma: PrismaClient, id: string) {
  return tx(prisma, async (t) => {
    const c = await t.retentionCheck.findUnique({ where: { id } });
    if (!c) throw new RevisionError('Check not found.');
    if (c.revisionId) throw new RevisionError("This is a revision's result and is kept with its history.");
    await t.retentionCheck.delete({ where: { id } });
    await audit(t, 'RetentionCheck', id, 'check-delete', { nodeId: c.nodeId, method: c.method, score: c.score });
    return { ok: true };
  });
}

// ───────────────────────── Reading ─────────────────────────

type NodeLite = { id: string; parentId: string | null; title: string; subjectId: string; difficulty: number | null };

async function nodeIndex(prisma: PrismaClient) {
  const [nodes, subjects] = await Promise.all([
    prisma.syllabusNode.findMany({ where: { deletedAt: null }, select: { id: true, parentId: true, title: true, subjectId: true, difficulty: true } }),
    prisma.subject.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, key: true } }),
  ]);
  const byId = new Map<string, NodeLite>(nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  for (const n of nodes) if (n.parentId) (children.get(n.parentId) ?? children.set(n.parentId, []).get(n.parentId)!).push(n.id);
  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const path = (id: string) => {
    const out: string[] = [];
    for (let cur = byId.get(id); cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) out.unshift(cur.title);
    return out;
  };
  const leavesUnder = (id: string): string[] => {
    const kids = children.get(id);
    if (!kids?.length) return [id];
    return kids.flatMap(leavesUnder);
  };
  const ancestors = (id: string) => {
    const out: string[] = [];
    for (let cur = byId.get(id)?.parentId; cur; cur = byId.get(cur)?.parentId ?? null) out.push(cur);
    return out;
  };
  return { byId, subjects, subjectById, path, leavesUnder, ancestors, isLeaf: (id: string) => !children.get(id)?.length };
}

/** Results (oldest → newest) per node: every retention check, including revision results. */
async function scoresByNode(prisma: PrismaClient, nodeIds?: string[]) {
  const rows = await prisma.retentionCheck.findMany({ where: { score: { not: null }, ...(nodeIds ? { nodeId: { in: nodeIds } } : {}) }, orderBy: [{ takenOn: 'asc' }, { createdAt: 'asc' }], select: { nodeId: true, score: true, takenOn: true } });
  const m = new Map<string, number[]>();
  for (const r of rows) (m.get(r.nodeId) ?? m.set(r.nodeId, []).get(r.nodeId)!).push(r.score!);
  return { map: m, rows };
}

/** Topics whose two start items are ticked and which no track covers yet (D-065). */
async function readyToStart(prisma: PrismaClient, idx: Awaited<ReturnType<typeof nodeIndex>>, limit = 50) {
  const rows = await prisma.topicChecklistItem.findMany({ where: { doneAt: { not: null }, hidden: false, templateItem: { label: { in: [...START_ITEMS] } } }, select: { nodeId: true, doneAt: true, templateItem: { select: { label: true } } } });
  const tracked = new Set((await prisma.revisionTrack.findMany({ select: { nodeId: true } })).map((t) => t.nodeId));
  const per = new Map<string, { labels: Set<string>; last: Date }>();
  for (const r of rows) {
    const e = per.get(r.nodeId) ?? { labels: new Set<string>(), last: r.doneAt! };
    e.labels.add(r.templateItem!.label);
    if (r.doneAt! > e.last) e.last = r.doneAt!;
    per.set(r.nodeId, e);
  }
  const tz = (await profile(prisma)).timezone;
  const out = [...per.entries()]
    .filter(([id, e]) => e.labels.size === START_ITEMS.length && idx.byId.has(id) && !tracked.has(id) && !idx.ancestors(id).some((a) => tracked.has(a)))
    .map(([id, e]) => ({ nodeId: id, title: idx.byId.get(id)!.title, path: idx.path(id), subject: idx.subjectById.get(idx.byId.get(id)!.subjectId)?.name ?? '', firstStudyDate: localDateString(e.last, tz) }))
    .sort((a, b) => a.firstStudyDate.localeCompare(b.firstStudyDate));
  return { total: out.length, items: out.slice(0, limit) };
}

/** The revision dashboard's lists (sweeps missed revisions first). */
export async function due(prisma: PrismaClient, now = new Date()) {
  await sweep(prisma, now);
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const idx = await nodeIndex(prisma);
  const open = await prisma.revision.findMany({
    where: { status: 'SCHEDULED', track: { state: 'ACTIVE' }, scheduledFor: { lte: D(addDaysStr(today, 30)) } },
    include: { track: { include: { intervalSet: true } }, sessions: { where: { state: 'STOPPED' }, select: { activeSeconds: true } } },
    orderBy: { scheduledFor: 'asc' },
  });
  const recent = await prisma.revision.findMany({
    where: { status: { in: ['DONE', 'MISSED'] }, OR: [{ completedOn: { gte: D(addDaysStr(today, -14)) } }, { status: 'MISSED', updatedAt: { gte: new Date(now.getTime() - 14 * 864e5) } }] },
    include: { track: true, sessions: { where: { state: 'STOPPED' }, select: { activeSeconds: true } } },
    orderBy: { updatedAt: 'desc' },
    take: 50,
  });
  const nodeIds = [...new Set([...open, ...recent].map((r) => r.track.nodeId))];
  const { map: scores } = await scoresByNode(prisma, nodeIds);
  const stepsCache = new Map<string, number[]>();
  const steps = async (tr: { id: string; intervalSetId: string | null; nodeId: string }) => {
    if (!stepsCache.has(tr.id)) stepsCache.set(tr.id, (await stepsFor(prisma, tr)).steps);
    return stepsCache.get(tr.id)!;
  };
  const view = async (r: (typeof open)[number] | (typeof recent)[number]) => {
    const n = idx.byId.get(r.track.nodeId);
    const sc = scores.get(r.track.nodeId) ?? [];
    const st = dueState(S(r.scheduledFor), today, null);
    return {
      id: r.id,
      trackId: r.trackId,
      nodeId: r.track.nodeId,
      title: n?.title ?? '(deleted topic)',
      path: idx.path(r.track.nodeId),
      subject: n ? idx.subjectById.get(n.subjectId)?.name ?? '' : '',
      isLeaf: idx.isLeaf(r.track.nodeId),
      topicsCovered: idx.leavesUnder(r.track.nodeId).length,
      seq: r.seq,
      stepIndex: r.stepIndex,
      gapDays: gapForStep(await steps(r.track), r.stepIndex),
      scheduledFor: S(r.scheduledFor),
      originalScheduledFor: S(r.originalScheduledFor),
      overdueDays: st.overdueDays,
      status: r.status,
      proposed: r.proposed,
      reason: r.reason,
      score: r.score,
      completedOn: r.completedOn ? S(r.completedOn) : null,
      loggedSeconds: r.sessions.reduce((a, s) => a + s.activeSeconds, 0),
      retention: sc.length ? sc.at(-1)! : null,
      weak: isWeak(sc, p.poorScoreThreshold, p.weakStreak),
      difficulty: n?.difficulty ?? null,
    };
  };
  const all = await Promise.all(open.map(view));
  return {
    today,
    rules: { graceDays: p.revisionGraceDays, threshold: p.poorScoreThreshold, weakStreak: p.weakStreak },
    needsDecision: all.filter((r) => r.proposed),
    overdue: all.filter((r) => !r.proposed && r.scheduledFor < today),
    today_: all.filter((r) => !r.proposed && r.scheduledFor === today),
    upcoming: all.filter((r) => !r.proposed && r.scheduledFor > today),
    recent: await Promise.all(recent.map(view)),
    ready: await readyToStart(prisma, idx),
  };
}

/** Subject status, trends and repeatedly weak topics. */
export async function overview(prisma: PrismaClient, now = new Date()) {
  await sweep(prisma, now);
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const idx = await nodeIndex(prisma);
  const tracks = await prisma.revisionTrack.findMany({ include: { revisions: { orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }] } } });
  const { map: scores, rows: checkRows } = await scoresByNode(prisma);
  const leafTotal = new Map<string, number>();
  for (const n of idx.byId.values()) if (idx.isLeaf(n.id)) leafTotal.set(n.subjectId, (leafTotal.get(n.subjectId) ?? 0) + 1);
  type Row = { subjectId: string; subject: string; tracks: number; active: number; topicsCovered: Set<string>; leaves: number; onSchedule: number; overdue: number; retention: number[]; weak: number; done: number; missed: number };
  const per = new Map<string, Row>(idx.subjects.map((s) => [s.id, { subjectId: s.id, subject: s.name, tracks: 0, active: 0, topicsCovered: new Set(), leaves: leafTotal.get(s.id) ?? 0, onSchedule: 0, overdue: 0, retention: [], weak: 0, done: 0, missed: 0 }]));
  const weakTopics: { nodeId: string; title: string; path: string[]; subject: string; recent: number[] }[] = [];
  for (const tr of tracks) {
    const n = idx.byId.get(tr.nodeId);
    if (!n) continue;
    const row = per.get(n.subjectId);
    if (!row) continue;
    row.tracks++;
    row.done += tr.revisions.filter((r) => r.status === 'DONE').length;
    row.missed += tr.revisions.filter((r) => r.status === 'MISSED').length;
    if (tr.state === 'ACTIVE') {
      row.active++;
      for (const l of idx.leavesUnder(tr.nodeId)) row.topicsCovered.add(l);
      const open = tr.revisions.find((r) => r.status === 'SCHEDULED');
      if (open && S(open.scheduledFor) < today) row.overdue++;
      else row.onSchedule++;
    }
    const sc = scores.get(tr.nodeId) ?? [];
    if (sc.length) row.retention.push(sc.at(-1)!);
  }
  // Weak topics: any node with checks (tracked or not).
  for (const [nodeId, sc] of scores) {
    if (!isWeak(sc, p.poorScoreThreshold, p.weakStreak)) continue;
    const n = idx.byId.get(nodeId);
    if (!n) continue;
    weakTopics.push({ nodeId, title: n.title, path: idx.path(nodeId), subject: idx.subjectById.get(n.subjectId)?.name ?? '', recent: sc.slice(-5) });
    const row = per.get(n.subjectId);
    if (row) row.weak++;
  }
  // Weekly trend of results (last 12 weeks, Monday weeks).
  const weeks: { weekStart: string; count: number; average: number | null; done: number; missed: number }[] = [];
  const thisWeek = weekStartOf(today);
  for (let i = 11; i >= 0; i--) weeks.push({ weekStart: addDaysStr(thisWeek, -7 * i), count: 0, average: null, done: 0, missed: 0 });
  const wk = new Map(weeks.map((w) => [w.weekStart, { ...w, sum: 0 }]));
  for (const c of checkRows) {
    const w = wk.get(weekStartOf(S(c.takenOn)));
    if (w) { w.count++; w.sum += c.score!; }
  }
  for (const tr of tracks) for (const r of tr.revisions) {
    if (r.status === 'DONE' && r.completedOn) { const w = wk.get(weekStartOf(S(r.completedOn))); if (w) w.done++; }
    if (r.status === 'MISSED') { const w = wk.get(weekStartOf(S(r.scheduledFor))); if (w) w.missed++; }
  }
  return {
    today,
    rules: { graceDays: p.revisionGraceDays, threshold: p.poorScoreThreshold, weakStreak: p.weakStreak },
    subjects: [...per.values()].filter((r) => r.tracks > 0 || r.weak > 0).map((r) => ({
      subjectId: r.subjectId,
      subject: r.subject,
      tracks: r.tracks,
      active: r.active,
      topicsCovered: r.topicsCovered.size,
      leaves: r.leaves,
      onSchedule: r.onSchedule,
      overdue: r.overdue,
      averageRetention: r.retention.length ? r.retention.reduce((a, b) => a + b, 0) / r.retention.length : null,
      retentionTopics: r.retention.length,
      weak: r.weak,
      done: r.done,
      missed: r.missed,
    })),
    totals: {
      tracks: tracks.length,
      active: tracks.filter((t) => t.state === 'ACTIVE').length,
      done: tracks.reduce((a, t) => a + t.revisions.filter((r) => r.status === 'DONE').length, 0),
      missed: tracks.reduce((a, t) => a + t.revisions.filter((r) => r.status === 'MISSED').length, 0),
      checks: checkRows.length,
    },
    weeks: [...wk.values()].map(({ sum, ...w }) => ({ ...w, average: w.count ? sum / w.count : null })),
    weakTopics,
  };
}

/** Full history for one topic: its own track, a covering parent track, every revision and check. */
export async function nodeHistory(prisma: PrismaClient, nodeId: string, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const idx = await nodeIndex(prisma);
  if (!idx.byId.has(nodeId)) throw new RevisionError('Topic not found.');
  const track = await prisma.revisionTrack.findUnique({
    where: { nodeId },
    include: { intervalSet: true, revisions: { orderBy: [{ seq: 'asc' }, { createdAt: 'asc' }], include: { sessions: { where: { state: 'STOPPED' }, select: { activeSeconds: true } }, checks: true } } },
  });
  const ancestorTracks = await prisma.revisionTrack.findMany({ where: { nodeId: { in: idx.ancestors(nodeId) } } });
  const coveredBy = ancestorTracks[0] ? { trackId: ancestorTracks[0].id, nodeId: ancestorTracks[0].nodeId, title: idx.byId.get(ancestorTracks[0].nodeId)?.title ?? '', state: ancestorTracks[0].state } : null;
  const checks = await prisma.retentionCheck.findMany({ where: { nodeId }, orderBy: [{ takenOn: 'asc' }, { createdAt: 'asc' }] });
  const sc = checks.filter((c) => c.score !== null).map((c) => c.score!);
  const steps = track ? (await stepsFor(prisma, track)).steps : null;
  const set = track ? (await stepsFor(prisma, track)).set : null;
  const ready = !track && !coveredBy ? await firstStudyFromChecklist(prisma, nodeId) : null;
  const firstRevItem = track?.revisions.some((r) => r.seq === 1 && r.status === 'DONE')
    ? await prisma.topicChecklistItem.findFirst({ where: { nodeId, templateItem: { label: FIRST_REVISION_ITEM } } })
    : undefined;
  return {
    nodeId,
    title: idx.byId.get(nodeId)!.title,
    path: idx.path(nodeId),
    today,
    rules: { threshold: p.poorScoreThreshold, weakStreak: p.weakStreak },
    track: track && {
      id: track.id,
      state: track.state,
      firstStudyDate: S(track.firstStudyDate),
      intervalSetId: track.intervalSetId,
      intervalSetName: set?.name ?? null,
      steps,
      topicsCovered: idx.leavesUnder(nodeId).length,
      revisions: track.revisions.map((r) => ({
        id: r.id,
        seq: r.seq,
        stepIndex: r.stepIndex,
        gapDays: gapForStep(steps!, r.stepIndex),
        scheduledFor: S(r.scheduledFor),
        originalScheduledFor: S(r.originalScheduledFor),
        status: r.status,
        proposed: r.proposed,
        reason: r.reason,
        completedOn: r.completedOn ? S(r.completedOn) : null,
        score: r.score,
        notes: r.notes,
        loggedSeconds: r.sessions.reduce((a, s) => a + s.activeSeconds, 0),
        overdueDays: r.status === 'SCHEDULED' ? dueState(S(r.scheduledFor), today, null).overdueDays : 0,
        method: r.checks[0]?.method ?? null,
      })),
    },
    coveredBy,
    checks: checks.map((c) => ({ id: c.id, method: c.method, takenOn: S(c.takenOn), score: c.score, rating: c.rating, correct: c.correct, incorrect: c.incorrect, skipped: c.skipped, recalled: c.recalled, reviewed: c.reviewed, notes: c.notes, revisionId: c.revisionId })),
    trend: retentionTrend(sc),
    weak: isWeak(sc, p.poorScoreThreshold, p.weakStreak),
    suggestStart: ready ? { firstStudyDate: ready } : null,
    suggestFirstRevisionItem: firstRevItem !== undefined && !firstRevItem?.doneAt ? FIRST_REVISION_ITEM : null,
  };
}

/** Recent retention checks across all topics (Revision → Retention). */
export async function checks(prisma: PrismaClient, input: { limit?: number; method?: 'RECALL' | 'MCQ' | 'FLASHCARDS' | 'MANUAL' | null } = {}) {
  const idx = await nodeIndex(prisma);
  const rows = await prisma.retentionCheck.findMany({ where: input.method ? { method: input.method } : {}, orderBy: [{ takenOn: 'desc' }, { createdAt: 'desc' }], take: input.limit ?? 200 });
  return rows.map((c) => ({ id: c.id, nodeId: c.nodeId, title: idx.byId.get(c.nodeId)?.title ?? '(deleted topic)', path: idx.path(c.nodeId), subject: idx.subjectById.get(idx.byId.get(c.nodeId)?.subjectId ?? '')?.name ?? '', method: c.method, takenOn: S(c.takenOn), score: c.score, rating: c.rating, correct: c.correct, incorrect: c.incorrect, skipped: c.skipped, recalled: c.recalled, reviewed: c.reviewed, notes: c.notes, revisionId: c.revisionId }));
}

/** Scheduled and completed revisions per day (Calendar, Today). */
export async function byDay(prisma: PrismaClient, from: string, to: string) {
  const idx = await nodeIndex(prisma);
  const rows = await prisma.revision.findMany({
    where: {
      OR: [
        { status: 'SCHEDULED', track: { state: 'ACTIVE' }, scheduledFor: { gte: D(from), lte: D(to) } },
        { status: 'DONE', completedOn: { gte: D(from), lte: D(to) } },
      ],
    },
    include: { track: true },
    orderBy: { scheduledFor: 'asc' },
  });
  return rows.map((r) => ({ id: r.id, nodeId: r.track.nodeId, title: idx.byId.get(r.track.nodeId)?.title ?? '', seq: r.seq, status: r.status, proposed: r.proposed, date: r.status === 'DONE' ? S(r.completedOn!) : S(r.scheduledFor), score: r.score }));
}

/** Dashboard card numbers. */
export async function glance(prisma: PrismaClient, now = new Date()) {
  const d = await due(prisma, now);
  return {
    today: d.today_.length,
    overdue: d.overdue.length,
    needsDecision: d.needsDecision.length,
    upcoming7: d.upcoming.filter((r) => r.scheduledFor <= addDaysStr(d.today, 7)).length,
    ready: d.ready.total,
    next: [...d.needsDecision, ...d.overdue, ...d.today_].slice(0, 5).map((r) => ({ id: r.id, title: r.title, seq: r.seq, scheduledFor: r.scheduledFor, overdueDays: r.overdueDays, proposed: r.proposed })),
  };
}

/** One revision's basics (for the record dialog). */
export async function getOne(prisma: PrismaClient, id: string) {
  const r = await prisma.revision.findUnique({ where: { id }, include: { track: { include: { node: { select: { title: true } } } } } });
  if (!r) throw new RevisionError('Revision not found.');
  return { id: r.id, nodeId: r.track.nodeId, title: r.track.node.title, seq: r.seq, status: r.status, scheduledFor: S(r.scheduledFor), loggedSeconds: await loggedSeconds(prisma, id) };
}
