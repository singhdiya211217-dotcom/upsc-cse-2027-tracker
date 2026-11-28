/**
 * Readiness scores, weak areas and recommendation rules (master spec §14–15;
 * DECISIONS D-101–D-108). Pure functions: inputs are already-computed
 * component values with their evidence; every output carries its reasons.
 */

export type ReadinessStage = 'PRELIMS' | 'MAINS' | 'INTERVIEW';

export const READINESS_COMPONENTS: Record<ReadinessStage, { key: string; label: string }[]> = {
  PRELIMS: [
    { key: 'coverage', label: 'Syllabus coverage (Prelims)' },
    { key: 'mcq', label: 'MCQ practice' },
    { key: 'mocks', label: 'Sectional / full mocks (GS-I)' },
    { key: 'retention', label: 'Retention & revision' },
  ],
  MAINS: [
    { key: 'coverage', label: 'Syllabus coverage (Mains)' },
    { key: 'answers', label: 'Answer writing' },
    { key: 'papers', label: 'Sectional / full papers' },
    { key: 'selfEval', label: 'Self-evaluation' },
    { key: 'retention', label: 'Retention & revision' },
  ],
  INTERVIEW: [
    { key: 'mocks', label: 'Mock interviews' },
    { key: 'daf', label: 'DAF preparation' },
    { key: 'knowledge', label: 'Knowledge preparation' },
    { key: 'communication', label: 'Communication & responses' },
  ],
};

/** D-101 (a suggestion, not an official UPSC weighting). */
export const DEFAULT_WEIGHTS: Record<ReadinessStage, Record<string, number>> = {
  PRELIMS: { coverage: 30, mcq: 30, mocks: 25, retention: 15 },
  MAINS: { coverage: 25, answers: 25, papers: 20, selfEval: 15, retention: 15 },
  INTERVIEW: { mocks: 35, daf: 30, knowledge: 20, communication: 15 },
};

/** D-103 standard minimums (counts of evidence). */
export const DEFAULT_MINIMUMS: Record<string, number> = {
  'PRELIMS.coverage': 1,
  'PRELIMS.mcq': 100,
  'PRELIMS.mocks': 2,
  'PRELIMS.retention': 10,
  'MAINS.coverage': 1,
  'MAINS.answers': 10,
  'MAINS.papers': 2,
  'MAINS.selfEval': 10,
  'MAINS.retention': 10,
  'INTERVIEW.mocks': 2,
  'INTERVIEW.daf': 5,
  'INTERVIEW.knowledge': 20,
  'INTERVIEW.communication': 2,
};

/** D-107: a number is shown once this share of the weight has enough evidence. */
export const SHOW_SCORE_AT = 0.5;

export interface ComponentInput {
  key: string;
  label: string;
  /** 0–100, or null when there is nothing to measure */
  value: number | null;
  /** How many records back the value (attempts, answers, mocks, entries …) */
  evidence: number;
  evidenceUnit: string;
  /** Plain-language formula with the actual numbers */
  formula: string;
}

export interface ScoredComponent extends ComponentInput {
  weight: number;
  minimum: number;
  enough: boolean;
}

export type ScoreStatus = 'INSUFFICIENT' | 'PROVISIONAL' | 'READY';

export interface ReadinessScore {
  stage: ReadinessStage;
  score: number | null;
  status: ScoreStatus;
  /** Share of the total weight that has enough evidence (0–1) */
  coveredWeight: number;
  components: ScoredComponent[];
  missing: string[];
  method: string;
}

/**
 * Score = Σ(weight × value) ÷ Σ(weight) over components with enough evidence.
 * Missing weight is never filled in. Below SHOW_SCORE_AT → no number.
 */
export function readinessScore(stage: ReadinessStage, inputs: ComponentInput[], weights: Record<string, number>, minimums: Record<string, number>): ReadinessScore {
  const components: ScoredComponent[] = inputs.map((c) => {
    const weight = Math.max(0, weights[c.key] ?? 0);
    const minimum = Math.max(0, minimums[`${stage}.${c.key}`] ?? 0);
    const enough = c.value !== null && c.evidence >= minimum && c.evidence > 0;
    return { ...c, weight, minimum, enough };
  });
  const total = components.reduce((a, c) => a + c.weight, 0);
  const counted = components.filter((c) => c.enough && c.weight > 0);
  const countedWeight = counted.reduce((a, c) => a + c.weight, 0);
  const coveredWeight = total ? countedWeight / total : 0;
  const missing = components.filter((c) => c.weight > 0 && !c.enough).map((c) => c.label);
  const status: ScoreStatus = total === 0 || coveredWeight < SHOW_SCORE_AT ? 'INSUFFICIENT' : missing.length ? 'PROVISIONAL' : 'READY';
  const score = status === 'INSUFFICIENT' ? null : counted.reduce((a, c) => a + c.weight * c.value!, 0) / countedWeight;
  const method =
    status === 'INSUFFICIENT'
      ? `Only ${Math.round(coveredWeight * 100)}% of the weight has enough evidence (need ${SHOW_SCORE_AT * 100}%).`
      : `Σ(weight × value) ÷ Σ(weight) over ${counted.length} of ${components.length} components (${Math.round(coveredWeight * 100)}% of the weight)${missing.length ? '; missing components are left out, not filled in' : ''}.`;
  return { stage, score, status, coveredWeight, components, missing, method };
}

