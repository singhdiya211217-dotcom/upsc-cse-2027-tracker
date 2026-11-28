/** Analytics → Readiness (three separate scores) and Weak areas & recommendations. D-101–D-108. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartCard, Line100 } from '../../components/Charts';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtDay } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export const STAGE_LABEL = { PRELIMS: 'Prelims', MAINS: 'Mains', INTERVIEW: 'Interview' } as const;
export const STATUS_TEXT = { INSUFFICIENT: 'Insufficient data', PROVISIONAL: 'Provisional', READY: 'Based on enough evidence' } as const;
const STATUS_TONE = { INSUFFICIENT: 'muted', PROVISIONAL: 'warning', READY: 'success' } as const;
const SIGNAL_LABEL: Record<string, string> = { MCQ_LOW: 'Low MCQ accuracy', REPEATED_MISTAKES: 'Repeated mistakes', RETENTION_POOR: 'Poor retention', REVISION_OVERDUE: 'Overdue revisions', COVERAGE_LOW: 'Coverage lagging', MAINS_LOW: 'Low Mains marks', PRACTICE_LOW: 'Too little practice', WEAK_TOPICS: 'Weak topics' };
const r1 = (v: number | null) => (v === null ? '—' : String(Math.round(v * 10) / 10));

type Stage = 'PRELIMS' | 'MAINS' | 'INTERVIEW';

export function ReadinessPage() {
  const trpc = useTRPC();
  const q = useQuery(trpc.analytics.readiness.queryOptions());
  const [open, setOpen] = useState<Stage | null>('PRELIMS');
  if (q.isPending) return <Spinner label="Working out your scores…" />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const d = q.data;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Readiness" subtitle="Three separate scores — never combined. Each is a weighted average of components that have enough evidence; missing components are listed, never filled in. Syllabus completion is not readiness." actions={<Link to="/settings/readiness" className="text-sm font-semibold text-primary underline">Weights & evidence rules</Link>} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {(['PRELIMS', 'MAINS', 'INTERVIEW'] as const).map((s) => {
          const x = d[s];
          return (
            <button key={s} onClick={() => setOpen(s)} className={cn('rounded-theme border bg-surface p-4 text-left shadow-card', open === s ? 'border-primary' : 'border-line')}>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{STAGE_LABEL[s]} readiness</p>
              <p className="mt-1 font-display text-4xl font-bold">{x.score === null ? '—' : Math.round(x.score)}{x.score !== null && <span className="text-base text-ink-muted"> / 100</span>}</p>
              <Badge tone={STATUS_TONE[x.status]}>{STATUS_TEXT[x.status]}</Badge>
              <p className="mt-1 text-xs text-ink-muted">{Math.round(x.coveredWeight * 100)}% of the weight has enough evidence</p>
            </button>
          );
        })}
      </div>
      {open && (() => {
        const x = d[open];
        return (
          <Card>
            <div className="flex flex-wrap items-baseline gap-2">
              <CardTitle>{STAGE_LABEL[open]}: how this is calculated</CardTitle>
              <span className="text-xs text-ink-muted">{x.method}</span>
            </div>
            {x.missing.length > 0 && <p className="mt-1 text-sm">Missing evidence: <strong>{x.missing.join(', ')}</strong>.</p>}
            {x.extra && <p className="mt-1 text-xs text-ink-muted">{x.extra}</p>}
            <table className="mt-3 w-full text-sm [&_td]:pr-3 [&_th]:pr-3">
              <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Component</th><th>Weight</th><th>Value</th><th>Evidence</th><th>Counts?</th><th>How</th></tr></thead>
              <tbody>{x.components.map((c) => (
                <tr key={c.key} className="border-t border-line/60 align-top">
                  <td className="py-1.5"><Link to={c.link} className="font-semibold hover:underline">{c.label}</Link></td>
                  <td className="tabular-nums">{c.weight}</td>
                  <td className="font-semibold tabular-nums">{r1(c.value)}</td>
                  <td className="text-xs tabular-nums">{c.evidence} {c.evidenceUnit} <span className="text-ink-muted">(need {c.minimum})</span></td>
                  <td>{c.enough ? <Badge tone="success">yes</Badge> : <Badge>not yet</Badge>}</td>
                  <td className="max-w-md text-xs text-ink-muted">{c.formula}</td>
                </tr>
              ))}</tbody>
            </table>
          </Card>
        );
      })()}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {(['PRELIMS', 'MAINS', 'INTERVIEW'] as const).map((s) => {
          const h = d.history[s];
          const pts = h.map((p) => ({ x: fmtDay(p.date, { day: 'numeric', month: 'short' }), y: p.score, tip: `${fmtDay(p.date)}: ${p.score === null ? STATUS_TEXT[p.status as keyof typeof STATUS_TEXT] : `${Math.round(p.score)} (${STATUS_TEXT[p.status as keyof typeof STATUS_TEXT].toLowerCase()})`}` }));
          return (
            <ChartCard key={s} title={`${STAGE_LABEL[s]} readiness trend`} note="One snapshot a day, from the first day the app saved one — nothing back-filled." empty={h.every((p) => p.score === null)} table={{ head: ['Date', 'Score', 'Status'], rows: h.map((p) => [p.date, p.score === null ? '—' : Math.round(p.score), STATUS_TEXT[p.status as keyof typeof STATUS_TEXT]]) }}>
              {h.filter((p) => p.score !== null).length < 2 ? <p className="py-4 text-center text-sm text-ink-muted">{s === 'INTERVIEW' ? 'Shown as a score above until there is a trend.' : 'A trend appears after two days with a score.'}</p> : <Line100 points={pts} />}
            </ChartCard>
          );
        })}
      </div>
    </div>
  );
}

export function WeakPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const w = useQuery(trpc.analytics.weak.queryOptions());
  const r = useQuery(trpc.analytics.recommendations.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const add = useMutation(trpc.analytics.addToToday.mutationOptions(inv));
  const dismiss = useMutation(trpc.analytics.dismiss.mutationOptions(inv));
  const err = [add, dismiss].find((m) => m.isError);
  const signals = (sig: { kind: string; detail: string; link: string }[]) => <ul className="mt-1 text-xs">{sig.map((s, i) => <li key={i}><Link to={s.link} className="hover:underline"><strong>{SIGNAL_LABEL[s.kind]}</strong>: {s.detail}</Link></li>)}</ul>;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Weak areas & recommendations" subtitle={`Every item lists the evidence behind it. ${w.data?.rule ?? ''}`} />
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      <Card>
        <CardTitle>Recommendations</CardTitle>
        {r.isPending ? <Spinner /> : !r.data?.length ? <p className="mt-2 text-sm text-ink-muted">Nothing to recommend from the current records — no recommendation is made without evidence.</p> : (
          <ul className="mt-1">{r.data.map((x) => (
            <li key={x.key} className="flex flex-wrap items-center gap-3 border-t border-line/60 py-2 text-sm">
              <div className="min-w-0 flex-1"><Link to={x.link} className="font-semibold hover:underline">{x.title}</Link><p className="text-xs text-ink-muted">{x.evidence}</p></div>
              {x.plannedTask ? <Badge tone="success">on your plan {fmtDay(x.plannedTask.date)}</Badge> : <Button size="sm" variant="secondary" onClick={() => add.mutate({ key: x.key })}>Add to Today</Button>}
              <button className="text-xs text-ink-muted underline" onClick={() => dismiss.mutate({ key: x.key })} title="Hidden for 7 days; returns only if the evidence is still there">not now</button>
            </li>
          ))}</ul>
        )}
      </Card>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardTitle>Subjects</CardTitle>
          {w.isPending ? <Spinner /> : !w.data?.subjects.length ? <p className="mt-2 text-sm text-ink-muted">No weak or watch subjects from the current records.</p> : (
            <ul className="mt-1">{w.data.subjects.map((s) => <li key={s.subjectId} className="border-t border-line/60 py-2 text-sm"><div className="flex items-center gap-2"><Link to={`/syllabus/subject/${s.key}`} className="font-semibold hover:underline">{s.subject}</Link><Badge tone={s.level === 'WEAK' ? 'warning' : 'muted'}>{s.level === 'WEAK' ? 'weak' : 'watch'}</Badge></div>{signals(s.signals)}</li>)}</ul>
          )}
        </Card>
        <Card>
          <CardTitle>Chapters</CardTitle>
          {w.isPending ? <Spinner /> : !w.data?.chapters.length ? <p className="mt-2 text-sm text-ink-muted">No weak or watch chapters from the current records.</p> : (
            <ul className="mt-1">{w.data.chapters.map((c) => <li key={c.nodeId} className="border-t border-line/60 py-2 text-sm"><div className="flex items-center gap-2"><span className="font-semibold">{c.title}</span><span className="text-xs text-ink-muted">{c.subject}</span><Badge tone={c.level === 'WEAK' ? 'warning' : 'muted'}>{c.level === 'WEAK' ? 'weak' : 'watch'}</Badge></div>{signals(c.signals)}</li>)}</ul>
          )}
        </Card>
      </div>
    </div>
  );
}
