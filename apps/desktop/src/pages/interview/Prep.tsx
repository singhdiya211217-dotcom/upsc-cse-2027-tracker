/** Interview → DAF, Questions and Notes (Phase 8, D-093–D-098). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText } from '../../lib/format';
import { fmtDay, useToday } from '../../lib/time';
import { useTRPC } from '../../lib/trpc';

export const CATEGORY_LABEL: Record<string, string> = { DAF: 'DAF', CURRENT_AFFAIRS: 'Current affairs', STATE_DISTRICT: 'State / district', OPINION: 'Opinion / situational', SUBJECT: 'Subject knowledge', PERSONAL: 'Personal' };
export const PREP_LABEL: Record<string, string> = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', READY: 'Ready' };
export const NOTE_KIND_LABEL: Record<string, string> = { ISSUE: 'Issue', STATE: 'Home state', DISTRICT: 'District', TOPIC: 'Topic' };
const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';
const area = 'w-full rounded-theme border border-line bg-surface p-2 text-sm';
const prepTone = (s: string) => (s === 'READY' ? 'success' : s === 'IN_PROGRESS' ? 'accent' : 'muted') as 'success' | 'accent' | 'muted';

// ───────────────────────── DAF ─────────────────────────

type Entry = { id: string; title: string; details: string | null; status: string; isPrivate: boolean; questions: number; questionsReady: number };

function EntryRow({ e, sectionId }: { e: Entry; sectionId: string }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const save = useMutation(trpc.interview.saveEntry.mutationOptions(inv));
  const del = useMutation(trpc.interview.deleteEntry.mutationOptions(inv));
  const [edit, setEdit] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [f, setF] = useState({ title: e.title, details: e.details ?? '', status: e.status, isPrivate: e.isPrivate });
  const hidden = e.isPrivate && !revealed;
  if (edit) return (
    <li className="flex flex-col gap-2 border-t border-line/60 py-2">
      <div className="flex flex-wrap gap-2">
        <Input className="h-9 flex-1" value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} aria-label="Entry title" />
        <select aria-label="Status" className={sel} value={f.status} onChange={(x) => setF({ ...f, status: x.target.value })}>{Object.entries(PREP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.isPrivate} onChange={(x) => setF({ ...f, isPrivate: x.target.checked })} /> private</label>
      </div>
      <textarea aria-label="Details" className={cn(area, 'min-h-20')} placeholder="Details — facts you should know cold about this entry" value={f.details} onChange={(x) => setF({ ...f, details: x.target.value })} />
      {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      <div className="flex gap-2"><Button size="sm" onClick={() => save.mutate({ id: e.id, sectionId, ...f, details: f.details || null } as never, { onSuccess: () => setEdit(false) })}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Cancel</Button></div>
    </li>
  );
  return (
    <li className="flex flex-wrap items-start gap-2 border-t border-line/60 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <span className={cn('font-semibold', hidden && 'select-none blur-sm')}>{e.title}</span>
        {e.details && <p className={cn('whitespace-pre-wrap text-xs text-ink-muted', hidden && 'select-none blur-sm')}>{e.details}</p>}
      </div>
      {e.isPrivate && <button className="text-xs underline" onClick={() => setRevealed(!revealed)}>{revealed ? 'hide' : 'reveal'}</button>}
      <span className="text-xs text-ink-muted" title="Linked questions ready / total">{e.questionsReady}/{e.questions} questions ready</span>
      <Badge tone={prepTone(e.status)}>{PREP_LABEL[e.status]}</Badge>
      <button className="text-xs underline" onClick={() => setEdit(true)}>edit</button>
      <button className="text-xs text-ink-muted underline" onClick={() => { if (window.confirm('Delete this DAF entry? Its questions stay in your bank.')) del.mutate({ id: e.id }); }}>delete</button>
    </li>
  );
}

export function DafPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.interview.daf.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const save = useMutation(trpc.interview.saveEntry.mutationOptions(inv));
  const addSection = useMutation(trpc.interview.addSection.mutationOptions(inv));
  const delSection = useMutation(trpc.interview.deleteSection.mutationOptions(inv));
  const [adding, setAdding] = useState<string | null>(null);
  const [nf, setNf] = useState({ title: '', isPrivate: false });
  const [newSec, setNewSec] = useState('');
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="DAF" subtitle={`Prepared: ${metricText(q.data.completion as never)} — an entry counts only when you mark it ready. Private entries are blurred until you reveal them and will be left out of exports. Everything stays on this computer.`} />
      {(save.isError || delSection.isError) && <Notice tone="error">{errorMessage((save.error ?? delSection.error)!)}</Notice>}
      {q.data.sections.map((s) => (
        <Card key={s.id}>
          <div className="flex items-baseline gap-2">
            <CardTitle>{s.name}</CardTitle>
            <span className="text-xs text-ink-muted">{s.entries.filter((e) => e.status === 'READY').length}/{s.entries.length} ready</span>
            <span className="ml-auto flex gap-3 text-xs">
              <button className="font-semibold text-primary underline" onClick={() => { setAdding(s.id); setNf({ title: '', isPrivate: false }); }}>add entry</button>
              {!s.isSystem && s.entries.length === 0 && <button className="text-ink-muted underline" onClick={() => delSection.mutate({ id: s.id })}>remove section</button>}
            </span>
          </div>
          {s.entries.length === 0 && adding !== s.id && <p className="mt-1 text-sm text-ink-muted">No entries yet.</p>}
          <ul className="mt-1">{s.entries.map((e) => <EntryRow key={e.id} e={e} sectionId={s.id} />)}</ul>
          {adding === s.id && (
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ sectionId: s.id, title: nf.title, status: 'NOT_STARTED', isPrivate: nf.isPrivate }, { onSuccess: () => setAdding(null) }); }}>
              <Input autoFocus className="h-9 flex-1" placeholder="e.g. B.Tech Civil, 2019 — IIT …" value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} aria-label="New entry title" />
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={nf.isPrivate} onChange={(e) => setNf({ ...nf, isPrivate: e.target.checked })} /> private</label>
              <Button size="sm" type="submit">Add</Button><Button size="sm" variant="ghost" type="button" onClick={() => setAdding(null)}>Cancel</Button>
            </form>
          )}
        </Card>
      ))}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addSection.mutate({ name: newSec }, { onSuccess: () => setNewSec('') }); }}>
        <Input className="h-9 w-64" placeholder="New section" value={newSec} onChange={(e) => setNewSec(e.target.value)} aria-label="New section" />
        <Button size="sm" variant="secondary" type="submit">Add section</Button>
      </form>
    </div>
  );
}

// ───────────────────────── Questions ─────────────────────────

type Q = { id: string; category: string; question: string; points: string | null; status: string; source: string; dafEntry: { id: string; title: string; isPrivate: boolean } | null; note: { id: string; title: string } | null; practices: { id: string; on: string; rating: number; notes: string | null }[]; practiceCount: number; lastPractised: string | null; lastRating: number | null; stale: boolean; askedInMocks: number };

function QuestionRow({ q, entries, noteList }: { q: Q; entries: { id: string; title: string }[]; noteList: { id: string; title: string }[] }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { today } = useToday();
  const inv = { onSuccess: () => qc.invalidateQueries() };
  const save = useMutation(trpc.interview.saveQuestion.mutationOptions(inv));
  const del = useMutation(trpc.interview.deleteQuestion.mutationOptions(inv));
  const practise = useMutation(trpc.interview.addPractice.mutationOptions(inv));
  const delP = useMutation(trpc.interview.deletePractice.mutationOptions(inv));
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ question: q.question, points: q.points ?? '', category: q.category, status: q.status, dafEntryId: q.dafEntry?.id ?? '', noteId: q.note?.id ?? '' });
  const [pn, setPn] = useState('');
  const err = [save, practise, del].find((m) => m.isError);
  return (
    <li className="border-t border-line/60 py-2 text-sm">
      <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className="min-w-0 flex-1 font-semibold">{q.question}</span>
        <Badge>{CATEGORY_LABEL[q.category]}</Badge>
        {q.source === 'MOCK' && <Badge tone="accent">from a mock</Badge>}
        {q.askedInMocks > 0 && <span className="text-xs text-ink-muted">asked in {q.askedInMocks} mock{q.askedInMocks > 1 ? 's' : ''}</span>}
        <span className="text-xs text-ink-muted">{q.practiceCount ? `practised ${q.practiceCount}× · last ${fmtDay(q.lastPractised!)} (${q.lastRating}/5)` : 'never practised'}</span>
        {q.stale && <Badge tone="warning">stale</Badge>}
        <Badge tone={q.status === 'READY' ? 'success' : 'muted'}>{q.status === 'READY' ? 'ready' : 'draft'}</Badge>
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2 rounded-theme bg-surface-2 p-3">
          <Input value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} aria-label="Question" />
          <textarea aria-label="Prepared points" className={cn(area, 'min-h-24')} placeholder="Your prepared points (not a script)" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} />
          <div className="flex flex-wrap gap-2">
            <select aria-label="Category" className={sel} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select aria-label="Status" className={sel} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="DRAFT">Draft</option><option value="READY">Ready</option></select>
            <select aria-label="DAF entry" className={sel} value={f.dafEntryId} onChange={(e) => setF({ ...f, dafEntryId: e.target.value })}><option value="">No DAF entry</option>{entries.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
            <select aria-label="Note" className={sel} value={f.noteId} onChange={(e) => setF({ ...f, noteId: e.target.value })}><option value="">No note</option>{noteList.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
            <Button size="sm" onClick={() => save.mutate({ id: q.id, ...f, category: f.category as never, status: f.status as never, points: f.points || null, dafEntryId: f.dafEntryId || null, noteId: f.noteId || null })}>Save</Button>
            <Button size="sm" variant="ghost" onClick={() => { if (window.confirm('Delete this question and its practice history?')) del.mutate({ id: q.id }); }}>Delete</Button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold">Practised it aloud — how well? </span>
            {[1, 2, 3, 4, 5].map((r) => <button key={r} className="h-8 w-8 rounded border border-line bg-surface text-xs font-semibold hover:border-primary" onClick={() => practise.mutate({ questionId: q.id, rating: r, notes: pn || null, date: today }, { onSuccess: () => setPn('') })}>{r}</button>)}
            <Input className="h-8 w-64" placeholder="note (optional)" value={pn} onChange={(e) => setPn(e.target.value)} aria-label="Practice note" />
          </div>
          {q.practices.length > 0 && <ul className="text-xs">{[...q.practices].reverse().map((p) => <li key={p.id} className="flex gap-2"><span className="w-24 tabular-nums">{fmtDay(p.on)}</span><span className="w-10 font-semibold">{p.rating}/5</span><span className="flex-1 text-ink-muted">{p.notes}</span><button className="text-ink-muted underline" onClick={() => delP.mutate({ id: p.id })}>remove</button></li>)}</ul>}
          {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
        </div>
      )}
    </li>
  );
}

export function QuestionsPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [cat, setCat] = useState<string | null>(null);
  const [staleOnly, setStaleOnly] = useState(false);
  const [search, setSearch] = useState('');
  const q = useQuery(trpc.interview.questions.queryOptions({ category: cat as never, staleOnly, search: search.trim().length >= 2 ? search.trim() : null }));
  const d = useQuery(trpc.interview.daf.queryOptions());
  const n = useQuery(trpc.interview.notes.queryOptions({}));
  const add = useMutation(trpc.interview.saveQuestion.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [nf, setNf] = useState({ question: '', category: 'PERSONAL', dafEntryId: '' });
  const entries = (d.data?.sections ?? []).flatMap((s) => s.entries.map((e) => ({ id: e.id, title: e.isPrivate ? `${e.title} (private)` : e.title })));
  const noteList = (n.data ?? []).map((x) => ({ id: x.id, title: x.title }));
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold', on ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted');
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Questions" subtitle="Questions you expect, with your own points. Practise aloud and rate yourself; ‘stale’ = not practised in 14 days." />
      <Card>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate({ question: nf.question, category: nf.category as never, status: 'DRAFT', dafEntryId: nf.dafEntryId || null }, { onSuccess: () => setNf({ ...nf, question: '' }) }); }}>
          <Input className="h-9 min-w-80 flex-1" placeholder="Add a question you might be asked…" value={nf.question} onChange={(e) => setNf({ ...nf, question: e.target.value })} aria-label="New question" />
          <select aria-label="Category" className={sel} value={nf.category} onChange={(e) => setNf({ ...nf, category: e.target.value })}>{Object.entries(CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select aria-label="DAF entry" className={sel} value={nf.dafEntryId} onChange={(e) => setNf({ ...nf, dafEntryId: e.target.value })}><option value="">No DAF entry</option>{entries.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
          <Button size="sm" type="submit">Add</Button>
        </form>
        {add.isError && <Notice tone="error">{errorMessage(add.error)}</Notice>}
      </Card>
      <div className="flex flex-wrap gap-1">
        <button className={chip(cat === null)} onClick={() => setCat(null)}>All</button>
        {Object.entries(CATEGORY_LABEL).map(([k, v]) => <button key={k} className={chip(cat === k)} onClick={() => setCat(k)}>{v}</button>)}
        <span className="mx-2 border-l border-line" />
        <button className={chip(staleOnly)} onClick={() => setStaleOnly(!staleOnly)}>Stale only</button>
        <Input className="ml-auto h-8 w-64" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search questions" />
      </div>
      {q.isPending ? <Spinner /> : q.isError ? <Notice tone="error">{errorMessage(q.error)}</Notice> : q.data.length === 0 ? <Card><p className="text-sm text-ink-muted">No questions here yet.</p></Card> : <Card><ul>{q.data.map((x) => <QuestionRow key={x.id} q={x} entries={entries} noteList={noteList} />)}</ul></Card>}
    </div>
  );
}

// ───────────────────────── Notes ─────────────────────────

type N = { id: string; kind: string; title: string; background: string | null; viewpoints: string | null; wayForward: string | null; myView: string | null; body: string | null; sources: string | null; updated: string; questions: number };
const emptyNote = { kind: 'ISSUE', title: '', background: '', viewpoints: '', wayForward: '', myView: '', body: '', sources: '' };

export function NotesPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [kind, setKind] = useState<string | null>(null);
  const q = useQuery(trpc.interview.notes.queryOptions({ kind: kind as never }));
  const save = useMutation(trpc.interview.saveNote.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const del = useMutation(trpc.interview.deleteNote.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [sel_, setSel] = useState<string | 'new' | null>(null);
  const [f, setF] = useState(emptyNote);
  const open = (n: N | null) => { setSel(n ? n.id : 'new'); setF(n ? { kind: n.kind, title: n.title, background: n.background ?? '', viewpoints: n.viewpoints ?? '', wayForward: n.wayForward ?? '', myView: n.myView ?? '', body: n.body ?? '', sources: n.sources ?? '' } : { ...emptyNote, kind: kind ?? 'ISSUE' }); };
  const chip = (on: boolean) => cn('rounded-full px-3 py-1 text-xs font-semibold', on ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-muted');
  const fieldArea = (k: keyof typeof f, label: string, hint?: string) => <Field label={label} htmlFor={`n-${k}`} hint={hint}><textarea id={`n-${k}`} className={cn(area, 'min-h-20')} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Notes" subtitle="Current-affairs issues (background, viewpoints, way forward, your balanced view), home state, district and topic notes." actions={<Button size="sm" onClick={() => open(null)}>New note</Button>} />
      <div className="flex flex-wrap gap-1"><button className={chip(kind === null)} onClick={() => setKind(null)}>All</button>{Object.entries(NOTE_KIND_LABEL).map(([k, v]) => <button key={k} className={chip(kind === k)} onClick={() => setKind(k)}>{v}</button>)}</div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="p-0">
          {q.isPending ? <Spinner /> : !q.data?.length ? <p className="p-4 text-sm text-ink-muted">No notes yet.</p> : (
            <ul>{q.data.map((n) => <li key={n.id}><button className={cn('w-full border-b border-line/60 px-4 py-2 text-left text-sm hover:bg-surface-2', sel_ === n.id && 'bg-primary/10')} onClick={() => open(n)}><span className="font-semibold">{n.title}</span><span className="block text-xs text-ink-muted">{NOTE_KIND_LABEL[n.kind]} · updated {fmtDay(n.updated)}{n.questions ? ` · ${n.questions} questions` : ''}</span></button></li>)}</ul>
          )}
        </Card>
        {sel_ ? (
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <select aria-label="Kind" className={sel} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(NOTE_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <Input className="h-9 flex-1" placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} aria-label="Title" />
            </div>
            {f.kind === 'ISSUE' ? (
              <>
                {fieldArea('background', 'Background')}
                {fieldArea('viewpoints', 'Different viewpoints', 'Arguments on each side, stakeholders')}
                {fieldArea('wayForward', 'Way forward')}
                {fieldArea('myView', 'Your balanced view', 'What you would say if asked for your opinion')}
              </>
            ) : fieldArea('body', 'Notes')}
            <Field label="Sources" htmlFor="n-src"><Input id="n-src" value={f.sources} onChange={(e) => setF({ ...f, sources: e.target.value })} /></Field>
            {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
            <div className="flex gap-2">
              <Button onClick={() => save.mutate({ id: sel_ === 'new' ? null : sel_, ...f, kind: f.kind as never }, { onSuccess: (r) => setSel(r.id) })}>Save note</Button>
              {sel_ !== 'new' && <Button variant="ghost" onClick={() => { if (window.confirm('Delete this note?')) del.mutate({ id: sel_ }, { onSuccess: () => setSel(null) }); }}>Delete</Button>}
            </div>
          </Card>
        ) : <Card className="text-sm text-ink-muted">Choose a note, or start a new one.</Card>}
      </div>
    </div>
  );
}
