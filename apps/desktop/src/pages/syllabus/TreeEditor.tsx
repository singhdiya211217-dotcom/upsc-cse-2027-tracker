/**
 * Syllabus → Syllabus tree. Edit the hierarchy with drag-and-drop; click a
 * topic to tick its checklist, map papers, link, weight or rename it.
 */
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CoverageExplain } from '../../components/CoverageExplain';
import { ProgressBar } from '../../components/Progress';
import { TopicPanel } from '../../components/TopicPanel';
import { Badge, Button, Card, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText, PAPER_SHORT, STATUS_LABEL, STATUS_TONE } from '../../lib/format';
import { useTRPC } from '../../lib/trpc';

type TreeNode = {
  id: string;
  parentId: string | null;
  title: string;
  kind: string;
  leaf: boolean;
  leafCount: number;
  doneCount: number;
  completion: number | null;
  partial: number | null;
  status: string | null;
  papers: string[];
  explicitPapers: { code: string; excluded: boolean }[];
  reviewStatus: string;
  linked: boolean;
  weight: number | null;
};
type Drop = { overId: string; where: 'before' | 'inside' | 'after' } | null;

function Row({ n, depth, open, hasKids, selected, onToggle, onSelect, onAddChild, drop, dimmed }: {
  n: TreeNode; depth: number; open: boolean; hasKids: boolean; selected: boolean; onToggle: () => void; onSelect: () => void; onAddChild: () => void; drop: Drop; dimmed: boolean;
}) {
  const drag = useDraggable({ id: n.id });
  const dropZone = useDroppable({ id: n.id });
  const isOver = drop?.overId === n.id;
  return (
    <div
      ref={dropZone.setNodeRef}
      className={cn(
        'group relative flex items-center gap-2 border-b border-line/50 py-1.5 pr-2 text-sm',
        selected ? 'bg-primary/10' : 'hover:bg-surface-2',
        drag.isDragging && 'opacity-40',
        isOver && drop?.where === 'inside' && 'bg-accent/20 ring-2 ring-inset ring-accent',
        dimmed && 'opacity-60',
      )}
      style={{ paddingLeft: 6 + depth * 18 }}
    >
      {isOver && drop?.where === 'before' && <div className="absolute inset-x-0 top-0 h-0.5 bg-primary" />}
      {isOver && drop?.where === 'after' && <div className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />}
      <button ref={drag.setNodeRef} {...drag.listeners} {...drag.attributes} className="cursor-grab px-1 text-ink-muted opacity-0 group-hover:opacity-100" aria-label={`Drag ${n.title}`}>⋮⋮</button>
      {hasKids ? (
        <button onClick={onToggle} className="w-4 text-ink-muted" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${n.title}`}>{open ? '▾' : '▸'}</button>
      ) : <span className="w-4" />}
      <button onClick={onSelect} className={cn('min-w-0 flex-1 truncate text-left', depth === 0 && 'font-semibold', n.kind === 'GROUP' && 'italic')}>{n.title}</button>
      {n.reviewStatus === 'FLAGGED' && <Badge tone="warning">flagged</Badge>}
      {n.linked && <span title="Linked topic">🔗</span>}
      {n.explicitPapers.length > 0 && <Badge title={n.explicitPapers.map((p) => `${p.excluded ? '−' : '+'}${PAPER_SHORT[p.code] ?? p.code}`).join(' ')}>mapping</Badge>}
      {n.weight !== null && <Badge title="Custom weight">w {n.weight}</Badge>}
      {n.leaf && n.status && <Badge tone={STATUS_TONE[n.status]}>{STATUS_LABEL[n.status]}</Badge>}
      {!n.leaf && <span className="w-14 text-right text-xs text-ink-muted">{n.doneCount}/{n.leafCount}</span>}
      <ProgressBar className="w-36" value={n.completion} partial={n.partial} label={`${n.title} completion`} />
      <button onClick={onAddChild} className="hidden rounded-full bg-surface-2 px-2 text-xs font-semibold group-hover:inline" title="Add a topic under this one">+ under</button>
    </div>
  );
}

export function TreeEditor() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const overview = useQuery(trpc.editor.overview.queryOptions());
  const subjectKey = params.get('subject') ?? overview.data?.subjects.find((s) => s.nodeCount > 0)?.key ?? 'history';
  const tree = useQuery(trpc.editor.subjectTree.queryOptions({ subjectKey }));
  const trash = useQuery(trpc.editor.trash.queryOptions());
  const invalidate = () => qc.invalidateQueries({ queryKey: trpc.editor.pathKey() });
  const move = useMutation(trpc.editor.move.mutationOptions({ onSuccess: invalidate }));
  const create = useMutation(trpc.editor.create.mutationOptions({ onSuccess: invalidate }));
  const restore = useMutation(trpc.editor.restore.mutationOptions({ onSuccess: invalidate }));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(params.get('topic'));
  const [filter, setFilter] = useState('');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [drop, setDrop] = useState<Drop>(null);
  const [adding, setAdding] = useState<{ parentId: string | null } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [explain, setExplain] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const nodes = (tree.data?.nodes ?? []) as TreeNode[];
  const kids = useMemo(() => {
    const m = new Map<string | null, TreeNode[]>();
    for (const n of nodes) (m.get(n.parentId) ?? m.set(n.parentId, []).get(n.parentId)!).push(n);
    return m;
  }, [nodes]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  useEffect(() => setOpen(new Set()), [subjectKey]);

  // Filtering keeps ancestors of matches visible.
  const visibleIds = useMemo(() => {
    const text = filter.trim().toLowerCase();
    if (!text && !flaggedOnly) return null;
    const show = new Set<string>();
    for (const n of nodes) {
      const hit = (!text || n.title.toLowerCase().includes(text)) && (!flaggedOnly || n.reviewStatus === 'FLAGGED');
      if (!hit) continue;
      for (let cur: TreeNode | undefined = n; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) show.add(cur.id);
    }
    return show;
  }, [nodes, filter, flaggedOnly, byId]);

  const rows: { n: TreeNode; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const n of kids.get(parent) ?? []) {
      if (visibleIds && !visibleIds.has(n.id)) continue;
      rows.push({ n, depth });
      if (visibleIds || open.has(n.id)) walk(n.id, depth + 1);
    }
  };
  walk(null, 0);

  const whereFor = (e: DragMoveEvent | DragEndEvent): Drop => {
    if (!e.over || e.over.id === e.active.id) return null;
    const rect = e.over.rect;
    const start = e.activatorEvent as PointerEvent;
    const y = (start?.clientY ?? 0) + e.delta.y;
    const rel = (y - rect.top) / rect.height;
    return { overId: String(e.over.id), where: rel < 0.25 ? 'before' : rel > 0.75 ? 'after' : 'inside' };
  };
  const onDragEnd = (e: DragEndEvent) => {
    const d = whereFor(e);
    setDrop(null);
    if (!d) return;
    const activeId = String(e.active.id);
    const over = byId.get(d.overId)!;
    if (d.where === 'inside') {
      move.mutate({ id: activeId, parentId: over.id, index: (kids.get(over.id) ?? []).filter((k) => k.id !== activeId).length });
      setOpen((s) => new Set(s).add(over.id));
    } else {
      const sibs = (kids.get(over.parentId) ?? []).filter((k) => k.id !== activeId);
      const at = sibs.findIndex((s) => s.id === over.id) + (d.where === 'after' ? 1 : 0);
      move.mutate({ id: activeId, parentId: over.parentId, index: at });
    }
  };

  if (overview.isPending) return <Spinner />;
  if (overview.isError) return <Notice tone="error">{errorMessage(overview.error)}</Notice>;
  const subj = overview.data.subjects.find((s) => s.key === subjectKey);

  return (
    <div>
      <PageHeader title="Syllabus tree" subtitle="Drag ⋮⋮ to reorder or nest (top/bottom edge = before/after, middle = inside). Click a topic to tick its checklist, map papers, link or rename." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="subject" className="text-sm font-semibold">Subject</label>
        <select id="subject" value={subjectKey} onChange={(e) => { setParams({ subject: e.target.value }); setSelected(null); }} className="h-9 rounded-theme border border-line bg-surface px-2 text-sm">
          {overview.data.subjects.map((s) => <option key={s.key} value={s.key}>{s.name} ({s.leafCount} topics)</option>)}
        </select>
        {tree.data && (
          <button className="text-sm" onClick={() => setExplain(true)}>
            Coverage <span className="font-bold">{metricText(tree.data.completion as never)}</span> <span className="text-primary underline">how?</span>
          </button>
        )}
        <Input className="ml-auto h-9 max-w-xs" placeholder="Filter topics" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter topics" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={flaggedOnly} onChange={(e) => setFlaggedOnly(e.target.checked)} /> flagged on import</label>
        <Button size="sm" variant="secondary" onClick={() => setOpen(new Set(nodes.filter((n) => !n.leaf).map((n) => n.id)))}>Expand all</Button>
        <Button size="sm" variant="secondary" onClick={() => setOpen(new Set())}>Collapse</Button>
        <Button size="sm" variant="secondary" onClick={() => setShowTrash((v) => !v)}>Trash ({trash.data?.length ?? 0})</Button>
      </div>
      {move.isError && <Notice tone="error">{errorMessage(move.error)}</Notice>}
      {showTrash && (
        <Card className="mb-3">
          <p className="mb-2 text-sm font-semibold">Trash — deleted topics keep their progress until restored</p>
          {(trash.data ?? []).length === 0 ? <p className="text-sm text-ink-muted">Empty.</p> : (
            <ul className="space-y-1 text-sm">
              {trash.data!.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <span className="flex-1">{t.title} <span className="text-xs text-ink-muted">· {t.subject} · {new Date(t.deletedAt).toLocaleString('en-IN')}</span></span>
                  <Button size="sm" variant="ghost" onClick={() => restore.mutate({ id: t.id })}>Restore</Button>
                </li>
              ))}
            </ul>
          )}
          {restore.isError && <Notice tone="error">{errorMessage(restore.error)}</Notice>}
        </Card>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_440px] gap-4">
        <div>
          {tree.isPending ? <Spinner /> : tree.isError ? <Notice tone="error">{errorMessage(tree.error)}</Notice> : nodes.length === 0 ? (
            <Card className="text-sm text-ink-muted">No topics in {subj?.name} yet. Finalise its import in Import review, or add topics below.</Card>
          ) : (
            <DndContext sensors={sensors} onDragMove={(e) => setDrop(whereFor(e))} onDragEnd={onDragEnd} onDragCancel={() => setDrop(null)}>
              <div className="max-h-[calc(100vh-260px)] overflow-y-auto rounded-theme border border-line bg-surface">
                {rows.map(({ n, depth }) => (
                  <Row
                    key={n.id}
                    n={n}
                    depth={depth}
                    open={!!visibleIds || open.has(n.id)}
                    hasKids={!!kids.get(n.id)?.length}
                    selected={selected === n.id}
                    onToggle={() => setOpen((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
                    onSelect={() => setSelected(n.id)}
                    onAddChild={() => { setAdding({ parentId: n.id }); setNewTitle(''); }}
                    drop={drop}
                    dimmed={!!visibleIds && !!filter && !n.title.toLowerCase().includes(filter.toLowerCase())}
                  />
                ))}
              </div>
            </DndContext>
          )}
          <div className="mt-2">
            {adding ? (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newTitle.trim()) create.mutate({ subjectKey, parentId: adding.parentId, title: newTitle }, { onSuccess: (r) => { setAdding(null); setSelected(r.id); if (adding.parentId) setOpen((s) => new Set(s).add(adding.parentId!)); } }); }}>
                <Input autoFocus placeholder={adding.parentId ? `New topic under “${byId.get(adding.parentId)?.title}”` : `New top-level topic in ${subj?.name}`} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label="New topic title" />
                <Button type="submit">Add</Button>
                <Button type="button" variant="ghost" onClick={() => setAdding(null)}>Cancel</Button>
              </form>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => { setAdding({ parentId: null }); setNewTitle(''); }}>+ Add a top-level topic</Button>
            )}
            {create.isError && <Notice tone="error">{errorMessage(create.error)}</Notice>}
          </div>
        </div>
        <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
          {selected && byId.has(selected) ? <TopicPanel id={selected} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} /> : <Card className="text-sm text-ink-muted">Select a topic to see its checklist, papers and details.</Card>}
        </div>
      </div>
      {explain && subj && <CoverageExplain scope={{ subjectKey }} title={`${subj.name} coverage`} onClose={() => setExplain(false)} />}
    </div>
  );
}
