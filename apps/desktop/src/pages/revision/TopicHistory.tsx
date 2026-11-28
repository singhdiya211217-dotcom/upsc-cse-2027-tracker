/** One topic's revision track and full history (every revision, miss, reschedule and check). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fmtScore, METHOD_LABEL, RecordDialog, type Method } from '../../components/Revision';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { fmtDay, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';
import { AddCheck, checkDetail } from './Retention';

const STATUS_TONE = { DONE: 'success', MISSED: 'warning', SKIPPED: 'muted', SCHEDULED: 'accent' } as const;

export function TopicHistory() {
  const { nodeId = '' } = useParams();
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const q = useQuery(trpc.revision.node.queryOptions({ nodeId }));
  const sets = useQuery(trpc.revision.intervalSets.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const start = useMutation(trpc.revision.startTrack.mutationOptions(inv));
  const state = useMutation(trpc.revision.setTrackState.mutationOptions(inv));
  const setSet = useMutation(trpc.revision.setTrackIntervalSet.mutationOptions(inv));
  const del = useMutation(trpc.revision.deleteTrack.mutationOptions(inv));
  const tpl = useQuery(trpc.editor.checklistTemplate.queryOptions());
  const tick = useMutation(trpc.editor.tick.mutationOptions(inv));
  const [first, setFirst] = useState('');
  const [recording, setRecording] = useState<string | null>(null);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const h = q.data;
  const tr = h.track;
  const err = [start, state, setSet, del, tick].find((m) => m.isError);
  const firstRevItem = tpl.data?.find((i) => i.label === h.suggestFirstRevisionItem);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={h.title} subtitle={h.path.slice(0, -1).join(' › ') || 'Revision history'} actions={<Link to="/revision" className="text-sm font-semibold text-primary underline">Due & overdue</Link>} />
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      {h.weak && <Notice tone="error">Repeatedly weak: the last {h.rules.weakStreak} results were below {h.rules.threshold}%.</Notice>}
      {firstRevItem && (
        <Notice tone="info">Revision 1 is done. Tick “{firstRevItem.label}” in the checklist? <Button size="sm" className="ml-2" onClick={() => tick.mutate({ nodeId, itemId: firstRevItem.id, done: true })}>Tick it</Button></Notice>
      )}

      {!tr ? (
        <Card>
          <CardTitle>No revision track</CardTitle>
          {h.coveredBy ? (
            <p className="mt-2 text-sm">Covered by the unit-level track on <Link to={`/revision/topic/${h.coveredBy.nodeId}`} className="font-semibold text-primary underline">{h.coveredBy.title}</Link> ({h.coveredBy.state.toLowerCase()}). You can still give this topic its own track.</p>
          ) : h.suggestStart ? (
            <p className="mt-2 text-sm">“Read standard book” and “Understand concept” are ticked — ready to start revising. First study date: <strong>{fmtDay(h.suggestStart.firstStudyDate)}</strong>.</p>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">Start one when you have studied this topic. Revision 1 comes one first-step gap after the first study date.</p>
          )}
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); start.mutate({ nodeId, firstStudyDate: first || null }); }}>
            <Field label="First study date" htmlFor="fs" hint={h.suggestStart ? 'Leave empty to use the checklist date' : 'Leave empty for today'}><Input id="fs" type="date" max={today} value={first} onChange={(e) => setFirst(e.target.value)} className="w-44" /></Field>
            <Button type="submit">Start revising</Button>
          </form>
        </Card>
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Revision track</CardTitle>
            <Badge tone={tr.state === 'ACTIVE' ? 'success' : 'muted'}>{tr.state.toLowerCase()}</Badge>
            {tr.topicsCovered > 1 && <Badge tone="accent">covers {tr.topicsCovered} topics</Badge>}
            <div className="ml-auto flex gap-2">
              {tr.state === 'ACTIVE' && <Button size="sm" variant="secondary" onClick={() => state.mutate({ trackId: tr.id, state: 'PAUSED' })}>Pause</Button>}
              {tr.state !== 'ACTIVE' && <Button size="sm" variant="secondary" onClick={() => state.mutate({ trackId: tr.id, state: 'ACTIVE' })}>Resume</Button>}
              {tr.state !== 'STOPPED' && <Button size="sm" variant="ghost" onClick={() => state.mutate({ trackId: tr.id, state: 'STOPPED' })}>Stop</Button>}
              {!tr.revisions.some((r) => r.status === 'DONE' || r.status === 'MISSED') && <Button size="sm" variant="ghost" onClick={() => del.mutate({ trackId: tr.id })}>Delete</Button>}
            </div>
          </div>
          <p className="mt-1 text-sm text-ink-muted">First studied {fmtDay(tr.firstStudyDate)} · intervals {tr.steps?.join(' → ')} days ({tr.intervalSetName}{tr.intervalSetId ? '' : ', from subject or default'}) · after the last step the last gap repeats.</p>
          <label className="mt-2 flex items-center gap-2 text-xs">Interval set for this track:
            <select aria-label="Interval set" value={tr.intervalSetId ?? ''} onChange={(e) => setSet.mutate({ trackId: tr.id, intervalSetId: e.target.value || null })} className="h-8 rounded-theme border border-line bg-surface px-2">
              <option value="">Subject’s / default</option>
              {sets.data?.sets.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.steps.join('-')})</option>)}
            </select>
          </label>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">#</th><th>Step</th><th>Scheduled</th><th>Status</th><th>Done</th><th>Time</th><th>Result</th><th>Why this date</th><th /></tr></thead>
            <tbody>
              {tr.revisions.map((r) => (
                <tr key={r.id} className="border-t border-line/60 align-top">
                  <td className="py-1.5 font-semibold">{r.seq}</td>
                  <td className="tabular-nums">{r.gapDays} d</td>
                  <td className="tabular-nums">{fmtDay(r.scheduledFor)}{r.originalScheduledFor !== r.scheduledFor && <span className="block text-[11px] text-ink-muted">first set {fmtDay(r.originalScheduledFor)}</span>}</td>
                  <td><Badge tone={STATUS_TONE[r.status as keyof typeof STATUS_TONE]}>{r.proposed ? 'proposed' : r.status.toLowerCase()}</Badge>{r.overdueDays > 0 && <span className="block text-[11px] text-warning">{r.overdueDays} d overdue</span>}</td>
                  <td className="tabular-nums">{r.completedOn ? fmtDay(r.completedOn) : '—'}</td>
                  <td className="tabular-nums">{r.loggedSeconds ? fmtDuration(r.loggedSeconds) : '—'}</td>
                  <td className="tabular-nums">{r.score === null ? '—' : <>{fmtScore(r.score)} <span className="text-[11px] text-ink-muted">{r.method ? METHOD_LABEL[r.method as Method] : ''}</span></>}</td>
                  <td className="max-w-80 text-xs text-ink-muted">{r.reason}{r.notes ? ` · Notes: ${r.notes}` : ''}</td>
                  <td className="text-right">{r.status === 'SCHEDULED' && !r.proposed && tr.state === 'ACTIVE' && <button className="text-xs font-semibold text-primary underline" onClick={() => setRecording(r.id)}>record</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card>
        <div className="flex items-baseline gap-2">
          <CardTitle>Retention</CardTitle>
          <span className="text-sm text-ink-muted">latest {fmtScore(h.trend.latest)}{h.trend.direction ? ` · trend ${h.trend.direction}` : ''}{h.trend.recent.length > 1 ? ` (${h.trend.recent.map(fmtScore).join(' → ')})` : ''}</span>
        </div>
        {h.checks.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No checks yet — insufficient data.</p> : (
          <ul className="mt-2 text-sm">
            {[...h.checks].reverse().map((c) => (
              <li key={c.id} className="flex gap-3 border-b border-line/60 py-1.5">
                <span className="w-24 tabular-nums">{fmtDay(c.takenOn)}</span>
                <span className="w-36">{METHOD_LABEL[c.method as Method]}{c.revisionId ? ' · revision' : ''}</span>
                <span className="flex-1 text-xs text-ink-muted">{checkDetail(c)}{c.notes ? ` · ${c.notes}` : ''}</span>
                <span className="font-semibold tabular-nums">{c.score === null ? 'No score' : fmtScore(c.score)}</span>
              </li>
            ))}
          </ul>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-primary">Record a stand-alone check</summary>
          <div className="mt-3"><AddCheck nodeId={nodeId} /></div>
        </details>
      </Card>
      {recording && <RecordDialog revisionId={recording} onClose={() => setRecording(null)} />}
    </div>
  );
}
