/**
 * Analytics, readiness & recommendations (Phase 9; DECISIONS D-101–D-109).
 * Builds the three readiness scores, weak areas, evidence-based
 * recommendations and chart series from the records of Phases 2–8. No value
 * is estimated: missing evidence is reported as missing.
 */
import {
  addDaysStr,
  DIMENSIONS,
  coverageLags,
  DEFAULT_MINIMUMS,
  DEFAULT_WEIGHTS,
  dueState,
  isWeakMcq,
  localDateString,
  mean,
  ratingTo100,
  readinessScore,
  READINESS_COMPONENTS,
  recommendations,
  stagesOfPapers,
  weakLevel,
  weekStartOf,
  type ComponentInput,
  type ReadinessScore,
  type Signal,
  type ReadinessStage as Stage,
} from '@upsc/core';
import type { Prisma, PrismaClient } from '@upsc/db';
import * as iv from './interview.js';
import * as mn from './mains.js';
import * as pl from './planner.js';
import * as pr from './practice.js';
import * as rv from './revision.js';
import * as st from './studyTime.js';
import { loadSnapshot, type Snapshot } from './syllabusData.js';

export class AnalyticsError extends Error {}
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const S = (d: Date) => d.toISOString().slice(0, 10);
const WINDOW_DAYS = 90;
const RETENTION_WINDOW = 60;
/** Mains answers / papers below this average % count as weak (documented, D-109). */
const MAINS_LOW_PERCENT = 40;
const MAINS_DIMENSION_LOW = 3;
const STAGES: Stage[] = ['PRELIMS', 'MAINS', 'INTERVIEW'];

async function profile(prisma: PrismaClient) {
  const p = await prisma.profile.findFirst();
  if (!p) throw new AnalyticsError('Profile missing.');
  return p;
}
const pct = (m: { kind: string; value?: number }) => (m.kind === 'value' ? m.value! : null);
const clamp = (v: number) => Math.max(0, Math.min(100, v));
const fmt = (v: number | null, d = 1) => (v === null ? '—' : `${Math.round(v * 10 ** d) / 10 ** d}`);

// ───────────────────────── Config (weights, minimums; D-109) ─────────────────────────

export async function config(prisma: PrismaClient) {
  const [w, m] = await Promise.all([prisma.appSetting.findUnique({ where: { key: 'readiness.weights' } }), prisma.appSetting.findUnique({ where: { key: 'readiness.minimums' } })]);
  const weights = structuredClone(DEFAULT_WEIGHTS) as Record<Stage, Record<string, number>>;
  for (const s of STAGES) Object.assign(weights[s], ((w?.value ?? {}) as Record<string, Record<string, number>>)[s] ?? {});
  const minimums = { ...DEFAULT_MINIMUMS, ...((m?.value ?? {}) as Record<string, number>) };
  return { weights, minimums, defaults: { weights: DEFAULT_WEIGHTS, minimums: DEFAULT_MINIMUMS }, components: READINESS_COMPONENTS };
}

export async function setConfig(prisma: PrismaClient, input: { weights: Record<string, Record<string, number>>; minimums: Record<string, number> }) {
  for (const s of STAGES) {
    const w = input.weights[s] ?? {};
    for (const [k, v] of Object.entries(w)) {
      if (!READINESS_COMPONENTS[s].some((c) => c.key === k)) throw new AnalyticsError(`Unknown component ${s}.${k}.`);
      if (!Number.isFinite(v) || v < 0 || v > 100) throw new AnalyticsError('Weights are 0–100.');
    }
    if (Object.values(w).reduce((a, b) => a + b, 0) <= 0) throw new AnalyticsError(`${s.toLowerCase()} needs at least one weight above 0.`);
  }
  for (const [k, v] of Object.entries(input.minimums)) if (!(k in DEFAULT_MINIMUMS) || !Number.isInteger(v) || v < 0 || v > 10000) throw new AnalyticsError(`Invalid minimum for ${k}.`);
  await prisma.$transaction(async (t) => {
    await t.appSetting.upsert({ where: { key: 'readiness.weights' }, create: { key: 'readiness.weights', value: input.weights as Prisma.InputJsonValue }, update: { value: input.weights as Prisma.InputJsonValue } });
    await t.appSetting.upsert({ where: { key: 'readiness.minimums' }, create: { key: 'readiness.minimums', value: input.minimums as Prisma.InputJsonValue }, update: { value: input.minimums as Prisma.InputJsonValue } });
    await t.auditLog.create({ data: { entityType: 'Readiness', entityId: 'config', action: 'readiness-config', changes: input as unknown as Prisma.InputJsonValue } });
  });
  return { ok: true };
}

