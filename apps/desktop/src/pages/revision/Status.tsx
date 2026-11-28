/** Revision → Subject status: per-subject status, weekly trend and repeatedly weak topics. */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fmtScore } from '../../components/Revision';
import { Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { fmtDay } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export function RevisionStatus() {
  const trpc = useTRPC();
  const q = useQuery(trpc.revision.overview.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const o = q.data;
  const maxCount = Math.max(1, ...o.weeks.map((w) => w.done + w.missed));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Subject status" subtitle={`Retention = each topic’s latest result. A topic is repeatedly weak after ${o.rules.weakStreak} results in a row below ${o.rules.threshold}%.`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ['Tracks', o.totals.tracks, `${o.totals.active} active`],
          ['Revisions done', o.totals.done, 'all time'],
          ['Missed', o.totals.missed, 'kept in history'],
          ['Retention checks', o.totals.checks, 'incl. revision results'],
          ['Weak topics', o.weakTopics.length, `${o.rules.weakStreak} poor in a row`],
        ].map(([label, n, sub]) => (
          <Card key={label as string} className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
            <p className="mt-1 font-display text-3xl font-bold">{n}</p>
            <p className="text-xs text-ink-muted">{sub}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardTitle>By subject</CardTitle>
        {o.subjects.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No revision tracks yet.</p> : (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr><th className="py-1">Subject</th><th>Tracks</th><th title="Leaf topics under an active track">Topics under revision</th><th>On schedule</th><th>Overdue</th><th>Avg retention</th><th>Done</th><th>Missed</th><th>Weak</th></tr>
            </thead>
            <tbody>
              {o.subjects.map((s) => (
                <tr key={s.subjectId} className="border-t border-line/60 tabular-nums">
                  <td className="py-1.5 font-semibold">{s.subject}</td>
                  <td>{s.active}{s.tracks > s.active ? ` (+${s.tracks - s.active} paused/stopped)` : ''}</td>
                  <td>{s.topicsCovered} of {s.leaves}</td>
                  <td>{s.onSchedule}</td>
                  <td className={s.overdue ? 'font-semibold text-warning' : ''}>{s.overdue}</td>
                  <td title={`Average of ${s.retentionTopics} tracked topics' latest result`}>{s.averageRetention === null ? 'No checks yet' : fmtScore(s.averageRetention)}</td>
                  <td>{s.done}</td>
                  <td>{s.missed}</td>
                  <td className={s.weak ? 'font-semibold text-warning' : ''}>{s.weak}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card>
        <CardTitle>Last 12 weeks</CardTitle>
        <p className="text-xs text-ink-muted">Bars: revisions done (solid) and missed (outlined) per Monday–Sunday week. Number: average result that week.</p>
        <div className="mt-3 grid grid-cols-12 items-end gap-1.5" style={{ height: 150 }}>
          {o.weeks.map((w) => (
            <div key={w.weekStart} className="flex h-full flex-col items-center justify-end gap-0.5" title={`Week of ${w.weekStart}: ${w.done} done, ${w.missed} missed, ${w.count} results, average ${fmtScore(w.average)}`}>
              <span className="text-[10px] tabular-nums text-ink-muted">{w.average === null ? '' : fmtScore(w.average)}</span>
              {w.missed > 0 && <div className="w-full rounded-sm border border-warning" style={{ height: `${(w.missed / maxCount) * 100}px` }} />}
              {w.done > 0 && <div className="w-full rounded-sm bg-success" style={{ height: `${(w.done / maxCount) * 100}px` }} />}
              <span className="text-[10px] text-ink-muted">{fmtDay(w.weekStart, { day: 'numeric', month: 'short' })}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>Repeatedly weak topics</CardTitle>
        {o.weakTopics.length === 0 ? <p className="mt-2 text-sm text-ink-muted">None. A topic appears here after {o.rules.weakStreak} results in a row below {o.rules.threshold}%.</p> : (
          <ul className="mt-1">
            {o.weakTopics.map((w) => (
              <li key={w.nodeId} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <Link to={`/revision/topic/${w.nodeId}`} className="font-semibold hover:underline">{w.title}</Link>
                  <p className="truncate text-xs text-ink-muted">{w.subject} · {w.path.slice(0, -1).join(' › ')}</p>
                </div>
                <span className="text-xs tabular-nums text-ink-muted">recent: {w.recent.map(fmtScore).join(' → ')}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
