import { describe, expect, it } from 'vitest';
import { computeAlerts, DEFAULT_ALERT_RULES, nextStatus, type AlertInputs } from '../src/alerts.js';
import { applyFilters, csvCell, DEFAULT_VIEWS, groupRows, sortRows, toCsv, type ExplorerRow } from '../src/explorer.js';

const base: AlertInputs = { today: '2026-12-10', weekday: 4, overdueRevisions: [], upcomingRevisions: [], unfinishedTasks: [], week: { weekStart: '2026-12-07', actualSeconds: 0, targetMinutes: 0, daysElapsed: 4, studyDays: 7 }, yesterday: null, weakSubjects: [], upcomingTests: [], exams: [] };

describe('alerts (D-112)', () => {
  it('no evidence → no alerts', () => {
    expect(computeAlerts(base, DEFAULT_ALERT_RULES)).toEqual([]);
  });
  it('each rule fires with its evidence and a stable key', () => {
    const a = computeAlerts({
      ...base,
      overdueRevisions: [{ title: 'Preamble', overdueDays: 2 }, { title: 'DPSP', overdueDays: 5 }],
      upcomingRevisions: [{ title: 'A', date: '2026-12-11' }, { title: 'B', date: '2026-12-11' }, { title: 'C', date: '2026-12-11' }],
      unfinishedTasks: [{ title: 'Read ch 7', date: '2026-12-08' }],
      week: { weekStart: '2026-12-07', actualSeconds: 4 * 3600, targetMinutes: 56 * 60, daysElapsed: 4, studyDays: 7 },
      yesterday: { date: '2026-12-09', actualSeconds: 1800, targetMinutes: 480, rest: false },
      weakSubjects: [{ key: 'polity', subject: 'Polity', signals: ['Low MCQ accuracy', 'Overdue revisions'] }],
      upcomingTests: [{ id: 't1', name: 'Mock 2', date: '2026-12-12', kind: 'PRELIMS', link: '/prelims/set/t1' }, { id: 't2', name: 'Far', date: '2026-12-30', kind: 'MAINS', link: '/x' }],
      exams: [{ stage: 'PRELIMS', label: 'Prelims', date: '2027-01-05', daysLeft: 26 }],
    }, DEFAULT_ALERT_RULES);
    expect(a.map((x) => x.key)).toEqual(['REVISION_OVERDUE', 'REVISION_UPCOMING:2026-12-10', 'TASKS_UNFINISHED', 'WEEKLY_TARGET:2026-12-07', 'HOURS_LOW:2026-12-09', 'WEAK_SUBJECT:polity', 'TEST_UPCOMING:t1', 'EXAM_APPROACHING:PRELIMS:30']);
    expect(a[0]!.detail).toBe('DPSP (5 d), Preamble (2 d)');
    expect(a[3]!.detail).toBe('4 h of an expected 32 h so far (13%, threshold 60%)');
    expect(a[6]!.title).toBe('Mock 2 in 2 days');
  });
  it('thresholds and switches are respected', () => {
    const rules = { ...DEFAULT_ALERT_RULES, REVISION_OVERDUE: { enabled: false, minCount: 1 }, WEEKLY_TARGET: { enabled: true, fromWeekday: 5, belowPercent: 60 } };
    const a = computeAlerts({ ...base, overdueRevisions: [{ title: 'x', overdueDays: 1 }], week: { weekStart: '2026-12-07', actualSeconds: 0, targetMinutes: 600, daysElapsed: 4, studyDays: 7 } }, rules);
    expect(a).toEqual([]); // overdue off; Thursday is before the Friday threshold
    expect(computeAlerts({ ...base, yesterday: { date: '2026-12-09', actualSeconds: 0, targetMinutes: 480, rest: true } }, DEFAULT_ALERT_RULES)).toEqual([]); // rest day
  });
  it('lifecycle: new, snooze, return, dismiss, resolve, come back', () => {
    expect(nextStatus(null, true, '2026-12-10')).toBe('ACTIVE');
    expect(nextStatus(null, false, '2026-12-10')).toBeNull();
    expect(nextStatus({ status: 'SNOOZED', snoozedUntil: '2026-12-12' }, true, '2026-12-10')).toBe('SNOOZED');
    expect(nextStatus({ status: 'SNOOZED', snoozedUntil: '2026-12-10' }, true, '2026-12-10')).toBe('ACTIVE');
    expect(nextStatus({ status: 'DISMISSED', snoozedUntil: null }, true, '2026-12-10')).toBe('DISMISSED');
    expect(nextStatus({ status: 'DISMISSED', snoozedUntil: null }, false, '2026-12-10')).toBe('RESOLVED');
    expect(nextStatus({ status: 'RESOLVED', snoozedUntil: null }, true, '2026-12-10')).toBe('ACTIVE');
  });
});

