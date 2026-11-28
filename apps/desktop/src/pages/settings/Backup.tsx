import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { isTauri } from '../../lib/backend';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const REASON_LABEL: Record<string, string> = { manual: 'Manual', 'pre-migration': 'Before update', 'pre-restore': 'Before restore', 'pre-import': 'Before syllabus import', scheduled: 'Automatic (daily)' };

/** D-116: read a backup back and check its checksum and row counts. */
function VerifyButton({ path }: { path: string }) {
  const trpc = useTRPC();
  const [on, setOn] = useState(false);
  const q = useQuery({ ...trpc.backup.verify.queryOptions({ path }), enabled: on });
  if (!on) return <Button variant="ghost" size="sm" onClick={() => setOn(true)}>Verify</Button>;
  if (q.isPending) return <span className="text-xs text-ink-muted">checking…</span>;
  return q.data?.ok ? <span className="text-xs text-success" title={`${q.data.tables} tables, ${q.data.rows} records`}>✓ readable, checksum OK</span> : <span className="text-xs text-danger">✗ {q.data?.problems.join('; ')}</span>;
}

function AutoBackupCard() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.backup.autoSettings.queryOptions());
  const save = useMutation(trpc.backup.setAutoSettings.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.backup.pathKey() }) }));
  const [keep, setKeep] = useState('');
  if (!q.data) return null;
  return (
    <Card>
      <CardTitle>Automatic backups</CardTitle>
      <p className="mt-1 text-sm text-ink-muted">Once a day when the app opens (if there isn't one for today yet). Only automatic backups are pruned; manual and before-update backups are never deleted automatically. Backups are plain gzipped files on this computer — not encrypted.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={q.data.enabled} onChange={(e) => save.mutate({ enabled: e.target.checked, keep: q.data!.keep })} /> Back up automatically every day</label>
        <label className="flex items-center gap-1">keep the latest <Input className="h-8 w-20" type="number" min="1" max="365" placeholder={String(q.data.keep)} value={keep} onChange={(e) => setKeep(e.target.value)} aria-label="Automatic backups to keep" /></label>
        <Button size="sm" variant="secondary" disabled={!keep} onClick={() => save.mutate({ enabled: q.data!.enabled, keep: Number(keep) }, { onSuccess: () => setKeep('') })}>Save</Button>
      </div>
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
    </Card>
  );
}

const kb = (n: number) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0);

async function pickFolder(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ directory: true, multiple: false, title: 'Choose a backup folder' });
  return typeof r === 'string' ? r : null;
}
async function pickBackupFile(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ multiple: false, title: 'Choose a backup to restore', filters: [{ name: 'UPSC Tracker backup', extensions: ['gz'] }] });
  return typeof r === 'string' ? r : null;
}
async function revealFolder(path: string) {
  // Reveal (never "open") so a path can only ever show in Explorer, not execute.
  const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
  await revealItemInDir(path);
}

function RestoreConfirm({ path, onDone }: { path: string; onDone: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const info = useQuery(trpc.backup.inspect.queryOptions({ path }));
  const restore = useMutation(trpc.backup.restore.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));

  return (
    <Card className="border-warning/50">
      <CardTitle>Restore this backup?</CardTitle>
      <p className="mt-1 break-all text-xs text-ink-muted">{path}</p>
      {info.isPending && <Spinner label="Checking backup…" />}
      {info.isError && <div className="mt-3"><Notice tone="error">{errorMessage(info.error)}</Notice></div>}
      {info.data && !restore.isSuccess && (
        <>
          <p className="mt-3 text-sm">
            Made {new Date(info.data.createdAt).toLocaleString('en-IN')} · {total(info.data.rowCounts)} records · checksum OK.
          </p>
          <p className="mt-2 text-sm">
            Everything currently in the app will be replaced by this backup. A safety backup of your current data is taken first, so you can undo this.
          </p>
          {restore.isError && <div className="mt-3"><Notice tone="error">Restore failed — your data was not changed. {errorMessage(restore.error)}</Notice></div>}
          <div className="mt-4 flex gap-2">
            <Button variant="danger" disabled={restore.isPending} onClick={() => restore.mutate({ path })}>
              {restore.isPending ? 'Restoring…' : 'Replace my data with this backup'}
            </Button>
            <Button variant="secondary" onClick={onDone} disabled={restore.isPending}>Cancel</Button>
          </div>
        </>
      )}
      {restore.isSuccess && (
        <div className="mt-3 flex flex-col gap-3">
          <Notice tone="success">
            Restored {restore.data.restoredRows} records. Safety backup of the previous data: {restore.data.safetyBackup}
          </Notice>
          <div><Button variant="secondary" onClick={onDone}>Close</Button></div>
        </div>
      )}
    </Card>
  );
}