// ───────────────────────── Retention per stage ─────────────────────────

async function retentionComponent(prisma: PrismaClient, s: Snapshot, stage: 'PRELIMS' | 'MAINS', today: string, graceDays: number | null): Promise<ComponentInput> {
  const tracks = await prisma.revisionTrack.findMany({ where: { state: 'ACTIVE' }, select: { nodeId: true } });
  const inStage = tracks.filter((t) => stagesOfPapers(s.papersByNode.get(t.nodeId) ?? new Set()).has(stage)).map((t) => t.nodeId);
  const checks = inStage.length ? await prisma.retentionCheck.findMany({ where: { nodeId: { in: inStage }, score: { not: null } }, orderBy: [{ takenOn: 'desc' }, { createdAt: 'desc' }], select: { nodeId: true, score: true } }) : [];
  const latest = new Map<string, number>();
  for (const c of checks) if (!latest.has(c.nodeId)) latest.set(c.nodeId, c.score!);
  const avgRetention = mean([...latest.values()]);
  const from = addDaysStr(today, -RETENTION_WINDOW);
  const revs = inStage.length ? await prisma.revision.findMany({ where: { track: { nodeId: { in: inStage } }, originalScheduledFor: { gte: D(from), lte: D(today) }, status: { in: ['DONE', 'MISSED', 'SCHEDULED'] }, proposed: false }, select: { status: true, originalScheduledFor: true, completedOn: true, scheduledFor: true } }) : [];
  const grace = graceDays ?? 0;
  let due = 0;
  let onTime = 0;
  for (const r of revs) {
    const sched = S(r.originalScheduledFor);
    if (r.status === 'SCHEDULED') {
      if (dueState(S(r.scheduledFor), today, graceDays).overdueDays > grace) due++;
      continue;
    }
    due++;
    if (r.status === 'DONE' && r.completedOn && S(r.completedOn) <= addDaysStr(sched, grace)) onTime++;
  }
  const onTimePct = due ? (onTime / due) * 100 : null;
  const parts = [avgRetention, onTimePct].filter((x): x is number => x !== null);
  return {
    key: 'retention',
    label: `Retention & revision`,
    value: parts.length ? mean(parts) : null,
    evidence: inStage.length,
    evidenceUnit: 'tracked topics',
    formula: `mean of average latest retention ${fmt(avgRetention)}% (${latest.size} topics) and revisions done on time ${fmt(onTimePct)}% (${onTime} of ${due} due in the last ${RETENTION_WINDOW} days)`,
  };
}

// ───────────────────────── Readiness ─────────────────────────

type Linked = ReadinessScore & { components: (ReadinessScore['components'][number] & { link: string })[]; extra?: string | null };

