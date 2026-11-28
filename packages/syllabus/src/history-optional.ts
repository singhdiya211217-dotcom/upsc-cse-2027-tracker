/**
 * Source B parser: upsc-history-optional-syllabus-pdf (NEXT IAS reproduction).
 *
 * Paper (I/II) → numbered unit → subtopics. Run-on lines are split at
 * semicolons (D-014) and at sentence breaks; each subtopic keeps the full
 * original line in rawText. Known misprints are corrected for display with the
 * printed wording kept (D-015).
 */
import { applyCommonFlags, PARSER_VERSION, stableKey } from './common.js';
import type { ExtractedDoc, ImportDraft, ImportFile, SourceLine } from './types.js';

const SOURCE_FILE = 'upsc-history-optional-syllabus-pdf-1737722676876 (1).pdf';
const SUBJECT = 'history-optional';

/** EXTRACTION_REPORT.md typo table. Applied inside phrases. */
export const HISTORY_TYPOS: [RegExp, string][] = [
  [/\bBuddism\b/g, 'Buddhism'],
  [/\bMecedonian\b/g, 'Macedonian'],
  [/\bsungas\b/g, 'Sungas'],
  [/\bBhakit\b/g, 'Bhakti'],
  [/\bChaluky as\b/g, 'Chalukyas'],
  [/\bSkankaracharya\b/g, 'Shankaracharya'],
  [/\bTugluq\b/g, 'Tughluq'],
  [/\bliteraute\b/g, 'literature'],
  [/\bProvincial architectural\b/g, 'Provincial architecture'],
  [/\bcontol\b/g, 'control'],
  [/\bDayanada\b/g, 'Dayananda'],
  [/\bcasuses\b/g, 'causes'],
];

const isNoise = (l: SourceLine) =>
  /nextias|8081300200|youtube\.com/i.test(l.text) || /^HISTORY OPTIONAL SYLLABUS$/i.test(l.text);

