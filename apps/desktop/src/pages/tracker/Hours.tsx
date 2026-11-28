/** Study Tracker → Hours: actual vs planned, splits, consistency and streaks. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, CardTitle, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtPct, metricText } from '../../lib/format';
import { ACTIVITY_LABEL, fmtDay, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type Preset = 'week' | 'lastWeek' | 'month' | 'lastMonth' | 'custom';

function monthBounds(today: string, offset: number) {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const last = new Date(Date.UTC(y, m + offset, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

export function Hours() {
  const trpc = useTRPC();
  const { today, weekStart, addDays } = useToday();
  const [preset, setPreset] = useState<Preset>('week');
  const [custom, setCustom] = useState({ from: addDays(today, -13), to: today });
  const range =
    preset === 'week' ? { from: weekStart, to: addDays(weekStart, 6) }
    : preset === 'lastWeek' ? { from: addDays(weekStart, -7), to: addDays(weekStart, -1) }
    : preset === 'month' ? monthBounds(today, 0)
    : preset === 'lastMonth' ? monthBounds(today, -1)
    : custom;
  const q = useQuery(trpc.time.hours.queryOptions(range));
  const [drill, setDrill] = useState(false);
  const sessions = useQuery({ ...trpc.time.sessions.queryOptions(range), enabled: drill });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Hours" subtitle="Actual time from your sessions, compared with planned time from your daily and weekly targets." />
      <div className="flex flex-wrap items-center gap-1">
        {([['week', 'This week'], ['lastWeek', 'Last week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['custom', 'Custom']] as const).map(([k, v]) => (
          <button key={k} onClick={() => setPreset(k)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', preset === k ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{v}</button>
        ))}
        {preset === 'custom' && (
          <span className="ml-2 flex items-center gap-1">
            <Input type="date" className="h-8 w-40" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} aria-label="From" />
            <span>to</span>
            <Input type="date" className="h-8 w-40" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} aria-label="To" />
          </span>
        )}
        <span className="ml-auto text-sm text-ink-muted">{fmtDay(range.from)} – {fmtDay(range.to)}</span>
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Actual</p><p className="mt-1 font-display text-2xl font-bold">{fmtDuration(q.data.totalActualSeconds)}</p>
              <button className="text-xs font-semibold text-primary underline" onClick={() => setDrill((v) => !v)}>{drill ? 'Hide sessions' : 'See the sessions'}</button></Card>
            <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Planned</p><p className="mt-1 font-display text-2xl font-bold">{fmtDuration(q.data.totalPlannedSeconds)}</p>
              <p className="text-xs text-ink-muted">{q.data.totalPlannedSeconds ? fmtPct(Math.min(100, (q.data.totalActualSeconds / q.data.totalPlannedSeconds) * 100)) + ' achieved' : 'No plan'}{q.data.totalActualSeconds > q.data.totalPlannedSeconds && q.data.totalPlannedSeconds ? ` (+${fmtPct(((q.data.totalActualSeconds - q.data.totalPlannedSeconds) / q.data.totalPlannedSeconds) * 100)} over)` : ''}</p></Card>
            <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Average a day</p><p className="mt-1 font-display text-2xl font-bold">{fmtDuration(q.data.averagePerDaySeconds)}</p>
              <p className="text-xs text-ink-muted">{fmtDuration(q.data.averagePerStudyDaySeconds)} on days you studied</p></Card>
            <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Streak</p><p className="mt-1 font-display text-2xl font-bold">{q.data.streak.current} <span className="text-base font-semibold text-ink-muted">days</span></p>
              <p className="text-xs text-ink-muted">Longest {q.data.streak.longest} · a study day = {q.data.streak.thresholdMinutes}+ min · rest days don't break it</p></Card>
            <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Consistency</p><p className="mt-1 font-display text-2xl font-bold">{metricText(q.data.streak.consistency as never)}</p>
              <p className="text-xs text-ink-muted">{q.data.streak.studyDays} study days of {q.data.streak.countedDays} (all time, rest days excluded)</p></Card>
          </div>

          <Card>
            <CardTitle>Each day: actual vs planned</CardTitle>
            <div className="mt-3 flex h-48 items-end gap-1 overflow-x-auto" role="img" aria-label="Daily actual versus planned hours">
              {(() => {
                const max = Math.max(1, ...q.data.days.map((d) => Math.max(d.actualSeconds, d.plannedSeconds)));
                return q.data.days.map((d) => (
                  <div key={d.date} className="flex min-w-6 flex-1 flex-col items-center gap-1" title={`${fmtDay(d.date)}: ${fmtDuration(d.actualSeconds)} of ${d.rest ? 'rest day' : fmtDuration(d.plannedSeconds)}`}>
                    <div className="relative flex h-40 w-full items-end justify-center">
                      {d.plannedSeconds > 0 && <div className="absolute bottom-0 w-full rounded-t border border-dashed border-ink-muted/50" style={{ height: `${(d.plannedSeconds / max) * 100}%` }} />}
                      <div className={cn('w-3/4 rounded-t', d.actualSeconds >= d.plannedSeconds && d.plannedSeconds > 0 ? 'bg-success' : 'bg-primary')} style={{ height: `${(d.actualSeconds / max) * 100}%` }} />
                    </div>
                    <span className={cn('text-[10px] text-ink-muted', d.date === today && 'font-bold text-ink')}>{d.rest ? '☾' : ''}{Number(d.date.slice(8))}</span>
                  </div>
                ));
              })()}
            </div>
            <p className="mt-2 text-xs text-ink-muted">Bars = actual · dashed outline = planned · ☾ = rest day</p>
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {([['By subject', q.data.bySubject], ['By activity', q.data.byActivity], ['By paper', q.data.byPaper]] as const).map(([title, rows]) => {
              const total = rows.reduce((a, r) => a + r.seconds, 0);
              return (
                <Card key={title}>
                  <CardTitle>{title}</CardTitle>
                  <ul className="mt-2 space-y-1.5 text-sm">
                    {rows.map((r) => (
                      <li key={r.key}>
                        <div className="flex justify-between"><span>{title === 'By activity' ? ACTIVITY_LABEL[r.key] : r.key}</span><span className="tabular-nums">{fmtDuration(r.seconds)}</span></div>
                        <div className="h-1.5 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-accent" style={{ width: `${total ? (r.seconds / total) * 100 : 0}%` }} /></div>
                      </li>
                    ))}
                    {rows.length === 0 && <li className="text-ink-muted">No time recorded.</li>}
                  </ul>
                </Card>
              );
            })}
          </div>

          {drill && (
            <Card>
              <CardTitle>Sessions behind “{fmtDuration(q.data.totalActualSeconds)}”</CardTitle>
              {sessions.isPending ? <Spinner /> : (
                <ul className="mt-2 max-h-96 overflow-y-auto text-sm">
                  {(sessions.data ?? []).map((s) => (
                    <li key={s.id} className="flex flex-wrap gap-2 border-b border-line/60 py-1">
                      <span className="w-24 text-ink-muted">{fmtDay(s.date)}</span>
                      <span className="flex-1">{ACTIVITY_LABEL[s.activityType]}{s.subject ? ` · ${s.subject}` : ''}{s.topic ? ` · ${s.topic}` : ''}{s.task ? ` · ${s.task}` : ''}</span>
                      <Badge>{s.source === 'TIMER' ? 'timer' : s.untimed ? 'manual, untimed' : 'manual'}</Badge>
                      <span className="w-16 text-right tabular-nums">{fmtDuration(s.secondsInRange)}</span>
                    </li>
                  ))}
                  {sessions.data?.length === 0 && <li className="text-ink-muted">No sessions.</li>}
                </ul>
              )}
              <p className="mt-2 text-xs text-ink-muted">Sessions crossing midnight or the range edges count only their part inside the range.</p>
            </Card>
          )}
        </>
      )}
      <div><Button variant="ghost" size="sm" onClick={() => void q.refetch()}>Refresh</Button></div>
    </div>
  );
}
