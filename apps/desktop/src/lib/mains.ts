/** Labels and helpers for Mains answer writing (Phase 7). */
export { DIMENSIONS } from '@upsc/core';

export const EVALUATOR_LABEL: Record<string, string> = { SELF: 'Self', COACHING: 'Coaching evaluator', MENTOR: 'Mentor', PEER: 'Peer', none: 'Not marked' };
export const PAPER_KIND_LABEL: Record<string, string> = { SECTIONAL: 'Sectional', FULL: 'Full-length', ESSAY: 'Essay paper' };
export const RATING_WORD = ['', 'Poor', 'Weak', 'Adequate', 'Good', 'Excellent'];
export const fmtPctN = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v * 10) / 10}%`);
export const fmtNum = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100));

export async function pickAttachment(): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const r = await open({ multiple: false, title: 'Choose the scan, photo or PDF of your answer', filters: [{ name: 'Answer copies', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'docx', 'txt'] }] });
  return typeof r === 'string' ? r : null;
}
export async function openAttachment(path: string) {
  const { openPath } = await import('@tauri-apps/plugin-opener');
  await openPath(path);
}
