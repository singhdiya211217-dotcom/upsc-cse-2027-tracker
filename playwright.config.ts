/**
 * D-123: end-to-end tests drive the real UI in a browser (Microsoft Edge,
 * already on Windows — no browser download) against a throwaway database in
 * .e2e/ that is wiped before every run. Your real data is never touched.
 */
import { defineConfig } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

// The config is loaded by the runner and by each worker: only the runner (no E2E_RUN yet)
// clears old runs and picks this run's folder; workers inherit it through the environment.
if (!process.env.E2E_RUN) {
  try { rmSync('.e2e', { recursive: true, force: true }); } catch { /* a previous server may still hold files */ }
  process.env.E2E_RUN = String(Date.now());
}
const run = `.e2e/run-${process.env.E2E_RUN}`;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: '.e2e-report' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'msedge',
    viewport: { width: 1600, height: 950 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: `npm -w @upsc/server exec -- tsx src/main.ts --port 47821 --token dev-token --data-dir ../../${run}/data --backup-dir ../../${run}/backups`,
      url: 'http://127.0.0.1:47821/system.health',
      // These tests start from an empty syllabus, so the automatic import is given no files.
      env: { UPSC_IMPORT_DIR: resolve(run, 'no-import') },
      timeout: 180_000,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'ignore',
    },
    {
      command: 'npm run dev:web',
      url: 'http://127.0.0.1:5173',
      timeout: 60_000,
      reuseExistingServer: false,
    },
  ],
});
