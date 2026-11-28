/** Study Planner → Today: tasks, targets, timer-from-task, carry-forward review (D-062). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RevisionRow } from '../../components/Revision';
import { Kite } from '../../components/illustrations';
import { LinkFields, type Links } from '../../components/LinkFields';
import { ProgressBar } from '../../components/Progress';
import { useTimer } from '../../components/TimerBar';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { ACTIVITY_LABEL, fmtDay, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type Task = { id: string; title: string; plannedDate: string; originalDate: string; carried: boolean; carryCount: number; timeSlot: string | null; estimateMin: number | null; actualSeconds: number; fixed: boolean; priority: string | null; status: string; overdue: boolean; activityType: string | null; subject: string | null; topic: string | null; resource: string | null; unit: string | null; notes: string | null };

function usePlannerMutations() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const inv = { onSuccess: () => qc.invalidateQueries() };
  return {
    create: useMutation(trpc.planner.createTask.mutationOptions(inv)),
    update: useMutation(trpc.planner.updateTask.mutationOptions(inv)),
    status: useMutation(trpc.planner.setTaskStatus.mutationOptions(inv)),
    move: useMutation(trpc.planner.moveTask.mutationOptions(inv)),
    remove: useMutation(trpc.planner.deleteTask.mutationOptions(inv)),
    setDay: useMutation(trpc.planner.setDay.mutationOptions(inv)),
  };
}

function TaskRow({ t, date, today, m, locked }: { t: Task; date: string; today: string; m: ReturnType<typeof usePlannerMutations>; locked: boolean }) {
  const timer = useTimer();
  const { addDays } = useToday();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ title: t.title, estimate: t.estimateMin?.toString() ?? '', slot: t.timeSlot ?? '' });
  const done = t.status === 'DONE';
  const skipped = t.status === 'SKIPPED';
  const est = t.estimateMin ? t.estimateMin * 60 : null;
  return (
    <li className={cn('border-b border-line/60 py-2', (done || skipped) && 'opacity-70')}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input type="checkbox" checked={done} disabled={skipped} onChange={(e) => m.status.mutate({ id: t.id, status: e.target.checked ? 'DONE' : 'PLANNED' })} aria-label={`${t.title} done`} className="h-4 w-4 accent-[var(--c-primary)]" />
        <span className="w-12 shrink-0 tabular-nums text-ink-muted">{t.timeSlot ?? ''}</span>
        <span className={cn('flex-1 font-semibold', done && 'line-through', skipped && 'line-through text-ink-muted')}>{t.title}</span>
        {t.fixed ? <Badge title="Fixed time block">fixed</Badge> : <Badge title="Flexible — any time today">flexible</Badge>}
        {t.priority && <Badge tone={t.priority === 'CRITICAL' || t.priority === 'HIGH' ? 'warning' : 'muted'}>{t.priority.toLowerCase()}</Badge>}
        {t.carried && <Badge tone="accent" title={`Originally planned for ${fmtDay(t.originalDate)}`}>carried ×{t.carryCount}</Badge>}
        {skipped && <Badge>dropped</Badge>}
        <span className="w-28 text-right text-xs tabular-nums text-ink-muted" title="Actual (from linked sessions) vs estimate">
          {fmtDuration(t.actualSeconds)}{est ? ` / ${fmtDuration(est)}` : ''}
        </span>
      </div>
      <div className="ml-6 mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <span className="flex-1">{[t.activityType ? ACTIVITY_LABEL[t.activityType] : null, t.subject, t.topic, t.resource, t.unit].filter(Boolean).join(' · ')}</span>
        {!done && !skipped && date === today && <button className="font-semibold text-primary underline" onClick={() => timer.start.mutate({ taskId: t.id })} disabled={!!timer.q.data}>▶ start timer</button>}
        {!done && !skipped && <button className="underline" onClick={() => m.move.mutate({ id: t.id, toDate: addDays(date < today ? today : date, 1), carry: true })}>carry to {date < today ? 'tomorrow' : 'next day'}</button>}
        {!done && !skipped && date < today && <button className="underline" onClick={() => m.move.mutate({ id: t.id, toDate: today, carry: true })}>carry to today</button>}
        {!done && <button className="underline" onClick={() => m.status.mutate({ id: t.id, status: skipped ? 'PLANNED' : 'SKIPPED' })}>{skipped ? 'restore' : 'drop'}</button>}
        {!locked && <button className="underline" onClick={() => setEdit((v) => !v)}>edit</button>}
        {!locked && <button className="text-danger underline" onClick={() => m.remove.mutate({ id: t.id })}>delete</button>}
      </div>
      {est && t.actualSeconds > 0 && <ProgressBar className="ml-6 mt-1 max-w-sm" value={Math.min(100, (t.actualSeconds / est) * 100)} label={`${t.title} time vs estimate`} />}
      {edit && (
        <form className="ml-6 mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.update.mutate({ id: t.id, title: f.title, estimateMin: f.estimate ? Number(f.estimate) : null, timeSlot: f.slot || null }, { onSuccess: () => setEdit(false) }); }}>
          <Input className="h-8 min-w-48 flex-1" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
          <Input className="h-8 w-24" type="number" min="1" placeholder="est. min" value={f.estimate} onChange={(e) => setF({ ...f, estimate: e.target.value })} aria-label="Estimate minutes" />
          <Input className="h-8 w-28" type="time" value={f.slot} onChange={(e) => setF({ ...f, slot: e.target.value })} aria-label="Time slot" />
          <Button size="sm" type="submit">Save</Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setEdit(false)}>Cancel</Button>
        </form>
      )}
    </li>
  );
}

function AddTask({ date, m }: { date: string; m: ReturnType<typeof usePlannerMutations> }) {
  const [f, setF] = useState({ title: '', estimate: '', slot: '', fixed: false, priority: '' });
  const [links, setLinks] = useState<Links>({});
  return (
    <form
      className="flex flex-col gap-2 rounded-theme border border-line bg-surface-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        m.create.mutate(
          { date, title: f.title, estimateMin: f.estimate ? Number(f.estimate) : null, timeSlot: f.slot || null, fixed: f.fixed, priority: (f.priority || null) as never, activityType: links.activityType ?? null, subjectId: links.subjectId ?? null, nodeId: links.nodeId ?? null, resourceId: links.resourceId ?? null },
          { onSuccess: () => { setF({ title: '', estimate: '', slot: '', fixed: false, priority: '' }); setLinks({}); } },
        );
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Task" htmlFor="t-title"><Input id="t-title" className="min-w-64" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Read Laxmikanth ch. 7" /></Field>
        <Field label="Estimate (min)" htmlFor="t-est"><Input id="t-est" className="w-28" type="number" min="1" value={f.estimate} onChange={(e) => setF({ ...f, estimate: e.target.value })} /></Field>
        <Field label="Time slot" htmlFor="t-slot"><Input id="t-slot" className="w-28" type="time" value={f.slot} onChange={(e) => setF({ ...f, slot: e.target.value })} /></Field>
        <label className="flex items-center gap-1 pb-2 text-sm"><input type="checkbox" checked={f.fixed} onChange={(e) => setF({ ...f, fixed: e.target.checked })} /> fixed block</label>
        <select aria-label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
          <option value="">Priority —</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
        </select>
      </div>
      <LinkFields value={links} onChange={setLinks} />
      {m.create.isError && <Notice tone="error">{errorMessage(m.create.error)}</Notice>}
      <div><Button type="submit" disabled={m.create.isPending}>Add task</Button></div>
    </form>
  );
}

/** Tests scheduled for today (Phase 6). */
function TodayTests() {
  const trpc = useTRPC();
  const q = useQuery(trpc.practice.glance.queryOptions());
  const m = useQuery(trpc.mains.glance.queryOptions());
  const iq = useQuery(trpc.interview.glance.queryOptions());
  const todays = [
    ...(q.data?.upcoming ?? []).filter((u) => u.date === q.data?.today).map((u) => ({ id: u.id, name: u.name, href: `/prelims/set/${u.id}` })),
    ...(m.data?.upcoming ?? []).filter((u) => u.date === m.data?.today).map((u) => ({ id: u.id, name: u.name, href: `/mains/paper/${u.id}` })),
    ...(iq.data?.mocks.upcoming ?? []).filter((u) => u.date === m.data?.today).map((u) => ({ id: u.id, name: `Mock interview${u.panel ? ` · ${u.panel}` : ''}`, href: `/interview/mock/${u.id}` })),
  ];
  if (todays.length === 0) return null;
  return (
    <Card className="border-accent/50">
      <CardTitle>Test today</CardTitle>
      <ul className="mt-1 text-sm">{todays.map((t) => <li key={t.id} className="flex items-center justify-between py-1"><span className="font-semibold">{t.name}</span><Link to={t.href} className="text-xs font-semibold text-primary underline">record result</Link></li>)}</ul>
    </Card>
  );
}

