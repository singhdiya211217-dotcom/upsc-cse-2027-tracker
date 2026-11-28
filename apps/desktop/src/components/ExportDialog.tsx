/**
 * Export a dataset as CSV, Excel (.xlsx) or a printable PDF (D-113–D-115).
 * The Save dialog starts in Documents\UPSC-Exports and remembers the last
 * folder. Outside the desktop app (sandbox in a browser) a path box is used.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { cn, errorMessage } from '../lib/cn';
import { useToday } from '../lib/time';
import { useTRPC } from '../lib/trpc';
import { Modal } from './Revision';
import { Button, Input, Notice } from './ui';

export type ExportFilters = { from?: string | null; to?: string | null; explorer?: Record<string, unknown>; sort?: { key: string; dir: 'asc' | 'desc' }[]; columns?: string[] };
const LAST_DIR = 'upsc.exportDir';
const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const sep = (p: string) => (p.includes('\\') ? '\\' : '/');

export function openPrintable(dataset: string, filters: ExportFilters) {
  const enc = encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(filters)))));
  window.location.hash = `#/print/${dataset}?f=${enc}`;
}

export function ExportDialog({ dataset, label, filters, onClose }: { dataset: string; label: string; filters: ExportFilters; onClose: () => void }) {
  const trpc = useTRPC();
  const { today } = useToday();
  const meta = useQuery(trpc.exports.datasets.queryOptions());
  const ensure = useMutation(trpc.exports.ensureDefaultDir.mutationOptions());
  const write = useMutation(trpc.exports.write.mutationOptions());
  const [format, setFormat] = useState<'xlsx' | 'csv' | 'pdf'>('xlsx');
  const [manualPath, setManualPath] = useState('');
  const fileName = `${label.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${today}.${format === 'pdf' ? 'pdf' : format}`;
  const startDir = localStorage.getItem(LAST_DIR) ?? meta.data?.defaultDir ?? '';

  const go = async () => {
    if (format === 'pdf') { onClose(); openPrintable(dataset, filters); return; }
    let path = manualPath;
    if (inTauri()) {
      if (!localStorage.getItem(LAST_DIR)) await ensure.mutateAsync().catch(() => undefined);
      const { save } = await import('@tauri-apps/plugin-dialog');
      const chosen = await save({ title: `Export ${label}`, defaultPath: `${startDir}${sep(startDir)}${fileName}`, filters: [{ name: format === 'xlsx' ? 'Excel workbook' : 'CSV', extensions: [format] }] });
      if (!chosen) return;
      path = chosen;
    } else if (!path) {
      await ensure.mutateAsync().catch(() => undefined);
      path = `${startDir}${sep(startDir)}${fileName}`;
    }
    write.mutate({ dataset: dataset as never, format, path, filters: filters as never }, {
      onSuccess: () => localStorage.setItem(LAST_DIR, path.slice(0, path.lastIndexOf(sep(path)))),
    });
  };

  return (
    <Modal label={`Export ${label}`} onClose={onClose}>
      <h2 className="font-display text-lg font-bold">Export · {label}</h2>
      <p className="text-xs text-ink-muted">Uses the filters you have now. Private DAF entries are never exported.</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Format">
        {([['xlsx', 'Excel (.xlsx)'], ['csv', 'CSV'], ['pdf', 'PDF (print)']] as const).map(([k, l]) => (
          <button key={k} role="radio" aria-checked={format === k} onClick={() => setFormat(k)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', format === k ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{l}</button>
        ))}
      </div>
      {format === 'pdf' ? <p className="text-sm">Opens a clean printable report — choose <strong>Microsoft Print to PDF</strong> in the print dialog to save it.</p>
        : inTauri() ? <p className="text-sm text-ink-muted">You'll choose where to save it (starting in {startDir || 'Documents\\UPSC-Exports'}).</p>
        : <label className="text-sm">Save to (full path)<Input value={manualPath} placeholder={`${startDir}${sep(startDir)}${fileName}`} onChange={(e) => setManualPath(e.target.value)} /></label>}
      {write.isError && <Notice tone="error">{errorMessage(write.error)}</Notice>}
      {write.isSuccess && <Notice tone="success">Saved {write.data.written.length} file{write.data.written.length > 1 ? 's' : ''} ({write.data.rows.map((r) => `${r.sheet}: ${r.rows} rows`).join(', ')}): {write.data.written.join(', ')}</Notice>}
      <div className="flex gap-2">
        <Button onClick={() => void go()} disabled={write.isPending}>{write.isPending ? 'Exporting…' : format === 'pdf' ? 'Open printable report' : 'Export'}</Button>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
    </Modal>
  );
}