/** Split a run-on line into phrases at ";" and at ". " before a capital letter. */
export function splitPhrases(text: string): string[] {
  return text
    .split(/;|\.\s+(?=[A-Z“"])/)
    .map((p) => p.trim().replace(/[.;:,]+$/, '').trim())
    .filter((p) => p.length > 0);
}

const tidy = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/[.;:,]+$/, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function correct(s: string): { title: string; original: string | null } {
  let out = s;
  for (const [re, rep] of HISTORY_TYPOS) out = out.replace(re, rep);
  return { title: out, original: out !== s ? s : null };
}

interface Bullet {
  text: string;
  page: number;
  marker: 'arrow' | 'para' | 'part';
}

export function parseHistoryOptional(doc: ExtractedDoc): ImportFile {
  const items: ImportDraft[] = [];
  let order = 0;
  const seenKeys = new Map<string, number>();

  const add = (d: Omit<ImportDraft, 'key' | 'order' | 'flags' | 'source' | 'sourceFile' | 'subjectKey'>, keyParts: (string | number | null)[]) => {
    const base = keyParts.join('|');
    const n = (seenKeys.get(base) ?? 0) + 1;
    seenKeys.set(base, n);
    const c = correct(d.title);
    const draft: ImportDraft = {
      ...d,
      title: c.title,
      originalTitle: d.originalTitle ?? c.original,
      subjectKey: SUBJECT,
      key: stableKey('B', ...keyParts, n),
      order: order++,
      flags: c.original ? [{ code: 'TYPO_CORRECTED', detail: `Printed as “${c.original}”` }] : [],
      source: 'HISTORY_OPTIONAL',
      sourceFile: SOURCE_FILE,
    };
    items.push(draft);
    return draft;
  };

  let paper: 'I' | 'II' | null = null;
  let paperKey: string | null = null;
  let unit: { key: string; num: number; bullets: Bullet[]; page: number; title: string; titleIsContent: string | null } | null = null;
  const unexpected: SourceLine[] = [];

  const flushUnit = () => {
    if (!unit || !paper) return;
    const u = unit;
    const ref = (extra: string) => `Paper ${paper} · Unit ${u.num}${extra ? ' · ' + extra : ''}`;
    let groupKey: string | null = null;
    // Phrases from a bold run-in title that ends with ";" are content too.
    const contentBullets: Bullet[] = u.titleIsContent ? [{ text: u.titleIsContent, page: u.page, marker: 'para' }, ...u.bullets] : u.bullets;
    for (const [bi, b] of contentBullets.entries()) {
      const raw = b.text.replace(/\s+/g, ' ').trim();
      // A bullet that is only a label ("Literary sources:") groups the bullets after it.
      if (b.marker === 'arrow' && /:$/.test(raw) && !raw.slice(0, -1).includes(':')) {
        const g = add(
          { parentKey: u.key, kind: 'GROUP', title: tidy(raw), originalTitle: null, sourcePage: b.page, sourceRef: ref(`bullet ${bi + 1}`), rawText: raw },
          [paper, u.num, 'g', raw],
        );
        g.flags.push({ code: 'PSEUDO_HEADING', detail: 'Label line — following bullets are grouped under it. Check this matches the source.' });
        groupKey = g.key;
        continue;
      }
      const parent = groupKey ?? u.key;
      // "Label: a; b; c" → label becomes a group of the phrases.
      const labelled = /^([A-Z][^:;]{1,60}):\s+(.+)$/.exec(raw);
      if (labelled && labelled[2]!.includes(';')) {
        const g = add(
          { parentKey: parent, kind: 'GROUP', title: tidy(labelled[1]!), originalTitle: null, sourcePage: b.page, sourceRef: ref(`bullet ${bi + 1}`), rawText: raw },
          [paper, u.num, 'lg', raw],
        );
        g.flags.push({ code: 'PSEUDO_HEADING', detail: 'The phrases after the colon were grouped under this label — check the grouping matches your reading' });
        for (const ph of splitPhrases(labelled[2]!)) {
          add({ parentKey: g.key, kind: 'SUBTOPIC', title: tidy(ph), originalTitle: null, sourcePage: b.page, sourceRef: ref(`bullet ${bi + 1}`), rawText: raw }, [paper, u.num, 's', ph]);
        }
        continue;
      }
      const partMatch = /^\(([a-z]|[ivx]+)\)\s*(.*)$/.exec(raw);
      const body = partMatch ? partMatch[2]! : raw;
      const label = partMatch ? `part (${partMatch[1]})` : `bullet ${bi + 1}`;
      for (const ph of splitPhrases(body)) {
        add({ parentKey: parent, kind: 'SUBTOPIC', title: tidy(ph), originalTitle: null, sourcePage: b.page, sourceRef: ref(label), rawText: raw }, [paper, u.num, 's', ph]);
      }
    }
    unit = null;
  };

  for (const line of doc.lines) {
    if (isNoise(line)) continue;
    const paperMatch = /^PAPER\s*[–-]\s*(II|I)$/i.exec(line.text);
    if (paperMatch) {
      flushUnit();
      paper = paperMatch[1]!.toUpperCase() as 'I' | 'II';
      paperKey = add(
        { parentKey: null, kind: 'CHAPTER', title: `Paper ${paper}`, originalTitle: line.text, sourcePage: line.page, sourceRef: `Paper ${paper}`, rawText: line.text },
        ['paper', paper],
      ).key;
      continue;
    }
    if (!paper || !paperKey) {
      unexpected.push(line);
      continue;
    }
    const unitMatch = line.x < 60 ? /^(\d{1,2})\.\s*(.+)$/.exec(line.text) : null;
    if (unitMatch) {
      flushUnit();
      const num = Number(unitMatch[1]);
      // Bold prefix = unit title; any regular text after it starts the paragraph.
      const boldText = line.segments.filter((s) => s.bold).map((s) => s.text).join('').trim().replace(/^\d{1,2}\.\s*/, '');
      const rest = line.segments.filter((s) => !s.bold).map((s) => s.text).join('').trim();
      const titleRaw = boldText || unitMatch[2]!;
      const titleIsContent = /;\s*$/.test(titleRaw) ? titleRaw : null;
      const uDraft = add(
        { parentKey: paperKey, kind: 'TOPIC', title: tidy(titleRaw), originalTitle: null, sourcePage: line.page, sourceRef: `Paper ${paper} · Unit ${num}`, rawText: line.text },
        [paper, 'unit', num],
      );
      unit = { key: uDraft.key, num, bullets: [], page: line.page, title: uDraft.title, titleIsContent };
      if (rest) unit.bullets.push({ text: rest, page: line.page, marker: 'para' });
      continue;
    }
    if (!unit) {
      unexpected.push(line);
      continue;
    }
    if (line.marker === 'arrow') {
      // The PDF sometimes starts a wrapped line with its own arrow ("…; Concept of" / "Dharma; Edicts; …").
      // A bullet that has not ended its sentence ('.' or a ':' label) continues on the next arrow line.
      const prevB = unit.bullets.at(-1);
      if (prevB && prevB.marker === 'arrow' && !/[.:]$/.test(prevB.text.trim())) {
        prevB.text += ' ' + line.text;
        continue;
      }
      unit.bullets.push({ text: line.text, page: line.page, marker: 'arrow' });
      continue;
    }
    if (/^\(([a-z]|[ivx]+)\)\s/.test(line.text)) {
      unit.bullets.push({ text: line.text, page: line.page, marker: 'part' });
      continue;
    }
    // Continuation of the previous bullet/paragraph (or the first paragraph line).
    const lastB = unit.bullets.at(-1);
    if (lastB) lastB.text += ' ' + line.text;
    else unit.bullets.push({ text: line.text, page: line.page, marker: 'para' });
  }
  flushUnit();

  const headingKeys = new Set(items.filter((i) => i.kind !== 'SUBTOPIC').map((i) => i.key));
  applyCommonFlags(items, headingKeys);
  const units = items.filter((i) => i.kind === 'TOPIC');
  const stats: Record<string, number> = {
    items: items.length,
    paper1Units: units.filter((u) => u.sourceRef.startsWith('Paper I ·')).length,
    paper2Units: units.filter((u) => u.sourceRef.startsWith('Paper II ·')).length,
    groups: items.filter((i) => i.kind === 'GROUP').length,
    subtopics: items.filter((i) => i.kind === 'SUBTOPIC').length,
    typoCorrections: items.filter((i) => i.flags.some((f) => f.code === 'TYPO_CORRECTED')).length,
    flagged: items.filter((i) => i.flags.length).length,
  };
  if (unexpected.length) throw new Error(`Unrecognised lines: ${unexpected.map((l) => `p${l.page} "${l.text}"`).join('; ')}`);
  return { format: 'upsc-syllabus-import', version: 1, source: 'HISTORY_OPTIONAL', sourceFile: SOURCE_FILE, generatedAt: new Date().toISOString(), parserVersion: PARSER_VERSION, stats, items };
}
