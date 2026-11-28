import { useQuery } from '@tanstack/react-query';
import { addDaysStr, localDateString, weekStartOf } from '@upsc/core';
import { useEffect, useState } from 'react';
import { useTRPC } from './trpc';

export const ACTIVITY_TYPES = ['READING', 'NOTE_MAKING', 'VIDEO_LECTURE', 'MCQ_PRACTICE', 'ANSWER_WRITING', 'REVISION', 'MOCK_TEST', 'CURRENT_AFFAIRS', 'FLASHCARDS', 'INTERVIEW_PREP', 'OTHER'] as const;
export type Activity = (typeof ACTIVITY_TYPES)[number];
export const ACTIVITY_LABEL: Record<string, string> = {
  READING: 'Reading',
  NOTE_MAKING: 'Note-making',
  VIDEO_LECTURE: 'Video lecture',
  MCQ_PRACTICE: 'MCQ practice',
  ANSWER_WRITING: 'Mains answer writing',
  REVISION: 'Revision',
  MOCK_TEST: 'Mock test',
  CURRENT_AFFAIRS: 'Current affairs',
  FLASHCARDS: 'Flashcards',
  INTERVIEW_PREP: 'Interview prep',
  OTHER: 'Other',
};

/** 3725 s → "1h 02m"; under an hour → "42m"; under a minute → "35s". */
export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** Live clock "1:02:05" for the timer. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' });

export const fmtTime = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });

/** Today's date in the user's timezone; re-evaluated every minute so midnight rolls over. */
export function useToday() {
  const trpc = useTRPC();
  const s = useQuery(trpc.settings.get.queryOptions());
  const tz = s.data?.timezone ?? 'Asia/Kolkata';
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const today = localDateString(now, tz);
  return { today, tz, weekStart: weekStartOf(today), addDays: addDaysStr };
}
