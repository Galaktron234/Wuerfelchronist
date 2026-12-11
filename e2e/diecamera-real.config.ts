import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.', testMatch: 'diecamera-real.spec.ts', workers: 1, timeout: 18 * 60_000,
  reporter: 'line',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {name:'chromium', use:{...devices['Desktop Chrome']}},
    ...(process.env.WUERFELCHRONIST_DICE_ALL_BROWSERS === '1' ? [
      {name:'firefox', use:{...devices['Desktop Firefox']}},
      {name:'webkit-mobile', use:{...devices['iPhone 13']}},
    ] : []),
  ],
});
