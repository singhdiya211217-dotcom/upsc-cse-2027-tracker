/**
 * Official layer (DECISIONS D-034): from the UPSC CSE 2026 notification, take
 * ONLY the CSAT syllabus, the Essay paper description and the GS-IV
 * "Case Studies" line. Everything is labelled to re-verify against the CSE 2027
 * notification. The text is located by anchors, never retyped.
 */
import { applyCommonFlags, PARSER_VERSION, stableKey } from './common.js';
import type { ExtractedDoc, ImportDraft, ImportFile, SourceLine } from './types.js';

export const OFFICIAL_URL = 'https://www.upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf';
const SOURCE_FILE = 'Civil-Services-Preliminary-Examination-2026-Notice-E.pdf';
const LABEL = 'Official CSE 2026 notification — re-verify against the CSE 2027 notification';

const GAP_LABEL = 'GS topic missing from the compilation; wording from a third-party copy — verify on upsc.gov.in';
export const OFFICIAL_GAPS: [subjectKey: string, paper: string, title: string][] = [
  ['international-relations', 'Prelims GS Paper I', 'Current events of national and international importance'],
  ['international-relations', 'Mains GS-II', "Effect of policies and politics of developed and developing countries on India's interests"],
  ['history', 'Mains GS-I', 'World History: Industrial Revolution'],
  ['economy', 'Mains GS-III', 'e-Technology in the aid of farmers'],
  ['science-tech', 'Mains GS-III', 'Achievements of Indians in science and technology; indigenisation and development of new technology'],
  ['science-tech', 'Mains GS-III', 'Awareness in the fields of IT, computers and robotics'],
  ['internal-security', 'Mains GS-III', 'Role of external state and non-state actors in internal security challenges'],
];

/** Lines strictly between the first line matching `start` and the next matching `end`. */
function between(lines: SourceLine[], start: RegExp, end: RegExp): SourceLine[] {
  const i = lines.findIndex((l) => start.test(l.text));
  if (i < 0) throw new Error(`Official notice: anchor not found: ${start}`);
  const rest = lines.slice(i + 1);
  const j = rest.findIndex((l) => end.test(l.text));
  if (j < 0) throw new Error(`Official notice: end anchor not found: ${end}`);
  return rest.slice(0, j);
}

/** Join arrow bullets with their continuation lines. */
function bullets(lines: SourceLine[]): { text: string; page: number }[] {
  const out: { text: string; page: number }[] = [];
  for (const l of lines) {
    if (l.marker === 'arrow' || !out.length) out.push({ text: l.text, page: l.page });
    else out[out.length - 1]!.text += ' ' + l.text;
  }
  return out.map((b) => ({ ...b, text: b.text.replace(/\s+/g, ' ').trim() }));
}

const tidy = (s: string) => s.trim().replace(/[;.]+$/, '').trim();

export function parseOfficial(doc: ExtractedDoc): ImportFile {
  const items: ImportDraft[] = [];
  let order = 0;
  const add = (d: Omit<ImportDraft, 'key' | 'order' | 'flags' | 'source' | 'sourceFile'>) => {
    const draft: ImportDraft = { ...d, key: stableKey('O', d.subjectKey, d.parentKey, d.rawText, d.title), order: order++, flags: [], source: 'OFFICIAL', sourceFile: SOURCE_FILE };
    items.push(draft);
    return draft;
  };

  // ── CSAT: Prelims Paper II ───────────────────────────────
  const csatLines = between(doc.lines, /^Paper II-\(200 marks\) Duration: Two hours/, /^Note 1:/);
  for (const b of bullets(csatLines)) {
    // The last bullet holds two topics: "Basic numeracy (…), Data interpretation (…)".
    const parts = b.text.split(/,\s+(?=Data interpretation)/);
    for (const p of parts) {
      add({ subjectKey: 'csat', parentKey: null, kind: 'CHAPTER', title: tidy(p), originalTitle: null, sourcePage: b.page, sourceRef: `Prelims Paper II (CSAT) · ${LABEL}`, rawText: b.text });
    }
  }

  // ── Essay: Mains Paper I description ─────────────────────
  const essayLines = between(doc.lines, /^PAPER-I$/, /^PAPER-II$/);
  const essayText = essayLines.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
  if (!/^Essay:/.test(essayText)) throw new Error('Official notice: Essay paragraph not found where expected');
  add({
    subjectKey: 'essay',
    parentKey: null,
    kind: 'CHAPTER',
    title: 'Essays on multiple topics',
    originalTitle: null,
    sourcePage: essayLines[0]!.page,
    sourceRef: `Mains Paper I (Essay) · ${LABEL}`,
    rawText: essayText,
  });

  // ── GS-IV: Case studies line ─────────────────────────────
  const caseLine = doc.lines.find((l) => /^Case Studies on above issues/.test(l.text));
  if (!caseLine) throw new Error('Official notice: GS-IV case studies line not found');
  add({
    subjectKey: 'ethics',
    parentKey: null,
    kind: 'CHAPTER',
    title: 'Case Studies on above issues',
    originalTitle: null,
    sourcePage: caseLine.page,
    sourceRef: `Mains Paper V (GS-IV) · ${LABEL}`,
    rawText: caseLine.text,
  });

  // ── GS topics the compilation leaves out ─────────────────
  for (const [subjectKey, paper, title] of OFFICIAL_GAPS) {
    add({ subjectKey, parentKey: null, kind: 'CHAPTER', title, originalTitle: null, sourcePage: null, sourceRef: `${paper} · ${GAP_LABEL}`, rawText: title });
  }

  applyCommonFlags(items, new Set());
  const stats = {
    items: items.length,
    csat: items.filter((i) => i.subjectKey === 'csat').length,
    essay: items.filter((i) => i.subjectKey === 'essay').length,
    gs4CaseStudies: items.filter((i) => i.subjectKey === 'ethics').length,
  };
  return { format: 'upsc-syllabus-import', version: 1, source: 'OFFICIAL', sourceFile: SOURCE_FILE, generatedAt: new Date().toISOString(), parserVersion: PARSER_VERSION, stats, items };
}
