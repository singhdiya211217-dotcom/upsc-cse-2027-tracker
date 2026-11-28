/** Prelims Practice → Question bank: every question you attempted, its history, mistakes and re-attempts. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { CONFIDENCE_LABEL, DIFFICULTY_LABEL, MISTAKE_LABEL, OPTIONS, SOURCE_LABEL } from '../../lib/practice';
import { fmtDay } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

const tone = (r: string | null) => (r === 'CORRECT' ? 'success' : r === 'INCORRECT' ? 'warning' : 'muted') as 'success' | 'warning' | 'muted';

function QuestionDetail({ id }: { id: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.practice.question.queryOptions({ id }));
  const add = useMutation(trpc.practice.addAttempt.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [ans, setAns] = useState('');
  const [res, setRes] = useState('');
  const [mistake, setMistake] = useState('');
  const [reveal, setReveal] = useState(false);
  if (!q.data) return <Spinner />;
  const d = q.data;
  return (
    <div className="mt-2 rounded-theme bg-surface-2 p-3 text-sm">
      {d.text ? <p className="whitespace-pre-wrap">{d.text}</p> : <p className="text-ink-muted">No question text saved.</p>}
      {d.options && <ol className="mt-1 list-[upper-alpha] pl-6">{d.options.map((o, i) => <li key={i} className={cn(reveal && d.correctOption === OPTIONS[i] && 'font-semibold text-success')}>{o}</li>)}</ol>}
      {d.correctOption && (reveal ? <p className="mt-1">Answer: <strong>{d.correctOption}</strong>{d.explanation ? ` — ${d.explanation}` : ''}</p> : <button className="mt-1 text-xs underline" onClick={() => setReveal(true)}>show answer</button>)}
      <table className="mt-2 w-full max-w-xl text-xs">
        <thead className="text-left uppercase tracking-wide text-ink-muted"><tr><th>Date</th><th>Answer</th><th>Result</th><th>Mistake</th><th>Confidence</th><th>From</th></tr></thead>
        <tbody>{d.attempts.map((a) => <tr key={a.id} className="border-t border-line/60"><td className="py-1">{fmtDay(a.on)}</td><td>{a.myAnswer ?? '—'}</td><td><Badge tone={tone(a.result)}>{a.result.toLowerCase()}</Badge></td><td>{a.mistake ? MISTAKE_LABEL[a.mistake] : ''}</td><td>{a.confidence ? CONFIDENCE_LABEL[a.confidence] : ''}</td><td>{a.setId ? <Link to={`/prelims/set/${a.setId}`} className="underline">{a.set}</Link> : 'bank'}</td></tr>)}</tbody>
      </table>
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate({ questionId: id, myAnswer: ans || null, result: (res || null) as never, mistake: (mistake || null) as never }, { onSuccess: () => { setAns(''); setRes(''); setMistake(''); setReveal(true); } }); }}>
        <span className="text-xs font-semibold">Try again:</span>
        <div className="flex gap-0.5">{OPTIONS.map((o) => <button key={o} type="button" onClick={() => setAns(ans === o ? '' : o)} className={cn('h-8 w-7 rounded border text-xs font-semibold', ans === o ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface')}>{o}</button>)}</div>
        {!d.correctOption && ans && <select aria-label="Result" className="h-8 rounded-theme border border-line bg-surface px-2 text-xs" value={res} onChange={(e) => setRes(e.target.value)}><option value="">Result…</option><option value="CORRECT">Correct</option><option value="INCORRECT">Incorrect</option></select>}
        <select aria-label="Mistake" className="h-8 rounded-theme border border-line bg-surface px-2 text-xs" value={mistake} onChange={(e) => setMistake(e.target.value)}><option value="">Mistake (if wrong)…</option>{Object.entries(MISTAKE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <Button size="sm" type="submit">{ans ? 'Save attempt' : 'Save as skipped'}</Button>
        {add.isSuccess && <span className="text-xs text-success">Saved: {add.data.result.toLowerCase()}</span>}
      </form>
      {add.isError && <Notice tone="error">{errorMessage(add.error)}</Notice>}
    </div>
  );
}

export function QuestionBank() {
  const trpc = useTRPC();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'all' | 'wrong' | 'repeated'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery(trpc.practice.questions.queryOptions({ search: search.trim().length >= 2 ? search.trim() : null, wrongOnly: mode === 'wrong', repeatedOnly: mode === 'repeated' }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Question bank" subtitle="Questions you entered one by one, with every attempt. Re-attempt mistakes here — history is kept." />
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-72" placeholder="Search text, Q no., notes or topic…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search questions" />
        {(['all', 'wrong', 'repeated'] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', mode === m ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{m === 'all' ? 'All' : m === 'wrong' ? 'Ever wrong' : 'Wrong 2+ times'}</button>)}
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : q.data.length === 0 ? (
        <Card><p className="text-sm text-ink-muted">No questions here yet. Record a practice set “question by question” to build your bank.</p></Card>
      ) : (
        <Card>
          <ul>
            {q.data.map((x) => (
              <li key={x.id} className="border-b border-line/60 py-2">
                <button className="flex w-full flex-wrap items-center gap-2 text-left text-sm" onClick={() => setOpen(open === x.id ? null : x.id)}>
                  <span className="font-semibold">{x.ref ?? 'Question'}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-muted">{x.text ?? x.topic ?? ''}</span>
                  <span className="text-xs">{x.topic} · {SOURCE_LABEL[x.source]}{x.pyqYear ? ` ${x.pyqYear}` : ''}{x.difficulty ? ` · ${DIFFICULTY_LABEL[x.difficulty]}` : ''}{x.type ? ` · ${x.type}` : ''}</span>
                  <span className="flex gap-0.5">{x.history.map((h) => <span key={h.id} title={`${h.on}: ${h.result.toLowerCase()}`} className={cn('h-2.5 w-2.5 rounded-full', h.result === 'CORRECT' ? 'bg-success' : h.result === 'INCORRECT' ? 'bg-warning' : 'bg-line')} />)}</span>
                  {x.wrong >= 2 && <Badge tone="warning">wrong ×{x.wrong}</Badge>}
                </button>
                {open === x.id && <QuestionDetail id={x.id} />}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
