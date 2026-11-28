/** Syllabus → Weights: how much each subject counts in overall coverage (D-046). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Card, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { fmtPct, metricText } from '../../lib/format';
import { useTRPC } from '../../lib/trpc';

export function Weights() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const o = useQuery(trpc.editor.overview.queryOptions());
  const set = useMutation(trpc.editor.setWeight.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.editor.pathKey() }) }));
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    if (o.data) setDraft(Object.fromEntries(o.data.subjects.map((s) => [s.key, s.weight === null ? '' : String(s.weight)])));
  }, [o.data]);
  if (o.isPending) return <Spinner />;
  if (o.isError) return <Notice tone="error">{errorMessage(o.error)}</Notice>;

  const subjects = o.data.subjects.filter((s) => s.leafCount > 0);
  const eff = (s: (typeof subjects)[number]) => (s.weight === null ? s.leafCount : s.weight);
  const total = subjects.reduce((a, s) => a + eff(s), 0);

  return (
    <div>
      <PageHeader title="Weights" subtitle="By default every topic counts equally, so a subject's weight is its number of topics. Set your own numbers to change that; weights are compared only with their siblings." />
      {set.isError && <Notice tone="error">{errorMessage(set.error)}</Notice>}
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="p-3">Subject</th><th className="p-3 text-right">Topics</th><th className="p-3">Weight</th><th className="p-3 text-right">Share of overall</th><th className="p-3 text-right">Coverage</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((s) => (
              <tr key={s.key} className="border-b border-line/60">
                <td className="p-3 font-semibold">{s.name}</td>
                <td className="p-3 text-right tabular-nums">{s.leafCount}</td>
                <td className="p-3">
                  <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const v = draft[s.key]?.trim() ?? ''; set.mutate({ target: 'subject', id: s.key, weight: v === '' ? null : Number(v) }); }}>
                    <Input className="h-8 w-24" type="number" min="0" step="any" placeholder={`${s.leafCount} (default)`} value={draft[s.key] ?? ''} onChange={(e) => setDraft({ ...draft, [s.key]: e.target.value })} aria-label={`Weight for ${s.name}`} />
                    <Button size="sm" variant="secondary" type="submit">Set</Button>
                    {s.weight !== null && <Button size="sm" variant="ghost" type="button" onClick={() => set.mutate({ target: 'subject', id: s.key, weight: null })}>Default</Button>}
                  </form>
                </td>
                <td className="p-3 text-right tabular-nums">{total ? fmtPct((eff(s) / total) * 100) : '—'}</td>
                <td className="p-3 text-right">{metricText(s.completion as never)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {subjects.length === 0 && <p className="p-4 text-sm text-ink-muted">No topics yet. Finalise the syllabus import first.</p>}
      </Card>
      <p className="mt-3 text-xs text-ink-muted">Chapter and topic weights are set from the topic panel in Syllabus tree. No official UPSC importance values are assumed.</p>
    </div>
  );
}
