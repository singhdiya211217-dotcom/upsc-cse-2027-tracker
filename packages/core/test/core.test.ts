import { describe, expect, it } from 'vitest';
import {
  capAchievement,
  currentWeek,
  daysUntil,
  formatMinutes,
  localDateString,
  parseDateOnly,
  percent,
  stageDatesSchema,
  studyTargetsSchema,
  timezoneSchema,
  weeklyTargetMinutes,
} from '../src/index.js';

describe('percent', () => {
  it('computes numerator/denominator × 100 and keeps both parts', () => {
    expect(percent(3, 4)).toEqual({ kind: 'value', value: 75, numerator: 3, denominator: 4 });
  });
  it('returns no-data (not 0 %) for an empty denominator', () => {
    expect(percent(0, 0)).toMatchObject({ kind: 'no-data' });
  });
  it('rejects negative or non-finite input', () => {
    expect(() => percent(-1, 4)).toThrow();
    expect(() => percent(Number.NaN, 4)).toThrow();
  });
});

describe('capAchievement', () => {
  it('caps display at 100 % and reports the overachievement separately', () => {
    const r = capAchievement(percent(45, 40));
    expect(r.shown).toMatchObject({ kind: 'value', value: 100 });
    expect(r.overPercent).toBeCloseTo(12.5);
  });
  it('leaves values ≤ 100 untouched', () => {
    expect(capAchievement(percent(20, 40))).toEqual({ shown: percent(20, 40), overPercent: 0 });
  });
});

describe('dates (Asia/Kolkata)', () => {
  it('uses the IST calendar day, not UTC', () => {
    // 2026-11-27 20:00 UTC is already 28 Nov in IST (+05:30)
    expect(localDateString(new Date('2026-11-27T20:00:00Z'))).toBe('2026-11-28');
    expect(localDateString(new Date('2026-11-27T18:00:00Z'))).toBe('2026-11-27');
  });
  it('counts whole days to the exam', () => {
    expect(daysUntil('2027-05-23', new Date('2026-11-27T06:00:00Z'))).toBe(177);
    expect(daysUntil('2026-11-27', new Date('2026-11-27T06:00:00Z'))).toBe(0);
    expect(daysUntil('2026-11-26', new Date('2026-11-27T06:00:00Z'))).toBe(-1);
  });
  it('rejects impossible dates', () => {
    expect(() => parseDateOnly('2027-02-30')).toThrow();
    expect(() => parseDateOnly('23/05/2027')).toThrow();
  });
  it('weeks run Monday to Sunday', () => {
    // Friday 27 Nov 2026
    expect(currentWeek(new Date('2026-11-27T06:00:00Z'))).toEqual({ start: '2026-11-23', end: '2026-11-29' });
    // Sunday night IST still belongs to the same week
    expect(currentWeek(new Date('2026-11-29T18:00:00Z'))).toEqual({ start: '2026-11-23', end: '2026-11-29' });
  });
  it('formats minutes', () => {
    expect(formatMinutes(480)).toBe('8h');
    expect(formatMinutes(450)).toBe('7h 30m');
    expect(formatMinutes(25)).toBe('25m');
  });
});

describe('settings validation', () => {
  it('derives weekly target from daily × study days', () => {
    expect(weeklyTargetMinutes({ dailyTargetMinutes: 480, weeklyTargetMinutesOverride: null, fixedRestDays: [] })).toBe(3360);
    expect(weeklyTargetMinutes({ dailyTargetMinutes: 480, weeklyTargetMinutesOverride: null, fixedRestDays: [7] })).toBe(2880);
    expect(weeklyTargetMinutes({ dailyTargetMinutes: 480, weeklyTargetMinutesOverride: 3000, fixedRestDays: [] })).toBe(3000);
  });
  it('rejects bad targets', () => {
    expect(studyTargetsSchema.safeParse({ dailyTargetMinutes: 2000, weeklyTargetMinutesOverride: null, fixedRestDays: [] }).success).toBe(false);
  });
  it('rejects an end date before the start date', () => {
    expect(stageDatesSchema.safeParse({ startDate: '2027-08-20', endDate: '2027-08-01' }).success).toBe(false);
    expect(stageDatesSchema.safeParse({ startDate: '2027-08-20', endDate: null }).success).toBe(true);
  });
  it('validates IANA timezones', () => {
    expect(timezoneSchema.safeParse('Asia/Kolkata').success).toBe(true);
    expect(timezoneSchema.safeParse('Mars/Olympus').success).toBe(false);
  });
});
