/** Resources → Overview: totals, pending work and which topics have a resource. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ProgressBar } from '../../components/Progress';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { fmtPct } from '../../lib/format';
import { RES_STATUS_LABEL, TYPE_LABEL, type ResourceType } from '../../lib/resources';
import { useTRPC } from '../../lib/trpc';

function Uncovered({ subjectKey, name, onClose }: { subjectKey: string; name: string; onClose: () => void }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.resources.uncovered.queryOptions({ subjectKey }));
  return (
    <Card className="mt-3">
      <div className="flex items-center justify-between">
        <CardTitle>{name}: topics with no resource yet</CardTitle>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : q.data.length === 0 ? <p className="text-sm text-ink-muted">Every topic has at least one resource. 🎉</p> : (
        <ul className="mt-2 max-h-80 overflow-y-auto text-sm">
          {q.data.map((t) => <li key={t.id} className="border-b border-line/60 py-1"><Link className="hover:underline" to={`/syllabus/tree?subject=${subjectKey}&topic=${t.id}`}>{t.path.join(' › ')}</Link></li>)}
        </ul>
      )}
    </Card>
  );
}

export function ResourcesOverview() {
  const trpc = useTRPC();
  const q = useQuery(trpc.resources.overview.queryOptions());
  const [open, setOpen] = useState<{ key: string; name: string } | null>(null);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const o = q.data;
  const cov = o.topicCoverage.leaves ? (o.topicCoverage.covered / o.topicCoverage.leaves) * 100 : null;

  return (
    <div>
      <PageHeader title="Resources overview" subtitle="What you study from, how far through you are, and which topics still have no resource." actions={<Link to="/resources/library"><Button>Open library</Button></Link>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Resources</p><p className="mt-1 font-display text-3xl font-bold">{o.total}</p>
          <p className="text-xs text-ink-muted">{Object.entries(o.byStatus).map(([k, v]) => `${v} ${RES_STATUS_LABEL[k]?.toLowerCase()}`).join(' · ') || 'none yet'}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Average completion</p><p className="mt-1 font-display text-3xl font-bold">{o.averageCompletion === null ? '—' : fmtPct(o.averageCompletion)}</p>
          <p className="text-xs text-ink-muted">{o.measuredResources ? `Across ${o.measuredResources} resources with structure, each in its own main unit` : 'Add chapters, pages or lectures to measure'}</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Still to read</p><p className="mt-1 font-display text-3xl font-bold">{o.pendingChapters} <span className="text-base font-semibold text-ink-muted">chapters</span></p>
          <p className="text-xs text-ink-muted">{o.pendingPages} pages (counted separately, never added to chapters)</p></Card>
        <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Topics with a resource</p><p className="mt-1 font-display text-3xl font-bold">{cov === null ? '—' : fmtPct(cov)}</p>
          <p className="text-xs text-ink-muted">{o.topicCoverage.covered} of {o.topicCoverage.leaves} topics linked (directly or through a parent)</p></Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardTitle>Topic coverage by subject</CardTitle>
          <p className="text-xs text-ink-muted">Topics linked to at least one resource ÷ all topics in the subject. Click a subject to see the uncovered topics.</p>
          <ul className="mt-2">
            {o.subjects.map((s) => (
              <li key={s.key}>
                <button className="flex w-full items-center gap-3 border-b border-line/60 py-2 text-left text-sm hover:bg-surface-2" onClick={() => setOpen({ key: s.key, name: s.name })}>
                  <span className="w-56 truncate font-semibold">{s.name}</span>
                  <ProgressBar className="flex-1" value={s.leaves ? (s.covered / s.leaves) * 100 : null} label={`${s.name} topic coverage`} />
                  <span className="w-20 text-right text-xs text-ink-muted">{s.covered}/{s.leaves}</span>
                </button>
              </li>
            ))}
            {o.subjects.length === 0 && <li className="text-sm text-ink-muted">No syllabus topics yet. Finalise the import first.</li>}
          </ul>
        </Card>
        <Card>
          <CardTitle>By type</CardTitle>
          <ul className="mt-2 space-y-1 text-sm">
            {Object.entries(o.byType).map(([k, v]) => <li key={k} className="flex justify-between"><Link className="hover:underline" to={k === 'VIDEO_LECTURES' ? '/resources/videos' : '/resources/library'}>{TYPE_LABEL[k as ResourceType]}</Link><Badge>{v}</Badge></li>)}
            {o.total === 0 && <li className="text-ink-muted">No resources yet.</li>}
          </ul>
        </Card>
      </div>
      {open && <Uncovered subjectKey={open.key} name={open.name} onClose={() => setOpen(null)} />}
    </div>
  );
}
