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
      { slug: 'tree', label: 'Syllabus tree' },
      { slug: 'explorer', label: 'Topic explorer' },
      { slug: 'import', label: 'Import review' },
      { slug: 'mapping', label: 'Stage mapping' },
      { slug: 'weights', label: 'Weights' },
      { slug: 'checklists', label: 'Checklists' },
    ],
  },
  {
    key: 'planner', label: 'Study Planner', path: '/planner', illustration: 'Kite',
    sidebar: [
      { slug: '', label: 'Today' },
      { slug: 'week', label: 'This week' },
    ],
  },
  {
    key: 'resources', label: 'Resources', path: '/resources', illustration: 'BookStack',
    sidebar: [
      { slug: '', label: 'Overview' },
      { slug: 'library', label: 'Library' },
      { slug: 'videos', label: 'Video lectures' },
    ],
  },
  {
    key: 'tracker', label: 'Study Tracker', path: '/tracker', illustration: 'ChaiCup',
    sidebar: [
      { slug: '', label: 'Timer' },
      { slug: 'log', label: 'Activity log' },
      { slug: 'hours', label: 'Hours' },
    ],
  },
  {
    key: 'revision', label: 'Revision', path: '/revision', illustration: 'Lotus',
    sidebar: [
      { slug: '', label: 'Due & overdue' },
      { slug: 'status', label: 'Subject status' },
      { slug: 'retention', label: 'Retention' },
    ],
  },
  {
    key: 'prelims', label: 'Prelims Practice', path: '/prelims', illustration: 'Rangoli',
    sidebar: [
      { slug: '', label: 'MCQs & PYQs' },
      { slug: 'tests', label: 'Tests & mocks' },
      { slug: 'bank', label: 'Question bank' },
      { slug: 'analytics', label: 'Analytics' },
    ],
  },
  {
    key: 'mains', label: 'Mains Answer Writing', path: '/mains', illustration: 'PeacockFeather',
    sidebar: [
      { slug: '', label: 'Answers' },
      { slug: 'tests', label: 'Test papers' },
      { slug: 'actions', label: 'Improvement actions' },
      { slug: 'analytics', label: 'Analytics' },
    ],
  },
  {
    key: 'optional', label: 'History Optional', path: '/optional', illustration: 'Lotus',
    sidebar: [
      { slug: '', label: 'Paper I' },
      { slug: 'paper-2', label: 'Paper II' },
    ],
  },
  {
    key: 'interview', label: 'Interview', path: '/interview', illustration: 'ChaiCup',
    sidebar: [
      { slug: '', label: 'Overview' },
      { slug: 'daf', label: 'DAF' },
      { slug: 'questions', label: 'Questions' },
      { slug: 'notes', label: 'Notes' },
      { slug: 'mocks', label: 'Mock interviews' },
    ],
  },
  {
    key: 'analytics', label: 'Analytics', path: '/analytics', illustration: 'Kite',
    sidebar: [
      { slug: '', label: 'Readiness' },
      { slug: 'weaknesses', label: 'Weak areas & recommendations' },
      { slug: 'charts', label: 'Charts' },
    ],
  },
  {
    key: 'calendar', label: 'Calendar', path: '/calendar', illustration: 'Rangoli',
    sidebar: [{ slug: '', label: 'Calendar' }],
  },
  {
    key: 'settings', label: 'Settings', path: '/settings', illustration: 'Diya',
    sidebar: [
      { slug: '', label: 'Exam cycle' },
      { slug: 'targets', label: 'Study targets' },
      { slug: 'region', label: 'Region & time' },
      { slug: 'backup', label: 'Backup & restore' },
      { slug: 'appearance', label: 'Appearance' },
      { slug: 'coaching', label: 'Coaching' },
      { slug: 'revision', label: 'Revision' },
      { slug: 'prelims', label: 'Prelims' },
      { slug: 'readiness', label: 'Readiness' },
      { slug: 'alerts', label: 'Alert rules' },
      { slug: 'exports', label: 'Exports' },
      { slug: 'activity', label: 'Change history' },
      { slug: 'data', label: 'Data & about' },
      { slug: 'help', label: 'Help & user guide' },
    ],
  },
];
