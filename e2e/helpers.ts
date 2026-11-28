import { expect, type Page } from '@playwright/test';

export const API = 'http://127.0.0.1:47821';
const H = { 'x-upsc-token': 'dev-token', 'content-type': 'application/json' };

/** tRPC over HTTP (no transformer): queries are GET ?input=, mutations POST a JSON body. */
export async function query<T = unknown>(path: string, input?: unknown): Promise<T> {
  const url = `${API}/${path}${input === undefined ? '' : `?input=${encodeURIComponent(JSON.stringify(input))}`}`;
  const r = await fetch(url, { headers: H });
  const j = (await r.json()) as { result?: { data: T }; error?: { message: string } };
  if (!r.ok || !j.result) throw new Error(`${path}: ${j.error?.message ?? r.status}`);
  return j.result.data;
}

export async function mutate<T = unknown>(path: string, input?: unknown): Promise<T> {
  const r = await fetch(`${API}/${path}`, { method: 'POST', headers: H, body: JSON.stringify(input ?? {}) });
  const j = (await r.json()) as { result?: { data: T }; error?: { message: string } };
  if (!r.ok || !j.result) throw new Error(`${path}: ${j.error?.message ?? r.status}`);
  return j.result.data;
}

/** Open a route and wait until the app shell and the page heading are there. */
export async function open(page: Page, hash: string) {
  await page.goto(`/#${hash}`);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 60_000 });
}

/** Collect uncaught page errors so every test can assert there were none. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

export const main = (page: Page) => page.locator('main');
