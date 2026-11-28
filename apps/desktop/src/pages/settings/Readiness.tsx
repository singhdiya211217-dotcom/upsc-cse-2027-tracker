/** Settings → Readiness: component weights and minimum evidence (D-101, D-103). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Card, CardTitle, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

type Stage = 'PRELIMS' | 'MAINS' | 'INTERVIEW';
const STAGES: Stage[] = ['PRELIMS', 'MAINS', 'INTERVIEW'];
const LABEL = { PRELIMS: 'Prelims', MAINS: 'Mains', INTERVIEW: 'Interview' };

export function ReadinessSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.analytics.config.queryOptions());
  const save = useMutation(trpc.analytics.setConfig.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [w, setW] = useState<Record<string, Record<string, string>>>({});
  const [m, setM] = useState<Record<string, string>>({});
  const load = (weights: Record<string, Record<string, number>>, minimums: Record<string, number>) => {
    setW(Object.fromEntries(Object.entries(weights).map(([s, x]) => [s, Object.fromEntries(Object.entries(x).map(([k, v]) => [k, String(v)]))])));
    setM(Object.fromEntries(Object.entries(minimums).map(([k, v]) => [k, String(v)])));
  };
  useEffect(() => { if (q.data) load(q.data.weights, q.data.minimums); }, [q.data]);
  if (q.isPending || !Object.keys(w).length) return <Spinner />;
  const cfg = q.data!;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Readiness" subtitle="Weights are normalised within each stage. The defaults are a suggestion, not an official UPSC weighting. A component counts only once it has at least its minimum evidence." />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved — scores use the new settings now.</Notice>}
      {STAGES.map((s) => {
        const sum = cfg.components[s].reduce((a, c) => a + (Number(w[s]?.[c.key]) || 0), 0);
        return (
          <Card key={s}>
            <CardTitle>{LABEL[s]}</CardTitle>
            <table className="mt-2 w-full max-w-2xl text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Component</th><th>Weight</th><th>Share</th><th>Minimum evidence</th></tr></thead>
              <tbody>{cfg.components[s].map((c) => (
                <tr key={c.key} className="border-t border-line/60">
                  <td className="py-1.5">{c.label}</td>
                  <td><Input aria-label={`${LABEL[s]} ${c.label} weight`} className="h-8 w-20" type="number" min="0" max="100" value={w[s]?.[c.key] ?? ''} onChange={(e) => setW({ ...w, [s]: { ...w[s], [c.key]: e.target.value } })} /></td>
                  <td className="tabular-nums text-xs text-ink-muted">{sum ? `${Math.round(((Number(w[s]?.[c.key]) || 0) / sum) * 100)}%` : '—'}</td>
                  <td><Input aria-label={`${LABEL[s]} ${c.label} minimum`} className="h-8 w-24" type="number" min="0" value={m[`${s}.${c.key}`] ?? ''} onChange={(e) => setM({ ...m, [`${s}.${c.key}`]: e.target.value })} /></td>
                </tr>
              ))}</tbody>
            </table>
          </Card>
        );
      })}
      <div className="flex gap-2">
        <Button onClick={() => save.mutate({ weights: Object.fromEntries(Object.entries(w).map(([s, x]) => [s, Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Number(v) || 0]))])), minimums: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(Number(v) || 0)])) })}>Save</Button>
        <Button variant="ghost" onClick={() => load(cfg.defaults.weights, cfg.defaults.minimums)}>Restore defaults (then Save)</Button>
      </div>
    </div>
  );
}
