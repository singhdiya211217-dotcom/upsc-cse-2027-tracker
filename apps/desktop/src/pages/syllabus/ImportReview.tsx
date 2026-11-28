/**
 * Syllabus → Import review (Phase 2A). Review every extracted row against the
 * source PDF, then finalise approved rows into the syllabus.
 *
 * Keys (when the row list has focus): ↑/↓ select · A approve · F flag ·
 * E edit · R reject · M merge with next · ] indent · [ outdent · S split · U undo
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PdfPage, type Highlight } from '../../components/PdfPage';
import { Badge, Button, Card, CardTitle, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

type Source = 'COMPILATION' | 'HISTORY_OPTIONAL' | 'OFFICIAL';
type Filter = 'all' | 'pending' | 'flagged' | 'rejected';

const FLAG_LABEL: Record<string, string> = {
  CONTINUED_ITEM: 'Continues?',
  PSEUDO_HEADING: 'Label, not topic?',
  EMPTY_HEADING: 'Empty heading',
  TRUNCATED: 'Cut off?',
  TYPO_CORRECTED: 'Typo corrected',
  POSSIBLE_DUPLICATE: 'Duplicate?',
  PAGE_BREAK: 'Page break',
  UNREADABLE_GLYPH: 'Unreadable text',
  UNEXPECTED_LAYOUT: 'Odd layout',
};
const DECISION_TONE = { PENDING: 'muted', APPROVED: 'success', FLAGGED: 'warning', REJECTED: 'muted' } as const;
const DECISION_LABEL = { PENDING: 'Pending', APPROVED: 'Approved', FLAGGED: 'Flagged', REJECTED: 'Rejected' } as const;

const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();

type Row = {
  key: string;
  depth: number;
  kind: string;
  title: string;
  proposedTitle: string;
  originalTitle: string | null;
  edited: boolean;
  moved: boolean;
  decision: keyof typeof DECISION_LABEL;
  flags: { code: string; detail?: string }[];
  note: string | null;
  rejectReason: string | null;
  sourcePage: number | null;
  sourceRef: string;
  rawText: string;
  mergedTexts: string[];
  isUserCreated: boolean;
  childCount: number;
};

function useImportActions(source: Source, onDone?: () => void) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: trpc.syllabusImport.pathKey() });
  const opts = { onSuccess: () => { void invalidate(); onDone?.(); } };
  return {
    approve: useMutation(trpc.syllabusImport.approve.mutationOptions(opts)),
    approveClean: useMutation(trpc.syllabusImport.approveClean.mutationOptions(opts)),
    flag: useMutation(trpc.syllabusImport.flag.mutationOptions(opts)),
    rename: useMutation(trpc.syllabusImport.rename.mutationOptions(opts)),
    reject: useMutation(trpc.syllabusImport.reject.mutationOptions(opts)),
    indent: useMutation(trpc.syllabusImport.indent.mutationOptions(opts)),
    outdent: useMutation(trpc.syllabusImport.outdent.mutationOptions(opts)),
    mergeNext: useMutation(trpc.syllabusImport.mergeNext.mutationOptions(opts)),
    split: useMutation(trpc.syllabusImport.split.mutationOptions(opts)),
    undo: useMutation(trpc.syllabusImport.undo.mutationOptions(opts)),
    source,
  };
}
type Actions = ReturnType<typeof useImportActions>;

function lastError(a: Actions) {
  for (const m of [a.approve, a.approveClean, a.flag, a.rename, a.reject, a.indent, a.outdent, a.mergeNext, a.split, a.undo]) if (m.isError) return errorMessage(m.error);
  return null;
}

// ───────────────────────── Detail panel ─────────────────────────

function RowDetail({ row, actions, finalized, panel, setPanel }: { row: Row; actions: Actions; finalized: boolean; panel: Panel; setPanel: (p: Panel) => void }) {
  const trpc = useTRPC();
  const [text, setText] = useState('');
  const [withChildren, setWithChildren] = useState(false);
  const lines = useQuery({ ...trpc.syllabusImport.sourceLines.queryOptions({ source: actions.source, page: row.sourcePage ?? 1 }), enabled: !!row.sourcePage && actions.source !== 'OFFICIAL' });

  useEffect(() => {
    setText(panel === 'edit' ? row.title : panel === 'split' ? row.title.split(/,\s*|;\s*/).join('\n') : panel === 'flag' ? row.note ?? '' : '');
    setWithChildren(false);
  }, [panel, row.key]);

  const allText = norm([row.rawText, ...row.mergedTexts].join(' '));
  const matched = (lines.data ?? []).filter((l) => l.text.length > 2 && allText.includes(norm(l.text)));
  const highlights: Highlight[] = matched.map((l) => ({ x: l.x, y: l.y, size: l.size }));
  const s = actions.source;
  const busy = [actions.flag, actions.rename, actions.reject, actions.split].some((m) => m.isPending);

  return (
    <div className="flex flex-col gap-3">
      <Card className="p-4">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-lg leading-snug">{row.title}</CardTitle>
          <Badge tone={DECISION_TONE[row.decision]}>{DECISION_LABEL[row.decision]}</Badge>
        </div>
        <p className="mt-1 text-xs text-ink-muted">{row.kind.toLowerCase()} · {row.sourceRef}{row.childCount ? ` · ${row.childCount} under it` : ''}</p>
        {(row.edited || row.originalTitle) && (
          <dl className="mt-2 space-y-0.5 text-xs">
            {row.edited && <div><dt className="inline text-ink-muted">Parser proposed: </dt><dd className="inline">{row.proposedTitle}</dd></div>}
            {row.originalTitle && <div><dt className="inline text-ink-muted">Printed as: </dt><dd className="inline">{row.originalTitle}</dd></div>}
          </dl>
        )}
        {row.flags.length > 0 && (
          <ul className="mt-3 space-y-1">
            {row.flags.map((f) => (
              <li key={f.code} className="text-sm"><Badge tone="warning">{FLAG_LABEL[f.code] ?? f.code}</Badge> <span className="text-ink-muted">{f.detail}</span></li>
            ))}
          </ul>
        )}
        {row.note && <p className="mt-2 text-sm"><span className="font-semibold">Your note:</span> {row.note}</p>}
        {row.rejectReason && <p className="mt-2 text-sm"><span className="font-semibold">Rejected:</span> {row.rejectReason}</p>}
        {row.mergedTexts.length > 0 && <p className="mt-2 text-xs text-ink-muted">Merged in: {row.mergedTexts.join(' · ')}</p>}

        {!finalized && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => actions.approve.mutate({ source: s, keys: [row.key] })} disabled={row.decision === 'APPROVED'} title="A">Approve</Button>
            <Button size="sm" variant="secondary" onClick={() => setPanel('edit')} title="E">Edit</Button>
            <Button size="sm" variant="secondary" onClick={() => setPanel('flag')} title="F">Flag</Button>
            <Button size="sm" variant="secondary" onClick={() => setPanel('reject')} title="R">Reject</Button>
            <Button size="sm" variant="ghost" onClick={() => actions.mergeNext.mutate({ source: s, key: row.key })} title="M">Merge next</Button>
            <Button size="sm" variant="ghost" onClick={() => setPanel('split')} title="S">Split</Button>
            <Button size="sm" variant="ghost" onClick={() => actions.outdent.mutate({ source: s, key: row.key })} title="[">← Level up</Button>
            <Button size="sm" variant="ghost" onClick={() => actions.indent.mutate({ source: s, key: row.key })} title="]">Level down →</Button>
            <Button size="sm" variant="ghost" onClick={() => actions.undo.mutate({ source: s, key: row.key })} title="U">Undo</Button>
          </div>
        )}

        {panel !== 'none' && !finalized && (
          <form
            className="mt-3 flex flex-col gap-2 rounded-theme border border-line bg-surface-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (panel === 'edit') actions.rename.mutate({ source: s, key: row.key, title: text });
              if (panel === 'flag') actions.flag.mutate({ source: s, key: row.key, note: text.trim() || null });
              if (panel === 'reject') actions.reject.mutate({ source: s, key: row.key, reason: text, withChildren });
              if (panel === 'split') actions.split.mutate({ source: s, key: row.key, parts: text.split('\n') });
            }}
          >
            <label className="text-sm font-semibold" htmlFor="row-input">
              {panel === 'edit' ? 'New title' : panel === 'flag' ? 'Note (optional) — flagged rows are imported marked “flagged”' : panel === 'reject' ? 'Why reject this row?' : 'One part per line'}
            </label>
            {panel === 'split' ? (
              <textarea id="row-input" autoFocus rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded-theme border border-line bg-surface p-2 text-sm" />
            ) : (
              <Input id="row-input" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
            )}
            {panel === 'reject' && row.childCount > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={withChildren} onChange={(e) => setWithChildren(e.target.checked)} /> Also reject the rows under it
              </label>
            )}
            <div className="flex gap-2">
              <Button size="sm" type="submit" variant={panel === 'reject' ? 'danger' : 'primary'} disabled={busy}>{panel === 'reject' ? 'Reject' : 'Save'}</Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setPanel('none')}>Cancel</Button>
            </div>
          </form>
        )}
      </Card>

      {row.sourcePage && (
        <Card className="p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Source · page {row.sourcePage}</p>
          <PdfPage source={s} page={row.sourcePage} highlights={highlights} width={500} />
          {actions.source !== 'OFFICIAL' && (
            <details className="mt-2 text-xs">
              <summary className="cursor-pointer text-ink-muted">Extracted text on this page ({lines.data?.length ?? 0} lines)</summary>
              <ol className="mt-1 max-h-56 overflow-y-auto">
                {(lines.data ?? []).map((l, i) => (
                  <li key={i} className={cn('px-1', matched.includes(l) && 'bg-primary/15 font-semibold')}>{l.marker === 'section' ? '• ' : l.marker === 'item' ? '◦ ' : ''}{l.text}</li>
                ))}
              </ol>
            </details>
          )}
        </Card>
      )}
    </div>
  );
}

