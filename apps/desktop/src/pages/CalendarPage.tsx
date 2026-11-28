/**
 * Calendar: month and week views of planned tasks, recorded hours, rest days,
 * weekly targets and exam dates. Drag a task to another day to move it — a
 * reschedule before its day passes, a carry after (D-062).
 */
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card, Notice, PageHeader, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { fmtDay, fmtDuration, useToday } from '../lib/time';
import { useTRPC } from '../lib/trpc';

type Task = { id: string; title: string; status: string; carried: boolean; fixed: boolean; timeSlot: string | null; subject: string | null };
type Test = { id: string; name: string; kind: string; status: string; date: string };
type Rev = { id: string; nodeId: string; title: string; seq: number; status: string; proposed: boolean; date: string; score: number | null };
type Day = { date: string; rest: boolean; targetMinutes: number; actualSeconds: number; tasks: Task[]; deadlines: string[]; bySubject: { subject: string; seconds: number }[] };

function TaskChip({ t }: { t: Task }) {
  const drag = useDraggable({ id: t.id, disabled: t.status === 'DONE' });
  return (
    <div
      ref={drag.setNodeRef}
      {...drag.listeners}
      {...drag.attributes}
      title={`${t.title}${t.subject ? ` · ${t.subject}` : ''}${t.carried ? ' · carried' : ''}`}
      className={cn(
        'truncate rounded px-1.5 py-0.5 text-[11px]',
        t.status === 'DONE' ? 'bg-success/15 text-success line-through' : t.status === 'SKIPPED' ? 'bg-surface-2 text-ink-muted line-through' : 'cursor-grab bg-primary/15',
        t.carried && 'border-l-2 border-accent',
        drag.isDragging && 'opacity-40',
      )}
    >
      {t.timeSlot ? `${t.timeSlot} ` : ''}{t.title}
    </div>
  );
}

function RevChip({ r }: { r: Rev }) {
  return (
    <Link to={`/revision/topic/${r.nodeId}`} title={`Revision ${r.seq} · ${r.title}${r.status === 'DONE' ? ` · done ${Math.round(r.score ?? 0)}%` : r.proposed ? ' · proposed' : ''}`} className={cn('truncate rounded px-1.5 py-0.5 text-[11px]', r.status === 'DONE' ? 'bg-success/15 text-success' : 'bg-accent/20')}>
      ↻ {r.title} <span className="text-ink-muted">R{r.seq}</span>
    </Link>
  );
}

