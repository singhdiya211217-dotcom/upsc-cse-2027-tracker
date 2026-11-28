/** Alert centre (D-112), alert rules, exports page (D-113–D-115, D-118) and the printable report. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ExportDialog } from '../components/ExportDialog';
import { Badge, Button, Card, CardTitle, Input, Notice, PageHeader, Spinner } from '../components/ui';
import { cn, errorMessage } from '../lib/cn';
import { fmtDay, useToday } from '../lib/time';
import { useTRPC } from '../lib/trpc';

type Tab = 'active' | 'snoozed' | 'history';

export function AlertsPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.alerts.list.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries({ queryKey: trpc.alerts.pathKey() }) };
  const snooze = useMutation(trpc.alerts.snooze.mutationOptions(inv));
  const dismiss = useMutation(trpc.alerts.dismiss.mutationOptions(inv));
  const react = useMutation(trpc.alerts.reactivate.mutationOptions(inv));
  const [tab, setTab] = useState<Tab>('active');
  if (q.isPending) return <Spinner label="Checking your records…" />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const list = q.data[tab];
  const err = [snooze, dismiss, react].find((m) => m.isError);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Alerts" subtitle="One alert per issue — it updates instead of repeating, and resolves itself when the evidence goes away. Each opens the related task, topic or test." actions={<Link to="/settings/alerts" className="text-sm font-semibold text-primary underline">Alert rules</Link>} />
      <div className="flex gap-1">
        {([['active', `Active (${q.data.active.length})`], ['snoozed', `Snoozed & dismissed (${q.data.snoozed.length})`], ['history', `History (${q.data.history.length})`]] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn('rounded-full px-3 py-1 text-xs font-semibold', tab === k ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted')}>{l}</button>)}
      </div>
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      <Card>
        {list.length === 0 ? <p className="text-sm text-ink-muted">{tab === 'active' ? 'Nothing needs attention right now.' : 'Nothing here.'}</p> : (
          <ul>{list.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 border-b border-line/60 py-2.5 text-sm">
              <span aria-hidden>{a.severity === 'warning' ? '⚠️' : 'ℹ️'}</span>
              <div className="min-w-0 flex-1">
                <Link to={a.link} className="font-semibold hover:underline">{a.title}</Link>
                <p className="text-xs text-ink-muted">{a.detail}</p>
                <p className="text-[11px] text-ink-muted">first seen {fmtDay(a.firstSeen.slice(0, 10))}{a.status === 'SNOOZED' && a.snoozedUntil ? ` · snoozed until ${fmtDay(a.snoozedUntil)}` : ''}{a.status === 'DISMISSED' ? ' · dismissed (until it resolves)' : ''}{a.resolvedAt ? ` · resolved ${fmtDay(a.resolvedAt.slice(0, 10))}` : ''}</p>
              </div>
              {tab === 'active' && <>
                {[1, 3, 7].map((d) => <button key={d} className="text-xs underline" onClick={() => snooze.mutate({ id: a.id, days: d })}>snooze {d}d</button>)}
                <button className="text-xs text-ink-muted underline" onClick={() => dismiss.mutate({ id: a.id })}>dismiss</button>
              </>}
              {tab === 'snoozed' && <button className="text-xs font-semibold text-primary underline" onClick={() => react.mutate({ id: a.id })}>show again</button>}
            </li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}

const TYPE_LABEL: Record<string, string> = { REVISION_OVERDUE: 'Overdue revisions', REVISION_UPCOMING: 'Revisions coming up', TASKS_UNFINISHED: 'Unfinished tasks', WEEKLY_TARGET: 'Weekly target falling behind', HOURS_LOW: 'Too few study hours (yesterday)', WEAK_SUBJECT: 'Weak subjects', TEST_UPCOMING: 'Upcoming tests, papers and mocks', EXAM_APPROACHING: 'Exam dates approaching' };
const FIELD_LABEL: Record<string, string> = { minCount: 'at least', withinDays: 'within (days)', fromWeekday: 'check from weekday (1 = Mon)', belowPercent: 'below (%)', days: 'remind at (days before, comma-separated)' };

export function AlertSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.alerts.rules.queryOptions());
  const save = useMutation(trpc.alerts.setRules.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.alerts.pathKey() }) }));
  const [r, setR] = useState<Record<string, Record<string, unknown>> | null>(null);
  useEffect(() => { if (q.data) setR(structuredClone(q.data) as never); }, [q.data]);
  if (!r) return <Spinner />;
  const upd = (type: string, field: string, v: unknown) => setR({ ...r, [type]: { ...r[type], [field]: v } });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Alert rules" subtitle="Turn each alert on or off and set its threshold. Notifications are generated by the app on this computer — nothing goes online." />
      <Card>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!r.notifications!.enabled} onChange={(e) => upd('notifications', 'enabled', e.target.checked)} /> Windows notification (at most once a day, desktop app only)</label>
      </Card>
      <Card>
        <table className="w-full text-sm"><tbody>
          {Object.keys(TYPE_LABEL).map((t) => (
            <tr key={t} className="border-t border-line/60 align-top">
              <td className="py-2"><label className="flex items-center gap-2"><input type="checkbox" checked={!!r[t]!.enabled} onChange={(e) => upd(t, 'enabled', e.target.checked)} /> {TYPE_LABEL[t]}</label></td>
              <td className="flex flex-wrap gap-3 py-2">{Object.entries(r[t]!).filter(([k]) => k !== 'enabled').map(([k, v]) => (
                <label key={k} className="flex items-center gap-1 text-xs">{FIELD_LABEL[k] ?? k}
                  {Array.isArray(v) ? <Input className="h-8 w-28" value={(v as number[]).join(', ')} onChange={(e) => upd(t, k, e.target.value.split(/[,\s]+/).filter(Boolean).map(Number))} /> : <Input className="h-8 w-20" type="number" value={String(v)} onChange={(e) => upd(t, k, Number(e.target.value))} />}
                </label>
              ))}</td>
            </tr>
          ))}
        </tbody></table>
      </Card>
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {save.isSuccess && <Notice tone="success">Saved.</Notice>}
      <div><Button onClick={() => save.mutate(r as never)}>Save rules</Button></div>
    </div>
  );
}

export function ExportsPage() {
  const trpc = useTRPC();
  const { today, addDays } = useToday();
  const meta = useQuery(trpc.exports.datasets.queryOptions());
  const everything = useMutation(trpc.exports.everything.mutationOptions());
  const [range, setRange] = useState({ from: addDays(today, -89), to: today });
  const [open, setOpen] = useState<{ key: string; label: string } | null>(null);
  const [folder, setFolder] = useState('');
  const pickFolder = async () => {
    if ('__TAURI_INTERNALS__' in window) {
      const { open: o } = await import('@tauri-apps/plugin-dialog');
      const r = await o({ directory: true, title: 'Choose where to put the full export', defaultPath: meta.data?.defaultDir });
      if (typeof r === 'string') everything.mutate({ folder: r });
    } else everything.mutate({ folder: folder || meta.data?.defaultDir || '' });
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Exports" subtitle="Excel, CSV or a printable PDF of any record set. Your data always stays yours: the full export below needs nothing from this app to read." />
      <Card>
        <div className="flex flex-wrap items-center gap-2 text-sm"><span>Date range (for dated records)</span><Input type="date" className="h-8 w-40" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />–<Input type="date" className="h-8 w-40" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" /></div>
        <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {meta.data?.datasets.map((d) => <li key={d.key} className="flex items-center justify-between rounded-theme border border-line px-3 py-2 text-sm"><span>{d.label}</span><Button size="sm" variant="secondary" onClick={() => setOpen(d)}>Export…</Button></li>)}
        </ul>
        <p className="mt-2 text-xs text-ink-muted">The topic explorer's own Export button exports exactly the rows, columns and order you see there.</p>
      </Card>
      <Card>
        <CardTitle>Everything (data portability)</CardTitle>
        <p className="mt-1 text-sm text-ink-muted">A dated folder with a CSV for every table above, a complete backup file the app can restore, and a README. Private DAF entries are left out of the CSVs but are inside the backup (plain gzipped JSON, not encrypted).</p>
        {!('__TAURI_INTERNALS__' in window) && <Input className="mt-2" placeholder={meta.data?.defaultDir} value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder" />}
        <Button className="mt-2" onClick={() => void pickFolder()} disabled={everything.isPending}>{everything.isPending ? 'Exporting…' : 'Export everything…'}</Button>
        {everything.isError && <Notice tone="error">{errorMessage(everything.error)}</Notice>}
        {everything.isSuccess && <Notice tone="success">{everything.data.files} files written to {everything.data.folder}</Notice>}
      </Card>
      {open && <ExportDialog dataset={open.key} label={open.label} filters={{ from: range.from, to: range.to }} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Printable report (D-113): clean page, then the system print dialog → "Microsoft Print to PDF". */
