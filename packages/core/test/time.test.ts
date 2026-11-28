import { describe, expect, it } from 'vitest';
import { activeSeconds, addDaysStr, isoWeekday, localMidnight, needsConfirmation, overlappingPairs, secondsByDay, streaks, taskCompletion, timeAchievement, weekStartOf } from '../src/index.js';

const T = (iso: string) => new Date(iso);
const IST = 'Asia/Kolkata';

describe('active time', () => {
  it('excludes pauses and counts a running segment up to now', () => {
    const segs = [{ start: T('2026-11-28T04:00:00Z'), end: T('2026-11-28T05:00:00Z') }, { start: T('2026-11-28T05:30:00Z'), end: null }];
    expect(activeSeconds(segs, T('2026-11-28T06:00:00Z'))).toBe(3600 + 1800);
  });
});

describe('day split in IST', () => {
  it('splits a session that crosses local midnight', () => {
    // 23:00 IST on 28 Nov = 17:30Z; until 01:00 IST on 29 Nov = 19:30Z
    const m = secondsByDay([{ start: T('2026-11-28T17:30:00Z'), end: T('2026-11-28T19:30:00Z') }], IST, T('2026-11-29T00:00:00Z'));
    expect(Object.fromEntries(m)).toEqual({ '2026-11-28': 3600, '2026-11-29': 3600 });
  });
  it('a late-UTC session still lands on the IST date', () => {
    const m = secondsByDay([{ start: T('2026-11-27T19:00:00Z'), end: T('2026-11-27T20:00:00Z') }], IST, T('2026-11-28T00:00:00Z'));
    expect([...m.keys()]).toEqual(['2026-11-28']); // 00:30–01:30 IST
  });
  it('local midnight conversion', () => {
    expect(localMidnight('2026-11-28', IST).toISOString()).toBe('2026-11-27T18:30:00.000Z');
  });
});

describe('weeks', () => {
  it('weeks start on Monday', () => {
    expect(weekStartOf('2026-11-28')).toBe('2026-11-23'); // Saturday → Monday
    expect(weekStartOf('2026-11-23')).toBe('2026-11-23');
    expect(weekStartOf('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(isoWeekday('2026-11-29')).toBe(7);
    expect(addDaysStr('2026-11-30', 1)).toBe('2026-12-01');
  });
});

describe('overlaps', () => {
  it('flags overlapping sessions only', () => {
    const p = overlappingPairs([
      { id: 'a', start: T('2026-11-28T04:00:00Z'), end: T('2026-11-28T05:00:00Z') },
      { id: 'b', start: T('2026-11-28T04:30:00Z'), end: T('2026-11-28T06:00:00Z') },
      { id: 'c', start: T('2026-11-28T06:00:00Z'), end: T('2026-11-28T07:00:00Z') }, // touches b, no overlap
    ]);
    expect(p).toEqual([['a', 'b']]);
  });
});

describe('weekly metrics', () => {
  it('time achievement caps at 100 % and reports overachievement (D-060)', () => {
    const r = timeAchievement(60 * 3600, 56 * 3600);
    expect(r.shown).toMatchObject({ kind: 'value', value: 100 });
    expect(r.overPercent).toBeCloseTo(7.142, 2);
    expect(timeAchievement(10, 0).shown.kind).toBe('no-data');
  });

  it('task completion uses original dates; carried tasks never count twice (D-062)', () => {
    const tasks = [
      { originalDate: '2026-11-23', status: 'DONE' as const, completedOn: '2026-11-24' }, // week 1, done in week 1
      { originalDate: '2026-11-27', status: 'DONE' as const, completedOn: '2026-12-01' }, // week 1, carried, done in week 2
      { originalDate: '2026-11-28', status: 'SKIPPED' as const, completedOn: null }, // week 1, dropped
      { originalDate: '2026-12-01', status: 'PLANNED' as const, completedOn: null }, // week 2
    ];
    const w1 = taskCompletion(tasks, '2026-11-23');
    expect(w1).toMatchObject({ planned: 3, completed: 1 });
    const w2 = taskCompletion(tasks, '2026-11-30');
    expect(w2).toMatchObject({ planned: 1, completed: 0 }); // the carried task is NOT in week 2
    expect(taskCompletion([], '2026-11-30').metric.kind).toBe('no-data');
  });
});

describe('streaks (D-061)', () => {
  const mins = (o: Record<string, number>) => new Map(Object.entries(o));
  it('counts days ≥ threshold, skips rest days, and ignores an unfinished today', () => {
    const r = streaks({
      minutesByDay: mins({ '2026-11-20': 90, '2026-11-21': 120, '2026-11-23': 61, '2026-11-24': 30, '2026-11-25': 200, '2026-11-26': 60, '2026-11-27': 75 }),
      restDays: new Set(['2026-11-22']),
      thresholdMin: 60,
      from: '2026-11-20',
      today: '2026-11-28',
    });
    // 20 ✓ 21 ✓ 22 rest 23 ✓ 24 ✗ 25 ✓ 26 ✓ 27 ✓ 28 (today, not yet)
    expect(r.longest).toBe(3);
    expect(r.current).toBe(3);
    expect(r.studyDays).toBe(6);
    expect(r.countedDays).toBe(7);
    if (r.consistency.kind === 'value') expect(r.consistency.value).toBeCloseTo((6 / 7) * 100);
  });
  it('no study yet is "no data"', () => {
    expect(streaks({ minutesByDay: new Map(), restDays: new Set(), thresholdMin: 60, from: null, today: '2026-11-28' })).toMatchObject({ current: 0, longest: 0, consistency: { kind: 'no-data' } });
  });
});

describe('long sessions (D-059)', () => {
  it('requires confirmation over the threshold or across an app close', () => {
    expect(needsConfirmation(3 * 3600 + 1, false, 180).required).toBe(true);
    expect(needsConfirmation(3600, true, 180).reasons).toEqual(['The app was closed while it was running']);
    expect(needsConfirmation(3600, false, 180).required).toBe(false);
  });
});
