import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', testIgnore: '**/diecamera-real.spec.ts', workers: 1, fullyParallel: false, use: { channel: 'chrome', ignoreHTTPSErrors: true, viewport: { width: 1440, height: 1000 } }, reporter: 'line' });
