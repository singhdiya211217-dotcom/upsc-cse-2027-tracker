import { DASHBOARD_CARDS, formatMinutes } from '@upsc/core';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CoverageExplain, type Scope } from '../components/CoverageExplain';
import { Illustration, type IllustrationName } from '../components/illustrations';
import { ProgressBar } from '../components/Progress';
import { metricText, metricValue, type Metric } from '../lib/format';
import { fmtDuration } from '../lib/time';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

const STAGE_LABEL = { PRELIMS: 'Prelims', MAINS: 'Mains', INTERVIEW: 'Interview' } as const;

function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const READY_ILLUS: Record<string, IllustrationName> = { PRELIMS: 'Rangoli', MAINS: 'PeacockFeather', INTERVIEW: 'Diya' };
const READY_TEXT = { INSUFFICIENT: 'Insufficient data', PROVISIONAL: 'Provisional', READY: 'Based on enough evidence' } as const;

/** The three readiness scores and weak subjects (Phase 9). Each opens its calculation. */
function ReadinessKpis() {
  const trpc = useTRPC();
  const q = useQuery(trpc.analytics.glance.queryOptions());
  if (q.isPending) return <Spinner label="Working out readiness…" />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const g = q.data;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {(['PRELIMS', 'MAINS', 'INTERVIEW'] as const).map((s) => {
        const x = g[s];
        return (
          <Link key={s} to="/analytics">
            <Card className="flex h-full flex-col items-center gap-1 py-5 text-center hover:bg-surface-2">
              <Illustration name={READY_ILLUS[s]!} size={44} />
              <CardTitle className="text-sm">{s === 'PRELIMS' ? 'Prelims' : s === 'MAINS' ? 'Mains' : 'Interview'} readiness</CardTitle>
              <p className="font-display text-3xl font-bold">{x.score === null ? '—' : Math.round(x.score)}</p>
              <Badge tone={x.status === 'READY' ? 'success' : x.status === 'PROVISIONAL' ? 'warning' : 'muted'}>{READY_TEXT[x.status]}</Badge>
              <p className="text-[11px] text-ink-muted">{Math.round(x.coveredWeight * 100)}% of the weight has evidence</p>
            </Card>
          </Link>
        );
      })}
      <Card>
        <div className="flex items-baseline justify-between"><CardTitle>Weak subjects</CardTitle><Link to="/analytics/weaknesses" className="text-xs font-semibold text-primary underline">Details</Link></div>
        {g.weakSubjects.length === 0 ? <p className="mt-2 text-sm text-ink-muted">None from the current records.</p> : <ul className="mt-2 space-y-1 text-sm">{g.weakSubjects.map((w) => <li key={w.key} className="flex items-center justify-between gap-2"><Link to={`/syllabus/subject/${w.key}`} className="truncate hover:underline">{w.subject}</Link><Badge tone={w.level === 'WEAK' ? 'warning' : 'muted'}>{w.level === 'WEAK' ? 'weak' : 'watch'}</Badge></li>)}</ul>}
      </Card>
    </div>
  );
}

/** Real overall / Prelims / Mains coverage with drill-down (Phase 2B). */
function SyllabusCoverageCard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.overview.queryOptions());
  const [explain, setExplain] = useState<{ scope: Scope; title: string } | null>(null);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const o = q.data;
  const row = (label: string, m: Metric, p: Metric, scope: Scope) => (
    <button className="block w-full text-left" onClick={() => setExplain({ scope, title: label })}>
      <div className="flex justify-between text-xs"><span className="text-ink-muted">{label}</span><span className="font-semibold">{metricText(p)}</span></div>
      <ProgressBar value={metricValue(m)} partial={metricValue(p)} label={label} />
    </button>
  );
  return (
    <>
      <div className="flex items-baseline justify-between">
        <CardTitle>Syllabus coverage</CardTitle>
        <Link to="/syllabus" className="text-xs font-semibold text-primary underline">Subjects</Link>
      </div>
      {o.overall.leafCount === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No topics yet. <Link to="/syllabus/import" className="font-semibold text-primary underline">Review the import</Link> to add them.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {row('Overall', o.overall.completion, o.overall.partial, {})}
          {row('Prelims', o.stages.PRELIMS.completion, o.stages.PRELIMS.partial, { stage: 'PRELIMS' })}
          {row('Mains', o.stages.MAINS.completion, o.stages.MAINS.partial, { stage: 'MAINS' })}
          <p className="text-xs text-ink-muted">{o.overall.completeCount} of {o.overall.leafCount} topics complete · click a bar to see how</p>
        </div>
      )}
      {explain && <CoverageExplain scope={explain.scope} title={`${explain.title} coverage`} onClose={() => setExplain(null)} />}
    </>
  );
}

