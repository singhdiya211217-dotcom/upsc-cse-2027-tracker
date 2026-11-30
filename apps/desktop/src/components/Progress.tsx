import { cn } from '../lib/cn';
import { fmtPct } from '../lib/format';

/** Progress bar. `partial` (mandatory checklist progress), when given, is the percentage shown. */
export function ProgressBar({ value, partial, className, label }: { value: number | null; partial?: number | null; className?: string; label?: string }) {
  const shown = partial ?? value;
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={shown === null ? undefined : Math.round(shown)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? 'Completion'}>
        {shown !== null && <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: `${Math.min(100, shown)}%` }} />}
      </div>
      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-ink-muted">{shown === null ? '—' : fmtPct(shown, 0)}</span>
    </div>
  );
}
