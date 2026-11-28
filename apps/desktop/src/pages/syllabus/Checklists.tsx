/** Syllabus → Checklists: the template every topic uses (D-044, D-045). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, Card, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { SCOPE_LABEL } from '../../lib/format';
import { useTRPC } from '../../lib/trpc';

type Item = { id: string; label: string; mandatory: boolean; appliesTo: 'ALL' | 'PRELIMS' | 'MAINS' };

function ItemRow({ item, onSave, onRetire, onUp, onDown }: { item: Item; onSave: (i: Item) => void; onRetire: () => void; onUp?: () => void; onDown?: () => void }) {
  const [d, setD] = useState(item);
  const dirty = d.label !== item.label || d.mandatory !== item.mandatory || d.appliesTo !== item.appliesTo;
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-line/60 py-2">
      <div className="flex flex-col">
        <button disabled={!onUp} onClick={onUp} className="text-xs text-ink-muted disabled:opacity-20" aria-label={`Move ${item.label} up`}>▲</button>
        <button disabled={!onDown} onClick={onDown} className="text-xs text-ink-muted disabled:opacity-20" aria-label={`Move ${item.label} down`}>▼</button>
      </div>
      <Input className="h-8 min-w-48 flex-1" value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} aria-label="Item label" />
      <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={d.mandatory} onChange={(e) => setD({ ...d, mandatory: e.target.checked })} /> mandatory</label>
      <select value={d.appliesTo} onChange={(e) => setD({ ...d, appliesTo: e.target.value as Item['appliesTo'] })} className="h-8 rounded-theme border border-line bg-surface px-2 text-sm" aria-label="Applies to">
        {(['ALL', 'PRELIMS', 'MAINS'] as const).map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
      </select>
      <Button size="sm" disabled={!dirty} onClick={() => onSave(d)}>Save</Button>
      <Button size="sm" variant="ghost" onClick={onRetire}>Retire</Button>
    </li>
  );
}

export function Checklists() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.editor.checklistTemplate.queryOptions());
  const inv = { onSuccess: () => qc.invalidateQueries({ queryKey: trpc.editor.pathKey() }) };
  const upsert = useMutation(trpc.editor.upsertTemplateItem.mutationOptions(inv));
  const retire = useMutation(trpc.editor.retireTemplateItem.mutationOptions(inv));
  const reorder = useMutation(trpc.editor.reorderTemplateItems.mutationOptions(inv));
  const [n, setN] = useState<Item>({ id: '', label: '', mandatory: false, appliesTo: 'ALL' });
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const items = q.data as Item[];
  const swap = (i: number, j: number) => {
    const ids = items.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    reorder.mutate({ ids });
  };
  const err = [upsert, retire, reorder].find((m) => m.isError);

  return (
    <div>
      <PageHeader title="Checklists" subtitle="Every topic uses this checklist. Mandatory items decide completion; the rest show as partial progress. Stage items only apply to topics mapped to that stage." />
      {err && <Notice tone="error">{errorMessage(err.error)}</Notice>}
      <Card>
        <div className="mb-2 flex gap-2 text-xs text-ink-muted">
          <Badge tone="accent">{items.filter((i) => i.mandatory).length} mandatory</Badge>
          <Badge>{items.length} items</Badge>
          <span>Changes apply to every topic immediately. Retired items disappear from topics; past ticks stay in history.</span>
        </div>
        <ul>
          {items.map((it, i) => (
            <ItemRow
              key={`${it.id}-${it.label}-${it.mandatory}-${it.appliesTo}`}
              item={it}
              onSave={(d) => upsert.mutate({ id: it.id, label: d.label, mandatory: d.mandatory, appliesTo: d.appliesTo })}
              onRetire={() => retire.mutate({ id: it.id })}
              onUp={i > 0 ? () => swap(i, i - 1) : undefined}
              onDown={i < items.length - 1 ? () => swap(i, i + 1) : undefined}
            />
          ))}
        </ul>
        <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (n.label.trim()) upsert.mutate({ label: n.label, mandatory: n.mandatory, appliesTo: n.appliesTo }, { onSuccess: () => setN({ id: '', label: '', mandatory: false, appliesTo: 'ALL' }) }); }}>
          <Input className="h-8 min-w-48 flex-1" placeholder="New item, e.g. “Make mind map”" value={n.label} onChange={(e) => setN({ ...n, label: e.target.value })} aria-label="New item label" />
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={n.mandatory} onChange={(e) => setN({ ...n, mandatory: e.target.checked })} /> mandatory</label>
          <select value={n.appliesTo} onChange={(e) => setN({ ...n, appliesTo: e.target.value as Item['appliesTo'] })} className="h-8 rounded-theme border border-line bg-surface px-2 text-sm" aria-label="New item applies to">
            {(['ALL', 'PRELIMS', 'MAINS'] as const).map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
          </select>
          <Button size="sm" type="submit">Add item</Button>
        </form>
      </Card>
    </div>
  );
}