/** Interview preparation (Phase 8). */
function InterviewCard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.interview.glance.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const g = q.data;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <CardTitle>Interview prep</CardTitle>
        <Link to="/interview" className="text-xs font-semibold text-primary underline">Overview</Link>
      </div>
      <dl className="mt-2 space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-ink-muted">DAF entries ready</dt><dd>{g.daf.ready} / {g.daf.total}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-muted">Questions ready</dt><dd>{g.questions.readyCount} / {g.questions.total}{g.questions.stale ? <span className="text-warning"> · {g.questions.stale} stale</span> : ''}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-muted">Mocks</dt><dd>{g.mocks.count}{g.mocks.last !== null ? ` · last ${g.mocks.last}/5` : ''}</dd></div>
      </dl>
      {g.mocks.upcoming.length > 0 && <p className="mt-2 text-xs">Next mock: <Link to={`/interview/mock/${g.mocks.upcoming[0]!.id}`} className="underline">{g.mocks.upcoming[0]!.date}</Link></p>}
      {g.openActions > 0 && <p className="text-xs"><Link to="/interview" className="text-primary underline">{g.openActions} open action{g.openActions > 1 ? 's' : ''}</Link></p>}
    </Card>
  );
}

/** Mains answer writing this week (Phase 7). */
function MainsCard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.mains.glance.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const g = q.data;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <CardTitle>Mains answers</CardTitle>
        <Link to="/mains/analytics" className="text-xs font-semibold text-primary underline">Analytics</Link>
      </div>
      <p className="mt-2 text-sm">This week: <strong>{g.thisWeek.answers}</strong> answer{g.thisWeek.answers === 1 ? '' : 's'}{g.thisWeek.averagePercent !== null ? <> · average <strong>{Math.round(g.thisWeek.averagePercent * 10) / 10}%</strong></> : ''}</p>
      {g.openActions > 0 && <p className="text-sm"><Link to="/mains/actions" className="text-primary underline">{g.openActions} open improvement action{g.openActions > 1 ? 's' : ''}</Link></p>}
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Upcoming papers</p>
      {g.upcoming.length === 0 ? <p className="text-sm text-ink-muted">None scheduled. <Link to="/mains/paper/new?schedule=1" className="text-primary underline">Schedule one</Link></p> : <ul className="text-sm">{g.upcoming.map((u) => <li key={u.id}><Link to={`/mains/paper/${u.id}`} className="hover:underline">{u.name}</Link> <span className="text-xs text-ink-muted">· {u.date === g.today ? 'today' : u.date}</span></li>)}</ul>}
    </Card>
  );
}

/** Upcoming and recent tests (Phase 6). */
function TestsCard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.practice.glance.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const g = q.data;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <CardTitle>Mock tests</CardTitle>
        <Link to="/prelims/tests" className="text-xs font-semibold text-primary underline">Tests & mocks</Link>
      </div>
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Upcoming</p>
      {g.upcoming.length === 0 ? <p className="text-sm text-ink-muted">None scheduled. <Link to="/prelims/set/new?kind=TEST&schedule=1" className="text-primary underline">Schedule one</Link></p> : <ul className="text-sm">{g.upcoming.map((u) => <li key={u.id}><Link to={`/prelims/set/${u.id}`} className="hover:underline">{u.name}</Link> <span className="text-xs text-ink-muted">· {u.date === g.today ? 'today' : u.date}</span></li>)}</ul>}
      {g.notRecorded > 0 && <p className="text-xs text-warning">{g.notRecorded} past test{g.notRecorded > 1 ? 's' : ''} not recorded yet</p>}
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Recent results</p>
      {g.recent.length === 0 ? <p className="text-sm text-ink-muted">No tests recorded yet.</p> : <ul className="text-sm">{g.recent.map((r) => <li key={r.id} className="flex justify-between"><Link to={`/prelims/set/${r.id}`} className="truncate hover:underline">{r.name}</Link><span className="tabular-nums">{r.net === null ? metricText(r.accuracy as Metric) : `${Math.round(r.net * 100) / 100}${r.maxMarks ? ` / ${r.maxMarks}` : ''}`}</span></li>)}</ul>}
    </Card>
  );
}

