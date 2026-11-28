/** Interview → Overview, Mock interviews (list + editor). D-095, D-099, D-100. */
import { MOCK_DIMENSIONS } from '@upsc/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Illustration } from '../../components/illustrations';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText } from '../../lib/format';
import { EVALUATOR_LABEL, openAttachment, pickAttachment, RATING_WORD } from '../../lib/mains';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';
import { CATEGORY_LABEL } from './Prep';

const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';
const MODE_LABEL: Record<string, string> = { IN_PERSON: 'In person', ONLINE: 'Online', SELF_RECORDED: 'Self-recorded' };
const r1 = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toFixed(1));

export function InterviewOverview() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.interview.overview.queryOptions());
  const acts = useQuery(trpc.interview.actions.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const done = useMutation(trpc.interview.setActionDone.mutationOptions(inv));
  const toToday = useMutation(trpc.interview.sendActionToToday.mutationOptions(inv));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const o = q.data;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Interview overview" subtitle="Your readiness inputs, each a plain ratio of what you recorded. Phase 9 combines them into the Interview readiness score." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Interview</p>{o.interviewDate ? <><p className="mt-1 font-display text-3xl font-bold">{Math.max(0, o.daysLeft ?? 0)}</p><p className="text-xs text-ink-muted">days · {fmtDay(o.interviewDate)}</p></> : <p className="mt-1 text-sm text-ink-muted">Date not set. <Link to="/settings" className="text-primary underline">Add it</Link></p>}</Card>
        <Link to="/interview/daf"><Card className="h-full p-4 hover:bg-surface-2"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">DAF prepared</p><p className="mt-1 font-display text-3xl font-bold">{metricText(o.daf.completion as never)}</p><p className="text-xs text-ink-muted">{o.daf.ready} of {o.daf.total} entries marked ready</p></Card></Link>
        <Link to="/interview/questions"><Card className="h-full p-4 hover:bg-surface-2"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Questions ready</p><p className="mt-1 font-display text-3xl font-bold">{metricText(o.questions.ready as never)}</p><p className="text-xs text-ink-muted">{o.questions.readyCount} of {o.questions.total} · {o.questions.stale} stale</p></Card></Link>
        <Link to="/interview/mocks"><Card className="h-full p-4 hover:bg-surface-2"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Mocks</p><p className="mt-1 font-display text-3xl font-bold">{o.mocks.count}</p><p className="text-xs text-ink-muted">{o.mocks.trend.last === null ? 'no ratings yet' : `last overall ${o.mocks.trend.last}/5${o.mocks.trend.change !== null ? ` (${o.mocks.trend.change >= 0 ? '+' : ''}${o.mocks.trend.change.toFixed(1)} vs previous)` : ''}`}</p></Card></Link>
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Communication</p><p className="mt-1 font-display text-3xl font-bold">{r1(o.mocks.communication)}</p><p className="text-xs text-ink-muted">avg of communication, clarity, structure</p></Card>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle>Mock dimensions</CardTitle>
          {o.mocks.count === 0 ? <p className="mt-2 text-sm text-ink-muted">Insufficient data — record a mock to see these.</p> : (
            <table className="mt-2 w-full text-sm"><tbody>{MOCK_DIMENSIONS.map((d) => { const a = o.mocks.dimensions.find((x) => x.key === d.key)!.average; return <tr key={d.key} className="border-t border-line/60"><td className="py-1.5">{d.label}</td><td className="w-40"><div className="h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-primary" style={{ width: `${((a ?? 0) / 5) * 100}%` }} /></div></td><td className="w-12 text-right font-semibold tabular-nums">{r1(a)}</td></tr>; })}</tbody></table>
          )}
          {o.mocks.ranked.weakest.length > 0 && <p className="mt-2 text-xs text-ink-muted">Work on: {o.mocks.ranked.weakest.map((d) => d.label).join(', ')}</p>}
        </Card>
        <Card>
          <CardTitle>Not practised in {o.staleDays} days</CardTitle>
          {o.questions.staleList.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Nothing stale.</p> : <ul className="mt-1 text-sm">{o.questions.staleList.map((x) => <li key={x.id} className="border-b border-line/60 py-1">{x.question} <span className="text-xs text-ink-muted">· {x.lastPractised ? `last ${fmtDay(x.lastPractised)}` : 'never'}</span></li>)}</ul>}
          <Link to="/interview/questions" className="mt-2 inline-block text-xs font-semibold text-primary underline">Practise</Link>
        </Card>
        <Card>
          <CardTitle>Notes</CardTitle>
          <p className="mt-2 text-sm">{o.notes.ISSUE} issue{o.notes.ISSUE === 1 ? '' : 's'} · {o.notes.STATE} home state · {o.notes.DISTRICT} district · {o.notes.TOPIC} topic note{o.notes.TOPIC === 1 ? '' : 's'}</p>
          <Link to="/interview/notes" className="mt-1 inline-block text-xs font-semibold text-primary underline">Open notes</Link>
        </Card>
        <Card>
          <CardTitle>Improvement actions ({acts.data?.length ?? 0})</CardTitle>
          {(done.isError || toToday.isError) && <Notice tone="error">{errorMessage((done.error ?? toToday.error)!)}</Notice>}
          {!acts.data?.length ? <p className="mt-2 text-sm text-ink-muted">No open actions.</p> : <ul className="mt-1 text-sm">{acts.data.map((a) => <li key={a.id} className="flex items-center gap-2 border-b border-line/60 py-1.5"><input type="checkbox" aria-label={`Done: ${a.text}`} onChange={() => done.mutate({ id: a.id, done: true })} /><span className="flex-1">{a.text} <Link to={`/interview/mock/${a.mockId}`} className="text-xs text-ink-muted underline">{fmtDay(a.mockDate)}{a.panel ? ` · ${a.panel}` : ''}</Link></span>{a.task ? <span className="text-xs text-success">planned</span> : <button className="text-xs font-semibold text-primary underline" onClick={() => toToday.mutate({ id: a.id })}>send to Today</button>}</li>)}</ul>}
        </Card>
      </div>
    </div>
  );
}

