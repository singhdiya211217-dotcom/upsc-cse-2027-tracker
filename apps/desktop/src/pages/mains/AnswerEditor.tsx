/**
 * Record or edit one Mains answer / essay: question, directive, marks (with
 * who gave them, D-084), the answer as text and/or a linked copy (D-085),
 * nine-dimension self-evaluation (1–5 or N/A, D-083) and improvement actions
 * (D-086). Offers the "Write a Mains answer" tick after saving (D-091).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TopicPicker } from '../../components/TopicPicker';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { DIMENSIONS, EVALUATOR_LABEL, fmtPctN, openAttachment, pickAttachment, RATING_WORD } from '../../lib/mains';
import { SOURCE_LABEL } from '../../lib/practice';
import { useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';
type Ev = { rating: number | null; na: boolean; comment: string };
type Act = { id: string | null; text: string; done: boolean; taskId?: string | null };
const emptyEvals = (): Record<string, Ev> => Object.fromEntries(DIMENSIONS.map((d) => [d.key, { rating: null, na: false, comment: '' }]));

export function AnswerEditorRoute() {
  const { pathname, search } = useLocation();
  return <AnswerEditor key={pathname + search} />;
}

function AnswerEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const paperParam = params.get('paper');
  const nav = useNavigate();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const existing = useQuery({ ...trpc.mains.answer.queryOptions({ id }), enabled: !isNew });
  const sitting = useQuery({ ...trpc.mains.paper.queryOptions({ id: paperParam ?? existing.data?.mainsPaperId ?? '' }), enabled: !!(paperParam ?? existing.data?.mainsPaperId) });
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const directives = useQuery(trpc.mains.directives.queryOptions());
  const save = useMutation(trpc.mains.saveAnswer.mutationOptions());
  const del = useMutation(trpc.mains.deleteAnswer.mutationOptions());
  const addDir = useMutation(trpc.mains.addDirective.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.mains.directives.queryKey() }) }));
  const tick = useMutation(trpc.editor.tick.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const toToday = useMutation(trpc.mains.sendActionToToday.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));

  const [f, setF] = useState({ date: today, paperId: '', nodeId: null as string | null, topic: null as string | null, question: '', directive: '', wordLimit: '', wordsWritten: '', maxMarks: '15', marks: '', evaluator: 'SELF', minutes: '', alreadyTimed: false, source: 'OTHER', sourceDetail: '', pyqYear: '', answerText: '', attachmentPath: '', feedback: '', essaySection: '' });
  const [ev, setEv] = useState<Record<string, Ev>>(emptyEvals);
  const [acts, setActs] = useState<Act[]>([]);
  const [newDir, setNewDir] = useState('');
  const [saved, setSaved] = useState<{ suggest: { nodeId: string; itemId: string; label: string } | null } | null>(null);

  useEffect(() => {
    const a = existing.data;
    if (!a) return;
    const s = (v: number | null) => (v === null ? '' : String(v));
    setF({ date: a.date, paperId: a.paperId ?? '', nodeId: a.nodeId, topic: a.topic, question: a.question, directive: a.directive ?? '', wordLimit: s(a.wordLimit), wordsWritten: s(a.wordsWritten), maxMarks: String(a.maxMarks), marks: s(a.marks), evaluator: a.evaluator ?? 'SELF', minutes: s(a.minutes), alreadyTimed: !!a.minutes && !a.sessionId && !a.mainsPaperId, source: a.source, sourceDetail: a.sourceDetail ?? '', pyqYear: s(a.pyqYear), answerText: a.answerText ?? '', attachmentPath: a.attachmentPath ?? '', feedback: a.feedback ?? '', essaySection: a.essaySection ?? '' });
    setEv(Object.fromEntries(DIMENSIONS.map((d) => { const e = a.evaluations.find((x) => x.dimension === d.key)!; return [d.key, { rating: e.rating, na: e.rated && e.rating === null, comment: e.comment ?? '' }]; })));
    setActs(a.actions.map((x) => ({ id: x.id, text: x.text, done: x.done, taskId: x.taskId })));
  }, [existing.data]);
  // New answer inside a paper: take its paper and date.
  useEffect(() => {
    if (isNew && sitting.data) setF((x) => ({ ...x, paperId: sitting.data!.paperId ?? x.paperId, date: sitting.data!.date, maxMarks: sitting.data!.kind === 'ESSAY' ? '125' : x.maxMarks, source: sitting.data!.source }));
  }, [isNew, sitting.data]);

  if (!isNew && existing.isPending) return <Spinner />;
  if (!isNew && existing.isError) return <Notice tone="error">{errorMessage(existing.error)}</Notice>;
  const inPaper = !!(paperParam ?? existing.data?.mainsPaperId);
  const isEssay = sitting.data?.kind === 'ESSAY' || papers.data?.find((p) => p.id === f.paperId)?.code === 'MAINS_ESSAY';
  const pct = f.marks !== '' && Number(f.maxMarks) > 0 ? (Number(f.marks) / Number(f.maxMarks)) * 100 : null;
  const rated = DIMENSIONS.filter((d) => ev[d.key]!.rating !== null);
  const selfAvg = rated.length ? rated.reduce((a, d) => a + ev[d.key]!.rating!, 0) / rated.length : null;

  const submit = () => {
    const num = (s: string) => (s.trim() === '' ? null : Number(s));
    save.mutate(
      {
        id: isNew ? null : id,
        mainsPaperId: paperParam ?? existing.data?.mainsPaperId ?? null,
        date: f.date, paperId: f.paperId || null, nodeId: f.nodeId, question: f.question, directive: f.directive || null,
        wordLimit: num(f.wordLimit), wordsWritten: num(f.wordsWritten), maxMarks: Number(f.maxMarks), marks: num(f.marks), evaluator: f.marks !== '' ? (f.evaluator as never) : null,
        minutes: num(f.minutes), alreadyTimed: f.alreadyTimed, source: f.source as never, sourceDetail: f.sourceDetail || null, pyqYear: num(f.pyqYear),
        answerText: f.answerText || null, attachmentPath: f.attachmentPath || null, feedback: f.feedback || null, essaySection: (f.essaySection || null) as never,
        evaluations: DIMENSIONS.filter((d) => ev[d.key]!.rating !== null || ev[d.key]!.na).map((d) => ({ dimension: d.key, rating: ev[d.key]!.na ? null : ev[d.key]!.rating, comment: ev[d.key]!.comment || null })),
        actions: acts.filter((a) => a.text.trim()).map((a) => ({ id: a.id, text: a.text, done: a.done })),
      },
      { onSuccess: (r) => { void qc.invalidateQueries(); setSaved({ suggest: r.suggestItem }); if (isNew) nav(`/mains/answer/${r.id}`, { replace: true, state: { suggest: r.suggestItem } }); } },
    );
  };
  const suggest = saved?.suggest ?? existing.data?.suggestItem ?? null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={isNew ? (isEssay ? 'Record an essay' : 'Record an answer') : 'Answer'}
        subtitle="Your own evaluation, or marks you received typed in — always labelled. Every comparison uses % of maximum marks."
        actions={<Link to={inPaper ? `/mains/paper/${paperParam ?? existing.data?.mainsPaperId}` : '/mains'} className="text-sm font-semibold text-primary underline">{inPaper ? `Back to ${sitting.data?.name ?? 'paper'}` : 'Back'}</Link>}
      />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {suggest && (
        <Notice tone="info">
          Answer written for this topic — tick “{suggest.label}” in its checklist?
          {tick.isSuccess ? <strong className="ml-2">Ticked.</strong> : <Button size="sm" className="ml-2" onClick={() => tick.mutate({ nodeId: suggest.nodeId, itemId: suggest.itemId, done: true })}>Tick it</Button>}
        </Notice>
      )}

      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Date" htmlFor="a-date"><Input id="a-date" type="date" max={today} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} disabled={inPaper} /></Field>
          <Field label="Paper" htmlFor="a-paper">
            <select id="a-paper" className={sel} value={f.paperId} onChange={(e) => setF({ ...f, paperId: e.target.value })}>
              <option value="">—</option>{(papers.data ?? []).filter((p) => p.code.startsWith('MAINS')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Topic" htmlFor="a-topic">{f.nodeId ? <p className="py-2 text-sm">{f.topic} <button className="text-xs underline" onClick={() => setF({ ...f, nodeId: null, topic: null })}>clear</button></p> : <TopicPicker placeholder="Search the topic…" onPick={(t) => setF({ ...f, nodeId: t.id, topic: t.title })} />}</Field>
          <Field label="Source" htmlFor="a-src">
            <select id="a-src" className={sel} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{k === 'OTHER' ? 'Self-practice / other' : v}</option>)}</select>
          </Field>
        </div>
        <Field label="Question" htmlFor="a-q"><textarea id="a-q" className="min-h-20 w-full rounded-theme border border-line bg-surface p-2 text-sm" value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} /></Field>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          {!isEssay && (
            <Field label="Directive" htmlFor="a-dir">
              <select id="a-dir" className={sel} value={f.directive} onChange={(e) => setF({ ...f, directive: e.target.value })}><option value="">—</option>{directives.data?.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}</select>
            </Field>
          )}
          {!isEssay && (
            <form className="flex items-end gap-1" onSubmit={(e) => { e.preventDefault(); if (newDir.trim()) addDir.mutate({ name: newDir }, { onSuccess: () => { setF({ ...f, directive: newDir.trim() }); setNewDir(''); } }); }}>
              <Input aria-label="New directive" className="h-9 w-36" placeholder="add directive…" value={newDir} onChange={(e) => setNewDir(e.target.value)} />
            </form>
          )}
          {isEssay && (
            <Field label="Essay section" htmlFor="a-sec"><select id="a-sec" className={sel} value={f.essaySection} onChange={(e) => setF({ ...f, essaySection: e.target.value })}><option value="">—</option><option value="A">Section A</option><option value="B">Section B</option></select></Field>
          )}
          <Field label="Word limit" htmlFor="a-wl">
            <div className="flex gap-1">{['150', '250', ...(isEssay ? ['1000', '1200'] : [])].map((w) => <button key={w} type="button" onClick={() => setF({ ...f, wordLimit: f.wordLimit === w ? '' : w })} className={cn('h-9 rounded-theme border px-2 text-xs', f.wordLimit === w ? 'border-primary bg-primary/15 font-semibold' : 'border-line')}>{w}</button>)}<Input id="a-wl" className="h-9 w-20" type="number" min="1" value={f.wordLimit} onChange={(e) => setF({ ...f, wordLimit: e.target.value })} /></div>
          </Field>
          <Field label="Words written" htmlFor="a-ww"><Input id="a-ww" className="w-24" type="number" min="0" value={f.wordsWritten} onChange={(e) => setF({ ...f, wordsWritten: e.target.value })} /></Field>
          {f.source === 'PYQ' && <Field label="PYQ year" htmlFor="a-y"><Input id="a-y" className="w-24" type="number" value={f.pyqYear} onChange={(e) => setF({ ...f, pyqYear: e.target.value })} /></Field>}
          {f.source === 'COACHING' && !inPaper && <Field label="Institute / series" htmlFor="a-sd"><Input id="a-sd" value={f.sourceDetail} onChange={(e) => setF({ ...f, sourceDetail: e.target.value })} /></Field>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3 rounded-theme bg-surface-2 p-3">
          <Field label="Max marks" htmlFor="a-max">
            <div className="flex gap-1">{(isEssay ? ['125'] : ['10', '15', '20']).map((m) => <button key={m} type="button" onClick={() => setF({ ...f, maxMarks: m })} className={cn('h-9 rounded-theme border px-2 text-xs', f.maxMarks === m ? 'border-primary bg-primary/15 font-semibold' : 'border-line')}>{m}</button>)}<Input id="a-max" className="h-9 w-20" type="number" min="1" step="any" value={f.maxMarks} onChange={(e) => setF({ ...f, maxMarks: e.target.value })} /></div>
          </Field>
          <Field label="Marks obtained" htmlFor="a-marks"><Input id="a-marks" className="w-24" type="number" min="0" step="0.25" value={f.marks} onChange={(e) => setF({ ...f, marks: e.target.value })} placeholder="not marked" /></Field>
          <Field label="Marked by" htmlFor="a-ev"><select id="a-ev" className={sel} value={f.evaluator} onChange={(e) => setF({ ...f, evaluator: e.target.value })} disabled={f.marks === ''}>{['SELF', 'COACHING', 'MENTOR', 'PEER'].map((k) => <option key={k} value={k}>{EVALUATOR_LABEL[k]}</option>)}</select></Field>
          {pct !== null && <span className="pb-2 text-sm">= <strong>{fmtPctN(pct)}</strong> of max</span>}
          <span className="mx-2 h-8 border-l border-line" />
          <Field label="Minutes taken" htmlFor="a-min" hint={inPaper ? 'Counted in hours via the paper' : f.alreadyTimed ? 'Not added to hours' : 'Added to study hours once'}><Input id="a-min" className="w-24" type="number" min="1" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
          {!inPaper && <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={f.alreadyTimed} onChange={(e) => setF({ ...f, alreadyTimed: e.target.checked })} /> timed with the timer</label>}
          {f.minutes && Number(f.maxMarks) > 0 && <span className="pb-2 text-xs text-ink-muted">{(Number(f.minutes) / Number(f.maxMarks)).toFixed(2)} min per mark</span>}
        </div>
      </Card>

      <Card>
        <CardTitle>Your answer</CardTitle>
        <textarea aria-label="Answer text" className="mt-2 min-h-40 w-full rounded-theme border border-line bg-surface p-2 text-sm" placeholder="Type or paste your answer (optional if you link a copy)" value={f.answerText} onChange={(e) => setF({ ...f, answerText: e.target.value })} />
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {f.attachmentPath ? (
            <>
              <span className="truncate">📎 {f.attachmentPath}</span>
              <Button size="sm" variant="secondary" onClick={() => openAttachment(f.attachmentPath).catch(() => undefined)}>Open</Button>
              <button className="text-xs underline" onClick={() => setF({ ...f, attachmentPath: '' })}>remove link</button>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={async () => { const p = await pickAttachment().catch(() => null); if (p) setF({ ...f, attachmentPath: p }); }}>Link a scan / photo / PDF…</Button>
          )}
          <span className="text-xs text-ink-muted">The file stays where it is; it is not copied into the app or backups.</span>
        </div>
      </Card>

      <Card>
        <div className="flex items-baseline gap-3">
          <CardTitle>Self-evaluation</CardTitle>
          <span className="text-xs text-ink-muted">1 poor · 3 adequate · 5 excellent · N/A when it doesn’t apply</span>
          {selfAvg !== null && <Badge className="ml-auto">average {selfAvg.toFixed(1)} / 5</Badge>}
        </div>
        <div className="mt-2 flex flex-col">
          {DIMENSIONS.map((d) => {
            const e = ev[d.key]!;
            const upd = (p: Partial<Ev>) => setEv((prev) => ({ ...prev, [d.key]: { ...prev[d.key]!, ...p } }));
            return (
              <div key={d.key} className="flex flex-wrap items-center gap-2 border-t border-line/60 py-1.5 text-sm">
                <span className="w-56">{d.label}</span>
                <div className="flex gap-0.5" role="radiogroup" aria-label={d.label}>
                  {[1, 2, 3, 4, 5].map((r) => <button key={r} type="button" role="radio" aria-checked={e.rating === r} title={RATING_WORD[r]} onClick={() => upd({ rating: e.rating === r ? null : r, na: false })} className={cn('h-8 w-8 rounded border text-xs font-semibold', e.rating === r ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface')}>{r}</button>)}
                  <button type="button" role="radio" aria-checked={e.na} onClick={() => upd({ na: !e.na, rating: null })} className={cn('h-8 rounded border px-2 text-xs', e.na ? 'border-ink-muted bg-surface-2 font-semibold' : 'border-line bg-surface text-ink-muted')}>N/A</button>
                </div>
                <Input aria-label={`${d.label} comment`} className="h-8 min-w-60 flex-1" placeholder="comment (optional)" value={e.comment} onChange={(x) => upd({ comment: x.target.value })} />
              </div>
            );
          })}
        </div>
      </Card>

      <Card>
        <CardTitle>Feedback & improvement actions</CardTitle>
        <textarea aria-label="Feedback notes" className="mt-2 min-h-16 w-full rounded-theme border border-line bg-surface p-2 text-sm" placeholder="Feedback notes — your own, or what your evaluator wrote" value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} />
        <ul className="mt-2 flex flex-col gap-1">
          {acts.map((a, i) => (
            <li key={a.id ?? `n${i}`} className="flex items-center gap-2 text-sm">
              <input type="checkbox" aria-label="Done" checked={a.done} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
              <Input className={cn('h-8 flex-1', a.done && 'line-through')} value={a.text} onChange={(e) => setActs(acts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              {a.id && !a.done && (a.taskId ? <span className="text-xs text-success">on your plan</span> : <button className="text-xs font-semibold text-primary underline" onClick={() => toToday.mutate({ id: a.id! })}>send to Today</button>)}
              <button className="text-xs text-ink-muted underline" onClick={() => setActs(acts.filter((_, j) => j !== i))}>remove</button>
            </li>
          ))}
        </ul>
        {toToday.isError && <Notice tone="error">{errorMessage(toToday.error)}</Notice>}
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => setActs([...acts, { id: null, text: '', done: false }])}>Add action</Button>
        {acts.some((a) => !a.id && a.text) && <p className="mt-1 text-xs text-ink-muted">Save first, then new actions can be sent to Today.</p>}
      </Card>

      <Card className="sticky bottom-0 z-10 flex items-center gap-3">
        <span className="text-sm">{pct !== null ? <>Marks <strong>{f.marks}/{f.maxMarks}</strong> ({fmtPctN(pct)}) by {EVALUATOR_LABEL[f.evaluator]?.toLowerCase()}</> : 'Not marked yet'}{selfAvg !== null ? ` · self-evaluation ${selfAvg.toFixed(1)}/5` : ''}</span>
        {saved && !save.isPending && <span className="text-sm text-success">Saved.</span>}
        <div className="ml-auto flex gap-2">
          {!isNew && <Button variant="ghost" onClick={() => { if (window.confirm('Delete this answer, its evaluation and actions? This cannot be undone.')) del.mutate({ id }, { onSuccess: () => { void qc.invalidateQueries(); nav(inPaper ? `/mains/paper/${existing.data?.mainsPaperId}` : '/mains'); } }); }}>Delete</Button>}
          <Button onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save answer'}</Button>
        </div>
      </Card>
    </div>
  );
}
