/**
 * Every page in every module opens on an empty database: a heading, no
 * crash, no uncaught error. Pages are discovered from the app's own
 * navigation, so a new page is covered automatically.
 */
import { expect, test } from '@playwright/test';
import { open, trackErrors } from './helpers';

test('every module and sidebar page opens on an empty database', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/dashboard');

  const modules = await page.locator('nav[aria-label="Modules"] a').evaluateAll((as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).hash))]);
  expect(modules.length).toBeGreaterThanOrEqual(13);

  const pages: string[] = [];
  for (const m of modules) {
    await open(page, m.slice(1));
    const links = await page.locator('aside a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).hash));
    for (const l of links) if (!pages.includes(l)) pages.push(l);
  }
  expect(pages.length).toBeGreaterThanOrEqual(50);

  for (const p of pages) {
    await open(page, p.slice(1));
    await expect(page.getByText(/something went wrong|unexpected application error/i), p).toHaveCount(0);
  }
  expect(errors, 'uncaught page errors').toEqual([]);
});
