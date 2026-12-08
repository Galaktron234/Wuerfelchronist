import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '.', use: { channel: 'chrome', viewport: { width: 1440, height: 1000 } }, reporter: 'line' });
