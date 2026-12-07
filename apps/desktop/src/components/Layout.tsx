import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { cn } from '../lib/cn';
import { useAreas } from '../lib/areas';
import { MODULES, OPTIONAL_AREAS, type ModuleDef } from '../modules';
import { FooterBand, Lotus } from './Art';
import { Icon } from './Icon';
import { TimerBar } from './TimerBar';
import { AlertBell, SearchButton } from './SearchAndAlerts';

const subLink = (active: boolean) =>
  cn('border-b-2 py-1 text-sm', active ? 'border-primary font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink');

function SubPages({ mod, pathname }: { mod: ModuleDef; pathname: string }) {
  const [open, setOpen] = useState(false);
  // An advanced page that is open (from search, a link…) keeps the advanced row showing.
  const onAdvanced = mod.sidebar.some((i) => i.advanced && pathname === `${mod.path}/${i.slug}`);
  const showAdvanced = open || onAdvanced;
  return (
    <nav aria-label={`${mod.label} sections`} className="flex flex-wrap items-center gap-6 px-10 pt-3">
      {mod.sidebar.filter((i) => showAdvanced || !i.advanced).map((i) => (
        <NavLink key={i.slug} end to={i.slug ? `${mod.path}/${i.slug}` : mod.path} className={({ isActive }) => subLink(isActive)}>
          {i.label}
        </NavLink>
      ))}
      {mod.sidebar.some((i) => i.advanced) && (
        <button type="button" aria-expanded={showAdvanced} disabled={onAdvanced} onClick={() => setOpen((v) => !v)} className={subLink(false)}>
          Advanced {showAdvanced ? '▴' : '▾'}
        </button>
      )}
    </nav>
  );
}

export function Layout() {
  const [areas] = useAreas();
  const { pathname } = useLocation();
  const mod = MODULES.find((m) => pathname === m.path || pathname.startsWith(m.path + '/')) ?? MODULES[0]!;

  return (
    <div className="flex h-full flex-col">
      <header className="mx-10 flex items-center gap-2 border-b border-line xl:gap-3">
        <NavLink to="/dashboard" className="flex shrink-0 items-center gap-2 py-3">
          <Lotus className="deco-art h-7 w-10 text-accent-ink max-xl:hidden" />
          <span>
            <span className="block font-display text-xl leading-tight text-primary xl:text-2xl">UPSC CSE Tracker</span>
            <span className="hidden text-[9px] font-semibold uppercase tracking-[0.2em] text-ink-muted min-[1500px]:block">Civil Services Examination • 2027</span>
          </span>
        </NavLink>
        <nav aria-label="Modules" className="flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-0.5 min-[1600px]:gap-x-3">
          {/* The open tab stays visible even when its area is switched off. Settings sits behind the icon on the right. */}
          {MODULES.filter((m) => m.key !== 'settings' && (!OPTIONAL_AREAS.includes(m.key) || areas.includes(m.key) || m === mod)).map((m) => (
            <NavLink
              key={m.key}
              to={m.path}
              className={({ isActive }) =>
                cn('shrink-0 rounded-md border-b-2 px-1.5 py-1.5 font-display text-[14px] min-[1400px]:text-[15px] min-[1600px]:px-3 min-[1600px]:text-[17px]', isActive ? 'border-accent-ink bg-surface-2 text-primary' : 'border-transparent text-ink hover:text-primary')
              }
            >
              {m.label}
            </NavLink>
          ))}
        </nav>
        <SearchButton />
        <AlertBell />
        <TimerBar />
        <NavLink to="/settings" aria-label="Settings" title="Settings" className={({ isActive }) => cn('grid h-9 w-9 shrink-0 place-items-center rounded-full', isActive ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-primary')}>
          <Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20c0-4 3-6 7-6s7 2 7 6" />
        </NavLink>
      </header>
      {mod.sidebar.length > 1 && <SubPages key={mod.key} mod={mod} pathname={pathname} />}
      <main className="min-h-0 flex-1 overflow-y-auto px-10 pt-5">
        <div className="flex min-h-full flex-col">
          <div className="pb-5">
            <Outlet />
          </div>
          <FooterBand className="deco-rich -mx-10 mt-auto h-24 w-[calc(100%+5rem)] shrink-0" />
        </div>
      </main>
    </div>
  );
}
