/** Mains Answer Writing → Answers, Test papers (list + editor) and Improvement actions. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Illustration } from '../../components/illustrations';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { PAPER_SHORT } from '../../lib/format';
import { EVALUATOR_LABEL, fmtNum, fmtPctN, PAPER_KIND_LABEL } from '../../lib/mains';
import { SOURCE_LABEL } from '../../lib/practice';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';

type Ans = { id: string; date: string; paper: string | null; topic: string | null; question: string; directive: string | null; marks: number | null; maxMarks: number; percent: number | null; evaluator: string | null; minutes: number | null; selfAverage: number | null; mainsPaper: string | null; mainsPaperId: string | null; attachmentPath: string | null; essaySection: string | null };

export function AnswerTable({ rows, showPaper = true }: { rows: Ans[]; showPaper?: boolean }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Date</th>{showPaper && <th>Paper</th>}<th>Question</th><th>Topic</th><th>Marks</th><th>%</th><th>By</th><th>Self</th><th>Time</th></tr></thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id} className="border-t border-line/60 align-top">
            <td className="py-1.5 tabular-nums">{fmtDay(a.date)}</td>
            {showPaper && <td className="text-xs">{a.paper ? PAPER_SHORT[a.paper] ?? a.paper : '—'}{a.mainsPaper ? <Link to={`/mains/paper/${a.mainsPaperId}`} className="block text-[11px] text-ink-muted underline">{a.mainsPaper}</Link> : null}</td>}
            <td className="max-w-md"><Link to={`/mains/answer/${a.id}`} className="line-clamp-2 font-semibold hover:underline">{a.essaySection ? `Essay ${a.essaySection}: ` : ''}{a.question}</Link>{a.directive && <Badge className="mt-0.5">{a.directive}</Badge>}{a.attachmentPath && <span className="ml-1 text-xs" title="Copy linked">📎</span>}</td>
            <td className="text-xs">{a.topic ?? '—'}</td>
            <td className="tabular-nums">{a.marks === null ? '—' : `${fmtNum(a.marks)}/${fmtNum(a.maxMarks)}`}</td>
            <td className="font-semibold tabular-nums">{fmtPctN(a.percent)}</td>
            <td className="text-xs">{a.marks === null ? '' : EVALUATOR_LABEL[a.evaluator ?? 'none']}</td>
            <td className="tabular-nums">{a.selfAverage === null ? '—' : `${a.selfAverage.toFixed(1)}/5`}</td>
            <td className="tabular-nums">{a.minutes ? `${a.minutes} min` : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AnswersPage() {
  const trpc = useTRPC();
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const [paperId, setPaperId] = useState('');
  const [search, setSearch] = useState('');
  const q = useQuery(trpc.mains.answers.queryOptions({ paperId: paperId || null, search: search.trim().length >= 2 ? search.trim() : null }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Answers" subtitle="Every answer and essay you wrote, with marks normalised to % of maximum." actions={<Link to="/mains/answer/new"><Button size="sm">Record an answer</Button></Link>} />
      <div className="flex flex-wrap gap-2">
        <select aria-label="Paper" className={sel} value={paperId} onChange={(e) => setPaperId(e.target.value)}><option value="">All papers</option>{(papers.data ?? []).filter((p) => p.code.startsWith('MAINS')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <Input className="h-9 w-72" placeholder="Search question or topic…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search answers" />
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : q.data.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-8 text-center">
          <Illustration name="PeacockFeather" size={64} />
          <p className="font-semibold">No answers yet</p>
          <p className="max-w-md text-sm text-ink-muted">Record an answer you wrote — type it or link a scan of your handwritten copy — and rate it on the nine dimensions.</p>
        </Card>
      ) : <Card><AnswerTable rows={q.data} /></Card>}
    </div>
  );
}

export function PapersPage() {
  const trpc = useTRPC();
  const { today } = useToday();
  const q = useQuery(trpc.mains.papers.queryOptions({}));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const scheduled = q.data.filter((p) => p.status === 'SCHEDULED').sort((a, b) => a.date.localeCompare(b.date));
  const done = q.data.filter((p) => p.status === 'DONE');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Test papers" subtitle="Sectional, full-length and essay papers — marks as the sum of answers or a total." actions={<div className="flex gap-2"><Link to="/mains/paper/new?schedule=1"><Button size="sm" variant="secondary">Schedule a paper</Button></Link><Link to="/mains/paper/new"><Button size="sm">Record a paper</Button></Link></div>} />
      {scheduled.length > 0 && (
        <Card>
          <CardTitle>Upcoming & not yet recorded</CardTitle>
          <ul className="mt-1">{scheduled.map((p) => <li key={p.id} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm"><span className="w-28 tabular-nums">{fmtDay(p.date)}</span><span className="flex-1 font-semibold">{p.name}</span><Badge>{PAPER_KIND_LABEL[p.kind]}</Badge>{p.date < today && <Badge tone="warning">date passed</Badge>}<Link to={`/mains/paper/${p.id}`}><Button size="sm" variant="secondary">Record</Button></Link></li>)}</ul>
        </Card>
      )}
      {done.length === 0 ? <Card><p className="text-sm text-ink-muted">No papers recorded yet.</p></Card> : (
        <Card>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Date</th><th>Name</th><th>Paper</th><th>Attempted</th><th>Marks</th><th>% of paper</th><th>% of answered</th><th>By</th></tr></thead>
            <tbody>{done.map((p) => (
              <tr key={p.id} className="border-t border-line/60 tabular-nums">
                <td className="py-1.5">{fmtDay(p.date)}</td>
                <td><Link to={`/mains/paper/${p.id}`} className="font-semibold hover:underline">{p.name}</Link> <Badge>{PAPER_KIND_LABEL[p.kind]}</Badge></td>
                <td className="text-xs">{p.paper ? PAPER_SHORT[p.paper] ?? p.paper : '—'}</td>
                <td>{p.questionsAttempted ?? (p.byAnswer ? p.answers : '—')}{p.questionsTotal ? `/${p.questionsTotal}` : ''}</td>
                <td>{p.marks === null ? '—' : `${fmtNum(p.marks)}${p.maxMarks ? ` / ${fmtNum(p.maxMarks)}` : ''}`}</td>
                <td className="font-semibold">{fmtPctN(p.ofPaper)}</td>
                <td>{fmtPctN(p.ofAnswered)}</td>
                <td className="text-xs">{p.evaluator ? EVALUATOR_LABEL[p.evaluator] : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export function PaperEditorRoute() {
  const { pathname, search } = useLocation();
  return <PaperEditor key={pathname + search} />;
}

function PaperEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const existing = useQuery({ ...trpc.mains.paper.queryOptions({ id }), enabled: !isNew });
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const save = useMutation(trpc.mains.savePaper.mutationOptions());
  const del = useMutation(trpc.mains.deletePaper.mutationOptions());
  const [f, setF] = useState({ kind: 'SECTIONAL', name: '', date: today, paperId: '', status: params.get('schedule') ? 'SCHEDULED' : 'DONE', byAnswer: true, questionsTotal: '', questionsAttempted: '', minutesAllowed: '', minutesTaken: '', alreadyTimed: false, totalMarks: '', maxMarks: '250', evaluator: 'COACHING', source: 'COACHING', sourceDetail: '', notes: '' });
  useEffect(() => {
    const p = existing.data;
    if (!p) return;
    const s = (v: number | null) => (v === null ? '' : String(v));
    setF({ kind: p.kind, name: p.name, date: p.date, paperId: p.paperId ?? '', status: 'DONE', byAnswer: p.byAnswer, questionsTotal: s(p.questionsTotal), questionsAttempted: s(p.questionsAttempted), minutesAllowed: s(p.minutesAllowed), minutesTaken: s(p.minutesTaken), alreadyTimed: !!p.minutesTaken && !p.sessionId, totalMarks: s(p.totalMarks), maxMarks: s(p.maxMarks), evaluator: p.evaluator ?? 'COACHING', source: p.source, sourceDetail: p.sourceDetail ?? '', notes: p.notes ?? '' });
  }, [existing.data]);
  if (!isNew && existing.isPending) return <Spinner />;
  if (!isNew && existing.isError) return <Notice tone="error">{errorMessage(existing.error)}</Notice>;
  const p = existing.data;
  const scheduled = isNew ? f.status === 'SCHEDULED' : p?.status === 'SCHEDULED';
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const submit = (status = f.status) => save.mutate(
    { id: isNew ? null : id, kind: f.kind as never, name: f.name, date: f.date, paperId: f.paperId || null, status: status as never, byAnswer: f.byAnswer, questionsTotal: num(f.questionsTotal), questionsAttempted: num(f.questionsAttempted), minutesAllowed: num(f.minutesAllowed), minutesTaken: num(f.minutesTaken), alreadyTimed: f.alreadyTimed, totalMarks: num(f.totalMarks), maxMarks: num(f.maxMarks), evaluator: f.evaluator as never, source: f.source as never, sourceDetail: f.sourceDetail || null, notes: f.notes || null },
    { onSuccess: (r) => { void qc.invalidateQueries(); if (isNew) nav(`/mains/paper/${r.id}`, { replace: true }); } },
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={isNew ? (scheduled ? 'Schedule a paper' : 'Record a paper') : p!.name} subtitle="Marks are the sum of the answers you add, or the total from your evaluated copy." actions={<Link to="/mains/tests" className="text-sm font-semibold text-primary underline">Back</Link>} />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {p && p.status === 'DONE' && (
        <Card className="border-primary/30">
          <div className="flex flex-wrap items-baseline gap-4 text-sm">
            <CardTitle>Result</CardTitle>
            <span>Marks <strong>{p.marks === null ? '—' : fmtNum(p.marks)}</strong>{p.maxMarks ? ` / ${fmtNum(p.maxMarks)}` : ''}</span>
            <span>% of paper <strong>{fmtPctN(p.ofPaper)}</strong></span>
            {p.byAnswer && <span>% of answered <strong>{fmtPctN(p.ofAnswered)}</strong> ({fmtNum(p.marks)} ÷ {fmtNum(p.answeredMax)})</span>}
            {p.unmarked > 0 && <Badge tone="warning">{p.unmarked} answer(s) not marked</Badge>}
            {p.sessionId && <span className="text-xs text-ink-muted">{p.minutesTaken} min in study hours</span>}
          </div>
        </Card>
      )}
      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Name" htmlFor="p-name"><Input id="p-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Test series · GS-II full 3" /></Field>
          <Field label="Date" htmlFor="p-date"><Input id="p-date" type="date" value={f.date} max={scheduled ? undefined : today} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Kind" htmlFor="p-kind"><select id="p-kind" className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, maxMarks: e.target.value === 'SECTIONAL' ? f.maxMarks : '250' })}>{Object.entries(PAPER_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          {f.kind !== 'ESSAY' && <Field label="Paper" htmlFor="p-paper"><select id="p-paper" className={sel} value={f.paperId} onChange={(e) => setF({ ...f, paperId: e.target.value })}><option value="">—</option>{(papers.data ?? []).filter((x) => x.code.startsWith('MAINS') && x.code !== 'MAINS_ESSAY').map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
          <Field label="Source" htmlFor="p-src"><select id="p-src" className={sel} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Institute / series" htmlFor="p-sd"><Input id="p-sd" value={f.sourceDetail} onChange={(e) => setF({ ...f, sourceDetail: e.target.value })} /></Field>
          {isNew && <Field label="Status" htmlFor="p-st"><select id="p-st" className={sel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="DONE">Written — record it</option><option value="SCHEDULED">Upcoming — schedule it</option></select></Field>}
        </div>
        {!scheduled && (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-theme bg-surface-2 p-3">
            <Field label="Questions" htmlFor="p-qt"><Input id="p-qt" className="w-20" type="number" min="1" value={f.questionsTotal} onChange={(e) => setF({ ...f, questionsTotal: e.target.value })} /></Field>
            <Field label="Attempted" htmlFor="p-qa"><Input id="p-qa" className="w-20" type="number" min="0" value={f.questionsAttempted} onChange={(e) => setF({ ...f, questionsAttempted: e.target.value })} /></Field>
            <Field label="Max marks" htmlFor="p-max"><Input id="p-max" className="w-24" type="number" step="any" value={f.maxMarks} onChange={(e) => setF({ ...f, maxMarks: e.target.value })} /></Field>
            <div className="flex gap-1" role="radiogroup" aria-label="Marks entry">
              {[true, false].map((b) => <button key={String(b)} type="button" role="radio" aria-checked={f.byAnswer === b} onClick={() => setF({ ...f, byAnswer: b })} className={cn('rounded-full px-3 py-1 text-xs font-semibold', f.byAnswer === b ? 'bg-primary text-primary-ink' : 'bg-surface text-ink-muted')}>{b ? 'Sum of answers' : 'Total only'}</button>)}
            </div>
            {!f.byAnswer && <Field label="Total marks" htmlFor="p-tot"><Input id="p-tot" className="w-24" type="number" step="0.25" value={f.totalMarks} onChange={(e) => setF({ ...f, totalMarks: e.target.value })} /></Field>}
            <Field label="Marked by" htmlFor="p-ev"><select id="p-ev" className={sel} value={f.evaluator} onChange={(e) => setF({ ...f, evaluator: e.target.value })}>{['SELF', 'COACHING', 'MENTOR', 'PEER'].map((k) => <option key={k} value={k}>{EVALUATOR_LABEL[k]}</option>)}</select></Field>
            <Field label="Minutes allowed" htmlFor="p-ma"><Input id="p-ma" className="w-24" type="number" min="1" value={f.minutesAllowed} onChange={(e) => setF({ ...f, minutesAllowed: e.target.value })} /></Field>
            <Field label="Minutes taken" htmlFor="p-mt" hint={f.alreadyTimed ? 'Not added to hours' : 'Added to study hours once'}><Input id="p-mt" className="w-24" type="number" min="1" value={f.minutesTaken} onChange={(e) => setF({ ...f, minutesTaken: e.target.value })} /></Field>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={f.alreadyTimed} onChange={(e) => setF({ ...f, alreadyTimed: e.target.checked })} /> timed with the timer</label>
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <Button onClick={() => submit(p?.status === 'SCHEDULED' ? 'DONE' : f.status)} disabled={save.isPending}>{isNew ? (scheduled ? 'Schedule' : 'Save paper') : p?.status === 'SCHEDULED' ? 'Save as written' : 'Save'}</Button>
          {!isNew && <Button variant="ghost" onClick={() => { if (window.confirm(`Delete this paper${p!.answers.length ? ` and its ${p!.answers.length} answers` : ''}? This cannot be undone.`)) del.mutate({ id }, { onSuccess: () => { void qc.invalidateQueries(); nav('/mains/tests'); } }); }}>Delete</Button>}
        </div>
      </Card>
      {p && p.status === 'DONE' && (
        <Card>
          <div className="flex items-baseline justify-between">
            <CardTitle>Answers in this paper ({p.answers.length})</CardTitle>
            <Link to={`/mains/answer/new?paper=${p.id}`}><Button size="sm" variant="secondary">{p.kind === 'ESSAY' ? 'Add essay' : 'Add answer'}</Button></Link>
          </div>
          {p.answers.length === 0 ? <p className="mt-2 text-sm text-ink-muted">{p.byAnswer ? 'Add each question you answered — the paper total is their sum.' : 'Optional: add answers to evaluate them on the nine dimensions (the paper keeps its total).'}</p> : <div className="mt-2"><AnswerTable rows={p.answers} showPaper={false} /></div>}
        </Card>
      )}
    </div>
  );
}

export function ActionsPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.mains.actions.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const done = useMutation(trpc.mains.setActionDone.mutationOptions(inv));
  const toToday = useMutation(trpc.mains.sendActionToToday.mutationOptions(inv));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Improvement actions" subtitle="Open to-dos from your answer reviews. Send one to Today to plan it." />
      {(done.isError || toToday.isError) && <Notice tone="error">{errorMessage((done.error ?? toToday.error)!)}</Notice>}
      {q.isPending ? <Spinner /> : !q.data?.length ? <Card><p className="text-sm text-ink-muted">No open actions.</p></Card> : (
        <Card>
          <ul>{q.data.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 border-b border-line/60 py-2 text-sm">
              <input type="checkbox" aria-label={`Done: ${a.text}`} onChange={() => done.mutate({ id: a.id, done: true })} />
              <span className="flex-1"><strong>{a.text}</strong><span className="block text-xs text-ink-muted">{fmtDay(a.date)} · {a.paper ? PAPER_SHORT[a.paper] ?? a.paper : ''}{a.topic ? ` · ${a.topic}` : ''} · <Link to={`/mains/answer/${a.answerId}`} className="underline">{a.question.slice(0, 70)}</Link></span></span>
              {a.task ? <span className="text-xs text-success">planned {fmtDay(a.task.date)}</span> : <Button size="sm" variant="secondary" onClick={() => toToday.mutate({ id: a.id })}>Send to Today</Button>}
            </li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}
