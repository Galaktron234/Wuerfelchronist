import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '**/ui-ux.spec.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  outputDir: 'test-results/ui-ux',
  reporter: [['line'], ['html', { outputFolder: 'playwright-report/ui-ux', open: 'never' }]],
  use: { baseURL: process.env.WUERFELCHRONIST_UI_TEST_URL ?? 'http://127.0.0.1:3001', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } } },
    { name: 'desktop-firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 1000 } } },
    { name: 'tablet-webkit', use: { ...devices['iPad (gen 7)'], viewport: { width: 1024, height: 768 } } },
  ],
});
