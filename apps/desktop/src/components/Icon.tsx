/** One thin line icon from an SVG path. */
export function Icon({ d, size = 18, className }: { d: string; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  book: 'M3 5q5-2 9 1 4-3 9-1v13q-5-2-9 1-4-3-9-1zM12 6v13',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  refresh: 'M4 11a8 8 0 0 1 14-5l2 2M20 4v4h-4M20 13a8 8 0 0 1-14 5l-2-2M4 20v-4h4',
  sprout: 'M12 21V11M12 12Q4 12 4 5q8 0 8 7zM12 11q0-6 8-6 0 7-8 6',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  feather: 'M20 4C10 5 6 10 6 18l-2 3M6 15c6 1 11-3 14-11M9 12h6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.5',
  dome: 'M4 20h16M6 20v-7h12v7M7 13q0-6 5-8 5 2 5 8M12 3v2M10 20v-4h4v4',
} as const;

export const SUBJECT_ICON: Record<string, string> = {
  history: ICONS.dome,
  'indian-culture': 'M5 20h14M7 20v-4h10v4M8 16l1-5h6l1 5M10 11l1-5h2l1 5M12 3v3',
  geography: 'M3 19l6-11 4 7 3-5 5 9z',
  'indian-society': 'M12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7.5 19c0-3 2-5 4.5-5s4.5 2 4.5 5M5 12a2 2 0 1 0 0-4M19 12a2 2 0 1 0 0-4M2.5 18c0-2.5 1-4 3-4M21.5 18c0-2.5-1-4-3-4',
  polity: 'M5 21h14M7 18h10M9 18V9M12 18V9M15 18V9M6 9h12M12 3l7 6H5z',
  'governance-social-justice': 'M12 4v16M8 20h8M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z',
  'international-relations': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3q-5 9 0 18M12 3q5 9 0 18',
  economy: 'M5 7q7-5 14 0-7 5-14 0zM5 7v5q7 5 14 0V7M5 12v5q7 5 14 0v-5',
  'science-tech': 'M3 12c0-3 4-4 9-4s9 1 9 4-4 4-9 4-9-1-9-4zM12 3c3 0 4 4 4 9s-1 9-4 9-4-4-4-9 1-9 4-9zM12 12h.5',
  'environment-ecology': 'M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM5 19l9-9',
  'internal-security': 'M12 3l8 3v6c0 5-3 8-8 9-5-1-8-4-8-9V6z',
  'disaster-management': 'M12 4l9 16H3zM12 10v4M12 17v.5',
  ethics: 'M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z',
  csat: ICONS.target,
  essay: ICONS.feather,
  'history-optional': ICONS.book,
};
