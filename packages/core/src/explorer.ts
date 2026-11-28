/**
 * Topic explorer rows, filters, sorting and grouping (master spec §19; D-110).
 * Shared by the table and the exports so an export always matches the screen.
 */

export interface ExplorerRow {
  id: string;
  subjectId: string;
  subject: string;
  chapterId: string | null;
  chapter: string;
  topic: string;
  path: string;
  papers: string[];
  stages: string[];
  status: string;
  completion: number;
  difficulty: number | null;
  priority: string | null;
  revision: 'NONE' | 'ON_SCHEDULE' | 'DUE_SOON' | 'OVERDUE' | 'PAUSED';
  nextRevision: string | null;
  retention: number | null;
  resources: number;
  resourceTypes: string[];
  mcqAttempted: number;
  mcqAccuracy: number | null;
  mainsAnswers: number;
  mainsAverage: number | null;
  hours: number;
  lastStudied: string | null;
  weak: boolean;
}

export interface ExplorerFilters {
  subjectIds?: string[];
  paperCodes?: string[];
  chapterIds?: string[];
  search?: string;
  statuses?: string[];
  difficulty?: number[];
  priorities?: string[];
  revision?: string[];
  resourceTypes?: string[];
  from?: string | null;
  to?: string | null;
  stage?: 'PRELIMS' | 'MAINS' | null;
  weakOnly?: boolean;
  /** Test performance: MCQ accuracy band, only rows with MCQ attempts */
  mcqBelow?: number | null;
  mcqAtLeast?: number | null;
}

export type SortKey = keyof ExplorerRow;
export interface SortSpec { key: SortKey; dir: 'asc' | 'desc' }
export type GroupKey = 'subject' | 'chapter' | 'status' | 'revision' | 'priority' | 'none';

const has = <T,>(xs: T[] | undefined) => !!xs && xs.length > 0;

export function applyFilters(rows: ExplorerRow[], f: ExplorerFilters): ExplorerRow[] {
  const q = f.search?.trim().toLowerCase();
  return rows.filter((r) =>
    (!has(f.subjectIds) || f.subjectIds!.includes(r.subjectId)) &&
    (!has(f.paperCodes) || r.papers.some((p) => f.paperCodes!.includes(p))) &&
    (!has(f.chapterIds) || (r.chapterId !== null && f.chapterIds!.includes(r.chapterId))) &&
    (!q || r.path.toLowerCase().includes(q)) &&
    (!has(f.statuses) || f.statuses!.includes(r.status)) &&
    (!has(f.difficulty) || (r.difficulty !== null && f.difficulty!.includes(r.difficulty))) &&
    (!has(f.priorities) || f.priorities!.includes(r.priority ?? 'NONE')) &&
    (!has(f.revision) || f.revision!.includes(r.revision)) &&
    (!has(f.resourceTypes) || r.resourceTypes.some((t) => f.resourceTypes!.includes(t))) &&
    (!f.from || (r.lastStudied !== null && r.lastStudied >= f.from)) &&
    (!f.to || (r.lastStudied !== null && r.lastStudied <= f.to)) &&
    (!f.stage || r.stages.includes(f.stage)) &&
    (!f.weakOnly || r.weak) &&
    (f.mcqBelow == null || (r.mcqAccuracy !== null && r.mcqAccuracy < f.mcqBelow)) &&
    (f.mcqAtLeast == null || (r.mcqAccuracy !== null && r.mcqAccuracy >= f.mcqAtLeast)),
  );
}

/** Nulls always sort last, whatever the direction. */
export function sortRows(rows: ExplorerRow[], sort: SortSpec[]): ExplorerRow[] {
  if (!sort.length) return rows;
  return [...rows].sort((a, b) => {
    for (const s of sort) {
      const x = a[s.key];
      const y = b[s.key];
      if (x === y) continue;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true });
      if (c !== 0) return s.dir === 'asc' ? c : -c;
    }
    return 0;
  });
}

export function groupRows(rows: ExplorerRow[], by: GroupKey): { key: string; label: string; rows: ExplorerRow[] }[] {
  if (by === 'none') return [{ key: 'all', label: 'All topics', rows }];
  const label = (r: ExplorerRow) => (by === 'subject' ? r.subject : by === 'chapter' ? `${r.subject} › ${r.chapter}` : by === 'status' ? r.status : by === 'revision' ? r.revision : r.priority ?? 'NONE');
  const m = new Map<string, ExplorerRow[]>();
  for (const r of rows) (m.get(label(r)) ?? m.set(label(r), []).get(label(r))!).push(r);
  return [...m.entries()].map(([k, rs]) => ({ key: k, label: k, rows: rs }));
}

// ───────────────────────── CSV ─────────────────────────

