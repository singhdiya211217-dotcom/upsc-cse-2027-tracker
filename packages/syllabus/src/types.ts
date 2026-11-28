/** One reconstructed line of text from a PDF page. */
export interface SourceLine {
  page: number;
  /** 0 = left/only column, 1 = right column */
  col: number;
  /** PDF user-space coordinates (origin bottom-left) */
  x: number;
  y: number;
  /** Largest glyph height on the line — separates titles/labels from body text */
  size: number;
  bold: boolean;
  text: string;
  /** Bold/regular runs of `text` */
  segments: { text: string; bold: boolean }[];
  /** Leading bullet glyph, removed from `text` */
  marker: 'section' | 'item' | 'arrow' | null;
}

export interface ExtractedDoc {
  file: string;
  pages: number;
  lines: SourceLine[];
  /** Glyphs that could not be decoded (kept as U+FFFD in text) */
  unreadableGlyphs: { page: number; width: number }[];
}

export type ImportSource = 'COMPILATION' | 'HISTORY_OPTIONAL' | 'OFFICIAL';

export type ItemKind = 'CHAPTER' | 'TOPIC' | 'SUBTOPIC' | 'GROUP';

export type FlagCode =
  | 'CONTINUED_ITEM' // ends with a comma/conjunction — probably continues in the next row
  | 'PSEUDO_HEADING' // a heading that is really a label ("Types", "Erosional Landforms:")
  | 'EMPTY_HEADING' // heading with no children
  | 'TRUNCATED' // text visibly cut off in the source
  | 'TYPO_CORRECTED' // display title differs from the printed wording
  | 'POSSIBLE_DUPLICATE' // same title elsewhere in the same subject
  | 'PAGE_BREAK' // first item on a page continues a heading from the previous page
  | 'UNREADABLE_GLYPH' // a character could not be decoded
  | 'UNEXPECTED_LAYOUT'; // line did not match any known pattern

export interface ImportDraft {
  /** Stable key: same input → same key, so re-parsing keeps your decisions */
  key: string;
  source: ImportSource;
  /** Subject key from the structural seed */
  subjectKey: string;
  parentKey: string | null;
  kind: ItemKind;
  title: string;
  /** Wording exactly as printed (only when it differs from title) */
  originalTitle: string | null;
  sourceFile: string;
  sourcePage: number | null;
  /** Human-readable trail, e.g. "Paper I · Unit 9 · original line" */
  sourceRef: string;
  /** The raw source line(s) this item came from */
  rawText: string;
  order: number;
  flags: { code: FlagCode; detail?: string }[];
}

export interface ImportFile {
  format: 'upsc-syllabus-import';
  version: 1;
  source: ImportSource;
  sourceFile: string;
  generatedAt: string;
  parserVersion: string;
  stats: Record<string, number>;
  items: ImportDraft[];
}