type Panel = 'none' | 'edit' | 'flag' | 'reject' | 'split';

// ───────────────────────── Subject review ─────────────────────────

function SubjectReview({ source, subjectKey, subjectName }: { source: Source; subjectKey: string; subjectName: string }) {
  const trpc = useTRPC();
  const q = useQuery(trpc.syllabusImport.rows.queryOptions({ source, subjectKey }));
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [panel, setPanel] = useState<Panel>('none');
  const listRef = useRef<HTMLDivElement>(null);
  const actions = useImportActions(source, () => setPanel('none'));
  const err = lastError(actions);

  const rows = (q.data?.rows ?? []) as Row[];
  const visible = useMemo(
    () =>
      rows.filter((r) =>
        filter === 'all' ? true : filter === 'pending' ? r.decision === 'PENDING' : filter === 'flagged' ? r.flags.length > 0 && r.decision === 'PENDING' : r.decision === 'REJECTED',
      ),
    [rows, filter],
  );
  const sel = rows.find((r) => r.key === selected) ?? null;

  useEffect(() => {
    if (!selected && visible[0]) setSelected(visible[0].key);
  }, [visible, selected]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-key="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const finalized = q.data.finalized;

  const move = (d: number) => {
    const i = visible.findIndex((r) => r.key === selected);
    const next = visible[Math.max(0, Math.min(visible.length - 1, i + d))];
    if (next) setSelected(next.key);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!sel || finalized || (e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    const map: Record<string, () => void> = {
      arrowdown: () => move(1),
      arrowup: () => move(-1),
      a: () => { actions.approve.mutate({ source, keys: [sel.key] }); move(1); },
      f: () => setPanel('flag'),
      e: () => setPanel('edit'),
      r: () => setPanel('reject'),
      s: () => setPanel('split'),
      m: () => actions.mergeNext.mutate({ source, key: sel.key }),
      ']': () => actions.indent.mutate({ source, key: sel.key }),
      '[': () => actions.outdent.mutate({ source, key: sel.key }),
      u: () => actions.undo.mutate({ source, key: sel.key }),
    };
    if (map[k]) {
      e.preventDefault();
      map[k]();
    }
  };

  const counts = {
    pending: rows.filter((r) => r.decision === 'PENDING').length,
    flagged: rows.filter((r) => r.flags.length > 0 && r.decision === 'PENDING').length,
    rejected: rows.filter((r) => r.decision === 'REJECTED').length,
  };

  return (
    <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_520px] gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-semibold">{subjectName}</h2>
          <span className="text-sm text-ink-muted">{rows.length} rows · {counts.pending} pending · {counts.flagged} flagged</span>
          {!finalized && (
            <Button size="sm" className="ml-auto" onClick={() => actions.approveClean.mutate({ source, subjectKey, rootKey: null })} disabled={actions.approveClean.isPending}>
              Approve all clean rows in {subjectName}
            </Button>
          )}
        </div>
        {actions.approveClean.isSuccess && (
          <Notice tone="success">Approved {actions.approveClean.data.approved} clean rows. {actions.approveClean.data.skippedFlagged} flagged rows need your individual decision.</Notice>
        )}
        {err && <Notice tone="error">{err}</Notice>}
        <div role="tablist" aria-label="Filter rows" className="flex gap-1">
          {(['all', 'pending', 'flagged', 'rejected'] as Filter[]).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', filter === f ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>
              {f === 'all' ? `All (${rows.length})` : f === 'pending' ? `Pending (${counts.pending})` : f === 'flagged' ? `Flagged, pending (${counts.flagged})` : `Rejected (${counts.rejected})`}
            </button>
          ))}
        </div>
        <div
          ref={listRef}
          tabIndex={0}
          onKeyDown={onKey}
          aria-label="Rows to review. Keys: arrows select, A approve, E edit, F flag, R reject, M merge, S split, [ ] level, U undo"
          className="max-h-[calc(100vh-330px)] min-h-64 overflow-y-auto rounded-theme border border-line bg-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          {visible.length === 0 && <p className="p-4 text-sm text-ink-muted">Nothing matches this filter.</p>}
          {visible.map((r) => (
            <div
              key={r.key}
              data-key={r.key}
              onClick={() => { setSelected(r.key); setPanel('none'); }}
              className={cn('group flex cursor-pointer items-center gap-2 border-b border-line/60 py-1.5 pr-2 text-sm', selected === r.key ? 'bg-primary/10' : 'hover:bg-surface-2', r.decision === 'REJECTED' && 'opacity-50')}
              style={{ paddingLeft: 10 + r.depth * 18 }}
            >
              <span className={cn('h-2 w-2 shrink-0 rounded-full', r.decision === 'APPROVED' ? 'bg-success' : r.decision === 'FLAGGED' ? 'bg-warning' : r.decision === 'REJECTED' ? 'bg-ink-muted' : 'border border-ink-muted')} title={DECISION_LABEL[r.decision]} />
              <span className={cn('min-w-0 flex-1 truncate', r.depth === 0 && 'font-semibold', r.decision === 'REJECTED' && 'line-through')}>{r.title}</span>
              {r.edited && <Badge>edited</Badge>}
              {r.flags.slice(0, 2).map((f) => <Badge key={f.code} tone="warning">{FLAG_LABEL[f.code] ?? f.code}</Badge>)}
              <span className="w-10 shrink-0 text-right text-xs text-ink-muted">{r.sourcePage ? `p${r.sourcePage}` : ''}</span>
              {r.depth === 0 && r.childCount > 0 && !finalized && (
                <button
                  className="hidden shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-ink group-hover:inline"
                  onClick={(e) => { e.stopPropagation(); actions.approveClean.mutate({ source, subjectKey, rootKey: r.key }); }}
                >
                  Approve clean here
                </button>
              )}
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-muted">Keys: ↑↓ select · A approve · E edit · F flag · R reject · M merge with next · S split · [ ] change level · U undo</p>
      </div>
      <div className="max-h-[calc(100vh-230px)] overflow-y-auto">
        {sel ? <RowDetail row={sel} actions={actions} finalized={finalized} panel={panel} setPanel={setPanel} /> : <p className="text-sm text-ink-muted">Select a row.</p>}
      </div>
    </div>
  );
}

// ───────────────────────── Finalise bar ─────────────────────────

function FinaliseBar({ source, label }: { source: Source; label: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const check = useQuery(trpc.syllabusImport.finaliseCheck.queryOptions({ source }));
  const [confirm, setConfirm] = useState(false);
  const fin = useMutation(trpc.syllabusImport.finalise.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  if (!check.data) return null;
  if (check.data.finalized) return <Notice tone="success">{label} is finalised. Its topics are now in your syllabus.</Notice>;
  return (
    <Card className="flex flex-wrap items-center gap-3 p-4">
      <div className="flex-1">
        <CardTitle>Finalise {label}</CardTitle>
        <p className="text-sm text-ink-muted">
          {check.data.problemCount === 0
            ? `Ready: ${check.data.keep} approved or flagged rows will become syllabus topics. A backup is taken first.`
            : `${check.data.problemCount} row(s) still need a decision (pending rows, or kept rows under a rejected heading).`}
        </p>
      </div>
      {fin.isError && <Notice tone="error">{errorMessage(fin.error)}</Notice>}
      {fin.isSuccess && <Notice tone="success">Created {fin.data.created} syllabus topics. Backup: {fin.data.backup}</Notice>}
      {check.data.problemCount === 0 && !confirm && <Button onClick={() => setConfirm(true)}>Finalise…</Button>}
      {confirm && (
        <div className="flex items-center gap-2">
          <span className="text-sm">After finalising, these rows can only be changed in the syllabus editor (Phase 2B).</span>
          <Button onClick={() => fin.mutate({ source })} disabled={fin.isPending}>{fin.isPending ? 'Finalising…' : 'Yes, finalise'}</Button>
          <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
        </div>
      )}
    </Card>
  );
}

// ───────────────────────── Page ─────────────────────────

export function ImportReview() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const status = useQuery(trpc.syllabusImport.status.queryOptions());
  const pdfs = useQuery(trpc.syllabusImport.pdfStatus.queryOptions());
  const load = useMutation(trpc.syllabusImport.load.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.syllabusImport.pathKey() }) }));
  const install = useMutation(trpc.syllabusImport.installPdfs.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.syllabusImport.pdfStatus.queryKey() }) }));
  const [source, setSource] = useState<Source>('COMPILATION');
  const [subject, setSubject] = useState<string | null>(null);
  const current = status.data?.find((s) => s.source === source);
  const subjects = useQuery({ ...trpc.syllabusImport.subjects.queryOptions({ source }), enabled: !!current?.loaded });

  useEffect(() => setSubject(null), [source]);
  useEffect(() => {
    if (!subject && subjects.data?.[0]) setSubject(subjects.data[0].key);
  }, [subjects.data, subject]);

  if (status.isPending) return <Spinner />;
  if (status.isError) return <Notice tone="error">{errorMessage(status.error)}</Notice>;
  const missingPdfs = (pdfs.data ?? []).filter((p) => !p.available);
  const subj = subjects.data?.find((s) => s.key === subject);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Import review" subtitle="Check every extracted row against its source page, then finalise. Your decisions are saved as you go." />

      {missingPdfs.length > 0 && (
        <Notice>
          <div className="flex flex-wrap items-center gap-3">
            <span>{missingPdfs.length} source PDF(s) are not in the app yet, so their pages can't be shown.</span>
            <Button size="sm" variant="secondary" onClick={() => install.mutate()} disabled={install.isPending}>Copy PDFs from Downloads</Button>
            {install.data && install.data.missing.length > 0 && <span className="text-danger">Not found in Downloads: {install.data.missing.join(', ')}</span>}
          </div>
        </Notice>
      )}

      <div role="tablist" aria-label="Sources" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {status.data.map((s) => {
          const c = s.counts;
          const done = c ? c.total - c.pending : 0;
          return (
            <button key={s.source} role="tab" aria-selected={source === s.source} onClick={() => setSource(s.source as Source)} className={cn('rounded-theme border bg-surface p-4 text-left shadow-card', source === s.source ? 'border-primary ring-2 ring-primary/30' : 'border-line')}>
              <p className="font-display font-semibold">{s.label}</p>
              {c ? (
                <>
                  <div className="mt-2 h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-success" style={{ width: `${c.total ? (done / c.total) * 100 : 0}%` }} /></div>
                  <p className="mt-1 text-xs text-ink-muted">{s.finalizedAt ? 'Finalised' : `${done} of ${c.total} decided · ${c.pendingFlagged} flagged pending`}</p>
                </>
              ) : (
                <p className="mt-2 text-xs text-ink-muted">{s.fileAvailable ? 'Not loaded yet' : 'Import file missing'}</p>
              )}
            </button>
          );
        })}
      </div>

      {current && !current.loaded && (
        <Card className="flex flex-col items-start gap-3">
          <CardTitle>Load {current.label}</CardTitle>
          <p className="text-sm text-ink-muted">This copies the extracted rows into a review area. Nothing becomes part of your syllabus until you finalise.</p>
          {load.isError && <Notice tone="error">{errorMessage(load.error)}</Notice>}
          <Button onClick={() => load.mutate({ source })} disabled={!current.fileAvailable || load.isPending}>{load.isPending ? 'Loading…' : 'Load for review'}</Button>
        </Card>
      )}

      {current?.loaded && (
        <>
          <FinaliseBar source={source} label={current.label} />
          <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-4">
            <nav aria-label="Subjects in this source" className="flex flex-col gap-1">
              {(subjects.data ?? []).map((s) => (
                <button key={s.key} onClick={() => setSubject(s.key)} className={cn('rounded-theme px-3 py-2 text-left text-sm', subject === s.key ? 'bg-primary/10 font-semibold' : 'hover:bg-surface-2')}>
                  <span className="block">{s.name}</span>
                  <span className="text-xs text-ink-muted">{s.pending ? `${s.pending} pending · ${s.pendingFlagged} flagged` : 'All decided ✓'}</span>
                </button>
              ))}
            </nav>
            {subj ? <SubjectReview key={`${source}-${subj.key}`} source={source} subjectKey={subj.key} subjectName={subj.name} /> : <Spinner />}
          </div>
        </>
      )}
    </div>
  );
}