/**
 * RFC 4180 quoting plus spreadsheet formula-injection protection: a cell that
 * starts with = + - @ (or tab / CR) is prefixed with an apostrophe.
 */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(head: string[], rows: unknown[][]): string {
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ───────────────────────── Views ─────────────────────────

export interface ViewState {
  columns: { key: string; visible: boolean; width: number }[];
  sort: SortSpec[];
  group: GroupKey;
  filters: ExplorerFilters;
}

export const EXPLORER_COLUMNS: { key: SortKey; label: string; width: number }[] = [
  { key: 'subject', label: 'Subject', width: 130 },
  { key: 'chapter', label: 'Chapter', width: 170 },
  { key: 'topic', label: 'Topic', width: 240 },
  { key: 'papers', label: 'Papers', width: 110 },
  { key: 'status', label: 'Status', width: 110 },
  { key: 'completion', label: 'Checklist %', width: 90 },
  { key: 'difficulty', label: 'Difficulty', width: 80 },
  { key: 'priority', label: 'Priority', width: 90 },
  { key: 'revision', label: 'Revision', width: 110 },
  { key: 'nextRevision', label: 'Next revision', width: 110 },
  { key: 'retention', label: 'Retention %', width: 90 },
  { key: 'resources', label: 'Resources', width: 80 },
  { key: 'mcqAccuracy', label: 'MCQ %', width: 80 },
  { key: 'mcqAttempted', label: 'MCQs', width: 70 },
  { key: 'mainsAverage', label: 'Mains %', width: 80 },
  { key: 'mainsAnswers', label: 'Answers', width: 70 },
  { key: 'hours', label: 'Hours', width: 70 },
  { key: 'lastStudied', label: 'Last studied', width: 100 },
  { key: 'weak', label: 'Weak', width: 60 },
];

const cols = (visible: string[]) => EXPLORER_COLUMNS.map((c) => ({ key: c.key, visible: visible.includes(c.key), width: c.width })).sort((a, b) => Number(b.visible) - Number(a.visible) || visible.indexOf(a.key) - visible.indexOf(b.key));

/** Dashboard card ids (D-110); a view lists the visible ones in order. */
export const DASHBOARD_CARDS = [
  { id: 'countdowns', label: 'Exam countdowns', group: true },
  { id: 'readiness', label: 'Readiness & weak subjects', group: true },
  { id: 'week', label: "Today's tasks, hours & weekly targets", group: true },
  { id: 'revisions', label: 'Due revisions', group: false },
  { id: 'tests', label: 'Mock tests', group: false },
  { id: 'mains', label: 'Mains answers', group: false },
  { id: 'interview', label: 'Interview prep', group: false },
  { id: 'coverage', label: 'Syllabus coverage', group: false },
  { id: 'targets', label: 'Study targets', group: false },
  { id: 'backup', label: 'Last backup', group: false },
] as const;

/** The six default views (§19). Dashboard layouts are listed by card id. */
export const DEFAULT_VIEWS: { name: string; state: ViewState; dashboard: { cards: { id: string; visible: boolean; wide: boolean }[] }; isDefault?: boolean }[] = [
  { name: 'Essential', isDefault: true, state: { columns: cols(['subject', 'chapter', 'topic', 'status', 'completion', 'revision', 'weak']), sort: [{ key: 'subject', dir: 'asc' }], group: 'subject', filters: {} }, dashboard: { cards: ['countdowns', 'readiness', 'week', 'revisions', 'coverage', 'targets', 'backup'].map((id) => ({ id, visible: true, wide: false })) } },
  { name: 'Detailed analysis', state: { columns: cols(EXPLORER_COLUMNS.map((c) => c.key)), sort: [{ key: 'subject', dir: 'asc' }], group: 'none', filters: {} }, dashboard: { cards: [] } },
  { name: 'Prelims focus', state: { columns: cols(['subject', 'chapter', 'topic', 'status', 'mcqAccuracy', 'mcqAttempted', 'retention', 'weak']), sort: [{ key: 'mcqAccuracy', dir: 'asc' }], group: 'subject', filters: { stage: 'PRELIMS' } }, dashboard: { cards: ['countdowns', 'readiness', 'tests', 'coverage', 'revisions', 'week'].map((id) => ({ id, visible: true, wide: false })) } },
  { name: 'Mains focus', state: { columns: cols(['subject', 'chapter', 'topic', 'papers', 'status', 'mainsAverage', 'mainsAnswers', 'retention']), sort: [{ key: 'mainsAverage', dir: 'asc' }], group: 'subject', filters: { stage: 'MAINS' } }, dashboard: { cards: ['countdowns', 'readiness', 'mains', 'coverage', 'revisions', 'week'].map((id) => ({ id, visible: true, wide: false })) } },
  { name: 'Revision focus', state: { columns: cols(['subject', 'topic', 'revision', 'nextRevision', 'retention', 'lastStudied', 'weak']), sort: [{ key: 'nextRevision', dir: 'asc' }], group: 'revision', filters: { revision: ['OVERDUE', 'DUE_SOON', 'ON_SCHEDULE', 'PAUSED'] } }, dashboard: { cards: ['revisions', 'readiness', 'week'].map((id) => ({ id, visible: true, wide: false })) } },
  { name: 'Weekly performance', state: { columns: cols(['subject', 'chapter', 'topic', 'hours', 'lastStudied', 'mcqAccuracy', 'mainsAverage']), sort: [{ key: 'hours', dir: 'desc' }], group: 'subject', filters: {} }, dashboard: { cards: ['week', 'readiness', 'tests', 'mains'].map((id) => ({ id, visible: true, wide: false })) } },
];
