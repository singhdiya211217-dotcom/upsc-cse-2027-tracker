import { useQuery } from '@tanstack/react-query';
import { Card, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const ACTION_LABEL: Record<string, string> = {
  'update-targets': 'Study targets changed',
  'update-timezone': 'Timezone changed',
  'update-dates': 'Exam dates changed',
  'update-backup-dir': 'Backup folder changed',
  'set-theme': 'Theme changed',
  'set-institute': 'Coaching institute changed',
};

export function ActivitySettings() {
  const trpc = useTRPC();
  const q = useQuery(trpc.audit.recent.queryOptions({ limit: 100 }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  return (
    <div>
      <PageHeader title="Change history" subtitle="Every settings change is recorded with its before and after values." />
      <Card>
        {q.data.length === 0 ? (
          <p className="text-sm text-ink-muted">No changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.map((a) => (
              <li key={a.id} className="py-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-semibold">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="text-ink-muted">{new Date(a.at).toLocaleString('en-IN')}</span>
                </div>
                {a.changes && typeof a.changes === 'object' && (
                  <ul className="mt-1 text-xs text-ink-muted">
                    {Object.entries(a.changes as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => (
                      <li key={k}><code>{k}</code>: {JSON.stringify(v.from)} → {JSON.stringify(v.to)}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
