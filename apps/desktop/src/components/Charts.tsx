/**
 * Small chart kit (Phase 9). Theme tokens only; single-hue marks; one y-axis;
 * every mark has a hover tooltip and every chart a table view. Empty data
 * shows an empty state — never a drawn-in line.
 */
import { useState } from 'react';
import { cn } from '../lib/cn';
import { Card, CardTitle } from './ui';

export function ChartCard({ title, note, children, table, empty }: { title: string; note?: string; children: React.ReactNode; table?: { head: string[]; rows: (string | number)[][] }; empty?: boolean }) {
  const [showTable, setShowTable] = useState(false);
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex items-baseline gap-2">
        <CardTitle>{title}</CardTitle>
        {table && !empty && <button className="ml-auto text-xs text-ink-muted underline" onClick={() => setShowTable(!showTable)}>{showTable ? 'chart' : 'table'}</button>}
      </div>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
      {empty ? <p className="py-6 text-center text-sm text-ink-muted">No records in this range.</p> : showTable && table ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-xs"><thead className="text-left text-ink-muted"><tr>{table.head.map((h) => <th key={h} className="py-1">{h}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-line/60 tabular-nums">{r.map((c, j) => <td key={j} className="py-1">{c}</td>)}</tr>)}</tbody></table>
        </div>
      ) : children}
    </Card>
  );
}

/** Horizontal bars, 0–max, labelled. */
export function BarRows({ rows, max = 100, unit = '%', onClick }: { rows: { label: string; value: number | null; secondary?: number | null; tip: string; key?: string }[]; max?: number; unit?: string; onClick?: (key: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r) => (
        <button key={r.key ?? r.label} className={cn('grid grid-cols-[minmax(0,10rem)_1fr_4rem] items-center gap-2 text-left text-xs', onClick ? 'hover:bg-surface-2' : 'cursor-default')} title={r.tip} onClick={() => r.key && onClick?.(r.key)}>
          <span className="truncate">{r.label}</span>
          <span className="relative h-3 rounded bg-surface-2">
            {r.secondary !== undefined && r.secondary !== null && <span className="absolute inset-y-0 left-0 rounded bg-primary/25" style={{ width: `${Math.min(100, (r.secondary / max) * 100)}%` }} />}
            <span className="absolute inset-y-0 left-0 rounded bg-primary" style={{ width: `${Math.min(100, ((r.value ?? 0) / max) * 100)}%` }} />
          </span>
          <span className="text-right tabular-nums">{r.value === null ? '—' : `${Math.round(r.value * 10) / 10}${unit}`}</span>
        </button>
      ))}
    </div>
  );
}

/** Vertical columns; optional outlined comparison (e.g. planned) — fill vs outline, not colour alone. */
export function Columns({ data, height = 150, format = (v: number) => String(v) }: { data: { label: string; value: number; compare?: number; tip: string }[]; height?: number; format?: (v: number) => string }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.value, d.compare ?? 0]));
  return (
    <div className="flex items-end gap-1 overflow-x-auto" style={{ height: height + 28 }}>
      {data.map((d) => (
        <div key={d.label} className="group relative flex min-w-6 flex-1 flex-col items-center justify-end" style={{ height: height + 28 }} title={d.tip}>
          <div className="relative w-full" style={{ height }}>
            {d.compare !== undefined && <div className="absolute bottom-0 left-0 right-0 rounded-t border-2 border-dashed border-ink-muted/60" style={{ height: `${(d.compare / max) * 100}%` }} />}
            <div className="absolute bottom-0 left-[20%] right-[20%] rounded-t bg-primary group-hover:brightness-110" style={{ height: `${(d.value / max) * 100}%` }} />
          </div>
          <span className="mt-1 w-full truncate text-center text-[10px] text-ink-muted">{d.label}</span>
          <span className="pointer-events-none absolute -top-1 hidden rounded bg-ink px-1.5 py-0.5 text-[10px] text-surface group-hover:block">{format(d.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Line on a fixed 0–100 scale with point tooltips (one series per chart). */
export function Line100({ points, height = 140, onPoint, connect = true }: { points: { x: string; y: number | null; tip: string; href?: string; shape?: 'circle' | 'square' }[]; height?: number; onPoint?: (i: number) => void; connect?: boolean }) {
  const w = 600;
  const pad = 24;
  const xs = (i: number) => (points.length <= 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (points.length - 1));
  const ys = (v: number) => height - 16 - (v / 100) * (height - 32);
  const valid = points.map((p, i) => ({ ...p, i })).filter((p) => p.y !== null);
  const path = valid.map((p, k) => `${k ? 'L' : 'M'}${xs(p.i)},${ys(p.y!)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full" role="img" aria-label="trend">
      {[0, 50, 100].map((g) => <g key={g}><line x1={pad} x2={w - pad} y1={ys(g)} y2={ys(g)} className="stroke-line" strokeWidth="1" /><text x={2} y={ys(g) + 3} className="fill-ink-muted text-[9px]">{g}</text></g>)}
      {connect && valid.length > 1 && <path d={path} fill="none" className="stroke-primary" strokeWidth="2" />}
      {valid.map((p) => (
        <g key={p.i} onClick={() => onPoint?.(p.i)} className={onPoint ? 'cursor-pointer' : ''}>
          <circle cx={xs(p.i)} cy={ys(p.y!)} r="10" fill="transparent" />
          {p.shape === 'square'
            ? <rect x={xs(p.i) - 4.5} y={ys(p.y!) - 4.5} width="9" height="9" rx="1.5" className="fill-surface stroke-primary" strokeWidth="2.5"><title>{p.tip}</title></rect>
            : <circle cx={xs(p.i)} cy={ys(p.y!)} r="4.5" className="fill-primary stroke-surface" strokeWidth="2"><title>{p.tip}</title></circle>}
        </g>
      ))}
      {points.length > 0 && <><text x={xs(0)} y={height - 2} textAnchor="start" className="fill-ink-muted text-[9px]">{points[0]!.x}</text><text x={xs(points.length - 1)} y={height - 2} textAnchor="end" className="fill-ink-muted text-[9px]">{points.at(-1)!.x}</text></>}
    </svg>
  );
}

/** Cell grid on one sequential hue (opacity steps), with a legend. */
export function HeatCell({ value, max, tip, label }: { value: number | null; max: number; tip: string; label?: string }) {
  const t = value === null ? 0 : Math.max(0.08, Math.min(1, value / max));
  return (
    <div title={tip} className={cn('flex h-6 items-center justify-center rounded-sm text-[9px]', value === null ? 'bg-surface-2' : '')} style={value === null ? undefined : { backgroundColor: `color-mix(in srgb, var(--color-primary) ${Math.round(t * 100)}%, var(--color-surface))` }}>
      {label}
    </div>
  );
}

export function HeatLegend({ low, high }: { low: string; high: string }) {
  return (
    <div className="flex items-center gap-1 text-[10px] text-ink-muted">
      {low}
      {[0.1, 0.3, 0.5, 0.75, 1].map((t) => <span key={t} className="h-3 w-4 rounded-sm" style={{ backgroundColor: `color-mix(in srgb, var(--color-primary) ${t * 100}%, var(--color-surface))` }} />)}
      {high}
    </div>
  );
}