/** Due revisions (Phase 5): every count links to the revision lists. */
function DueRevisionsCard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.revision.glance.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const g = q.data;
  return (
    <Card>
      <div className="flex items-baseline justify-between">
        <CardTitle>Due revisions</CardTitle>
        <Link to="/revision" className="text-xs font-semibold text-primary underline">Revision</Link>
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-2 text-center text-sm">
        {([['Today', g.today], ['Overdue', g.overdue], ['Decide', g.needsDecision], ['Next 7 days', g.upcoming7]] as const).map(([l, n]) => (
          <div key={l} className="rounded-theme bg-surface-2 p-2"><dd className={`font-display text-2xl font-bold ${l === 'Overdue' && n ? 'text-warning' : ''}`}>{n}</dd><dt className="text-[11px] text-ink-muted">{l}</dt></div>
        ))}
      </dl>
      {g.next.length > 0 && <ul className="mt-2 space-y-0.5 text-sm">{g.next.map((r) => <li key={r.id} className="truncate">{r.title} <span className="text-xs text-ink-muted">R{r.seq}{r.overdueDays ? ` · ${r.overdueDays}d overdue` : r.proposed ? ' · proposed' : ''}</span></li>)}</ul>}
      {g.ready > 0 && <p className="mt-2 text-xs text-ink-muted"><Link to="/revision" className="font-semibold text-primary underline">{g.ready} topics ready to start revising</Link></p>}
      {g.today + g.overdue + g.needsDecision + g.upcoming7 + g.ready === 0 && <p className="mt-2 text-sm text-ink-muted">No revisions scheduled yet.</p>}
    </Card>
  );
}

