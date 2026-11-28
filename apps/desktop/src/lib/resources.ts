export const RESOURCE_TYPES = ['STANDARD_BOOK', 'PDF', 'COACHING_NOTES', 'NEWSPAPER', 'MAGAZINE', 'MCQ_MATERIAL', 'MAINS_MATERIAL', 'REVISION_MATERIAL', 'MOCK_TESTS', 'FLASHCARDS', 'SELF_NOTES', 'VIDEO_LECTURES'] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const TYPE_LABEL: Record<ResourceType, string> = {
  STANDARD_BOOK: 'Standard book',
  PDF: 'PDF',
  COACHING_NOTES: 'Coaching notes',
  NEWSPAPER: 'Newspaper',
  MAGAZINE: 'Current affairs magazine',
  MCQ_MATERIAL: 'MCQ practice material',
  MAINS_MATERIAL: 'Mains answer-writing material',
  REVISION_MATERIAL: 'Revision material',
  MOCK_TESTS: 'Mock tests',
  FLASHCARDS: 'Flashcards',
  SELF_NOTES: 'Self-made notes',
  VIDEO_LECTURES: 'Video lectures',
};

export const RES_STATUS_LABEL: Record<string, string> = { NOT_STARTED: 'Not started', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', PAUSED: 'Paused', DROPPED: 'Dropped' };
export const RES_STATUS_TONE: Record<string, 'muted' | 'accent' | 'success' | 'warning'> = { NOT_STARTED: 'muted', IN_PROGRESS: 'accent', COMPLETED: 'success', PAUSED: 'warning', DROPPED: 'muted' };

export const UNIT_LABEL: Record<string, { one: string; many: string }> = {
  CHAPTER: { one: 'chapter', many: 'Chapters' },
  SECTION: { one: 'section', many: 'Sections' },
  PAGE: { one: 'page', many: 'Pages' },
  LECTURE: { one: 'lecture', many: 'Lectures' },
  ISSUE: { one: 'issue', many: 'Issues' },
};

export const isPeriodical = (t: string) => t === 'NEWSPAPER' || t === 'MAGAZINE';
export const isVideo = (t: string) => t === 'VIDEO_LECTURES';

export const fmtMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim() : `${m}m`);
