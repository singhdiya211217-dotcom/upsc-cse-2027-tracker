/**
 * "How is this calculated?" — shows the formula, numerator, denominator and
 * every topic behind a coverage number (master spec §24).
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { errorMessage } from '../lib/cn';
import { fmtPct, metricText } from '../lib/format';
import { useTRPC } from '../lib/trpc';
import { Badge, Button, Card, Input, Notice, Spinner } from './ui';

export interface Scope {
  subjectKey?: string;
  rootId?: string;
  paperCode?: string;
  stage?: 'PRELIMS' | 'MAINS';
}

export function CoverageExplain({ scope, title, onClose }: { scope: Scope; title: string; onClose: () => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.coverage.queryOptions(scope));
  const [filter, setFilter] = useState<'all' | 'complete' | 'open'>('all');
  const [text, setText] = useState('');
  const rows = useMemo(
    () =>
      (q.data?.rows ?? []).filter(
        (r) => (filter === 'all' || (filter === 'complete' ? r.complete : !r.complete)) && (!text || `${r.subject} ${r.path} ${r.title}`.toLowerCase().includes(text.toLowerCase())),
      ),
    [q.data, filter, text],
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={`How ${title} is calculated`} className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <Card className="flex h-full w-full max-w-3xl flex-col gap-3 overflow-hidden rounded-none p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold">How “{title}” is calculated</h2>
            <p className="text-sm text-ink-muted">Every number below comes from your topic records.</p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Close">✕</Button>
        </div>
        {q.isPending && <Spinner />}
        {q.isError && <Notice tone="error">{errorMessage(q.error)}</Notice>}
        {q.data && (
          <>
            <div className="rounded-theme bg-surface-2 p-4 text-sm">
              <p className="font-mono text-xs">coverage = Σ(topic share × complete) ÷ Σ(topic share) × 100</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 md:grid-cols-4">
                <div><dt className="text-ink-muted">Coverage</dt><dd className="text-lg font-bold">{metricText(q.data.completion as never)}</dd></div>
                <div><dt className="text-ink-muted">Partial progress</dt><dd className="text-lg font-bold">{metricText(q.data.partial as never)}</dd></div>
                <div><dt className="text-ink-muted">Topics complete</dt><dd className="text-lg font-bold">{q.data.completeCount} / {q.data.leafCount}</dd></div>
                <div><dt className="text-ink-muted">Numerator ÷ denominator</dt><dd className="font-semibold">{fmtPct(q.data.completeShare * 100, 2)} ÷ 100% of weight</dd></div>
              </dl>
              <ul className="mt-3 list-disc space-y-0.5 pl-5 text-xs text-ink-muted">
                <li>A topic is complete when every applicable mandatory checklist item is ticked, or you overrode it with a reason.</li>
                <li>Each topic's share comes from the weights (by default every topic counts equally). Shares add up to 100%.</li>
                <li>Linked GS ↔ History Optional topics count once, complete when either is complete.</li>
                <li>Progress bars show partial progress: the share of mandatory items ticked, averaged over topics. It never changes coverage.</li>
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'complete', 'open'] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-xs font-semibold ${filter === f ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted'}`}>
                  {f === 'all' ? `All (${q.data.rows.length})` : f === 'complete' ? `Complete (${q.data.completeCount})` : `Not complete (${q.data.leafCount - q.data.completeCount})`}
                </button>
              ))}
              <Input className="ml-auto h-8 max-w-xs" placeholder="Search topics" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search topics" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-theme border border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs uppercase tracking-wide text-ink-muted">
                  <tr><th className="p-2">Topic</th><th className="p-2 text-right">Share</th><th className="p-2 text-right">Checklist</th><th className="p-2">State</th></tr>
                </thead>
                <tbody>
                  {rows.slice(0, 1500).map((r) => (
                    <tr key={r.id} className="border-t border-line align-top">
                      <td className="p-2">
                        <p>{r.title}</p>
                        <p className="text-xs text-ink-muted">{r.subject}{r.path ? ` › ${r.path}` : ''}</p>
                        {r.linked.length > 0 && <p className="text-xs text-ink-muted">Linked with: {r.linked.join(', ')}</p>}
                      </td>
                      <td className="p-2 text-right tabular-nums">{fmtPct(r.sharePct, 3)}</td>
                      <td className="p-2 text-right tabular-nums">{r.fractionPct === null ? '—' : fmtPct(r.fractionPct, 0)}</td>
                      <td className="p-2">{r.complete ? <Badge tone="success">Complete</Badge> : <Badge>Not yet</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 1500 && <p className="p-2 text-xs text-ink-muted">Showing the first 1,500 of {rows.length}. Use search to narrow down.</p>}
              {rows.length === 0 && <p className="p-4 text-sm text-ink-muted">No topics match.</p>}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
