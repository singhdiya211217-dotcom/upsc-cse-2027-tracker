/**
 * Navigation map: 13 modules (top bar), each with its own sub-pages (buttons
 * above the page). `phase` marks where a page is built. Unbuilt pages render an honest
 * "arrives in Phase N" screen with no fake controls.
 */
export interface SidebarItem {
  slug: string;
  label: string;
  /** Phase that builds this page; undefined = built now */
  phase?: string;
  /** What the page will do (shown on the placeholder) */
  description?: string;
  /** Tucked behind the "Advanced" button */
  advanced?: boolean;
}

export interface ModuleDef {
  key: string;
  label: string;
  path: string;
  sidebar: SidebarItem[];
}

/** Left out of the top bar unless switched on in Settings → Appearance. Their pages and data stay. */
export const OPTIONAL_AREAS = ['resources', 'revision', 'optional', 'interview'];

export const MODULES: ModuleDef[] = [
  {
    key: 'dashboard', label: 'Dashboard', path: '/dashboard',
    sidebar: [{ slug: '', label: 'Command centre' }],
  },
  {
    key: 'syllabus', label: 'Syllabus', path: '/syllabus',
    sidebar: [
      { slug: '', label: 'Subjects' },
      { slug: 'tree', label: 'Syllabus tree' },
      { slug: 'explorer', advanced: true, label: 'Topic explorer' },
      { slug: 'import', advanced: true, label: 'Import review' },
      { slug: 'mapping', advanced: true, label: 'Stage mapping' },
      { slug: 'weights', advanced: true, label: 'Weights' },
      { slug: 'checklists', advanced: true, label: 'Checklists' },
    ],
  },
  {
    key: 'planner', label: 'Study Planner', path: '/planner',
    sidebar: [
      { slug: '', label: 'Today' },
      { slug: 'week', label: 'This week' },
    ],
  },
  {
    key: 'resources', label: 'Resources', path: '/resources',
    sidebar: [
      { slug: '', label: 'Overview' },
      { slug: 'library', label: 'Library' },
      { slug: 'videos', label: 'Video lectures' },
    ],
  },
  {
    key: 'tracker', label: 'Study Tracker', path: '/tracker',
    sidebar: [
      { slug: '', label: 'Timer' },
      { slug: 'log', label: 'Activity log' },
      { slug: 'hours', label: 'Hours' },
    ],
  },
  {
    key: 'revision', label: 'Revision', path: '/revision',
    sidebar: [
      { slug: '', label: 'Due & overdue' },
      { slug: 'status', label: 'Subject status' },
      { slug: 'retention', label: 'Retention' },
    ],
  },
  {
    key: 'prelims', label: 'Practice', path: '/prelims',
    sidebar: [
      { slug: '', label: 'MCQs & PYQs' },
      { slug: 'tests', label: 'Tests & mocks' },
      { slug: 'bank', label: 'Question bank' },
      { slug: 'analytics', label: 'Analytics' },
    ],
  },
  {
    key: 'mains', label: 'Mains', path: '/mains',
    sidebar: [
      { slug: '', label: 'Answers' },
      { slug: 'tests', label: 'Test papers' },
      { slug: 'actions', label: 'Improvement actions' },
      { slug: 'analytics', label: 'Analytics' },
    ],
  },
  {
    key: 'optional', label: 'History Optional', path: '/optional',
    sidebar: [
      { slug: '', label: 'Paper I' },
      { slug: 'paper-2', label: 'Paper II' },
    ],
  },
  {
    key: 'interview', label: 'Interview', path: '/interview',
    sidebar: [
      { slug: '', label: 'Overview' },
      { slug: 'daf', label: 'DAF' },
      { slug: 'questions', label: 'Questions' },
      { slug: 'notes', label: 'Notes' },
      { slug: 'mocks', label: 'Mock interviews' },
    ],
  },
  {
    key: 'analytics', label: 'Analytics', path: '/analytics',
    sidebar: [
      { slug: '', label: 'Readiness' },
      { slug: 'weaknesses', label: 'Weak areas & recommendations' },
      { slug: 'charts', label: 'Charts' },
    ],
  },
  {
    key: 'calendar', label: 'Calendar', path: '/calendar',
    sidebar: [{ slug: '', label: 'Calendar' }],
  },
  {
    key: 'settings', label: 'Settings', path: '/settings',
    sidebar: [
      { slug: '', label: 'Exam cycle' },
      { slug: 'targets', label: 'Study targets' },
      { slug: 'region', advanced: true, label: 'Region & time' },
      { slug: 'backup', label: 'Backup & restore' },
      { slug: 'appearance', label: 'Appearance' },
      { slug: 'coaching', advanced: true, label: 'Coaching' },
      { slug: 'revision', advanced: true, label: 'Revision' },
      { slug: 'prelims', advanced: true, label: 'Prelims' },
      { slug: 'readiness', advanced: true, label: 'Readiness' },
      { slug: 'alerts', advanced: true, label: 'Alert rules' },
      { slug: 'exports', advanced: true, label: 'Exports' },
      { slug: 'activity', advanced: true, label: 'Change history' },
      { slug: 'data', advanced: true, label: 'Data & about' },
      { slug: 'help', advanced: true, label: 'Help & user guide' },
    ],
  },
];
