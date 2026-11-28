/**
 * Record or edit a practice set / test (D-074): counts per subject or topic,
 * or question by question. Live preview of counts, accuracy and net score;
 * the server's figures are shown after saving.
 */
import { accuracy, countsProblem, netScore, percentOfMax, qualifies, resultOf, type Counts } from '@upsc/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TopicPicker } from '../../components/TopicPicker';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText } from '../../lib/format';
import { CONFIDENCE_LABEL, DIFFICULTY_LABEL, fmtMarks, MISTAKE_LABEL, OPTIONS, SOURCE_LABEL, TEST_TYPE_LABEL } from '../../lib/practice';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type Kind = 'PRACTICE' | 'TEST';
type Tally = { subjectId: string; nodeId: string | null; topic: string | null; correct: string; incorrect: string; skipped: string };
type Q = {
  questionId: string | null; nodeId: string | null; topic: string | null; ref: string; typeId: string; difficulty: string; correctOption: string; myAnswer: string; result: string; mistake: string; confidence: string;
  text: string; options: string[]; explanation: string; open: boolean;
};
const blankTally = (): Tally => ({ subjectId: '', nodeId: null, topic: null, correct: '', incorrect: '', skipped: '' });
const blankQ = (): Q => ({ questionId: null, nodeId: null, topic: null, ref: '', typeId: '', difficulty: '', correctOption: '', myAnswer: '', result: '', mistake: '', confidence: '', text: '', options: ['', '', '', ''], explanation: '', open: false });
const n = (s: string) => (s.trim() === '' ? 0 : Number(s));
const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';