export async function computeReadiness(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const from = addDaysStr(today, -(WINDOW_DAYS - 1));
  const cfg = await config(prisma);
  const s = await loadSnapshot(prisma);
  const links: Record<string, string> = {
    'PRELIMS.coverage': '/syllabus', 'PRELIMS.mcq': '/prelims/analytics', 'PRELIMS.mocks': '/prelims/tests', 'PRELIMS.retention': '/revision/status',
    'MAINS.coverage': '/syllabus', 'MAINS.answers': '/mains/analytics', 'MAINS.papers': '/mains/tests', 'MAINS.selfEval': '/mains/analytics', 'MAINS.retention': '/revision/status',
    'INTERVIEW.mocks': '/interview/mocks', 'INTERVIEW.daf': '/interview/daf', 'INTERVIEW.knowledge': '/interview/questions', 'INTERVIEW.communication': '/interview',
  };
  const cov = (stage: 'PRELIMS' | 'MAINS'): ComponentInput => {
    const c = s.coverage({ stage });
    return { key: 'coverage', label: `Syllabus coverage (${stage === 'PRELIMS' ? 'Prelims' : 'Mains'})`, value: pct(c.completion), evidence: c.leafCount, evidenceUnit: 'topics in scope', formula: `${c.completeCount} of ${c.leafCount} topics complete, weighted → ${fmt(pct(c.completion))}% (shared topics counted once)` };
  };

  // Prelims
  const mcq = await pr.analytics(prisma, { from, to: today, kind: 'PRACTICE' });
  const attempted = mcq.total.counts.correct + mcq.total.counts.incorrect;
  const tests = (await pr.listSets(prisma, { kind: 'TEST', status: 'DONE' })).filter((t) => t.date >= from && t.date <= today);
  const gs = tests.filter((t) => t.testType !== 'CSAT' && t.percentOfMax !== null);
  const csat = tests.filter((t) => t.testType === 'CSAT' && t.qualifies !== null).sort((a, b) => b.date.localeCompare(a.date))[0];
  const prelims: ComponentInput[] = [
    cov('PRELIMS'),
    { key: 'mcq', label: 'MCQ practice', value: pct(mcq.total.accuracy), evidence: attempted, evidenceUnit: 'MCQs attempted (90 days)', formula: `accuracy = ${mcq.total.counts.correct} correct ÷ ${attempted} attempted (skipped excluded) → ${fmt(pct(mcq.total.accuracy))}%` },
    { key: 'mocks', label: 'Sectional / full mocks (GS-I)', value: gs.length ? clamp(mean(gs.map((t) => t.percentOfMax!))!) : null, evidence: gs.length, evidenceUnit: 'GS-I tests (90 days)', formula: `average net as % of maximum over ${gs.length} tests: ${gs.map((t) => `${fmt(t.percentOfMax)}%`).join(', ') || 'none'} (shown 0–100)` },
    await retentionComponent(prisma, s, 'PRELIMS', today, p.revisionGraceDays),
  ];

  // Mains
  const ma = await mn.analytics(prisma, { from, to: today });
  const papers = (await mn.listPapers(prisma, { status: 'DONE' })).filter((x) => x.date >= from && x.date <= today).map((x) => x.ofPaper ?? x.ofAnswered).filter((x): x is number => x !== null);
  const rated = (await mn.listAnswers(prisma, { from, to: today })).filter((a) => a.evaluations.some((e) => e.rating !== null));
  const allRatings = rated.flatMap((a) => a.evaluations.map((e) => e.rating).filter((r): r is number => r !== null));
  const selfAvg = mean(allRatings);
  const mains: ComponentInput[] = [
    cov('MAINS'),
    { key: 'answers', label: 'Answer writing', value: ma.total.averagePercent, evidence: ma.total.marked, evidenceUnit: 'marked answers (90 days)', formula: `average of each answer's marks ÷ max over ${ma.total.marked} marked answers → ${fmt(ma.total.averagePercent)}%` },
    { key: 'papers', label: 'Sectional / full papers', value: papers.length ? mean(papers) : null, evidence: papers.length, evidenceUnit: 'papers (90 days)', formula: `average % of paper over ${papers.length} papers: ${papers.map((x) => `${fmt(x)}%`).join(', ') || 'none'}` },
    { key: 'selfEval', label: 'Self-evaluation', value: ratingTo100(selfAvg), evidence: rated.length, evidenceUnit: 'rated answers (90 days)', formula: `mean rating ${fmt(selfAvg, 2)}/5 over ${allRatings.length} ratings → (rating − 1) ÷ 4 × 100 = ${fmt(ratingTo100(selfAvg))}` },
    await retentionComponent(prisma, s, 'MAINS', today, p.revisionGraceDays),
  ];

  // Interview
  const io = await iv.overview(prisma, now);
  const mockVals = io.mocks.series.map((m) => (m.overall ?? m.average)).filter((x): x is number => x !== null);
  const mockAvg = mean(mockVals);
  const interview: ComponentInput[] = [
    { key: 'mocks', label: 'Mock interviews', value: ratingTo100(mockAvg), evidence: io.mocks.count, evidenceUnit: 'mocks', formula: `mean overall rating ${fmt(mockAvg, 2)}/5 over ${mockVals.length} mocks → ${fmt(ratingTo100(mockAvg))}` },
    { key: 'daf', label: 'DAF preparation', value: pct(io.daf.completion), evidence: io.daf.total, evidenceUnit: 'DAF entries', formula: `${io.daf.ready} of ${io.daf.total} entries marked ready → ${fmt(pct(io.daf.completion))}%` },
    { key: 'knowledge', label: 'Knowledge preparation', value: pct(io.questions.ready), evidence: io.questions.total, evidenceUnit: 'interview questions', formula: `${io.questions.readyCount} of ${io.questions.total} questions ready → ${fmt(pct(io.questions.ready))}%` },
    { key: 'communication', label: 'Communication & responses', value: ratingTo100(io.mocks.communication), evidence: io.mocks.count, evidenceUnit: 'mocks', formula: `mean of communication, clarity and structure ratings ${fmt(io.mocks.communication, 2)}/5 → ${fmt(ratingTo100(io.mocks.communication))}` },
  ];

  const build = (stage: Stage, inputs: ComponentInput[], extra: string | null = null): Linked => {
    const r = readinessScore(stage, inputs, cfg.weights[stage], cfg.minimums);
    return { ...r, components: r.components.map((c) => ({ ...c, link: links[`${stage}.${c.key}`] ?? '/' })), extra };
  };
  return {
    today,
    PRELIMS: build('PRELIMS', prelims, csat ? `Latest CSAT (${csat.date}): ${csat.qualifies ? 'qualifies' : 'below the qualifying mark'} — CSAT is qualifying and not part of the score.` : 'No CSAT test in the last 90 days — CSAT is qualifying and not part of the score.'),
    MAINS: build('MAINS', mains),
    INTERVIEW: build('INTERVIEW', interview),
  };
}

