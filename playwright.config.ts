import { defineConfig, devices } from '@playwright/test';

// Thiết bị chính: iPhone 14 Pro Max (430 × 932, WebKit). Xem docs/TESTING.md.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // không dùng retry để che test chập chờn
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
  },
  projects: [
    {
      name: 'iphone-14-pro-max',
      use: { ...devices['iPhone 14 Pro Max'] }, // WebKit, 430×932, DPR 3, touch
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5173/api/health',
    reuseExistingServer: !process.env.CI,
    env: { ENV: 'test' },
    timeout: 120_000,
  },
});
