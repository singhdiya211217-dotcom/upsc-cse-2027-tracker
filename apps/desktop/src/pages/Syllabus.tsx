import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Badge, Card, Notice, PageHeader, Spinner } from '../components/ui';
import { errorMessage } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

/** Phase 1: the 16 subjects exist (structural seed); topics arrive with the Phase 2A import. */
export function SyllabusSubjects() {
  const trpc = useTRPC();
  const q = useQuery(trpc.exam.subjects.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  return (
    <div>
      <PageHeader title="Subjects" subtitle="Organised by subject. GS papers are mappings, so a topic shared by Prelims and Mains is stored once." />
      <Notice>
        Topics are empty until the PDF import is reviewed in <Link to="/syllabus/import" className="font-semibold underline">Import review</Link> (Phase 2A).
      </Notice>
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {q.data.map((s) => (
          <Card key={s.id} className="p-4">
            <p className="font-display font-semibold">{s.name}</p>
            <div className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
              {s._count.nodes} topics {s.isOptional && <Badge tone="accent">Optional</Badge>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