/** D-104: one snapshot per stage per day (today's is refreshed until midnight). */
async function snapshot(prisma: PrismaClient, r: Awaited<ReturnType<typeof computeReadiness>>) {
  for (const stage of STAGES) {
    const x = r[stage];
    const components = x.components.map((c) => ({ key: c.key, value: c.value, weight: c.weight, evidence: c.evidence, enough: c.enough })) as unknown as Prisma.InputJsonValue;
    await prisma.readinessSnapshot.upsert({
      where: { date_stage: { date: D(r.today), stage } },
      create: { date: D(r.today), stage, score: x.score, status: x.status, coverage: x.coveredWeight, components },
      update: { score: x.score, status: x.status, coverage: x.coveredWeight, components },
    });
  }
}

export async function readiness(prisma: PrismaClient, now = new Date()) {
  const r = await computeReadiness(prisma, now);
  await snapshot(prisma, r);
  const hist = await prisma.readinessSnapshot.findMany({ where: { date: { gte: D(addDaysStr(r.today, -365)) } }, orderBy: { date: 'asc' } });
  const history = Object.fromEntries(STAGES.map((st_) => [st_, hist.filter((h) => h.stage === st_).map((h) => ({ date: S(h.date), score: h.score, status: h.status }))])) as Record<Stage, { date: string; score: number | null; status: string }[]>;
  return { ...r, history };
}

// ───────────────────────── Weak areas (D-106) ─────────────────────────

