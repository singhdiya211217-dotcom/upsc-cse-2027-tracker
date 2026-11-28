import { formatMinutes } from '@upsc/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CoverageExplain, type Scope } from '../components/CoverageExplain';
import { Illustration, type IllustrationName } from '../components/illustrations';
import { ProgressBar } from '../components/Progress';
import { metricText, metricValue, type Metric } from '../lib/format';
import { Badge, Card, CardTitle, Notice, PageHeader, Spinner } from '../components/ui';
import { errorMessage } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

const STAGE_LABEL = { PRELIMS: 'Prelims', MAINS: 'Mains', INTERVIEW: 'Interview' } as const;

function formatDate(d: string) {
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Cards whose data does not exist yet. They say so plainly and name the phase. */
const WAITING: { title: string; phase: string; illus: IllustrationName; text: string }[] = [
  { title: "Today's tasks", phase: '4', illus: 'Kite', text: 'No tasks planned yet.' },
  { title: 'Due revisions', phase: '5', illus: 'Lotus', text: 'No revisions scheduled yet.' },
  { title: 'Study hours', phase: '4', illus: 'ChaiCup', text: 'No study sessions logged yet.' },
  { title: 'Prelims readiness', phase: '9', illus: 'Rangoli', text: 'Insufficient data.' },
  { title: 'Mains readiness', phase: '9', illus: 'PeacockFeather', text: 'Insufficient data.' },
  { title: 'Interview readiness', phase: '9', illus: 'Diya', text: 'Insufficient data.' },
  { title: 'Weak subjects', phase: '9', illus: 'BookStack', text: 'Needs practice and revision records.' },
  { title: 'Upcoming mock tests', phase: '6', illus: 'Kite', text: 'No tests recorded yet.' },
];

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
      <div className="flex justify-between text-xs"><span className="text-ink-muted">{label}</span><span className="font-semibold">{metricText(m)}</span></div>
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

export function Dashboard() {
  const trpc = useTRPC();
  const q = useQuery(trpc.dashboard.summary.queryOptions());

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">Could not load the dashboard: {errorMessage(q.error)}</Notice>;
  const d = q.data;

  return (
    <div>
      <PageHeader
        title="Command centre"
        subtitle={`${d.cycleName ?? 'No active exam cycle'} · Today is ${formatDate(d.today)} (${d.timezone})`}
      />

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
              <p className="mt-2 text-sm text-ink-muted">
                Date not set. <Link className="font-semibold text-primary underline" to="/settings">Add it in Settings</Link>
              </p>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardTitle>Study targets</CardTitle>
          <dl className="mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-ink-muted">Daily</dt><dd className="font-semibold">{formatMinutes(d.dailyTargetMinutes)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-muted">Weekly (Mon–Sun)</dt><dd className="font-semibold">{formatMinutes(d.weeklyTargetMinutes)}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-ink-muted">Actual vs planned hours appear once study tracking arrives (Phase 4).</p>
        </Card>
        <Card>
          <SyllabusCoverageCard />
        </Card>
        <Card>
          <CardTitle>Last backup</CardTitle>
          {d.lastBackup ? (
            <p className="mt-3 text-sm">
              {new Date(d.lastBackup.createdAt).toLocaleString('en-IN')} <Badge className="ml-1">{d.lastBackup.reason}</Badge>
            </p>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">No backups yet.</p>
          )}
          <Link to="/settings/backup" className="mt-3 inline-block text-sm font-semibold text-primary underline">Backup & restore</Link>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 font-display text-lg font-semibold">Waiting for data</h2>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {WAITING.map((w) => (
          <Card key={w.title} className="flex flex-col items-center gap-2 py-6 text-center">
            <Illustration name={w.illus} size={56} />
            <CardTitle className="text-sm">{w.title}</CardTitle>
            <p className="text-xs text-ink-muted">{w.text}</p>
            <Badge>Phase {w.phase}</Badge>
          </Card>
        ))}
      </div>
    </div>
  );
}
