/**
 * Syllabus → Topic explorer (D-110): every topic with its metrics; columns you
 * can show/hide, drag to reorder and resize; sort, group and filter; saved
 * views; bulk actions; export of exactly what is on screen.
 */
import { applyFilters, EXPLORER_COLUMNS, groupRows, sortRows, type ExplorerFilters, type ExplorerRow, type GroupKey, type SortSpec, type ViewState } from '@upsc/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExportDialog } from '../../components/ExportDialog';
import { Badge, Button, Card, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { PAPER_SHORT, STATUS_LABEL } from '../../lib/format';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

const sel = 'h-8 rounded-theme border border-line bg-surface px-2 text-xs';
const REV_LABEL: Record<string, string> = { NONE: 'No track', ON_SCHEDULE: 'On schedule', DUE_SOON: 'Due soon', OVERDUE: 'Overdue', PAUSED: 'Paused' };
const PAGE = 200;

function cell(r: ExplorerRow, key: string) {
  const v = r[key as keyof ExplorerRow];
  switch (key) {
    case 'topic': return <span title={r.path}>{r.topic}</span>;
    case 'papers': return r.papers.map((p) => PAPER_SHORT[p] ?? p).join(', ');
    case 'status': return STATUS_LABEL[r.status] ?? r.status;
    case 'revision': return <Badge tone={r.revision === 'OVERDUE' ? 'warning' : r.revision === 'NONE' ? 'muted' : 'accent'}>{REV_LABEL[r.revision]}</Badge>;
    case 'nextRevision': case 'lastStudied': return v ? fmtDay(v as string) : '—';
    case 'weak': return r.weak ? <Badge tone="warning">weak</Badge> : '';
    default: return v === null || v === undefined ? '—' : String(v);
  }
}

export function Explorer() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const rowsQ = useQuery(trpc.customise.explorer.queryOptions());
  const viewsQ = useQuery(trpc.customise.views.queryOptions());
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const resources = useQuery(trpc.resources.list.queryOptions({}));
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const saveView = useMutation(trpc.customise.saveView.mutationOptions(inv));
  const delView = useMutation(trpc.customise.deleteView.mutationOptions(inv));
  const resetView = useMutation(trpc.customise.resetView.mutationOptions(inv));
  const bulk = useMutation(trpc.customise.bulk.mutationOptions(inv));
  const [viewId, setViewId] = useState<string | null>(null);
  const [state, setState] = useState<ViewState | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [showCols, setShowCols] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [bulkArg, setBulkArg] = useState({ status: '', priority: '', difficulty: '', date: '', resourceId: '' });
  const dragCol = useRef<string | null>(null);

  const view = viewsQ.data?.find((v) => v.id === viewId) ?? viewsQ.data?.find((v) => v.isDefault) ?? viewsQ.data?.[0];
  // Load a view's saved state whenever a different view is chosen (or after it is restored).
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    if (view && (loadedId !== view.id || !state)) { setViewId(view.id); setLoadedId(view.id); setState(structuredClone(view.state)); setPage(1); setSelected(new Set()); }
  }, [view?.id, loadedId, state]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => (rowsQ.data && state ? sortRows(applyFilters(rowsQ.data, state.filters), state.sort) : []), [rowsQ.data, state]);
  if (rowsQ.isPending || viewsQ.isPending || !state) return <Spinner label="Loading every topic…" />;
  if (rowsQ.isError) return <Notice tone="error">{errorMessage(rowsQ.error)}</Notice>;
  const visible = state.columns.filter((c) => c.visible);
  const groups = groupRows(filtered.slice(0, page * PAGE), state.group);
  const f = state.filters;
  const setF = (p: Partial<ExplorerFilters>) => { setState({ ...state, filters: { ...f, ...p } }); setPage(1); };
  const dirty = JSON.stringify(state) !== JSON.stringify(view?.state);
  const toggleSort = (key: string, multi: boolean) => {
    const cur = state.sort.find((s) => s.key === key);
    const next: SortSpec | null = !cur ? { key: key as never, dir: 'asc' } : cur.dir === 'asc' ? { key: key as never, dir: 'desc' } : null;
    const rest = multi ? state.sort.filter((s) => s.key !== key) : [];
    setState({ ...state, sort: next ? [...rest, next] : rest });
  };
  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = state.columns.find((c) => c.key === key)!.width;
    const move = (ev: MouseEvent) => setState((s) => s && { ...s, columns: s.columns.map((c) => (c.key === key ? { ...c, width: Math.max(50, Math.min(600, w0 + ev.clientX - x0)) } : c)) });
    const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const dropOn = (target: string) => {
    const from = dragCol.current;
    if (!from || from === target) return;
    const cols = [...state.columns];
    const i = cols.findIndex((c) => c.key === from);
    const [m] = cols.splice(i, 1);
    cols.splice(cols.findIndex((c) => c.key === target), 0, m!);
    setState({ ...state, columns: cols });
  };
  const ids = [...selected];
  const runBulk = (action: Record<string, unknown>) => bulk.mutate({ ids, action: action as never }, { onSuccess: () => setSelected(new Set()) });
  const err = [saveView, delView, resetView, bulk].find((m) => m.isError);
  const label = (k: string) => EXPLORER_COLUMNS.find((c) => c.key === k)?.label ?? k;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="Topic explorer" subtitle={`${filtered.length} of ${rowsQ.data.length} topics. Click a header to sort (Shift for more), drag it to reorder, drag its edge to resize. Exports match exactly what is shown.`} actions={<Button size="sm" variant="secondary" onClick={() => setExporting(true)}>Export…</Button>} />
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <select aria-label="View" className={sel} value={view?.id ?? ''} onChange={(e) => setViewId(e.target.value)}>{viewsQ.data?.map((v) => <option key={v.id} value={v.id}>{v.name}{v.isDefault ? ' (default)' : ''}</option>)}</select>
        {dirty && <Badge tone="warning">unsaved changes</Badge>}
        <Button size="sm" variant="secondary" onClick={() => view && saveView.mutate({ id: view.id, name: view.name, state })} disabled={!dirty}>Save view</Button>
        <Button size="sm" variant="ghost" onClick={() => { const name = window.prompt('Name for the new view'); if (name) saveView.mutate({ name, state, dashboard: view?.dashboard }, { onSuccess: (r) => setViewId(r.id) }); }}>Save as new…</Button>
        {view?.isSystem ? <Button size="sm" variant="ghost" onClick={() => resetView.mutate({ id: view.id }, { onSuccess: () => void qc.invalidateQueries({ queryKey: trpc.customise.views.queryKey() }).then(() => setLoadedId(null)) })}>Restore default</Button> : view && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm(`Delete the view “${view.name}”?`)) delView.mutate({ id: view.id }, { onSuccess: () => setViewId(null) }); }}>Delete view</Button>}
        <span className="mx-1 h-6 border-l border-line" />
        <label className="flex items-center gap-1 text-xs">Group by <select aria-label="Group by" className={sel} value={state.group} onChange={(e) => setState({ ...state, group: e.target.value as GroupKey })}>{(['none', 'subject', 'chapter', 'status', 'revision', 'priority'] as const).map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <div className="relative">
          <Button size="sm" variant="ghost" onClick={() => setShowCols(!showCols)}>Columns ({visible.length})</Button>
          {showCols && (
            <div className="absolute z-30 mt-1 w-56 rounded-theme border border-line bg-surface p-2 shadow-card">
              {state.columns.map((c) => <label key={c.key} className="flex items-center gap-2 py-0.5 text-xs"><input type="checkbox" checked={c.visible} onChange={(e) => setState({ ...state, columns: state.columns.map((x) => (x.key === c.key ? { ...x, visible: e.target.checked } : x)) })} /> {label(c.key)}</label>)}
            </div>
          )}
        </div>
      </Card>
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <Input className="h-8 w-56" placeholder="Search topic or chapter…" value={f.search ?? ''} onChange={(e) => setF({ search: e.target.value })} aria-label="Search topics" />
        <select aria-label="Subject" className={sel} value={f.subjectIds?.[0] ?? ''} onChange={(e) => setF({ subjectIds: e.target.value ? [e.target.value] : [] })}><option value="">All subjects</option>{subjects.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Paper" className={sel} value={f.paperCodes?.[0] ?? ''} onChange={(e) => setF({ paperCodes: e.target.value ? [e.target.value] : [] })}><option value="">All papers</option>{papers.data?.map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}</select>
        <select aria-label="Stage" className={sel} value={f.stage ?? ''} onChange={(e) => setF({ stage: (e.target.value || null) as never })}><option value="">Both stages</option><option value="PRELIMS">Prelims</option><option value="MAINS">Mains</option></select>
        <select aria-label="Status" className={sel} value={f.statuses?.[0] ?? ''} onChange={(e) => setF({ statuses: e.target.value ? [e.target.value] : [] })}><option value="">Any status</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Revision" className={sel} value={f.revision?.length === 1 ? f.revision[0] : ''} onChange={(e) => setF({ revision: e.target.value ? [e.target.value] : [] })}><option value="">Any revision state</option>{Object.entries(REV_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Priority" className={sel} value={f.priorities?.[0] ?? ''} onChange={(e) => setF({ priorities: e.target.value ? [e.target.value] : [] })}><option value="">Any priority</option>{['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NONE'].map((p) => <option key={p} value={p}>{p.toLowerCase()}</option>)}</select>
        <select aria-label="Difficulty" className={sel} value={f.difficulty?.[0] ?? ''} onChange={(e) => setF({ difficulty: e.target.value ? [Number(e.target.value)] : [] })}><option value="">Any difficulty</option>{[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d}</option>)}</select>
        <select aria-label="Resource type" className={sel} value={f.resourceTypes?.[0] ?? ''} onChange={(e) => setF({ resourceTypes: e.target.value ? [e.target.value] : [] })}><option value="">Any resource</option>{[...new Set(rowsQ.data.flatMap((r) => r.resourceTypes))].map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ').toLowerCase()}</option>)}</select>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!f.weakOnly} onChange={(e) => setF({ weakOnly: e.target.checked })} /> weak only</label>
        <label className="flex items-center gap-1 text-xs">MCQ below <Input className="h-8 w-16" type="number" min="0" max="100" value={f.mcqBelow ?? ''} onChange={(e) => setF({ mcqBelow: e.target.value === '' ? null : Number(e.target.value) })} aria-label="MCQ accuracy below" />%</label>
        <label className="flex items-center gap-1 text-xs">studied <Input className="h-8 w-36" type="date" value={f.from ?? ''} onChange={(e) => setF({ from: e.target.value || null })} aria-label="Studied from" />–<Input className="h-8 w-36" type="date" value={f.to ?? ''} onChange={(e) => setF({ to: e.target.value || null })} aria-label="Studied to" /></label>
        <button className="ml-auto text-xs underline" onClick={() => setF({ subjectIds: [], paperCodes: [], chapterIds: [], search: '', statuses: [], difficulty: [], priorities: [], revision: [], resourceTypes: [], from: null, to: null, stage: null, weakOnly: false, mcqBelow: null, mcqAtLeast: null })}>clear filters</button>
      </Card>
      {selected.size > 0 && (
        <Card className="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-primary/40 p-3 text-xs">
          <strong>{selected.size} selected</strong>
          <select aria-label="Set status" className={sel} value={bulkArg.status} onChange={(e) => setBulkArg({ ...bulkArg, status: e.target.value })}><option value="">Status…</option><option value="NEEDS_REVISION">Needs revision</option><option value="WEAK">Weak</option><option value="ON_HOLD">On hold</option><option value="CLEAR">Clear manual status</option></select>
          <Button size="sm" variant="secondary" disabled={!bulkArg.status} onClick={() => runBulk({ kind: 'manualStatus', status: bulkArg.status === 'CLEAR' ? null : bulkArg.status })}>Apply</Button>
          <select aria-label="Set priority" className={sel} value={bulkArg.priority} onChange={(e) => setBulkArg({ ...bulkArg, priority: e.target.value })}><option value="">Priority…</option>{['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'NONE'].map((p) => <option key={p} value={p}>{p.toLowerCase()}</option>)}</select>
          <Button size="sm" variant="secondary" disabled={!bulkArg.priority} onClick={() => runBulk({ kind: 'priority', priority: bulkArg.priority === 'NONE' ? null : bulkArg.priority })}>Apply</Button>
          <select aria-label="Set difficulty" className={sel} value={bulkArg.difficulty} onChange={(e) => setBulkArg({ ...bulkArg, difficulty: e.target.value })}><option value="">Difficulty…</option>{[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d}</option>)}<option value="NONE">clear</option></select>
          <Button size="sm" variant="secondary" disabled={!bulkArg.difficulty} onClick={() => runBulk({ kind: 'difficulty', difficulty: bulkArg.difficulty === 'NONE' ? null : Number(bulkArg.difficulty) })}>Apply</Button>
          <Button size="sm" variant="secondary" onClick={() => runBulk({ kind: 'startRevision' })}>Start revising</Button>
          <Input type="date" min={today} className="h-8 w-36" value={bulkArg.date} onChange={(e) => setBulkArg({ ...bulkArg, date: e.target.value })} aria-label="Date for bulk actions" />
          <Button size="sm" variant="secondary" disabled={!bulkArg.date} onClick={() => runBulk({ kind: 'rescheduleRevision', date: bulkArg.date })}>Move revisions</Button>
          <Button size="sm" variant="secondary" disabled={!bulkArg.date} onClick={() => runBulk({ kind: 'addToPlanner', date: bulkArg.date })}>Add to planner</Button>
          <select aria-label="Link resource" className={sel} value={bulkArg.resourceId} onChange={(e) => setBulkArg({ ...bulkArg, resourceId: e.target.value })}><option value="">Resource…</option>{(resources.data ?? []).map((r: { id: string; name: string }) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          <Button size="sm" variant="secondary" disabled={!bulkArg.resourceId} onClick={() => runBulk({ kind: 'linkResource', resourceId: bulkArg.resourceId })}>Link</Button>
          <button className="ml-auto underline" onClick={() => setSelected(new Set())}>clear selection</button>
        </Card>
      )}
      {bulk.isSuccess && <Notice tone={bulk.data.skipped.length ? 'info' : 'success'}>Done for {bulk.data.done} of {bulk.data.selected} topics{bulk.data.skipped.length ? ` — skipped ${bulk.data.skipped.length}: ${bulk.data.skipped.slice(0, 3).map((s) => s.split(': ')[1]).join('; ')}` : ''}.</Notice>}
      <Card className="overflow-x-auto p-0">
        <table className="w-max min-w-full table-fixed text-xs">
          <thead className="sticky top-0 bg-surface text-left text-[11px] uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="w-8 p-2"><input type="checkbox" aria-label="Select all shown" checked={filtered.length > 0 && filtered.slice(0, page * PAGE).every((r) => selected.has(r.id))} onChange={(e) => setSelected(e.target.checked ? new Set(filtered.slice(0, page * PAGE).map((r) => r.id)) : new Set())} /></th>
              {visible.map((c) => {
                const s = state.sort.find((x) => x.key === c.key);
                return (
                  <th key={c.key} style={{ width: c.width }} className="relative select-none border-l border-line/40 p-2" draggable onDragStart={() => { dragCol.current = c.key; }} onDragOver={(e) => e.preventDefault()} onDrop={() => dropOn(c.key)}>
                    <button className="w-full truncate text-left" onClick={(e) => toggleSort(c.key, e.shiftKey)} title="Click to sort; Shift-click to add a sort">{label(c.key)}{s ? (s.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button>
                    <span className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/30" onMouseDown={(e) => startResize(c.key, e)} />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <GroupRows key={g.key} label={state.group === 'revision' ? REV_LABEL[g.label] ?? g.label : state.group === 'status' ? STATUS_LABEL[g.label] ?? g.label : state.group === 'priority' ? (g.label === 'NONE' ? 'No priority' : g.label.toLowerCase()) : g.label} grouped={state.group !== 'none'} count={filtered.filter((r) => groupRows([r], state.group)[0]!.label === g.label).length}>
                {g.rows.map((r) => (
                  <tr key={r.id} className={cn('border-t border-line/50', selected.has(r.id) && 'bg-primary/10')}>
                    <td className="p-2"><input type="checkbox" aria-label={`Select ${r.topic}`} checked={selected.has(r.id)} onChange={(e) => { const n = new Set(selected); if (e.target.checked) n.add(r.id); else n.delete(r.id); setSelected(n); }} /></td>
                    {visible.map((c) => <td key={c.key} className="truncate p-2" style={{ maxWidth: c.width }}>{cell(r, c.key)}</td>)}
                  </tr>
                ))}
              </GroupRows>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <p className="p-6 text-center text-sm text-ink-muted">No topics match these filters.</p>}
      </Card>
      {filtered.length > page * PAGE && <Button variant="secondary" onClick={() => setPage(page + 1)}>Show {Math.min(PAGE, filtered.length - page * PAGE)} more ({filtered.length - page * PAGE} left)</Button>}
      <p className="text-xs text-ink-muted">Open a topic from <Link to="/syllabus" className="underline">Subjects</Link> to tick its checklist.</p>
      {exporting && <ExportDialog dataset="syllabus" label="Topic explorer" filters={{ explorer: state.filters as Record<string, unknown>, sort: state.sort, columns: visible.map((c) => c.key) }} onClose={() => setExporting(false)} />}
    </div>
  );
}

function GroupRows({ label, grouped, count, children }: { label: string; grouped: boolean; count: number; children: React.ReactNode }) {
  return (
    <>
      {grouped && <tr className="bg-surface-2"><td colSpan={99} className="px-2 py-1.5 text-xs font-semibold">{label} <span className="font-normal text-ink-muted">· {count}</span></td></tr>}
      {children}
    </>
  );
}
