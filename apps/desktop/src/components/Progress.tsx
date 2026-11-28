import { cn } from '../lib/cn';
import { fmtPct } from '../lib/format';

/** Completion bar: solid = complete, light = partial checklist progress. */
export function ProgressBar({ value, partial, className, label }: { value: number | null; partial?: number | null; className?: string; label?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={value ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Completion'}>
        {partial !== null && partial !== undefined && <div className="absolute inset-y-0 left-0 bg-accent/40" style={{ width: `${Math.min(100, partial)}%` }} />}
        {value !== null && <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: `${Math.min(100, value)}%` }} />}
      </div>
      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-ink-muted">{value === null ? '—' : fmtPct(value, 0)}</span>
    </div>
  );
}
