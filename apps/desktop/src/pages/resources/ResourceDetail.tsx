/** Resources → a resource: progress per unit type, structure, pages, links, details. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ProgressBar } from '../../components/Progress';
import { TopicPicker } from '../../components/TopicPicker';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { isTauri } from '../../lib/backend';
import { cn, errorMessage } from '../../lib/cn';
import { metricText, metricValue } from '../../lib/format';
import { fmtMinutes, isPeriodical, isVideo, RES_STATUS_LABEL, RESOURCE_TYPES, TYPE_LABEL, UNIT_LABEL, type ResourceType } from '../../lib/resources';
import { useTRPC } from '../../lib/trpc';

function useResourceMutations() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const done = { onSuccess: () => { void qc.invalidateQueries({ queryKey: trpc.resources.pathKey() }); void qc.invalidateQueries({ queryKey: trpc.editor.pathKey() }); } };
  return {
    update: useMutation(trpc.resources.update.mutationOptions(done)),
    remove: useMutation(trpc.resources.delete.mutationOptions(done)),
    paste: useMutation(trpc.resources.pasteStructure.mutationOptions(done)),
    numbered: useMutation(trpc.resources.addNumbered.mutationOptions(done)),
    issues: useMutation(trpc.resources.addIssues.mutationOptions(done)),
    addUnit: useMutation(trpc.resources.addUnit.mutationOptions(done)),
    updateUnit: useMutation(trpc.resources.updateUnit.mutationOptions(done)),
    deleteUnit: useMutation(trpc.resources.deleteUnit.mutationOptions(done)),
    moveUnit: useMutation(trpc.resources.moveUnit.mutationOptions(done)),
    setDone: useMutation(trpc.resources.setUnitDone.mutationOptions(done)),
    addRange: useMutation(trpc.resources.addPageRange.mutationOptions(done)),
    deleteRange: useMutation(trpc.resources.deletePageRange.mutationOptions(done)),
    link: useMutation(trpc.resources.link.mutationOptions(done)),
    unlink: useMutation(trpc.resources.unlink.mutationOptions(done)),
  };
}
type M = ReturnType<typeof useResourceMutations>;

async function pickFile(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ multiple: false, title: 'Choose the file for this resource', filters: [{ name: 'Documents', extensions: ['pdf', 'epub', 'docx', 'doc', 'pptx', 'txt', 'md', 'xlsx', 'png', 'jpg', 'jpeg'] }] });
  return typeof r === 'string' ? r : null;
}
async function openFile(path: string) {
  const { openPath } = await import('@tauri-apps/plugin-opener');
  await openPath(path);
}

type Unit = { id: string; parentId: string | null; kind: string; title: string; pageStart: number | null; pageEnd: number | null; durationMin: number | null; issueDate: string | null; done: boolean; links: { id: string; nodeId: string; title: string; subject: string }[] };

function UnitRow({ u, m, resourceId, depth, first, last }: { u: Unit; m: M; resourceId: string; depth: number; first: boolean; last: boolean }) {
  const [edit, setEdit] = useState(false);
  const [linking, setLinking] = useState(false);
  const [d, setD] = useState({ title: u.title, pageStart: u.pageStart?.toString() ?? '', pageEnd: u.pageEnd?.toString() ?? '', durationMin: u.durationMin?.toString() ?? '' });
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="border-b border-line/60">
      <div className="group flex flex-wrap items-center gap-2 py-1.5 text-sm" style={{ paddingLeft: depth * 22 }}>
        <input type="checkbox" checked={u.done} onChange={(e) => m.setDone.mutate({ unitId: u.id, done: e.target.checked })} aria-label={`${u.title} done`} className="h-4 w-4 accent-[var(--c-primary)]" />
        {edit ? (
          <form className="flex flex-1 flex-wrap items-center gap-1" onSubmit={(e) => { e.preventDefault(); m.updateUnit.mutate({ unitId: u.id, title: d.title, pageStart: d.pageStart ? Number(d.pageStart) : null, pageEnd: d.pageEnd ? Number(d.pageEnd) : null, durationMin: d.durationMin ? Number(d.durationMin) : null }, { onSuccess: () => setEdit(false) }); }}>
            <Input className="h-7 min-w-48 flex-1" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} aria-label="Title" />
            {(u.kind === 'CHAPTER' || u.kind === 'SECTION') && (
              <>
                <Input className="h-7 w-20" type="number" min="1" placeholder="from p." value={d.pageStart} onChange={(e) => setD({ ...d, pageStart: e.target.value })} aria-label="First page" />
                <Input className="h-7 w-20" type="number" min="1" placeholder="to p." value={d.pageEnd} onChange={(e) => setD({ ...d, pageEnd: e.target.value })} aria-label="Last page" />
              </>
            )}
            {u.kind === 'LECTURE' && <Input className="h-7 w-24" type="number" min="0" placeholder="minutes" value={d.durationMin} onChange={(e) => setD({ ...d, durationMin: e.target.value })} aria-label="Duration in minutes" />}
            <Button size="sm" type="submit">Save</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setEdit(false)}>Cancel</Button>
          </form>
        ) : (
          <>
            <span className={cn('flex-1', u.done && 'text-ink-muted line-through', u.kind === 'CHAPTER' && 'font-semibold')}>{u.title}</span>
            {u.pageStart && <span className="text-xs text-ink-muted">p. {u.pageStart}{u.pageEnd && u.pageEnd !== u.pageStart ? `–${u.pageEnd}` : ''}</span>}
            {u.durationMin ? <span className="text-xs text-ink-muted">{fmtMinutes(u.durationMin)}</span> : null}
            {u.links.map((l) => (
              <Badge key={l.id} title={l.subject}>
                {l.title} <button className="ml-1" aria-label={`Unlink ${l.title}`} onClick={() => m.unlink.mutate({ linkId: l.id })}>×</button>
              </Badge>
            ))}
            <span className="hidden gap-1 group-hover:flex">
              <button className="text-xs text-primary underline" onClick={() => setLinking((v) => !v)}>link topic</button>
              <button className="text-xs text-ink-muted underline" onClick={() => setEdit(true)}>edit</button>
              {!first && <button className="text-xs text-ink-muted" aria-label="Move up" onClick={() => m.moveUnit.mutate({ unitId: u.id, direction: 'up' })}>▲</button>}
              {!last && <button className="text-xs text-ink-muted" aria-label="Move down" onClick={() => m.moveUnit.mutate({ unitId: u.id, direction: 'down' })}>▼</button>}
              <button className="text-xs text-danger underline" onClick={() => setConfirm(true)}>delete</button>
            </span>
          </>
        )}
      </div>
      {linking && <div className="pb-2" style={{ paddingLeft: depth * 22 + 24 }}><TopicPicker exclude={u.links.map((l) => l.nodeId)} onPick={(t) => m.link.mutate({ resourceId, unitId: u.id, nodeIds: [t.id] })} placeholder={`Link “${u.title}” to a topic…`} /></div>}
      {confirm && (
        <div className="flex items-center gap-2 pb-2 text-sm" style={{ paddingLeft: depth * 22 + 24 }}>
          <span>Delete “{u.title}”{u.kind === 'CHAPTER' ? ' and its sections' : ''}? Its pages and topic links go too.</span>
          <Button size="sm" variant="danger" onClick={() => m.deleteUnit.mutate({ unitId: u.id })}>Delete</Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
        </div>
      )}
    </li>
  );
}

function Structure({ r, m }: { r: { id: string; type: string; units: Unit[] }; m: M }) {
  const [paste, setPaste] = useState('');
  const [count, setCount] = useState('');
  const [issue, setIssue] = useState({ from: '', to: '' });
  const [newUnit, setNewUnit] = useState({ title: '', durationMin: '', parentId: '' });
  const chapters = r.units.filter((u) => u.parentId === null);
  const kids = (id: string) => r.units.filter((u) => u.parentId === id);
  const periodical = isPeriodical(r.type);
  const video = isVideo(r.type);
  const err = [m.paste, m.numbered, m.issues, m.addUnit, m.updateUnit, m.deleteUnit, m.setDone, m.link].find((x) => x.isError);

  return (
    <Card>
      <CardTitle>{periodical ? 'Issues' : video ? 'Lectures' : 'Chapters & sections'}</CardTitle>
      {err && <div className="mt-2"><Notice tone="error">{errorMessage(err.error)}</Notice></div>}
      {r.units.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">Nothing yet. {periodical ? 'Add the issues you want to track below.' : video ? 'Add lectures below.' : 'Paste the table of contents below, or add chapters one by one.'}</p>
      ) : (
        <ul className="mt-2 max-h-[60vh] overflow-y-auto">
          {chapters.map((c, i) => (
            <div key={c.id}>
              <UnitRow u={c} m={m} resourceId={r.id} depth={0} first={i === 0} last={i === chapters.length - 1} />
              {kids(c.id).map((s, j, arr) => <UnitRow key={s.id} u={s} m={m} resourceId={r.id} depth={1} first={j === 0} last={j === arr.length - 1} />)}
            </div>
          ))}
        </ul>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 border-t border-line pt-4 lg:grid-cols-2">
        {periodical ? (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.issues.mutate({ id: r.id, from: issue.from, to: issue.to, every: r.type === 'NEWSPAPER' ? 'day' : 'month' }); }}>
            <Field label={r.type === 'NEWSPAPER' ? 'Add daily issues from' : 'Add monthly issues from'} htmlFor="iss-from"><Input id="iss-from" type="date" required value={issue.from} onChange={(e) => setIssue({ ...issue, from: e.target.value })} /></Field>
            <Field label="to" htmlFor="iss-to"><Input id="iss-to" type="date" required value={issue.to} onChange={(e) => setIssue({ ...issue, to: e.target.value })} /></Field>
            <Button type="submit" variant="secondary">Add issues</Button>
          </form>
        ) : (
          <>
            {!video && (
              <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); m.paste.mutate({ id: r.id, text: paste }, { onSuccess: () => setPaste('') }); }}>
                <label htmlFor="paste" className="text-sm font-semibold">Paste a table of contents</label>
                <textarea id="paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} className="rounded-theme border border-line bg-surface p-2 font-mono text-xs" placeholder={'Ch 1 Making of the Constitution | 1-18\n  1.1 Constituent Assembly | 1-9\nCh 2 Salient Features | 19-30'} />
                <p className="text-xs text-ink-muted">One chapter per line. Indent (or start with “-”) for a section. Optional pages after “|”.</p>
                <div><Button type="submit" variant="secondary" disabled={!paste.trim()}>Add from list</Button></div>
              </form>
            )}
            <div className="flex flex-col gap-3">
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.addUnit.mutate({ resourceId: r.id, parentId: newUnit.parentId || null, kind: video ? 'LECTURE' : newUnit.parentId ? 'SECTION' : 'CHAPTER', title: newUnit.title, durationMin: newUnit.durationMin ? Number(newUnit.durationMin) : null }, { onSuccess: () => setNewUnit({ ...newUnit, title: '', durationMin: '' }) }); }}>
                <Field label={video ? 'Add a lecture' : 'Add one'} htmlFor="unit-title"><Input id="unit-title" value={newUnit.title} onChange={(e) => setNewUnit({ ...newUnit, title: e.target.value })} placeholder={video ? 'Lecture title' : 'Title'} /></Field>
                {video ? (
                  <Field label="Minutes" htmlFor="unit-min"><Input id="unit-min" className="w-24" type="number" min="0" value={newUnit.durationMin} onChange={(e) => setNewUnit({ ...newUnit, durationMin: e.target.value })} /></Field>
                ) : (
                  <Field label="Under" htmlFor="unit-parent">
                    <select id="unit-parent" value={newUnit.parentId} onChange={(e) => setNewUnit({ ...newUnit, parentId: e.target.value })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
                      <option value="">— new chapter —</option>
                      {chapters.map((c) => <option key={c.id} value={c.id}>section of: {c.title}</option>)}
                    </select>
                  </Field>
                )}
                <Button type="submit" variant="secondary" disabled={!newUnit.title.trim()}>Add</Button>
              </form>
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.numbered.mutate({ id: r.id, kind: video ? 'LECTURE' : 'CHAPTER', count: Number(count), prefix: video ? 'Lecture' : 'Chapter' }, { onSuccess: () => setCount('') }); }}>
                <Field label={`Only know the number of ${video ? 'lectures' : 'chapters'}?`} htmlFor="unit-count"><Input id="unit-count" className="w-28" type="number" min="1" max="500" value={count} onChange={(e) => setCount(e.target.value)} placeholder="e.g. 22" /></Field>
                <Button type="submit" variant="secondary" disabled={!count}>Add numbered</Button>
              </form>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

export function ResourceDetail() {
  const { id = '' } = useParams();
  const trpc = useTRPC();
  const nav = useNavigate();
  const q = useQuery(trpc.resources.detail.queryOptions({ id }));
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const m = useResourceMutations();
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [subjectKeys, setSubjectKeys] = useState<string[]>([]);
  const [range, setRange] = useState({ from: '', to: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [manualPath, setManualPath] = useState('');

  useEffect(() => {
    if (!q.data) return;
    const r = q.data;
    setMeta({ name: r.name, author: r.author ?? '', publisher: r.publisher ?? '', institute: r.institute ?? '', edition: r.edition ?? '', totalPages: r.totalPages?.toString() ?? '', url: r.url ?? '', notes: r.notes ?? '', startedOn: r.startedOn ?? '', completedOn: r.completedOn ?? '' });
    setSubjectKeys(r.subjects.map((s) => s.key));
    setManualPath(r.filePath ?? '');
  }, [q.data]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const r = q.data;
  const p = r.progress;
  const kinds = Object.entries(p.byKind) as [string, { done: number; total: number; metric: { kind: 'value'; value: number } | { kind: 'no-data'; reason: string } }][];
  const saveMeta = () =>
    m.update.mutate({
      id: r.id,
      name: meta.name,
      author: meta.author || null,
      publisher: meta.publisher || null,
      institute: meta.institute || null,
      edition: meta.edition || null,
      totalPages: meta.totalPages ? Number(meta.totalPages) : null,
      url: meta.url || null,
      notes: meta.notes || null,
      startedOn: meta.startedOn || null,
      completedOn: meta.completedOn || null,
      subjectKeys,
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={r.name}
        subtitle={`${TYPE_LABEL[r.type as ResourceType]}${r.author ? ` · ${r.author}` : ''}${r.institute ? ` · ${r.institute}` : ''}${r.deleted ? ' · deleted' : ''}`}
        actions={<Link to={isVideo(r.type) ? '/resources/videos' : '/resources/library'}><Button variant="ghost" size="sm">← Back</Button></Link>}
      />
      {m.update.isError && <Notice tone="error">{errorMessage(m.update.error)}</Notice>}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Card className="p-4 md:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Progress ({UNIT_LABEL[r.primaryUnit]?.many.toLowerCase()})</p>
          <p className="mt-1 font-display text-3xl font-bold">{metricText(p.headline as never)}</p>
          <ProgressBar className="mt-2" value={metricValue(p.headline as never)} label="Resource progress" />
          <div className="mt-3 flex flex-col gap-1 text-sm">
            <label className="flex items-center justify-between gap-2"><span className="text-ink-muted">Status</span>
              <select value={r.status} onChange={(e) => m.update.mutate({ id: r.id, status: e.target.value as never })} className="h-8 rounded-theme border border-line bg-surface px-2 text-sm">
                {Object.entries(RES_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="flex items-center justify-between gap-2"><span className="text-ink-muted">Headline uses</span>
              <select value={r.primaryUnit} onChange={(e) => m.update.mutate({ id: r.id, primaryUnit: e.target.value as never })} className="h-8 rounded-theme border border-line bg-surface px-2 text-sm">
                {['CHAPTER', 'SECTION', 'PAGE', 'LECTURE', 'ISSUE'].map((k) => <option key={k} value={k}>{UNIT_LABEL[k]!.many}</option>)}
              </select>
            </label>
            <p className="text-xs text-ink-muted">Status moves between Not started, In progress and Completed by itself; Paused and Dropped are yours.</p>
          </div>
        </Card>
        <Card className="p-4 md:col-span-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Each unit separately — never mixed</p>
          {kinds.length === 0 && !p.videoMinutes ? <p className="mt-2 text-sm text-ink-muted">No structure or page count yet.</p> : (
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {kinds.map(([k, v]) => (
                <div key={k}>
                  <p className="text-sm font-semibold">{UNIT_LABEL[k]?.many} <span className="font-normal text-ink-muted">{v.done}/{v.total}</span></p>
                  <ProgressBar value={metricValue(v.metric as never)} label={`${UNIT_LABEL[k]?.many} progress`} />
                </div>
              ))}
              {p.videoMinutes && (
                <div>
                  <p className="text-sm font-semibold">Minutes watched <span className="font-normal text-ink-muted">{fmtMinutes(p.videoMinutes.done)} / {fmtMinutes(p.videoMinutes.total)}</span></p>
                  <ProgressBar value={metricValue(p.videoMinutes.metric as never)} label="Minutes watched" />
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <Structure r={{ id: r.id, type: r.type, units: r.units as Unit[] }} m={m} />

      {(r.totalPages || r.pageRanges.length > 0) && (
        <Card>
          <CardTitle>Pages read</CardTitle>
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); m.addRange.mutate({ id: r.id, from: Number(range.from), to: Number(range.to || range.from) }, { onSuccess: () => setRange({ from: '', to: '' }) }); }}>
            <Field label="From page" htmlFor="pg-from"><Input id="pg-from" className="w-24" type="number" min="1" required value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
            <Field label="To page" htmlFor="pg-to"><Input id="pg-to" className="w-24" type="number" min="1" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
            <Button type="submit" variant="secondary">Log pages</Button>
            <span className="text-xs text-ink-muted">Re-reading pages never counts them twice. Ticking a chapter with pages logs them automatically.</span>
          </form>
          {m.addRange.isError && <div className="mt-2"><Notice tone="error">{errorMessage(m.addRange.error)}</Notice></div>}
          {m.deleteRange.isError && <div className="mt-2"><Notice tone="error">{errorMessage(m.deleteRange.error)}</Notice></div>}
          <div className="mt-2 flex flex-wrap gap-1">
            {r.pageRanges.map((x) => (
              <Badge key={x.id} title={`Read on ${x.readOn}${x.fromUnit ? ' (from a ticked chapter)' : ''}`}>
                p. {x.from}{x.to !== x.from ? `–${x.to}` : ''}{x.fromUnit ? ' ✓' : ''}
                {!x.fromUnit && <button className="ml-1" aria-label="Remove range" onClick={() => m.deleteRange.mutate({ rangeId: x.id })}>×</button>}
              </Badge>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <CardTitle>Syllabus topics covered by the whole resource</CardTitle>
        <p className="text-xs text-ink-muted">Link a chapter to topics from its row above; link here when the whole resource covers a topic. A link on a chapter-level topic covers everything under it.</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {r.links.map((l) => (
            <Badge key={l.id} title={l.subject}>{l.title}{l.deletedNode ? ' (in Trash)' : ''} <button className="ml-1" aria-label={`Unlink ${l.title}`} onClick={() => m.unlink.mutate({ linkId: l.id })}>×</button></Badge>
          ))}
          {r.links.length === 0 && <span className="text-sm text-ink-muted">None yet.</span>}
        </div>
        <div className="mt-2 max-w-md"><TopicPicker exclude={r.links.map((l) => l.nodeId)} onPick={(t) => m.link.mutate({ resourceId: r.id, unitId: null, nodeIds: [t.id] })} /></div>
      </Card>

      <Card>
        <CardTitle>File on this computer</CardTitle>
        <p className="text-xs text-ink-muted">The app only remembers where the file is and opens it in your usual program. It is not copied or backed up (D-051).</p>
        {r.filePath ? <p className="mt-2 break-all text-sm">{r.filePath}</p> : <p className="mt-2 text-sm text-ink-muted">No file linked.</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {isTauri() ? (
            <>
              <Button size="sm" variant="secondary" onClick={async () => { const f = await pickFile(); if (f) m.update.mutate({ id: r.id, filePath: f }); }}>{r.filePath ? 'Change file…' : 'Choose file…'}</Button>
              {r.filePath && <Button size="sm" variant="secondary" onClick={() => openFile(r.filePath!).catch(() => alert('The file could not be opened. It may have been moved or renamed.'))}>Open</Button>}
            </>
          ) : (
            <form className="flex w-full max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); m.update.mutate({ id: r.id, filePath: manualPath.trim() || null }); }}>
              <Input aria-label="File path" placeholder="Full path to the file" value={manualPath} onChange={(e) => setManualPath(e.target.value)} />
              <Button size="sm" variant="secondary" type="submit">Save</Button>
            </form>
          )}
          {r.filePath && <Button size="sm" variant="ghost" onClick={() => m.update.mutate({ id: r.id, filePath: null })}>Remove link</Button>}
        </div>
      </Card>

      <Card>
        <CardTitle>Details</CardTitle>
        <form className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); saveMeta(); }}>
          {([['name', 'Name'], ['author', 'Author'], ['publisher', 'Publisher'], ['institute', 'Coaching institute'], ['edition', 'Edition / year'], ['totalPages', 'Total pages'], ['url', 'Web link (optional)'], ['startedOn', 'Started on'], ['completedOn', 'Completed on']] as const).map(([k, label]) => (
            <Field key={k} label={label} htmlFor={`m-${k}`}>
              <Input id={`m-${k}`} type={k === 'totalPages' ? 'number' : k === 'startedOn' || k === 'completedOn' ? 'date' : 'text'} value={meta[k] ?? ''} onChange={(e) => setMeta({ ...meta, [k]: e.target.value })} />
            </Field>
          ))}
          <Field label="Type" htmlFor="m-type">
            <select id="m-type" value={r.type} onChange={(e) => m.update.mutate({ id: r.id, type: e.target.value as ResourceType })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
              {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </Field>
          <fieldset className="md:col-span-3">
            <legend className="text-sm font-semibold">Subjects</legend>
            <div className="mt-1 flex flex-wrap gap-1">
              {(subjects.data ?? []).map((s) => {
                const on = subjectKeys.includes(s.key);
                return <button type="button" key={s.key} aria-pressed={on} onClick={() => setSubjectKeys(on ? subjectKeys.filter((k) => k !== s.key) : [...subjectKeys, s.key])} className={cn('rounded-full border px-3 py-1 text-xs font-semibold', on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface text-ink-muted')}>{s.name}</button>;
              })}
            </div>
          </fieldset>
          <textarea className="rounded-theme border border-line bg-surface p-2 text-sm md:col-span-3" rows={3} placeholder="Notes" value={meta.notes ?? ''} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} aria-label="Notes" />
          <div className="md:col-span-3 flex items-center gap-2">
            <Button type="submit" disabled={m.update.isPending}>Save details</Button>
            {m.update.isSuccess && <span className="text-sm text-success">Saved.</span>}
            <span className="flex-1" />
            {!confirmDelete ? <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete resource…</Button> : (
              <>
                <span className="text-sm">Hide this resource? Its progress and links are kept and it can be restored from “show deleted”.</span>
                <Button type="button" variant="danger" onClick={() => m.remove.mutate({ id: r.id }, { onSuccess: () => nav('/resources/library') })}>Delete</Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
              </>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
