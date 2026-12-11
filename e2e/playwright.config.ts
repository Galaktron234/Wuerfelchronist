import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', testIgnore: ['**/diecamera-real.spec.ts', '**/ui-ux.spec.ts'], workers: 1, fullyParallel: false, use: { browserName: 'chromium', ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' }, reporter: 'line' });
