/**
 * Syllabus → Subjects: overall / stage coverage and one row per subject.
 * Syllabus → Subjects → <subject>: totals, drill-down and topic tables.
 */
import { useQuery } from '@tanstack/react-query';
import { createColumnHelper, createSortedRowModel, rowSortingFeature, sortFn_alphanumeric, sortFn_basic, tableFeatures, useTable, type SortingState } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CoverageExplain, type Scope } from '../components/CoverageExplain';
import { Divider } from '../components/Art';
import { Icon, ICONS, SUBJECT_ICON } from '../components/Icon';
import { ProgressBar } from '../components/Progress';
import { TopicPanel } from '../components/TopicPanel';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { metricText, metricValue, PAPER_SHORT, STATUS_LABEL, STATUS_TONE, type Metric } from '../lib/format';
import { fmtDuration, useToday } from '../lib/time';
import { useTRPC } from '../lib/trpc';

function Kpi({ icon, label, metric, partial, sub, onExplain }: { icon?: string; label: string; metric: Metric; partial?: Metric; sub?: string; onExplain?: () => void }) {
  return (
    <div className={cn('flex gap-4', !icon && 'frame rounded-theme border border-line bg-surface p-4')}>
      {icon && <Icon d={icon} size={40} className="deco-art mt-4 shrink-0 text-accent-ink" />}
      <div className="min-w-0 flex-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 font-display text-5xl text-primary">{metricText(partial ?? metric)}</p>
      <ProgressBar className="mt-2" value={metricValue(metric)} partial={partial ? metricValue(partial) : null} label={label} />
      <div className="mt-1 flex items-center justify-between text-xs text-ink-muted">
        <span>{sub}</span>
        {onExplain && <button className="font-semibold text-primary underline" onClick={onExplain}>How is this calculated?</button>}
      </div>
      </div>
    </div>
  );
}

export function SyllabusSubjects() {
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.overview.queryOptions());
  const [explain, setExplain] = useState<{ scope: Scope; title: string } | null>(null);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const o = q.data;
  return (
    <div>
      <PageHeader title="Subjects" subtitle="Coverage counts topics whose mandatory checklist items are all ticked. Light bar = partial checklist progress, shown separately." />
      {o.overall.leafCount === 0 && (
        <Notice>No topics yet. Review and finalise the extracted syllabus in <Link to="/syllabus/import" className="font-semibold underline">Import review</Link>.</Notice>
      )}
      <Card className="mt-3 grid grid-cols-1 gap-8 md:grid-cols-3">
        <Kpi icon={ICONS.target} label="Overall coverage" metric={o.overall.completion} partial={o.overall.partial} sub={`${o.overall.completeCount} of ${o.overall.leafCount} topics`} onExplain={() => setExplain({ scope: {}, title: 'Overall coverage' })} />
        <Kpi icon={ICONS.book} label="Prelims coverage" metric={o.stages.PRELIMS.completion} partial={o.stages.PRELIMS.partial} sub={`${o.stages.PRELIMS.completeCount} of ${o.stages.PRELIMS.leafCount} topics`} onExplain={() => setExplain({ scope: { stage: 'PRELIMS' }, title: 'Prelims coverage' })} />
        <Kpi icon={ICONS.feather} label="Mains coverage" metric={o.stages.MAINS.completion} partial={o.stages.MAINS.partial} sub={`${o.stages.MAINS.completeCount} of ${o.stages.MAINS.leafCount} topics`} onExplain={() => setExplain({ scope: { stage: 'MAINS' }, title: 'Mains coverage' })} />
      </Card>
      <p className="mt-2 text-xs text-ink-muted">Coverage is not readiness. Readiness also needs practice, tests and revision (Phase 9).</p>
      <Divider />
      <ul className="mt-4 border-t border-line">
        {o.subjects.map((s) => (
          <li key={s.key} className="border-b border-line">
            <Link to={`/syllabus/subject/${s.key}`} className="grid grid-cols-[2.5rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,2fr)_1rem] items-center gap-6 px-3 py-3 hover:bg-surface">
              <span className="text-accent-ink"><Icon d={SUBJECT_ICON[s.key] ?? ICONS.book} size={32} className="deco-art" /></span>
              <p className="font-display text-xl text-primary">{s.name}</p>
              <div className="flex flex-wrap gap-1">{s.papers.map((p) => <Badge key={p}>{PAPER_SHORT[p] ?? p}</Badge>)}{s.isOptional && <Badge tone="accent">Optional</Badge>}</div>
              <div>
                <ProgressBar value={metricValue(s.completion)} partial={metricValue(s.partial)} label={`${s.name} coverage`} />
                <p className="text-xs text-ink-muted">{s.leafCount ? `${s.completeCount} of ${s.leafCount} topics complete` : 'No topics yet'}</p>
              </div>
              <span aria-hidden="true" className="text-ink-muted">›</span>
            </Link>
          </li>
        ))}
      </ul>
      {o.flaggedCount > 0 && <p className="mt-3 text-sm text-ink-muted">{o.flaggedCount} topics were flagged during import. Find them with “flagged on import” in <Link to="/syllabus/tree" className="underline">Syllabus tree</Link>.</p>}
      {explain && <CoverageExplain scope={explain.scope} title={explain.title} onClose={() => setExplain(null)} />}
    </div>
  );
}

