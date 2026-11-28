/**
 * Position-aware PDF text extraction (Node only), built on pdf.js.
 *
 * - Lines are rebuilt from glyph positions; two-column pages are read left
 *   column first, then right.
 * - Source A's fonts leave ligature glyphs without a Unicode mapping. pdf.js
 *   reports them as U+0000 but keeps each glyph's advance width, and every
 *   ligature has a distinct width. They are decoded from LIGATURE_BY_WIDTH;
 *   an unknown width becomes U+FFFD and is reported, never guessed.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import type { ExtractedDoc, SourceLine } from './types.js';

/** Glyph advance width (font units) → text. Verified against Phase 0 glyph codes. */
export const LIGATURE_BY_WIDTH: Record<number, string> = {
  557: 'ti', // Calibri
  586: 'ti', // Calibri Bold
  634: 'tt',
  656: 'tt', // bold
  616: 'ft',
  636: 'ft', // bold
  856: 'tti',
  612: 'tf',
  750: '•', // section bullet glyph
};

interface RawItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  font: string;
}

async function loadPdfjs() {
  const require = createRequire(import.meta.url);
  const path = require.resolve('pdfjs-dist/legacy/build/pdf.mjs');
  return (await import(pathToFileURL(path).href)) as typeof import('pdfjs-dist');
}

const isBoldFont = (fontName: string) => /bold|semibold|black|heavy/i.test(fontName);

/** Runs of bold / regular text within one line (marker removed), used to split "title; body" lines. */
function mergeSegments(grp: RawItem[], markerLen: number): { text: string; bold: boolean }[] {
  const segs: { text: string; bold: boolean }[] = [];
  let lastEnd = -Infinity;
  let full = '';
  for (const g of grp) {
    const gap = full && g.x - lastEnd > 1.5 && !full.endsWith(' ') && !g.str.startsWith(' ') ? ' ' : '';
    const bold = isBoldFont(g.font);
    const last = segs.at(-1);
    if (last && (last.bold === bold || !g.str.trim())) last.text += gap + g.str;
    else segs.push({ text: gap + g.str, bold });
    full += gap + g.str;
    lastEnd = g.x + g.w;
  }
  // Drop the bullet marker characters from the front.
  let toDrop = markerLen;
  while (toDrop > 0 && segs.length) {
    const s = segs[0]!;
    const t = s.text.trimStart();
    if (t.length <= toDrop) {
      toDrop -= t.length;
      segs.shift();
    } else {
      s.text = t.slice(toDrop);
      toDrop = 0;
    }
  }
  return segs.map((s) => ({ text: s.text.replace(/\s+/g, ' '), bold: s.bold })).filter((s) => s.text.trim());
}

/** Body text is ~11–12 pt; section titles 18–26 pt; page numbers are bare digits. */
export const TITLE_MIN_SIZE = 16;
const isTitle = (l: SourceLine) => l.size >= TITLE_MIN_SIZE && !/^\d{1,3}$/.test(l.text);

/**
 * Reading order for one page. Full-width titles can sit mid-page, so the page
 * is cut into horizontal bands at each title; within a band the left column is
 * read before the right. Title fragments split across columns are merged.
 */
export function orderPage(pageLines: SourceLine[]): SourceLine[] {
  const titles = pageLines.filter(isTitle).sort((a, b) => b.y - a.y || a.x - b.x);
  const merged: SourceLine[] = [];
  for (const t of titles) {
    const prev = merged.at(-1);
    if (prev && Math.abs(prev.y - t.y) < 8) {
      prev.text = `${prev.text} ${t.text}`;
      prev.segments = [...prev.segments, ...t.segments];
    } else merged.push({ ...t, col: 0 });
  }
  const body = pageLines.filter((l) => !isTitle(l));
  const band = (y: number) => merged.filter((t) => t.y >= y - 0.5).length;
  const all = [...merged.map((t) => ({ l: t, b: band(t.y), title: 0 })), ...body.map((l) => ({ l, b: band(l.y), title: 1 }))];
  all.sort((a, c) => a.b - c.b || a.title - c.title || a.l.col - c.l.col || c.l.y - a.l.y || a.l.x - c.l.x);
  return all.map((e) => e.l);
}

