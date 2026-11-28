import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

/** Settings → Coaching: the default institute for coaching-type resources (D-052). */
export function CoachingSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.settings.get.queryOptions());
  const save = useMutation(trpc.settings.setCoachingInstitute.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [name, setName] = useState('');
  useEffect(() => { if (q.data) setName(q.data.coachingInstitute ?? ''); }, [q.data]);
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  return (
    <div>
      <PageHeader title="Coaching" subtitle="Used as the default institute when you add coaching notes, practice material, mocks or video courses." />
      <Card>
        <form className="flex max-w-md flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save.mutate({ name: name.trim() || null }); }}>
          <Field label="Coaching institute" htmlFor="inst" hint="Leave blank if you don't use one. Its material is always entered by you — nothing is pre-filled.">
            <Input id="inst" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          {save.isError && <Notice tone="error">{errorMessage(save.error)}</Notice>}
          {save.isSuccess && <p className="text-sm text-success" role="status">Saved.</p>}
          <div><Button type="submit" disabled={save.isPending}>Save</Button></div>
        </form>
      </Card>
    </div>
  );
}