export async function weakAreas(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const from = addDaysStr(today, -(WINDOW_DAYS - 1));
  const s = await loadSnapshot(prisma);
  const [mcq, rov, ma, due] = await Promise.all([pr.analytics(prisma, { from, to: today }), rv.overview(prisma, now), mn.analytics(prisma, { from, to: today }), rv.due(prisma, now)]);
  const repeatedRows = await prisma.questionAttempt.groupBy({ by: ['questionId'], where: { result: 'INCORRECT' }, _count: { _all: true }, having: { questionId: { _count: { gte: 2 } } } });
  const repeatedQs = repeatedRows.length ? await prisma.question.findMany({ where: { id: { in: repeatedRows.map((r) => r.questionId) } }, select: { subjectId: true, nodeId: true } }) : [];
  const overall = pct(s.coverage().completion);
  const subjects = s.subjects.filter((x) => !x.deletedAt).map((sub) => {
    const signals: Signal[] = [];
    const m = mcq.bySubject.find((b) => b.key === sub.id);
    if (m && isWeakMcq(m.counts, p.mcqWeakThreshold, p.mcqWeakMinAttempts)) signals.push({ kind: 'MCQ_LOW', detail: `MCQ accuracy ${fmt(pct(m.accuracy as never))}% over ${m.counts.correct + m.counts.incorrect} attempted (below ${p.mcqWeakThreshold}%)`, link: '/prelims/analytics' });
    const rep = repeatedQs.filter((q) => q.subjectId === sub.id).length;
    if (rep) signals.push({ kind: 'REPEATED_MISTAKES', detail: `${rep} question${rep > 1 ? 's' : ''} answered wrong 2+ times`, link: '/prelims/bank' });
    const r = rov.subjects.find((x) => x.subjectId === sub.id);
    if (r && r.averageRetention !== null && r.averageRetention < p.poorScoreThreshold) signals.push({ kind: 'RETENTION_POOR', detail: `Average retention ${fmt(r.averageRetention)}% (below ${p.poorScoreThreshold}%)`, link: '/revision/status' });
    if (r && r.overdue > 0) signals.push({ kind: 'REVISION_OVERDUE', detail: `${r.overdue} revision${r.overdue > 1 ? 's' : ''} overdue`, link: '/revision' });
    const c = s.coverage({ subjectKey: sub.key });
    if (coverageLags(pct(c.completion), overall)) signals.push({ kind: 'COVERAGE_LOW', detail: `Coverage ${fmt(pct(c.completion))}% vs overall ${fmt(overall)}%`, link: `/syllabus/subject/${sub.key}` });
    const mm = ma.bySubject.find((b) => b.key === sub.id);
    if (mm && mm.averagePercent !== null && mm.marked >= 3 && mm.averagePercent < MAINS_LOW_PERCENT) signals.push({ kind: 'MAINS_LOW', detail: `Mains average ${fmt(mm.averagePercent)}% over ${mm.marked} marked answers (below ${MAINS_LOW_PERCENT}%)`, link: '/mains/analytics' });
    const practised = (m ? m.counts.correct + m.counts.incorrect : 0) + (mm?.answers ?? 0);
    if (c.completeCount > 0 && practised === 0) signals.push({ kind: 'PRACTICE_LOW', detail: `${c.completeCount} topics complete but no MCQs or answers in ${WINDOW_DAYS} days`, link: '/prelims' });
    return { subjectId: sub.id, subject: sub.name, key: sub.key, coverage: pct(c.completion), level: weakLevel(signals), signals };
  });
  // Chapters: top-level units (History Optional: units under Paper I / II).
  const chapterOf = (nodeId: string): string | null => {
    let cur = s.nodeById.get(nodeId);
    const path: typeof cur[] = [];
    while (cur) { path.unshift(cur); cur = cur.parentId ? s.nodeById.get(cur.parentId) : undefined; }
    if (!path.length) return null;
    const optional = s.subjects.find((x) => x.key === path[0]!.subjectKey)?.isOptional;
    return (optional ? path[1] ?? path[0] : path[0])!.id;
  };
  const chapterSignals = new Map<string, Signal[]>();
  const push = (nodeId: string | null, sig: Signal) => {
    const ch = nodeId ? chapterOf(nodeId) : null;
    if (!ch) return;
    (chapterSignals.get(ch) ?? chapterSignals.set(ch, []).get(ch)!).push(sig);
  };
  for (const w of mcq.weakTopics) push(w.key, { kind: 'MCQ_LOW', detail: `“${w.label}”: MCQ accuracy ${fmt(pct(w.accuracy as never))}%`, link: '/prelims/analytics' });
  for (const w of rov.weakTopics) push(w.nodeId, { kind: 'RETENTION_POOR', detail: `“${w.title}”: repeatedly poor retention`, link: `/revision/topic/${w.nodeId}` });
  for (const o of due.overdue) push(o.nodeId, { kind: 'REVISION_OVERDUE', detail: `“${o.title}”: ${o.overdueDays} days overdue`, link: `/revision/topic/${o.nodeId}` });
  for (const q of repeatedQs) push(q.nodeId, { kind: 'REPEATED_MISTAKES', detail: 'A question answered wrong 2+ times', link: '/prelims/bank' });
  const chapters = [...chapterSignals.entries()].map(([id, signals]) => {
    const n = s.nodeById.get(id)!;
    return { nodeId: id, title: n.title, subject: s.subjects.find((x) => x.key === n.subjectKey)?.name ?? '', level: weakLevel(signals), signals };
  });
  const order = (l: 'WEAK' | 'WATCH' | null) => (l === 'WEAK' ? 0 : l === 'WATCH' ? 1 : 2);
  return {
    subjects: subjects.filter((x) => x.level).sort((a, b) => order(a.level) - order(b.level) || b.signals.length - a.signals.length),
    chapters: chapters.filter((x) => x.level).sort((a, b) => order(a.level) - order(b.level) || b.signals.length - a.signals.length),
    rule: 'Weak = 2 or more different signals; watch = one signal.',
  };
}

