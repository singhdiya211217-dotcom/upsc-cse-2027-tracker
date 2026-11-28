import { z } from 'zod';

const flag = z.object({
  code: z.enum(['CONTINUED_ITEM', 'PSEUDO_HEADING', 'EMPTY_HEADING', 'TRUNCATED', 'TYPO_CORRECTED', 'POSSIBLE_DUPLICATE', 'PAGE_BREAK', 'UNREADABLE_GLYPH', 'UNEXPECTED_LAYOUT']),
  detail: z.string().optional(),
});

export const importDraftSchema = z.object({
  key: z.string().regex(/^[0-9a-f]{16}$/),
  source: z.enum(['COMPILATION', 'HISTORY_OPTIONAL', 'OFFICIAL']),
  subjectKey: z.string().min(1),
  parentKey: z.string().nullable(),
  kind: z.enum(['CHAPTER', 'TOPIC', 'SUBTOPIC', 'GROUP']),
  title: z.string().min(1).max(1000),
  originalTitle: z.string().nullable(),
  sourceFile: z.string(),
  sourcePage: z.number().int().nullable(),
  sourceRef: z.string(),
  rawText: z.string(),
  order: z.number().int().min(0),
  flags: z.array(flag),
});

/** Validates an import file before it is loaded into staging. */
export const importFileSchema = z
  .object({
    format: z.literal('upsc-syllabus-import'),
    version: z.literal(1),
    source: z.enum(['COMPILATION', 'HISTORY_OPTIONAL', 'OFFICIAL']),
    sourceFile: z.string(),
    generatedAt: z.string(),
    parserVersion: z.string(),
    stats: z.record(z.string(), z.number()),
    items: z.array(importDraftSchema),
  })
  .superRefine((f, ctx) => {
    const keys = new Set<string>();
    for (const it of f.items) {
      if (keys.has(it.key)) ctx.addIssue({ code: 'custom', message: `Duplicate key ${it.key}` });
      keys.add(it.key);
    }
    for (const it of f.items) {
      if (it.parentKey && !keys.has(it.parentKey)) ctx.addIssue({ code: 'custom', message: `Item ${it.key} has unknown parent ${it.parentKey}` });
    }
  });