export function MocksPage() {
  const trpc = useTRPC();
  const { today } = useToday();
  const q = useQuery(trpc.interview.mocks.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const done = q.data.filter((m) => m.status === 'DONE');
  const sched = q.data.filter((m) => m.status === 'SCHEDULED').sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Mock interviews" subtitle="Each mock with eight-dimension ratings (labelled with who rated), questions asked, feedback and actions." actions={<div className="flex gap-2"><Link to="/interview/mock/new?schedule=1"><Button size="sm" variant="secondary">Schedule a mock</Button></Link><Link to="/interview/mock/new"><Button size="sm">Record a mock</Button></Link></div>} />
      {sched.length > 0 && <Card><CardTitle>Upcoming</CardTitle><ul className="mt-1">{sched.map((m) => <li key={m.id} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm"><span className="w-28 tabular-nums">{fmtDay(m.date)}</span><span className="flex-1 font-semibold">{m.panel ?? 'Mock interview'}</span>{m.date < today && <Badge tone="warning">date passed</Badge>}<Link to={`/interview/mock/${m.id}`}><Button size="sm" variant="secondary">Record</Button></Link></li>)}</ul></Card>}
      {done.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-8 text-center"><Illustration name="ChaiCup" size={64} /><p className="font-semibold">No mocks recorded yet</p><p className="max-w-md text-sm text-ink-muted">Record a mock interview — with a coaching panel, a mentor, or one you recorded yourself.</p></Card>
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Date</th><th>Panel</th><th>Mode</th><th>Overall</th><th>Average</th><th>Marks</th><th>Rated by</th><th>Questions</th></tr></thead>
            <tbody>{done.map((m) => (
              <tr key={m.id} className="border-t border-line/60 tabular-nums">
                <td className="py-1.5">{fmtDay(m.date)}</td>
                <td><Link to={`/interview/mock/${m.id}`} className="font-semibold hover:underline">{m.panel ?? 'Mock interview'}</Link></td>
                <td className="text-xs">{MODE_LABEL[m.mode]}</td>
                <td className="font-semibold">{m.overall === null ? '—' : `${m.overall}/5`}</td>
                <td>{r1(m.average)}</td>
                <td>{m.marks === null ? '—' : `${m.marks}/${m.maxMarks} (${Math.round((m.marksPercent ?? 0) * 10) / 10}%)`}</td>
                <td className="text-xs">{m.evaluator ? EVALUATOR_LABEL[m.evaluator] : ''}</td>
                <td>{m.questions.length}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

export function MockEditorRoute() {
  const { pathname, search } = useLocation();
  return <MockEditor key={pathname + search} />;
}

type QRow = { questionId: string | null; question: string; category: string; howItWent: number | null; note: string };
type Act = { id: string | null; text: string; done: boolean; taskId?: string | null };

function MockEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const existing = useQuery({ ...trpc.interview.mock.queryOptions({ id }), enabled: !isNew });
  const bank = useQuery(trpc.interview.questions.queryOptions({}));
  const save = useMutation(trpc.interview.saveMock.mutationOptions());
  const del = useMutation(trpc.interview.deleteMock.mutationOptions());
  const toToday = useMutation(trpc.interview.sendActionToToday.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [f, setF] = useState({ date: today, panel: '', mode: 'IN_PERSON', status: params.get('schedule') ? 'SCHEDULED' : 'DONE', minutes: '', alreadyTimed: false, recordingPath: '', evaluator: 'COACHING', marks: '', maxMarks: '275', feedback: '' });
  const [rt, setRt] = useState<Record<string, { rating: number | null; comment: string }>>(() => Object.fromEntries(MOCK_DIMENSIONS.map((d) => [d.key, { rating: null, comment: '' }])));
  const [qs, setQs] = useState<QRow[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [pick, setPick] = useState('');
  useEffect(() => {
    const m = existing.data;
    if (!m) return;
    const s = (v: number | null) => (v === null ? '' : String(v));
    setF({ date: m.date, panel: m.panel ?? '', mode: m.mode, status: 'DONE', minutes: s(m.minutes), alreadyTimed: !!m.minutes && !m.sessionId && m.status === 'DONE', recordingPath: m.recordingPath ?? '', evaluator: m.evaluator ?? 'COACHING', marks: s(m.marks), maxMarks: m.maxMarks === null ? '275' : String(m.maxMarks), feedback: m.feedback ?? '' });
    setRt(Object.fromEntries(m.ratings.map((r) => [r.dimension, { rating: r.rating, comment: r.comment ?? '' }])));
    setQs(m.questions.map((q) => ({ questionId: q.questionId, question: q.question, category: q.category, howItWent: q.howItWent, note: q.note ?? '' })));
    setActs(m.actions.map((a) => ({ id: a.id, text: a.text, done: a.done, taskId: a.taskId })));
  }, [existing.data]);
  if (!isNew && existing.isPending) return <Spinner />;
  if (!isNew && existing.isError) return <Notice tone="error">{errorMessage(existing.error)}</Notice>;
  const scheduled = isNew ? f.status === 'SCHEDULED' : false;
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const anyRated = Object.values(rt).some((r) => r.rating !== null) || f.marks !== '';
  const submit = () => save.mutate(
    {
      id: isNew ? null : id, date: f.date, panel: f.panel || null, mode: f.mode as never, status: (scheduled ? 'SCHEDULED' : 'DONE') as never, minutes: num(f.minutes), alreadyTimed: f.alreadyTimed, recordingPath: f.recordingPath || null,
      evaluator: anyRated ? (f.evaluator as never) : null, marks: num(f.marks), maxMarks: f.marks !== '' ? num(f.maxMarks) : null, feedback: f.feedback || null,
      ratings: MOCK_DIMENSIONS.filter((d) => rt[d.key]!.rating !== null || rt[d.key]!.comment).map((d) => ({ dimension: d.key, rating: rt[d.key]!.rating, comment: rt[d.key]!.comment || null })),
      questions: qs.filter((q) => q.questionId || q.question.trim()).map((q) => ({ questionId: q.questionId, question: q.questionId ? null : q.question, category: q.category as never, howItWent: q.howItWent, note: q.note || null })),
      actions: acts.filter((a) => a.text.trim()).map((a) => ({ id: a.id, text: a.text, done: a.done })),
    },
    { onSuccess: (r) => { void qc.invalidateQueries(); if (isNew) nav(`/interview/mock/${r.id}`, { replace: true }); } },
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={isNew ? (scheduled ? 'Schedule a mock' : 'Record a mock interview') : `Mock · ${fmtDay(f.date)}`} subtitle="Ratings are labelled with who gave them. Questions you add here join your question bank." actions={<Link to="/interview/mocks" className="text-sm font-semibold text-primary underline">Back</Link>} />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved.</Notice>}
      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Date" htmlFor="m-date"><Input id="m-date" type="date" max={scheduled ? undefined : today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Panel / institute" htmlFor="m-panel"><Input id="m-panel" value={f.panel} onChange={(e) => setF({ ...f, panel: e.target.value })} /></Field>
          <Field label="Mode" htmlFor="m-mode"><select id="m-mode" className={sel} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{Object.entries(MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          {isNew && <Field label="Status" htmlFor="m-st"><select id="m-st" className={sel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="DONE">Taken — record it</option><option value="SCHEDULED">Upcoming — schedule it</option></select></Field>}
        </div>
        {!scheduled && (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-theme bg-surface-2 p-3">
            <Field label="Minutes" htmlFor="m-min" hint={f.alreadyTimed ? 'Not added to hours' : 'Added to study hours as Interview prep'}><Input id="m-min" className="w-24" type="number" min="1" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={f.alreadyTimed} onChange={(e) => setF({ ...f, alreadyTimed: e.target.checked })} /> timed with the timer</label>
            <Field label="Rated by" htmlFor="m-ev"><select id="m-ev" className={sel} value={f.evaluator} onChange={(e) => setF({ ...f, evaluator: e.target.value })}>{['SELF', 'COACHING', 'MENTOR', 'PEER'].map((k) => <option key={k} value={k}>{EVALUATOR_LABEL[k]}</option>)}</select></Field>
            <Field label="Marks (optional)" htmlFor="m-marks"><Input id="m-marks" className="w-24" type="number" step="any" value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} /></Field>
            <Field label="out of" htmlFor="m-max"><Input id="m-max" className="w-24" type="number" value={f.maxMarks} onChange={(e) => setF({ ...f, maxMarks: e.target.value })} /></Field>
            {f.marks !== '' && Number(f.maxMarks) > 0 && <span className="pb-2 text-sm">= <strong>{Math.round((Number(f.marks) / Number(f.maxMarks)) * 1000) / 10}%</strong></span>}
            <div className="flex items-center gap-2 text-sm">
              {f.recordingPath ? <><span className="max-w-60 truncate">🎙 {f.recordingPath}</span><Button size="sm" variant="secondary" onClick={() => openAttachment(f.recordingPath).catch(() => undefined)}>Open</Button><button className="text-xs underline" onClick={() => setF({ ...f, recordingPath: '' })}>remove</button></> : <Button size="sm" variant="secondary" onClick={async () => { const p = await pickAttachment().catch(() => null); if (p) setF({ ...f, recordingPath: p }); }}>Link notes / recording transcript…</Button>}
            </div>
          </div>
        )}
      </Card>
      {!scheduled && (
        <>
          <Card>
            <CardTitle>Evaluation (1–5)</CardTitle>
            <div className="mt-2 flex flex-col">
              {MOCK_DIMENSIONS.map((d) => {
                const e = rt[d.key]!;
                const upd = (p: Partial<typeof e>) => setRt((prev) => ({ ...prev, [d.key]: { ...prev[d.key]!, ...p } }));
                return (
                  <div key={d.key} className="flex flex-wrap items-center gap-2 border-t border-line/60 py-1.5 text-sm">
                    <span className={cn('w-48', d.key === 'OVERALL' && 'font-semibold')}>{d.label}</span>
                    <div className="flex gap-0.5" role="radiogroup" aria-label={d.label}>{[1, 2, 3, 4, 5].map((r) => <button key={r} type="button" role="radio" aria-checked={e.rating === r} title={RATING_WORD[r]} onClick={() => upd({ rating: e.rating === r ? null : r })} className={cn('h-8 w-8 rounded border text-xs font-semibold', e.rating === r ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface')}>{r}</button>)}</div>
                    <Input aria-label={`${d.label} comment`} className="h-8 min-w-60 flex-1" placeholder="comment (optional)" value={e.comment} onChange={(x) => upd({ comment: x.target.value })} />
                  </div>
                );
              })}
            </div>
          </Card>
          <Card>
            <CardTitle>Questions asked</CardTitle>
            <ul className="mt-1">
              {qs.map((q, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 border-t border-line/60 py-1.5 text-sm">
                  {q.questionId ? <span className="min-w-60 flex-1">{q.question} <Badge>{CATEGORY_LABEL[q.category]}</Badge></span> : (
                    <>
                      <Input className="h-8 min-w-60 flex-1" placeholder="Question you were asked" value={q.question} onChange={(e) => setQs(qs.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} aria-label="Question asked" />
                      <select aria-label="Category" className="h-8 rounded-theme border border-line bg-surface px-2 text-xs" value={q.category} onChange={(e) => setQs(qs.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    </>
                  )}
                  <span className="text-xs text-ink-muted">went</span>
                  <div className="flex gap-0.5">{[1, 2, 3, 4, 5].map((r) => <button key={r} type="button" onClick={() => setQs(qs.map((x, j) => (j === i ? { ...x, howItWent: x.howItWent === r ? null : r } : x)))} className={cn('h-7 w-7 rounded border text-xs', q.howItWent === r ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface')}>{r}</button>)}</div>
                  <button className="text-xs text-ink-muted underline" onClick={() => setQs(qs.filter((_, j) => j !== i))}>remove</button>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setQs([...qs, { questionId: null, question: '', category: 'PERSONAL', howItWent: null, note: '' }])}>Add a new question</Button>
              <select aria-label="From your bank" className={sel} value={pick} onChange={(e) => { const b = bank.data?.find((x) => x.id === e.target.value); if (b) setQs([...qs, { questionId: b.id, question: b.question, category: b.category, howItWent: null, note: '' }]); setPick(''); }}>
                <option value="">…or pick from your bank</option>{bank.data?.filter((b) => !qs.some((x) => x.questionId === b.id)).map((b) => <option key={b.id} value={b.id}>{b.question.slice(0, 80)}</option>)}
              </select>
            </div>
          </Card>
          <Card>
            <CardTitle>Feedback & improvement actions</CardTitle>
            <textarea aria-label="Feedback" className="mt-2 min-h-20 w-full rounded-theme border border-line bg-surface p-2 text-sm" placeholder="Feedback — your own, or what the panel said" value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} />
            <ul className="mt-2 flex flex-col gap-1">{acts.map((a, i) => (
              <li key={a.id ?? `n${i}`} className="flex items-center gap-2 text-sm">
                <input type="checkbox" aria-label="Done" checked={a.done} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
                <Input className={cn('h-8 flex-1', a.done && 'line-through')} value={a.text} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                {a.id && !a.done && (a.taskId ? <span className="text-xs text-success">on your plan</span> : <button className="text-xs font-semibold text-primary underline" onClick={() => toToday.mutate({ id: a.id! })}>send to Today</button>)}
                <button className="text-xs text-ink-muted underline" onClick={() => setActs(acts.filter((_, j) => j !== i))}>remove</button>
              </li>
            ))}</ul>
            {toToday.isError && <Notice tone="error">{errorMessage(toToday.error)}</Notice>}
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setActs([...acts, { id: null, text: '', done: false }])}>Add action</Button>
          </Card>
        </>
      )}
      <Card className="sticky bottom-0 z-10 flex items-center gap-3">
        <span className="text-sm text-ink-muted">{scheduled ? 'It will show on the Calendar, Today and the Dashboard.' : `${Object.values(rt).filter((r) => r.rating !== null).length} of 8 dimensions rated · ${qs.length} questions`}</span>
        <div className="ml-auto flex gap-2">
          {!isNew && <Button variant="ghost" onClick={() => { if (window.confirm('Delete this mock? Its questions stay in your bank.')) del.mutate({ id }, { onSuccess: () => { void qc.invalidateQueries(); nav('/interview/mocks'); } }); }}>Delete</Button>}
          <Button onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : scheduled ? 'Schedule' : existing.data?.status === 'SCHEDULED' ? 'Save as taken' : 'Save mock'}</Button>
        </div>
      </Card>
    </div>
  );
}
