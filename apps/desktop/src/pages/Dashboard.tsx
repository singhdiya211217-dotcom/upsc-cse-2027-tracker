import { DASHBOARD_CARDS, examPhase, formatMinutes, quoteAt } from '@upsc/core';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bhavan, Branch, Divider } from '../components/Art';
import { Icon, ICONS } from '../components/Icon';
import { CoverageExplain, type Scope } from '../components/CoverageExplain';
import { ProgressBar } from '../components/Progress';
import { metricText, metricValue, type Metric } from '../lib/format';
import { useAreas } from '../lib/areas';
import { fmtDuration } from '../lib/time';
import { Badge, Button, Card, CardTitle, Notice, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

const STAGE_LABEL = { PRELIMS: 'Prelims', MAINS: 'Mains', INTERVIEW: 'Interview' } as const;

function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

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

/** Rotating quotes. Pauses while pointed at or focused, so it can be read. */
function Quotes({ cycle }: { cycle: string | null }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * 60));
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setI((x) => x + 1), 20_000);
    return () => clearTimeout(t);
  }, [i, paused]);
  const q = quoteAt(i);
  return (
    <section aria-label="Quote" className="relative grid grid-cols-1 items-center border-b border-line lg:grid-cols-2" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <Branch className="deco-rich pointer-events-none absolute -right-10 -top-5 h-36" />
      <figure className="flex min-h-56 flex-col justify-center py-5">
        <h1 className="text-sm font-semibold uppercase tracking-[0.35em] text-ink-muted">UPSC {cycle ?? 'CSE'}</h1>
        <blockquote className={cn('mt-3 font-display leading-tight text-primary', q.text.length > 90 ? 'text-3xl' : 'text-[clamp(2.5rem,4.2vw,4rem)]')}>{q.text}</blockquote>
        <figcaption className="mt-3 border-t-2 border-accent-ink pt-2 font-display text-lg italic text-accent-ink">{q.by}</figcaption>
        <button type="button" className="mt-2 self-start text-xs font-semibold text-ink-muted underline" onClick={() => setI((x) => x + 1)}>Next quote</button>
      </figure>
      <Bhavan className="deco-art h-64 w-full self-end" />
    </section>
  );
}

