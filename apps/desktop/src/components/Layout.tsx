import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { cn } from '../lib/cn';
import { MODULES } from '../modules';
import { Diya } from './illustrations';
import { TimerBar } from './TimerBar';
import { AlertBell, SearchButton } from './SearchAndAlerts';
import { Badge } from './ui';

const PRIMARY = ['dashboard', 'syllabus', 'planner', 'resources', 'tracker', 'calendar', 'settings'];

export function Layout() {
  const [showAll, setShowAll] = useState(false);
  const { pathname } = useLocation();
  const mod = MODULES.find((m) => pathname === m.path || pathname.startsWith(m.path + '/')) ?? MODULES[0]!;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-4 border-b border-line bg-surface px-4">
        <div className="flex shrink-0 items-center gap-2 py-2">
          <Diya size={30} />
          <span className="font-display text-lg font-bold leading-none">UPSC 2027</span>
        </div>
        <nav aria-label="Modules" className="flex min-w-0 flex-1 flex-wrap items-center">
          {/* The open tab stays visible even when it is one of the collapsed ones. */}
          {MODULES.filter((m) => showAll || PRIMARY.includes(m.key) || m === mod).map((m) => (
            <NavLink
              key={m.key}
              to={m.path}
              className={({ isActive }) =>
                cn(
                  'shrink-0 border-b-[3px] px-2.5 py-3 text-[13px] font-semibold transition-colors',
                  isActive ? 'border-primary text-primary' : 'border-transparent text-ink-muted hover:text-ink',
                )
              }
            >
              {m.label}
            </NavLink>
          ))}
          <button type="button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll} className="ml-2 shrink-0 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold text-ink-muted hover:text-ink">
            {showAll ? 'Show fewer tabs' : 'Show all tabs'}
          </button>
        </nav>
        <SearchButton />
        <AlertBell />
        <TimerBar />
      </header>
      <div className="flex min-h-0 flex-1">
        <aside aria-label={`${mod.label} sections`} className="w-56 shrink-0 overflow-y-auto border-r border-line bg-surface px-3 py-5">
          <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">{mod.label}</p>
          <ul className="flex flex-col gap-0.5">
            {mod.sidebar.map((item) => (
              <li key={item.slug}>
                <NavLink
                  end
                  to={item.slug ? `${mod.path}/${item.slug}` : mod.path}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between gap-2 rounded-theme px-2 py-2 text-sm',
                      isActive ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
                    )
                  }
                >
                  <span>{item.label}</span>
                  {item.phase && <Badge title={`Built in Phase ${item.phase}`}>P{item.phase}</Badge>}
                </NavLink>
              </li>
            ))}
          </ul>
        </aside>
        <main className="min-w-0 flex-1 overflow-y-auto px-8 py-7">
          <div className={cn('mx-auto', /^\/(syllabus\/(import|tree|subject)|optional|calendar|prelims\/set|analytics|syllabus\/explorer)/.test(pathname) ? 'max-w-[1800px]' : 'max-w-6xl')}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
