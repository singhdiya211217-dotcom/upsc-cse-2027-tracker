/**
 * Source A parser: SYLLABUS-COMPILATION-book-complete.pdf.
 *
 * Structure in the PDF:  big title (20 pt) → "•" section heading → "o" items,
 * with indented continuation lines. Titles decide subject and chapter
 * (DECISIONS D-010, D-033). Pages 1 and 65 are excluded (D-023).
 */
import { applyCommonFlags, PARSER_VERSION, stableKey, titleCaseIfShouting } from './common.js';
import { TITLE_MIN_SIZE } from './extract.js';
import type { ExtractedDoc, ImportDraft, ImportFile, SourceLine } from './types.js';

export const EXCLUDED_PAGES = new Set([1, 65]);

/**
 * Big titles → subject (+ chapter). `chapter: null` = umbrella title that only
 * switches the subject; the next title supplies the chapter.
 * `single: true` = the subject has only this section, so headings become
 * chapters directly (D-033).
 */
const TITLE_MAP: Record<string, { subject: string; chapter: string | null; single?: boolean; original?: string }> = {
  'ANCIENT HISTORY': { subject: 'history', chapter: 'Ancient History' },
  'MEDIEVAL HISTORY': { subject: 'history', chapter: 'Medieval History' },
  'MODERN HISTORY': { subject: 'history', chapter: 'Modern History' },
  'POST INDEPENENCE CONSOLIDATION': { subject: 'history', chapter: 'Post-Independence Consolidation', original: 'POST INDEPENENCE CONSOLIDATION' },
  'WORLD HISTORY': { subject: 'history', chapter: 'World History' },
  'INDIAN CULTURE': { subject: 'indian-culture', chapter: null, single: true },
  GEOGRAPHY: { subject: 'geography', chapter: null },
  'PHYSICAL GEOGRAPHY': { subject: 'geography', chapter: 'Physical Geography' },
  'PHYSICAL GEOGRAPHY OF INDIA': { subject: 'geography', chapter: 'Physical Geography of India' },
  'HUMAN GEOGRAPHY': { subject: 'geography', chapter: 'Human Geography' },
  'ECONOMIC GEOGRAPHY OF INDIA': { subject: 'geography', chapter: 'Economic Geography of India' },
  'INDIAN SOCIETY': { subject: 'indian-society', chapter: null, single: true },
  'INDIAN POLITY': { subject: 'polity', chapter: null, single: true },
  'GOVERNANCE AND SOCIAL JUSTICE': { subject: 'governance-social-justice', chapter: null },
  GOVERNANCE: { subject: 'governance-social-justice', chapter: 'Governance' },
  'SOCIAL JUSTICE': { subject: 'governance-social-justice', chapter: 'Social Justice' },
  'INTERNATIONAL RELATIONS': { subject: 'international-relations', chapter: null, single: true },
  'INDIAN ECONOMY': { subject: 'economy', chapter: 'Indian Economy' },
  'AGRICULTURE IN INDIA': { subject: 'economy', chapter: 'Agriculture in India' },
  'INDUSTRIAL SECTOR': { subject: 'economy', chapter: 'Industrial Sector' },
  'INFRASTRUCTURE IN INDIA': { subject: 'economy', chapter: 'Infrastructure in India' },
  'SCIENCE AND TECHNOLOGY': { subject: 'science-tech', chapter: null },
  BIOLOGY: { subject: 'science-tech', chapter: 'Biology' },
  CHEMISTRY: { subject: 'science-tech', chapter: 'Chemistry' },
  PHYSICS: { subject: 'science-tech', chapter: 'Physics' },
  BIOTECHNOLOGY: { subject: 'science-tech', chapter: 'Biotechnology' },
  'HUMAN HEALTH AND DISEASES': { subject: 'science-tech', chapter: 'Human Health and Diseases' },
  'SPACE SECTOR': { subject: 'science-tech', chapter: 'Space Sector' },
  DEFENCE: { subject: 'science-tech', chapter: 'Defence' },
  'NUCLEAR ENERGY IN INDIA': { subject: 'science-tech', chapter: 'Nuclear Energy in India' },
  'NANO TECHNOLOGIES IN INDIA': { subject: 'science-tech', chapter: 'Nano Technologies in India' },
  'INTELLECTUAL PROPERTY RIGHTS': { subject: 'science-tech', chapter: 'Intellectual Property Rights' },
  'ENVIRONMENT AND ECOLOGY': { subject: 'environment-ecology', chapter: null, single: true },
  'INTERNAL SECURITY': { subject: 'internal-security', chapter: null, single: true },
  'DISASTER MANAGEMENT': { subject: 'disaster-management', chapter: null, single: true },
  'ETHICS INTEGRITY AND APTITUDE': { subject: 'ethics', chapter: null, single: true },
};

/** Obvious misprints in the compilation, corrected for display (original kept, D-015). */
const TYPO_FIXES: Record<string, string> = {
  'Ashoka’a Dhamma': 'Ashoka’s Dhamma',
  'theLater Vedic phases': 'the Later Vedic phases',
};