export function SetEditor() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const nav = useNavigate();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const existing = useQuery({ ...trpc.practice.set.queryOptions({ id }), enabled: !isNew });
  const schemes = useQuery(trpc.practice.schemes.queryOptions());
  const types = useQuery(trpc.practice.questionTypes.queryOptions());
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const save = useMutation(trpc.practice.saveSet.mutationOptions());
  const del = useMutation(trpc.practice.deleteSet.mutationOptions());

  const [f, setF] = useState(() => ({
    kind: (params.get('kind') as Kind) ?? 'PRACTICE',
    testType: params.get('kind') === 'TEST' ? 'FULL_GS1' : '',
    name: '',
    date: today,
    source: 'COACHING',
    sourceDetail: '',
    pyqYear: '',
    paperId: '',
    entry: (params.get('kind') === 'TEST' ? 'TALLY' : 'QUESTIONS') as 'TALLY' | 'QUESTIONS',
    status: (params.get('schedule') ? 'SCHEDULED' : 'DONE') as 'SCHEDULED' | 'DONE',
    schemeId: '',
    plus: '', minus: '', blank: '', maxMarks: '', questionCount: '', qualifyingPercent: '',
    minutesAllowed: '', minutesTaken: '', alreadyTimed: false, notes: '',
  }));
  const [tallies, setTallies] = useState<Tally[]>([blankTally()]);
  const [qs, setQs] = useState<Q[]>([blankQ()]);
  const [loaded, setLoaded] = useState(false);

  // Default scheme for tests: GS-I, or CSAT for CSAT tests.
  useEffect(() => {
    if (!isNew || !schemes.data || f.kind !== 'TEST' || f.schemeId) return;
    const s = schemes.data.find((x) => x.name === (f.testType === 'CSAT' ? 'UPSC CSAT' : 'UPSC GS-I'));
    if (s) applyScheme(s.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schemes.data, f.kind, f.testType]);

  useEffect(() => {
    const s = existing.data;
    if (!s || loaded) return;
    const str = (v: number | null) => (v === null ? '' : String(v));
    setF({
      kind: s.kind, testType: s.testType ?? '', name: s.name, date: s.date, source: s.source, sourceDetail: s.sourceDetail ?? '', pyqYear: str(s.pyqYear), paperId: s.paperId ?? '',
      entry: s.entry, status: s.status === 'SCHEDULED' ? 'DONE' : s.status, schemeId: s.schemeId ?? '',
      plus: str(s.plus), minus: str(s.minus), blank: str(s.blank), maxMarks: str(s.maxMarks), questionCount: str(s.questionCount), qualifyingPercent: str(s.qualifyingPercent),
      minutesAllowed: str(s.minutesAllowed), minutesTaken: str(s.minutesTaken), alreadyTimed: !!s.minutesTaken && !s.sessionId, notes: s.notes ?? '',
    });
    if (s.tallies.length) setTallies(s.tallies.map((t) => ({ subjectId: t.subjectId ?? '', nodeId: t.nodeId, topic: t.topic, correct: String(t.correct), incorrect: String(t.incorrect), skipped: String(t.skipped) })));
    if (s.questions.length) setQs(s.questions.map((q) => ({ questionId: q.questionId, nodeId: q.nodeId, topic: q.topic, ref: q.ref ?? '', typeId: q.typeId ?? '', difficulty: q.difficulty ?? '', correctOption: q.correctOption ?? '', myAnswer: q.myAnswer ?? '', result: q.correctOption ? '' : q.result, mistake: q.mistake ?? '', confidence: q.confidence ?? '', text: q.text ?? '', options: q.options ?? ['', '', '', ''], explanation: q.explanation ?? '', open: false })));
    setLoaded(true);
  }, [existing.data, loaded]);

  function applyScheme(schemeId: string) {
    const s = schemes.data?.find((x) => x.id === schemeId);
    const str = (v: number | null) => (v === null ? '' : String(Math.round(v * 10000) / 10000));
    setF((x) => (s ? { ...x, schemeId, plus: str(s.plus), minus: str(s.minus), blank: str(s.blank), maxMarks: str(s.maxMarks), questionCount: str(s.questionCount), qualifyingPercent: str(s.qualifyingPercent) } : { ...x, schemeId: '' }));
  }
  const exactScheme = schemes.data?.find((x) => x.id === f.schemeId);

  // Live preview (the saved figures come from the server).
  const preview = useMemo(() => {
    let c: Counts = { correct: 0, incorrect: 0, skipped: 0 };
    let bad: string | null = null;
    if (f.entry === 'TALLY') for (const t of tallies) c = { correct: c.correct + n(t.correct), incorrect: c.incorrect + n(t.incorrect), skipped: c.skipped + n(t.skipped) };
    else for (const [i, q] of qs.entries()) {
      if (!q.correctOption && !q.myAnswer && !q.result) continue;
      try {
        const r = resultOf(q.correctOption || null, q.myAnswer || null, (q.result || null) as never);
        c = { correct: c.correct + +(r === 'CORRECT'), incorrect: c.incorrect + +(r === 'INCORRECT'), skipped: c.skipped + +(r === 'SKIPPED') };
      } catch { bad = bad ?? `Question ${i + 1}: give the correct answer or mark the result.`; }
    }
    // Use the exact scheme values (e.g. 2/3) when the numbers were not changed.
    const plus = exactScheme && String(Math.round(exactScheme.plus * 10000) / 10000) === f.plus ? exactScheme.plus : Number(f.plus);
    const minus = exactScheme && String(Math.round(exactScheme.minus * 10000) / 10000) === f.minus ? exactScheme.minus : Number(f.minus);
    const hasScheme = f.plus !== '' && f.minus !== '';
    const net = hasScheme ? netScore(c, { plus, minus, blank: Number(f.blank || 0) }) : null;
    const max = f.maxMarks ? Number(f.maxMarks) : null;
    return { c, bad, net, pct: net === null ? null : percentOfMax(net, max), q: net === null ? null : qualifies(net, max, f.qualifyingPercent ? Number(f.qualifyingPercent) : null), problem: countsProblem(c, f.questionCount ? Number(f.questionCount) : null), plus, minus };
  }, [f, tallies, qs, exactScheme]);

  if (!isNew && existing.isPending) return <Spinner />;
  if (!isNew && existing.isError) return <Notice tone="error">{errorMessage(existing.error)}</Notice>;
  const scheduled = existing.data?.status === 'SCHEDULED';
  const recording = f.status === 'DONE';

  const submit = () => {
    const num = (s: string) => (s.trim() === '' ? null : Number(s));
    save.mutate(
      {
        id: isNew ? null : id,
        kind: f.kind,
        testType: f.kind === 'TEST' ? (f.testType as never) : null,
        name: f.name,
        date: f.date,
        source: f.source as never,
        sourceDetail: f.sourceDetail || null,
        pyqYear: num(f.pyqYear),
        paperId: f.paperId || null,
        entry: f.entry,
        status: f.status,
        schemeId: f.schemeId || null,
        plus: f.plus === '' ? null : preview.plus,
        minus: f.minus === '' ? null : preview.minus,
        blank: num(f.blank),
        maxMarks: num(f.maxMarks),
        questionCount: num(f.questionCount),
        qualifyingPercent: num(f.qualifyingPercent),
        minutesAllowed: num(f.minutesAllowed),
        minutesTaken: num(f.minutesTaken),
        alreadyTimed: f.alreadyTimed,
        notes: f.notes || null,
        tallies: tallies.filter((t) => t.subjectId || t.nodeId).map((t) => ({ subjectId: t.subjectId || null, nodeId: t.nodeId, correct: n(t.correct), incorrect: n(t.incorrect), skipped: n(t.skipped) })),
        questions: qs.filter((q) => q.correctOption || q.myAnswer || q.result || q.nodeId || q.text).map((q) => ({
          questionId: q.questionId, nodeId: q.nodeId, ref: q.ref || null, typeId: q.typeId || null, difficulty: (q.difficulty || null) as never,
          correctOption: q.correctOption || null, myAnswer: q.myAnswer || null, result: (q.result || null) as never, mistake: (q.mistake || null) as never, confidence: (q.confidence || null) as never,
          text: q.text || null, options: q.options.some((o) => o.trim()) ? q.options : null, explanation: q.explanation || null,
        })),
      },
      { onSuccess: (r) => { void qc.invalidateQueries(); setLoaded(false); nav(`/prelims/set/${r.id}`, { replace: true }); } },
    );
  };

  const title = isNew ? (f.status === 'SCHEDULED' ? 'Schedule a test' : f.kind === 'TEST' ? 'Record a test' : 'Record practice') : scheduled ? `Record result · ${existing.data!.name}` : existing.data!.name;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={title} subtitle="Only what you actually attempted. Accuracy excludes skipped questions; negative marking affects the net score only." actions={<Link to={f.kind === 'TEST' ? '/prelims/tests' : '/prelims'} className="text-sm font-semibold text-primary underline">Back</Link>} />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {!isNew && existing.data && existing.data.status === 'DONE' && <SavedSummary id={id} />}

      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Name" htmlFor="s-name"><Input id="s-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={f.kind === 'TEST' ? 'e.g. Test series · Mock 3' : 'e.g. Polity PYQs 2019–23'} /></Field>
          <Field label="Date" htmlFor="s-date"><Input id="s-date" type="date" value={f.date} max={recording ? today : undefined} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Kind" htmlFor="s-kind">
            <select id="s-kind" className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Kind, testType: e.target.value === 'TEST' ? f.testType || 'FULL_GS1' : '' })} disabled={!isNew}>
              <option value="PRACTICE">Practice set</option><option value="TEST">Test / mock</option>
            </select>
          </Field>
          {f.kind === 'TEST' && (
            <Field label="Test type" htmlFor="s-type">
              <select id="s-type" className={sel} value={f.testType} onChange={(e) => { setF({ ...f, testType: e.target.value }); const s = schemes.data?.find((x) => x.name === (e.target.value === 'CSAT' ? 'UPSC CSAT' : 'UPSC GS-I')); if (s && isNew) applyScheme(s.id); }}>
                {Object.entries(TEST_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
          )}
          <Field label="Source" htmlFor="s-src">
            <select id="s-src" className={sel} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}>{Object.entries(SOURCE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
          {f.source === 'PYQ' ? (
            <Field label="PYQ year" htmlFor="s-year"><Input id="s-year" type="number" min="1979" max={today.slice(0, 4)} value={f.pyqYear} onChange={(e) => setF({ ...f, pyqYear: e.target.value })} /></Field>
          ) : (
            <Field label="Institute / book / series" htmlFor="s-detail"><Input id="s-detail" value={f.sourceDetail} onChange={(e) => setF({ ...f, sourceDetail: e.target.value })} /></Field>
          )}
          <Field label="Paper (optional)" htmlFor="s-paper">
            <select id="s-paper" className={sel} value={f.paperId} onChange={(e) => setF({ ...f, paperId: e.target.value })}>
              <option value="">—</option>{(papers.data ?? []).filter((p) => p.code.startsWith('PRE')).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          {isNew && f.kind === 'TEST' && (
            <Field label="Status" htmlFor="s-status">
              <select id="s-status" className={sel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as 'DONE' | 'SCHEDULED' })}><option value="DONE">Taken — record result</option><option value="SCHEDULED">Upcoming — schedule it</option></select>
            </Field>
          )}
        </div>

        <div className="mt-4 rounded-theme bg-surface-2 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Marking scheme" htmlFor="s-scheme">
              <select id="s-scheme" className={sel} value={f.schemeId} onChange={(e) => applyScheme(e.target.value)}>
                <option value="">{f.kind === 'TEST' ? 'Choose…' : 'None (no net score)'}</option>
                {schemes.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            {[['plus', '+ correct'], ['minus', '− wrong'], ['blank', 'unanswered'], ['questionCount', 'questions'], ['maxMarks', 'max marks'], ['qualifyingPercent', 'qualifying %']].map(([k, l]) => (
              <Field key={k} label={l!} htmlFor={`s-${k}`}><Input id={`s-${k}`} className="w-24" type="number" step="any" value={f[k as keyof typeof f] as string} onChange={(e) => setF({ ...f, [k!]: e.target.value })} /></Field>
            ))}
          </div>
          <p className="mt-1 text-xs text-ink-muted">This set stores these values; editing a scheme later never changes its score.{exactScheme && preview.minus !== Number(f.minus) ? ` Negative mark kept exact (${exactScheme.minus.toFixed(6)}).` : ''}</p>
        </div>

        {recording && (
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Minutes allowed" htmlFor="s-ma"><Input id="s-ma" className="w-24" type="number" min="1" value={f.minutesAllowed} onChange={(e) => setF({ ...f, minutesAllowed: e.target.value })} /></Field>
            <Field label="Minutes taken" htmlFor="s-mt" hint={f.alreadyTimed ? 'Not added to hours' : 'Added to your study hours once'}><Input id="s-mt" className="w-24" type="number" min="1" value={f.minutesTaken} onChange={(e) => setF({ ...f, minutesTaken: e.target.value })} /></Field>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={f.alreadyTimed} onChange={(e) => setF({ ...f, alreadyTimed: e.target.checked })} /> I timed this with the timer</label>
            <div className="ml-auto flex gap-1" role="radiogroup" aria-label="Entry mode">
              {(['TALLY', 'QUESTIONS'] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={f.entry === m} onClick={() => setF({ ...f, entry: m })} className={cn('rounded-full px-3 py-1 text-xs font-semibold', f.entry === m ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>
                  {m === 'TALLY' ? 'Counts per subject / topic' : 'Question by question'}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {recording && f.entry === 'TALLY' && (
        <Card>
          <CardTitle>Counts</CardTitle>
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Subject</th><th>Topic (optional)</th><th>Correct</th><th>Incorrect</th><th>Skipped</th><th /></tr></thead>
            <tbody>
              {tallies.map((t, i) => {
                const upd = (p: Partial<Tally>) => setTallies((prev) => prev.map((x, j) => (j === i ? { ...x, ...p } : x)));
                return (
                  <tr key={i} className="border-t border-line/60">
                    <td className="py-1.5 pr-2"><select aria-label={`Row ${i + 1} subject`} className={sel} value={t.subjectId} onChange={(e) => upd({ subjectId: e.target.value })}><option value="">{t.nodeId ? 'From topic' : 'Choose…'}</option>{subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
                    <td className="pr-2">{t.nodeId ? <span>{t.topic} <button className="text-xs underline" onClick={() => upd({ nodeId: null, topic: null })}>clear</button></span> : <TopicPicker placeholder="Search a topic…" onPick={(p) => upd({ nodeId: p.id, topic: p.title })} />}</td>
                    {(['correct', 'incorrect', 'skipped'] as const).map((k) => <td key={k} className="pr-2"><Input aria-label={`Row ${i + 1} ${k}`} className="h-9 w-20" type="number" min="0" value={t[k]} onChange={(e) => upd({ [k]: e.target.value })} /></td>)}
                    <td><button className="text-xs text-ink-muted underline" onClick={() => setTallies(tallies.filter((_, j) => j !== i))}>remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => setTallies([...tallies, blankTally()])}>Add row</Button>
        </Card>
      )}

      {recording && f.entry === 'QUESTIONS' && (
        <Card>
          <CardTitle>Questions</CardTitle>
          <p className="text-xs text-ink-muted">Pick the correct answer and yours — the result follows. Leave your answer blank for skipped. Paste the question text only if you want to re-attempt it later.</p>
          <div className="mt-2 flex flex-col">
            {qs.map((q, i) => {
              const upd = (p: Partial<Q>) => setQs((prev) => prev.map((x, j) => (j === i ? { ...x, ...p } : x)));
              let res: string | null = null;
              try { res = q.correctOption || q.myAnswer || q.result ? resultOf(q.correctOption || null, q.myAnswer || null, (q.result || null) as never) : null; } catch { res = null; }
              return (
                <div key={i} className="border-t border-line/60 py-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-6 font-semibold text-ink-muted">{i + 1}</span>
                    <div className="w-56">{q.nodeId ? <span className="text-sm">{q.topic} <button className="text-xs underline" onClick={() => upd({ nodeId: null, topic: null })}>clear</button></span> : <TopicPicker placeholder="Topic…" onPick={(p) => upd({ nodeId: p.id, topic: p.title })} />}</div>
                    <Input aria-label={`Q${i + 1} reference`} className="h-9 w-16" placeholder="Q no." value={q.ref} onChange={(e) => upd({ ref: e.target.value })} />
                    <span className="text-xs text-ink-muted">Key</span>
                    <OptionPick value={q.correctOption} onChange={(v) => upd({ correctOption: v })} label={`Q${i + 1} correct answer`} />
                    <span className="text-xs text-ink-muted">Mine</span>
                    <OptionPick value={q.myAnswer} onChange={(v) => upd({ myAnswer: v })} label={`Q${i + 1} my answer`} allowBlank />
                    {!q.correctOption && q.myAnswer && (
                      <select aria-label={`Q${i + 1} result`} className={sel} value={q.result} onChange={(e) => upd({ result: e.target.value })}><option value="">Result…</option><option value="CORRECT">Correct</option><option value="INCORRECT">Incorrect</option></select>
                    )}
                    {res && <Badge tone={res === 'CORRECT' ? 'success' : res === 'INCORRECT' ? 'warning' : 'muted'}>{res.toLowerCase()}</Badge>}
                    {res === 'INCORRECT' && <select aria-label={`Q${i + 1} mistake`} className={sel} value={q.mistake} onChange={(e) => upd({ mistake: e.target.value })}><option value="">Mistake…</option>{Object.entries(MISTAKE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                    {res && res !== 'SKIPPED' && <select aria-label={`Q${i + 1} confidence`} className={sel} value={q.confidence} onChange={(e) => upd({ confidence: e.target.value })}><option value="">Confidence…</option>{Object.entries(CONFIDENCE_LABEL).filter(([k]) => k !== 'none').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                    <select aria-label={`Q${i + 1} difficulty`} className={sel} value={q.difficulty} onChange={(e) => upd({ difficulty: e.target.value })}><option value="">Difficulty…</option>{['EASY', 'MEDIUM', 'HARD'].map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}</select>
                    <select aria-label={`Q${i + 1} type`} className={sel} value={q.typeId} onChange={(e) => upd({ typeId: e.target.value })}><option value="">Type…</option>{types.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                    <button className="text-xs underline" onClick={() => upd({ open: !q.open })}>{q.open ? 'hide text' : q.text ? 'text ✓' : 'add text'}</button>
                    <button className="text-xs text-ink-muted underline" onClick={() => setQs(qs.filter((_, j) => j !== i))}>remove</button>
                  </div>
                  {q.open && (
                    <div className="ml-8 mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                      <textarea aria-label={`Q${i + 1} text`} className="min-h-20 rounded-theme border border-line bg-surface p-2 text-sm md:col-span-2" placeholder="Question text (optional)" value={q.text} onChange={(e) => upd({ text: e.target.value })} />
                      {OPTIONS.map((o, k) => <Input key={o} aria-label={`Q${i + 1} option ${o}`} placeholder={`Option ${o}`} value={q.options[k] ?? ''} onChange={(e) => upd({ options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />)}
                      <textarea aria-label={`Q${i + 1} explanation`} className="min-h-16 rounded-theme border border-line bg-surface p-2 text-sm md:col-span-2" placeholder="Explanation (optional)" value={q.explanation} onChange={(e) => upd({ explanation: e.target.value })} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setQs([...qs, { ...blankQ(), nodeId: qs.at(-1)?.nodeId ?? null, topic: qs.at(-1)?.topic ?? null, difficulty: '' }])}>Add question</Button>
            <Button size="sm" variant="ghost" onClick={() => setQs([...qs, ...Array.from({ length: 5 }, () => ({ ...blankQ(), nodeId: qs.at(-1)?.nodeId ?? null, topic: qs.at(-1)?.topic ?? null }))])}>Add 5</Button>
          </div>
        </Card>
      )}

      <Card className="sticky bottom-0 z-10 flex flex-wrap items-center gap-4">
        {recording ? (
          <>
            <span className="text-sm"><strong>{preview.c.correct}</strong> correct · <strong>{preview.c.incorrect}</strong> incorrect · <strong>{preview.c.skipped}</strong> skipped</span>
            <span className="text-sm">Accuracy <strong>{metricText(accuracy(preview.c) as never)}</strong></span>
            {preview.net !== null && <span className="text-sm">Net <strong>{fmtMarks(preview.net)}</strong>{f.maxMarks ? ` / ${f.maxMarks}` : ''}{preview.pct !== null ? ` (${fmtMarks(preview.pct)}%)` : ''}</span>}
            {preview.q !== null && <Badge tone={preview.q ? 'success' : 'warning'}>{preview.q ? 'qualifies' : 'below qualifying'}</Badge>}
            {(preview.problem || preview.bad) && <span className="text-xs text-warning">{preview.bad ?? preview.problem}</span>}
          </>
        ) : <span className="text-sm text-ink-muted">Scheduled for {fmtDay(f.date)}. It appears on the Calendar, Today and the Dashboard until you record it.</span>}
        <div className="ml-auto flex gap-2">
          {!isNew && <Button variant="ghost" onClick={() => { if (window.confirm('Delete this set and its attempts? This cannot be undone.')) del.mutate({ id }, { onSuccess: () => { void qc.invalidateQueries(); nav(f.kind === 'TEST' ? '/prelims/tests' : '/prelims'); } }); }}>Delete</Button>}
          <Button onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : recording ? 'Save result' : 'Schedule'}</Button>
        </div>
      </Card>
    </div>
  );
}

function OptionPick({ value, onChange, label, allowBlank }: { value: string; onChange: (v: string) => void; label: string; allowBlank?: boolean }) {
  return (
    <div className="flex gap-0.5" role="radiogroup" aria-label={label}>
      {OPTIONS.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(value === o && allowBlank ? '' : o)} className={cn('h-8 w-7 rounded border text-xs font-semibold', value === o ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface')}>{o}</button>
      ))}
    </div>
  );
}

/** The saved figures (from the server) and the retention offer (D-080). */
function SavedSummary({ id }: { id: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const s = useQuery(trpc.practice.set.queryOptions({ id }));
  const offers = useQuery(trpc.practice.retentionOffers.queryOptions({ setId: id }));
  const add = useMutation(trpc.revision.addCheck.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  if (!s.data) return null;
  const d = s.data;
  return (
    <Card className="border-primary/30">
      <div className="flex flex-wrap items-baseline gap-4">
        <CardTitle>Saved result</CardTitle>
        <span className="text-sm">{d.counts.correct} ✓ · {d.counts.incorrect} ✗ · {d.counts.skipped} skipped</span>
        <span className="text-sm">Accuracy <strong>{metricText(d.accuracy as never)}</strong></span>
        {d.net !== null && <span className="text-sm">Net <strong>{fmtMarks(d.net)}</strong>{d.maxMarks ? ` / ${d.maxMarks}` : ''}{d.percentOfMax !== null ? ` (${fmtMarks(d.percentOfMax)}%)` : ''}</span>}
        {d.qualifies !== null && <Badge tone={d.qualifies ? 'success' : 'warning'}>{d.qualifies ? 'qualifies' : `below ${d.qualifyingPercent}% qualifying`}</Badge>}
        {d.sessionId && <Link to={`/tracker/log`} className="text-xs text-primary underline">{d.minutesTaken} min in study hours</Link>}
      </div>
      {d.problem && <Notice tone="error">{d.problem}</Notice>}
      {d.bySubject.length > 1 && (
        <table className="mt-2 w-full max-w-2xl text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Subject</th><th>Correct</th><th>Incorrect</th><th>Skipped</th><th>Accuracy</th><th>Net</th></tr></thead>
          <tbody>{d.bySubject.map((b) => <tr key={b.subject} className="border-t border-line/60 tabular-nums"><td className="py-1">{b.subject}</td><td>{b.counts.correct}</td><td>{b.counts.incorrect}</td><td>{b.counts.skipped}</td><td>{metricText(b.accuracy as never)}</td><td>{fmtMarks(b.net)}</td></tr>)}</tbody>
        </table>
      )}
      {offers.data && offers.data.length > 0 && (
        <div className="mt-3 rounded-theme bg-success/10 p-3 text-sm">
          <p className="font-semibold">Save as revision retention checks?</p>
          <ul className="mt-1">
            {offers.data.map((o) => (
              <li key={o.nodeId} className="flex items-center gap-2 py-1">
                <span className="flex-1">{o.title} · {o.counts.correct}/{o.counts.correct + o.counts.incorrect} right ({metricText(o.accuracy as never)})</span>
                {o.alreadySaved ? <span className="text-xs text-success">saved</span> : <Button size="sm" onClick={() => add.mutate({ nodeId: o.nodeId, check: { method: 'MCQ', correct: o.counts.correct, incorrect: o.counts.incorrect, skipped: o.counts.skipped }, date: o.date, notes: `From ${d.name}` })}>Save check</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

/** Remount per URL so moving between sets (or to "new") never carries one set's form into another. */
export function SetEditorRoute() {
  const { pathname, search } = useLocation();
  return <SetEditor key={pathname + search} />;
}
