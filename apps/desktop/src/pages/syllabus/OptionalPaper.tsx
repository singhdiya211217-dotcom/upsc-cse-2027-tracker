import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CoverageExplain } from '../../components/CoverageExplain';
import { Lotus } from '../../components/illustrations';
import { ProgressBar } from '../../components/Progress';
import { TopicPanel } from '../../components/TopicPanel';
import { Badge, Card, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { STATUS_LABEL, STATUS_TONE } from '../../lib/format';
import { useTRPC } from '../../lib/trpc';

/** Per-unit dashboard (D-088): progress, resources, revision, answers and tests. */
function UnitDashboard({ paper }: { paper: 'I' | 'II' }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.mains.optionalUnits.queryOptions({ paper }));
  if (!q.data || q.data.units.length === 0) return null;
  const { units, tests } = q.data;
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <p className="font-display font-semibold">Units at a glance</p>
        <span className="text-xs text-ink-muted">Test papers for Optional {paper}: {tests && tests.count ? <>{tests.count} recorded · average {tests.averagePercent === null ? '—' : `${Math.round(tests.averagePercent * 10) / 10}%`} of paper{tests.last ? <> · last <Link to={`/mains/paper/${tests.last.id}`} className="underline">{tests.last.name}</Link></> : null}</> : 'none recorded yet'}</span>
        <Link to="/mains/answer/new" className="ml-auto text-xs font-semibold text-primary underline">Record an answer</Link>
      </div>
      <div className="mt-2 max-h-72 overflow-y-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface text-left text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1">Unit</th><th>Topics done</th><th>Resources</th><th>Revision</th><th>Answers</th><th>Avg %</th></tr></thead>
        <tbody>{units.map((u) => (
          <tr key={u.id} className="border-t border-line/60 tabular-nums">
            <td className="py-1.5 font-semibold">{u.title}</td>
            <td>{u.complete}/{u.leaves}</td>
            <td>{u.resources || '—'}</td>
            <td>{u.tracks ? <>{u.tracks} track{u.tracks > 1 ? 's' : ''}{u.revisionsDue ? <span className="text-warning"> · {u.revisionsDue} due</span> : ''}</> : '—'}</td>
            <td>{u.answers || '—'}</td>
            <td className="font-semibold">{u.averagePercent === null ? '—' : `${Math.round(u.averagePercent * 10) / 10}%`}</td>
          </tr>
        ))}</tbody>
      </table>
      </div>
    </Card>
  );
}

/** History Optional Paper I / II — units, subtopics, progress and checklists. */
export function OptionalPaper({ paper }: { paper: 'I' | 'II' }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.editor.subjectTree.queryOptions({ subjectKey: 'history-optional' }));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [explain, setExplain] = useState(false);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const nodes = q.data.nodes;
  const paperNode = nodes.find((n) => n.parentId === null && n.title === `Paper ${paper}`);
  const kids = (id: string) => nodes.filter((n) => n.parentId === id);
  const units = paperNode ? kids(paperNode.id) : [];

  const renderRows = (parent: string, depth: number): React.ReactNode =>
    kids(parent).map((n) => (
      <div key={n.id}>
        <div className={cn('flex items-center gap-2 border-b border-line/50 py-1.5 pr-2 text-sm', selected === n.id ? 'bg-primary/10' : 'hover:bg-surface-2')} style={{ paddingLeft: 8 + depth * 18 }}>
          {!n.leaf ? (
            <button className="w-4 text-ink-muted" aria-expanded={open.has(n.id)} aria-label={`Expand ${n.title}`} onClick={() => setOpen((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}>{open.has(n.id) ? '▾' : '▸'}</button>
          ) : <span className="w-4" />}
          <button className={cn('min-w-0 flex-1 truncate text-left', depth === 0 && 'font-semibold', n.kind === 'GROUP' && 'italic')} onClick={() => setSelected(n.id)}>{n.title}</button>
          {n.leaf && n.status && <Badge tone={STATUS_TONE[n.status]}>{STATUS_LABEL[n.status]}</Badge>}
          {!n.leaf && <span className="text-xs text-ink-muted">{n.doneCount}/{n.leafCount}</span>}
          <ProgressBar className="w-36" value={n.completion} partial={n.partial} label={`${n.title} completion`} />
        </div>
        {!n.leaf && open.has(n.id) && renderRows(n.id, depth + 1)}
      </div>
    ));

  return (
    <div>
      <PageHeader
        title={`History Optional · Paper ${paper}`}
        subtitle={paperNode ? `${units.length} units · ${paperNode.leafCount} topics · Optional Paper ${paper} · from the NEXT IAS syllabus (typos corrected, printed wording kept)` : 'Not imported yet'}
      />
      {paperNode && <UnitDashboard paper={paper} />}
      {!paperNode ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Lotus size={96} />
          <p className="max-w-md text-ink-muted">Paper {paper} appears here once the History Optional source is reviewed and finalised.</p>
          <Link to="/syllabus/import" className="font-semibold text-primary underline">Go to Import review</Link>
        </Card>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_420px] gap-4">
          <Card className="p-0">
            <div className="flex items-center gap-3 border-b border-line px-4 py-3">
              <p className="font-display font-semibold">Paper {paper} coverage</p>
              <ProgressBar className="flex-1" value={paperNode.completion} partial={paperNode.partial} label={`Paper ${paper} coverage`} />
              <button className="text-xs font-semibold text-primary underline" onClick={() => setExplain(true)}>how?</button>
            </div>
            <div className="max-h-[calc(100vh-280px)] overflow-y-auto">{renderRows(paperNode.id, 0)}</div>
          </Card>
          <div className="max-h-[calc(100vh-200px)] overflow-y-auto">
            {selected ? <TopicPanel id={selected} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} /> : <Card className="text-sm text-ink-muted">Click a unit or subtopic to tick its checklist or link it to a GS History topic.</Card>}
          </div>
        </div>
      )}
      {explain && paperNode && <CoverageExplain scope={{ rootId: paperNode.id }} title={`History Optional Paper ${paper} coverage`} onClose={() => setExplain(false)} />}
    </div>
  );
}
