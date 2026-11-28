/** Settings → Revision: interval sets (D-064), subject sets, and the miss / poor / weak rules (D-069, D-070). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const parseSteps = (s: string) => s.split(/[\s,\-→]+/).filter(Boolean).map(Number);

function SetEditor({ set, onDone }: { set?: { id: string; name: string; steps: number[]; isDefault: boolean }; onDone: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [name, setName] = useState(set?.name ?? '');
  const [steps, setSteps] = useState(set?.steps.join(', ') ?? '');
  const [isDefault, setDefault] = useState(set?.isDefault ?? false);
  const save = useMutation(trpc.revision.saveIntervalSet.mutationOptions({ onSuccess: () => { qc.invalidateQueries(); onDone(); } }));
  return (
    <form className="flex flex-wrap items-end gap-2 rounded-theme bg-surface-2 p-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: set?.id, name, steps: parseSteps(steps), isDefault }); }}>
      <Field label="Name" htmlFor={`n-${set?.id ?? 'new'}`}><Input id={`n-${set?.id ?? 'new'}`} value={name} onChange={(e) => setName(e.target.value)} className="w-40" /></Field>
      <Field label="Days between revisions" htmlFor={`s-${set?.id ?? 'new'}`} hint="e.g. 1, 3, 7, 15, 30, 60"><Input id={`s-${set?.id ?? 'new'}`} value={steps} onChange={(e) => setSteps(e.target.value)} className="w-64" /></Field>
      <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" checked={isDefault} onChange={(e) => setDefault(e.target.checked)} disabled={set?.isDefault} /> default</label>
      <Button type="submit" size="sm">Save</Button>
      <Button type="button" size="sm" variant="ghost" onClick={onDone}>Cancel</Button>
      {save.isError && <div className="w-full"><Notice tone="error">{errorMessage(save.error)}</Notice></div>}
    </form>
  );
}

export function RevisionSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.revision.intervalSets.queryOptions());
  const s = useQuery(trpc.settings.get.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const del = useMutation(trpc.revision.deleteIntervalSet.mutationOptions(inv));
  const subj = useMutation(trpc.revision.setSubjectIntervalSet.mutationOptions(inv));
  const rules = useMutation(trpc.revision.setRules.mutationOptions(inv));
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState({ grace: '', never: false, threshold: '', streak: '' });
  useEffect(() => {
    const r = s.data?.revisionRules;
    if (r) setF({ grace: r.revisionGraceDays === null ? '3' : String(r.revisionGraceDays), never: r.revisionGraceDays === null, threshold: String(r.poorScoreThreshold), streak: String(r.weakStreak) });
  }, [s.data?.revisionRules]);
  if (q.isPending || s.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const err = [del, subj].find((m) => m.isError);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Revision" subtitle="Your own intervals and rules. Nothing here is an official UPSC value." />
      <Card>
        <CardTitle>Interval sets</CardTitle>
        <p className="text-xs text-ink-muted">Days from one revision to the next. After the last step, the last gap repeats. A track uses its own set, else its subject’s, else the default.</p>
        {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
        <ul className="mt-2 flex flex-col gap-2">
          {q.data.sets.map((set) => (
            <li key={set.id}>
              {editing === set.id ? <SetEditor set={set} onDone={() => setEditing(null)} /> : (
                <div className="flex items-center gap-3 border-b border-line/60 py-2 text-sm">
                  <span className="w-40 font-semibold">{set.name}</span>
                  {set.isDefault && <Badge tone="accent">default</Badge>}
                  <span className="tabular-nums">{set.steps.join(' → ')} days</span>
                  <span className="text-xs text-ink-muted" title="Tracks and subjects that chose this set directly; everything else uses the default">chosen by {set.tracks} tracks · {set.subjects} subjects</span>
                  <span className="ml-auto flex gap-3 text-xs">
                    <button className="underline" onClick={() => setEditing(set.id)}>edit</button>
                    {!set.isDefault && <button className="text-ink-muted underline" onClick={() => del.mutate({ id: set.id })}>delete</button>}
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3">{editing === 'new' ? <SetEditor onDone={() => setEditing(null)} /> : <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>Add interval set</Button>}</div>
      </Card>

      <Card>
        <CardTitle>Set per subject</CardTitle>
        <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
          {q.data.subjects.map((sub) => (
            <label key={sub.id} className="flex items-center justify-between gap-2 border-b border-line/60 py-1.5 text-sm">
              {sub.name}
              <select aria-label={`Interval set for ${sub.name}`} value={sub.intervalSetId ?? ''} onChange={(e) => subj.mutate({ subjectId: sub.id, intervalSetId: e.target.value || null })} className="h-8 rounded-theme border border-line bg-surface px-2 text-xs">
                <option value="">Default</option>
                {q.data.sets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      </Card>

      <Card>
        <form className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); rules.mutate({ revisionGraceDays: f.never ? null : Number(f.grace), poorScoreThreshold: Number(f.threshold), weakStreak: Number(f.streak) }); }}>
          <CardTitle>Rules</CardTitle>
          <div className="flex items-end gap-3">
            <Field label="Mark a revision missed after (overdue days)" htmlFor="grace" hint="The missed record is kept and the same step is proposed for today."><Input id="grace" type="number" min="0" max="60" value={f.grace} onChange={(e) => setF({ ...f, grace: e.target.value })} disabled={f.never} className="w-28" /></Field>
            <label className="flex h-10 items-center gap-1 text-sm"><input type="checkbox" checked={f.never} onChange={(e) => setF({ ...f, never: e.target.checked })} /> never automatically</label>
          </div>
          <Field label="A result is poor below (%)" htmlFor="thr" hint="Poor → repeat the same step. A 1–5 rating of 1 or 2 (0% / 25%) is poor at 60%."><Input id="thr" type="number" min="1" max="100" value={f.threshold} onChange={(e) => setF({ ...f, threshold: e.target.value })} className="w-28" /></Field>
          <Field label="Repeatedly weak after (poor results in a row)" htmlFor="streak"><Input id="streak" type="number" min="1" max="10" value={f.streak} onChange={(e) => setF({ ...f, streak: e.target.value })} className="w-28" /></Field>
          {rules.isError && <Notice tone="error">{errorMessage(rules.error)}</Notice>}
          {rules.isSuccess && <p className="text-sm text-success" role="status">Saved.</p>}
          <div><Button type="submit">Save rules</Button></div>
        </form>
      </Card>
    </div>
  );
}
