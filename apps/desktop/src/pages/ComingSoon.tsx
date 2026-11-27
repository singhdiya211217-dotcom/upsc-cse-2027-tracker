import { Illustration } from '../components/illustrations';
import { Badge, Card } from '../components/ui';
import type { ModuleDef, SidebarItem } from '../modules';

/** Honest placeholder for pages built in a later phase. No controls. */
export function ComingSoon({ module, item }: { module: ModuleDef; item: SidebarItem }) {
  return (
    <Card className="flex flex-col items-center gap-4 px-10 py-14 text-center">
      <Illustration name={module.illustration} size={120} />
      <div className="flex items-center gap-2">
        <h1 className="font-display text-2xl font-bold">{item.label}</h1>
        <Badge tone="accent">Phase {item.phase}</Badge>
      </div>
      <p className="max-w-lg text-ink-muted">{item.description}</p>
      <p className="text-sm text-ink-muted">This page is built in Phase {item.phase}.</p>
    </Card>
  );
}
