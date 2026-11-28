/** Analytics → Charts: the 11 charts from the spec, filtered, from recorded data only (D-108). */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarRows, ChartCard, Columns, HeatCell, HeatLegend, Line100 } from '../../components/Charts';
import { Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtDay, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type Preset = 'week' | 'month' | 'lastMonth' | 'all' | 'custom';
const sel = 'h-8 rounded-theme border border-line bg-surface px-2 text-xs';
const short = (d: string) => fmtDay(d, { day: 'numeric', month: 'short' });

export function ChartsPage() {
  const trpc = useTRPC();
  const { today, weekStart, addDays } = useToday();
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const [subjectId, setSubjectId] = useState('');
  const [paperId, setPaperId] = useState('');
  const [stage, setStage] = useState('');
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const monthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(monthStart, -1);
  const range = preset === 'week' ? { from: weekStart, to: today } : preset === 'month' ? { from: monthStart, to: today } : preset === 'lastMonth' ? { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd } : preset === 'all' ? { from: addDays(today, -365), to: today } : custom;
  const q = useQuery(trpc.analytics.charts.queryOptions({ ...range, subjectId: subjectId || null, paperId: paperId || null, stage: (stage || null) as never }));
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold', on ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Charts" subtitle="Every chart reads your records; hover any mark for its value, or switch a chart to its table. Empty ranges stay empty." />
      <div className="flex flex-wrap items-center gap-1">
        {([['week', 'This week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['all', 'All time (12 months)'], ['custom', 'Custom']] as const).map(([k, l]) => <button key={k} className={chip(preset === k)} onClick={() => setPreset(k)}>{l}</button>)}
        {preset === 'custom' && <><Input type="date" className="h-8 w-36" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" /><Input type="date" className="h-8 w-36" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" /></>}
        <span className="mx-2 border-l border-line" />
        <select aria-label="Subject" className={sel} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">All subjects</option>{subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Paper" className={sel} value={paperId} onChange={(e) => setPaperId(e.target.value)}><option value="">All papers</option>{papers.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select aria-label="Stage" className={sel} value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All stages</option><option value="PRELIMS">Prelims</option><option value="MAINS">Mains</option></select>
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (() => {
        const c = q.data;
        const hoursEmpty = c.weeklyHours.every((w) => w.actualSeconds === 0);
        const maxMin = Math.max(c.streakMinutes, ...c.consistency.map((d) => d.minutes));
        const months = [...new Set(c.consistency.map((d) => d.date.slice(0, 7)))];
        return (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title="1 · Subject-wise completion" note="Solid = complete topics (weighted); light = partial checklist progress." empty={!c.subjectCompletion.length} table={{ head: ['Subject', 'Complete %', 'Partial %', 'Topics'], rows: c.subjectCompletion.map((s) => [s.subject, s.completion === null ? '—' : s.completion.toFixed(1), s.partial === null ? '—' : s.partial.toFixed(1), `${s.complete}/${s.topics}`]) }}>
              <BarRows rows={c.subjectCompletion.map((s) => ({ key: s.key, label: s.subject, value: s.completion, secondary: s.partial, tip: `${s.subject}: ${s.complete} of ${s.topics} topics complete (${s.completion?.toFixed(1) ?? '—'}%), partial ${s.partial?.toFixed(1) ?? '—'}%` }))} />
            </ChartCard>
            <ChartCard title="2 · Weekly study hours" empty={hoursEmpty} table={{ head: ['Week of', 'Hours'], rows: c.weeklyHours.map((w) => [w.weekStart, (w.actualSeconds / 3600).toFixed(1)]) }}>
              <Columns data={c.weeklyHours.map((w) => ({ label: short(w.weekStart), value: w.actualSeconds / 3600, tip: `Week of ${fmtDay(w.weekStart)}: ${fmtDuration(w.actualSeconds)}` }))} format={(v) => `${v.toFixed(1)} h`} />
            </ChartCard>
            {(['PRELIMS', 'MAINS'] as const).map((s, i) => (
              <ChartCard key={s} title={`${3 + i} · ${s === 'PRELIMS' ? 'Prelims' : 'Mains'} readiness trend`} note="Daily snapshots only; days without a number (insufficient data) are gaps." empty={c.readinessTrend[s].every((p) => p.score === null)} table={{ head: ['Date', 'Score', 'Status'], rows: c.readinessTrend[s].map((p) => [p.date, p.score === null ? '—' : Math.round(p.score), p.status]) }}>
                <Line100 points={c.readinessTrend[s].map((p) => ({ x: short(p.date), y: p.score, tip: `${fmtDay(p.date)}: ${p.score === null ? 'insufficient data' : Math.round(p.score)}` }))} />
              </ChartCard>
            ))}
            <ChartCard title="5 · Planned versus actual hours" note="Filled bar = actual; dashed outline = planned (your targets, rest days excluded)." empty={hoursEmpty} table={{ head: ['Week of', 'Actual h', 'Planned h'], rows: c.weeklyHours.map((w) => [w.weekStart, (w.actualSeconds / 3600).toFixed(1), (w.plannedSeconds / 3600).toFixed(1)]) }}>
              <Columns data={c.weeklyHours.map((w) => ({ label: short(w.weekStart), value: w.actualSeconds / 3600, compare: w.plannedSeconds / 3600, tip: `Week of ${fmtDay(w.weekStart)}: actual ${fmtDuration(w.actualSeconds)} of planned ${fmtDuration(w.plannedSeconds)}` }))} format={(v) => `${v.toFixed(1)} h`} />
            </ChartCard>
            <ChartCard title="6 · Study time by subject" empty={!c.timeBySubject.length} table={{ head: ['Subject', 'Time'], rows: c.timeBySubject.map((s) => [s.key, fmtDuration(s.seconds)]) }}>
              <BarRows unit=" h" max={Math.max(...c.timeBySubject.map((s) => s.seconds / 3600), 1)} rows={c.timeBySubject.map((s) => ({ label: s.key, value: s.seconds / 3600, tip: `${s.key}: ${fmtDuration(s.seconds)}` }))} />
            </ChartCard>
            <ChartCard title="7 · MCQ accuracy trend" note="Correct ÷ (correct + incorrect) per week; skipped excluded." empty={!c.mcqAccuracy.length} table={{ head: ['Week of', 'Accuracy %', 'Attempted'], rows: c.mcqAccuracy.map((w) => [w.weekStart, w.accuracy === null ? '—' : w.accuracy.toFixed(1), w.attempted]) }}>
              <Line100 points={c.mcqAccuracy.map((w) => ({ x: short(w.weekStart), y: w.accuracy, tip: `Week of ${fmtDay(w.weekStart)}: ${w.accuracy?.toFixed(1) ?? '—'}% over ${w.attempted} attempted` }))} />
            </ChartCard>
            <ChartCard title="8 · Revision completion" note="Filled = revisions done; dashed outline = done + missed that week." empty={!c.revisionTrend.length} table={{ head: ['Week of', 'Done', 'Missed'], rows: c.revisionTrend.map((w) => [w.weekStart, w.done, w.missed]) }}>
              <Columns data={c.revisionTrend.map((w) => ({ label: short(w.weekStart), value: w.done, compare: w.done + w.missed, tip: `Week of ${fmtDay(w.weekStart)}: ${w.done} done, ${w.missed} missed` }))} />
            </ChartCard>
            <ChartCard title="9 · Chapter-wise progress" note="Darker = more of the chapter complete (weighted)." empty={!c.chapterHeatmap.length} table={{ head: ['Subject', 'Chapter', 'Complete %'], rows: c.chapterHeatmap.flatMap((s) => s.chapters.map((ch) => [s.subject, ch.title, ch.completion === null ? '—' : ch.completion.toFixed(1)])) }}>
              <div className="flex max-h-80 flex-col gap-2 overflow-y-auto">
                {c.chapterHeatmap.map((s) => (
                  <div key={s.key}>
                    <Link to={`/syllabus/subject/${s.key}`} className="text-xs font-semibold hover:underline">{s.subject}</Link>
                    <div className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(1.5rem,1fr))] gap-0.5">{s.chapters.map((ch) => <HeatCell key={ch.nodeId} value={ch.completion} max={100} tip={`${ch.title}: ${ch.completion?.toFixed(1) ?? '—'}% of ${ch.topics} topics`} />)}</div>
                  </div>
                ))}
                <HeatLegend low="0%" high="100%" />
              </div>
            </ChartCard>
            <ChartCard title="10 · Monthly consistency" note={`Minutes studied per day; your study-day threshold is ${c.streakMinutes} min. ${c.filter.hoursFrom !== range.from ? 'Showing the last 400 days.' : ''}`} empty={hoursEmpty} table={{ head: ['Date', 'Minutes', 'Rest day'], rows: c.consistency.map((d) => [d.date, d.minutes, d.rest ? 'yes' : '']) }}>
              <div className="flex flex-col gap-2">
                {months.map((m) => (
                  <div key={m}>
                    <p className="text-[10px] font-semibold text-ink-muted">{new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</p>
                    <div className="grid grid-cols-[repeat(31,minmax(0,1fr))] gap-0.5">{c.consistency.filter((d) => d.date.startsWith(m)).map((d) => <HeatCell key={d.date} value={d.minutes || null} max={maxMin} label={d.rest ? '☾' : undefined} tip={`${fmtDay(d.date)}: ${d.minutes} min${d.rest ? ' (rest day)' : ''}${d.minutes >= c.streakMinutes ? ' — study day' : ''}`} />)}</div>
                  </div>
                ))}
                <HeatLegend low="0 min" high={`${maxMin} min`} />
              </div>
            </ChartCard>
            <ChartCard title="11 · Mock-test score progression" note="Each test as % of its maximum — ● Prelims (net) · ■ Mains (% of paper). Points are not joined: they are different papers. Click one to open it." empty={!c.mockProgression.length} table={{ head: ['Date', 'Test', 'Kind', '%'], rows: c.mockProgression.map((t) => [t.date, t.label, t.kind, t.percent.toFixed(1)]) }}>
              <Line100 points={c.mockProgression.map((t) => ({ x: short(t.date), y: Math.max(0, Math.min(100, t.percent)), tip: `${fmtDay(t.date)} · ${t.label} (${t.kind === 'PRELIMS' ? 'Prelims' : 'Mains'}): ${t.percent.toFixed(1)}%`, shape: t.kind === 'MAINS' ? ('square' as const) : ('circle' as const) }))} connect={false} onPoint={(i) => { window.location.hash = `#${c.mockProgression[i]!.link}`; }} />
            </ChartCard>
          </div>
        );
      })()}
    </div>
  );
}
