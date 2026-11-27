/**
 * Finds the local API. Inside the desktop app, the Tauri shell starts the
 * sidecar and hands us its port + per-launch token. In a plain browser
 * (`npm run dev:web` + `npm run dev:server`) we use the fixed dev values.
 */
import { invoke } from '@tauri-apps/api/core';

export interface BackendInfo {
  url: string;
  token: string;
}

export type BackendStatus =
  | { state: 'starting' }
  | { state: 'ready'; info: BackendInfo }
  | { state: 'failed'; message: string };

export const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

interface ShellStatus {
  state: 'starting' | 'ready' | 'failed';
  port?: number;
  token?: string;
  message?: string;
}

export async function getBackendStatus(): Promise<BackendStatus> {
  if (!isTauri()) {
    const info = {
      url: import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:47821',
      token: import.meta.env.VITE_API_TOKEN ?? 'dev-token',
    };
    // Wait until the dev server answers (its first start initialises the database).
    try {
      const r = await fetch(`${info.url}/system.health`, { headers: { 'x-upsc-token': info.token } });
      return r.ok ? { state: 'ready', info } : { state: 'starting' };
    } catch {
      return { state: 'starting' };
    }
  }
  const s = await invoke<ShellStatus>('backend_status');
  if (s.state === 'ready' && s.port && s.token) return { state: 'ready', info: { url: `http://127.0.0.1:${s.port}`, token: s.token } };
  if (s.state === 'failed') return { state: 'failed', message: s.message ?? 'The local database could not be started.' };
  return { state: 'starting' };
}