/** One figure in the band under the quote; the whole column is a link to its records. */
function Stat({ to, icon, value, label, sub, bar }: { to: string; icon: string; value: string; label: string; sub?: string; bar?: number | null }) {
  return (
    <Link to={to} className="flex gap-3 px-4 py-4 hover:bg-surface/60">
      <Icon d={icon} size={34} className="deco-art mt-1 shrink-0 text-accent-ink" />
      <div className="min-w-0 flex-1">
        <p className="font-display text-4xl text-primary">{value}</p>
        <p className="font-display text-lg text-ink">{label}</p>
        {sub && <p className="text-xs text-ink-muted">{sub}</p>}
        {bar !== undefined && <div className="mt-2 h-2 max-w-56 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, bar ?? 0)}%` }} /></div>}
      </div>
    </Link>
  );
}

function Panel({ icon, title, aside, className, children }: { icon: string; title: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <Card className={className}>
      <div className="mb-3 flex items-center gap-3 border-b border-line pb-2">
        <Icon d={icon} size={28} className="deco-art text-accent-ink" />
        <h2 className="flex-1 font-display text-2xl text-primary">{title}</h2>
        <span className="text-sm text-ink-muted">{aside}</span>
      </div>
      {children}
    </Card>
  );
}

type Countdown = { kind: 'PRELIMS' | 'MAINS' | 'INTERVIEW'; date: string | null; daysLeft: number | null };

const PAPER_ROWS = [
  ['I', 'MAINS_GS1', 'GS I – History, Culture, Society'],
  ['II', 'MAINS_GS2', 'GS II – Polity, Governance, IR'],
  ['III', 'MAINS_GS3', 'GS III – Economy, S&T, Security'],
  ['IV', 'MAINS_GS4', 'GS IV – Ethics, Integrity'],
  ['—', 'PRE_CSAT', 'CSAT'],
] as const;

/** Everything above the optional widgets: quote, five figures, plan, paper progress and milestones. */
function Overview({ cycle, countdowns }: { cycle: string | null; countdowns: Countdown[] }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const syllabus = useQuery(trpc.editor.overview.queryOptions());
  const planner = useQuery(trpc.planner.glance.queryOptions());
  const revision = useQuery(trpc.revision.glance.queryOptions());
  const setStatus = useMutation(trpc.planner.setTaskStatus.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const done = syllabus.data ? metricValue(syllabus.data.overall.partial as Metric) : null;
  const prelims = countdowns.find((c) => c.kind === 'PRELIMS');
  const week = planner.data?.week;
  const tasks = planner.data ? [...planner.data.today.tasks, ...planner.data.today.carriedTasks] : [];
  const counted = tasks.filter((t) => t.status !== 'SKIPPED');
  const papers = syllabus.data
    ? [
        ...PAPER_ROWS.map(([n, code, label]) => ({ n, label, p: syllabus.data.papers.find((x) => x.code === code)?.partial })),
        ...syllabus.data.subjects.filter((s) => s.isOptional).map((s) => ({ n: '✦', label: `Optional – ${s.name.replace(' Optional', '')}`, p: s.partial })),
      ]
    : [];
  const nextKind = countdowns.find((c) => c.daysLeft !== null && c.daysLeft >= 0)?.kind;
  return (
    <>
      <Quotes cycle={cycle} />
      <section aria-label="At a glance" className="grid grid-cols-2 divide-x divide-line md:grid-cols-5">
        <Stat to="/settings" icon={ICONS.calendar} value={prelims?.daysLeft == null ? '—' : String(Math.max(0, prelims.daysLeft))} label={prelims?.daysLeft == null ? 'Set your Prelims date' : 'Days to Prelims'} sub={prelims?.date ? formatDate(prelims.date) : undefined} />
        <Stat to="/syllabus" icon={ICONS.book} value={done === null ? '—' : `${Math.round(done)}%`} label="Syllabus Completed" bar={done} />
        <Stat to="/tracker/hours" icon={ICONS.clock} value={week ? `${(week.actualSeconds / 3600).toFixed(1)} h` : '—'} label="Study This Week" sub={week ? `Target: ${formatMinutes(week.targetMinutes)}` : undefined} />
        <Stat to="/revision" icon={ICONS.refresh} value={revision.data ? String(revision.data.today + revision.data.overdue) : '—'} label="Pending Revisions" />
        <Stat to="/settings" icon={ICONS.sprout} value={examPhase(countdowns)?.split(' ')[0] ?? '—'} label="Current Phase" sub={examPhase(countdowns) ? undefined : 'Set your exam dates'} />
      </section>
      <div className="mt-2 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-[4fr_5fr_3fr]">
        <Panel icon={ICONS.calendar} title="Today's Plan" aside={`${counted.filter((t) => t.status === 'DONE').length} / ${counted.length} done`}>
          {planner.isError && <Notice tone="error">{errorMessage(planner.error)}</Notice>}
          {setStatus.isError && <Notice tone="error">{errorMessage(setStatus.error)}</Notice>}
          {planner.data && tasks.length === 0 && <p className="text-sm text-ink-muted">Nothing planned for today. <Link to="/planner" className="font-semibold text-primary underline">Plan your day</Link></p>}
          <ul className="space-y-2">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 font-display text-lg">
                <input type="checkbox" className="h-4 w-4 accent-[var(--c-primary)]" checked={t.status === 'DONE'} disabled={t.status === 'SKIPPED'} onChange={(e) => setStatus.mutate({ id: t.id, status: e.target.checked ? 'DONE' : 'PLANNED' })} aria-label={`${t.title} done`} />
                <span className={cn('flex-1', t.status !== 'PLANNED' && 'text-ink-muted line-through')}>{t.title}</span>
                <span className="text-sm text-ink-muted">{t.estimateMin ? formatMinutes(t.estimateMin) : ''}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel icon={ICONS.book} title="Syllabus Progress" aside={done === null ? null : `Overall: ${Math.round(done)}%`}>
          {syllabus.isError && <Notice tone="error">{errorMessage(syllabus.error)}</Notice>}
          <ul className="divide-y divide-line">
            {papers.map((r) => {
              const v = r.p ? metricValue(r.p as Metric) : null;
              return (
                <li key={r.label} className="grid grid-cols-[1.5rem_minmax(0,3fr)_minmax(0,2fr)_2.5rem] items-center gap-3 py-2 text-sm">
                  <span className="font-display text-ink-muted">{r.n}</span>
                  <span className="truncate font-display text-base" title={r.label}>{r.label}</span>
                  <span className="h-2 rounded-full bg-surface-2"><span className="block h-2 rounded-full bg-success" style={{ width: `${v ?? 0}%` }} /></span>
                  <span className="text-right tabular-nums text-ink-muted">{v === null ? '—' : `${Math.round(v)}%`}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel icon={ICONS.flag} title="Key Milestones" className="lg:col-span-2 xl:col-span-1">
          <ol className="ml-2 border-l border-line">
            {countdowns.map((c) => (
              <li key={c.kind} className="relative pb-4 pl-5">
                <span className={cn('absolute -left-[7px] top-2 h-3 w-3 rounded-full border-2 border-primary', c.kind === nextKind ? 'bg-primary' : 'bg-surface')} />
                <p className="font-display text-lg text-primary">{STAGE_LABEL[c.kind]}</p>
                <p className="text-sm text-ink-muted">{c.date ? formatDate(c.date) : <Link to="/settings" className="underline">Set the date</Link>}</p>
              </li>
            ))}
          </ol>
          <p className="flex items-center gap-3 font-display text-lg text-primary"><Icon d={ICONS.dome} size={30} className="deco-art text-accent-ink" /> Final Selection</p>
        </Panel>
      </div>
      <Divider />
    </>
  );
}

type CardLayout = { id: string; visible: boolean; wide: boolean };

/** The saved view that holds the dashboard layout. */
const CUSTOM = 'Custom';
/** Widgets belonging to a tab that can be switched off. */
const CARD_AREA: Record<string, string> = { revisions: 'revision', interview: 'interview' };

/** Saved cards in their order, then every other card as hidden. Nothing saved = no extra widgets. */
function resolveLayout(saved: CardLayout[]): CardLayout[] {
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
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CardLayout[] | null>(null);
  const [areas] = useAreas();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  if (q.isPending || views.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">Could not load the dashboard: {errorMessage(q.error)}</Notice>;
  const d = q.data;
  const custom = views.data?.find((v) => v.name === CUSTOM);
  const layout = draft ?? resolveLayout(custom?.dashboard.cards ?? []);
  const shown = layout.filter((c) => c.visible);
  const hidden = layout.filter((c) => !c.visible && (!CARD_AREA[c.id] || areas.includes(CARD_AREA[c.id]!)));
  const stopEditing = () => { setEditing(false); setDraft(null); };
  const startEditing = () => { setDraft(layout); setEditing(true); };
  const saveLayout = () => save.mutate({ id: custom?.id ?? null, name: CUSTOM, dashboard: { cards: layout } }, { onSuccess: stopEditing });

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
      <Overview cycle={d.cycleName} countdowns={d.countdowns} />
      <div className="mb-4 mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl text-primary">More widgets</h2>
          <p className="text-sm text-ink-muted">{formatDate(d.today)} ({d.timezone})</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Button size="sm" onClick={saveLayout} disabled={save.isPending}>Save layout</Button>
              <Button size="sm" variant="ghost" onClick={() => setDraft(layout.map((c) => ({ ...c, visible: false })))}>Clear all</Button>
              <Button size="sm" variant="ghost" onClick={stopEditing}>Cancel</Button>
            </>
          ) : <Button size="sm" variant="secondary" onClick={startEditing}>Customise</Button>}
        </div>
      </div>
      {editing && (
        <Card className="mb-4">
          <p className="text-sm">Add widgets below, then move them with Up / Down or by dragging.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {hidden.map((c) => <Button key={c.id} size="sm" variant="secondary" onClick={() => setDraft([...layout.filter((x) => x.id !== c.id), { ...c, visible: true }])}>+ {meta(c.id).label}</Button>)}
          </div>
          {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
        </Card>
      )}
      {shown.length === 0 && <p className="text-sm text-ink-muted">No widgets yet. {editing ? 'Add one above.' : 'Press Customise to add readiness, tests, coverage and more.'}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {shown.map((c, i) => <DraggableCard key={c.id} id={c.id} wide={c.wide || meta(c.id).group} controls={editing ? controls(c, i) : null}>{render[c.id]}</DraggableCard>)}
        </div>
      </DndContext>
    </div>
  );
}
