/** Prelims Practice → MCQs & PYQs (practice sets) and Tests & mocks (tests, scheduled and taken). */
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Illustration } from '../../components/illustrations';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { metricText } from '../../lib/format';
import { fmtMarks, SOURCE_LABEL, TEST_TYPE_LABEL } from '../../lib/practice';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export function SetsPage({ kind }: { kind: 'PRACTICE' | 'TEST' }) {
  const trpc = useTRPC();
  const { today } = useToday();
  const q = useQuery(trpc.practice.sets.queryOptions({ kind }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const done = q.data.filter((s) => s.status === 'DONE');
  const scheduled = q.data.filter((s) => s.status === 'SCHEDULED').sort((a, b) => a.date.localeCompare(b.date));
  const isTest = kind === 'TEST';
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={isTest ? 'Tests & mocks' : 'MCQs & PYQs'}
        subtitle={isTest ? 'Sectional, full-length GS-I, CSAT and custom tests — each scored with its own marking scheme.' : 'Practice sets from your coaching material, books and UPSC PYQs — as counts or question by question.'}
        actions={
          <div className="flex gap-2">
            {isTest && <Link to="/prelims/set/new?kind=TEST&schedule=1"><Button variant="secondary" size="sm">Schedule a test</Button></Link>}
            <Link to={`/prelims/set/new?kind=${kind}`}><Button size="sm">{isTest ? 'Record a test' : 'Record practice'}</Button></Link>
          </div>
        }
      />
      {isTest && scheduled.length > 0 && (
        <Card>
          <CardTitle>Upcoming & not yet recorded</CardTitle>
          <ul className="mt-1">
            {scheduled.map((s) => (
              <li key={s.id} className="flex items-center gap-3 border-b border-line/60 py-2 text-sm">
                <span className="w-28 tabular-nums">{fmtDay(s.date)}</span>
                <span className="flex-1 font-semibold">{s.name}</span>
                <Badge>{TEST_TYPE_LABEL[s.testType ?? ''] ?? ''}</Badge>
                {s.date < today && <Badge tone="warning">date passed</Badge>}
                <Link to={`/prelims/set/${s.id}`}><Button size="sm" variant="secondary">Record result</Button></Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {done.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-8 text-center">
          <Illustration name="Rangoli" size={64} />
          <p className="font-semibold">{isTest ? 'No tests recorded yet' : 'No practice recorded yet'}</p>
          <p className="max-w-md text-sm text-ink-muted">{isTest ? 'Record a mock as counts per subject, or schedule your next one so it shows on the Calendar.' : 'Record a set of MCQs or PYQs you attempted — quick counts per topic, or question by question to track mistakes.'}</p>
        </Card>
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-ink-muted">
              <tr><th className="py-1">Date</th><th>Name</th><th>Source</th><th>Entry</th><th>Correct</th><th>Incorrect</th><th>Skipped</th><th>Accuracy</th>{isTest && <th>Net</th>}<th /></tr>
            </thead>
            <tbody>
              {done.map((s) => (
                <tr key={s.id} className="border-t border-line/60 tabular-nums">
                  <td className="py-1.5">{fmtDay(s.date)}</td>
                  <td><Link to={`/prelims/set/${s.id}`} className="font-semibold hover:underline">{s.name}</Link> {isTest && <Badge>{TEST_TYPE_LABEL[s.testType ?? '']}</Badge>}</td>
                  <td className="text-xs">{SOURCE_LABEL[s.source]}{s.pyqYear ? ` ${s.pyqYear}` : s.sourceDetail ? ` · ${s.sourceDetail}` : ''}</td>
                  <td className="text-xs text-ink-muted">{s.entry === 'TALLY' ? 'counts' : 'questions'}</td>
                  <td>{s.counts.correct}</td>
                  <td>{s.counts.incorrect}</td>
                  <td>{s.counts.skipped}</td>
                  <td className="font-semibold">{metricText(s.accuracy as never)}</td>
                  {isTest && <td>{fmtMarks(s.net)}{s.maxMarks ? <span className="text-xs text-ink-muted"> / {s.maxMarks}</span> : ''}{s.qualifies === false && <Badge tone="warning" className="ml-1">below qualifying</Badge>}</td>}
                  <td>{s.problem && <span title={s.problem} className="text-xs text-warning">⚠ counts</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