export function PrintReport() {
  const { dataset = 'progress' } = useParams();
  const [params] = useSearchParams();
  const trpc = useTRPC();
  let filters = {};
  try { filters = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(params.get('f') ?? ''))))); } catch { filters = {}; }
  const q = useQuery(trpc.exports.preview.queryOptions({ dataset: dataset as never, filters: filters as never }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  return (
    <div className="mx-auto max-w-5xl bg-white p-8 text-black print:p-0">
      <div className="mb-4 flex items-center gap-2 print:hidden">
        <Button onClick={() => window.print()}>Print / Save as PDF</Button>
        <Button variant="ghost" onClick={() => history.back()}>Back</Button>
        <span className="text-xs text-gray-500">Choose “Microsoft Print to PDF” as the printer to save a PDF.</span>
      </div>
      <h1 className="text-2xl font-bold">{q.data.title}</h1>
      <p className="mb-4 text-xs text-gray-600">UPSC CSE 2027 Tracker · generated {new Date().toLocaleString('en-IN')} · from your records</p>
      {q.data.sheets.map((s) => (
        <section key={s.name} className="mb-6 break-inside-avoid-page">
          <h2 className="mb-1 text-lg font-semibold">{s.name} <span className="text-xs font-normal text-gray-500">({s.rows.length} rows)</span></h2>
          {s.rows.length === 0 ? <p className="text-sm text-gray-500">No records.</p> : (
            <table className="w-full border-collapse text-[10px]">
              <thead><tr>{s.head.map((h) => <th key={h} className="border border-gray-300 bg-gray-100 px-1 py-0.5 text-left">{h}</th>)}</tr></thead>
              <tbody>{s.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border border-gray-300 px-1 py-0.5 align-top">{c === null ? '' : String(c)}</td>)}</tr>)}</tbody>
            </table>
          )}
        </section>
      ))}
    </div>
  );
}

