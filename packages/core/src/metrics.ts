/**
 * Shared metric primitives. Every metric in the app goes through these so that
 * "no data" is never silently shown as 0 %.
 */

export type MetricValue =
  | { kind: 'value'; value: number; numerator: number; denominator: number }
  | { kind: 'no-data'; reason: string };

/** numerator / denominator × 100, or "no-data" when the denominator is 0. */
export function percent(numerator: number, denominator: number, noDataReason = 'Nothing to measure yet'): MetricValue {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    throw new Error('percent(): non-finite input');
  }
  if (numerator < 0 || denominator < 0) throw new Error('percent(): negative input');
  if (denominator === 0) return { kind: 'no-data', reason: noDataReason };
  return { kind: 'value', value: (numerator / denominator) * 100, numerator, denominator };
}

/**
 * Display helper for achievement metrics (e.g. weekly time): the shown value is
 * capped at 100 %, and anything above is reported separately as overachievement.
 */
export function capAchievement(metric: MetricValue): { shown: MetricValue; overPercent: number } {
  if (metric.kind === 'no-data') return { shown: metric, overPercent: 0 };
  if (metric.value <= 100) return { shown: metric, overPercent: 0 };
  return { shown: { ...metric, value: 100 }, overPercent: metric.value - 100 };
}

/** Round for display without hiding the exact value elsewhere. */
export function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
