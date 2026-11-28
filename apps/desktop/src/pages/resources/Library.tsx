/** Resources → Library: everything you study from, with progress. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookStack } from '../../components/illustrations';
import { ProgressBar } from '../../components/Progress';
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { metricText, metricValue } from '../../lib/format';
import { RES_STATUS_LABEL, RES_STATUS_TONE, RESOURCE_TYPES, TYPE_LABEL, UNIT_LABEL, type ResourceType } from '../../lib/resources';
import { useTRPC } from '../../lib/trpc';

function AddResource({ onDone, defaultType }: { onDone: (id: string) => void; defaultType?: ResourceType }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const create = useMutation(trpc.resources.create.mutationOptions({ onSuccess: (r) => { void qc.invalidateQueries({ queryKey: trpc.resources.pathKey() }); onDone(r.id); } }));
  const [f, setF] = useState({ type: defaultType ?? ('STANDARD_BOOK' as ResourceType), name: '', author: '', totalPages: '', subjectKeys: [] as string[] });
  return (
    <Card>
      <form
        className="grid grid-cols-1 gap-3 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ type: f.type, name: f.name, author: f.author || null, totalPages: f.totalPages ? Number(f.totalPages) : null, subjectKeys: f.subjectKeys });
        }}
      >
        <Field label="Type" htmlFor="r-type">
          <select id="r-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as ResourceType })} className="h-10 rounded-theme border border-line bg-surface px-2 text-sm">
            {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        <Field label="Name" htmlFor="r-name">
          <Input id="r-name" autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. the book's title" />
        </Field>
        <Field label="Author / publisher (optional)" htmlFor="r-author">
          <Input id="r-author" value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} />
        </Field>
        <Field label="Total pages (optional)" htmlFor="r-pages" hint="Needed for page-level progress.">
          <Input id="r-pages" type="number" min="1" value={f.totalPages} onChange={(e) => setF({ ...f, totalPages: e.target.value })} />
        </Field>
        <fieldset className="md:col-span-2">
          <legend className="text-sm font-semibold">Subjects</legend>
          <div className="mt-1 flex flex-wrap gap-1">
            {(subjects.data ?? []).map((s) => {
              const on = f.subjectKeys.includes(s.key);
              return (
                <button type="button" key={s.key} aria-pressed={on} onClick={() => setF({ ...f, subjectKeys: on ? f.subjectKeys.filter((k) => k !== s.key) : [...f.subjectKeys, s.key] })} className={cn('rounded-full border px-3 py-1 text-xs font-semibold', on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface text-ink-muted')}>
                  {s.name}
                </button>
              );
            })}
          </div>
        </fieldset>
        {create.isError && <div className="md:col-span-2"><Notice tone="error">{errorMessage(create.error)}</Notice></div>}
        <div className="md:col-span-2"><Button type="submit" disabled={create.isPending}>Add resource</Button></div>
      </form>
      <p className="mt-2 text-xs text-ink-muted">Next you'll add its chapters, sections, lectures or issues. Nothing is pre-filled — structures are entered by you.</p>
    </Card>
  );
}

export function Library({ only }: { only?: ResourceType }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [filters, setFilters] = useState<{ type?: ResourceType; status?: string; q: string; deleted: boolean }>({ type: only, q: '', deleted: false });
  const [adding, setAdding] = useState(false);
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const [subjectKey, setSubjectKey] = useState('');
  const list = useQuery(trpc.resources.list.queryOptions({ type: filters.type, status: filters.status, q: filters.q || undefined, deleted: filters.deleted, subjectKey: subjectKey || undefined }));
  const restore = useMutation(trpc.resources.restore.mutationOptions({ onSuccess: () => qc.invalidateQueries({ queryKey: trpc.resources.pathKey() }) }));

  return (
    <div>
      <PageHeader
        title={only === 'VIDEO_LECTURES' ? 'Video lectures' : 'Library'}
        subtitle={only === 'VIDEO_LECTURES' ? 'Courses and their lectures — title, topic, duration and completion, tracked manually.' : 'Books, PDFs, notes, periodicals, practice material and courses. Each shows progress in its own unit.'}
        actions={<Button onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : only === 'VIDEO_LECTURES' ? 'Add a course' : 'Add resource'}</Button>}
      />
      {adding && <div className="mb-4"><AddResource defaultType={only} onDone={(id) => nav(`/resources/r/${id}`)} /></div>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!only && (
          <select aria-label="Type" value={filters.type ?? ''} onChange={(e) => setFilters({ ...filters, type: (e.target.value || undefined) as ResourceType | undefined })} className="h-9 rounded-theme border border-line bg-surface px-2 text-sm">
            <option value="">All types</option>
            {RESOURCE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        )}
        <select aria-label="Subject" value={subjectKey} onChange={(e) => setSubjectKey(e.target.value)} className="h-9 rounded-theme border border-line bg-surface px-2 text-sm">
          <option value="">All subjects</option>
          {(subjects.data ?? []).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
        </select>
        <select aria-label="Status" value={filters.status ?? ''} onChange={(e) => setFilters({ ...filters, status: e.target.value || undefined })} className="h-9 rounded-theme border border-line bg-surface px-2 text-sm">
          <option value="">Any status</option>
          {Object.entries(RES_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <Input className="h-9 max-w-xs" placeholder="Search name or author" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} aria-label="Search resources" />
        <label className="ml-auto flex items-center gap-1 text-sm"><input type="checkbox" checked={filters.deleted} onChange={(e) => setFilters({ ...filters, deleted: e.target.checked })} /> show deleted</label>
      </div>

      {list.isPending ? <Spinner /> : list.isError ? <Notice tone="error">{errorMessage(list.error)}</Notice> : list.data.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <BookStack size={96} />
          <p className="text-ink-muted">{filters.deleted ? 'No deleted resources.' : 'No resources yet. Add your first book, notes or course.'}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {list.data.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/resources/r/${r.id}`} className="font-display font-semibold hover:underline">{r.name}</Link>
                  <p className="text-xs text-ink-muted">{TYPE_LABEL[r.type as ResourceType]}{r.author ? ` · ${r.author}` : ''}{r.institute ? ` · ${r.institute}` : ''}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  {r.hasFile && <Badge title="Linked to a file on this computer">file</Badge>}
                  <Badge tone={RES_STATUS_TONE[r.status]}>{RES_STATUS_LABEL[r.status]}</Badge>
                </div>
              </div>
              <ProgressBar className="mt-3" value={metricValue(r.headline as never)} label={`${r.name} progress`} />
              <p className="mt-1 text-xs text-ink-muted">
                {r.headline.kind === 'value' ? `${UNIT_LABEL[r.primaryUnit]?.many ?? r.primaryUnit}: ${metricText(r.headline as never)}` : (r.headline as { reason: string }).reason}
                {Object.entries(r.byKind).map(([k, v]) => ` · ${v.done}/${v.total} ${UNIT_LABEL[k]?.many.toLowerCase() ?? k}`).join('')}
                {r.subjects.length ? ` · ${r.subjects.join(', ')}` : ''}
                {r.linkCount ? ` · ${r.linkCount} topic link(s)` : ''}
              </p>
              {filters.deleted && <Button size="sm" variant="secondary" className="mt-2" onClick={() => restore.mutate({ id: r.id })}>Restore</Button>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
