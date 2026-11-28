/** Activity + subject + topic + resource fields, shared by the timer, manual entries and tasks. */
import { useQuery } from '@tanstack/react-query';
import { ACTIVITY_LABEL, ACTIVITY_TYPES, type Activity } from '../lib/time';
import { useTRPC } from '../lib/trpc';
import { TopicPicker } from './TopicPicker';
import { Badge } from './ui';

export interface Links {
  activityType?: Activity;
  subjectId?: string | null;
  nodeId?: string | null;
  nodeTitle?: string | null;
  resourceId?: string | null;
}

export function LinkFields({ value, onChange, showActivity = true }: { value: Links; onChange: (v: Links) => void; showActivity?: boolean }) {
  const trpc = useTRPC();
  const subjects = useQuery(trpc.exam.subjects.queryOptions());
  const resources = useQuery(trpc.resources.list.queryOptions({}));
  const sel = 'h-9 rounded-theme border border-line bg-surface px-2 text-sm';
  return (
    <div className="flex flex-wrap items-center gap-2">
      {showActivity && (
        <select aria-label="Activity" className={sel} value={value.activityType ?? 'READING'} onChange={(e) => onChange({ ...value, activityType: e.target.value as Activity })}>
          {ACTIVITY_TYPES.map((a) => <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>)}
        </select>
      )}
      <select aria-label="Subject" className={sel} value={value.subjectId ?? ''} onChange={(e) => onChange({ ...value, subjectId: e.target.value || null })}>
        <option value="">Subject —</option>
        {(subjects.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <select aria-label="Resource" className={sel} value={value.resourceId ?? ''} onChange={(e) => onChange({ ...value, resourceId: e.target.value || null })}>
        <option value="">Resource —</option>
        {(resources.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      {value.nodeId ? (
        <Badge>
          {value.nodeTitle ?? 'Topic'} <button className="ml-1" aria-label="Remove topic" onClick={() => onChange({ ...value, nodeId: null, nodeTitle: null })}>×</button>
        </Badge>
      ) : (
        <div className="w-64"><TopicPicker placeholder="Topic (optional)…" onPick={(t) => onChange({ ...value, nodeId: t.id, nodeTitle: t.title })} /></div>
      )}
    </div>
  );
}

export const linksPayload = (l: Links) => ({ activityType: l.activityType, subjectId: l.subjectId ?? null, nodeId: l.nodeId ?? null, resourceId: l.resourceId ?? null });