/** Revisions due today, overdue or waiting for a decision (Phase 5), each startable in one click. */
function TodayRevisions() {
  const trpc = useTRPC();
  const q = useQuery(trpc.revision.due.queryOptions());
  if (!q.data) return null;
  const rows = [...q.data.needsDecision, ...q.data.overdue, ...q.data.today_];
  if (rows.length === 0) return null;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <CardTitle>Revisions due ({rows.length})</CardTitle>
        <Link to="/revision" className="text-xs font-semibold text-primary underline">All revisions</Link>
      </div>
      <ul className="mt-1">{rows.map((r) => <RevisionRow key={r.id} r={r} compact />)}</ul>
    </Card>
  );
}

export function Today() {
  const trpc = useTRPC();
  const { today, addDays } = useToday();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? today;
  const q = useQuery(trpc.planner.day.queryOptions({ date }));
  const review = useQuery(trpc.planner.review.queryOptions());
  const m = usePlannerMutations();
  const [target, setTarget] = useState('');
  const err = [m.update, m.status, m.move, m.remove, m.setDay].find((x) => x.isError);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const d = q.data;
  const sorted = [...d.tasks].sort((a, b) => Number(b.fixed) - Number(a.fixed) || (a.timeSlot ?? '99').localeCompare(b.timeSlot ?? '99'));
  const pending = (review.data?.tasks ?? []).filter(() => date === today);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={date === today ? 'Today' : fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' })} subtitle="Fixed blocks first, then flexible tasks. Start the timer from a task to measure estimate vs actual." />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => setParams({ date: addDays(date, -1) })} aria-label="Previous day">←</Button>
        <Input type="date" className="h-9 w-44" value={date} onChange={(e) => e.target.value && setParams({ date: e.target.value })} aria-label="Date" />
        <Button size="sm" variant="secondary" onClick={() => setParams({ date: addDays(date, 1) })} aria-label="Next day">→</Button>
        {date !== today && <Button size="sm" variant="ghost" onClick={() => setParams({})}>Today</Button>}
        {d.locked && <Badge>past week — locked</Badge>}
      </div>
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}

      {pending.length > 0 && (
        <Card className="border-warning/40">
          <CardTitle>Unfinished from earlier days</CardTitle>
          <p className="text-xs text-ink-muted">Carry each one to today or drop it. Their original week's record stays as it was.</p>
          <ul className="mt-2 text-sm">
            {pending.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 border-b border-line/60 py-1.5">
                <span className="flex-1">{t.title} <span className="text-xs text-ink-muted">· planned {fmtDay(t.plannedDate)}{t.carryCount ? ` · carried ×${t.carryCount}` : ''}{t.subject ? ` · ${t.subject}` : ''}</span></span>
                <Button size="sm" onClick={() => m.move.mutate({ id: t.id, toDate: today, carry: true })}>Carry to today</Button>
                <Button size="sm" variant="ghost" onClick={() => m.status.mutate({ id: t.id, status: 'SKIPPED' })}>Drop</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card className="p-4 md:col-span-2">
          <div className="flex items-baseline justify-between">
            <CardTitle>{d.isRestDay ? 'Rest day' : 'Study time'}</CardTitle>
            <span className="text-sm"><strong>{fmtDuration(d.actualSeconds)}</strong>{d.targetMinutes ? ` of ${fmtDuration(d.targetMinutes * 60)}` : ''}</span>
          </div>
          {d.targetMinutes > 0 && <ProgressBar className="mt-2" value={Math.min(100, (d.actualSeconds / (d.targetMinutes * 60)) * 100)} label="Today's time vs target" />}
          {d.actualSeconds > d.targetMinutes * 60 && d.targetMinutes > 0 && <p className="mt-1 text-xs text-success">+{fmtDuration(d.actualSeconds - d.targetMinutes * 60)} over target</p>}
        </Card>
        <Card className="p-4">
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.setDay.mutate({ date, targetMinutes: target ? Math.round(Number(target) * 60) : null }); }}>
            <Field label="Target for this day (h)" htmlFor="day-target"><Input id="day-target" className="w-24" type="number" min="0" max="24" step="0.25" placeholder={String(d.targetMinutes / 60)} value={target} onChange={(e) => setTarget(e.target.value)} disabled={d.locked} /></Field>
            <Button size="sm" variant="secondary" type="submit" disabled={d.locked}>Set</Button>
          </form>
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={d.isRestDay} disabled={d.locked} onChange={(e) => m.setDay.mutate({ date, isRestDay: e.target.checked })} /> Rest day (won't break your streak)</label>
        </Card>
      </div>

      {date === today && <TodayTests />}
      {date === today && <TodayRevisions />}

      <Card>
        <CardTitle>Tasks</CardTitle>
        {sorted.length === 0 && d.carriedTasks.length === 0 ? (
          <div className="flex items-center gap-3 py-4 text-sm text-ink-muted"><Kite size={48} /> No tasks planned for this day yet.</div>
        ) : (
          <ul className="mt-2">{(sorted as Task[]).map((t) => <TaskRow key={t.id} t={t} date={date} today={today} m={m} locked={d.locked} />)}</ul>
        )}
        {d.carriedTasks.length > 0 && (
          <>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-muted">Carried in from earlier days (counted in their original week)</p>
            <ul>{(d.carriedTasks as Task[]).map((t) => <TaskRow key={t.id} t={t} date={date} today={today} m={m} locked={d.locked} />)}</ul>
          </>
        )}
        {!d.locked && <div className="mt-4"><AddTask date={date} m={m} /></div>}
      </Card>
    </div>
  );
}
