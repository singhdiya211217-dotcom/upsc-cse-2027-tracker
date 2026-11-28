/** Settings → Prelims: marking schemes (D-076), weak-topic rule (D-078), question types (D-081). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { fmtMarks } from '../../lib/practice';
import { useTRPC } from '../../lib/trpc';

type S = { id?: string; name: string; plus: number; minus: number; blank: number; questionCount: number | null; maxMarks: number | null; qualifyingPercent: number | null };

function SchemeForm({ s, onDone }: { s?: S; onDone: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v * 10000) / 10000));
  const [f, setF] = useState({ name: s?.name ?? '', plus: str(s?.plus), minus: str(s?.minus), blank: str(s?.blank ?? 0), questionCount: str(s?.questionCount), maxMarks: str(s?.maxMarks), qualifyingPercent: str(s?.qualifyingPercent) });
  const save = useMutation(trpc.practice.saveScheme.mutationOptions({ onSuccess: () => { void qc.invalidateQueries(); onDone(); } }));
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  // Keep the exact value (e.g. 2/3) when the rounded number was not changed.
  const exact = (v: string, orig: number | undefined) => (orig !== undefined && str(orig) === v ? orig : Number(v));
  return (
    <form className="flex flex-wrap items-end gap-2 rounded-theme bg-surface-2 p-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ id: s?.id, name: f.name, plus: exact(f.plus, s?.plus), minus: exact(f.minus, s?.minus), blank: Number(f.blank || 0), questionCount: num(f.questionCount), maxMarks: num(f.maxMarks), qualifyingPercent: num(f.qualifyingPercent) }); }}>
      <Field label="Name" htmlFor="sc-n"><Input id="sc-n" className="w-44" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      {([['plus', '+ correct'], ['minus', '− wrong'], ['blank', 'unanswered'], ['questionCount', 'questions'], ['maxMarks', 'max marks'], ['qualifyingPercent', 'qualifying %']] as const).map(([k, l]) => (
        <Field key={k} label={l} htmlFor={`sc-${k}`}><Input id={`sc-${k}`} className="w-24" type="number" step="any" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
      ))}
      <Button size="sm" type="submit">Save</Button>
      <Button size="sm" variant="ghost" type="button" onClick={onDone}>Cancel</Button>
      {save.isError && <div className="w-full"><Notice tone="error">{errorMessage(save.error)}</Notice></div>}
    </form>
  );
}

export function PrelimsSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const schemes = useQuery(trpc.practice.schemes.queryOptions());
  const types = useQuery(trpc.practice.questionTypes.queryOptions());
  const s = useQuery(trpc.settings.get.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const del = useMutation(trpc.practice.deleteScheme.mutationOptions(inv));
  const addType = useMutation(trpc.practice.addQuestionType.mutationOptions(inv));
  const rules = useMutation(trpc.practice.setRules.mutationOptions(inv));
  const [editing, setEditing] = useState<string | null>(null);
  const [newType, setNewType] = useState('');
  const [r, setR] = useState({ t: '', m: '' });
  useEffect(() => { const x = s.data?.mcqRules; if (x) setR({ t: String(x.mcqWeakThreshold), m: String(x.mcqWeakMinAttempts) }); }, [s.data?.mcqRules]);
  if (schemes.isPending) return <Spinner />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Prelims" subtitle="Marking schemes, the weak-topic rule and question types." />
      <Card>
        <CardTitle>Marking schemes</CardTitle>
        <p className="text-xs text-ink-muted">Every test stores the values it was scored with, so editing a scheme never changes old results.</p>
        {del.isError && <Notice tone="error">{errorMessage(del.error)}</Notice>}
        <ul className="mt-2 flex flex-col gap-2">
          {schemes.data?.map((x) => (
            <li key={x.id}>
              {editing === x.id ? <SchemeForm s={x} onDone={() => setEditing(null)} /> : (
                <div className="flex flex-wrap items-center gap-3 border-b border-line/60 py-2 text-sm">
                  <span className="w-40 font-semibold">{x.name}</span>
                  {x.isSystem && <Badge tone="accent">UPSC</Badge>}
                  <span className="tabular-nums">+{fmtMarks(x.plus)} / −{fmtMarks(x.minus)} / {fmtMarks(x.blank)} blank</span>
                  <span className="text-xs text-ink-muted">{x.questionCount ? `${x.questionCount} Qs` : ''}{x.maxMarks ? ` · ${x.maxMarks} marks` : ''}{x.qualifyingPercent ? ` · qualifying ${x.qualifyingPercent}%` : ''} · used by {x.sets} sets</span>
                  <span className="ml-auto flex gap-3 text-xs"><button className="underline" onClick={() => setEditing(x.id)}>edit</button>{!x.isSystem && <button className="text-ink-muted underline" onClick={() => del.mutate({ id: x.id })}>delete</button>}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3">{editing === 'new' ? <SchemeForm onDone={() => setEditing(null)} /> : <Button size="sm" variant="secondary" onClick={() => setEditing('new')}>Add scheme (e.g. your coaching series)</Button>}</div>
      </Card>
      <Card>
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); rules.mutate({ mcqWeakThreshold: Number(r.t), mcqWeakMinAttempts: Number(r.m) }); }}>
          <CardTitle className="w-full">Weak topic rule</CardTitle>
          <Field label="Accuracy below (%)" htmlFor="wt"><Input id="wt" className="w-24" type="number" min="1" max="100" value={r.t} onChange={(e) => setR({ ...r, t: e.target.value })} /></Field>
          <Field label="With at least (attempted questions)" htmlFor="wm"><Input id="wm" className="w-24" type="number" min="1" value={r.m} onChange={(e) => setR({ ...r, m: e.target.value })} /></Field>
          <Button type="submit" size="sm">Save rule</Button>
          {rules.isError && <Notice tone="error">{errorMessage(rules.error)}</Notice>}
          {rules.isSuccess && <span className="text-sm text-success">Saved.</span>}
        </form>
      </Card>
      <Card>
        <CardTitle>Question types</CardTitle>
        <p className="mt-1 text-sm">{types.data?.map((t) => t.name).join(' · ')}</p>
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); addType.mutate({ name: newType }, { onSuccess: () => setNewType('') }); }}>
          <Input className="w-64" placeholder="New type" value={newType} onChange={(e) => setNewType(e.target.value)} aria-label="New question type" />
          <Button size="sm" variant="secondary" type="submit">Add</Button>
        </form>
        {addType.isError && <Notice tone="error">{errorMessage(addType.error)}</Notice>}
      </Card>
    </div>
  );
}
