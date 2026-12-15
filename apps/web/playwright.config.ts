import { defineConfig, devices } from '@playwright/test';

const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5173);
const API_PORT = Number(process.env.E2E_API_PORT ?? 3000);
// Origin browser harus sama dengan salah satu CORS_ORIGINS di apps/api/.env (default localhost).
const baseURL = `http://localhost:${WEB_PORT}`;
const readyURL = `http://127.0.0.1:${WEB_PORT}`;

/**
 * E2E smoke test. Menjalankan API NestJS (butuh PostgreSQL dari DATABASE_URL di
 * apps/api/.env) dan Vite dev server. Bila server sudah berjalan, dipakai ulang.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Memakai Chrome/Edge yang terpasang di sistem bila browser Playwright
        // belum diunduh (mis. `npx playwright install chromium`).
        channel: (process.env.E2E_BROWSER_CHANNEL ?? 'chrome') as 'chrome' | 'msedge',
      },
    },
  ],
  webServer: [
    {
      command: 'npm run start:prod -w @esurat/api',
      cwd: '../..',
      url: `http://127.0.0.1:${API_PORT}/health`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: `npm run dev -w @esurat/web -- --host 0.0.0.0 --port ${WEB_PORT}`,
      cwd: '../..',
      url: readyURL,
      reuseExistingServer: true,
      timeout: 90_000,
    },
  ],
});
