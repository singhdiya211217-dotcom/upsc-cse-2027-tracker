import { useSyncExternalStore } from 'react';

/** Which optional tabs are switched on. A menu preference, so it stays in this app's local storage. */
const KEY = 'extra-tabs';
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function useAreas() {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? '');
  const set = (keys: string[]) => {
    localStorage.setItem(KEY, keys.join(','));
    listeners.forEach((f) => f());
  };
  return [raw.split(',').filter(Boolean), set] as const;
}

export const DECORATION_LEVELS = [
  { id: 'calm', label: 'Calm', hint: 'No drawings or icons.' },
  { id: 'balanced', label: 'Balanced', hint: 'Page artwork, icons and framed panels.' },
  { id: 'rich', label: 'Rich', hint: 'Everything, plus branches, lotus borders and the footer skyline.' },
] as const;
export type Decoration = (typeof DECORATION_LEVELS)[number]['id'];
const DECO_KEY = 'decoration';
const storedDecoration = () => (localStorage.getItem(DECO_KEY) ?? 'rich') as Decoration;
// CSS shows and hides decorations from this attribute (index.css).
document.documentElement.dataset.deco = storedDecoration();

export function useDecoration() {
  const level = useSyncExternalStore(subscribe, storedDecoration);
  const set = (v: Decoration) => {
    localStorage.setItem(DECO_KEY, v);
    document.documentElement.dataset.deco = v;
    listeners.forEach((f) => f());
  };
  return [level, set] as const;
}