// ───────────────────────── Recommendations (D-105) ─────────────────────────

export async function recs(prisma: PrismaClient, now = new Date()) {
  const p = await profile(prisma);
  const today = localDateString(now, p.timezone);
  const from = addDaysStr(today, -(WINDOW_DAYS - 1));
  const s = await loadSnapshot(prisma);
  const [due, mcq, rov, ma, io, hours, weak] = await Promise.all([
    rv.due(prisma, now),
    pr.analytics(prisma, { from, to: today }),
    rv.overview(prisma, now),
    mn.analytics(prisma, { from, to: today }),
    iv.overview(prisma, now),
    st.hours(prisma, addDaysStr(today, -27), today, now),
    weakAreas(prisma, now),
  ]);
  const weakNodes = [...mcq.weakTopics.map((w) => ({ nodeId: w.key, title: w.label })), ...rov.weakTopics.map((w) => ({ nodeId: w.nodeId, title: w.title }))];
  const links = weakNodes.length ? await prisma.resourceTopicLink.findMany({ where: { nodeId: { in: weakNodes.map((w) => w.nodeId) } }, include: { resource: true } }) : [];
  const mainsDims = ma.dimensions.map((d) => ({ ...d, ratings: d.ratings ?? 0 })).filter((d) => d.average !== null && d.ratings >= 5).sort((a, b) => a.average! - b.average!);
  const totalLeaves = s.nodes.filter((n) => s.isLeaf(n.id)).length;
  const totalSec = hours.bySubject.reduce((a, b) => a + b.seconds, 0);
  const list = recommendations({
    overdue: due.overdue.map((o) => ({ revisionId: o.id, nodeId: o.nodeId, title: o.title, overdueDays: o.overdueDays })),
    mcqWeak: mcq.weakTopics.map((w) => ({ nodeId: w.key, title: w.label, correct: w.counts.correct, attempted: w.counts.correct + w.counts.incorrect })),
    retentionWeak: rov.weakTopics.map((w) => ({ nodeId: w.nodeId, title: w.title, recent: w.recent })),
    resourcesForWeak: links.filter((l) => !l.resource.deletedAt).map((l) => ({ nodeId: l.nodeId, topic: weakNodes.find((w) => w.nodeId === l.nodeId)!.title, resourceId: l.resourceId, resource: l.resource.name })),
    mainsWeakestDimension: mainsDims[0] ? { key: mainsDims[0].key, label: DIMENSIONS.find((d) => d.key === mainsDims[0]!.key)?.label ?? mainsDims[0].key, average: mainsDims[0].average!, ratings: mainsDims[0].ratings } : null,
    mainsWeakPapers: ma.byPaper.filter((b) => b.marked >= 3 && b.averagePercent !== null).map((b) => ({ code: b.key, name: b.label, averagePercent: b.averagePercent!, marked: b.marked })),
    timeShare: s.subjects.map((sub) => {
      const leaves = s.nodes.filter((n) => n.subjectKey === sub.key && s.isLeaf(n.id)).length;
      return { subjectId: sub.id, subject: sub.name, hoursShare: totalSec ? (hours.bySubject.find((b) => b.key === sub.name)?.seconds ?? 0) / totalSec : 0, syllabusShare: totalLeaves ? leaves / totalLeaves : 0, weak: weak.subjects.some((w) => w.subjectId === sub.id && w.level === 'WEAK') };
    }).filter(() => totalSec > 0),
    interviewStale: io.questions.stale,
    dafPending: io.daf.total - io.daf.ready,
    thresholds: { mcq: p.mcqWeakThreshold, mainsPercent: MAINS_LOW_PERCENT, mainsDimension: MAINS_DIMENSION_LOW, staleQuestions: 5 },
  });
  const states = await prisma.recommendationState.findMany({ where: { key: { in: list.map((r) => r.key) } }, include: { task: true } });
  return list
    .map((r) => {
      const st_ = states.find((x) => x.key === r.key);
      return { ...r, dismissedUntil: st_?.dismissedUntil ? S(st_.dismissedUntil) : null, task: r.task, plannedTask: st_?.task ? { id: st_.task.id, date: S(st_.task.plannedDate), status: st_.task.status } : null };
    })
    .filter((r) => !r.dismissedUntil || r.dismissedUntil <= today);
}

