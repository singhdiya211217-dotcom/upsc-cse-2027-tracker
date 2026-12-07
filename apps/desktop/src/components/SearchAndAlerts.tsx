/**
 * Top-bar global search (Ctrl+K, D-117), the alert bell (D-111) with the
 * once-a-day Windows notification, and the daily automatic backup (D-116)
 * triggered when the window opens.
 */
import { Icon } from './Icon';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cn } from '../lib/cn';
import { useTRPC } from '../lib/trpc';

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export function SearchButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <>
      <button onClick={() => setOpen(true)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-primary hover:bg-surface-2" title="Search everything (Ctrl+K)" aria-label="Search (Ctrl+K)"><Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></button>
      {open && <SearchPalette onClose={() => setOpen(false)} />}
    </>
  );
}

function SearchPalette({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 180); return () => clearTimeout(t); }, [q]);
  const res = useQuery({ ...trpc.customise.search.queryOptions({ q: debounced }), enabled: debounced.trim().length >= 2 });
  const flat = (res.data ?? []).flatMap((g) => g.items.map((i) => ({ ...i, type: g.type })));
  const go = (link: string) => { onClose(); nav(link); };
  return (
    <div role="dialog" aria-modal="true" aria-label="Search everything" className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-24" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-xl overflow-hidden rounded-theme border border-line bg-surface">
        <input
          ref={input}
          value={q}
          onChange={(e) => { setQ(e.target.value); setCursor(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, flat.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
            if (e.key === 'Enter' && flat[cursor]) go(flat[cursor]!.link);
          }}
          placeholder="Search topics, resources, tasks, tests, revisions, notes…"
          className="w-full border-b border-line bg-surface px-4 py-3 text-sm outline-none"
          aria-label="Search"
        />
        <div className="max-h-96 overflow-y-auto p-2">
          {debounced.trim().length < 2 ? <p className="p-3 text-xs text-ink-muted">Type at least two letters. Private DAF entries are never shown here.</p>
            : res.isPending ? <p className="p-3 text-xs text-ink-muted">Searching…</p>
            : !flat.length ? <p className="p-3 text-xs text-ink-muted">Nothing matches “{debounced}”.</p>
            : (res.data ?? []).map((g) => (
              <div key={g.type} className="mb-2">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{g.type}</p>
                {g.items.map((i) => {
                  const idx = flat.findIndex((x) => x.id === i.id && x.type === g.type);
                  return <button key={`${g.type}-${i.id}`} onMouseEnter={() => setCursor(idx)} onClick={() => go(i.link)} className={cn('flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left text-sm', idx === cursor ? 'bg-primary/10' : '')}><span className="truncate font-semibold">{i.title}</span><span className="truncate text-xs text-ink-muted">{i.detail}</span></button>;
                })}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

/** Bell with the active-alert count; also fires the daily notification and automatic backup once per window open. */
export function AlertBell() {
  const trpc = useTRPC();
  const q = useQuery({ ...trpc.alerts.count.queryOptions(), refetchInterval: 10 * 60_000 });
  const notify = useMutation(trpc.alerts.takeNotification.mutationOptions());
  const auto = useMutation(trpc.backup.autoIfDue.mutationOptions());
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    auto.mutate();
    if (!inTauri()) return; // notifications only in the desktop app
    notify.mutate(undefined, {
      onSuccess: async (n) => {
        if (!n) return;
        try {
          const m = await import('@tauri-apps/plugin-notification');
          let ok = await m.isPermissionGranted();
          if (!ok) ok = (await m.requestPermission()) === 'granted';
          if (ok) m.sendNotification({ title: n.title, body: n.body });
        } catch { /* notifications unavailable: the alert centre still shows everything */ }
      },
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const n = q.data?.active ?? 0;
  return (
    <Link to="/alerts" className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-primary hover:bg-surface-2" title={`${n} active alert${n === 1 ? '' : 's'}`} aria-label={`Alerts: ${n} active`}>
      <Icon d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />{n > 0 && <span className="absolute right-0 top-0 min-w-4 rounded-full bg-accent-ink px-1 text-center text-[10px] font-bold text-white">{n}</span>}
    </Link>
  );
}
