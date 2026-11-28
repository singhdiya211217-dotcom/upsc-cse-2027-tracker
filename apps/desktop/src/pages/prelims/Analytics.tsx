/**
 * Prelims Practice → Analytics: accuracy, net score, splits by subject / topic
 * / difficulty / source / PYQ year / mistake / confidence, trends, weak topics
 * and repeated mistakes. Every number opens the records behind it.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from '../../components/Revision';
import { Badge, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText, metricValue } from '../../lib/format';
import { CONFIDENCE_LABEL, DIFFICULTY_LABEL, fmtMarks, MISTAKE_LABEL, SOURCE_LABEL, TEST_TYPE_LABEL } from '../../lib/practice';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type Dim = 'all' | 'subject' | 'topic' | 'difficulty' | 'source' | 'pyqYear' | 'mistake' | 'confidence' | 'week' | 'set';
type Filter = { from?: string | null; to?: string | null; kind?: 'PRACTICE' | 'TEST' | null; source?: 'COACHING' | 'PYQ' | 'BOOK' | 'OTHER' | null; difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | null };
type Row = { key: string; label: string; counts: { correct: number; incorrect: number; skipped: number }; accuracy: unknown; records: number; path?: string[]; subject?: string };

function Drill({ filter, dim, k, title, onClose }: { filter: Filter; dim: Dim; k: string; title: string; onClose: () => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.practice.drill.queryOptions({ filter, dim, key: k }));
  return (
    <Modal label={`Records behind ${title}`} onClose={onClose}>
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {!q.data ? <Spinner /> : (
        <>
          <p className="text-sm">{q.data.counts.correct} correct · {q.data.counts.incorrect} incorrect · {q.data.counts.skipped} skipped → accuracy <strong>{metricText(q.data.accuracy as never)}</strong> = {q.data.counts.correct} ÷ ({q.data.counts.correct} + {q.data.counts.incorrect}); skipped excluded.</p>
          <ul className="max-h-[60vh] overflow-y-auto text-sm">
            {q.data.records.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-2 border-b border-line/60 py-1.5">
                <span className="w-24 tabular-nums">{fmtDay(r.date)}</span>
                <span className="flex-1">
                  {r.kind === 'tally' ? <>Counts: {r.counts.correct} ✓ {r.counts.incorrect} ✗ {r.counts.skipped} –</> : <>{r.ref ?? 'Question'}{r.text ? ` · ${r.text.slice(0, 60)}` : ''} — <strong>{r.counts.correct ? 'correct' : r.counts.incorrect ? 'incorrect' : 'skipped'}</strong>{r.myAnswer ? ` (you ${r.myAnswer}${r.correctOption ? `, key ${r.correctOption}` : ''})` : ''}{r.mistake ? ` · ${MISTAKE_LABEL[r.mistake]}` : ''}</>}
                  <span className="text-xs text-ink-muted"> · {[r.subject, r.topic].filter(Boolean).join(' › ')}</span>
                </span>
                {r.setId ? <Link to={`/prelims/set/${r.setId}`} className="text-xs underline">{r.setName}</Link> : <span className="text-xs text-ink-muted">bank re-attempt</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

function Table({ title, rows, dim, label, onDrill, note }: { title: string; rows: Row[]; dim: Dim; label?: (r: Row) => string; onDrill: (dim: Dim, key: string, title: string) => void; note?: string }) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && <p className="text-xs text-ink-muted">{note}</p>}
      {rows.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Insufficient data.</p> : (
        <table className="mt-2 w-full text-sm">
          <tbody>
            {rows.map((r) => {
              const v = metricValue(r.accuracy as never);
              const name = label ? label(r) : r.label;
              return (
                <tr key={r.key} className="cursor-pointer border-t border-line/60 hover:bg-surface-2" onClick={() => onDrill(dim, r.key, `${title}: ${name}`)}>
                  <td className="py-1.5">{name}{r.path && r.path.length > 1 && <span className="block text-[11px] text-ink-muted">{r.subject} · {r.path.slice(0, -1).join(' › ')}</span>}</td>
                  <td className="w-40"><div className="h-2 rounded-full bg-surface-2"><div className={cn('h-2 rounded-full', v === null ? '' : v < 50 ? 'bg-warning' : 'bg-success')} style={{ width: `${v ?? 0}%` }} /></div></td>
                  <td className="w-20 text-right font-semibold tabular-nums">{metricText(r.accuracy as never)}</td>
                  <td className="w-32 text-right text-xs tabular-nums text-ink-muted">{r.counts.correct}/{r.counts.correct + r.counts.incorrect} · {r.counts.skipped} skip</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function PracticeAnalytics() {
  const trpc = useTRPC();
  const { today, addDays } = useToday();
  const [range, setRange] = useState<'all' | '30' | '90'>('all');
  const [f, setF] = useState<Filter>({});
  const filter: Filter = { ...f, ...(range === 'all' ? {} : { from: addDays(today, -Number(range) + 1), to: today }) };
  const q = useQuery(trpc.practice.analytics.queryOptions(filter));
  const [drill, setDrill] = useState<{ dim: Dim; key: string; title: string } | null>(null);
  const onDrill = (dim: Dim, key: string, title: string) => setDrill({ dim, key, title });
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold', on ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Practice analytics" subtitle="Accuracy = correct ÷ (correct + incorrect); skipped excluded. Negative marking changes net score, not accuracy. Difficulty is a filter, never a score change. Click any row to see its records." />
      <div className="flex flex-wrap gap-1">
        {(['all', '30', '90'] as const).map((r) => <button key={r} className={chip(range === r)} onClick={() => setRange(r)}>{r === 'all' ? 'All time' : `Last ${r} days`}</button>)}
        <span className="mx-2 border-l border-line" />
        {([null, 'PRACTICE', 'TEST'] as const).map((k) => <button key={k ?? 'any'} className={chip(f.kind === k || (!f.kind && !k))} onClick={() => setF({ ...f, kind: k })}>{k === null ? 'Practice + tests' : k === 'PRACTICE' ? 'Practice' : 'Tests'}</button>)}
        <span className="mx-2 border-l border-line" />
        {([null, 'COACHING', 'PYQ', 'BOOK', 'OTHER'] as const).map((s) => <button key={s ?? 'any'} className={chip(f.source === s || (!f.source && !s))} onClick={() => setF({ ...f, source: s })}>{s ? SOURCE_LABEL[s] : 'All sources'}</button>)}
        <span className="mx-2 border-l border-line" />
        {([null, 'EASY', 'MEDIUM', 'HARD'] as const).map((d) => <button key={d ?? 'any'} className={chip(f.difficulty === d || (!f.difficulty && !d))} onClick={() => setF({ ...f, difficulty: d })}>{d ? DIFFICULTY_LABEL[d] : 'Any difficulty'}</button>)}
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (() => {
        const a = q.data;
        const t = a.total.counts;
        return (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Card className="cursor-pointer p-4 hover:bg-surface-2" onClick={() => onDrill('all', 'all', 'All records')}>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Accuracy</p>
                <p className="mt-1 font-display text-3xl font-bold">{metricText(a.total.accuracy as never)}</p>
                <p className="text-xs text-ink-muted">{t.correct} of {t.correct + t.incorrect} attempted</p>
              </Card>
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Correct · incorrect · skipped</p>
                <p className="mt-1 font-display text-2xl font-bold tabular-nums">{t.correct} · {t.incorrect} · {t.skipped}</p>
                {t.correct + t.incorrect + t.skipped > 0 && <div className="mt-2 flex h-2 overflow-hidden rounded-full"><div className="bg-success" style={{ flex: t.correct }} /><div className="bg-warning" style={{ flex: t.incorrect }} /><div className="bg-line" style={{ flex: t.skipped }} /></div>}
              </Card>
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Tests · net score</p>
                {a.netTotal ? <><p className="mt-1 font-display text-2xl font-bold">{fmtMarks(a.netTotal.net / a.netTotal.tests)}</p><p className="text-xs text-ink-muted">average over {a.netTotal.tests} tests</p></> : <p className="mt-1 text-sm text-ink-muted">No tests in this view.</p>}
              </Card>
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Weak topics</p>
                <p className="mt-1 font-display text-3xl font-bold">{a.weakTopics.length}</p>
                <p className="text-xs text-ink-muted">below {a.rules.threshold}% with ≥{a.rules.minAttempts} attempted</p>
              </Card>
            </div>

            {a.tests.length > 0 && (
              <Card>
                <CardTitle>Test score progression</CardTitle>
                <div className="mt-3 flex items-end gap-2" style={{ height: 140 }}>
                  {a.tests.map((s) => {
                    const pct = s.percentOfMax ?? 0;
                    return (
                      <Link key={s.id} to={`/prelims/set/${s.id}`} className="flex h-full w-14 flex-col items-center justify-end gap-0.5" title={`${s.name} · ${fmtMarks(s.net)}${s.maxMarks ? ` / ${s.maxMarks}` : ''}`}>
                        <span className="text-[10px] tabular-nums">{fmtMarks(s.net)}</span>
                        <div className={cn('w-full rounded-sm', s.qualifies === false ? 'bg-warning' : 'bg-primary')} style={{ height: `${Math.max(2, pct)}px` }} />
                        <span className="w-full truncate text-center text-[10px] text-ink-muted">{fmtDay(s.date, { day: 'numeric', month: 'short' })}</span>
                        <span className="text-[9px] text-ink-muted">{TEST_TYPE_LABEL[s.testType ?? '']}</span>
                      </Link>
                    );
                  })}
                </div>
                <p className="text-xs text-ink-muted">Bar height = net as % of maximum marks.</p>
              </Card>
            )}

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Table title="By subject" rows={a.bySubject} dim="subject" onDrill={onDrill} />
              <Table title="Weekly accuracy" rows={a.weeks} dim="week" label={(r) => `Week of ${fmtDay(r.key, { day: 'numeric', month: 'short' })}`} onDrill={onDrill} />
              <Table title="Weak topics" rows={a.weakTopics} dim="topic" onDrill={onDrill} note={`Accuracy below ${a.rules.threshold}% with at least ${a.rules.minAttempts} attempted (editable in Settings → Prelims).`} />
              <Table title="By topic" rows={a.byTopic} dim="topic" onDrill={onDrill} note="Most-practised first." />
              <Table title="By difficulty" rows={a.byDifficulty} dim="difficulty" label={(r) => DIFFICULTY_LABEL[r.key] ?? r.key} onDrill={onDrill} note="Only questions entered one by one carry difficulty." />
              <Table title="By source" rows={a.bySource} dim="source" label={(r) => SOURCE_LABEL[r.key] ?? r.key} onDrill={onDrill} />
              <Table title="PYQs by year" rows={a.byPyqYear} dim="pyqYear" onDrill={onDrill} />
              <Table title="Accuracy by confidence" rows={a.byConfidence} dim="confidence" label={(r) => CONFIDENCE_LABEL[r.key] ?? r.key} onDrill={onDrill} note="How often sure answers, 50-50s and guesses turn out right." />
              <Table title="Mistake types" rows={a.byMistake} dim="mistake" label={(r) => `${MISTAKE_LABEL[r.key] ?? r.key} (${r.counts.incorrect})`} onDrill={onDrill} note="Wrong answers by the reason you tagged." />
              <Card>
                <CardTitle>Repeated mistakes</CardTitle>
                <p className="text-xs text-ink-muted">Questions answered wrong at least twice, and mistake types recurring in a topic.</p>
                {a.repeated.length === 0 && a.recurringMistakes.length === 0 ? <p className="mt-2 text-sm text-ink-muted">None yet.</p> : (
                  <ul className="mt-2 text-sm">
                    {a.repeated.map((r) => <li key={r.id} className="border-b border-line/60 py-1"><Link to="/prelims/bank" className="font-semibold hover:underline">{r.ref ?? 'Question'}</Link> {r.text ? `· ${r.text.slice(0, 50)}` : ''} <span className="text-xs text-ink-muted">· {r.topic}</span> <Badge tone="warning">wrong ×{r.wrong}</Badge></li>)}
                    {a.recurringMistakes.map((r) => <li key={`${r.nodeId}-${r.mistake}`} className="border-b border-line/60 py-1">{r.topic}: <strong>{MISTAKE_LABEL[r.mistake]}</strong> ×{r.count}</li>)}
                  </ul>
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
