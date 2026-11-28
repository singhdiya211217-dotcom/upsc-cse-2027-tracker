export type Metric = { kind: 'value'; value: number } | { kind: 'no-data'; reason: string };

/** Small but non-zero values get two decimals so early progress (e.g. 0.03 %) never reads as 0.0 %. */
export const fmtPct = (v: number | null | undefined, digits?: number) => {
  if (v === null || v === undefined) return '—';
  const d = digits ?? (v > 0 && v < 1 ? 2 : 1);
  return `${(Math.round(v * 10 ** d) / 10 ** d).toFixed(d)}%`;
};
export const metricText = (m: Metric) => (m.kind === 'value' ? fmtPct(m.value) : m.reason);
export const metricValue = (m: Metric) => (m.kind === 'value' ? m.value : null);

export const STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: 'Not started',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  NEEDS_REVISION: 'Needs revision',
  WEAK: 'Weak',
  ON_HOLD: 'On hold',
};
export const STATUS_TONE: Record<string, 'muted' | 'accent' | 'success' | 'warning'> = {
  NOT_STARTED: 'muted',
  IN_PROGRESS: 'accent',
  COMPLETED: 'success',
  NEEDS_REVISION: 'warning',
  WEAK: 'warning',
  ON_HOLD: 'muted',
};

export const PAPER_SHORT: Record<string, string> = {
  PRE_GS1: 'Pre GS-I',
  PRE_CSAT: 'CSAT',
  MAINS_ESSAY: 'Essay',
  MAINS_GS1: 'GS-I',
  MAINS_GS2: 'GS-II',
  MAINS_GS3: 'GS-III',
  MAINS_GS4: 'GS-IV',
  MAINS_OPT1: 'Opt-I',
  MAINS_OPT2: 'Opt-II',
};

export const SCOPE_LABEL = { ALL: 'All topics', PRELIMS: 'Prelims-mapped only', MAINS: 'Mains-mapped only' } as const;