/** Average of numbers, or null. */
export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** A 1–5 rating mean as 0–100. */
export const ratingTo100 = (r: number | null) => (r === null ? null : ((r - 1) / 4) * 100);

// ───────────────────────── Weak areas (D-106) ─────────────────────────

export type SignalKind = 'MCQ_LOW' | 'REPEATED_MISTAKES' | 'RETENTION_POOR' | 'REVISION_OVERDUE' | 'COVERAGE_LOW' | 'MAINS_LOW' | 'PRACTICE_LOW' | 'WEAK_TOPICS';
export interface Signal { kind: SignalKind; detail: string; link: string }

export const SIGNAL_LABEL: Record<SignalKind, string> = {
  MCQ_LOW: 'Low MCQ accuracy',
  REPEATED_MISTAKES: 'Repeated mistakes',
  RETENTION_POOR: 'Poor retention',
  REVISION_OVERDUE: 'Overdue revisions',
  COVERAGE_LOW: 'Coverage lagging',
  MAINS_LOW: 'Low Mains marks',
  PRACTICE_LOW: 'Too little practice',
  WEAK_TOPICS: 'Weak topics',
};

/** Weak with 2+ different signal kinds, watch with one. */
export function weakLevel(signals: Signal[]): 'WEAK' | 'WATCH' | null {
  const kinds = new Set(signals.map((s) => s.kind));
  return kinds.size >= 2 ? 'WEAK' : kinds.size === 1 ? 'WATCH' : null;
}

/** Coverage lags when the subject is ≥ 15 points behind overall (once overall is ≥ 15%). */
export function coverageLags(subjectPct: number | null, overallPct: number | null): boolean {
  if (subjectPct === null || overallPct === null || overallPct < 15) return false;
  return overallPct - subjectPct >= 15;
}

// ───────────────────────── Recommendations (D-105) ─────────────────────────

export type RuleKey = 'REVISE_OVERDUE' | 'MCQ_WEAK_TOPIC' | 'RETENTION_WEAK' | 'RESOURCE_REVISIT' | 'MAINS_DIMENSION' | 'MAINS_PAPER' | 'TIME_SHARE' | 'INTERVIEW_STALE' | 'DAF_PENDING';

export interface Recommendation {
  key: string;
  rule: RuleKey;
  title: string;
  evidence: string;
  link: string;
  /** Suggested planner task */
  task: { title: string; activityType: string; nodeId?: string | null };
  priority: number;
}

export const RULE_LABEL: Record<RuleKey, string> = {
  REVISE_OVERDUE: 'Revise an overdue topic',
  MCQ_WEAK_TOPIC: 'Practise MCQs on a weak topic',
  RETENTION_WEAK: 'Revise a topic you keep forgetting',
  RESOURCE_REVISIT: 'Revisit a resource for a weak topic',
  MAINS_DIMENSION: 'Write another answer for a weak dimension',
  MAINS_PAPER: 'Write another answer for a weak paper',
  TIME_SHARE: 'Give more time to a weak subject',
  INTERVIEW_STALE: 'Practise stale interview questions',
  DAF_PENDING: 'Prepare remaining DAF entries',
};

export interface RecInputs {
  overdue: { revisionId: string; nodeId: string; title: string; overdueDays: number }[];
  mcqWeak: { nodeId: string; title: string; correct: number; attempted: number }[];
  retentionWeak: { nodeId: string; title: string; recent: number[] }[];
  resourcesForWeak: { nodeId: string; topic: string; resourceId: string; resource: string }[];
  mainsWeakestDimension: { key: string; label: string; average: number; ratings: number } | null;
  mainsWeakPapers: { code: string; name: string; averagePercent: number; marked: number }[];
  timeShare: { subjectId: string; subject: string; hoursShare: number; syllabusShare: number; weak: boolean }[];
  interviewStale: number;
  dafPending: number;
  thresholds: { mcq: number; mainsPercent: number; mainsDimension: number; staleQuestions: number };
}