function DayCell({ d, today, inMonth, tall, revs, tests, mains, mocks }: { d: Day; today: string; inMonth: boolean; tall?: boolean; revs: Rev[]; tests: Test[]; mains: { papers: { id: string; name: string; status: string }[]; answers: number }; mocks: { id: string; status: string; panel: string | null }[] }) {
  const drop = useDroppable({ id: d.date });
  const pct = d.targetMinutes ? Math.min(100, (d.actualSeconds / (d.targetMinutes * 60)) * 100) : 0;
  return (
    <div ref={drop.setNodeRef} className={cn('flex flex-col gap-1 rounded-theme border border-line bg-surface p-1.5', tall ? 'min-h-72' : 'min-h-28', !inMonth && 'opacity-40', d.date === today && 'ring-2 ring-primary/50', drop.isOver && 'bg-accent/15', d.rest && 'bg-surface-2')}>
      <div className="flex items-center justify-between text-xs">
        <Link to={`/planner?date=${d.date}`} className="font-semibold hover:underline">{Number(d.date.slice(8))}</Link>
        {d.rest ? <span title="Rest day">☾</span> : d.actualSeconds > 0 ? <span className="tabular-nums text-ink-muted">{fmtDuration(d.actualSeconds)}</span> : null}
      </div>
      {!d.rest && d.targetMinutes > 0 && <div className="h-1 rounded-full bg-surface-2"><div className="h-1 rounded-full bg-success" style={{ width: `${pct}%` }} /></div>}
      {d.deadlines.map((x) => <Badge key={x} tone="warning">{x}</Badge>)}
      {d.tasks.slice(0, tall ? 30 : 4).map((t) => <TaskChip key={t.id} t={t} />)}
      {tests.map((t) => <Link key={t.id} to={`/prelims/set/${t.id}`} title={`${t.kind === 'TEST' ? 'Test' : 'Practice'} · ${t.name}${t.status === 'SCHEDULED' ? ' · scheduled' : ''}`} className={cn('truncate rounded px-1.5 py-0.5 text-[11px]', t.status === 'SCHEDULED' ? 'border border-warning text-warning' : 'bg-surface-2')}>✎ {t.name}</Link>)}
      {mains.papers.map((p) => <Link key={p.id} to={`/mains/paper/${p.id}`} title={`Mains paper · ${p.name}${p.status === 'SCHEDULED' ? ' · scheduled' : ''}`} className={cn('truncate rounded px-1.5 py-0.5 text-[11px]', p.status === 'SCHEDULED' ? 'border border-warning text-warning' : 'bg-surface-2')}>✍ {p.name}</Link>)}
      {mocks.map((m) => <Link key={m.id} to={`/interview/mock/${m.id}`} title={`Mock interview${m.panel ? ` · ${m.panel}` : ''}${m.status === 'SCHEDULED' ? ' · scheduled' : ''}`} className={cn('truncate rounded px-1.5 py-0.5 text-[11px]', m.status === 'SCHEDULED' ? 'border border-warning text-warning' : 'bg-surface-2')}>🎤 {m.panel ?? 'Mock interview'}</Link>)}
      {mains.answers > 0 && <Link to="/mains" className="truncate px-1.5 text-[11px] text-ink-muted">✍ {mains.answers} answer{mains.answers > 1 ? 's' : ''}</Link>}
      {revs.slice(0, tall ? 30 : 3).map((r) => <RevChip key={r.id} r={r} />)}
      {!tall && revs.length > 3 && <Link to="/revision" className="text-[11px] text-ink-muted underline">+{revs.length - 3} revisions</Link>}
      {!tall && d.tasks.length > 4 && <Link to={`/planner?date=${d.date}`} className="text-[11px] text-ink-muted underline">+{d.tasks.length - 4} more</Link>}
      {tall && d.bySubject.length > 0 && (
        <ul className="mt-auto border-t border-line/60 pt-1 text-[11px] text-ink-muted">{d.bySubject.map((s) => <li key={s.subject} className="flex justify-between"><span className="truncate">{s.subject}</span><span>{fmtDuration(s.seconds)}</span></li>)}</ul>
      )}
    </div>
  );
}

function monthGrid(anchor: string, addDays: (d: string, n: number) => string) {
  const first = `${anchor.slice(0, 7)}-01`;
  const dow = new Date(`${first}T00:00:00Z`).getUTCDay();
  const start = addDays(first, -((dow + 6) % 7));
  const [y, m] = anchor.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const lastDow = new Date(`${last}T00:00:00Z`).getUTCDay();
  const end = addDays(last, (7 - ((lastDow + 6) % 7) - 1));
  return { from: start, to: end };
}

