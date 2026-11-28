/** Search the syllabus and pick a topic (used to link resources). */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTRPC } from '../lib/trpc';
import { Input } from './ui';

export function TopicPicker({ onPick, placeholder = 'Search a topic to link…', exclude = [] }: { onPick: (t: { id: string; title: string; subject: string }) => void; placeholder?: string; exclude?: string[] }) {
  const trpc = useTRPC();
  const [q, setQ] = useState('');
  const res = useQuery({ ...trpc.editor.search.queryOptions({ q }), enabled: q.trim().length >= 2 });
  return (
    <div className="relative">
      <Input className="h-8" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} aria-label={placeholder} />
      {q.trim().length >= 2 && res.data && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-theme border border-line bg-surface text-sm shadow-card">
          {res.data.filter((r) => !exclude.includes(r.id)).map((r) => (
            <li key={r.id}>
              <button
                className="w-full px-2 py-1.5 text-left hover:bg-surface-2"
                onClick={() => {
                  onPick(r);
                  setQ('');
                }}
              >
                {r.title} <span className="text-xs text-ink-muted">· {r.subject}{r.parent ? ` › ${r.parent}` : ''}</span>
              </button>
            </li>
          ))}
          {res.data.length === 0 && <li className="px-2 py-1.5 text-ink-muted">No topics match.</li>}
        </ul>
      )}
    </div>
  );
}
