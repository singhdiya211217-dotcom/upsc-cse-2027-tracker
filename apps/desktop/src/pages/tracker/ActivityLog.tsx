/** Study Tracker → Activity log: a day's timeline, manual & back-dated entries, edits. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LinkFields, linksPayload, type Links } from '../../components/LinkFields';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { ACTIVITY_LABEL, fmtDay, fmtDuration, fmtTime, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

const COLORS = ['var(--c-illus-1)', 'var(--c-illus-2)', 'var(--c-illus-3)', 'var(--c-accent)', 'var(--c-accent-2)', 'var(--c-accent-3)', 'var(--c-primary)'];
const colorFor = (key: string) => COLORS[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]!;

function ManualEntry({ date, onDone }: { date: string; onDone: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const add = useMutation(trpc.time.addManual.mutationOptions({ onSuccess: () => { void qc.invalidateQueries(); onDone(); } }));
  const [mode, setMode] = useState<'times' | 'duration'>('times');
  const [f, setF] = useState({ date, start: '', end: '', minutes: '', notes: '' });
  const [links, setLinks] = useState<Links>({ activityType: 'READING' });
  useEffect(() => setF((x) => ({ ...x, date })), [date]);
  return (
    <Card>
      <CardTitle>Add a session</CardTitle>
      <p className="text-xs text-ink-muted">For study you didn't time — including past days.</p>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({
            date: f.date,
            ...(mode === 'times' ? { startTime: f.start, endTime: f.end || null, durationMin: null } : { startTime: null, durationMin: Number(f.minutes) }),
            ...linksPayload(links),
            notes: f.notes || null,
          });
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Date" htmlFor="m-date"><Input id="m-date" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <div className="flex gap-1 pb-1" role="radiogroup" aria-label="Entry type">
            {(['times', 'duration'] as const).map((m) => (
              <button type="button" key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', mode === m ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>
                {m === 'times' ? 'Start & end' : 'Duration only'}
              </button>
            ))}
          </div>
          {mode === 'times' ? (
            <>
              <Field label="Start" htmlFor="m-start"><Input id="m-start" type="time" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
              <Field label="End" htmlFor="m-end"><Input id="m-end" type="time" required value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
            </>
          ) : (
            <Field label="Minutes" htmlFor="m-min"><Input id="m-min" className="w-28" type="number" min="1" max="960" required value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
          )}
        </div>
        <LinkFields value={links} onChange={setLinks} />
        <Input placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} aria-label="Notes" />
        {add.isError && <Notice tone="error">{errorMessage(add.error)}</Notice>}
        <div><Button type="submit" disabled={add.isPending}>Add session</Button></div>
      </form>
    </Card>
  );
}

type S = { id: string; source: string; state: string; activityType: string; subject: string | null; topic: string | null; resource: string | null; task: string | null; description: string | null; untimed: boolean; startedAt: string; endedAt: string | null; segments: { start: string; end: string }[]; secondsToday: number; overlaps: boolean };

function SessionRow({ s, tz, date }: { s: S; tz: string; date: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const edit = useMutation(trpc.time.edit.mutationOptions(inv));
  const del = useMutation(trpc.time.delete.mutationOptions(inv));
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const multi = s.segments.length > 1;
  const [f, setF] = useState({ start: '', end: '', minutes: String(Math.round(s.secondsToday / 60)), activityType: s.activityType });
  useEffect(() => { if (s.endedAt) setF((x) => ({ ...x, start: fmtTime(s.startedAt, tz), end: fmtTime(s.endedAt!, tz) })); }, [s.startedAt, s.endedAt, tz]);
  return (
    <li className="border-b border-line/60 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: colorFor(s.subject ?? 'none') }} aria-hidden />
        <span className="w-28 shrink-0 tabular-nums text-ink-muted">{s.untimed ? 'untimed' : `${fmtTime(s.startedAt, tz)}–${s.endedAt ? fmtTime(s.endedAt, tz) : 'now'}`}</span>
        <span className="flex-1">{ACTIVITY_LABEL[s.activityType]}{s.subject ? ` · ${s.subject}` : ''}{s.topic ? ` · ${s.topic}` : ''}{s.resource ? ` · ${s.resource}` : ''}{s.task ? ` · task: ${s.task}` : ''}{s.description ? ` — ${s.description}` : ''}</span>
        {s.overlaps && <Badge tone="warning" title="Overlaps another session on this day">overlaps</Badge>}
        {multi && <Badge title="Timer with pauses">{s.segments.length} parts</Badge>}
        <Badge>{s.source === 'TIMER' ? 'timer' : 'manual'}</Badge>
        <span className="w-16 text-right font-semibold tabular-nums">{fmtDuration(s.secondsToday)}</span>
        {s.state === 'STOPPED' && <button className="text-xs text-primary underline" onClick={() => setOpen((v) => !v)}>edit</button>}
      </div>
      {open && (
        <form
          className="mt-2 flex flex-wrap items-end gap-2 rounded-theme bg-surface-2 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            edit.mutate(
              multi || s.untimed
                ? { id: s.id, activeMinutes: multi ? Number(f.minutes) : undefined, ...(s.untimed ? { date, durationMin: Number(f.minutes), startTime: null } : {}), activityType: f.activityType as never }
                : { id: s.id, date, startTime: f.start, endTime: f.end, activityType: f.activityType as never },
              { onSuccess: () => setOpen(false) },
            );
          }}
        >
          {multi || s.untimed ? (
            <Field label="Active minutes" htmlFor={`e-m-${s.id}`}><Input id={`e-m-${s.id}`} className="w-24" type="number" min="1" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
          ) : (
            <>
              <Field label="Start" htmlFor={`e-s-${s.id}`}><Input id={`e-s-${s.id}`} type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
              <Field label="End" htmlFor={`e-e-${s.id}`}><Input id={`e-e-${s.id}`} type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
            </>
          )}
          <select aria-label="Activity" value={f.activityType} onChange={(e) => setF({ ...f, activityType: e.target.value })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
            {Object.entries(ACTIVITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <Button size="sm" type="submit">Save</Button>
          {!confirm ? <Button size="sm" variant="ghost" type="button" onClick={() => setConfirm(true)}>Delete…</Button> : <Button size="sm" variant="danger" type="button" onClick={() => del.mutate({ id: s.id })}>Delete permanently</Button>}
          <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button>
          {multi && <p className="w-full text-xs text-ink-muted">This timer session had pauses, so you change its active minutes rather than its clock times.</p>}
          {(edit.isError || del.isError) && <div className="w-full"><Notice tone="error">{errorMessage((edit.error ?? del.error)!)}</Notice></div>}
        </form>
      )}
    </li>
  );
}

export function ActivityLog() {
  const trpc = useTRPC();
  const { today, tz, addDays } = useToday();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? today;
  const q = useQuery(trpc.time.timeline.queryOptions({ date }));
  const setDate = (d: string) => setParams({ date: d });
  const [adding, setAdding] = useState(false);
  const pct = (iso: string) => {
    const d = new Date(iso);
    const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).formatToParts(d);
    const h = Number(parts.find((p) => p.type === 'hour')!.value) % 24;
    const m = Number(parts.find((p) => p.type === 'minute')!.value);
    return ((h * 60 + m) / 1440) * 100;
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Activity log"
        subtitle="Every session, as recorded. Editing changes the session itself — time is never counted twice."
        actions={<Button onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : 'Add a session'}</Button>}
      />
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">←</Button>
        <Input type="date" className="h-9 w-44" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
        <Button size="sm" variant="secondary" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day">→</Button>
        {date !== today && <Button size="sm" variant="ghost" onClick={() => setDate(today)}>Today</Button>}
        <span className="ml-2 font-display text-lg font-semibold">{fmtDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        {q.data && <span className="ml-auto font-display text-2xl font-bold">{fmtDuration(q.data.totalSeconds)}</span>}
      </div>
      {adding && <ManualEntry date={date} onDone={() => setAdding(false)} />}
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : (
        <>
          <Card>
            <div className="relative h-14 rounded-theme bg-surface-2" aria-label="Day timeline">
              {[0, 6, 12, 18].map((h) => <span key={h} className="absolute top-full mt-1 text-[10px] text-ink-muted" style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}:00</span>)}
              {q.data.sessions.filter((s) => !s.untimed).flatMap((s) =>
                s.segments.map((g, i) => {
                  const left = pct(g.start);
                  const right = g.end.slice(0, 10) !== g.start.slice(0, 10) && pct(g.end) < left ? 100 : pct(g.end);
                  return <div key={`${s.id}-${i}`} title={`${s.subject ?? 'No subject'} · ${ACTIVITY_LABEL[s.activityType]}`} className={cn('absolute inset-y-2 rounded', s.overlaps && 'ring-2 ring-warning')} style={{ left: `${left}%`, width: `${Math.max(0.4, right - left)}%`, background: colorFor(s.subject ?? 'none') }} />;
                }),
              )}
            </div>
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
              {([['By subject', q.data.bySubject], ['By activity', q.data.byActivity], ['By paper', q.data.byPaper]] as const).map(([title, rows]) => (
                <div key={title}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</p>
                  <ul className="mt-1 text-sm">{rows.map((r) => <li key={r.key} className="flex justify-between"><span>{title === 'By activity' ? ACTIVITY_LABEL[r.key] : r.key}</span><span className="tabular-nums">{fmtDuration(r.seconds)}</span></li>)}</ul>
                  {rows.length === 0 && <p className="text-sm text-ink-muted">—</p>}
                </div>
              ))}
            </div>
          </Card>
          {q.data.overlaps.length > 0 && <Notice>Some sessions overlap. Both are kept as recorded — edit one if that time was counted twice.</Notice>}
          <Card>
            <CardTitle>Sessions</CardTitle>
            {q.data.sessions.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Nothing recorded on this day.</p> : (
              <ul className="mt-2">{(q.data.sessions as S[]).map((s) => <SessionRow key={s.id} s={s} tz={tz} date={date} />)}</ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
