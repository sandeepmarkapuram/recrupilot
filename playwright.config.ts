import { defineConfig, devices } from '@playwright/test';

export const WEB_URL = 'http://localhost:5173';
export const WORKER_URL = 'http://localhost:8001';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: WEB_URL, trace: 'on-first-retry' },
  projects: [
    { name: 'ui', testMatch: /.*-ui\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: WEB_URL } },
    { name: 'api', testMatch: /.*-api\.spec\.ts/, use: { baseURL: WORKER_URL } },
  ],
  webServer: [
    { command: 'npm --prefix apps/worker run dev', url: `${WORKER_URL}/health`, reuseExistingServer: true, timeout: 60_000 },
    { command: 'npm --prefix apps/web run dev', url: WEB_URL, reuseExistingServer: true, timeout: 60_000 },
  ],
});
