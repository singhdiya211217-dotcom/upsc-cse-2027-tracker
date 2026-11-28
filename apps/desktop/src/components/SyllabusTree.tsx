/** Read-only syllabus tree with source traceability on every node (Phase 2A). */
import { useState } from 'react';
import { cn } from '../lib/cn';
import { Badge } from './ui';

export interface TreeNode {
  id: string;
  parentId: string | null;
  kind: string;
  title: string;
  originalTitle: string | null;
  sourceKind: string;
  sourceFile: string | null;
  sourcePage: number | null;
  sourceRef: string | null;
  sourceText: string | null;
  reviewStatus: string;
  notes: string | null;
}

const SOURCE_LABEL: Record<string, string> = { COMPILATION: 'Compilation', HISTORY_OPTIONAL: 'History Optional PDF', OFFICIAL: 'Official (CSE 2026)', USER: 'Added by you' };

function NodeRow({ node, byParent, depth, open, toggle }: { node: TreeNode; byParent: Map<string | null, TreeNode[]>; depth: number; open: Set<string>; toggle: (id: string) => void }) {
  const kids = byParent.get(node.id) ?? [];
  const isOpen = open.has(node.id);
  const [showSource, setShowSource] = useState(false);
  return (
    <li>
      <div className="flex items-start gap-2 border-b border-line/50 py-1.5 text-sm" style={{ paddingLeft: depth * 18 }}>
        {kids.length ? (
          <button onClick={() => toggle(node.id)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${node.title}`} className="w-5 shrink-0 text-ink-muted">
            {isOpen ? '▾' : '▸'}
          </button>
        ) : (
          <span className="w-5 shrink-0 text-center text-ink-muted">·</span>
        )}
        <div className="min-w-0 flex-1">
          <button className={cn('text-left', depth === 0 && 'font-display font-semibold', node.kind === 'GROUP' && 'italic')} onClick={() => setShowSource((v) => !v)}>
            {node.title}
          </button>
          {node.reviewStatus === 'FLAGGED' && <Badge tone="warning" className="ml-2">flagged</Badge>}
          {kids.length > 0 && <span className="ml-2 text-xs text-ink-muted">{kids.length}</span>}
          {showSource && (
            <div className="mt-1 rounded-theme bg-surface-2 p-2 text-xs text-ink-muted">
              <p>{SOURCE_LABEL[node.sourceKind] ?? node.sourceKind}{node.sourcePage ? ` · page ${node.sourcePage}` : ''}{node.sourceRef ? ` · ${node.sourceRef}` : ''}</p>
              {node.originalTitle && <p>Printed as: “{node.originalTitle}”</p>}
              {node.sourceText && <p className="mt-1">Source text: {node.sourceText}</p>}
              {node.notes && <p className="mt-1">Note: {node.notes}</p>}
            </div>
          )}
        </div>
      </div>
      {isOpen && kids.length > 0 && (
        <ul>
          {kids.map((k) => <NodeRow key={k.id} node={k} byParent={byParent} depth={depth + 1} open={open} toggle={toggle} />)}
        </ul>
      )}
    </li>
  );
}

export function SyllabusTree({ nodes, rootIds }: { nodes: TreeNode[]; rootIds?: string[] }) {
  const byParent = new Map<string | null, TreeNode[]>();
  for (const n of nodes) (byParent.get(n.parentId) ?? byParent.set(n.parentId, []).get(n.parentId)!).push(n);
  const roots = rootIds ? nodes.filter((n) => rootIds.includes(n.id)) : byParent.get(null) ?? [];
  const [open, setOpen] = useState<Set<string>>(() => new Set(roots.map((r) => r.id)));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = () => setOpen(new Set(nodes.filter((n) => byParent.has(n.id)).map((n) => n.id)));
  return (
    <div>
      <div className="mb-2 flex gap-2 text-xs">
        <button className="font-semibold text-primary underline" onClick={all}>Expand all</button>
        <button className="font-semibold text-primary underline" onClick={() => setOpen(new Set())}>Collapse all</button>
        <span className="text-ink-muted">Click a topic to see where it came from.</span>
      </div>
      <ul>{roots.map((r) => <NodeRow key={r.id} node={r} byParent={byParent} depth={0} open={open} toggle={toggle} />)}</ul>
    </div>
  );
}
