import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

if (process.env.SIPENA_TEST_DB !== '1' || !process.env.DATABASE_URL)
  throw new Error('Gunakan DATABASE_URL terisolasi dan SIPENA_TEST_DB=1');
process.env.E2E_WEB_PASSWORD ??= randomBytes(20).toString('hex') + 'A1';
process.env.E2E_WEB_USERNAME ??= 'e2e_' + randomBytes(6).toString('hex');
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5173);
const API_PORT = Number(process.env.E2E_API_PORT ?? 3000);
// Origin browser harus sama dengan salah satu CORS_ORIGINS di apps/api/.env (default localhost).
const baseURL = `http://localhost:${WEB_PORT}`;
const readyURL = `http://127.0.0.1:${WEB_PORT}`;

// Jalankan kedua server hanya dengan basis data uji yang ditetapkan.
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
      env: { PORT: String(API_PORT) },
      cwd: '../..',
      url: `http://127.0.0.1:${API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run dev -w @esurat/web -- --host 127.0.0.1 --strictPort --port ${WEB_PORT}`,
      cwd: '../..',
      url: readyURL,
      reuseExistingServer: false,
      timeout: 90_000,
    },
  ],
});