export function BackupSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const list = useQuery(trpc.backup.list.queryOptions());
  const settings = useQuery(trpc.settings.get.queryOptions());
  const create = useMutation(trpc.backup.create.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const setDir = useMutation(trpc.settings.setBackupDirectory.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [manualPath, setManualPath] = useState('');
  const [manualDir, setManualDir] = useState('');
  const tauri = isTauri();

  if (list.isPending || settings.isPending) return <Spinner />;
  if (list.isError) return <Notice tone="error">{errorMessage(list.error)}</Notice>;
  if (settings.isError) return <Notice tone="error">{errorMessage(settings.error)}</Notice>;

  return (
    <div>
      <PageHeader
        title="Backup & restore"
        subtitle="Backups are complete, compressed snapshots of every record, with a checksum. They stay on this computer unless you move them."
        actions={<Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? 'Backing up…' : 'Back up now'}</Button>}
      />
      <div className="flex flex-col gap-4">
        {create.isError && <Notice tone="error">Backup failed: {errorMessage(create.error)}</Notice>}
        {create.isSuccess && <Notice tone="success">Backup saved: {create.data.fileName} ({kb(create.data.sizeBytes)})</Notice>}

        {restorePath && <RestoreConfirm path={restorePath} onDone={() => setRestorePath(null)} />}

        <Card>
          <CardTitle>Backup folder</CardTitle>
          <p className="mt-2 break-all text-sm">{list.data.directory}</p>
          {!settings.data.backupDirectory && <p className="text-xs text-ink-muted">Default folder.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {tauri ? (
              <>
                <Button variant="secondary" size="sm" onClick={async () => { const p = await pickFolder(); if (p) setDir.mutate({ path: p }); }}>Change folder…</Button>
                <Button variant="secondary" size="sm" onClick={() => revealFolder(list.data.directory).catch(() => {})}>Open folder</Button>
              </>
            ) : (
              <form className="flex w-full max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); if (manualDir.trim()) setDir.mutate({ path: manualDir.trim() }); }}>
                <Input aria-label="Backup folder path" placeholder="Full folder path" value={manualDir} onChange={(e) => setManualDir(e.target.value)} />
                <Button variant="secondary" type="submit">Set</Button>
              </form>
            )}
            {settings.data.backupDirectory && <Button variant="ghost" size="sm" onClick={() => setDir.mutate({ path: null })}>Use default</Button>}
          </div>
          {setDir.isError && <div className="mt-3"><Notice tone="error">{errorMessage(setDir.error)}</Notice></div>}
        </Card>

        <AutoBackupCard />

        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Backups in this folder</CardTitle>
            {tauri ? (
              <Button variant="secondary" size="sm" onClick={async () => { const p = await pickBackupFile(); if (p) setRestorePath(p); }}>Restore from another file…</Button>
            ) : null}
          </div>
          {!tauri && (
            <form className="mt-3 flex max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); if (manualPath.trim()) setRestorePath(manualPath.trim()); }}>
              <Field label="Restore from a file path" htmlFor="restore-path">
                <div className="flex gap-2">
                  <Input id="restore-path" value={manualPath} onChange={(e) => setManualPath(e.target.value)} placeholder="Full path to a .upscbak.json.gz file" />
                  <Button variant="secondary" type="submit">Check</Button>
                </div>
              </Field>
            </form>
          )}
          {list.data.backups.length === 0 ? (
            <p className="mt-3 text-sm text-ink-muted">No backups yet. Use “Back up now”. The app also backs up automatically before every update to the database structure.</p>
          ) : (
            <table className="mt-3 w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-ink-muted">
                  <th className="py-2 font-semibold">When</th>
                  <th className="font-semibold">Type</th>
                  <th className="font-semibold">Records</th>
                  <th className="font-semibold">Size</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data.backups.map((b) => (
                  <tr key={b.path} className="border-t border-line">
                    <td className="py-2">{new Date(b.createdAt).toLocaleString('en-IN')}</td>
                    <td><Badge>{REASON_LABEL[b.reason] ?? b.reason}</Badge></td>
                    <td>{total(b.rowCounts)}</td>
                    <td>{kb(b.sizeBytes)}</td>
                    <td className="text-right"><VerifyButton path={b.path} /><Button variant="ghost" size="sm" onClick={() => setRestorePath(b.path)}>Restore…</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
