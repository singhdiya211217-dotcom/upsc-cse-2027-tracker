import { createHash } from 'node:crypto';
import type { FlagCode, ImportDraft } from './types.js';

export const PARSER_VERSION = '2A.1';

/** Stable item key: same position + same raw text → same key across re-parses. */
export function stableKey(...parts: (string | number | null)[]): string {
  return createHash('sha1').update(parts.map((p) => String(p ?? '∅')).join('␟')).digest('hex').slice(0, 16);
}

const ACRONYMS = new Set([
  'UPSC', 'DPSP', 'WTO', 'IMF', 'SAARC', 'BRICS', 'GST', 'FDI', 'NEP', 'MSME', 'CAG', 'UN', 'UNO', 'NATO', 'EU', 'ISRO', 'DRDO', 'IPR', 'IPRS',
  'BC', 'AD', 'SC', 'ST', 'OBC', 'NGO', 'NGOS', 'SHG', 'PDS', 'MSP', 'RBI', 'GDP', 'USA', 'US', 'UK', 'USSR', 'WMO', 'ICT', 'IT', 'AI', 'DNA', 'RNA',
  'ASEAN', 'SCO', 'G20', 'BIMSTEC', 'QUAD', 'IOR', 'NITI', 'CSAT', 'GS', 'II', 'III', 'IV', 'NCM', 'INC', 'ICS', 'NDMA', 'UNESCO', 'OCP', 'BRW', 'PGW', 'NBPW',
]);
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'vs']);

/** "PRE HISTORY OF INDIA" → "Pre History of India". Mixed-case text is returned unchanged. */
export function titleCaseIfShouting(s: string): string {
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (letters.length < 4 || letters !== letters.toUpperCase()) return s;
  return s
    .split(/(\s+|-|\/)/)
    .map((w, i) => {
      const bare = w.replace(/[^A-Za-z0-9]/g, '');
      if (!bare) return w;
      if (ACRONYMS.has(bare.toUpperCase())) return w;
      const lower = w.toLowerCase();
      if (i > 0 && SMALL.has(bare.toLowerCase())) return lower;
      return lower.replace(/[a-z]/, (c) => c.toUpperCase());
    })
    .join('');
}

const STOPWORD_END = /\b(the|of|in|and|to|for|a|an|with|on|by|from|its|their)$/i;

/** Shared flag checks applied after a tree is built. */
export function applyCommonFlags(items: ImportDraft[], headingKeys: Set<string>) {
  const children = new Map<string, number>();
  for (const it of items) if (it.parentKey) children.set(it.parentKey, (children.get(it.parentKey) ?? 0) + 1);
  const byKey = new Map(items.map((i) => [i.key, i]));
  const add = (it: ImportDraft, code: FlagCode, detail?: string) => {
    if (!it.flags.some((f) => f.code === code)) it.flags.push(detail ? { code, detail } : { code });
  };

  const seen = new Map<string, ImportDraft>();
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const next = items[i + 1];
    const t = it.title.trim();

    if (headingKeys.has(it.key) && !children.get(it.key)) add(it, 'EMPTY_HEADING', 'Heading with nothing under it — keep it as a topic, or merge it');
    if (/[,&–\-(]$/.test(t) || /\b(and|or)$/i.test(t)) add(it, 'CONTINUED_ITEM', 'Ends mid-phrase — probably continues in the next row');
    else if (next && next.parentKey === it.parentKey && /^[a-z]/.test(next.title) && it.source === 'COMPILATION') {
      add(it, 'CONTINUED_ITEM', 'Next row starts in lower case');
    }
    if (STOPWORD_END.test(t) && !it.flags.some((f) => f.code === 'CONTINUED_ITEM')) add(it, 'TRUNCATED', next && next.parentKey === it.parentKey ? 'Ends with a connecting word — may continue in the next row (merge?)' : 'Ends with a connecting word — text looks cut off in the source');
    if (/�/.test(t)) add(it, 'UNREADABLE_GLYPH');

    if (it.kind === 'TOPIC' || it.kind === 'CHAPTER') {
      const parentTitle = it.parentKey ? byKey.get(it.parentKey)?.title ?? '' : '';
      const dupKey = `${it.subjectKey}|${parentTitle.toLowerCase()}|${t.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const first = seen.get(dupKey);
      if (first) {
        add(it, 'POSSIBLE_DUPLICATE', `Same heading as page ${first.sourcePage ?? '?'}`);
        add(first, 'POSSIBLE_DUPLICATE', `Same heading as page ${it.sourcePage ?? '?'}`);
      } else seen.set(dupKey, it);
    }
  }
}
