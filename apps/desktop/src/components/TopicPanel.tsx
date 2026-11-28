/**
 * Topic detail: checklist (drives completion), status, override, papers
 * (inherited / added / excluded), linked topics, weight, details and source.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cn, errorMessage } from '../lib/cn';
import { metricText, PAPER_SHORT, SCOPE_LABEL, STATUS_LABEL, STATUS_TONE } from '../lib/format';
import { useTRPC } from '../lib/trpc';
import { Badge, Button, Card, CardTitle, Input, Notice, Spinner } from './ui';

function useEditorMutations() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  // Checklist ticks also change revision suggestions (D-065), so refresh those too.
  const done = { onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: trpc.editor.pathKey() }), qc.invalidateQueries({ queryKey: trpc.revision.pathKey() })]) };
  return {
    tick: useMutation(trpc.editor.tick.mutationOptions(done)),
    update: useMutation(trpc.editor.update.mutationOptions(done)),
    status: useMutation(trpc.editor.setManualStatus.mutationOptions(done)),
    override: useMutation(trpc.editor.setOverride.mutationOptions(done)),
    paper: useMutation(trpc.editor.setNodePaper.mutationOptions(done)),
    link: useMutation(trpc.editor.link.mutationOptions(done)),
    unlink: useMutation(trpc.editor.unlink.mutationOptions(done)),
    weight: useMutation(trpc.editor.setWeight.mutationOptions(done)),
    addItem: useMutation(trpc.editor.addTopicItem.mutationOptions(done)),
    hideItem: useMutation(trpc.editor.setTopicItemHidden.mutationOptions(done)),
    remove: useMutation(trpc.editor.delete.mutationOptions(done)),
    // ticking from a resource suggestion also refreshes the resource view
  };
}

function firstError(m: ReturnType<typeof useEditorMutations>) {
  for (const x of Object.values(m)) if (x.isError) return errorMessage(x.error);
  return null;
}

function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{title}</h3>
        {right}
      </div>
      {children}
    </section>
  );
}

/**
 * Resources linked to this topic (or a parent), and the one-click checklist
 * suggestion when everything linked is finished (DECISIONS D-053).
 */