/** Every recommendation comes from a rule with its evidence; nothing without evidence. */
export function recommendations(i: RecInputs): Recommendation[] {
  const out: Recommendation[] = [];
  for (const o of [...i.overdue].sort((a, b) => b.overdueDays - a.overdueDays).slice(0, 5)) {
    out.push({ key: `REVISE_OVERDUE:${o.revisionId}`, rule: 'REVISE_OVERDUE', title: `Revise “${o.title}”`, evidence: `Revision is ${o.overdueDays} day${o.overdueDays === 1 ? '' : 's'} overdue.`, link: `/revision/topic/${o.nodeId}`, task: { title: `Revise: ${o.title}`, activityType: 'REVISION', nodeId: o.nodeId }, priority: 90 + Math.min(o.overdueDays, 9) });
  }
  for (const w of i.mcqWeak.slice(0, 5)) {
    const pct = Math.round((w.correct / w.attempted) * 100);
    out.push({ key: `MCQ_WEAK_TOPIC:${w.nodeId}`, rule: 'MCQ_WEAK_TOPIC', title: `Practise MCQs on “${w.title}”`, evidence: `Accuracy ${pct}% (${w.correct} of ${w.attempted} attempted) is below ${i.thresholds.mcq}%.`, link: '/prelims/analytics', task: { title: `MCQs: ${w.title}`, activityType: 'MCQ_PRACTICE', nodeId: w.nodeId }, priority: 80 + (i.thresholds.mcq - pct) / 10 });
  }
  for (const r of i.retentionWeak.slice(0, 5)) {
    out.push({ key: `RETENTION_WEAK:${r.nodeId}`, rule: 'RETENTION_WEAK', title: `Revise “${r.title}” and check retention`, evidence: `Recent results ${r.recent.map((x) => `${Math.round(x)}%`).join(' → ')} are repeatedly poor.`, link: `/revision/topic/${r.nodeId}`, task: { title: `Revise + recall check: ${r.title}`, activityType: 'REVISION', nodeId: r.nodeId }, priority: 75 });
  }
  for (const r of i.resourcesForWeak.slice(0, 3)) {
    out.push({ key: `RESOURCE_REVISIT:${r.nodeId}:${r.resourceId}`, rule: 'RESOURCE_REVISIT', title: `Revisit “${r.resource}” for “${r.topic}”`, evidence: `“${r.topic}” is weak and this resource is linked to it.`, link: `/resources/r/${r.resourceId}`, task: { title: `Re-read ${r.resource} for ${r.topic}`, activityType: 'READING', nodeId: r.nodeId }, priority: 60 });
  }
  const d = i.mainsWeakestDimension;
  if (d && d.average < i.thresholds.mainsDimension) {
    out.push({ key: `MAINS_DIMENSION:${d.key}`, rule: 'MAINS_DIMENSION', title: `Write an answer focusing on ${d.label.toLowerCase()}`, evidence: `Self-evaluation average ${d.average.toFixed(1)}/5 over ${d.ratings} ratings — your weakest dimension.`, link: '/mains/analytics', task: { title: `Answer practice: ${d.label}`, activityType: 'ANSWER_WRITING' }, priority: 65 });
  }
  for (const p of i.mainsWeakPapers.filter((x) => x.averagePercent < i.thresholds.mainsPercent).slice(0, 3)) {
    out.push({ key: `MAINS_PAPER:${p.code}`, rule: 'MAINS_PAPER', title: `Write another ${p.name} answer`, evidence: `Average ${Math.round(p.averagePercent)}% over ${p.marked} marked answers is below ${i.thresholds.mainsPercent}%.`, link: '/mains/analytics', task: { title: `Write a ${p.name} answer`, activityType: 'ANSWER_WRITING' }, priority: 62 });
  }
  for (const t of i.timeShare.filter((x) => x.weak && x.syllabusShare > 0 && x.hoursShare < x.syllabusShare / 2).slice(0, 3)) {
    out.push({ key: `TIME_SHARE:${t.subjectId}`, rule: 'TIME_SHARE', title: `Give more time to ${t.subject}`, evidence: `${t.subject} is weak and got ${Math.round(t.hoursShare * 100)}% of your study time in the last 4 weeks against ${Math.round(t.syllabusShare * 100)}% of the syllabus.`, link: '/tracker/hours', task: { title: `Study block: ${t.subject}`, activityType: 'READING' }, priority: 70 });
  }
  if (i.interviewStale >= i.thresholds.staleQuestions) {
    out.push({ key: 'INTERVIEW_STALE', rule: 'INTERVIEW_STALE', title: `Practise ${i.interviewStale} stale interview questions`, evidence: `${i.interviewStale} questions not practised in 14 days.`, link: '/interview/questions', task: { title: 'Practise stale interview questions aloud', activityType: 'INTERVIEW_PREP' }, priority: 40 });
  }
  if (i.dafPending > 0) {
    out.push({ key: 'DAF_PENDING', rule: 'DAF_PENDING', title: `Prepare ${i.dafPending} DAF entr${i.dafPending === 1 ? 'y' : 'ies'}`, evidence: `${i.dafPending} DAF entries are not marked ready.`, link: '/interview/daf', task: { title: 'Prepare DAF entries', activityType: 'INTERVIEW_PREP' }, priority: 35 });
  }
  return out.sort((a, b) => b.priority - a.priority);
}