export function CalendarPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today, weekStart, addDays } = useToday();
  const [view, setView] = useState<'month' | 'week'>('month');
  const [anchor, setAnchor] = useState(today);
  const range = view === 'month' ? monthGrid(anchor, addDays) : { from: (() => { const ws = new Date(`${anchor}T00:00:00Z`).getUTCDay(); return addDays(anchor, -((ws + 6) % 7)); })(), to: '' };
  if (view === 'week') range.to = addDays(range.from, 6);
  const q = useQuery(trpc.planner.calendar.queryOptions(range));
  const revQ = useQuery(trpc.revision.byDay.queryOptions(range));
  const revsOn = (date: string) => (revQ.data ?? []).filter((r) => r.date === date);
  const testQ = useQuery(trpc.practice.byDay.queryOptions(range));
  const mainsQ = useQuery(trpc.mains.byDay.queryOptions(range));
  const mainsOn = (date: string) => ({ papers: (mainsQ.data?.papers ?? []).filter((p) => p.date === date), answers: mainsQ.data?.answers.find((a) => a.date === date)?.count ?? 0 });
  const mockQ = useQuery(trpc.interview.byDay.queryOptions(range));
  const mocksOn = (date: string) => (mockQ.data ?? []).filter((m) => m.date === date);
  const testsOn = (date: string) => (testQ.data ?? []).filter((t) => t.date === date && (t.kind === 'TEST' || t.status === 'DONE'));
  const move = useMutation(trpc.planner.moveTask.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [lastMove, setLastMove] = useState<string | null>(null);

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const to = String(e.over.id);
    const task = q.data?.days.flatMap((d) => d.tasks).find((t) => t.id === e.active.id);
    if (!task || task.plannedDate === to) return;
    move.mutate({ id: task.id, toDate: to }, { onSuccess: (r) => setLastMove(`“${task.title}” ${r.kind === 'carried' ? 'carried' : 'moved'} to ${fmtDay(to)}${r.kind === 'carried' ? ' — it still counts in its original week' : ''}.`) });
  };
  const step = (n: number) => {
    if (view === 'week') setAnchor(addDays(anchor, 7 * n));
    else {
      const [y, m] = anchor.split('-').map(Number) as [number, number];
      setAnchor(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10));
    }
  };
  const weekTarget = (ws: string) => q.data?.weekTargets.find((w) => w.weekStart === ws)?.targetMinutes;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Calendar" subtitle="Planned tasks, recorded hours, rest days and exam dates. Drag a task to another day to move it. ↻ revisions, ✎ Prelims tests and practice, ✍ Mains papers and answers, 🎤 mock interviews (outlined = scheduled)." />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => step(-1)} aria-label="Previous">←</Button>
        <Button size="sm" variant="secondary" onClick={() => step(1)} aria-label="Next">→</Button>
        <Button size="sm" variant="ghost" onClick={() => setAnchor(today)}>Today</Button>
        <span className="font-display text-lg font-semibold">{view === 'month' ? new Date(`${anchor}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : `${fmtDay(range.from)} – ${fmtDay(range.to)}`}</span>
        <div className="ml-auto flex gap-1">
          {(['month', 'week'] as const).map((v) => <button key={v} onClick={() => setView(v)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', view === v ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{v === 'month' ? 'Month' : 'Week'}</button>)}
          <Link to="/planner"><button className="rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-ink-muted">Day</button></Link>
        </div>
      </div>
      {move.isError && <Notice tone="error">{errorMessage(move.error)}</Notice>}
      {lastMove && !move.isError && <Notice tone="success">{lastMove}</Notice>}
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <div className="grid grid-cols-[repeat(7,minmax(0,1fr))_auto] gap-1.5 text-xs">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-1 font-semibold uppercase tracking-wide text-ink-muted">{d}</div>)}
            <div className="px-1 font-semibold uppercase tracking-wide text-ink-muted">Week</div>
            {Array.from({ length: q.data.days.length / 7 }, (_, i) => {
              const week = q.data.days.slice(i * 7, i * 7 + 7) as Day[];
              const actual = week.reduce((a, d) => a + d.actualSeconds, 0);
              const target = weekTarget(week[0]!.date);
              return [
                ...week.map((d) => <DayCell key={d.date} d={d} today={today} inMonth={view === 'week' || d.date.slice(0, 7) === anchor.slice(0, 7)} tall={view === 'week'} revs={revsOn(d.date)} tests={testsOn(d.date)} mains={mainsOn(d.date)} mocks={mocksOn(d.date)} />),
                <div key={`w-${week[0]!.date}`} className="flex w-20 flex-col justify-center rounded-theme bg-surface-2 p-1.5 text-center">
                  <p className="font-semibold">{fmtDuration(actual)}</p>
                  {target !== undefined && <p className="text-ink-muted">of {fmtDuration(target * 60)}</p>}
                  {week[0]!.date === weekStart && <Link to="/planner/week" className="text-[11px] text-primary underline">plan</Link>}
                </div>,
              ];
            })}
          </div>
        </DndContext>
      )}
    </div>
  );
}
