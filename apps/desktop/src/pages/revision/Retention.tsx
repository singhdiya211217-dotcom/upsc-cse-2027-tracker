/** Revision → Retention: record stand-alone checks and see every check, including revision results. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckFields, fmtScore, METHOD_LABEL, RATING_LABEL, type CheckInput, type Method } from '../../components/Revision';
import { TopicPicker } from '../../components/TopicPicker';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

type CheckRow = { method: string; rating: number | null; correct: number | null; incorrect: number | null; skipped: number | null; recalled: number | null; reviewed: number | null };
export const checkDetail = (c: CheckRow) =>
  c.method === 'MCQ' ? `${c.correct} correct, ${c.incorrect} wrong${c.skipped ? `, ${c.skipped} skipped (not counted)` : ''}`
    : c.method === 'FLASHCARDS' ? `${c.recalled} of ${c.reviewed} cards`
    : c.rating ? `${c.rating}/5 · ${RATING_LABEL[c.rating]}` : '';

export function AddCheck({ nodeId: fixedNode, onDone }: { nodeId?: string; onDone?: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const [node, setNode] = useState<{ id: string; title: string } | null>(null);
  const [check, setCheck] = useState<CheckInput | null>(null);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(0);
  const add = useMutation(trpc.revision.addCheck.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const move = useMutation(trpc.revision.reschedule.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const nodeId = fixedNode ?? node?.id;
  const prop = add.data?.proposal;
  return (
    <div className="flex flex-col gap-3">
      {!fixedNode && (node ? (
        <p className="text-sm">Topic: <strong>{node.title}</strong> <button className="text-xs underline" onClick={() => setNode(null)}>change</button></p>
      ) : <TopicPicker onPick={(t) => setNode(t)} placeholder="Search the topic you checked…" />)}
      <CheckFields key={key} onChange={setCheck} idPrefix="add" />
      <div className="flex flex-wrap gap-2">
        <Field label="Date" htmlFor="chk-date"><Input id="chk-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className="w-44" /></Field>
        <Field label="Notes (optional)" htmlFor="chk-notes"><Input id="chk-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="w-80" /></Field>
      </div>
      {add.isError && <Notice tone="error">{errorMessage(add.error)}</Notice>}
      {add.isSuccess && (
        <Notice tone="success">
          Saved · {add.data.score === null ? 'nothing attempted, no score' : fmtScore(add.data.score)}.
          {prop && (
            <span className="mt-2 block">
              {prop.reason}.{' '}
              {move.isSuccess ? <strong>Moved.</strong> : <Button size="sm" className="ml-1" onClick={() => move.mutate({ id: prop.revisionId, date: prop.date, reason: prop.reason })}>Move it to {fmtDay(prop.date)}</Button>}
            </span>
          )}
        </Notice>
      )}
      <div>
        <Button
          disabled={!nodeId || !check || add.isPending}
          onClick={() => add.mutate({ nodeId: nodeId!, check: check!, date, notes: notes || null }, { onSuccess: () => { setKey((k) => k + 1); setCheck(null); setNotes(''); onDone?.(); } })}
        >
          Save check
        </Button>
      </div>
    </div>
  );
}

export function Retention() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [method, setMethod] = useState<Method | null>(null);
  const q = useQuery(trpc.revision.checks.queryOptions({ method, limit: 300 }));
  const del = useMutation(trpc.revision.deleteCheck.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Retention" subtitle="Active recall, MCQs, flashcards and manual assessments — each one kept. MCQ accuracy excludes skipped questions. A poor stand-alone check offers to bring the next revision forward." />
      <Card>
        <CardTitle>Record a check</CardTitle>
        <div className="mt-3"><AddCheck /></div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>All checks</CardTitle>
          <div className="ml-auto flex gap-1">
            {([null, 'RECALL', 'MCQ', 'FLASHCARDS', 'MANUAL'] as const).map((m) => (
              <button key={m ?? 'all'} onClick={() => setMethod(m)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', method === m ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{m ? METHOD_LABEL[m] : 'All'}</button>
            ))}
          </div>
        </div>
        {del.isError && <Notice tone="error">{errorMessage(del.error)}</Notice>}
        {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : q.data.length === 0 ? <p className="mt-2 text-sm text-ink-muted">No checks yet.</p> : (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Date</th><th>Topic</th><th>Method</th><th>Result</th><th>Score</th><th /></tr></thead>
            <tbody>
              {q.data.map((c) => (
                <tr key={c.id} className="border-t border-line/60">
                  <td className="py-1.5 tabular-nums">{fmtDay(c.takenOn)}</td>
                  <td><Link to={`/revision/topic/${c.nodeId}`} className="font-semibold hover:underline">{c.title}</Link> <span className="text-xs text-ink-muted">{c.subject}</span></td>
                  <td>{METHOD_LABEL[c.method as Method]} {c.revisionId && <Badge>revision</Badge>}</td>
                  <td className="text-xs text-ink-muted">{checkDetail(c)}{c.notes ? ` · ${c.notes}` : ''}</td>
                  <td className="font-semibold tabular-nums">{c.score === null ? 'No score' : fmtScore(c.score)}</td>
                  <td className="text-right">{!c.revisionId && <button className="text-xs text-ink-muted underline" onClick={() => del.mutate({ id: c.id })}>delete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