// ───────────────────────── Subject detail ─────────────────────────

type LeafRow = { id: string; title: string; chapter: string; status: string; completion: number; checklist: string; checklistPct: number; papers: string; priority: string; difficulty: number | null };

const features = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns: { alphanumeric: sortFn_alphanumeric, basic: sortFn_basic } });
const helper = createColumnHelper<typeof features, LeafRow>();
const PRIORITY_ORDER: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1, '': 0 };
const columns = helper.columns([
  helper.accessor('title', { header: 'Topic', sortFn: 'alphanumeric' }),
  helper.accessor('status', { header: 'Status', cell: (c) => <Badge tone={STATUS_TONE[c.getValue()]}>{STATUS_LABEL[c.getValue()]}</Badge> }),
  helper.accessor('checklistPct', { header: 'Checklist', sortFn: 'basic', cell: (c) => <span className="tabular-nums">{c.row.original.checklist}</span> }),
  helper.accessor('papers', { header: 'Papers' }),
  helper.accessor((r) => PRIORITY_ORDER[r.priority] ?? 0, { id: 'priority', header: 'Priority', sortFn: 'basic', cell: (c) => c.row.original.priority.toLowerCase() || '—' }),
  helper.accessor((r) => r.difficulty ?? 0, { id: 'difficulty', header: 'Difficulty', sortFn: 'basic', cell: (c) => c.row.original.difficulty ?? '—' }),
]);