/** Revision track summary for this topic (Phase 5); full history on its own page. */
function TopicRevision({ nodeId }: { nodeId: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.revision.node.queryOptions({ nodeId }));
  const start = useMutation(trpc.revision.startTrack.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  if (!q.data) return null;
  const h = q.data;
  const open = h.track?.revisions.find((r) => r.status === 'SCHEDULED');
  const done = h.track?.revisions.filter((r) => r.status === 'DONE').length ?? 0;
  return (
    <Section title="Revision" right={<Link to={`/revision/topic/${nodeId}`} className="text-xs text-primary underline">History</Link>}>
      {h.track ? (
        <p className="text-sm">
          {h.track.state === 'ACTIVE' ? (open ? <>Revision {open.seq} {open.overdueDays > 0 ? <strong className="text-warning">{open.overdueDays} days overdue</strong> : <>on <strong>{open.scheduledFor}</strong></>}</> : 'No revision scheduled') : <>Track {h.track.state.toLowerCase()}</>}
          <span className="text-ink-muted"> · {done} done · latest result {h.trend.latest === null ? '—' : `${Math.round(h.trend.latest)}%`}{h.weak ? ' · weak' : ''}</span>
        </p>
      ) : h.coveredBy ? (
        <p className="text-sm text-ink-muted">Covered by the track on “{h.coveredBy.title}”.</p>
      ) : h.suggestStart ? (
        <div className="flex flex-wrap items-center gap-2 rounded-theme bg-success/10 p-2 text-sm">
          <span className="flex-1">Book read and concept understood — start revising? (first study {h.suggestStart.firstStudyDate})</span>
          <Button size="sm" onClick={() => start.mutate({ nodeId })}>Start revising</Button>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">No revision track. <Link to={`/revision/topic/${nodeId}`} className="text-primary underline">Start one</Link></p>
      )}
      {start.isError && <Notice tone="error">{errorMessage(start.error)}</Notice>}
    </Section>
  );
}

function TopicResources({ nodeId, checklist, onTick }: { nodeId: string; checklist: { id: string; label: string; done: boolean; applies: boolean; hidden: boolean }[]; onTick: (itemId: string) => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.resources.forTopic.queryOptions({ nodeId }));
  if (!q.data) return null;
  const suggestions = q.data.suggestions
    .map((s) => ({ ...s, item: checklist.find((c) => c.label === s.label && c.applies && !c.hidden && !c.done) }))
    .filter((s) => s.item);
  return (
    <Section title="Resources" right={<Link to="/resources/library" className="text-xs text-primary underline">Library</Link>}>
      {suggestions.map((s) => (
        <div key={s.label} className="mb-2 flex flex-wrap items-center gap-2 rounded-theme bg-success/10 p-2 text-sm">
          <span className="flex-1">Finished {s.because.join(', ')} — tick “{s.label}”?</span>
          <Button size="sm" onClick={() => onTick(s.item!.id)}>Tick it</Button>
        </div>
      ))}
      {q.data.resources.length === 0 ? (
        <p className="text-sm text-ink-muted">No resource linked yet. Link one from a resource's page.</p>
      ) : (
        <ul className="space-y-1.5 text-sm">
          {q.data.resources.map((r) => (
            <li key={r.id}>
              <div className="flex items-center gap-2">
                <Link to={`/resources/r/${r.id}`} className="flex-1 truncate font-semibold hover:underline">{r.name}</Link>
                {r.inherited && <span className="text-xs text-ink-muted">via parent</span>}
                <span className="text-xs tabular-nums text-ink-muted">{metricText(r.headline as never)}</span>
              </div>
              {r.units.length > 0 && (
                <p className="text-xs text-ink-muted">{r.units.map((u) => `${u.done ? '✓' : '○'} ${u.title}`).join(' · ')}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function TopicPanel({ id, onClose, onDeleted }: { id: string; onClose?: () => void; onDeleted?: () => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.topic.queryOptions({ id }));
  const m = useEditorMutations();
  const [title, setTitle] = useState('');
  const [editTitle, setEditTitle] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideMode, setOverrideMode] = useState<null | boolean>(null);
  const [newItem, setNewItem] = useState({ label: '', mandatory: false, appliesTo: 'ALL' as 'ALL' | 'PRELIMS' | 'MAINS' });
  const [linkSearch, setLinkSearch] = useState('');
  const [weight, setWeight] = useState('');
  const [details, setDetails] = useState({ description: '', notes: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const search = useQuery({ ...trpc.editor.search.queryOptions({ q: linkSearch }), enabled: linkSearch.trim().length >= 2 });

  useEffect(() => {
    if (!q.data) return;
    setTitle(q.data.title);
    setWeight(q.data.weight === null ? '' : String(q.data.weight));
    setDetails({ description: q.data.description ?? '', notes: q.data.notes ?? '' });
  }, [q.data?.id, q.data?.title, q.data?.weight, q.data?.description, q.data?.notes]);
  useEffect(() => {
    setEditTitle(false);
    setOverrideMode(null);
    setConfirmDelete(false);
    setLinkSearch('');
  }, [id]);

  if (q.isPending) return <Card><Spinner /></Card>;
  if (q.isError) return <Card><Notice tone="error">{errorMessage(q.error)}</Notice></Card>;
  const t = q.data;
  const err = firstError(m);
  const c = t.completion;

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-ink-muted" title={t.path.join(' › ')}>{t.path.slice(0, -1).join(' › ') || 'Top level'}</p>
          {editTitle ? (
            <form className="mt-1 flex gap-2" onSubmit={(e) => { e.preventDefault(); m.update.mutate({ id, title }, { onSuccess: () => setEditTitle(false) }); }}>
              <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Topic title" />
              <Button size="sm" type="submit">Save</Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => setEditTitle(false)}>Cancel</Button>
            </form>
          ) : (
            <button className="mt-1 text-left font-display text-lg font-bold leading-snug hover:underline" onClick={() => setEditTitle(true)} title="Click to rename">{t.title}</button>
          )}
          {t.originalTitle && <p className="text-xs text-ink-muted">Printed as: “{t.originalTitle}”</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {t.status && <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABEL[t.status]}</Badge>}
          {onClose && <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close topic">✕</Button>}
        </div>
      </div>
      {t.reviewStatus === 'FLAGGED' && <Notice>Flagged during import review{t.notes ? `: ${t.notes}` : ''}. Rename, move or delete it here as needed.</Notice>}
      {err && <Notice tone="error">{err}</Notice>}

      {t.leaf ? (
        <>
          <Section
            title="Checklist"
            right={c && <span className="text-xs text-ink-muted">{c.mandatoryDone}/{c.mandatoryApplicable} mandatory · {c.done}/{c.applicable} all</span>}
          >
            <ul className="space-y-1">
              {t.checklist.map((it) => (
                <li key={it.id} className={cn('group flex items-center gap-2 text-sm', (!it.applies || it.hidden) && 'opacity-50')}>
                  <input
                    type="checkbox"
                    id={`chk-${it.id}`}
                    checked={it.done}
                    disabled={!it.applies || it.hidden || m.tick.isPending}
                    onChange={(e) => m.tick.mutate({ nodeId: id, itemId: it.id, done: e.target.checked })}
                    className="h-4 w-4 accent-[var(--c-primary)]"
                  />
                  <label htmlFor={`chk-${it.id}`} className={cn('flex-1', it.hidden && 'line-through')}>{it.label}</label>
                  {it.mandatory && <Badge tone="accent">mandatory</Badge>}
                  {it.appliesTo !== 'ALL' && <Badge title={SCOPE_LABEL[it.appliesTo]}>{it.appliesTo === 'PRELIMS' ? 'Prelims' : 'Mains'}</Badge>}
                  {!it.applies && !it.hidden && <span className="text-xs text-ink-muted">not mapped</span>}
                  <button
                    className="hidden text-xs text-ink-muted underline group-hover:inline"
                    onClick={() => m.hideItem.mutate({ nodeId: id, itemId: it.id, hidden: it.custom ? true : !it.hidden })}
                  >
                    {it.custom ? 'remove' : it.hidden ? 'use again' : 'not for this topic'}
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="mt-2 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (newItem.label.trim()) m.addItem.mutate({ nodeId: id, ...newItem }, { onSuccess: () => setNewItem({ label: '', mandatory: false, appliesTo: 'ALL' }) });
              }}
            >
              <Input className="h-8 flex-1" placeholder="Add an item for this topic only" value={newItem.label} onChange={(e) => setNewItem({ ...newItem, label: e.target.value })} aria-label="New checklist item" />
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={newItem.mandatory} onChange={(e) => setNewItem({ ...newItem, mandatory: e.target.checked })} /> mandatory</label>
              <Button size="sm" variant="secondary" type="submit">Add</Button>
            </form>
          </Section>

          <Section title="Status & completion">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor="manual-status" className="text-ink-muted">Mark as</label>
              <select
                id="manual-status"
                value={t.manualStatus ?? ''}
                onChange={(e) => m.status.mutate({ nodeId: id, status: (e.target.value || null) as 'NEEDS_REVISION' | 'WEAK' | 'ON_HOLD' | null })}
                className="h-8 rounded-theme border border-line bg-surface px-2 text-sm"
              >
                <option value="">— from checklist —</option>
                <option value="NEEDS_REVISION">Needs revision</option>
                <option value="WEAK">Weak</option>
                <option value="ON_HOLD">On hold</option>
              </select>
            </div>
            <p className="mt-2 text-sm">
              {c?.complete ? '✅ Counts as complete' : '⬜ Not complete yet'}
              <span className="text-ink-muted"> · {c?.basis === 'override' ? `manual override: “${t.overrideReason}”` : c?.basis === 'no-mandatory-items' ? 'no mandatory items apply' : 'from mandatory checklist items'}</span>
            </p>
            {t.override === null ? (
              overrideMode === null ? (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setOverrideMode(true)}>Mark complete manually…</Button>
                  <Button size="sm" variant="ghost" onClick={() => setOverrideMode(false)}>Mark not complete…</Button>
                </div>
              ) : (
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); m.override.mutate({ nodeId: id, complete: overrideMode, reason: overrideReason }, { onSuccess: () => { setOverrideMode(null); setOverrideReason(''); } }); }}>
                  <Input autoFocus className="h-8" placeholder="Reason (required, recorded in history)" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} aria-label="Override reason" />
                  <Button size="sm" type="submit">Save</Button>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setOverrideMode(null)}>Cancel</Button>
                </form>
              )
            ) : (
              <Button size="sm" variant="ghost" className="mt-2" onClick={() => m.override.mutate({ nodeId: id, complete: null, reason: null })}>Remove manual override</Button>
            )}
          </Section>
        </>
      ) : (
        <p className="text-sm text-ink-muted">This heading has {t.childCount} item(s) under it; its progress comes from them. Checklists live on the topics without children.</p>
      )}

      <TopicRevision nodeId={id} />
      <TopicResources nodeId={id} checklist={t.leaf ? t.checklist : []} onTick={(itemId) => m.tick.mutate({ nodeId: id, itemId, done: true })} />

      <Section title="Papers (inherited from subject and parents)">
        <ul className="grid grid-cols-1 gap-1 text-sm">
          {t.papers.map((p) => (
            <li key={p.code} className="flex items-center gap-2">
              <span className={cn('w-16 font-semibold', !p.effective && 'text-ink-muted line-through')}>{PAPER_SHORT[p.code] ?? p.code}</span>
              <span className="flex-1 truncate text-xs text-ink-muted">
                {p.effective ? (p.origin === 'here' ? 'added here' : p.origin === 'subject' ? 'from subject' : p.origin?.startsWith('inherited:') ? `from “${p.origin.slice(10)}”` : 'mapped') : p.override === 'exclude' ? 'excluded here' : 'not mapped'}
              </span>
              <select
                aria-label={`Mapping for ${p.name}`}
                value={p.override ?? 'inherit'}
                onChange={(e) => m.paper.mutate({ id, paper: p.code, mode: e.target.value as 'add' | 'exclude' | 'inherit' })}
                className="h-7 rounded-theme border border-line bg-surface px-1 text-xs"
              >
                <option value="inherit">inherit</option>
                <option value="add">map here</option>
                <option value="exclude">exclude here</option>
              </select>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-ink-muted">Changes here apply to this topic and everything under it.</p>
      </Section>

      <Section title="Linked topics (counted once in overall coverage)">
        {t.linked.length === 0 ? <p className="text-sm text-ink-muted">Not linked.</p> : (
          <ul className="space-y-1 text-sm">
            {t.linked.map((l) => <li key={l.id}>🔗 {l.path.join(' › ')}</li>)}
          </ul>
        )}
        <div className="mt-2 flex gap-2">
          <Input className="h-8" placeholder="Search a topic to link (e.g. History Optional)" value={linkSearch} onChange={(e) => setLinkSearch(e.target.value)} aria-label="Search topic to link" />
          {t.linked.length > 0 && <Button size="sm" variant="ghost" onClick={() => m.unlink.mutate({ id })}>Unlink</Button>}
        </div>
        {search.data && linkSearch.length >= 2 && (
          <ul className="mt-1 max-h-40 overflow-y-auto rounded-theme border border-line text-sm">
            {search.data.filter((r) => r.id !== id).map((r) => (
              <li key={r.id}>
                <button className="w-full px-2 py-1 text-left hover:bg-surface-2" onClick={() => m.link.mutate({ ids: [id, r.id] }, { onSuccess: () => setLinkSearch('') })}>
                  {r.title} <span className="text-xs text-ink-muted">· {r.subject}</span>
                </button>
              </li>
            ))}
            {search.data.length === 0 && <li className="px-2 py-1 text-ink-muted">No matches.</li>}
          </ul>
        )}
      </Section>

      <Section title="Weight & details">
        <form className="flex items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); m.weight.mutate({ target: 'node', id, weight: weight.trim() === '' ? null : Number(weight) }); }}>
          <label htmlFor="node-weight" className="text-ink-muted">Weight among siblings</label>
          <Input id="node-weight" className="h-8 w-24" type="number" min="0" step="any" placeholder="default" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <Button size="sm" variant="secondary" type="submit">Set</Button>
          <span className="text-xs text-ink-muted">Blank = default (number of topics under it)</span>
        </form>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <select aria-label="Priority" value={t.priority ?? ''} onChange={(e) => m.update.mutate({ id, priority: (e.target.value || null) as never })} className="h-8 rounded-theme border border-line bg-surface px-2">
            <option value="">Priority —</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option>
          </select>
          <select aria-label="Difficulty" value={t.difficulty ?? ''} onChange={(e) => m.update.mutate({ id, difficulty: e.target.value ? Number(e.target.value) : null })} className="h-8 rounded-theme border border-line bg-surface px-2">
            <option value="">Difficulty —</option>{[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d} {d === 1 ? '(easy)' : d === 5 ? '(hard)' : ''}</option>)}
          </select>
        </div>
        <textarea className="mt-2 w-full rounded-theme border border-line bg-surface p-2 text-sm" rows={2} placeholder="Description" value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} aria-label="Description" />
        <textarea className="mt-1 w-full rounded-theme border border-line bg-surface p-2 text-sm" rows={3} placeholder="Your notes" value={details.notes} onChange={(e) => setDetails({ ...details, notes: e.target.value })} aria-label="Notes" />
        <Button size="sm" variant="secondary" onClick={() => m.update.mutate({ id, description: details.description || null, notes: details.notes || null })}>Save details</Button>
      </Section>

      <Section title="Source">
        <p className="text-xs text-ink-muted">
          {t.source.kind === 'USER' ? 'Added by you.' : `${t.source.file ?? ''}${t.source.page ? ` · page ${t.source.page}` : ''}${t.source.ref ? ` · ${t.source.ref}` : ''}`}
        </p>
        {t.source.text && <p className="mt-1 text-xs text-ink-muted">“{t.source.text}”</p>}
      </Section>

      <div className="border-t border-line pt-3">
        {!confirmDelete ? (
          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete…</Button>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <span>Move “{t.title}”{t.childCount ? ` and everything under it` : ''} to the Trash? Progress is kept and it can be restored.</span>
            <Button size="sm" variant="danger" onClick={() => m.remove.mutate({ id }, { onSuccess: () => onDeleted?.() })}>Move to Trash</Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
          </div>
        )}
      </div>
    </Card>
  );
}


