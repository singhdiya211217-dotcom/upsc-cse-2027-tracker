import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMinutes, studyTargetsSchema, weeklyTargetMinutes } from '@upsc/core';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { cn, errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function TargetsSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.settings.get.queryOptions());
  const save = useMutation(trpc.settings.updateTargets.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));

  const [dailyHours, setDailyHours] = useState('');
  const [weeklyOverride, setWeeklyOverride] = useState('');
  const [restDays, setRestDays] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!q.data) return;
    setDailyHours(String(q.data.targets.dailyTargetMinutes / 60));
    setWeeklyOverride(q.data.targets.weeklyTargetMinutesOverride === null ? '' : String(q.data.targets.weeklyTargetMinutesOverride / 60));
    setRestDays(q.data.targets.fixedRestDays);
  }, [q.data]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;

  const candidate = {
    dailyTargetMinutes: Math.round(Number(dailyHours) * 60),
    weeklyTargetMinutesOverride: weeklyOverride.trim() === '' ? null : Math.round(Number(weeklyOverride) * 60),
    fixedRestDays: restDays,
  };
  const parsed = studyTargetsSchema.safeParse(candidate);
  const preview = parsed.success ? weeklyTargetMinutes(parsed.data) : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed.success || Number.isNaN(Number(dailyHours))) {
      setError('Daily target must be between 0 and 24 hours, and weekly between 0 and 168 hours.');
      return;
    }
    setError(null);
    save.mutate(parsed.data);
  };

  return (
    <div>
      <PageHeader title="Study targets" subtitle="Planned time. Actual time is tracked separately and never overwrites these." />
      <Card>
        <form onSubmit={submit} className="flex max-w-xl flex-col gap-5">
          <Field label="Daily target (hours)" htmlFor="daily" hint="Your default for every study day. Individual days can differ in Study Planner → Today.">
            <Input id="daily" type="number" step="0.25" min="0" max="24" value={dailyHours} onChange={(e) => setDailyHours(e.target.value)} />
          </Field>
          <fieldset>
            <legend className="text-sm font-semibold">Fixed rest days</legend>
            <p className="mb-2 text-xs text-ink-muted">Leave all unselected for no fixed rest day — you can still mark ad-hoc rest days in the planner.</p>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => {
                const iso = i + 1;
                const on = restDays.includes(iso);
                return (
                  <button
                    type="button"
                    key={d}
                    aria-pressed={on}
                    onClick={() => setRestDays(on ? restDays.filter((x) => x !== iso) : [...restDays, iso])}
                    className={cn('h-9 rounded-full border px-4 text-sm font-semibold', on ? 'border-primary bg-primary text-primary-ink' : 'border-line bg-surface text-ink-muted hover:text-ink')}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Field label="Weekly target override (hours, optional)" htmlFor="weekly" hint="Leave empty to use daily target × study days.">
            <Input id="weekly" type="number" step="0.5" min="0" max="168" value={weeklyOverride} onChange={(e) => setWeeklyOverride(e.target.value)} placeholder="Derived automatically" />
          </Field>
          <p className="text-sm">
            Weekly target (Mon–Sun): <span className="font-semibold">{preview === null ? '—' : formatMinutes(preview)}</span>
          </p>
          {error && <Notice tone="error">{error}</Notice>}
          {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
          {save.isSuccess && <p className="text-sm text-success" role="status">Saved.</p>}
          <div><Button type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save targets'}</Button></div>
        </form>
      </Card>
      <TimeRules />
    </div>
  );
}


/** Streak threshold (D-061) and long-session confirmation (D-059). */
function TimeRules() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.settings.get.queryOptions());
  const save = useMutation(trpc.settings.setTimeRules.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [f, setF] = useState({ streak: '', long: '' });
  useEffect(() => { if (q.data) setF({ streak: String(q.data.streakMinutes), long: String(q.data.longSessionMinutes / 60) }); }, [q.data]);
  if (!q.data) return null;
  return (
    <Card className="mt-4">
      <form className="flex max-w-xl flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ streakMinutes: Number(f.streak), longSessionMinutes: Math.round(Number(f.long) * 60) }); }}>
        <Field label="A study day needs at least (minutes)" htmlFor="streak" hint="Used for streaks and consistency. Rest days never break a streak.">
          <Input id="streak" type="number" min="1" max="1440" value={f.streak} onChange={(e) => setF({ ...f, streak: e.target.value })} />
        </Field>
        <Field label="Ask me to confirm sessions longer than (hours)" htmlFor="long" hint="Also asked when the timer kept running while the app was closed.">
          <Input id="long" type="number" min="0.5" max="24" step="0.5" value={f.long} onChange={(e) => setF({ ...f, long: e.target.value })} />
        </Field>
        {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
        {save.isSuccess && <p className="text-sm text-success" role="status">Saved.</p>}
        <div><Button type="submit" disabled={save.isPending}>Save time rules</Button></div>
      </form>
    </Card>
  );
}