const row = (p: Partial<ExplorerRow>): ExplorerRow => ({ id: 'x', subjectId: 's1', subject: 'Polity', chapterId: 'c1', chapter: 'Preamble', topic: 'T', path: 'Polity › Preamble › T', papers: ['PRE_GS1'], stages: ['PRELIMS'], status: 'NOT_STARTED', completion: 0, difficulty: null, priority: null, revision: 'NONE', nextRevision: null, retention: null, resources: 0, resourceTypes: [], mcqAttempted: 0, mcqAccuracy: null, mainsAnswers: 0, mainsAverage: null, hours: 0, lastStudied: null, weak: false, ...p });

describe('explorer (D-110)', () => {
  const rows = [
    row({ id: 'a', topic: 'Basic features', mcqAccuracy: 30, mcqAttempted: 10, weak: true, revision: 'OVERDUE', lastStudied: '2026-12-05' }),
    row({ id: 'b', topic: 'Citizenship', status: 'COMPLETED', mcqAccuracy: 80, mcqAttempted: 20, priority: 'HIGH' }),
    row({ id: 'c', subjectId: 's2', subject: 'History', chapter: 'Revolt', path: 'History › Revolt', papers: ['MAINS_GS1'], stages: ['MAINS'], hours: 3 }),
  ];
  it('filters combine', () => {
    expect(applyFilters(rows, { subjectIds: ['s1'] }).map((r) => r.id)).toEqual(['a', 'b']);
    expect(applyFilters(rows, { weakOnly: true }).map((r) => r.id)).toEqual(['a']);
    expect(applyFilters(rows, { stage: 'MAINS' }).map((r) => r.id)).toEqual(['c']);
    expect(applyFilters(rows, { mcqBelow: 50 }).map((r) => r.id)).toEqual(['a']);
    expect(applyFilters(rows, { priorities: ['NONE'] }).map((r) => r.id)).toEqual(['a', 'c']);
    expect(applyFilters(rows, { from: '2026-12-01' }).map((r) => r.id)).toEqual(['a']);
    expect(applyFilters(rows, { search: 'revolt' }).map((r) => r.id)).toEqual(['c']);
  });
  it('sorts with nulls last and groups', () => {
    expect(sortRows(rows, [{ key: 'mcqAccuracy', dir: 'desc' }]).map((r) => r.id)).toEqual(['b', 'a', 'c']);
    expect(sortRows(rows, [{ key: 'mcqAccuracy', dir: 'asc' }]).map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(groupRows(rows, 'subject').map((g) => [g.label, g.rows.length])).toEqual([['Polity', 2], ['History', 1]]);
  });
  it('six default views', () => {
    expect(DEFAULT_VIEWS.map((v) => v.name)).toEqual(['Essential', 'Detailed analysis', 'Prelims focus', 'Mains focus', 'Revision focus', 'Weekly performance']);
  });
});

describe('CSV', () => {
  it('quotes and blocks formula injection', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91')).toBe("'+91");
    expect(csvCell(-5)).toBe('-5'); // numbers are not text
    expect(csvCell(null)).toBe('');
    expect(toCsv(['A'], [[1]])).toBe('﻿A\r\n1\r\n');
  });
});
