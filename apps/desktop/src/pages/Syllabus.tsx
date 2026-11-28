import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SyllabusTree } from '../components/SyllabusTree';
import { Badge, Card, Notice, PageHeader, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

function SubjectTree({ subjectKey }: { subjectKey: string }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.syllabus.tree.queryOptions({ subjectKey }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  if (!q.data.nodes.length) return <p className="text-sm text-ink-muted">No topics yet. They appear once this subject's import is finalised.</p>;
  return <SyllabusTree nodes={q.data.nodes} />;
}

/** Subjects with their finalised topics (read-only in 2A; editing arrives in 2B). */
export function SyllabusSubjects() {
  const trpc = useTRPC();
  const q = useQuery(trpc.exam.subjects.queryOptions());
  const [open, setOpen] = useState<string | null>(null);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const total = q.data.reduce((a, s) => a + s._count.nodes, 0);
  const selected = q.data.find((s) => s.key === open);
  return (
    <div>
      <PageHeader title="Subjects" subtitle="Organised by subject. GS papers are mappings (Phase 2B), so a topic shared by Prelims and Mains is stored once." />
      {total === 0 && (
        <Notice>
          No topics yet. Review the extracted syllabus in <Link to="/syllabus/import" className="font-semibold underline">Import review</Link> and finalise it.
        </Notice>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {q.data.map((s) => (
          <button key={s.id} onClick={() => setOpen(open === s.key ? null : s.key)} className="text-left" aria-expanded={open === s.key}>
            <Card className={cn('p-4', open === s.key && 'ring-2 ring-primary/40')}>
              <p className="font-display font-semibold">{s.name}</p>
              <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                {s._count.nodes} topics {s.isOptional && <Badge tone="accent">Optional</Badge>}
              </div>
            </Card>
          </button>
        ))}
      </div>
      {selected && (
        <Card className="mt-4">
          <h2 className="mb-3 font-display text-lg font-semibold">{selected.name}</h2>
          <SubjectTree subjectKey={selected.key} />
        </Card>
      )}
    </div>
  );
}
