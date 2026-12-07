/**
 * Every page in every module opens on an empty database: a heading, no
 * crash, no uncaught error. Pages are discovered from the app's own
 * navigation, so a new page is covered automatically.
 */
import { expect, test } from '@playwright/test';
import { open, trackErrors } from './helpers';

test('every module and sub-page opens on an empty database', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/dashboard');
  const tabs = page.locator('nav[aria-label="Modules"] a');
  await expect(tabs).toHaveCount(8);

  // The optional areas come back from Settings → Appearance.
  await open(page, '/settings/appearance');
  for (const name of ['Resources', 'Revision', 'History Optional', 'Interview']) await page.getByRole('checkbox', { name }).check();
  await expect(tabs).toHaveCount(12);
  const modules = [...(await tabs.evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).hash))), '#/settings'];

  const pages: string[] = [...modules];
  for (const m of modules) {
    await open(page, m.slice(1));
    const advanced = page.getByRole('button', { name: /^Advanced/ });
    if (await advanced.count()) await advanced.click();
    const links = await page.locator('nav[aria-label$="sections"] a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).hash));
    for (const l of links) if (!pages.includes(l)) pages.push(l);
  }
  expect(pages.length).toBeGreaterThanOrEqual(50);

  for (const p of pages) {
    await open(page, p.slice(1));
    await expect(page.getByText(/something went wrong|unexpected application error/i), p).toHaveCount(0);
  }
  expect(errors, 'uncaught page errors').toEqual([]);
});

test('the dashboard starts with the essentials, reorders widgets and persists', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, '/dashboard');
  await expect(page.locator('main')).toContainText("Today's Plan");
  await expect(page.getByRole('region', { name: 'Quote' }).locator('blockquote')).not.toBeEmpty();
  await expect(page.locator('main')).not.toContainText('Last backup');
  await page.getByRole('button', { name: 'Customise' }).click();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByText('No widgets yet')).toBeVisible();
  await page.getByRole('button', { name: '+ Study targets' }).click();
  await page.getByRole('button', { name: '+ Last backup' }).click();
  await page.getByRole('button', { name: 'Move Last backup up' }).click();
  await page.getByRole('button', { name: 'Save layout' }).click();
  await expect(page.getByRole('button', { name: 'Customise' })).toBeVisible();
  await page.reload();
  await expect(page.locator('main')).toContainText(/Last backup[\s\S]*Study targets/);
  expect(errors).toEqual([]);
});
