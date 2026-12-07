import { Card, PageHeader } from '../../components/ui';
import { DECORATION_LEVELS, useAreas, useDecoration } from '../../lib/areas';
import { MODULES, OPTIONAL_AREAS } from '../../modules';

export function AppearanceSettings() {
  const [areas, setAreas] = useAreas();
  const [level, setLevel] = useDecoration();
  return (
    <div>
      <PageHeader title="Appearance" subtitle="Choose how decorated the app is and which extra tabs appear." />
      <Card className="mb-5">
        <fieldset>
          <legend className="font-display text-xl">Decoration</legend>
          <div className="mt-3 flex flex-wrap gap-6 text-sm">
            {DECORATION_LEVELS.map((d) => (
              <label key={d.id} className="flex items-start gap-2">
                <input type="radio" name="decoration" className="mt-1" checked={level === d.id} onChange={() => setLevel(d.id)} />
                <span><strong>{d.label}</strong><span className="block text-xs text-ink-muted">{d.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>
      <Card>
        <h2 className="font-display text-xl">Extra tabs</h2>
        <p className="text-sm text-ink-muted">Switched off to keep the app simple. Nothing is deleted; tick one to show it.</p>
        <div className="mt-3 flex flex-wrap gap-5 text-sm">
          {MODULES.filter((m) => OPTIONAL_AREAS.includes(m.key)).map((m) => (
            <label key={m.key} className="flex items-center gap-2">
              <input type="checkbox" checked={areas.includes(m.key)} onChange={(e) => setAreas(e.target.checked ? [...areas, m.key] : areas.filter((k) => k !== m.key))} />
              {m.label}
            </label>
          ))}
        </div>
      </Card>
    </div>
  );
}