export async function dismissRec(prisma: PrismaClient, key: string, now = new Date()) {
  const today = localDateString(now, (await profile(prisma)).timezone);
  const until = addDaysStr(today, 7);
  await prisma.recommendationState.upsert({ where: { key }, create: { key, dismissedUntil: D(until) }, update: { dismissedUntil: D(until) } });
  return { until };
}

export async function addRecToToday(prisma: PrismaClient, key: string, now = new Date()) {
  const r = (await recs(prisma, now)).find((x) => x.key === key);
  if (!r) throw new AnalyticsError('That recommendation no longer applies.');
  if (r.plannedTask) throw new AnalyticsError('Already on your plan.');
  const today = localDateString(now, (await profile(prisma)).timezone);
  const t = await pl.createTask(prisma, { title: r.task.title, date: today, activityType: r.task.activityType, nodeId: r.task.nodeId ?? null, notes: `Recommended: ${r.evidence}` }, now);
  await prisma.recommendationState.upsert({ where: { key }, create: { key, taskId: t.id }, update: { taskId: t.id } });
  return { taskId: t.id, date: today };
}

// ───────────────────────── Charts ─────────────────────────

export interface ChartFilter { from: string; to: string; subjectId?: string | null; paperId?: string | null; stage?: 'PRELIMS' | 'MAINS' | null }