const SOURCE_FILE = 'SYLLABUS-COMPILATION-book-complete.pdf';

export function parseCompilation(doc: ExtractedDoc): ImportFile {
  const items: ImportDraft[] = [];
  let subject: string | null = null;
  let chapterKey: string | null = null; // container for headings (null for single-section subjects)
  let headingKey: string | null = null;
  let headingX = 0;
  let last: { draft: ImportDraft; x: number; col: number; marker: SourceLine['marker'] } | null = null;
  let lastPage = 0;
  const unexpected: SourceLine[] = [];
  const occurrences = new Map<string, number>();
  let order = 0;
  const headingKeys = new Set<string>();
  let emptyBullets = 0;

  const push = (d: Omit<ImportDraft, 'key' | 'order' | 'flags' | 'source' | 'sourceFile'>, keyParts: (string | number | null)[]) => {
    const base = keyParts.join('|');
    const n = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, n);
    const draft: ImportDraft = { ...d, key: stableKey('A', ...keyParts, n), order: order++, flags: [], source: 'COMPILATION', sourceFile: SOURCE_FILE };
    const fixed = TYPO_FIXES[draft.title];
    if (fixed) {
      draft.originalTitle = draft.originalTitle ?? draft.title;
      draft.title = fixed;
      draft.flags.push({ code: 'TYPO_CORRECTED', detail: `Printed as “${draft.originalTitle}”` });
    }
    items.push(draft);
    return draft;
  };

  /** Join a continuation line onto an existing row, keeping the printed wording. */
  const appendTo = (draft: ImportDraft, text: string) => {
    const joiner = /[-–/(]$/.test(draft.rawText) ? '' : ' ';
    draft.rawText += joiner + text;
    const combined = draft.rawText;
    const title = titleCaseIfShouting(combined);
    draft.title = TYPO_FIXES[combined] ?? title;
    draft.originalTitle = draft.title !== combined ? combined : null;
    if (TYPO_FIXES[combined]) draft.flags.push({ code: 'TYPO_CORRECTED', detail: `Printed as “${combined}”` });
  };

  const chapterTitleOf = (key: string | null) => (key ? items.find((i) => i.key === key)?.title ?? '' : '');

  for (const line of doc.lines) {
    if (EXCLUDED_PAGES.has(line.page)) continue;
    if (/^\d{1,3}$/.test(line.text) && line.size >= 20) continue; // page number

    // ── Titles ───────────────────────────────────────────────
    if (line.size >= TITLE_MIN_SIZE) {
      const norm = line.text.toUpperCase().replace(/\s+/g, ' ').trim();
      const mapped = TITLE_MAP[norm];
      if (!mapped) {
        unexpected.push(line);
        continue;
      }
      subject = mapped.subject;
      headingKey = null;
      last = null;
      if (mapped.chapter) {
        chapterKey = push(
          {
            subjectKey: subject,
            parentKey: null,
            kind: 'CHAPTER',
            title: mapped.chapter,
            originalTitle: (mapped.original ?? line.text) !== mapped.chapter ? (mapped.original ?? line.text) : null,
            sourcePage: line.page,
            sourceRef: `Page ${line.page} · section title`,
            rawText: line.text,
          },
          [subject, 'chapter', norm],
        ).key;
        if (mapped.original) {
          const c = items.at(-1)!;
          c.flags.push({ code: 'TYPO_CORRECTED', detail: `Printed as “${mapped.original}”` });
        }
      } else chapterKey = null;
      continue;
    }
    if (!subject) {
      unexpected.push(line);
      continue;
    }

    let text = line.text.replace(/\s*•\s*$/, '').trim(); // stray trailing bullet glyphs
    if (!text) continue;
    if (text === 'o' && !line.marker) {
      emptyBullets++; // a bullet with no text in the source
      continue;
    }
    // Short list entries printed with a trailing comma ("Barchans,") are separate items.
    if (line.marker && /,$/.test(text) && text.split(/\s+/).length <= 3) text = text.replace(/,$/, '');

    // A bold line with no bullet is a heading too (e.g. p39, p43), unless it
    // continues the bold heading just above it.
    const boldUnmarked = !line.marker && line.bold;
    if (boldUnmarked && last && line.page === lastPage && line.col === last.col) {
      const indented = line.x > last.x + 4;
      const alignedUnderHeading = last.marker === 'section' && Math.abs(line.x - last.x) < 3;
      const openParen = (last.draft.rawText.match(/\(/g) ?? []).length > (last.draft.rawText.match(/\)/g) ?? []).length;
      if (indented || alignedUnderHeading || openParen || /^[a-z)]/.test(text)) {
        appendTo(last.draft, text);
        continue;
      }
    }

    // ── Section heading ("•") ────────────────────────────────
    if (line.marker === 'section' || boldUnmarked) {
      const title = titleCaseIfShouting(text);
      const d = push(
        {
          subjectKey: subject,
          parentKey: chapterKey,
          kind: chapterKey ? 'TOPIC' : 'CHAPTER',
          title,
          originalTitle: title !== text ? text : null,
          sourcePage: line.page,
          sourceRef: `Page ${line.page} · ${chapterTitleOf(chapterKey) || subject} · heading`,
          rawText: text,
        },
        [subject, chapterKey, 'h', text],
      );
      headingKey = d.key;
      headingKeys.add(d.key);
      headingX = line.x;
      last = { draft: d, x: line.x, col: line.col, marker: 'section' };
      lastPage = line.page;
      continue;
    }

    // ── Item ("o") ───────────────────────────────────────────
    if (line.marker === 'item') {
      const parent = headingKey ?? chapterKey;
      const title = titleCaseIfShouting(text);
      const d = push(
        {
          subjectKey: subject,
          parentKey: parent,
          kind: headingKey ? (chapterKey ? 'SUBTOPIC' : 'TOPIC') : chapterKey ? 'TOPIC' : 'CHAPTER',
          title,
          originalTitle: title !== text ? text : null,
          sourcePage: line.page,
          sourceRef: `Page ${line.page} · ${headingKey ? items.find((i) => i.key === headingKey)!.title : chapterTitleOf(chapterKey) || subject}`,
          rawText: text,
        },
        [subject, parent, 'i', text],
      );
      if (line.page !== lastPage && headingKey) {
        const parentDraft = items.find((i) => i.key === headingKey)!;
        if (parentDraft.sourcePage !== line.page) d.flags.push({ code: 'PAGE_BREAK', detail: `Continues “${parentDraft.title}” from page ${parentDraft.sourcePage}` });
      }
      last = { draft: d, x: line.x, col: line.col, marker: 'item' };
      lastPage = line.page;
      continue;
    }

    // ── Unmarked line: continuation of the previous row ──────
    const openBracket = last ? (last.draft.rawText.match(/\(/g) ?? []).length > (last.draft.rawText.match(/\)/g) ?? []).length : false;
    const sameBlock = last && line.page === lastPage && line.col === last.col;
    const boldHeadingContinues = last?.marker === 'section' && line.bold && Math.abs(line.x - last.x) < 3;
    if (last && sameBlock && (boldHeadingContinues || line.x > last.x + 4 || (line.x >= last.x - 2 && (openBracket || /^[a-z)]/.test(text))))) {
      appendTo(last.draft, text);
      continue;
    }
    // Unmarked, not indented: keep it (never drop text) but flag it.
    const parent = headingKey ?? chapterKey;
    const d = push(
      {
        subjectKey: subject,
        parentKey: parent,
        kind: headingKey ? 'SUBTOPIC' : 'TOPIC',
        title: titleCaseIfShouting(text),
        originalTitle: titleCaseIfShouting(text) !== text ? text : null,
        sourcePage: line.page,
        sourceRef: `Page ${line.page} · unmarked line`,
        rawText: text,
      },
      [subject, parent, 'u', text],
    );
    d.flags.push({ code: 'UNEXPECTED_LAYOUT', detail: 'Line has no bullet — check its level' });
    last = { draft: d, x: line.x, col: line.col, marker: null };
    lastPage = line.page;
    void headingX;
  }

  // Pseudo-headings: labels such as "Types" or "Erosional Landforms:".
  for (const it of items) {
    if (it.kind === 'CHAPTER' && !it.parentKey && it.sourceRef.endsWith('section title')) continue;
    if (/:\s*$/.test(it.title) || /^(types|theories|factors|causes|effects|features|structure|introduction|objectives|appointment|waves|currents|caves|plateaus)$/i.test(it.title.replace(/:$/, '').trim())) {
      it.flags.push({ code: 'PSEUDO_HEADING', detail: 'Looks like a label rather than a topic — check its level' });
    }
  }
  for (const it of items) if (it.kind === 'CHAPTER' && it.sourceRef.endsWith('section title')) headingKeys.add(it.key);
  applyCommonFlags(items, headingKeys);

  const stats: Record<string, number> = {
    items: items.length,
    chapters: items.filter((i) => i.kind === 'CHAPTER').length,
    topics: items.filter((i) => i.kind === 'TOPIC').length,
    subtopics: items.filter((i) => i.kind === 'SUBTOPIC').length,
    flagged: items.filter((i) => i.flags.length).length,
    unreadableGlyphs: doc.unreadableGlyphs.length,
    unexpectedTitleLines: unexpected.length,
    emptyBulletsSkipped: emptyBullets,
  };
  if (unexpected.length) {
    throw new Error(`Unrecognised title/orphan lines: ${unexpected.map((l) => `p${l.page} "${l.text}"`).join('; ')}`);
  }
  return { format: 'upsc-syllabus-import', version: 1, source: 'COMPILATION', sourceFile: SOURCE_FILE, generatedAt: new Date().toISOString(), parserVersion: PARSER_VERSION, stats, items };
}
