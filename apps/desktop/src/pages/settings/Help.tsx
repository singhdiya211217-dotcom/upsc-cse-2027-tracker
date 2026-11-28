import { useMemo, useState, type ReactNode } from 'react';
import { Card, Input, PageHeader } from '../../components/ui';
// D-125: one source — the same Markdown file as docs/USER_GUIDE.md, bundled for offline use.
import guide from '../../../../../docs/USER_GUIDE.md?raw';

interface Section { title: string; lines: string[] }

/** Split the guide into "## " sections (the "# " title line is dropped). */
function sections(md: string): Section[] {
  const out: Section[] = [];
  let cur: Section = { title: 'Introduction', lines: [] };
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    if (raw.startsWith('# ')) continue;
    if (raw.startsWith('## ')) {
      if (cur.lines.some((l) => l.trim())) out.push(cur);
      cur = { title: raw.slice(3).trim(), lines: [] };
    } else cur.lines.push(raw);
  }
  if (cur.lines.some((l) => l.trim())) out.push(cur);
  return out;
}

/** Inline Markdown subset used by the guide: **bold**, *italic*, `code`. */
function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) parts.push(<strong key={i++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) parts.push(<code key={i++} className="rounded bg-surface-2 px-1 text-[0.85em]">{t.slice(1, -1)}</code>);
    else parts.push(<em key={i++}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Block Markdown subset: paragraphs, "- " lists (two-space nesting), "1. " lists. */
function Blocks({ lines }: { lines: string[] }) {
  const out: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (!l.trim()) { i++; continue; }
    const bullet = /^(\s*)- (.*)$/;
    const num = /^\d+\. (.*)$/;
    if (bullet.test(l)) {
      const items: { depth: number; text: string }[] = [];
      while (i < lines.length && bullet.test(lines[i]!)) { const [, sp, t] = lines[i]!.match(bullet)!; items.push({ depth: sp!.length >= 2 ? 1 : 0, text: t! }); i++; }
      out.push(
        <ul key={k++} className="my-2 list-disc space-y-1 pl-5">
          {items.map((it, j) => <li key={j} className={it.depth ? 'ml-5 list-[circle]' : ''}>{inline(it.text)}</li>)}
        </ul>,
      );
    } else if (num.test(l)) {
      const items: string[] = [];
      while (i < lines.length && num.test(lines[i]!)) { items.push(lines[i]!.match(num)![1]!); i++; }
      out.push(<ol key={k++} className="my-2 list-decimal space-y-1 pl-5">{items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>);
    } else {
      const para: string[] = [];
      while (i < lines.length && lines[i]!.trim() && !bullet.test(lines[i]!) && !num.test(lines[i]!)) { para.push(lines[i]!.trim()); i++; }
      out.push(<p key={k++} className="my-2">{inline(para.join(' '))}</p>);
    }
  }
  return <>{out}</>;
}

/** Settings → Help & user guide (D-125). Works offline. */
export function HelpPage() {
  const all = useMemo(() => sections(guide), []);
  const [q, setQ] = useState('');
  const shown = q.trim() ? all.filter((s) => (s.title + '\n' + s.lines.join('\n')).toLowerCase().includes(q.trim().toLowerCase())) : all;
  return (
    <div className="space-y-4">
      <PageHeader title="Help & user guide" subtitle="How each part of the app works. The same guide is in docs\USER_GUIDE.md." />
      <div className="flex flex-wrap items-center gap-3">
        <Input className="w-72" placeholder="Search the guide…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the guide" />
        <span className="text-sm text-ink-muted">{shown.length} of {all.length} sections</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Guide sections" className="hidden lg:block">
          <ul className="sticky top-2 space-y-1 text-sm">
            {shown.map((s) => <li key={s.title}><a className="text-ink-muted hover:text-ink hover:underline" href={`#/settings/help`} onClick={(e) => { e.preventDefault(); document.getElementById(`help-${s.title}`)?.scrollIntoView({ behavior: 'smooth' }); }}>{s.title}</a></li>)}
          </ul>
        </nav>
        <div className="space-y-4">
          {shown.map((s) => (
            <Card key={s.title} id={`help-${s.title}`}>
              <h2 className="font-display text-lg font-semibold">{s.title}</h2>
              <div className="text-sm leading-relaxed"><Blocks lines={s.lines} /></div>
            </Card>
          ))}
          {shown.length === 0 && <p className="text-sm text-ink-muted">Nothing in the guide matches “{q}”.</p>}
        </div>
      </div>
    </div>
  );
}