export async function charts(prisma: PrismaClient, f: ChartFilter, now = new Date()) {
  if (f.to < f.from) throw new AnalyticsError('End date is before start date.');
  const p = await profile(prisma);
  const s = await loadSnapshot(prisma);
  const subject = f.subjectId ? s.subjects.find((x) => x.id === f.subjectId) : null;
  const paper = f.paperId ? s.papers.find((x) => x.id === f.paperId) : null;
  const scope = { ...(f.stage ? { stage: f.stage } : {}), ...(paper ? { paperCode: paper.code } : {}) };
  // 1 Subject-wise completion (and 9 chapter heatmap)
  const subjectCompletion = s.subjects.filter((x) => !subject || x.id === subject.id).map((x) => {
    const c = s.coverage({ subjectKey: x.key, ...scope });
    return { subjectId: x.id, key: x.key, subject: x.name, completion: pct(c.completion), partial: pct(c.partial), topics: c.leafCount, complete: c.completeCount };
  }).filter((x) => x.topics > 0);
  const chapterHeatmap = s.subjects.filter((x) => !subject || x.id === subject.id).map((x) => {
    const roots = (s.childrenOf.get(null) ?? []).filter((n) => n.subjectKey === x.key);
    const units = x.isOptional ? roots.flatMap((r) => s.childrenOf.get(r.id) ?? []) : roots;
    return { subject: x.name, key: x.key, chapters: units.map((u) => { const c = s.coverage({ rootId: u.id, ...scope }); return { nodeId: u.id, title: u.title, completion: pct(c.completion), topics: c.leafCount }; }).filter((u) => u.topics > 0) };
  }).filter((x) => x.chapters.length);
  // 2, 5, 6, 10 hours
  const span = Math.round((Date.parse(f.to) - Date.parse(f.from)) / 864e5) + 1;
  const hFrom = span > 400 ? addDaysStr(f.to, -399) : f.from;
  const h = await st.hours(prisma, hFrom, f.to, now);
  const weekMap = new Map<string, { weekStart: string; actualSeconds: number; plannedSeconds: number }>();
  for (const d of h.days) {
    const w = weekStartOf(d.date);
    const e = weekMap.get(w) ?? { weekStart: w, actualSeconds: 0, plannedSeconds: 0 };
    e.actualSeconds += d.actualSeconds;
    e.plannedSeconds += d.plannedSeconds;
    weekMap.set(w, e);
  }
  // 3, 4 readiness trends
  const snaps = await prisma.readinessSnapshot.findMany({ where: { date: { gte: D(f.from), lte: D(f.to) } }, orderBy: { date: 'asc' } });
  // 7 MCQ accuracy trend
  const mcq = await pr.analytics(prisma, { from: f.from, to: f.to, subjectId: f.subjectId ?? null });
  // 8 revision completion trend
  const revs = await prisma.revision.findMany({ where: { OR: [{ status: 'DONE', completedOn: { gte: D(f.from), lte: D(f.to) } }, { status: 'MISSED', scheduledFor: { gte: D(f.from), lte: D(f.to) } }], ...(subject ? { track: { node: { subjectId: subject.id } } } : {}) }, select: { status: true, completedOn: true, scheduledFor: true } });
  const revWeeks = new Map<string, { weekStart: string; done: number; missed: number }>();
  for (const r of revs) {
    const w = weekStartOf(S(r.status === 'DONE' ? r.completedOn! : r.scheduledFor));
    const e = revWeeks.get(w) ?? { weekStart: w, done: 0, missed: 0 };
    if (r.status === 'DONE') e.done++; else e.missed++;
    revWeeks.set(w, e);
  }
  // 11 mock-test score progression
  const prelimsTests = (await pr.listSets(prisma, { kind: 'TEST', status: 'DONE' })).filter((t) => t.date >= f.from && t.date <= f.to && t.percentOfMax !== null);
  const mainsPapers = (await mn.listPapers(prisma, { status: 'DONE' })).filter((x) => x.date >= f.from && x.date <= f.to && (x.ofPaper ?? x.ofAnswered) !== null && (!paper || x.paperId === paper.id));
  return {
    filter: { ...f, hoursFrom: hFrom },
    subjectCompletion,
    weeklyHours: [...weekMap.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    timeBySubject: h.bySubject,
    readinessTrend: { PRELIMS: snaps.filter((x) => x.stage === 'PRELIMS').map((x) => ({ date: S(x.date), score: x.score, status: x.status })), MAINS: snaps.filter((x) => x.stage === 'MAINS').map((x) => ({ date: S(x.date), score: x.score, status: x.status })) },
    mcqAccuracy: mcq.weeks.map((w) => ({ weekStart: w.key, accuracy: pct(w.accuracy as never), attempted: w.counts.correct + w.counts.incorrect })),
    revisionTrend: [...revWeeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    chapterHeatmap,
    consistency: h.days.map((d) => ({ date: d.date, minutes: Math.round(d.actualSeconds / 60), rest: d.rest })),
    streakMinutes: p.streakMinutes,
    mockProgression: [
      ...prelimsTests.map((t) => ({ id: t.id, kind: 'PRELIMS' as const, label: t.name, type: t.testType, date: t.date, percent: t.percentOfMax!, link: `/prelims/set/${t.id}` })),
      ...mainsPapers.map((x) => ({ id: x.id, kind: 'MAINS' as const, label: x.name, type: x.paper, date: x.date, percent: (x.ofPaper ?? x.ofAnswered)!, link: `/mains/paper/${x.id}` })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** Dashboard KPIs: the three scores (no snapshot write) and weak subjects. */
export async function glance(prisma: PrismaClient, now = new Date()) {
  const r = await computeReadiness(prisma, now);
  await snapshot(prisma, r);
  const w = await weakAreas(prisma, now);
  const kpi = (x: ReadinessScore) => ({ score: x.score, status: x.status, coveredWeight: x.coveredWeight, missing: x.missing });
  return { PRELIMS: kpi(r.PRELIMS), MAINS: kpi(r.MAINS), INTERVIEW: kpi(r.INTERVIEW), weakSubjects: w.subjects.slice(0, 6).map((x) => ({ subject: x.subject, key: x.key, level: x.level, signals: x.signals.map((sg) => sg.kind) })) };
}

