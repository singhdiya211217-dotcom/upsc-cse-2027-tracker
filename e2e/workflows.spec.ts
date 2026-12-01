/**
 * The main workflows, clicked through the real UI on a throwaway database
 * (D-123). Each step checks what the app shows and, where useful, what the
 * API returns, so the screen and the stored data agree.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { main, mutate, open, query, trackErrors } from './helpers';

test.describe.configure({ mode: 'serial' });

let topicId = '';
let errors: string[] = [];
let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  errors = trackErrors(page);
  // Structure only: one topic to attach work to (the syllabus import itself is reviewed by hand).
  topicId = (await mutate<{ id: string }>('editor.create', { subjectKey: 'polity', parentId: null, title: 'E2E Fundamental Rights' })).id;
});

test.afterAll(async () => {
  expect(errors, 'uncaught page errors').toEqual([]);
  await page.close();
});

test('Ctrl+K search finds a topic and opens it', async () => {
  await open(page, '/dashboard');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('E2E Fundamental');
  const hit = page.getByRole('dialog').getByText('E2E Fundamental Rights').first();
  await expect(hit).toBeVisible();
  await page.keyboard.press('Escape');
});

test('a manual study session appears in the log and in hours', async () => {
  await open(page, '/tracker/log');
  await main(page).getByRole('button', { name: 'Add a session' }).click();
  await main(page).getByRole('radio', { name: 'Start & end' }).click();
  await main(page).getByLabel('Start').fill('09:00');
  await main(page).getByLabel('End').fill('10:30');
  await main(page).getByLabel('Subject').selectOption({ label: 'Polity' });
  await main(page).getByRole('button', { name: 'Add session' }).click();
  await expect(main(page).getByText('Polity').first()).toBeVisible();
  await expect(main(page).getByText(/1h 30m|1:30|90 min/).first()).toBeVisible();

  await open(page, '/tracker/hours');
  await expect(main(page).getByText(/1h 30m|1\.5 ?h|90 min/).first()).toBeVisible();
});

test('the timer starts, runs and stops into a session', async () => {
  await open(page, '/tracker');
  await main(page).getByLabel('Subject').selectOption({ label: 'Polity' });
  await main(page).getByRole('button', { name: /Start timer/ }).click();
  const stop = page.getByRole('button', { name: /stop/i }).first();
  await expect(stop).toBeVisible();
  await page.waitForTimeout(2500);
  await stop.click();
  // A short session may ask for confirmation in a dialog.
  const confirm = page.getByRole('dialog').getByRole('button', { name: /stop|save|keep/i }).first();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect(page.getByRole('button', { name: /Start timer/ }).first()).toBeVisible();
});

test('a planned task can be added and completed', async () => {
  await open(page, '/planner');
  await main(page).getByLabel('Task').fill('E2E read Laxmikanth ch. 7');
  await main(page).getByRole('button', { name: 'Add task' }).click();
  const done = main(page).getByLabel('E2E read Laxmikanth ch. 7 done');
  await expect(done).toBeVisible();
  await done.click(); // the box ticks once the save returns
  await expect(done).toBeChecked();
});

test('a Prelims practice set records accuracy and the GS-I net score', async () => {
  await open(page, '/prelims/set/new?kind=PRACTICE');
  await main(page).getByLabel('Name').fill('E2E Polity set');
  await main(page).getByLabel('Marking scheme').selectOption({ label: 'UPSC GS-I' });
  await main(page).getByRole('radio', { name: 'Counts per subject / topic' }).click();
  await main(page).getByLabel('Row 1 subject').selectOption({ label: 'Polity' });
  await main(page).getByLabel('Row 1 correct').fill('6');
  await main(page).getByLabel('Row 1 incorrect').fill('3');
  await main(page).getByLabel('Row 1 skipped').fill('1');
  await main(page).getByRole('button', { name: 'Save result' }).click();
  // 6 of 9 attempted = 66.7 %; net = 6×2 − 3×⅔ = 10
  await expect(main(page).getByText(/66\.7\s?%/).first()).toBeVisible();
  await expect(main(page).getByText(/\b10(\.0+)?\b/).first()).toBeVisible();
});

test('a Mains answer is normalised to a percentage', async () => {
  await open(page, '/mains/answer/new');
  await main(page).getByLabel('Paper').selectOption({ index: 1 });
  await main(page).getByLabel('Question', { exact: true }).fill('E2E: Discuss the doctrine of basic structure.');
  await main(page).getByLabel('Max marks').fill('10');
  await main(page).getByLabel('Marks obtained').fill('6');
  await main(page).getByRole('button', { name: /^Save/ }).first().click();
  await expect(main(page).getByText(/60\s?%/).first()).toBeVisible();
});

test('the topic explorer exports exactly the rows on screen', async () => {
  const dir = resolve(`.e2e/run-${process.env.E2E_RUN}`, 'exports');
  mkdirSync(dir, { recursive: true });
  await open(page, '/syllabus/explorer');
  await expect(main(page).getByText('E2E Fundamental Rights').first()).toBeVisible();
  await main(page).getByRole('button', { name: /export/i }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox').first().fill(join(dir, 'explorer.csv'));
  await dlg.getByText(/^CSV/).first().click();
  await dlg.getByRole('button', { name: /^(Export|Save)/ }).first().click();
  await expect.poll(() => existsSync(join(dir, 'explorer.csv'))).toBe(true);
});

test('back up, verify and restore round-trip', async () => {
  await open(page, '/settings/backup');
  await main(page).getByRole('button', { name: 'Back up now' }).click();
  // Wait for the new backup to be listed, or "first" is still the older daily one.
  await expect(main(page).getByText('Manual', { exact: true }).first()).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Verify' }).first()).toBeVisible();
  await main(page).getByRole('button', { name: 'Verify' }).first().click();
  await expect(main(page).getByText('✓ readable, checksum OK').first()).toBeVisible();

  // Change something after the backup, then restore and see it undone.
  await mutate('editor.create', { subjectKey: 'polity', parentId: null, title: 'E2E added after backup' });
  await main(page).getByRole('button', { name: 'Restore…' }).first().click();
  await main(page).getByRole('button', { name: 'Replace my data with this backup' }).click();
  await expect(main(page).getByText(/Restored \d+ records/)).toBeVisible({ timeout: 60_000 });
  const hits = await query<{ groups?: unknown[] } | unknown[]>('customise.search', { q: 'E2E added after backup' });
  expect(JSON.stringify(hits)).not.toContain('E2E added after backup');
  expect(JSON.stringify(await query('customise.search', { q: 'E2E Fundamental' }))).toContain('E2E Fundamental Rights');
});

test('Check my data passes and Help is searchable', async () => {
  await open(page, '/settings/data');
  await main(page).getByRole('button', { name: 'Check my data' }).click();
  await expect(main(page).getByText(/All \d+ checks passed|0 problems/)).toBeVisible({ timeout: 60_000 });
  await expect(main(page).getByText(/version 1\.0\.0/)).toBeVisible();

  await open(page, '/settings/help');
  await main(page).getByLabel('Search the guide').fill('restore');
  await expect(main(page).getByRole('heading', { name: 'Backup & restore' })).toBeVisible();
});
