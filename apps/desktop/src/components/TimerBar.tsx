/**
 * Always-visible timer (top bar). Time comes from stored timestamps, so the
 * clock is right after reloads, restarts and sleep. Long sessions, or ones
 * left running while the app was closed, are confirmed or trimmed (D-059).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../lib/cn';
import { ACTIVITY_LABEL, fmtClock, fmtDuration } from '../lib/time';
import { useTRPC } from '../lib/trpc';
import { RecordDialog } from './Revision';
import { Button, Card, Input, Notice } from './ui';

export function useTimer() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery({ ...trpc.time.current.queryOptions(), refetchInterval: 30_000 });
  const inv = () => qc.invalidateQueries();
  return {
    q,
    start: useMutation(trpc.time.start.mutationOptions({ onSuccess: inv })),
    pause: useMutation(trpc.time.pause.mutationOptions({ onSuccess: inv })),
    resume: useMutation(trpc.time.resume.mutationOptions({ onSuccess: inv })),
    stop: useMutation(trpc.time.stop.mutationOptions({ onSuccess: inv })),
    update: useMutation(trpc.time.updateCurrent.mutationOptions({ onSuccess: inv })),
  };
}

/** Seconds shown on the clock, ticking locally between server refreshes. */
export function useLiveSeconds(cur: { state: string; activeSeconds: number } | null | undefined) {
  const [base, setBase] = useState({ at: Date.now(), secs: 0 });
  const [, tick] = useState(0);
  useEffect(() => {
    if (cur) setBase({ at: Date.now(), secs: cur.activeSeconds });
  }, [cur?.activeSeconds, cur?.state]);
  useEffect(() => {
    if (cur?.state !== 'RUNNING') return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [cur?.state]);
  if (!cur) return 0;
  return cur.state === 'RUNNING' ? base.secs + (Date.now() - base.at) / 1000 : cur.activeSeconds;
}

/** Stop flow including the long-session confirmation. */
export function StopDialog({ onClose: close, onStopped }: { onClose: () => void; onStopped?: (revisionId: string | null) => void }) {
  const t = useTimer();
  const [res, setRes] = useState<{ reasons: string[]; activeSeconds: number } | null>(null);
  const [trim, setTrim] = useState('');
  // A stopped revision timer goes straight on to recording its result (Phase 5).
  const onClose = (r?: { stopped: boolean; revisionId?: string | null }) => {
    close();
    if (r?.stopped && r.revisionId) onStopped?.(r.revisionId);
  };
  useEffect(() => {
    t.stop.mutate({}, {
      onSuccess: (r) => {
        if (r.stopped) onClose(r);
        else setRes({ reasons: r.reasons ?? [], activeSeconds: r.activeSeconds });
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (t.stop.isError) return <div className="fixed inset-0 z-50 grid place-items-center bg-black/30"><Card className="max-w-md"><Notice tone="error">{errorMessage(t.stop.error)}</Notice><Button className="mt-3" variant="ghost" onClick={() => onClose()}>Close</Button></Card></div>;
  if (!res) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Confirm session length" className="fixed inset-0 z-50 grid place-items-center bg-black/30">
      <Card className="flex w-full max-w-md flex-col gap-3">
        <h2 className="font-display text-lg font-bold">Is all of this study time?</h2>
        <p className="text-sm">The timer shows <strong>{fmtDuration(res.activeSeconds)}</strong>.</p>
        <ul className="list-disc pl-5 text-sm text-ink-muted">{res.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        <div className="flex flex-col gap-2">
          <Button onClick={() => t.stop.mutate({ confirm: true }, { onSuccess: (r) => onClose(r) })}>Yes, keep {fmtDuration(res.activeSeconds)}</Button>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (Number(trim) > 0) t.stop.mutate({ trimToMinutes: Number(trim) }, { onSuccess: (r) => onClose(r) }); }}>
            <Input type="number" min="1" placeholder="Minutes actually studied" value={trim} onChange={(e) => setTrim(e.target.value)} aria-label="Minutes actually studied" />
            <Button variant="secondary" type="submit">Keep only this</Button>
          </form>
          <Button variant="ghost" onClick={() => t.stop.mutate({ discard: true }, { onSuccess: (r) => onClose(r) })}>Discard this session</Button>
          <Button variant="ghost" onClick={() => onClose()}>Not now — keep the timer running</Button>
        </div>
      </Card>
    </div>
  );
}

export function TimerBar() {
  const t = useTimer();
  const cur = t.q.data;
  const secs = useLiveSeconds(cur);
  const [stopping, setStopping] = useState(false);
  const [recordRev, setRecordRev] = useState<string | null>(null);
  const record = recordRev && <RecordDialog revisionId={recordRev} onClose={() => setRecordRev(null)} />;
  if (!cur) {
    return (
      <>
      <Link to="/tracker" className="shrink-0 rounded-full border border-primary/60 px-4 py-1.5 text-sm font-semibold text-primary hover:bg-primary/5" title="Start the study timer">
        ▶ Start timer
      </Link>
      {record}
      </>
    );
  }
  return (
    <div className="flex shrink-0 items-center gap-2 rounded-full border border-primary/40 bg-primary/10 py-1 pl-3 pr-1 text-xs">
      <span className={`h-2 w-2 rounded-full ${cur.state === 'RUNNING' ? 'animate-pulse bg-success' : 'bg-warning'}`} aria-hidden />
      <Link to="/tracker" className="max-w-40 truncate font-semibold" title={[ACTIVITY_LABEL[cur.activityType], cur.subject, cur.topic, cur.task].filter(Boolean).join(' · ')}>
        {cur.task ?? cur.topic ?? cur.subject ?? ACTIVITY_LABEL[cur.activityType]}
      </Link>
      <span className="font-mono tabular-nums" aria-live="off">{fmtClock(secs)}</span>
      {cur.state === 'RUNNING' ? (
        <button className="rounded-full bg-surface px-2 py-1 font-semibold" onClick={() => t.pause.mutate()} aria-label="Pause timer">❚❚</button>
      ) : (
        <button className="rounded-full bg-surface px-2 py-1 font-semibold" onClick={() => t.resume.mutate()} aria-label="Resume timer">▶</button>
      )}
      <button className="rounded-full bg-primary px-2 py-1 font-semibold text-primary-ink" onClick={() => setStopping(true)} aria-label="Stop timer">■</button>
      {stopping && <StopDialog onClose={() => setStopping(false)} onStopped={setRecordRev} />}
      {record}
    </div>
  );
}