export async function extractPdf(path: string, opts: { twoColumn: boolean }): Promise<ExtractedDoc> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(readFileSync(path));
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
  const lines: SourceLine[] = [];
  const unreadableGlyphs: ExtractedDoc['unreadableGlyphs'] = [];

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const width = page.getViewport({ scale: 1 }).width;

    // Widths of unmapped glyphs, in content-stream order.
    const ops = await page.getOperatorList();
    const unmapped: number[] = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      if (ops.fnArray[i] !== pdfjs.OPS.showText) continue;
      for (const g of ops.argsArray[i][0] as unknown[]) {
        if (g && typeof g === 'object' && (g as { unicode?: string }).unicode === '\u0000') unmapped.push((g as { width: number }).width);
      }
    }

    const tc = await page.getTextContent();
    const fontNames = new Map<string, string>();
    // pdf.js exposes the real font name through commonObjs once the page is parsed
    for (const id of Object.keys(tc.styles)) {
      try {
        const f = page.commonObjs.get(id) as { name?: string } | undefined;
        if (f?.name) fontNames.set(id, f.name);
      } catch {
        /* not resolved */
      }
    }

    let k = 0;
    const items: RawItem[] = [];
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      let s = '';
      for (const ch of it.str) {
        if (ch === '\u0000') {
          const w = unmapped[k++];
          const dec = w !== undefined ? LIGATURE_BY_WIDTH[w] : undefined;
          if (dec) s += dec;
          else {
            s += '�';
            unreadableGlyphs.push({ page: p, width: w ?? -1 });
          }
        } else s += ch;
      }
      if (s === '' ) continue;
      items.push({ str: s, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height, font: fontNames.get(it.fontName) ?? it.fontName });
    }
    if (k !== unmapped.length) throw new Error(`Page ${p}: ligature alignment mismatch (${k} vs ${unmapped.length})`);

    // Group into lines per column.
    const groups = new Map<string, RawItem[]>();
    for (const it of items) {
      const col = opts.twoColumn && it.x >= width / 2 - 10 ? 1 : 0;
      const yKey = Math.round(it.y / 2) * 2; // tolerate sub-point jitter
      const key = `${col}|${yKey}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(it);
    }
    const pageLines: SourceLine[] = [];
    for (const [key, grp] of groups) {
      const [colStr] = key.split('|');
      grp.sort((a, b) => a.x - b.x);
      let text = '';
      let lastEnd = -Infinity;
      for (const g of grp) {
        // Insert a space only where there is a visible gap and none is present.
        if (text && g.x - lastEnd > 1.5 && !text.endsWith(' ') && !g.str.startsWith(' ')) text += ' ';
        text += g.str;
        lastEnd = g.x + g.w;
      }
      const raw = text.replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      let marker: SourceLine['marker'] = null;
      let body = raw;
      const m = /^(•|o|➢||)\s+(.*)$/u.exec(raw);
      if (m) {
        marker = m[1] === '•' ? 'section' : m[1] === 'o' ? 'item' : 'arrow';
        body = m[2]!;
      }
      const first = grp.find((g) => g.str.trim()) ?? grp[0]!;
      pageLines.push({
        page: p,
        col: Number(colStr),
        x: Math.round(first.x * 10) / 10,
        y: Math.round(first.y * 10) / 10,
        size: Math.round(Math.max(...grp.map((g) => g.h)) * 10) / 10,
        bold: grp.some((g) => g.str.trim() && isBoldFont(g.font)),
        segments: mergeSegments(grp, m ? m[1]!.length : 0),
        text: body,
        marker,
      });
    }
    lines.push(...orderPage(pageLines));
  }
  return { file: path.split(/[\\/]/).pop()!, pages: doc.numPages, lines, unreadableGlyphs };
}
