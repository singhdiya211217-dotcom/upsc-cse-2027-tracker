import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Field, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

export function RegionSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.settings.get.queryOptions());
  const save = useMutation(trpc.settings.updateTimezone.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [tz, setTz] = useState('');
  const zones = useMemo(() => {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['Asia/Kolkata', 'UTC'];
    return list.includes('Asia/Kolkata') ? list : ['Asia/Kolkata', ...list];
  }, []);
  useEffect(() => { if (q.data) setTz(q.data.timezone); }, [q.data]);

  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;

  return (
    <div>
      <PageHeader title="Region & time" subtitle="Decides what counts as 'today', where weeks start, and every countdown." />
      <Card>
        <form className="flex max-w-md flex-col gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ timezone: tz }); }}>
          <Field label="Timezone" htmlFor="tz" hint="Weeks always run Monday to Sunday.">
            <select id="tz" value={tz} onChange={(e) => setTz(e.target.value)} className="h-10 rounded-theme border border-line bg-surface px-3 text-sm">
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </Field>
          {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
          {save.isSuccess && <p className="text-sm text-success" role="status">Saved.</p>}
          <div><Button type="submit" disabled={tz === q.data.timezone || save.isPending}>Save</Button></div>
        </form>
      </Card>
    </div>
  );
}
