/** Study Tracker → Timer: start with links, or see and adjust the running timer. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChaiCup } from '../../components/illustrations';
import { LinkFields, linksPayload, type Links } from '../../components/LinkFields';
import { StopDialog, useLiveSeconds, useTimer } from '../../components/TimerBar';
import { Button, Card, CardTitle, Input, Notice, PageHeader } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { ACTIVITY_LABEL, fmtClock, fmtDuration, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export function TimerPage() {
  const trpc = useTRPC();
  const t = useTimer();
  const { today } = useToday();
  const cur = t.q.data;
  const secs = useLiveSeconds(cur);
  const [links, setLinks] = useState<Links>({ activityType: 'READING' });
  const [desc, setDesc] = useState('');
  const [stopping, setStopping] = useState(false);
  const day = useQuery(trpc.time.timeline.queryOptions({ date: today }));
  const err = [t.start, t.pause, t.resume, t.update].find((m) => m.isError);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Timer" subtitle="Only active time counts — pauses are excluded. The timer keeps running if you close the app; long sessions are confirmed when you stop." />
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      {cur ? (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-sm text-ink-muted">{[ACTIVITY_LABEL[cur.activityType], cur.subject, cur.topic, cur.resource, cur.task].filter(Boolean).join(' · ')}</p>
          <p className="font-mono text-6xl font-bold tabular-nums">{fmtClock(secs)}</p>
          <p className="text-xs text-ink-muted">Started {new Date(cur.startedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · {cur.state === 'PAUSED' ? 'Paused' : 'Running'}</p>
          {cur.confirm.required && <Notice>{cur.confirm.reasons.join(' · ')} — you'll be asked to confirm the time when you stop.</Notice>}
          <div className="flex gap-2">
            {cur.state === 'RUNNING' ? <Button variant="secondary" onClick={() => t.pause.mutate()}>Pause</Button> : <Button variant="secondary" onClick={() => t.resume.mutate()}>Resume</Button>}
            <Button onClick={() => setStopping(true)}>Stop & save</Button>
          </div>
          <form className="flex w-full max-w-lg gap-2" onSubmit={(e) => { e.preventDefault(); t.update.mutate({ description: desc || null }); }}>
            <Input placeholder={cur.description ?? 'What are you studying? (optional)'} value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Description" />
            <Button variant="ghost" type="submit">Save note</Button>
          </form>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <ChaiCup size={56} />
            <div>
              <CardTitle>Start studying</CardTitle>
              <p className="text-sm text-ink-muted">Pick what you're doing (all optional) and press start. You can also start from a task in Study Planner → Today.</p>
            </div>
          </div>
          <LinkFields value={links} onChange={setLinks} />
          <Input placeholder="Description (optional)" value={desc} onChange={(e) => setDesc(e.target.value)} aria-label="Description" />
          <div><Button size="lg" onClick={() => t.start.mutate({ ...linksPayload(links), description: desc || null })} disabled={t.start.isPending}>▶ Start timer</Button></div>
        </Card>
      )}
      <Card>
        <div className="flex items-center justify-between">
          <CardTitle>Today so far</CardTitle>
          <Link to="/tracker/log" className="text-sm font-semibold text-primary underline">Activity log</Link>
        </div>
        <p className="mt-2 font-display text-2xl font-bold">{day.data ? fmtDuration(day.data.totalSeconds) : '—'}</p>
        <ul className="mt-2 text-sm">
          {(day.data?.bySubject ?? []).map((s) => <li key={s.key} className="flex justify-between border-b border-line/50 py-1"><span>{s.key}</span><span className="tabular-nums">{fmtDuration(s.seconds)}</span></li>)}
          {day.data && day.data.sessions.length === 0 && <li className="text-ink-muted">No study recorded today yet.</li>}
        </ul>
      </Card>
      {stopping && <StopDialog onClose={() => setStopping(false)} />}
    </div>
  );
}
