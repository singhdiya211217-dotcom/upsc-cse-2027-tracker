/** Syllabus → Stage mapping: subject defaults that every topic inherits (D-043). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { metricText, PAPER_SHORT } from '../../lib/format';
import { useTRPC } from '../../lib/trpc';

export function StageMapping() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const o = useQuery(trpc.editor.overview.queryOptions());
  const papers = useQuery(trpc.editor.papers.queryOptions());
  const set = useMutation(trpc.editor.setSubjectPapers.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.editor.pathKey() }) }));
  if (o.isPending || papers.isPending) return <Spinner />;
  if (o.isError) return <Notice tone="error">{errorMessage(o.error)}</Notice>;
  if (papers.isError) return <Notice tone="error">{errorMessage(papers.error)}</Notice>;

  const toggle = (subjectKey: string, current: string[], code: string) =>
    set.mutate({ subjectKey, papers: current.includes(code) ? current.filter((c) => c !== code) : [...current, code] });

  return (
    <div>
      <PageHeader title="Stage mapping" subtitle="Tick the papers each subject belongs to. Every topic inherits them; override single topics or chapters from the topic panel in Syllabus tree." />
      {set.isError && <Notice tone="error">{errorMessage(set.error)}</Notice>}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
              <th className="p-3">Subject</th>
              {papers.data.map((p) => <th key={p.code} className="p-2 text-center" title={p.name}>{PAPER_SHORT[p.code] ?? p.code}</th>)}
              <th className="p-3 text-right">Topics</th>
            </tr>
          </thead>
          <tbody>
            {o.data.subjects.map((s) => (
              <tr key={s.key} className="border-b border-line/60">
                <td className="p-3 font-semibold">{s.name}{s.key === 'history-optional' && <span className="block text-xs font-normal text-ink-muted">Mapped per paper node (Paper I → Opt-I, Paper II → Opt-II)</span>}</td>
                {papers.data.map((p) => (
                  <td key={p.code} className="p-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${s.name} → ${p.name}`}
                      checked={s.papers.includes(p.code)}
                      onChange={() => toggle(s.key, s.papers, p.code)}
                      disabled={set.isPending}
                      className="h-4 w-4 accent-[var(--c-primary)]"
                    />
                  </td>
                ))}
                <td className="p-3 text-right tabular-nums">{s.leafCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        {o.data.papers.map((p) => (
          <Card key={p.code} className="p-4">
            <p className="font-semibold">{p.name}</p>
            <p className="text-sm text-ink-muted">{p.leafCount} topics mapped · coverage {metricText(p.completion as never)}</p>
          </Card>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-muted">Default rule from your decisions (D-012). A topic mapped to Prelims needs “Complete MCQ practice”; mapped to Mains needs “Write a Mains answer” (D-044). <Link to="/syllabus/tree" className="underline">Open the tree</Link> to override individual topics.</p>
    </div>
  );
}
