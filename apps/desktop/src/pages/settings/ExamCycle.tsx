import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { stageDatesSchema } from '@upsc/core';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge, Button, Card, CardTitle, Field, Input, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

const STAGE_LABEL = { PRELIMS: 'Preliminary Examination', MAINS: 'Main Examination', INTERVIEW: 'Personality Test (Interview)' } as const;

// The form uses '' for "not set"; convert to null before validating with the shared schema.
const formSchema = z
  .object({ startDate: z.string(), endDate: z.string() })
  .transform((v) => ({ startDate: v.startDate || null, endDate: v.endDate || null }))
  .pipe(stageDatesSchema);

type Stage = { id: string; kind: keyof typeof STAGE_LABEL; startDate: string | null; endDate: string | null; papers: { id: string; code: string; name: string; maxMarks: number | null; isQualifying: boolean }[] };

function StageForm({ stage }: { stage: Stage }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const form = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { startDate: stage.startDate ?? '', endDate: stage.endDate ?? '' },
  });
  const save = useMutation(
    trpc.settings.updateStageDates.mutationOptions({
      onSuccess: async () => {
        await qc.invalidateQueries();
        form.reset(form.getValues());
      },
    }),
  );
  const startId = `${stage.id}-start`;
  const endId = `${stage.id}-end`;

  return (
    <Card>
      <CardTitle>{STAGE_LABEL[stage.kind]}</CardTitle>
      <form
        className="mt-4 grid grid-cols-1 items-start gap-4 md:grid-cols-[1fr_1fr_auto]"
        onSubmit={form.handleSubmit((dates) => save.mutate({ stageId: stage.id, dates }))}
      >
        <Field label="Starts on" htmlFor={startId} error={form.formState.errors.startDate?.message}>
          <Input id={startId} type="date" {...form.register('startDate')} />
        </Field>
        <Field label="Ends on (optional)" htmlFor={endId} error={form.formState.errors.endDate?.message ?? (form.formState.errors as { root?: { message?: string } }).root?.message}>
          <Input id={endId} type="date" {...form.register('endDate')} />
        </Field>
        <div className="flex h-full items-end pb-0.5">
          <Button type="submit" disabled={!form.formState.isDirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </div>
      </form>
      {save.isError && <div className="mt-3"><Notice tone="error">{errorMessage(save.error)}</Notice></div>}
      {save.isSuccess && !form.formState.isDirty && <p className="mt-3 text-sm text-success" role="status">Saved.</p>}
      {stage.papers.length > 0 && (
        <div className="mt-5 border-t border-line pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Papers</p>
          <ul className="grid grid-cols-1 gap-1 text-sm md:grid-cols-2">
            {stage.papers.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <span>{p.name}</span>
                {p.maxMarks && <span className="text-ink-muted">· {p.maxMarks} marks</span>}
                {p.isQualifying && <Badge>qualifying</Badge>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function ExamCycleSettings() {
  const trpc = useTRPC();
  const q = useQuery(trpc.settings.get.queryOptions());
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const cycle = q.data.cycle;
  return (
    <div>
      <PageHeader title="Exam cycle" subtitle={cycle ? `${cycle.name} — dates drive every countdown and deadline. Nothing is hardcoded.` : 'No active cycle.'} />
      <div className="flex flex-col gap-4">
        {cycle?.stages.map((s) => <StageForm key={s.id + (s.startDate ?? '') + (s.endDate ?? '')} stage={s as Stage} />)}
      </div>
      <p className="mt-4 text-xs text-ink-muted">Verify dates against the official UPSC notification. Paper names and marks follow the CSE scheme and become editable with the syllabus tools in Phase 2B.</p>
    </div>
  );
}