function LeafTable({ data, onSelect, selected }: { data: LeafRow[]; onSelect: (id: string) => void; selected: string | null }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useTable({ features, columns, data, state: { sorting }, onSortingChange: setSorting, getRowId: (r) => r.id });
  return (
    <table className="w-full text-sm">
      <thead>
        {table.getHeaderGroups().map((g) => (
          <tr key={g.id} className="text-left text-xs uppercase tracking-wide text-ink-muted">
            {g.headers.map((h) => (
              <th key={h.id} className="p-2">
                <button onClick={h.column.getToggleSortingHandler()} className="font-semibold uppercase" aria-label={`Sort by ${String(h.column.columnDef.header)}`}>
                  <table.FlexRender header={h} /> {h.column.getIsSorted() === 'asc' ? '▲' : h.column.getIsSorted() === 'desc' ? '▼' : ''}
                </button>
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.getRowModel().rows.map((r) => (
          <tr key={r.id} onClick={() => onSelect(r.original.id)} className={cn('cursor-pointer border-t border-line/60', selected === r.original.id ? 'bg-primary/10' : 'hover:bg-surface-2')}>
            {r.getAllCells().map((c) => <td key={c.id} className="p-2"><table.FlexRender cell={c} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const STATUS_FILTERS = ['ALL', 'NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NEEDS_REVISION', 'WEAK', 'ON_HOLD'] as const;

/** Recorded study time for one subject (sessions linked to it, Phase 4). */
function SubjectHours({ subject }: { subject: string }) {
  const trpc = useTRPC();
  const { today, weekStart, addDays } = useToday();
  const week = useQuery(trpc.time.hours.queryOptions({ from: weekStart, to: today }));
  const month = useQuery(trpc.time.hours.queryOptions({ from: addDays(today, -29), to: today }));
  const of = (h: typeof week.data) => h?.bySubject.find((b) => b.key === subject)?.seconds ?? 0;
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Study hours</p>
        <Link to="/tracker/hours" className="text-xs text-primary underline">Hours</Link>
      </div>
      {week.isPending || month.isPending ? <Spinner /> : (
        <dl className="mt-2 space-y-0.5 text-sm">
          <div className="flex justify-between"><dt>This week</dt><dd className="font-semibold tabular-nums">{fmtDuration(of(week.data))}</dd></div>
          <div className="flex justify-between"><dt>Last 30 days</dt><dd className="font-semibold tabular-nums">{fmtDuration(of(month.data))}</dd></div>
          <p className="pt-1 text-xs text-ink-muted">Sessions linked to {subject} (or one of its topics).</p>
        </dl>
      )}
    </Card>
  );
}

/** MCQ accuracy (Phase 6) and Mains answers (Phase 7) for one subject. */
function SubjectMcq({ subjectKey }: { subjectKey: string }) {
  const trpc = useTRPC();
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const sid = subjects.data?.find((s) => s.key === subjectKey)?.id;
  const q = useQuery({ ...trpc.practice.subjectSummary.queryOptions({ subjectId: sid ?? '00000000-0000-0000-0000-000000000000' }), enabled: !!sid });
  const m = useQuery({ ...trpc.mains.subjectSummary.queryOptions({ subjectId: sid ?? '00000000-0000-0000-0000-000000000000' }), enabled: !!sid });
  const mainsLine = m.data ? (m.data.answers === 0 ? 'No Mains answers yet.' : `Mains: ${m.data.answers} answer${m.data.answers > 1 ? 's' : ''}${m.data.averagePercent === null ? '' : ` · average ${Math.round(m.data.averagePercent * 10) / 10}%`}`) : '';
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">MCQ accuracy · Mains</p>
        <Link to="/prelims/analytics" className="text-xs text-primary underline">Analytics</Link>
      </div>
      {!q.data ? <p className="mt-2 text-sm text-ink-muted">…</p> : q.data.records === 0 ? <><p className="mt-2 text-sm text-ink-muted">No MCQ attempts recorded yet.</p><p className="text-xs text-ink-muted">{mainsLine}</p></> : (
        <>
          <p className="mt-1 font-display text-2xl font-bold">{metricText(q.data.accuracy as Metric)}</p>
          <p className="text-xs text-ink-muted">{q.data.counts.correct} of {q.data.counts.correct + q.data.counts.incorrect} attempted · {q.data.counts.skipped} skipped{q.data.weakTopics ? ` · ${q.data.weakTopics} weak topic${q.data.weakTopics > 1 ? 's' : ''}` : ''}</p>
          <p className="text-xs text-ink-muted">{mainsLine}</p>
        </>
      )}
    </Card>
  );
}

export function SubjectDetail() {
  const { key = '' } = useParams();
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.subjectTree.queryOptions({ subjectKey: key }));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>('ALL');
  const [explain, setExplain] = useState<{ scope: Scope; title: string } | null>(null);

  const model = useMemo(() => {
    const nodes = q.data?.nodes ?? [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const top = nodes.filter((n) => n.parentId === null);
    const topOf = (id: string) => {
      let cur = byId.get(id);
      while (cur?.parentId) cur = byId.get(cur.parentId);
      return cur;
    };
    const leaves = nodes.filter((n) => n.leaf);
    const counts = Object.fromEntries(STATUS_FILTERS.slice(1).map((s) => [s, leaves.filter((l) => l.status === s).length]));
    const rowsByTop = new Map<string, LeafRow[]>();
    for (const l of leaves) {
      if (statusFilter !== 'ALL' && l.status !== statusFilter) continue;
      const t = topOf(l.id)!;
      const pathTitles: string[] = [];
      for (let cur = byId.get(l.parentId ?? ''); cur && cur.id !== t.id; cur = cur.parentId ? byId.get(cur.parentId) : undefined) pathTitles.unshift(cur.title);
      const row: LeafRow = {
        id: l.id,
        title: pathTitles.length ? `${pathTitles.join(' › ')} › ${l.title}` : l.title,
        chapter: t.title,
        status: l.status ?? 'NOT_STARTED',
        completion: l.completion ?? 0,
        checklist: l.checklist ? `${l.checklist.mandatoryDone}/${l.checklist.mandatoryApplicable} · ${l.checklist.done}/${l.checklist.applicable}` : '—',
        checklistPct: l.checklist && l.checklist.applicable ? l.checklist.done / l.checklist.applicable : 0,
        papers: l.papers.map((p) => PAPER_SHORT[p] ?? p).join(', '),
        priority: l.priority ?? '',
        difficulty: l.difficulty,
      };
      (rowsByTop.get(t.id) ?? rowsByTop.set(t.id, []).get(t.id)!).push(row);
    }
    return { top, leaves, counts, rowsByTop };
  }, [q.data, statusFilter]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const d = q.data;

  return (
    <div>
      <PageHeader
        title={d.subject.name}
        subtitle={`${model.leaves.length} topics · papers: ${d.subject.papers.map((p) => PAPER_SHORT[p] ?? p).join(', ') || 'none (mapped per node)'}`}
        actions={<Link to={`/syllabus/tree?subject=${d.subject.key}`}><Button variant="secondary" size="sm">Edit in tree</Button></Link>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Coverage" metric={d.completion as Metric} partial={d.partial as Metric} onExplain={() => setExplain({ scope: { subjectKey: d.subject.key }, title: `${d.subject.name} coverage` })} sub={`${model.counts.COMPLETED ?? 0} completed`} />
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Topics by status</p>
          <ul className="mt-2 space-y-0.5 text-sm">
            {STATUS_FILTERS.slice(1).map((s) => <li key={s} className="flex justify-between"><span>{STATUS_LABEL[s]}</span><span className="tabular-nums">{model.counts[s]}</span></li>)}
          </ul>
        </Card>
        <SubjectHours subject={d.subject.name} />
        <SubjectMcq subjectKey={d.subject.key} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1">
        {STATUS_FILTERS.map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', statusFilter === s ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>
            {s === 'ALL' ? `All (${model.leaves.length})` : `${STATUS_LABEL[s]} (${model.counts[s]})`}
          </button>
        ))}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setOpen(new Set(model.top.map((t) => t.id)))}>Expand all</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(new Set())}>Collapse</Button>
      </div>

      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_420px] gap-4">
        <div className="flex flex-col gap-2">
          {model.top.length === 0 && <Card className="text-sm text-ink-muted">No topics yet.</Card>}
          {model.top.map((t) => {
            const rows = model.rowsByTop.get(t.id) ?? [];
            const isOpen = open.has(t.id);
            return (
              <Card key={t.id} className="p-0">
                <div className="flex items-center gap-3 px-4 py-3">
                  <button className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={isOpen} onClick={() => setOpen((s) => { const x = new Set(s); if (x.has(t.id)) x.delete(t.id); else x.add(t.id); return x; })}>
                    <span className="text-ink-muted">{isOpen ? '▾' : '▸'}</span>
                    <CardTitle className="truncate">{t.title}</CardTitle>
                    <span className="shrink-0 text-xs text-ink-muted">{t.doneCount}/{t.leafCount}</span>
                  </button>
                  <ProgressBar className="w-48" value={t.completion} partial={t.partial} label={`${t.title} completion`} />
                  <button className="text-xs font-semibold text-primary underline" onClick={() => setExplain({ scope: { rootId: t.id }, title: t.title })}>how?</button>
                </div>
                {isOpen && (
                  <div className="border-t border-line px-2 pb-2">
                    {rows.length ? <LeafTable data={rows} onSelect={setSelected} selected={selected} /> : <p className="p-3 text-sm text-ink-muted">{t.leaf ? 'This is a single topic.' : 'No topics match the filter.'}</p>}
                    {t.leaf && <Button size="sm" variant="ghost" onClick={() => setSelected(t.id)}>Open topic</Button>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
          {selected ? <TopicPanel id={selected} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} /> : <Card className="text-sm text-ink-muted">Open a chapter and click a topic to tick its checklist.</Card>}
        </div>
      </div>
      {explain && <CoverageExplain scope={explain.scope} title={explain.title} onClose={() => setExplain(null)} />}
    </div>
  );
}
