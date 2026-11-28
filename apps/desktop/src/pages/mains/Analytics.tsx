/** Mains Answer Writing → Analytics: normalised marks, papers, topics, directives, dimensions, coverage. Every row drills down. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../components/Revision';
import { Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { PAPER_SHORT } from '../../lib/format';
import { DIMENSIONS, EVALUATOR_LABEL, fmtNum, fmtPctN } from '../../lib/mains';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';
import { AnswerTable } from './Lists';

type Dim = 'all' | 'paper' | 'subject' | 'topic' | 'directive' | 'evaluator' | 'week' | 'source';
type Row = { key: string; label: string; answers: number; marked: number; averagePercent: number | null; minutesPerMark: number | null };
type Filter = { from?: string | null; to?: string | null; evaluator?: 'SELF' | 'COACHING' | 'MENTOR' | 'PEER' | null };

function Drill({ filter, dim, k, title, onClose }: { filter: Filter; dim: Dim; k: string; title: string; onClose: () => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.mains.drill.queryOptions({ filter, dim, key: k }));
  return (
    <Modal label={`Answers behind ${title}`} onClose={onClose}>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {!q.data ? <Spinner /> : (
        <>
          <p className="text-sm">{q.data.answers.length} answers, {q.data.marked} marked → average <strong>{fmtPctN(q.data.averagePercent)}</strong> (mean of each answer’s marks ÷ max).</p>
          <div className="max-h-[60vh] overflow-y-auto"><AnswerTable rows={q.data.answers} /></div>
        </>
      )}
    </Modal>
  );
}

function Table({ title, rows, dim, onDrill, label, note }: { title: string; rows: Row[]; dim: Dim; onDrill: (d: Dim, k: string, t: string) => void; label?: (r: Row) => string; note?: string }) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
      {rows.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Insufficient data.</p> : (
        <table className="mt-2 w-full text-sm"><tbody>
          {rows.map((r) => {
            const name = label ? label(r) : r.label;
            return (
              <tr key={r.key} className="cursor-pointer border-t border-line/60 hover:bg-surface-2" onClick={() => onDrill(dim, r.key, `${title}: ${name}`)}>
                <td className="py-1.5">{name}</td>
                <td className="w-36"><div className="h-2 rounded-full bg-surface-2"><div className={cn('h-2 rounded-full', (r.averagePercent ?? 0) < 40 ? 'bg-warning' : 'bg-success')} style={{ width: `${r.averagePercent ?? 0}%` }} /></div></td>
                <td className="w-16 text-right font-semibold tabular-nums">{fmtPctN(r.averagePercent)}</td>
                <td className="w-40 text-right text-xs tabular-nums text-ink-muted">{r.marked}/{r.answers} marked{r.minutesPerMark !== null ? ` · ${r.minutesPerMark.toFixed(2)} min/mark` : ''}</td>
              </tr>
            );
          })}
        </tbody></table>
      )}
    </Card>
  );
}

export function MainsAnalytics() {
  const trpc = useTRPC();
  const { today, addDays } = useToday();
  const [range, setRange] = useState<'all' | '30' | '90'>('all');
  const [evaluator, setEvaluator] = useState<Filter['evaluator']>(null);
  const filter: Filter = { evaluator, ...(range === 'all' ? {} : { from: addDays(today, -Number(range) + 1), to: today }) };
  const q = useQuery(trpc.mains.analytics.queryOptions(filter));
  const [drill, setDrill] = useState<{ dim: Dim; key: string; title: string } | null>(null);
  const onDrill = (dim: Dim, key: string, title: string) => setDrill({ dim, key, title });
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold', on ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Mains analytics" subtitle="All averages use normalised % (marks ÷ max), so 10-, 15-, 20-mark answers and 125-mark essays compare fairly. Self-evaluation is yours; marks show who gave them. Click any row for its answers." />
      <div className="flex flex-wrap gap-1">
        {(['all', '30', '90'] as const).map((r) => <button key={r} className={chip(range === r)} onClick={() => setRange(r)}>{r === 'all' ? 'All time' : `Last ${r} days`}</button>)}
        <span className="mx-2 border-l border-line" />
        {([null, 'SELF', 'COACHING', 'MENTOR', 'PEER'] as const).map((e) => <button key={e ?? 'any'} className={chip(evaluator === e)} onClick={() => setEvaluator(e)}>{e ? `Marked by ${EVALUATOR_LABEL[e]!.toLowerCase()}` : 'Any marker'}</button>)}
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (() => {
        const a = q.data;
        const maxDimWeeks = a.dimensionWeeks.slice(-8);
        return (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Card className="cursor-pointer p-4 hover:bg-surface-2" onClick={() => onDrill('all', 'all', 'All answers')}>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Average marks</p>
                <p className="mt-1 font-display text-3xl font-bold">{fmtPctN(a.total.averagePercent)}</p>
                <p className="text-xs text-ink-muted">{a.total.marked} of {a.total.answers} answers marked</p>
              </Card>
              <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Time per mark</p><p className="mt-1 font-display text-3xl font-bold">{a.total.minutesPerMark === null ? '—' : a.total.minutesPerMark.toFixed(2)}</p><p className="text-xs text-ink-muted">minutes, answers with time recorded</p></Card>
              <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Strongest</p>{a.ranked.strongest.length ? a.ranked.strongest.map((d) => <p key={d.key} className="text-sm">{d.label} <strong>{d.average.toFixed(1)}</strong></p>) : <p className="text-sm text-ink-muted">No ratings yet.</p>}</Card>
              <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Weakest</p>{a.ranked.weakest.length ? a.ranked.weakest.map((d) => <p key={d.key} className="text-sm">{d.label} <strong>{d.average.toFixed(1)}</strong></p>) : <p className="text-sm text-ink-muted">No ratings yet.</p>}</Card>
            </div>

            <Card>
              <CardTitle>Self-evaluation by dimension</CardTitle>
              <p className="text-xs text-ink-muted">Average of 1–5 ratings ("not applicable" excluded); the last columns show recent weeks.</p>
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-xs text-ink-muted"><tr><th className="py-1">Dimension</th><th>Average</th><th>Ratings</th>{maxDimWeeks.map((w) => <th key={w.weekStart} className="text-center">{fmtDay(w.weekStart, { day: 'numeric', month: 'short' })}</th>)}</tr></thead>
                <tbody>{DIMENSIONS.map((d) => {
                  const row = a.dimensions.find((x) => x.key === d.key)!;
                  return (
                    <tr key={d.key} className="border-t border-line/60">
                      <td className="py-1.5">{d.label}</td>
                      <td className="w-40"><div className="flex items-center gap-2"><div className="h-2 w-24 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-primary" style={{ width: `${((row.average ?? 0) / 5) * 100}%` }} /></div><span className="font-semibold tabular-nums">{row.average === null ? '—' : row.average.toFixed(1)}</span></div></td>
                      <td className="text-xs text-ink-muted">{row.ratings}</td>
                      {maxDimWeeks.map((w) => <td key={w.weekStart} className="text-center tabular-nums text-xs">{w[d.key] === null ? '·' : (w[d.key] as number).toFixed(1)}</td>)}
                    </tr>
                  );
                })}</tbody>
              </table>
            </Card>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Table title="By paper" rows={a.byPaper} dim="paper" onDrill={onDrill} />
              <Table title="Weekly average" rows={a.weeks} dim="week" label={(r) => `Week of ${fmtDay(r.key, { day: 'numeric', month: 'short' })}`} onDrill={onDrill} note="Improvement over time." />
              <Table title="By directive" rows={a.byDirective} dim="directive" onDrill={onDrill} />
              <Table title="By subject" rows={a.bySubject} dim="subject" onDrill={onDrill} />
              <Table title="By topic" rows={a.byTopic} dim="topic" onDrill={onDrill} note="Most-answered first." />
              <Table title="By who marked" rows={a.byEvaluator} dim="evaluator" label={(r) => EVALUATOR_LABEL[r.key] ?? r.key} onDrill={onDrill} note="Compare your own marks with an evaluator's." />
              <Card>
                <CardTitle>Topic coverage by paper</CardTitle>
                <p className="text-xs text-ink-muted">Topics with at least one answer ÷ topics mapped to the paper (linked topics counted once; an answer on a chapter covers its topics).</p>
                <table className="mt-2 w-full text-sm"><tbody>{a.coverage.map((c) => (
                  <tr key={c.code} className="border-t border-line/60"><td className="py-1.5">{PAPER_SHORT[c.code] ?? c.name}</td><td className="w-36"><div className="h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-accent" style={{ width: `${c.total ? (c.covered / c.total) * 100 : 0}%` }} /></div></td><td className="w-28 text-right text-xs tabular-nums">{c.covered} / {c.total}</td></tr>
                ))}</tbody></table>
              </Card>
              <Card>
                <CardTitle>Test papers</CardTitle>
                {a.papers.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No papers in this view.</p> : (
                  <table className="mt-2 w-full text-sm"><tbody>{a.papers.map((p) => (
                    <tr key={p.id} className="border-t border-line/60"><td className="py-1.5 tabular-nums">{fmtDay(p.date)}</td><td><Link to={`/mains/paper/${p.id}`} className="hover:underline">{p.name}</Link></td><td className="text-right tabular-nums">{p.marks === null ? '—' : `${fmtNum(p.marks)}${p.maxMarks ? ` / ${fmtNum(p.maxMarks)}` : ''}`}</td><td className="w-20 text-right font-semibold tabular-nums">{fmtPctN(p.ofPaper ?? p.ofAnswered)}</td></tr>
                  ))}</tbody></table>
                )}
              </Card>
            </div>
          </>
        );
      })()}
      {drill && <Drill filter={filter} dim={drill.dim} k={drill.key} title={drill.title} onClose={() => setDrill(null)} />}
    </div>
  );
}
