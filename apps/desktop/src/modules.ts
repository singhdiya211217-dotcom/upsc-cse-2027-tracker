import type { IllustrationName } from './components/illustrations';

/**
 * Navigation map: 13 primary modules (top bar), each with its own contextual
 * sidebar. `phase` marks where a page is built. Unbuilt pages render an honest
 * "arrives in Phase N" screen with no fake controls.
 */
export interface SidebarItem {
  slug: string;
  label: string;
  /** Phase that builds this page; undefined = built now */
  phase?: string;
  /** What the page will do (shown on the placeholder) */
  description?: string;
}

export interface ModuleDef {
  key: string;
  label: string;
  path: string;
  illustration: IllustrationName;
  sidebar: SidebarItem[];
}

export const MODULES: ModuleDef[] = [
  {
    key: 'dashboard', label: 'Dashboard', path: '/dashboard', illustration: 'Diya',
    sidebar: [{ slug: '', label: 'Command centre' }],
  },
  {
    key: 'syllabus', label: 'Syllabus', path: '/syllabus', illustration: 'BookStack',
    sidebar: [
      { slug: '', label: 'Subjects' },
      { slug: 'import', label: 'Import review', phase: '2A', description: 'Review every entry extracted from both PDFs, with source file and page, repair split words, and approve or flag items before they become your syllabus.' },
      { slug: 'tree', label: 'Syllabus tree', phase: '2B', description: 'Add, rename, move and reorder chapters, topics and subtopics with drag-and-drop, without losing history.' },
      { slug: 'mapping', label: 'Stage mapping', phase: '2B', description: 'Link each topic to Prelims and Mains papers without duplicating progress.' },
      { slug: 'weights', label: 'Weights', phase: '2B', description: 'Set subject, chapter and topic weights used in coverage calculations.' },
      { slug: 'checklists', label: 'Checklists', phase: '2B', description: 'Edit checklist templates and choose which items are mandatory for completion.' },
    ],
  },
  {
    key: 'planner', label: 'Study Planner', path: '/planner', illustration: 'Kite',
    sidebar: [
      { slug: '', label: 'Today', phase: '4', description: 'Plan today: tasks, fixed blocks and flexible sessions, with estimated vs actual time.' },
      { slug: 'week', label: 'This week', phase: '4', description: 'Weekly hour and task targets, subject targets, and carry-forward of unfinished tasks.' },
    ],
  },
  {
    key: 'resources', label: 'Resources', path: '/resources', illustration: 'BookStack',
    sidebar: [
      { slug: '', label: 'Library', phase: '3', description: 'Books, PDFs, coaching notes, magazines and more, linked to topics with chapter/section/page progress.' },
      { slug: 'videos', label: 'Video lectures', phase: '3', description: 'Track lectures manually: title, topic, duration and completion.' },
    ],
  },
  {
    key: 'tracker', label: 'Study Tracker', path: '/tracker', illustration: 'ChaiCup',
    sidebar: [
      { slug: '', label: 'Timer', phase: '4', description: 'Start, pause, resume and stop a timer linked to a subject, topic and resource.' },
      { slug: 'log', label: 'Activity log', phase: '4', description: 'Manual entries, back-dated past study, and a daily timeline.' },
    ],
  },
  {
    key: 'revision', label: 'Revision', path: '/revision', illustration: 'Lotus',
    sidebar: [
      { slug: '', label: 'Due & overdue', phase: '5', description: 'Revisions due today, overdue and upcoming, scheduled with your own intervals.' },
      { slug: 'retention', label: 'Retention', phase: '5', description: 'Active recall, MCQ and flashcard retention checks, with history.' },
    ],
  },
  {
    key: 'prelims', label: 'Prelims Practice', path: '/prelims', illustration: 'Rangoli',
    sidebar: [
      { slug: '', label: 'MCQs & PYQs', phase: '6', description: 'Record questions and attempts by topic, difficulty and source.' },
      { slug: 'tests', label: 'Tests & mocks', phase: '6', description: 'Sectional and full-length GS-I and CSAT tests with configurable marking.' },
    ],
  },
  {
    key: 'mains', label: 'Mains Answer Writing', path: '/mains', illustration: 'PeacockFeather',
    sidebar: [
      { slug: '', label: 'Answers', phase: '7', description: 'Answers, essays and test papers with nine-dimension self-evaluation.' },
      { slug: 'tests', label: 'Test papers', phase: '7', description: 'Sectional and full-length Mains papers, normalised scores.' },
    ],
  },
  {
    key: 'optional', label: 'History Optional', path: '/optional', illustration: 'Lotus',
    sidebar: [
      { slug: '', label: 'Paper I', phase: '2A', description: 'All 24 units of Paper I with subtopics, progress, resources and answers.' },
      { slug: 'paper-2', label: 'Paper II', phase: '2A', description: 'All 27 units of Paper II with subtopics, progress, resources and answers.' },
    ],
  },
  {
    key: 'interview', label: 'Interview', path: '/interview', illustration: 'ChaiCup',
    sidebar: [
      { slug: '', label: 'DAF', phase: '8', description: 'DAF entries and background preparation.' },
      { slug: 'mocks', label: 'Mock interviews', phase: '8', description: 'Mock records and evaluations over time.' },
    ],
  },
  {
    key: 'analytics', label: 'Analytics', path: '/analytics', illustration: 'Kite',
    sidebar: [
      { slug: '', label: 'Readiness', phase: '9', description: 'Prelims, Mains and Interview readiness with every component explained.' },
      { slug: 'weaknesses', label: 'Weak areas', phase: '9', description: 'Evidence-based weak subjects, topics and recommendations.' },
    ],
  },
  {
    key: 'calendar', label: 'Calendar', path: '/calendar', illustration: 'Rangoli',
    sidebar: [{ slug: '', label: 'Calendar', phase: '4', description: 'Day, week and month views of plans, sessions, revisions and tests.' }],
  },
  {
    key: 'settings', label: 'Settings', path: '/settings', illustration: 'Diya',
    sidebar: [
      { slug: '', label: 'Exam cycle' },
      { slug: 'targets', label: 'Study targets' },
      { slug: 'region', label: 'Region & time' },
      { slug: 'backup', label: 'Backup & restore' },
      { slug: 'appearance', label: 'Appearance' },
      { slug: 'activity', label: 'Change history' },
    ],
  },
];
