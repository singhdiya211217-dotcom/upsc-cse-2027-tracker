import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, CardTitle, Notice, PageHeader, Spinner } from '../../components/ui';
import { isTauri } from '../../lib/backend';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const LEVEL = {
  ok: { icon: '✓', tone: 'success', label: 'OK' },
  warning: { icon: '!', tone: 'warning', label: 'Check' },
  problem: { icon: '✗', tone: 'accent', label: 'Problem' },
} as const;

async function reveal(path: string) {
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(path);
}

function FolderRow({ label, path }: { label: string; path: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 py-1 text-sm">
      <span className="w-36 text-ink-muted">{label}</span>
      <code className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{path}</code>
      {isTauri() && <Button size="sm" variant="ghost" onClick={() => void reveal(path)}>Show in Explorer</Button>}
    </div>
  );
}

/** Phase 11: Settings → Data & about — the integrity check plus version and folder information. */
export function DataAboutSettings() {
  const trpc = useTRPC();
  const about = useQuery(trpc.system.about.queryOptions());
  const check = useMutation(trpc.system.integrity.mutationOptions());

  return (
    <div className="space-y-4">
      <PageHeader title="Data & about" subtitle="Check your data for problems, and see where everything is stored." />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Check my data</CardTitle>
          <Button onClick={() => check.mutate()} disabled={check.isPending}>{check.isPending ? 'Checking…' : check.data ? 'Check again' : 'Check my data'}</Button>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Looks for things the app should never produce: loops in the syllabus tree, sessions that end before they start, more than one running timer, marks above the maximum, and whether a recent, readable backup exists.
          It only reads — nothing is changed. The database already enforces links between records.
        </p>
        {check.isError && <Notice tone="error">{errorMessage(check.error)}</Notice>}
        {check.data && (
          <div className="mt-3">
            <p className="text-sm font-medium" role="status">
              {check.data.summary.problems === 0 && check.data.summary.warnings === 0
                ? `All ${check.data.results.length} checks passed.`
                : `${check.data.summary.ok} passed · ${check.data.summary.warnings} to check · ${check.data.summary.problems} ${check.data.summary.problems === 1 ? 'problem' : 'problems'}`}
            </p>
            <ul className="mt-2 divide-y divide-line rounded border border-line">
              {check.data.results.map((r) => {
                const l = LEVEL[r.level];
                return (
                  <li key={r.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                    <Badge tone={l.tone} aria-label={l.label}>{l.icon} {l.label}</Badge>
                    <div className="min-w-0 flex-1">
                      <div>{r.label}{r.count > 0 && r.id !== 'backup-recent' && r.id !== 'backup-readable' ? ` — ${r.count} found` : ''}</div>
                      {r.level !== 'ok' && <div className="text-xs text-ink-muted">{r.hint}</div>}
                      {r.level !== 'ok' && r.examples.length > 0 && <div className="mt-0.5 truncate text-xs text-ink-muted" title={r.examples.join(', ')}>Records: {r.examples.join(', ')}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-1 text-xs text-ink-muted">Checked {new Date(check.data.checkedAt).toLocaleString('en-IN')}.</p>
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>About this app</CardTitle>
        {about.isPending && <Spinner />}
        {about.isError && <Notice tone="error">{errorMessage(about.error)}</Notice>}
        {about.data && (
          <div className="mt-2 space-y-1">
            <div className="text-sm">UPSC CSE 2027 Tracker <strong>version {about.data.version}</strong> {about.data.packaged ? '(installed)' : '(development build)'}</div>
            <div className="text-sm text-ink-muted">Database size {(about.data.databaseBytes / 1e6).toFixed(1)} MB · {about.data.migrations} schema versions · running since {new Date(about.data.startedAt).toLocaleTimeString('en-IN')} · Node {about.data.node}</div>
            <FolderRow label="Your data" path={about.data.dataDir} />
            <FolderRow label="Backups" path={about.data.backupDir} />
            <FolderRow label="Logs" path={about.data.logsDir} />
            <p className="pt-1 text-xs text-ink-muted">Everything stays on this computer. The app makes no internet connections. Uninstalling the app does not delete your data or backups. To move to a new PC, install the app there and restore your latest backup.</p>
          </div>
        )}
      </Card>
    </div>
  );
}
