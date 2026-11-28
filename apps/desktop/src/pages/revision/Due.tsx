/** Revision → Due & overdue: decisions, overdue, today, upcoming, recent, ready to start (D-065). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Illustration } from '../../components/illustrations';
import { RevisionRow } from '../../components/Revision';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtDay } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

function Section({ title, count, tone, children, empty }: { title: string; count: number; tone?: 'warning' | 'accent'; children: React.ReactNode; empty: string }) {
  return (
    <Card>
      <div className="flex items-center gap-2">
        <CardTitle>{title}</CardTitle>
        <Badge tone={count ? tone ?? 'muted' : 'muted'}>{count}</Badge>
      </div>
      {count === 0 ? <p className="mt-2 text-sm text-ink-muted">{empty}</p> : <ul className="mt-1">{children}</ul>}
    </Card>
  );
}

export function RevisionDue() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.revision.due.queryOptions());
  const start = useMutation(trpc.revision.startTrack.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [range, setRange] = useState<7 | 30>(7);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const d = q.data;
  const upcoming = d.upcoming.filter((r) => r.scheduledFor <= addDays(d.today, range));
  const nothing = d.needsDecision.length + d.overdue.length + d.today_.length + d.upcoming.length + d.recent.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Due & overdue"
        subtitle={`A revision counts only when you study and log the time. ${d.rules.graceDays === null ? 'Overdue revisions are never marked missed automatically.' : `After ${d.rules.graceDays} overdue days a revision is marked missed (kept in history) and a new date is proposed.`}`}
        actions={<Link to="/settings/revision" className="text-sm font-semibold text-primary underline">Intervals & rules</Link>}
      />
      {nothing && d.ready.total === 0 && (
        <Card className="flex flex-col items-center gap-2 py-8 text-center">
          <Illustration name="Lotus" size={64} />
          <p className="font-semibold">No revisions yet</p>
          <p className="max-w-md text-sm text-ink-muted">When a topic’s “Read standard book” and “Understand concept” are both ticked, it appears here to start revising. You can also start a track from any topic’s page in Syllabus.</p>
        </Card>
      )}
      {d.needsDecision.length > 0 && (
        <Section title="Needs your decision" count={d.needsDecision.length} tone="warning" empty="">
          {d.needsDecision.map((r) => <RevisionRow key={r.id} r={r} />)}
        </Section>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Section title="Overdue" count={d.overdue.length} tone="warning" empty="Nothing overdue.">
          {d.overdue.map((r) => <RevisionRow key={r.id} r={r} />)}
        </Section>
        <Section title="Due today" count={d.today_.length} tone="accent" empty="Nothing due today.">
          {d.today_.map((r) => <RevisionRow key={r.id} r={r} />)}
        </Section>
      </div>
      <Card>
        <div className="flex items-center gap-2">
          <CardTitle>Upcoming</CardTitle>
          <Badge>{upcoming.length}</Badge>
          <div className="ml-auto flex gap-1">
            {([7, 30] as const).map((n) => <button key={n} onClick={() => setRange(n)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', range === n ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{n} days</button>)}
          </div>
        </div>
        {upcoming.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Nothing in the next {range} days.</p> : <ul className="mt-1">{upcoming.map((r) => <RevisionRow key={r.id} r={r} compact />)}</ul>}
      </Card>
      <Card>
        <div className="flex items-center gap-2">
          <CardTitle>Ready to start revising</CardTitle>
          <Badge tone={d.ready.total ? 'accent' : 'muted'}>{d.ready.total}</Badge>
        </div>
        <p className="mt-1 text-xs text-ink-muted">Topics whose “Read standard book” and “Understand concept” are ticked and that no track covers yet. Revision 1 is set one first-step gap after the later tick.</p>
        {start.isError && <Notice tone="error">{errorMessage(start.error)}</Notice>}
        {d.ready.total === 0 ? <p className="mt-2 text-sm text-ink-muted">None right now.</p> : (
          <ul className="mt-1">
            {d.ready.items.map((t) => (
              <li key={t.nodeId} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <Link to={`/revision/topic/${t.nodeId}`} className="font-semibold hover:underline">{t.title}</Link>
                  <p className="truncate text-xs text-ink-muted">{t.subject} · {t.path.slice(0, -1).join(' › ')} · first studied {fmtDay(t.firstStudyDate)}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => start.mutate({ nodeId: t.nodeId })}>Start revising</Button>
              </li>
            ))}
            {d.ready.total > d.ready.items.length && <li className="pt-2 text-xs text-ink-muted">Showing the oldest {d.ready.items.length} of {d.ready.total}.</li>}
          </ul>
        )}
      </Card>
      <Section title="Last 14 days" count={d.recent.length} empty="No revisions completed or missed in the last 14 days.">
        {d.recent.map((r) => <RevisionRow key={r.id} r={r} compact />)}
      </Section>
    </div>
  );
}

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
