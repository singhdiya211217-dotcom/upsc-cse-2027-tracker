/** Study Planner → This week: targets, achievement, subject targets, rest days (D-060). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ProgressBar } from '../../components/Progress';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtPct, metricText, metricValue, PAPER_SHORT } from '../../lib/format';
import { fmtDay, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export function Week() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { weekStart: thisWeek, today, addDays } = useToday();
  const [params, setParams] = useSearchParams();
  const weekStart = params.get('week') ?? thisWeek;
  const q = useQuery(trpc.planner.week.queryOptions({ weekStart }));
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const setWeek = useMutation(trpc.planner.setWeek.mutationOptions(inv));
  const setTarget = useMutation(trpc.planner.setWeekTarget.mutationOptions(inv));
  const setDay = useMutation(trpc.planner.setDay.mutationOptions(inv));
  const [f, setF] = useState({ hours: '', tasks: '' });
  const [nt, setNt] = useState({ kind: 'subject', id: '', hours: '' });
  useEffect(() => { if (q.data) setF({ hours: String(q.data.targetMinutes / 60), tasks: q.data.taskTarget?.toString() ?? '' }); }, [q.data?.targetMinutes, q.data?.taskTarget]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const w = q.data;
  const err = [setWeek, setTarget, setDay].find((x) => x.isError);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={weekStart === thisWeek ? 'This week' : `Week of ${fmtDay(weekStart)}`} subtitle={`${fmtDay(w.weekStart)} – ${fmtDay(w.weekEnd)} · Monday to Sunday. Past weeks are locked, so their results never change.`} />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => setParams({ week: addDays(weekStart, -7) })} aria-label="Previous week">←</Button>
        <Button size="sm" variant="secondary" onClick={() => setParams({ week: addDays(weekStart, 7) })} aria-label="Next week">→</Button>
        {weekStart !== thisWeek && <Button size="sm" variant="ghost" onClick={() => setParams({})}>This week</Button>}
        {w.locked && <Badge>locked</Badge>}
      </div>
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Time achievement</p>
          <p className="mt-1 font-display text-3xl font-bold">{metricText(w.timeAchievement.shown as never)}</p>
          <ProgressBar className="mt-2" value={metricValue(w.timeAchievement.shown as never)} label="Weekly time achievement" />
          <p className="mt-1 text-xs text-ink-muted">{fmtDuration(w.actualSeconds)} of {fmtDuration(w.targetMinutes * 60)} target{w.timeAchievement.overPercent > 0 ? ` · +${fmtPct(w.timeAchievement.overPercent)} over` : ''}</p>
          <Link className="text-xs font-semibold text-primary underline" to="/tracker/hours">See the sessions</Link>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Task completion</p>
          <p className="mt-1 font-display text-3xl font-bold">{metricText(w.taskCompletion.metric as never)}</p>
          <ProgressBar className="mt-2" value={metricValue(w.taskCompletion.metric as never)} label="Weekly task completion" />
          <p className="mt-1 text-xs text-ink-muted">{w.taskCompletion.completed} of {w.taskCompletion.planned} tasks first planned this week, done by Sunday{w.taskTarget ? ` · target ${w.taskTarget}` : ''}</p>
          {w.carriedIn > 0 && <p className="text-xs text-ink-muted">{w.carriedIn} carried in from earlier weeks (counted there, not here)</p>}
        </Card>
        <Card className="p-4">
          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); setWeek.mutate({ weekStart, targetMinutes: Math.round(Number(f.hours) * 60), taskTarget: f.tasks ? Number(f.tasks) : null }); }}>
            <Field label="Hour target this week" htmlFor="w-h" hint="Starts from your daily target × study days."><Input id="w-h" type="number" min="0" max="168" step="0.5" value={f.hours} onChange={(e) => setF({ ...f, hours: e.target.value })} disabled={w.locked} /></Field>
            <Field label="Task target (optional)" htmlFor="w-t"><Input id="w-t" type="number" min="0" value={f.tasks} onChange={(e) => setF({ ...f, tasks: e.target.value })} disabled={w.locked} /></Field>
            <div><Button size="sm" type="submit" disabled={w.locked}>Save</Button></div>
          </form>
        </Card>
      </div>

      <Card>
        <CardTitle>Days</CardTitle>
        <div className="mt-2 grid grid-cols-7 gap-2">
          {w.days.map((d) => (
            <div key={d.date} className={cn('rounded-theme border border-line p-2 text-center text-xs', d.date === today && 'ring-2 ring-primary/40')}>
              <Link to={`/planner?date=${d.date}`} className="font-semibold hover:underline">{fmtDay(d.date, { weekday: 'short', day: 'numeric' })}</Link>
              <p className="mt-1 text-sm font-bold">{fmtDuration(d.actualSeconds)}</p>
              <p className="text-ink-muted">{d.rest ? 'rest day' : `of ${fmtDuration(d.targetMinutes * 60)}`}</p>
              {d.targetMinutes > 0 && <ProgressBar value={Math.min(100, (d.actualSeconds / (d.targetMinutes * 60)) * 100)} label={`${d.date} progress`} />}
              {!w.locked && <label className="mt-1 flex items-center justify-center gap-1"><input type="checkbox" checked={d.rest} onChange={(e) => setDay.mutate({ date: d.date, isRestDay: e.target.checked })} /> rest</label>}
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>Subject and paper targets</CardTitle>
        <ul className="mt-2">
          {w.targets.map((t) => (
            <li key={t.id} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm">
              <span className="w-48 font-semibold">{t.paperId ? (PAPER_SHORT[papers.data?.find((p) => p.id === t.paperId)?.code ?? ''] ?? t.label) : t.label}</span>
              <ProgressBar className="flex-1" value={Math.min(100, (t.actualSeconds / (t.minutes * 60 || 1)) * 100)} label={`${t.label} target`} />
              <span className="w-32 text-right text-xs tabular-nums">{fmtDuration(t.actualSeconds)} / {fmtDuration(t.minutes * 60)}</span>
              {!w.locked && <button className="text-xs text-ink-muted underline" onClick={() => setTarget.mutate({ weekStart, subjectId: t.subjectId, paperId: t.paperId, minutes: null })}>remove</button>}
            </li>
          ))}
          {w.targets.length === 0 && <li className="text-sm text-ink-muted">No subject or paper targets this week.</li>}
        </ul>
        {!w.locked && (
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (nt.id && nt.hours) setTarget.mutate({ weekStart, ...(nt.kind === 'subject' ? { subjectId: nt.id } : { paperId: nt.id }), minutes: Math.round(Number(nt.hours) * 60) }, { onSuccess: () => setNt({ ...nt, id: '', hours: '' }) }); }}>
            <select aria-label="Target type" value={nt.kind} onChange={(e) => setNt({ kind: e.target.value, id: '', hours: nt.hours })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
              <option value="subject">Subject</option><option value="paper">Paper</option>
            </select>
            <select aria-label="Target" value={nt.id} onChange={(e) => setNt({ ...nt, id: e.target.value })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
              <option value="">Choose…</option>
              {nt.kind === 'subject' ? (subjects.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>) : (papers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <Field label="Hours" htmlFor="nt-h"><Input id="nt-h" className="w-24" type="number" min="0" step="0.5" value={nt.hours} onChange={(e) => setNt({ ...nt, hours: e.target.value })} /></Field>
            <Button type="submit" variant="secondary">Add target</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
