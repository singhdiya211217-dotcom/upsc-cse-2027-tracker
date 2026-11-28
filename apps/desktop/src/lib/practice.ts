/** Labels and small helpers for Prelims practice (Phase 6). */
import { roundMarks } from '@upsc/core';

export const SOURCE_LABEL: Record<string, string> = { COACHING: 'Coaching', PYQ: 'UPSC PYQ', BOOK: 'Book', OTHER: 'Other' };
export const TEST_TYPE_LABEL: Record<string, string> = { SECTIONAL: 'Sectional', FULL_GS1: 'Full GS-I', CSAT: 'CSAT', CUSTOM: 'Custom' };
export const DIFFICULTY_LABEL: Record<string, string> = { EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard', none: 'Not set' };
export const MISTAKE_LABEL: Record<string, string> = { DIDNT_KNOW: "Didn't know", CONCEPT_CONFUSION: 'Concept confusion', MISREAD: 'Misread question', SILLY: 'Silly error', BAD_ELIMINATION: 'Bad elimination / guess' };
export const CONFIDENCE_LABEL: Record<string, string> = { SURE: 'Sure', FIFTY_FIFTY: '50-50', GUESS: 'Guess', none: 'Not set' };
export const RESULT_LABEL: Record<string, string> = { CORRECT: 'Correct', INCORRECT: 'Incorrect', SKIPPED: 'Skipped' };
export const OPTIONS = ['A', 'B', 'C', 'D'] as const;

export const fmtMarks = (n: number | null | undefined) => (n === null || n === undefined ? '—' : String(roundMarks(n)));
export const fmtCounts = (c: { correct: number; incorrect: number; skipped: number }) => `${c.correct} ✓ · ${c.incorrect} ✗ · ${c.skipped} –`;
