import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Lotus } from '../../components/illustrations';
import { SyllabusTree } from '../../components/SyllabusTree';
import { Card, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

/** History Optional Paper I / II — the finalised unit and subtopic tree (read-only until 2B). */
export function OptionalPaper({ paper }: { paper: 'I' | 'II' }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.syllabus.tree.queryOptions({ subjectKey: 'history-optional' }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const paperNode = q.data.nodes.find((n) => n.parentId === null && n.title === `Paper ${paper}`);
  const units = paperNode ? q.data.nodes.filter((n) => n.parentId === paperNode.id) : [];
  const unitCount = units.length;
  const subtopicCount = paperNode ? countBelow(q.data.nodes, paperNode.id) - unitCount : 0;

  return (
    <div>
      <PageHeader
        title={`History Optional · Paper ${paper}`}
        subtitle={paperNode ? `${unitCount} units · ${subtopicCount} subtopics and groups · from the NEXT IAS syllabus PDF (typos corrected, printed wording kept)` : 'Not imported yet'}
      />
      {!paperNode ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Lotus size={96} />
          <p className="max-w-md text-ink-muted">Paper {paper} appears here once the History Optional source is reviewed and finalised.</p>
          <Link to="/syllabus/import" className="font-semibold text-primary underline">Go to Import review</Link>
        </Card>
      ) : (
        <Card>
          <SyllabusTree nodes={q.data.nodes} rootIds={units.map((u) => u.id)} />
          <p className="mt-4 text-xs text-ink-muted">Progress, resources, answers and tests per unit arrive in later phases (2B onwards). Official wording is checked against the CSE 2027 notification when it is published.</p>
        </Card>
      )}
    </div>
  );
}

function countBelow(nodes: { id: string; parentId: string | null }[], id: string): number {
  const kids = nodes.filter((n) => n.parentId === id);
  return kids.length + kids.reduce((a, k) => a + countBelow(nodes, k.id), 0);
}
