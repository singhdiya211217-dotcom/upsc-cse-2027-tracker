/**
 * Shared revision UI (Phase 5): result entry for the four retention methods,
 * the record-a-revision dialog with its next-date proposal, and a revision row.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, cn } from '../lib/cn';
import { fmtDay, fmtDuration, useToday } from '../lib/time';
import { useTRPC } from '../lib/trpc';
import { useTimer } from './TimerBar';
import { Badge, Button, Card, Field, Input, Notice } from './ui';

export type Method = 'RECALL' | 'MCQ' | 'FLASHCARDS' | 'MANUAL';
export type CheckInput =
  | { method: 'RECALL' | 'MANUAL'; rating: number }
  | { method: 'MCQ'; correct: number; incorrect: number; skipped?: number }
  | { method: 'FLASHCARDS'; recalled: number; reviewed: number };

export const METHOD_LABEL: Record<Method, string> = { RECALL: 'Active recall', MCQ: 'MCQs', FLASHCARDS: 'Flashcards', MANUAL: 'Manual assessment' };
export const RATING_LABEL = ['', 'Forgot', 'Barely', 'Partly', 'Mostly', 'Fully'];
export const fmtScore = (s: number | null | undefined) => (s === null || s === undefined ? '—' : `${Math.round(s)}%`);

/** Form fields for one result. Calls onChange with a complete check, or null while incomplete. */
export function CheckFields({ onChange, idPrefix = 'chk' }: { onChange: (c: CheckInput | null) => void; idPrefix?: string }) {
  const [method, setMethod] = useState<Method>('RECALL');
  const [rating, setRating] = useState(0);
  const [n, setN] = useState({ a: '', b: '', c: '' });
  useEffect(() => {
    const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
    if (method === 'RECALL' || method === 'MANUAL') onChange(rating ? { method, rating } : null);
    else if (method === 'MCQ') {
      const correct = num(n.a), incorrect = num(n.b), skipped = n.c.trim() === '' ? 0 : num(n.c);
      onChange([correct, incorrect, skipped].every((x) => Number.isInteger(x) && x >= 0) && correct + incorrect > 0 ? { method, correct, incorrect, skipped } : null);
    } else {
      const recalled = num(n.a), reviewed = num(n.b);
      onChange(Number.isInteger(recalled) && Number.isInteger(reviewed) && reviewed > 0 && recalled >= 0 && recalled <= reviewed ? { method, recalled, reviewed } : null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, rating, n.a, n.b, n.c]);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Method">
        {(Object.keys(METHOD_LABEL) as Method[]).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', method === m ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>
            {METHOD_LABEL[m]}
          </button>
        ))}
      </div>
      {(method === 'RECALL' || method === 'MANUAL') && (
        <div>
          <p className="mb-1 text-xs text-ink-muted">How much did you remember? (1 = forgot … 5 = fully)</p>
          <div className="flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((r) => (
              <button key={r} type="button" role="radio" aria-checked={rating === r} onClick={() => setRating(r)} className={cn('flex w-16 flex-col items-center rounded-theme border px-2 py-1.5 text-xs', rating === r ? 'border-primary bg-primary/15 font-semibold' : 'border-line')}>
                <span className="text-base font-bold">{r}</span>
                <span className="text-[10px] text-ink-muted">{RATING_LABEL[r]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {method === 'MCQ' && (
        <div className="flex gap-2">
          <Field label="Correct" htmlFor={`${idPrefix}-a`}><Input id={`${idPrefix}-a`} className="w-24" type="number" min="0" value={n.a} onChange={(e) => setN({ ...n, a: e.target.value })} /></Field>
          <Field label="Incorrect" htmlFor={`${idPrefix}-b`}><Input id={`${idPrefix}-b`} className="w-24" type="number" min="0" value={n.b} onChange={(e) => setN({ ...n, b: e.target.value })} /></Field>
          <Field label="Skipped" htmlFor={`${idPrefix}-c`} hint="Not counted"><Input id={`${idPrefix}-c`} className="w-24" type="number" min="0" value={n.c} onChange={(e) => setN({ ...n, c: e.target.value })} /></Field>
        </div>
      )}
      {method === 'FLASHCARDS' && (
        <div className="flex gap-2">
          <Field label="Recalled" htmlFor={`${idPrefix}-a`}><Input id={`${idPrefix}-a`} className="w-24" type="number" min="0" value={n.a} onChange={(e) => setN({ ...n, a: e.target.value })} /></Field>
          <Field label="Reviewed" htmlFor={`${idPrefix}-b`}><Input id={`${idPrefix}-b`} className="w-24" type="number" min="1" value={n.b} onChange={(e) => setN({ ...n, b: e.target.value })} /></Field>
        </div>
      )}
    </div>
  );
}

/** Record the result of a revision: time (if none logged yet), result, and the next date. */
export function RecordDialog({ revisionId, onClose: close }: { revisionId: string; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  // Lists refresh only when the dialog closes, so the confirmation (and its checklist suggestion) stays visible.
  const onClose = () => { close(); void qc.invalidateQueries(); };
  const { today } = useToday();
  const [check, setCheck] = useState<CheckInput | null>(null);
  const [minutes, setMinutes] = useState('');
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [ownDate, setOwnDate] = useState('');
  const [done, setDone] = useState<null | { score: number; next: { date: string; reason: string }; suggestItem: string | null; nodeId: string }>(null);
  const info = useQuery(trpc.revision.get.queryOptions({ id: revisionId }));
  const pv = useQuery(trpc.revision.preview.queryOptions({ id: revisionId, check: check!, date }, { enabled: !!check }));
  const row = info.data;
  const complete = useMutation(trpc.revision.complete.mutationOptions());
  const tpl = useQuery(trpc.editor.checklistTemplate.queryOptions());
  const tick = useMutation(trpc.editor.tick.mutationOptions());
  const logged = info.data?.loggedSeconds ?? 0;
  const needMinutes = logged === 0;
  const minutesOk = !needMinutes || Number(minutes) >= 1;

  if (done) {
    const item = tpl.data?.find((i) => i.label === done.suggestItem);
    return (
      <Modal label="Revision recorded" onClose={onClose}>
        <h2 className="font-display text-lg font-bold">Revision recorded · {fmtScore(done.score)}</h2>
        <p className="text-sm">Next revision: <strong>{fmtDay(done.next.date)}</strong></p>
        <p className="text-xs text-ink-muted">{done.next.reason}</p>
        {done.suggestItem && item && (
          <Notice tone="info">
            First revision done. Tick “{done.suggestItem}” in this topic’s checklist?
            <div className="mt-2">
              {tick.isSuccess ? <span className="text-sm text-success">Ticked.</span> : <Button size="sm" onClick={() => tick.mutate({ nodeId: done.nodeId, itemId: item.id, done: true })}>Tick it</Button>}
            </div>
          </Notice>
        )}
        <Button onClick={onClose}>Close</Button>
      </Modal>
    );
  }

  return (
    <Modal label="Record revision" onClose={onClose}>
      <h2 className="font-display text-lg font-bold">Record revision{row ? ` ${row.seq} · ${row.title}` : ''}</h2>
      <p className="text-sm text-ink-muted">{logged > 0 ? <>Time logged for this revision: <strong className="text-ink">{fmtDuration(logged)}</strong></> : 'No time logged yet — a revision counts only with study time.'}</p>
      {needMinutes && (
        <Field label="Minutes spent revising" htmlFor="rec-min" hint="Added to your study hours as a Revision session.">
          <Input id="rec-min" type="number" min="1" max="960" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-32" />
        </Field>
      )}
      <Field label="Done on" htmlFor="rec-date"><Input id="rec-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className="w-44" /></Field>
      <CheckFields onChange={setCheck} idPrefix="rec" />
      <Field label="Notes (optional)" htmlFor="rec-notes"><Input id="rec-notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {check && pv.data?.next && (
        <div className="rounded-theme border border-line bg-surface-2 p-3 text-sm">
          <p>Score <strong>{fmtScore(pv.data.score)}</strong> → next revision <strong>{fmtDay(pv.data.next.date)}</strong></p>
          <p className="text-xs text-ink-muted">{pv.data.next.reason}</p>
          <label className="mt-2 flex items-center gap-2 text-xs">Or choose a date: <Input type="date" min={today} value={ownDate} onChange={(e) => setOwnDate(e.target.value)} className="h-8 w-40" aria-label="Your own next date" /></label>
        </div>
      )}
      {pv.isError && <Notice tone="error">{errorMessage(pv.error)}</Notice>}
      {complete.isError && <Notice tone="error">{errorMessage(complete.error)}</Notice>}
      <div className="flex gap-2">
        <Button
          disabled={!check || !minutesOk || complete.isPending}
          onClick={() =>
            complete.mutate(
              { id: revisionId, check: check!, date, notes: notes || null, durationMin: needMinutes ? Number(minutes) : null, nextDate: ownDate || null },
              { onSuccess: (r) => setDone({ score: r.score, next: r.next, suggestItem: r.suggestItem, nodeId: row?.nodeId ?? '' }) },
            )
          }
        >
          Save result
        </Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Card className="flex w-full max-w-lg flex-col gap-3">{children}</Card>
    </div>
  );
}

export interface RevRow {
  id: string;
  nodeId: string;
  title: string;
  path: string[];
  subject: string;
  isLeaf: boolean;
  topicsCovered: number;
  seq: number;
  gapDays: number;
  scheduledFor: string;
  originalScheduledFor: string;
  overdueDays: number;
  status: string;
  proposed: boolean;
  reason: string | null;
  score: number | null;
  completedOn: string | null;
  loggedSeconds: number;
  retention: number | null;
  weak: boolean;
}

/** One scheduled revision with its actions. */
export function RevisionRow({ r, compact }: { r: RevRow; compact?: boolean }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const timer = useTimer();
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const accept = useMutation(trpc.revision.accept.mutationOptions(inv));
  const move = useMutation(trpc.revision.reschedule.mutationOptions(inv));
  const missed = useMutation(trpc.revision.markMissed.mutationOptions(inv));
  const [recording, setRecording] = useState(false);
  const [moving, setMoving] = useState(false);
  const [to, setTo] = useState('');
  const running = timer.q.data?.revisionId === r.id;
  const err = [accept, move, missed, timer.start].find((m) => m.isError);
  const closed = r.status !== 'SCHEDULED';
  return (
    <li className="flex flex-col gap-1 border-b border-line/60 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link to={`/revision/topic/${r.nodeId}`} className="font-semibold hover:underline">{r.title}</Link>
        <Badge>Revision {r.seq}</Badge>
        {!closed && <span className="text-xs text-ink-muted">{r.gapDays}-day step</span>}
        {!r.isLeaf && <Badge tone="accent" title="A unit-level track covers every topic under it">{r.topicsCovered} topics</Badge>}
        {r.weak && <Badge tone="warning">weak</Badge>}
        {r.status === 'MISSED' && <Badge tone="warning">missed</Badge>}
        {r.status === 'DONE' && <Badge tone="success">done · {fmtScore(r.score)}</Badge>}
        <span className="ml-auto text-xs tabular-nums text-ink-muted">
          {closed ? (r.completedOn ? fmtDay(r.completedOn) : `was due ${fmtDay(r.scheduledFor)}`) : r.overdueDays > 0 ? <span className="font-semibold text-warning">{r.overdueDays} day{r.overdueDays > 1 ? 's' : ''} overdue</span> : r.scheduledFor === today ? 'today' : fmtDay(r.scheduledFor)}
        </span>
      </div>
      {!compact && <p className="text-xs text-ink-muted">{r.subject} · {r.path.slice(0, -1).join(' › ')}{r.retention !== null ? ` · last result ${fmtScore(r.retention)}` : ''}{r.loggedSeconds > 0 && !closed ? ` · ${fmtDuration(r.loggedSeconds)} logged` : ''}</p>}
      {r.reason && !compact && <p className="text-xs text-ink-muted">Why this date: {r.reason}{r.originalScheduledFor !== r.scheduledFor ? ` (first set for ${fmtDay(r.originalScheduledFor)})` : ''}</p>}
      {!closed && (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {r.proposed ? (
            <>
              <Button size="sm" onClick={() => accept.mutate({ id: r.id })}>Accept {r.scheduledFor < today ? 'for today' : fmtDay(r.scheduledFor)}</Button>
              <button className="underline" onClick={() => setMoving(!moving)}>pick another date</button>
            </>
          ) : running ? (
            <span className="font-semibold text-success">● timer running</span>
          ) : (
            <button className="font-semibold text-primary underline" onClick={() => timer.start.mutate({ revisionId: r.id })} disabled={!!timer.q.data}>▶ start timer</button>
          )}
          {!r.proposed && <button className="font-semibold underline" onClick={() => setRecording(true)} disabled={running}>record result</button>}
          {!r.proposed && <button className="underline" onClick={() => setMoving(!moving)}>move</button>}
          {!r.proposed && r.overdueDays > 0 && <button className="text-ink-muted underline" onClick={() => missed.mutate({ id: r.id })}>mark missed</button>}
          {moving && (
            <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (to) (r.proposed ? accept.mutate({ id: r.id, date: to }) : move.mutate({ id: r.id, date: to })); setMoving(false); }}>
              <Input type="date" min={today} value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-40" aria-label="New date" />
              <Button size="sm" variant="secondary" type="submit">Save</Button>
            </form>
          )}
        </div>
      )}
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      {recording && <RecordDialog revisionId={r.id} onClose={() => setRecording(false)} />}
    </li>
  );
}
