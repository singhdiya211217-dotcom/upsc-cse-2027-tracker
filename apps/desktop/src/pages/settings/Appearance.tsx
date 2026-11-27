import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookStack, ChaiCup, Diya, Kite, Lotus, PeacockFeather, Rangoli } from '../../components/illustrations';
import { Badge, Button, Card, Notice, PageHeader, Spinner } from '../../components/ui';
import { errorMessage } from '../../lib/cn';
import { useTRPC } from '../../lib/trpc';

export const THEMES = [
  {
    id: 'rangoli',
    name: 'Rangoli',
    blurb: 'Festive and warm: marigold, magenta and peacock teal on a cream base. Rounded, friendly Baloo headings.',
  },
  {
    id: 'madhubani',
    name: 'Madhubani',
    blurb: 'Folk-art ink lines: indigo, vermilion and turmeric on ivory. Yatra One headings with crisp edges.',
  },
  {
    id: 'monsoon',
    name: 'Monsoon Peacock',
    blurb: 'Fresh and calm: peacock blue, mango green and lotus pink on soft mint. Clean Poppins type.',
  },
] as const;

/** A miniature of the real dashboard, rendered with the theme's own tokens. */
function MiniDashboard() {
  return (
    <div className="bg-bg p-4 font-body text-ink">
      <div className="mb-3 flex items-center gap-2 border-b border-line pb-2">
        <Diya size={26} />
        <span className="font-display text-base font-bold">UPSC 2027</span>
        <span className="ml-auto text-xs font-semibold text-primary underline decoration-2 underline-offset-4">Dashboard</span>
        <span className="text-xs text-ink-muted">Syllabus</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-theme border border-line bg-surface p-3 shadow-card">
          <p className="font-display text-xs font-semibold">Prelims</p>
          <p className="font-display text-2xl font-bold text-primary">177<span className="ml-1 text-[10px] text-ink-muted">days</span></p>
        </div>
        <div className="rounded-theme border border-line bg-surface p-3 shadow-card">
          <p className="font-display text-xs font-semibold">Today</p>
          <div className="mt-2 h-2 rounded-full bg-surface-2"><div className="h-2 w-3/5 rounded-full bg-accent" /></div>
          <p className="mt-1 text-[10px] text-ink-muted">sample bar — not your data</p>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-around rounded-theme border border-line bg-surface-2 py-2">
        <Lotus size={40} /><Rangoli size={40} /><ChaiCup size={40} /><PeacockFeather size={40} /><BookStack size={40} /><Kite size={40} />
      </div>
      <div className="mt-3 flex gap-2">
        <span className="rounded-theme bg-primary px-3 py-1.5 text-xs font-semibold text-primary-ink">Start timer</span>
        <span className="rounded-theme border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold">Plan week</span>
      </div>
    </div>
  );
}

export function AppearanceSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const q = useQuery(trpc.settings.get.queryOptions());
  const setTheme = useMutation(trpc.settings.setTheme.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Notice tone="error">{errorMessage(q.error)}</Notice>;
  const active = q.data.activeThemeId;

  return (
    <div>
      <PageHeader
        title="Appearance"
        subtitle="Three directions for “Indian-centric, cute, vibrant and minimal”. Pick one to apply it everywhere. Nothing else changes, and you can switch back any time."
        actions={active ? <Button variant="secondary" onClick={() => setTheme.mutate({ themeId: null })}>Back to plain</Button> : undefined}
      />
      {setTheme.isError && <div className="mb-4"><Notice tone="error">{errorMessage(setTheme.error)}</Notice></div>}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {THEMES.map((t) => (
          <Card key={t.id} className="flex flex-col overflow-hidden p-0">
            <div data-theme={t.id} className="border-b border-line">
              <MiniDashboard />
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold">{t.name}</h2>
                {active === t.id && <Badge tone="success">In use</Badge>}
              </div>
              <p className="flex-1 text-sm text-ink-muted">{t.blurb}</p>
              <Button disabled={active === t.id || setTheme.isPending} onClick={() => setTheme.mutate({ themeId: t.id })}>
                {active === t.id ? 'Current theme' : `Use ${t.name}`}
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <p className="mt-4 text-xs text-ink-muted">
        All fonts and illustrations are bundled with the app and work offline. Tell me what to tweak (colours, illustration style, roundness) and I’ll refine the chosen direction.
      </p>
    </div>
  );
}
