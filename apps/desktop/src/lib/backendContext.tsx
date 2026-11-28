import { createContext, useContext } from 'react';
import type { BackendInfo } from './backend';

/** API location + token, for the few calls that are not tRPC (e.g. PDF bytes). */
export const BackendContext = createContext<BackendInfo | null>(null);

export function useBackend(): BackendInfo {
  const b = useContext(BackendContext);
  if (!b) throw new Error('Backend not ready');
  return b;
}