/** Today's tasks, overdue, hours vs target and weekly achievement (Phase 4). Every number links to its records. */
function TodayAndWeek() {
  const trpc = useTRPC();
  const q = useQuery(trpc.planner.glance.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const { today: d, week: w, overdue } = q.data;
  const open = [...d.tasks, ...d.carriedTasks].filter((t) => t.status === 'PLANNED');
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card>
        <div className="flex items-baseline justify-between">
          <CardTitle>Today's tasks</CardTitle>
          <Link to="/planner" className="text-xs font-semibold text-primary underline">Planner</Link>
        </div>
        {d.tasks.length + d.carriedTasks.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">Nothing planned for today. <Link to="/planner" className="font-semibold text-primary underline">Plan your day</Link></p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {[...d.tasks, ...d.carriedTasks].slice(0, 6).map((t) => (
              <li key={t.id} className={t.status === 'DONE' ? 'text-ink-muted line-through' : ''}>{t.timeSlot ? `${t.timeSlot} · ` : ''}{t.title}{t.carried ? ' (carried)' : ''}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-ink-muted">{open.length} open today{overdue ? ` · ` : ''}{overdue ? <Link to="/planner" className="font-semibold text-warning underline">{overdue} overdue from earlier days</Link> : null}</p>
      </Card>
      <Card>
        <div className="flex items-baseline justify-between">
          <CardTitle>Study hours</CardTitle>
          <Link to="/tracker/log" className="text-xs font-semibold text-primary underline">Activity log</Link>
        </div>
        <div className="mt-2 space-y-2 text-sm">
          <div>
            <div className="flex justify-between"><span className="text-ink-muted">Today</span><span><strong>{fmtDuration(d.actualSeconds)}</strong>{d.isRestDay ? ' · rest day' : ` of ${fmtDuration(d.targetMinutes * 60)}`}</span></div>
            {!d.isRestDay && d.targetMinutes > 0 && <ProgressBar value={Math.min(100, (d.actualSeconds / (d.targetMinutes * 60)) * 100)} label="Today's hours vs target" />}
          </div>
          <div>
            <div className="flex justify-between"><span className="text-ink-muted">This week</span><span><strong>{fmtDuration(w.actualSeconds)}</strong> of {fmtDuration(w.targetMinutes * 60)}</span></div>
            <ProgressBar value={metricValue(w.timeAchievement.shown as Metric)} label="This week's hours vs target" />
          </div>
        </div>
      </Card>
      <Card>
        <div className="flex items-baseline justify-between">
          <CardTitle>Weekly targets</CardTitle>
          <Link to="/planner/week" className="text-xs font-semibold text-primary underline">This week</Link>
        </div>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-ink-muted">Time achievement</dt><dd className="font-semibold">{metricText(w.timeAchievement.shown as Metric)}{w.timeAchievement.overPercent > 0 ? ` (+${w.timeAchievement.overPercent.toFixed(0)}% over)` : ''}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Task completion</dt><dd className="font-semibold">{metricText(w.taskCompletion.metric as Metric)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Tasks done</dt><dd>{w.taskCompletion.completed} of {w.taskCompletion.planned}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-ink-muted">Time is capped at 100% (extra shown separately). Tasks count in the week they were first planned.</p>
      </Card>
    </div>
  );
}

type CardLayout = { id: string; visible: boolean; wide: boolean };

const CUSTOM = 'Custom';

/** D-110: the default view's dashboard layout; empty = every card in the built-in order. */
function resolveLayout(saved: CardLayout[]): CardLayout[] {
  if (!saved.length) return DASHBOARD_CARDS.map((c) => ({ id: c.id, visible: true, wide: false }));
  const known = saved.filter((c) => DASHBOARD_CARDS.some((d) => d.id === c.id));
  return [...known, ...DASHBOARD_CARDS.filter((d) => !known.some((k) => k.id === d.id)).map((d) => ({ id: d.id, visible: false, wide: false }))];
}

function DraggableCard({ id, wide, controls, children }: { id: string; wide: boolean; controls: React.ReactNode; children: React.ReactNode }) {
  const editing = !!controls;
  const drag = useDraggable({ id, disabled: !editing });
  const drop = useDroppable({ id });
  return (
    <div ref={drop.setNodeRef} className={cn(wide && 'md:col-span-3', drop.isOver && editing && 'rounded-theme ring-2 ring-primary/50')}>
      <div ref={drag.setNodeRef} className={cn(drag.isDragging && 'opacity-40')}>
        {editing && (
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <button type="button" {...drag.listeners} {...drag.attributes} className="cursor-grab">⠿ drag to move</button>
            {controls}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Dashboard() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.dashboard.summary.queryOptions());
  const views = useQuery(trpc.customise.views.queryOptions());
  const save = useMutation(trpc.customise.saveView.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.customise.views.queryKey() }) }));
  const setDefault = useMutation(trpc.customise.setDefaultView.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.customise.views.queryKey() }) }));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CardLayout[] | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  if (q.isPending || views.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">Could not load the dashboard: {errorMessage(q.error)}</Notice>;
  const d = q.data;
  const view = views.data?.find((v) => v.isDefault) ?? views.data?.[0];
  const layout = draft ?? resolveLayout(view?.dashboard.cards ?? []);
  const custom = views.data?.find((v) => v.name === CUSTOM);
  const shown = layout.filter((c) => c.visible);
  const hidden = layout.filter((c) => !c.visible);
  const stopEditing = () => { setEditing(false); setDraft(null); };
  /** Customising always edits your own "Custom" view, which starts blank. */
  const startEditing = () => {
    setDraft(custom?.dashboard.cards.length ? resolveLayout(custom.dashboard.cards) : DASHBOARD_CARDS.map((c) => ({ id: c.id, visible: false, wide: false })));
    setEditing(true);
  };
  const saveCustom = () =>
    save.mutate({ id: custom?.id ?? null, name: CUSTOM, dashboard: { cards: layout } }, { onSuccess: (r) => setDefault.mutate({ id: r.id }, { onSuccess: stopEditing }) });

  const render: Record<string, React.ReactNode> = {
    countdowns: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {d.countdowns.map((c) => (
          <Card key={c.kind} className="relative overflow-hidden">
            <CardTitle>{STAGE_LABEL[c.kind]}</CardTitle>
            {c.date && c.daysLeft !== null ? (
              <>
                <p className="mt-2 font-display text-4xl font-bold text-primary">
                  {c.daysLeft >= 0 ? c.daysLeft : 0}
                  <span className="ml-2 text-base font-semibold text-ink-muted">{c.daysLeft === 1 ? 'day to go' : 'days to go'}</span>
                </p>
                <p className="mt-1 text-sm text-ink-muted">{c.daysLeft < 0 ? `Was on ${formatDate(c.date)}` : formatDate(c.date)}</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">Date not set. <Link className="font-semibold text-primary underline" to="/settings">Add it in Settings</Link></p>
            )}
          </Card>
        ))}
      </div>
    ),
    readiness: <ReadinessKpis />,
    week: <TodayAndWeek />,
    revisions: <DueRevisionsCard />,
    tests: <TestsCard />,
    mains: <MainsCard />,
    interview: <InterviewCard />,
    coverage: <Card className="h-full"><SyllabusCoverageCard /></Card>,
    targets: (
      <Card className="h-full">
        <CardTitle>Study targets</CardTitle>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-ink-muted">Daily</dt><dd className="font-semibold">{formatMinutes(d.dailyTargetMinutes)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Weekly (Mon–Sun)</dt><dd className="font-semibold">{formatMinutes(d.weeklyTargetMinutes)}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-ink-muted">Change them in Settings → Study targets, or per week in Study Planner.</p>
      </Card>
    ),
    backup: (
      <Card className="h-full">
        <CardTitle>Last backup</CardTitle>
        {d.lastBackup ? <p className="mt-3 text-sm">{new Date(d.lastBackup.createdAt).toLocaleString('en-IN')} <Badge className="ml-1">{d.lastBackup.reason}</Badge></p> : <p className="mt-3 text-sm text-ink-muted">No backups yet.</p>}
        <Link to="/settings/backup" className="mt-3 inline-block text-sm font-semibold text-primary underline">Backup & restore</Link>
      </Card>
    ),
  };

  const move = (id: string, over: string) => {
    const cur = [...layout];
    const from = cur.findIndex((c) => c.id === id);
    const to = cur.findIndex((c) => c.id === over);
    const [m] = cur.splice(from, 1);
    cur.splice(to, 0, m!);
    setDraft(cur);
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (e.over && e.active.id !== e.over.id) move(String(e.active.id), String(e.over.id));
  };
  const upd = (id: string, p: Partial<CardLayout>) => setDraft(layout.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const meta = (id: string) => DASHBOARD_CARDS.find((x) => x.id === id)!;
  const controls = (c: CardLayout, i: number) => (
    <>
      <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => move(c.id, shown[i - 1]!.id)} aria-label={`Move ${meta(c.id).label} up`}>↑ Up</Button>
      <Button size="sm" variant="ghost" disabled={i === shown.length - 1} onClick={() => move(c.id, shown[i + 1]!.id)} aria-label={`Move ${meta(c.id).label} down`}>↓ Down</Button>
      {!meta(c.id).group && <label className="flex items-center gap-1"><input type="checkbox" checked={c.wide} onChange={(e) => upd(c.id, { wide: e.target.checked })} /> wide</label>}
      <Button size="sm" variant="ghost" onClick={() => upd(c.id, { visible: false })} aria-label={`Remove ${meta(c.id).label}`}>✕ Remove</Button>
    </>
  );

  return (
    <div>
      <PageHeader
        title="Command centre"
        subtitle={`${d.cycleName ?? 'No active exam cycle'} · Today is ${formatDate(d.today)} (${d.timezone})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Dashboard view" className="h-8 rounded-theme border border-line bg-surface px-2 text-xs" value={editing ? (custom?.id ?? '') : (view?.id ?? '')} onChange={(e) => { setDraft(null); if (e.target.value) setDefault.mutate({ id: e.target.value }); else startEditing(); }} disabled={editing}>
              {views.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              {!custom && <option value="">{CUSTOM}</option>}
            </select>
            {editing ? (
              <>
                <Button size="sm" onClick={saveCustom} disabled={save.isPending}>Save layout</Button>
                <Button size="sm" variant="ghost" onClick={() => setDraft(layout.map((c) => ({ ...c, visible: false })))}>Clear all</Button>
                <Button size="sm" variant="ghost" onClick={stopEditing}>Cancel</Button>
              </>
            ) : <Button size="sm" variant="secondary" onClick={startEditing}>Customise</Button>}
          </div>
        }
      />
      {editing && (
        <Card className="mb-4">
          <p className="text-sm">Editing your Custom view. Add widgets below, then move them with Up / Down or by dragging. Preset views stay unchanged.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {hidden.map((c) => <Button key={c.id} size="sm" variant="secondary" onClick={() => setDraft([...layout.filter((x) => x.id !== c.id), { ...c, visible: true }])}>+ {meta(c.id).label}</Button>)}
          </div>
          {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
        </Card>
      )}
      {shown.length === 0 && <p className="text-sm text-ink-muted">No widgets yet. {editing ? 'Add one above.' : 'Press Customise to add some.'}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {shown.map((c, i) => <DraggableCard key={c.id} id={c.id} wide={c.wide || meta(c.id).group} controls={editing ? controls(c, i) : null}>{render[c.id]}</DraggableCard>)}
        </div>
      </DndContext>
    </div>
  );
}
