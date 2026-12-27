import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  fullyParallel: true,
  use: { actionTimeout: 8_000, baseURL: 'http://localhost:4173', viewport: { width: 1600, height: 1000 }, locale: 'ru-RU' },
  webServer: { command: 'npx vite build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
